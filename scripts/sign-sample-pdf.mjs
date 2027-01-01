// Signs one fictional diploma with the local DEMO PKI, for checking the
// signature in an external validator such as EU DSS. Never touches the database.
// Usage: node scripts/sign-sample-pdf.mjs <pki-directory> <output.pdf>
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { setupDemoPki, startDemoPki } from "./lib/demo-pki.mjs";

const [directory, output] = process.argv.slice(2);
assert(directory && output, "Need a PKI directory and an output path");
const settings = await setupDemoPki(resolve(directory));
Object.assign(process.env, settings);
const require = createRequire(import.meta.url);
const { PkiService } = require("../apps/api/dist/signatures/pki.service.js");
const {
  createDiplomaPdf,
  demoSigner,
  inspectPdfSignatures,
  signPdf,
} = require("../apps/api/dist/signatures/pdf-signature-engine.js");
const server = await startDemoPki(resolve(directory));
try {
  const service = new PkiService();
  const signer = await demoSigner(
    process.env.PDF_ORG2_CERT_PATH,
    process.env.PDF_ORG2_KEY_PATH,
    process.env.PDF_ORG2_PASSWORD,
  );
  const unsigned = await createDiplomaPdf(
    {
      uuid: "mau-kiem-tra-dss",
      fullName: "Nguyễn Văn Mẫu",
      mssv: "MAU-0001",
      dob: "2002-01-01",
      major: "Công nghệ thông tin",
      majorEn: "Information Technology",
      grade: "Giỏi",
      issueDate: "2026-12-30",
      issuePlace: "TP. Hồ Chí Minh",
      soHieu: "MAU-DSS-0001",
      soVaoSo: "MAU-DSS-0001",
      namTotNghiep: 2026,
      version: 1,
    },
    "http://localhost:3000/verify?tab=pdf",
    true,
    "Cán bộ mẫu",
    true,
    false,
    true,
  );
  const signed = await signPdf(unsigned, signer, 1, "Cán bộ mẫu", service);
  const [signature, ...rest] = await inspectPdfSignatures(signed.bytes, service);
  assert(
    rest.length === 0 &&
      signature.cryptographicallyValid &&
      signature.pkiStatus === "VALID" &&
      signature.coveredBytes === signed.bytes.length,
    "The signed sample did not verify",
  );
  await writeFile(resolve(output), signed.bytes, { flag: "wx" });
  console.log("Signed and verified: " + resolve(output));
} finally {
  await new Promise((done) => server.close(done));
}
