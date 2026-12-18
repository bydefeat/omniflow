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

export type PersonSignInput = {
  pdf: Uint8Array;
  slot: SignatureSlot;
  signerUserId: string;
  pin: string;
  appearance: SignAppearance;
  reason: string;
};

export type OrganizationSignInput = {
  pdf: Uint8Array;
  slot: SignatureSlot;
  sealPng?: Uint8Array;
  reason: string;
};

export type SignResult = {
  pdf: Uint8Array;
  certificateId: string;
  sha256: string;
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
};

export type VerifyResult = {
  valid: boolean;
  signatures: VerifiedSignature[];
  problems: string[];
};
