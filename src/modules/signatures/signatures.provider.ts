import { privateEncrypt, constants, type KeyObject } from "node:crypto";

export interface SigningProvider {
  certificateChain(): Promise<Uint8Array[]>;
  signDigest(digest: Uint8Array): Promise<Uint8Array>;
}

const SHA256_DIGEST_INFO = Buffer.from("3031300d060960864801650304020105000420", "hex");

export class InternalCaProvider implements SigningProvider {
  constructor(
    private readonly privateKey: KeyObject,
    private readonly chain: Uint8Array[],
  ) {}

  async certificateChain() {
    return this.chain;
  }

  async signDigest(digest: Uint8Array) {
    if (digest.length !== 32) throw new Error("Expected a SHA-256 digest");
    const block = Buffer.concat([SHA256_DIGEST_INFO, digest]);
    return new Uint8Array(privateEncrypt({ key: this.privateKey, padding: constants.RSA_PKCS1_PADDING }, block));
  }
}
