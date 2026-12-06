// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import { isPhisEntitlementError } from "../dist/entitlements.js";
import { isPhisProductError } from "../dist/products.js";
import { PHIS_CDN_PUT_MAX_BYTES } from "../dist/cdn.js";

const refusal = (name, code) => Object.assign(new Error("refused"), { name, code });

test("an entitlements refusal is read by its name and code, not by its class or message", () => {
  assert.equal(isPhisEntitlementError(refusal("PhisEntitlementError", "delivery_claimed")), true);
  assert.equal(isPhisEntitlementError(refusal("PhisEntitlementError", "forbidden")), true);
  assert.equal(isPhisEntitlementError(refusal("PhisProductError", "forbidden")), false);
  assert.equal(isPhisEntitlementError(refusal("PhisEntitlementError", undefined)), false);
  assert.equal(isPhisEntitlementError(new Error("... (forbidden)")), false);
  assert.equal(isPhisEntitlementError({ name: "PhisEntitlementError", code: "forbidden" }), false);
  assert.equal(isPhisEntitlementError(null), false);
});

test("a products refusal is read alike", () => {
  assert.equal(isPhisProductError(refusal("PhisProductError", "invalid_state")), true);
  assert.equal(isPhisProductError(refusal("PhisEntitlementError", "invalid_state")), false);
  assert.equal(isPhisProductError("PhisProductError"), false);
});

test("a put takes at most 16 MiB", () => {
  assert.equal(PHIS_CDN_PUT_MAX_BYTES, 16 * 1024 * 1024);
});
