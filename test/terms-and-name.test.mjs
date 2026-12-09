// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import { PHIS_BILLING_DUE_DAYS_MAX, readPhisBillingTerms } from "../dist/billing.js";
import { PHIS_ADDON_NAME_MAX_LENGTH, readPhisAddonName } from "../dist/addon.js";
import { validatePhisAddonManifestAccess } from "../dist/levels.js";
import * as index from "../dist/addon-index.js";

test("billing terms: 0 to 90 whole days, nothing else", () => {
  assert.equal(PHIS_BILLING_DUE_DAYS_MAX, 90);
  assert.deepEqual(readPhisBillingTerms({ dueDays: 0 }), { terms: { dueDays: 0 }, issues: [] });
  assert.deepEqual(readPhisBillingTerms({ dueDays: 90 }).terms, { dueDays: 90 });
  for (const bad of [{ dueDays: -1 }, { dueDays: 91 }, { dueDays: 1.5 }, { dueDays: "30" }, {}, null, [], "x", { dueDays: 30, extra: 1 }]) {
    const read = readPhisBillingTerms(bad);
    assert.equal(read.terms, null, JSON.stringify(bad));
    assert.ok(read.issues.length > 0);
  }
});

test("billing terms are exported with the Add-on index", () => {
  assert.equal(typeof index.readPhisBillingTerms, "function");
  assert.equal(typeof index.readPhisAddonName, "function");
});

test("Add-on name: required, trimmed, 1 to 64 characters", () => {
  assert.equal(PHIS_ADDON_NAME_MAX_LENGTH, 64);
  assert.equal(readPhisAddonName(undefined).name, undefined);
  assert.ok(readPhisAddonName(undefined).issues.length > 0);
  assert.equal(readPhisAddonName("Shop").name, "Shop");
  assert.equal(readPhisAddonName("x".repeat(64)).issues.length, 0);
  for (const bad of ["", " ", " Shop", "Shop ", "x".repeat(65), 5, null]) {
    assert.ok(readPhisAddonName(bad).issues.length > 0, JSON.stringify(bad));
  }
});

test("the manifest validator reports a bad name and refuses a manifest without one", () => {
  const base = { addonId: "@phis/shop" };
  assert.ok(validatePhisAddonManifestAccess(base).some((issue) => /^name: is required/u.test(issue)));
  assert.deepEqual(validatePhisAddonManifestAccess({ ...base, name: "Shop" }), []);
  const issues = validatePhisAddonManifestAccess({ ...base, name: "  " });
  assert.ok(issues.some((issue) => issue.startsWith("name:")));
});
