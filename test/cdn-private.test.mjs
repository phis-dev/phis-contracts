// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import * as addon from "../dist/addon.js";
import * as cdn from "../dist/cdn.js";
import { PHIS_CORE_CAPABILITIES } from "../dist/core.js";
import { validatePhisAddonManifestAccess } from "../dist/levels.js";

/* ---------------------------------------------------------------------------------------------- */
/* CDN: private files and delivery                                                                */
/* ---------------------------------------------------------------------------------------------- */

test("the private file tier's bits and bounds", () => {
  assert.equal(cdn.PhisCdnFileFlag.Private, 1);
  assert.equal(cdn.PHIS_CDN_FILE_FLAG_MASK, 1);
  assert.equal(cdn.PhisCdnQueryFlag.IncludePrivate, 1);
  assert.equal(cdn.PHIS_CDN_REQUIRES_MAX, 20);
  assert.equal(cdn.PhisCdnMintFlag.Resume, 1);
  assert.equal(cdn.PhisCdnAdminFlags.SignsAddresses, 2);
  assert.equal(cdn.PhisCdnAdminFlags.VerifiesSha256, 1);
});

test("mint lifetime keeps the signed-download bounds", () => {
  assert.equal(cdn.PHIS_CDN_MINT_TTL_DEFAULT_SECONDS, 300);
  assert.equal(cdn.PHIS_CDN_MINT_TTL_MIN_SECONDS, 60);
  assert.equal(cdn.PHIS_CDN_MINT_TTL_MAX_SECONDS, 3600);
});

test("a signed address's payload is the secure_link_md5 text, and its path cannot be a key", () => {
  assert.equal(cdn.phisCdnSignedPayload(1800000000, "/.p/app/1.0/app.dmg", "abcdef0123456789", "s3cret"),
    "1800000000|/.p/app/1.0/app.dmg|abcdef0123456789 s3cret");
  assert.equal(cdn.PHIS_CDN_SIGNED_PAYLOAD_SEPARATOR, "|");
  // The separator is in no key and no nonce, so a longer path cannot take the nonce's first characters.
  assert.equal(cdn.PHIS_CDN_KEY_SEGMENT_PATTERN.test("a|b"), false);
  assert.equal(cdn.PHIS_CDN_KEY_VERSION_PATTERN.test("1|2"), false);
  assert.notEqual(cdn.phisCdnSignedPayload(1800000000, "/.p/app/1/x.zip.sig", "abcdef0123456789", "s3cret"),
    cdn.phisCdnSignedPayload(1800000000, "/.p/app/1/x.zip", ".sigabcdef0123456789", "s3cret"));
  assert.equal(cdn.PHIS_CDN_SIGNED_PATH_PREFIX, "/.p/");
  assert.equal(cdn.PHIS_CDN_KEY_SEGMENT_PATTERN.test(".p"), false);
  assert.deepEqual(cdn.PHIS_CDN_SIGNED_PARAMS, { expires: "e", nonce: "n", signature: "s" });
});

test("the paid-period rule is reserved, and a CDN refusal is read by name and code", () => {
  assert.equal(cdn.PhisCdnAccessFlag.PublishedWithinPaidPeriod, 1);
  assert.equal(cdn.PHIS_CDN_ACCESS_FLAG_MASK, 1);
  const refusal = (name, code) => Object.assign(new Error("refused"), { name, code });
  assert.equal(cdn.isPhisCdnError(refusal("PhisCdnError", "forbidden")), true);
  assert.equal(cdn.isPhisCdnError(refusal("PhisProductError", "forbidden")), false);
});

test("cdn-deliver:v1 is named for Core", () => {
  assert.equal(PHIS_CORE_CAPABILITIES.cdnDeliver, "@phis/server/cdn-deliver:v1");
});

test("the cdn descriptor: strict, and its capabilities are required", () => {
  const reason = { reason: "Lists gated installers." };
  assert.deepEqual(addon.readPhisAddonCdnDescriptor(undefined), { cdn: undefined, issues: [] });
  assert.deepEqual(addon.readPhisAddonCdnDescriptor({ private: reason, deliver: { onBehalf: reason } }).issues, []);
  assert.deepEqual(addon.readPhisAddonCdnDescriptor({ deliver: {} }).issues, []);
  assert.ok(addon.readPhisAddonCdnDescriptor({}).issues.some((i) => /declares nothing/u.test(i)));
  assert.ok(addon.readPhisAddonCdnDescriptor({ private: { reason: "" } }).issues.length > 0);
  assert.ok(addon.readPhisAddonCdnDescriptor({ private: { reason: "x".repeat(201) } }).issues.length > 0);
  assert.ok(addon.readPhisAddonCdnDescriptor({ private: reason, other: 1 }).issues.some((i) => /unknown property/u.test(i)));
  assert.ok(addon.readPhisAddonCdnDescriptor({ deliver: { onBehalf: {} } }).issues.length > 0);
  assert.ok(addon.readPhisAddonCdnDescriptor({ deliver: { onBehalf: reason, x: 1 } }).issues.length > 0);
  assert.ok(addon.readPhisAddonCdnDescriptor("x").issues.length > 0);

  const bare = { addonId: "@acme/releases", name: "Releases", requiredCoreCapabilities: [] };
  assert.ok(validatePhisAddonManifestAccess({ ...bare, cdn: { private: reason } }).some((i) => /cdn\.private: requires/u.test(i)));
  assert.ok(validatePhisAddonManifestAccess({ ...bare, cdn: { deliver: {} } }).some((i) => /cdn\.deliver: requires/u.test(i)));
  const both = { ...bare, requiredCoreCapabilities: [PHIS_CORE_CAPABILITIES.cdn, PHIS_CORE_CAPABILITIES.cdnDeliver] };
  assert.deepEqual(validatePhisAddonManifestAccess({ ...both, cdn: { private: reason, deliver: { onBehalf: reason } } }), []);
});
