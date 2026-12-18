import type { db } from "@/shared/libs/db.lib";

export type SignTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type SignatureSlot = {
  name: string;
  page: number;
  rect: [x: number, y: number, width: number, height: number];
};

export type SignMode = "DIRECT" | "KT" | "TL" | "TUQ";

export type SignAppearance = {
  signerName: string;
  title: string;
  mode: SignMode;
  signedAt: Date;
  imagePng?: Uint8Array;
};

export type SignConsent = {
  statement: string;
  previewSha256: string;
};

export type PersonSignInput = {
  pdf: Uint8Array;
  slot: SignatureSlot;
  signerUserId: string;
  pin: string;
  appearance: SignAppearance;
  reason: string;
  onBehalfOfUserId?: string;
  consent?: SignConsent;
  tx?: SignTx;
};

export type OrganizationSignInput = {
  pdf: Uint8Array;
  slot: SignatureSlot;
  sealPng?: Uint8Array;
  reason: string;
  actorUserId?: string;
  consent?: SignConsent;
  tx?: SignTx;
};

export type SignResult = {
  pdf: Uint8Array;
  certificateId: string;
  sha256: string;
  recordId: string;
};

export type SignatureRecordInfo = {
  signerName: string | null;
  mode: SignMode;
  onBehalfOfName: string | null;
  authorizationNumber: string | null;
  legalRepresentative: string | null;
  consentStatement: string | null;
  ipAddress: string | null;
  signedAt: Date;
};

export type VerifiedSignature = {
  fieldName: string;
  signerName: string;
  organization: string | null;
  signedAt: Date | null;
  certificateSerial: string;
  integrityValid: boolean;
  chainValid: boolean;
  revoked: boolean;
  coversWholeFile: boolean;
  revisionSha256: string;
  record?: SignatureRecordInfo | null;
};

export type VerifyResult = {
  valid: boolean;
  signatures: VerifiedSignature[];
  problems: string[];
};
