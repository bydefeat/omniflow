import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const VERSION = "v1";

function dataKey() {
  const dedicated = process.env.DEFEAT_FIELD_ENCRYPTION_KEY;
  if (dedicated) {
    const key = Buffer.from(dedicated, "base64");
    if (key.length !== 32) throw new Error("DEFEAT_FIELD_ENCRYPTION_KEY phải là 32 byte mã hóa base64");
    return key;
  }
  const secret = process.env.DEFEAT_BETTER_AUTH_SESSION_SIGNING_SECRET_KEY;
  if (!secret) throw new Error("Thiếu khóa mã hóa dữ liệu nhạy cảm");
  return Buffer.from(hkdfSync("sha256", secret, "omniflow", "omniflow-field-encryption-v1", 32));
}

export function encryptField(plain: string, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dataKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${VERSION}:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
}

export function decryptField(sealed: string, context: string) {
  const [version, payload] = sealed.split(":");
  if (version !== VERSION || !payload) throw new Error("Dữ liệu mã hóa không đúng định dạng");
  const raw = Buffer.from(payload, "base64");
  const decipher = createDecipheriv("aes-256-gcm", dataKey(), raw.subarray(0, 12));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}
