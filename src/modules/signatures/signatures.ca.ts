import { createPrivateKey } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { ActionError } from "@/shared/libs/action.lib";
import { env } from "@/shared/libs/env.lib";

import { ORGANIZATION_SHORT_NAME, ROOT_CA_NAME } from "./signatures.constant";
import { type CertificateAuthority, createRootCa, pemToDer } from "./signatures.crypto";

const caDir = () => path.resolve(env.DEFEAT_SIGNING_CA_DIR ?? path.join(process.cwd(), "signing-ca"));
const certPath = () => path.join(caDir(), "root-ca.crt");
const keyPath = () => path.join(caDir(), "root-ca.key");

export function signingSecret() {
  if (!env.DEFEAT_SIGNING_SECRET) {
    throw new ActionError("PRECONDITION_FAILED", "DEFEAT_SIGNING_SECRET chưa được cấu hình");
  }
  return env.DEFEAT_SIGNING_SECRET;
}

let cached: Promise<CertificateAuthority> | undefined;

async function loadRootCa(): Promise<CertificateAuthority> {
  const [certificatePem, encryptedKey] = await Promise.all([
    readFile(certPath(), "utf8"),
    readFile(keyPath(), "utf8"),
  ]).catch(() => {
    throw new ActionError("PRECONDITION_FAILED", "Hệ thống chưa khởi tạo Root CA ký số (chạy scripts/ca-init.ts)");
  });
  const key = createPrivateKey({ key: encryptedKey, format: "pem", passphrase: signingSecret() });
  return { certificatePem, privateKeyPem: key.export({ type: "pkcs8", format: "pem" }).toString() };
}

export function getRootCa() {
  cached ??= loadRootCa().catch((error) => {
    cached = undefined;
    throw error;
  });
  return cached;
}

export async function rootCaDer() {
  return pemToDer((await getRootCa()).certificatePem);
}

export async function ensureRootCa() {
  const existing = await readFile(certPath(), "utf8").catch(() => null);
  if (existing) return { created: false, path: caDir() };
  const ca = createRootCa(ROOT_CA_NAME, ORGANIZATION_SHORT_NAME);
  const encryptedKey = createPrivateKey(ca.privateKeyPem)
    .export({ type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase: signingSecret() })
    .toString();
  await mkdir(caDir(), { recursive: true });
  await writeFile(keyPath(), encryptedKey, { mode: 0o600, flag: "wx" });
  await writeFile(certPath(), ca.certificatePem, { flag: "wx" });
  cached = undefined;
  return { created: true, path: caDir() };
}
