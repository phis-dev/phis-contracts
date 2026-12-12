// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import * as addon from "../dist/addon.js";
import * as capabilities from "../dist/capabilities.js";
import { PHIS_ADDON_EVENTS, PHIS_CORE_CAPABILITIES } from "../dist/core.js";
import { validatePhisAddonManifestAccess } from "../dist/levels.js";

const field = (over = {}) => ({ name: "apiKey", label: "API key", flags: 0, ...over });
const kind = (over = {}) => ({
  key: "registrar.ionos", label: "IONOS", description: "From the IONOS developer portal.",
  fields: [field()], flags: 0, ...over,
});
const manifest = (over = {}) => ({
  addonId: "@acme/domains", name: "Domains", requiredCoreCapabilities: [PHIS_CORE_CAPABILITIES.secrets], ...over,
});

/* ---------------------------------------------------------------------------------------------- */
/* secretKinds                                                                                    */
/* ---------------------------------------------------------------------------------------------- */

test("absent secretKinds and secretUses are no issue", () => {
  assert.deepEqual(addon.readPhisAddonSecretKinds(undefined), { kinds: [], issues: [] });
  assert.deepEqual(addon.readPhisAddonSecretUses(undefined), { uses: [], issues: [] });
});

test("a well-formed kind reads back, with Public and Multiline and a maxLength", () => {
  const input = [kind({
    flags: addon.PhisAddonSecretKindFlag.ManagerMayManage | addon.PhisAddonSecretKindFlag.Shareable,
    fields: [
      field({ name: "key", flags: addon.PhisAddonSecretFieldFlag.Multiline, maxLength: 16384 }),
      field({ name: "prefix", flags: addon.PhisAddonSecretFieldFlag.Public | addon.PhisAddonSecretFieldFlag.Optional, description: "Public prefix." }),
    ],
  })];
  const { kinds, issues } = addon.readPhisAddonSecretKinds(input);
  assert.deepEqual(issues, []);
  assert.deepEqual(kinds, input);
});

