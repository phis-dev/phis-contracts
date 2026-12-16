// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import { PHIS_ADDON_HOOK_DELIVERY_RETRIES } from "../dist/addon.js";
import { PHIS_BILLING_CUSTOMER_NUMBER_SERIES_KEY } from "../dist/billing.js";
import * as addonIndex from "../dist/addon-index.js";
import { PHIS_NOTICE_AUDIENCE_ADMINS } from "../dist/notices.js";
import { PHIS_THREAD_LOCKED_ERROR_CODE } from "../dist/threads.js";

// Values that cross a wire or sit in a manifest: renaming one is a break, so it is one on purpose.
test("fixed values keep their spelling", () => {
  assert.deepEqual(PHIS_ADDON_HOOK_DELIVERY_RETRIES, ["onFailure"]);
  assert.equal(PHIS_NOTICE_AUDIENCE_ADMINS, "admins");
  assert.equal(PHIS_THREAD_LOCKED_ERROR_CODE, "thread_locked");
  // The customer number series is named by this key in the Accounting Area, the CLI and the database's check.
  assert.equal(PHIS_BILLING_CUSTOMER_NUMBER_SERIES_KEY, "customer");
});

test("an Add-on reaches them through /addon", () => {
  assert.equal(addonIndex.PHIS_ADDON_HOOK_DELIVERY_RETRIES, PHIS_ADDON_HOOK_DELIVERY_RETRIES);
  assert.equal(addonIndex.PHIS_NOTICE_AUDIENCE_ADMINS, PHIS_NOTICE_AUDIENCE_ADMINS);
  assert.equal(addonIndex.PHIS_THREAD_LOCKED_ERROR_CODE, PHIS_THREAD_LOCKED_ERROR_CODE);
});

test("a hook opts in to redelivery with a known value, and only where a delivery has an id", async () => {
  const { validatePhisAddonManifestAccess } = await import("../dist/levels.js");
  const verification = (over = {}) => ({ scheme: "hmac-sha256", header: "x-hub-signature-256", prefix: "sha256=", secret: "webhook-secret",
    deliveryIdHeader: "x-github-delivery", deliveryRetry: "onFailure", ...over });
  const manifest = (over) => ({ addonId: "@phis/example", name: "Example", requiredCoreCapabilities: [], apiRoutes: [],
    hooks: [{ id: "github", method: "POST", path: "/github", handler: "onGithub", bodyLimitBytes: 1024, rateLimitClass: "webhook",
      timeoutMs: 10000, siteScoped: true, verification: verification(over) }] });
  assert.deepEqual(validatePhisAddonManifestAccess(manifest({})), []);
  assert.deepEqual(validatePhisAddonManifestAccess(manifest({ deliveryRetry: undefined })), []);
  assert.match(validatePhisAddonManifestAccess(manifest({ deliveryRetry: "always" })).join("\n"), /deliveryRetry: must be one of onFailure/u);
  assert.match(validatePhisAddonManifestAccess(manifest({ deliveryRetry: true })).join("\n"), /must be one of onFailure/u);
  assert.match(validatePhisAddonManifestAccess(manifest({ deliveryIdHeader: undefined })).join("\n"), /needs deliveryIdHeader/u);
});
