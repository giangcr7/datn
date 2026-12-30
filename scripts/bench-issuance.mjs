// Measures signing, approval-to-COMMITTED, verification and batch throughput with
// the production services. Requires a disposable copy of the database (name ending
// in _bench), a running local Fabric network and the local demo PKI on port 3318.
// Anchors written here are synthetic but stay on the local ledger permanently.
//
//   BENCH_DATABASE=diplomachain_bench node scripts/bench-issuance.mjs --write-ledger [--sizes 100,500,1000] [--out file.json]
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { cpus, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { config } from "dotenv";

config({ path: new URL("../apps/api/.env", import.meta.url), quiet: true });
const option = (name) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
};
assert(
  process.argv.includes("--write-ledger"),
  "Requires --write-ledger: adds permanent synthetic anchors to the local ledger",
);
const target = process.env.BENCH_DATABASE || "";
assert(/^[a-z_]+_bench$/.test(target), "BENCH_DATABASE must end in _bench");
const url = new URL(process.env.DATABASE_URL);
assert(
  ["127.0.0.1", "localhost"].includes(url.hostname),
  "Only a local database is allowed",
);
url.pathname = "/" + target;
process.env.DATABASE_URL = url.href;
const storageRoot = await mkdtemp(join(tmpdir(), "diplomachain-bench-"));
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_ROOT = storageRoot;

const require = createRequire(import.meta.url);
const dist = (path) => require("../apps/api/dist/" + path);
const { ConfigService } = require("@nestjs/config");
const { DatabaseService } = dist("database/database.service.js");
const { FabricService } = dist("fabric/fabric.service.js");
const { OutboxService } = dist("outbox/outbox.service.js");
const { CertService } = dist("cert/cert.service.js");
const { VerifyService } = dist("verify/verify.service.js");
const { PdfSignatureService } = dist("signatures/pdf-signature.service.js");
const { DocumentStorageService } = dist("storage/document-storage.service.js");
const { AuthService } = dist("auth/auth.service.js");

