import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decryptField, encryptField } from "./field-crypto.lib";

describe("field-crypto.lib", () => {
  process.env.DEFEAT_FIELD_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

  it("round-trips, randomizes and binds ciphertext to its context", () => {
    const a = encryptField("0123456789", "bank-account");
    const b = encryptField("0123456789", "bank-account");
    assert.notEqual(a, b);
    assert.ok(!a.includes("0123456789"));
    assert.equal(decryptField(a, "bank-account"), "0123456789");
    assert.throws(() => decryptField(a, "other"));
  });

  it("detects tampering", () => {
    const sealed = encryptField("0123456789", "bank-account");
    const raw = Buffer.from(sealed.slice(3), "base64");
    raw[raw.length - 1] ^= 1;
    assert.throws(() => decryptField(`v1:${raw.toString("base64")}`, "bank-account"));
  });
});
