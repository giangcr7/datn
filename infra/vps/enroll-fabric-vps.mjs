#!/usr/bin/env node
import { createRequire } from "node:module";
import {
  createPublicKey,
  randomBytes,
  sign,
  verify,
} from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const walletOutPath = resolve(root, "wallet/issuer-org1.json");
const envPath = resolve(root, "apps/api/.env");
const distWalletPath = resolve(root, "apps/api/dist/fabric/fabric-wallet.js");

if (!existsSync(distWalletPath)) {
  throw new Error(
    "Missing apps/api/dist/fabric/fabric-wallet.js. Run `npm run build -w api` before enrolling VPS wallet.",
  );
}
const wallets = require(distWalletPath);

function upsertEnv(text, values) {
  let updated = text;
  for (const [key, value] of Object.entries(values)) {
    const pattern = new RegExp("^" + key + "=.*$", "m");
    const line = `${key}=${value}`;
    updated = pattern.test(updated)
      ? updated.replace(pattern, () => line)
      : updated.trimEnd() + "\n" + line + "\n";
  }
  return updated;
}

const caClientCandidates = [
  resolve(root, "bin/fabric-ca-client"),
  resolve(root, "blockchain-network/bin/fabric-ca-client"),
  "fabric-ca-client",
];
const caClient =
  caClientCandidates.find((p) => p === "fabric-ca-client" || existsSync(p)) ||
  "fabric-ca-client";

const org1Home = resolve(
  root,
  "blockchain-network/organizations/peerOrganizations/org1.example.com",
);
const tlsCert = resolve(
  root,
  "blockchain-network/organizations/fabric-ca/org1/ca-cert.pem",
);

if (!existsSync(tlsCert)) {
  throw new Error(
    `Fabric CA certificate not found at ${tlsCert}. Bring up Fabric network with -ca first.`,
  );
}

// If a valid sealed wallet already exists and matches current master key + CA, keep it idempotently
if (existsSync(walletOutPath) && existsSync(envPath)) {
  try {
    const envText = await readFile(envPath, "utf8");
    const pinMatch = envText.match(/^ORG1_WALLET_CERT_SHA256=([0-9a-f]{64})$/im);
    if (pinMatch) {
      const loaded = wallets.loadFabricWallet(walletOutPath, {
        expectedMspId: "Org1MSP",
        certificateSha256: pinMatch[1],
      });
      console.log(
        JSON.stringify({
          status: "already-enrolled",
          wallet: walletOutPath,
          certificateSha256: loaded.fingerprint,
          expiresAt: loaded.expiresAt,
        }),
      );
      process.exit(0);
    }
  } catch {
    // Re-enroll cleanly below if existing wallet is absent or invalid for this host
  }
}

const tempRoot = await mkdtemp(join(tmpdir(), "diplomachain-ca-enroll-"));
const enrollMsp = join(tempRoot, "msp");
const issuerId = "diploma_issuer_" + randomBytes(4).toString("hex");
const issuerSecret = randomBytes(24).toString("hex");

try {
  const reg = spawnSync(
    caClient,
    [
      "register",
      "--caname",
      "ca-org1",
      "--id.name",
      issuerId,
      "--id.secret",
      issuerSecret,
      "--id.type",
      "client",
      "--id.attrs",
      "diploma.issuer=true:ecert",
      "--tls.certfiles",
      tlsCert,
    ],
    {
      env: { ...process.env, FABRIC_CA_CLIENT_HOME: org1Home },
      encoding: "utf8",
      timeout: 30000,
    },
  );
  if (reg.error || reg.status !== 0) {
    throw new Error(
      `Failed to register ABAC issuer on ca-org1: ${reg.stderr || reg.error?.message || "unknown error"}`,
    );
  }

  const enr = spawnSync(
    caClient,
    [
      "enroll",
      "-u",
      `https://${issuerId}:${issuerSecret}@localhost:7054`,
      "--caname",
      "ca-org1",
      "-M",
      enrollMsp,
      "--enrollment.attrs",
      "diploma.issuer",
      "--tls.certfiles",
      tlsCert,
    ],
    {
      env: { ...process.env, FABRIC_CA_CLIENT_HOME: tempRoot },
      encoding: "utf8",
      timeout: 30000,
    },
  );
  if (enr.error || enr.status !== 0) {
    throw new Error(
      `Failed to enroll ABAC issuer on ca-org1: ${enr.stderr || enr.error?.message || "unknown error"}`,
    );
  }

  const signcertsDir = join(enrollMsp, "signcerts");
  const keystoreDir = join(enrollMsp, "keystore");
  const [certFile] = await readdir(signcertsDir);
  const [keyFile] = await readdir(keystoreDir);
  if (!certFile || !keyFile) {
    throw new Error("Enrolled MSP missing signcerts or keystore files");
  }

  const certificate = await readFile(join(signcertsDir, certFile), "utf8");
  const privateKey = await readFile(join(keystoreDir, keyFile), "utf8");
  const rawBytes = Buffer.from(
    JSON.stringify({
      type: "X.509",
      mspId: "Org1MSP",
      credentials: { certificate, privateKey },
    }),
    "utf8",
  );

  try {
    const envelope = wallets.sealFabricWallet(rawBytes, "Org1MSP");
    await mkdir(dirname(walletOutPath), { recursive: true, mode: 0o700 });
    await writeFile(walletOutPath, JSON.stringify(envelope, null, 2) + "\n", {
      mode: 0o600,
    });

    const verifiedIdentity = wallets.loadFabricWallet(walletOutPath, {
      expectedMspId: "Org1MSP",
      certificateSha256: envelope.certificateSha256,
    });
    const challenge = Buffer.from("diplomachain-vps-wallet-self-check");
    const ok = verify(
      "sha256",
      challenge,
      createPublicKey(verifiedIdentity.privateKey),
      sign("sha256", challenge, verifiedIdentity.privateKey),
    );
    if (!ok) throw new Error("In-memory wallet signature verification failed");

    if (existsSync(envPath)) {
      const envText = await readFile(envPath, "utf8");
      const updated = upsertEnv(envText, {
        FABRIC_ENABLED: "true",
        FABRIC_NETWORK_BASE: root,
        FABRIC_CHANNEL: "diploma",
        FABRIC_CHAINCODE: "educert",
        ORG1_WALLET_PATH: walletOutPath,
        ORG1_WALLET_CERT_SHA256: envelope.certificateSha256,
        FABRIC_ALLOW_LEGACY_WALLET: "false",
      });
      await writeFile(envPath, updated, { mode: 0o600 });
    }

    console.log(
      JSON.stringify({
        status: "enrolled-and-sealed",
        wallet: walletOutPath,
        protection: envelope.protection,
        certificateSha256: envelope.certificateSha256,
        expiresAt: verifiedIdentity.expiresAt,
      }),
    );
  } finally {
    rawBytes.fill(0);
  }
} finally {
  await rm(tempRoot, { recursive: true, force: true });
}