const settings = new ConfigService(process.env);
const database = new DatabaseService(settings);
const fabric = new FabricService(settings);
const storage = new DocumentStorageService();
const signatures = new PdfSignatureService(storage);
const outbox = new OutboxService(database, fabric);
const cert = new CertService(database, signatures, outbox);
const verifier = new VerifyService(fabric, database, signatures);

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) =>
    sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
  return {
    n: sorted.length,
    mean: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    max: sorted.at(-1),
  };
}
async function timed(action) {
  const start = performance.now();
  const value = await action();
  return [performance.now() - start, value];
}
const run = Date.now().toString().slice(-7);
let serial = 0;
async function prepare(count, actor, program) {
  const ids = [];
  const make = async () => {
    const number = ++serial;
    const code = "9" + run.slice(-4) + String(number).padStart(5, "0");
    await database.student.create({
      data: {
        institutionId: actor.institutionId,
        studentCode: code,
        fullName: "Sinh Viên Đo Hiệu Năng",
        dateOfBirth: new Date("2002-03-04"),
      },
    });
    const result = await cert.requestCert(
      {
        mssv: code,
        fullName: "Sinh Viên Đo Hiệu Năng",
        dob: "2002-03-04",
        major: program,
        majorNameEn: "Benchmark Programme",
        degreeType: "BACHELOR",
        grade: "Khá",
        namTotNghiep: 2025,
        gpa: 2.9,
        soHieu: `BENCH-${run}-${number}`,
        soVaoSo: `BENCH-${run}-R${number}`,
        issueDate: "2025-07-15",
        issuePlace: "TP. Hồ Chí Minh",
        diplomaSignerName: "Người Ký Thử",
        diplomaSignerTitle: "Hiệu trưởng",
      },
      actor,
    );
    ids.push(result.uuid);
  };
  while (ids.length < count)
    await Promise.all(
      Array.from({ length: Math.min(8, count - ids.length) }, make),
    );
  return ids;
}
const anchorOf = (ids) => ({
  eventType: "ISSUE",
  version: { diplomaId: { in: ids } },
});
async function committed(ids, poll) {
  const deadline = Date.now() + 15 * 60000;
  while (Date.now() < deadline) {
    const done = await database.blockchainAnchor.count({
      where: { ...anchorOf(ids), status: "COMMITTED" },
    });
    if (done === ids.length) return;
    await delay(poll);
  }
  throw new Error("Timed out waiting for COMMITTED");
}
let interval;
try {
  await database.$connect();
  const [{ current_database: name }] =
    await database.$queryRaw`SELECT current_database()::text`;
  assert.equal(name, target);
  const account = await database.account.findUniqueOrThrow({
    where: { email: process.env.BOOTSTRAP_ORG2_EMAIL },
    include: {
      student: true,
      memberships: { where: { active: true }, include: { campus: true } },
    },
  });
  const actor = new AuthService(database).actor(
    account,
    account.memberships.find((item) => item.role === "UNIVERSITY").id,
  );
  const alias = await database.programAlias.findFirstOrThrow({
    where: {
      institutionId: actor.institutionId,
      programId: { not: undefined },
    },
  });
  const program = alias.originalName || alias.normalizedName;
  // Nest schedules this in the API process; here it is started by hand.
  interval = setInterval(() => void outbox.tick(), 3000);

  const singles = await prepare(31, actor, program);
  await cert.approveCert(singles[0], actor); // warm-up: fonts, keys, gRPC channel
  await committed([singles[0]], 50);
  const approve = [];
  const finality = [];
  for (const id of singles.slice(1)) {
    const start = performance.now();
    const [elapsed] = await timed(() => cert.approveCert(id, actor));
    approve.push(elapsed);
    await committed([id], 20);
    finality.push(performance.now() - start);
  }
  console.log("single", stats(approve), stats(finality));

  const documents = await database.signedDiplomaDocument.findMany({
    where: { diplomaId: { in: singles.slice(1) } },
  });
  const verify = [];
  for (let round = 0; round < 100; round++) {
    const bytes = await storage.getPdf(
      documents[round % documents.length].signedPdfKey,
      documents[round % documents.length].signedPdfHash,
    );
    const [elapsed, result] = await timed(() =>
      verifier.verifyPdf(Buffer.from(bytes)),
    );
    assert(result.isValid, JSON.stringify(result));
    verify.push(elapsed);
  }
  console.log("verify", stats(verify));

  const batches = [];
  for (const size of (option("--sizes") || "100,500,1000")
    .split(",")
    .map(Number)) {
    const ids = await prepare(size, actor, program);
    const start = performance.now();
    for (let offset = 0; offset < size; offset += 100) {
      const result = await cert.processBulk(
        "approve",
        ids.slice(offset, offset + 100),
        actor,
      );
      assert.equal(
        result.failed,
        0,
        JSON.stringify(result.results.find((item) => !item.success)),
      );
    }
    const signed = performance.now() - start;
    await committed(ids, 100);
    const total = performance.now() - start;
    const anchors = await database.blockchainAnchor.findMany({
      where: anchorOf(ids),
      select: {
        committedAt: true,
        version: { select: { diploma: { select: { approvedAt: true } } } },
      },
    });
    batches.push({
      size,
      signedMs: signed,
      committedMs: total,
      perSecond: size / (total / 1000),
      approvalToCommitted: stats(
        anchors.map(
          (item) => item.committedAt - item.version.diploma.approvedAt,
        ),
      ),
    });
    console.log("batch", batches.at(-1));
  }
  const report = {
    measuredAt: new Date().toISOString(),
    machine: {
      cpu: cpus()[0].model.trim(),
      threads: cpus().length,
      memoryGb: Math.round(totalmem() / 2 ** 30),
      platform: process.platform,
      node: process.version,
    },
    settings: {
      signWorkers: Number(process.env.BATCH_SIGN_CONCURRENCY || 6),
      outboxWorkers: Number(process.env.OUTBOX_CONCURRENCY || 10),
      pki: process.env.PDF_PKI_ENABLED,
    },
    approveMs: stats(approve),
    approveToCommittedMs: stats(finality),
    verifyPdfMs: stats(verify),
    batches,
  };
  if (option("--out"))
    await writeFile(option("--out"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  clearInterval(interval);
  await signatures.onModuleDestroy();
  await fabric.onModuleDestroy?.();
  await database.$disconnect();
  await rm(storageRoot, { recursive: true, force: true });
}