test("kind keys are unique, patterned and the kind needs its texts", () => {
  const dup = addon.readPhisAddonSecretKinds([kind(), kind()]);
  assert.ok(dup.issues.some((i) => /already another kind's/u.test(i)));
  assert.deepEqual(dup.kinds, []);
  assert.ok(addon.readPhisAddonSecretKinds([kind({ key: "Registrar" })]).issues.some((i) => /key must match/u.test(i)));
  assert.ok(addon.readPhisAddonSecretKinds([kind({ key: "a".repeat(49) })]).issues.length > 0);
  assert.ok(addon.readPhisAddonSecretKinds([kind({ description: "" })]).issues.some((i) => /description/u.test(i)));
  assert.ok(addon.readPhisAddonSecretKinds([kind({ extra: 1 })]).issues.some((i) => /unknown property "extra"/u.test(i)));
  assert.ok(addon.readPhisAddonSecretKinds([kind({ flags: 4 })]).issues.some((i) => /flags/u.test(i)));
  assert.ok(addon.readPhisAddonSecretKinds("x").issues.length > 0);
});

test("fields: 1 to 8, unique ignoring case, patterned, at least one non-Public", () => {
  assert.ok(addon.readPhisAddonSecretKinds([kind({ fields: [] })]).issues.some((i) => /1 to 8/u.test(i)));
  const nine = Array.from({ length: 9 }, (_, n) => field({ name: `f${n}` }));
  assert.ok(addon.readPhisAddonSecretKinds([kind({ fields: nine })]).issues.some((i) => /1 to 8/u.test(i)));
  const eight = Array.from({ length: 8 }, (_, n) => field({ name: `f${n}` }));
  assert.deepEqual(addon.readPhisAddonSecretKinds([kind({ fields: eight })]).issues, []);
  const clash = addon.readPhisAddonSecretKinds([kind({ fields: [field({ name: "Token" }), field({ name: "token" })] })]);
  assert.ok(clash.issues.some((i) => /ignoring case/u.test(i)));
  for (const name of ["1abc", "a_b", "a.b", "", "a".repeat(33)]) {
    assert.ok(addon.readPhisAddonSecretKinds([kind({ fields: [field({ name })] })]).issues.length > 0, name);
  }
  const allPublic = addon.readPhisAddonSecretKinds([kind({ fields: [field({ flags: addon.PhisAddonSecretFieldFlag.Public })] })]);
  assert.ok(allPublic.issues.some((i) => /not Public/u.test(i)));
  assert.ok(addon.readPhisAddonSecretKinds([kind({ fields: [field({ flags: 8 })] })]).issues.length > 0);
});

test("maxLength is a whole number to 16384", () => {
  assert.deepEqual(addon.readPhisAddonSecretKinds([kind({ fields: [field({ maxLength: 16384 })] })]).issues, []);
  for (const maxLength of [0, -1, 16385, 1.5, "10"]) {
    assert.ok(addon.readPhisAddonSecretKinds([kind({ fields: [field({ maxLength })] })]).issues.some((i) => /maxLength/u.test(i)), String(maxLength));
  }
  assert.equal(addon.PHIS_ADDON_SECRET_FIELD_MAX_LENGTH_DEFAULT, 4096);
});

test("secretUses: owner id, kind pattern, not itself, no repeats", () => {
  const ok = addon.readPhisAddonSecretUses([{ from: "@acme/mail", kind: "smtp.relay" }], "@acme/domains");
  assert.deepEqual(ok.issues, []);
  assert.ok(addon.readPhisAddonSecretUses([{ from: "acme", kind: "x" }]).issues.length > 0);
  assert.ok(addon.readPhisAddonSecretUses([{ from: "@acme/domains", kind: "x" }], "@acme/domains").issues.some((i) => /own kinds/u.test(i)));
  assert.ok(addon.readPhisAddonSecretUses([{ from: "@a/b", kind: "X" }]).issues.length > 0);
  assert.ok(addon.readPhisAddonSecretUses([{ from: "@a/b", kind: "x" }, { from: "@a/b", kind: "x" }]).issues.some((i) => /already declared/u.test(i)));
});

/* ---------------------------------------------------------------------------------------------- */
/* Manifest validation                                                                            */
/* ---------------------------------------------------------------------------------------------- */

test("secrets names may not start with i., in any case", () => {
  const secrets = (name) => [{ name, scope: "site", description: "d", flags: 0 }];
  assert.deepEqual(validatePhisAddonManifestAccess(manifest({ secrets: secrets("api-key") })), []);
  assert.ok(validatePhisAddonManifestAccess(manifest({ secrets: secrets("i.abc.token") })).some((i) => /may not start with "i\."/u.test(i)));
  assert.ok(validatePhisAddonManifestAccess(manifest({ secrets: secrets("I.abc") })).length > 0);
});

test("declaring secretKinds or secretUses requires secrets:v1", () => {
  const bare = { addonId: "@acme/domains", name: "Domains", requiredCoreCapabilities: [] };
  assert.ok(validatePhisAddonManifestAccess({ ...bare, secretKinds: [kind()] }).some((i) => /requires @phis\/server\/secrets:v1/u.test(i)));
  assert.ok(validatePhisAddonManifestAccess({ ...bare, secretUses: [{ from: "@a/b", kind: "x" }] }).some((i) => /secrets:v1/u.test(i)));
  assert.deepEqual(validatePhisAddonManifestAccess(manifest({ secretKinds: [kind()], secretUses: [{ from: "@a/b", kind: "x" }] })), []);
});

test("ManagerMayManage needs the Manager level on the ladder", () => {
  const flagged = kind({ flags: addon.PhisAddonSecretKindFlag.ManagerMayManage });
  assert.ok(validatePhisAddonManifestAccess(manifest({ secretKinds: [flagged] })).some((i) => /Manager level/u.test(i)));
  const ladder = {
    levels: 9, levelDescriptions: { member: "See it.", manager: "Run it." }, sourceLocale: "en",
  };
  assert.deepEqual(validatePhisAddonManifestAccess(manifest({ ...ladder, secretKinds: [flagged] })), []);
});

test("malformed kinds surface through the manifest validator", () => {
  assert.ok(validatePhisAddonManifestAccess(manifest({ secretKinds: [kind(), kind()] })).some((i) => /secretKinds\[1\]/u.test(i)));
});

/* ---------------------------------------------------------------------------------------------- */
/* Instances                                                                                      */
/* ---------------------------------------------------------------------------------------------- */

test("an instance's field rows are named i.<uuid32>.<field lowercased>", () => {
  const name = capabilities.phisSecretInstanceFieldName("0F8FAD5B-D9CB-469F-A165-70867728950E", "ApiKey");
  assert.equal(name, "i.0f8fad5bd9cb469fa16570867728950e.apikey");
  assert.equal(capabilities.isPhisSecretInstanceFieldName(name), true);
  assert.equal(capabilities.isPhisSecretInstanceFieldName("api-key"), false);
});

test("an instance refusal is read by name and code", () => {
  const refusal = (name, code) => Object.assign(new Error("refused"), { name, code });
  assert.equal(capabilities.isPhisSecretInstanceError(refusal("PhisSecretInstanceError", "unreadable")), true);
  assert.equal(capabilities.isPhisSecretInstanceError(refusal("PhisCdnError", "unreadable")), false);
  assert.equal(capabilities.isPhisSecretInstanceError({ name: "PhisSecretInstanceError", code: "invalid" }), false);
});

test("the instance event is Core's, bare-named", () => {
  assert.equal(PHIS_ADDON_EVENTS.secretInstanceChanged, "secret-instance.changed");
  assert.equal(capabilities.PhisSecretKindViewFlag.MayManage, 1);
  assert.equal(capabilities.PHIS_SECRET_INSTANCE_UNUSED_PURGE_DAYS, 7);
});
