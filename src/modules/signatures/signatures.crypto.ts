import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  generateKeyPairSync,
  randomBytes,
  scryptSync,
  type KeyObject,
} from "node:crypto";

import forge from "node-forge";

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export type CertificateAuthority = { certificatePem: string; privateKeyPem: string };

export type CertificateSubject = {
  commonName: string;
  organization: string;
  organizationalUnit?: string;
  title?: string;
  email?: string;
};

export type IssuedCertificate = {
  certificatePem: string;
  serialNumber: string;
  subject: string;
  notBefore: Date;
  notAfter: Date;
};

export class WrongSecretError extends Error {}

function randomSerial() {
  return `01${randomBytes(15).toString("hex")}`;
}

function generateRsaKey() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    privateKey,
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

function utf8(name: string, value: string) {
  return { name, value, valueTagClass: forge.asn1.Type.UTF8 as unknown as forge.asn1.Class };
}

function forgeKey(privateKey: KeyObject) {
  return forge.pki.privateKeyFromPem(privateKey.export({ type: "pkcs8", format: "pem" }).toString());
}

export function describeSubject(subject: CertificateSubject) {
  return [
    `CN=${subject.commonName}`,
    subject.title && `T=${subject.title}`,
    subject.organizationalUnit && `OU=${subject.organizationalUnit}`,
    `O=${subject.organization}`,
    "C=VN",
    subject.email && `E=${subject.email}`,
  ]
    .filter(Boolean)
    .join(", ")
    .slice(0, 500);
}

export function createRootCa(commonName: string, organization: string, years = 10): CertificateAuthority {
  const { privateKey, publicKeyPem } = generateRsaKey();
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.publicKeyFromPem(publicKeyPem);
  cert.serialNumber = randomSerial();
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + years * 365 * 86_400_000);
  const attrs = [utf8("commonName", commonName), utf8("organizationName", organization), { name: "countryName", value: "VN" }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: "basicConstraints", cA: true, critical: true },
    { name: "keyUsage", keyCertSign: true, cRLSign: true, critical: true },
    { name: "subjectKeyIdentifier" },
  ]);
  cert.sign(forgeKey(privateKey), forge.md.sha256.create());
  return {
    certificatePem: forge.pki.certificateToPem(cert),
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
}

export function issueCertificate(ca: CertificateAuthority, subject: CertificateSubject, years = 2) {
  const { privateKey, publicKeyPem } = generateRsaKey();
  const caCert = forge.pki.certificateFromPem(ca.certificatePem);
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.publicKeyFromPem(publicKeyPem);
  cert.serialNumber = randomSerial();
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + years * 365 * 86_400_000);
  cert.setSubject([
    utf8("commonName", subject.commonName),
    ...(subject.title ? [utf8("title", subject.title)] : []),
    ...(subject.organizationalUnit ? [utf8("organizationalUnitName", subject.organizationalUnit)] : []),
    utf8("organizationName", subject.organization),
    { name: "countryName", value: "VN" },
    ...(subject.email ? [{ name: "emailAddress", value: subject.email }] : []),
  ]);
  cert.setIssuer(caCert.subject.attributes);
  cert.setExtensions([
    { name: "basicConstraints", cA: false, critical: true },
    { name: "keyUsage", digitalSignature: true, nonRepudiation: true, critical: true },
    ...(subject.email ? [{ name: "subjectAltName", altNames: [{ type: 1, value: subject.email }] }] : []),
    { name: "subjectKeyIdentifier" },
    { name: "authorityKeyIdentifier", keyIdentifier: caCert.generateSubjectKeyIdentifier().getBytes() },
  ]);
  cert.sign(forge.pki.privateKeyFromPem(ca.privateKeyPem), forge.md.sha256.create());
  const issued: IssuedCertificate = {
    certificatePem: forge.pki.certificateToPem(cert),
    serialNumber: cert.serialNumber.toLowerCase(),
    subject: describeSubject(subject),
    notBefore: cert.validity.notBefore,
    notAfter: cert.validity.notAfter,
  };
  return { certificate: issued, privateKey };
}

export function pemToDer(pem: string) {
  return new Uint8Array(Buffer.from(pem.replace(/-----[^-]+-----|\s+/g, ""), "base64"));
}

export function derToPem(der: Uint8Array, label = "CERTIFICATE") {
  const body = Buffer.from(der).toString("base64").replace(/.{64}/g, "$&\n").trim();
  return `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----\n`;
}

export function encryptPrivateKey(privateKey: KeyObject, secret: string, binding: string) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(secret.normalize("NFC"), salt, 32, SCRYPT);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(binding));
  const der = privateKey.export({ type: "pkcs8", format: "der" });
  const ciphertext = Buffer.concat([cipher.update(der), cipher.final()]);
  return ["v1", salt, iv, cipher.getAuthTag(), ciphertext].map((p) => (typeof p === "string" ? p : p.toString("base64"))).join(".");
}

export function decryptPrivateKey(encrypted: string, secret: string, binding: string) {
  const [version, salt, iv, tag, ciphertext] = encrypted.split(".");
  if (version !== "v1") throw new Error("Unsupported key envelope");
  const key = scryptSync(secret.normalize("NFC"), Buffer.from(salt, "base64"), 32, SCRYPT);
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAAD(Buffer.from(binding));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  let der: Buffer;
  try {
    der = Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]);
  } catch {
    throw new WrongSecretError("Wrong secret");
  }
  return createPrivateKey({ key: der, format: "der", type: "pkcs8" });
}
