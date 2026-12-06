// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign, verify } from "node:crypto";

import { PHIS_SIGNED_PAYLOAD_TAG, encodePhisSignedPayload, readPhisSignature } from "../dist/packages.js";

const subject = {
  kind: "package",
  name: "@acme/crm",
  version: "2.1.0",
  sha256: "9f2c".padEnd(64, "0"),
  keyId: "phisys-2026-1",
  alg: "ed25519",
  signedAt: "2026-12-06T10:00:00Z",
};

test("the payload is the tag and the seven fields, one per line", () => {
  assert.equal(
    encodePhisSignedPayload(subject),
    `${PHIS_SIGNED_PAYLOAD_TAG}\npackage\n@acme/crm\n2.1.0\n${subject.sha256}\nphisys-2026-1\ned25519\n2026-12-06T10:00:00Z\n`,
  );
});

test("a field with a line break cannot be encoded", () => {
  assert.throws(() => encodePhisSignedPayload({ ...subject, name: "@acme/crm\nfile" }));
});

test("an Ed25519 signature over the payload reads back and verifies, and binds the subject", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const value = sign(null, Buffer.from(encodePhisSignedPayload(subject), "utf8"), privateKey).toString("base64");
  const { signature, issue } = readPhisSignature({ ...subject, value, extra: "ignored" });
  assert.equal(issue, null);
  assert.ok(verify(null, Buffer.from(encodePhisSignedPayload(signature), "utf8"), publicKey, Buffer.from(signature.value, "base64")));
  const other = { ...signature, name: "@acme/backup-tool" };
  assert.ok(!verify(null, Buffer.from(encodePhisSignedPayload(other), "utf8"), publicKey, Buffer.from(signature.value, "base64")));
});

test("a signature document of the wrong shape names its first bad field", () => {
  const value = "A".repeat(86) + "==";
  assert.equal(readPhisSignature({ ...subject, value }).issue, null);
  assert.equal(readPhisSignature({ ...subject, kind: "archive", value }).issue, "kind");
  assert.equal(readPhisSignature({ ...subject, name: "two words", value }).issue, "name");
  assert.equal(readPhisSignature({ ...subject, sha256: "ABC", value }).issue, "sha256");
  assert.equal(readPhisSignature({ ...subject, keyId: "key/1", value }).issue, "keyId");
  assert.equal(readPhisSignature({ ...subject, alg: "rsa", value }).issue, "alg");
  assert.equal(readPhisSignature({ ...subject, signedAt: "2026-12-06", value }).issue, "signedAt");
  assert.equal(readPhisSignature({ ...subject, value: "short" }).issue, "value");
  assert.equal(readPhisSignature(null).issue, "not an object");
});
