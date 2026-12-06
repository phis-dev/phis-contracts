// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign, verify } from "node:crypto";

import {
  PHIS_SITE_IDENTITY_SIGNED_TAG,
  encodePhisSiteIdentitySignedText,
  isPhisSiteIdentityPurpose,
} from "../dist/site-identity.js";
import { PHIS_CORE_CAPABILITIES } from "../dist/core.js";

const digest = (payload) => createHash("sha256").update(payload).digest("base64url");
const text = (addonId, purpose, payload) =>
  Buffer.from(encodePhisSiteIdentitySignedText({ addonId, purpose, payloadSha256: digest(payload) }), "utf8");

test("the capability is named under Core", () => {
  assert.equal(PHIS_CORE_CAPABILITIES.siteIdentity, "@phis/server/site-identity:v1");
});

test("the signed text is the tag, the Add-on id, the purpose and the payload digest, each ending in LF", () => {
  const payloadSha256 = digest("hello");
  assert.equal(payloadSha256.length, 43);
  assert.equal(
    encodePhisSiteIdentitySignedText({ addonId: "@acme/crm", purpose: "licence.activate", payloadSha256 }),
    `${PHIS_SITE_IDENTITY_SIGNED_TAG}\n@acme/crm\nlicence.activate\n${payloadSha256}\n`,
  );
});

test("a signature verifies only for the Add-on id and purpose it was made for", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const signature = sign(null, text("@acme/crm", "licence.activate", "payload"), privateKey);
  assert.ok(verify(null, text("@acme/crm", "licence.activate", "payload"), publicKey, signature));
  assert.ok(!verify(null, text("@other/crm", "licence.activate", "payload"), publicKey, signature));
  assert.ok(!verify(null, text("@acme/crm", "licence.refresh", "payload"), publicKey, signature));
  assert.ok(!verify(null, text("@acme/crm", "licence.activate", "payload!"), publicKey, signature));
});

test("fields that could break a line or are not of their shape are refused", () => {
  const payloadSha256 = digest("x");
  assert.throws(() => encodePhisSiteIdentitySignedText({ addonId: "@acme/crm\nlicence", purpose: "a", payloadSha256 }));
  assert.throws(() => encodePhisSiteIdentitySignedText({ addonId: "acme", purpose: "a", payloadSha256 }));
  assert.throws(() => encodePhisSiteIdentitySignedText({ addonId: "@acme/crm", purpose: "a\nb", payloadSha256 }));
  assert.throws(() => encodePhisSiteIdentitySignedText({ addonId: "@acme/crm", purpose: "a", payloadSha256: "f".repeat(64) }));
});

test("a purpose is a short lowercase token", () => {
  for (const ok of ["a", "licence.activate", "proof-v1", "a".repeat(64)]) assert.ok(isPhisSiteIdentityPurpose(ok), ok);
  for (const bad of ["", "Licence", "1a", ".a", "a b", "a_b", "a".repeat(65), 7, null]) assert.ok(!isPhisSiteIdentityPurpose(bad), String(bad));
});
