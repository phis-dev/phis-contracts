// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import { PHIS_ADDON_HOOK_DELIVERY_RETRIES } from "../dist/addon.js";
import * as addonIndex from "../dist/addon-index.js";
import { PHIS_NOTICE_AUDIENCE_ADMINS } from "../dist/notices.js";
import { PHIS_THREAD_LOCKED_ERROR_CODE } from "../dist/threads.js";

// Values that cross a wire or sit in a manifest: renaming one is a break, so it is one on purpose.
test("fixed values keep their spelling", () => {
  assert.deepEqual(PHIS_ADDON_HOOK_DELIVERY_RETRIES, ["onFailure"]);
  assert.equal(PHIS_NOTICE_AUDIENCE_ADMINS, "admins");
  assert.equal(PHIS_THREAD_LOCKED_ERROR_CODE, "thread_locked");
});

test("an Add-on reaches them through /addon", () => {
  assert.equal(addonIndex.PHIS_ADDON_HOOK_DELIVERY_RETRIES, PHIS_ADDON_HOOK_DELIVERY_RETRIES);
  assert.equal(addonIndex.PHIS_NOTICE_AUDIENCE_ADMINS, PHIS_NOTICE_AUDIENCE_ADMINS);
  assert.equal(addonIndex.PHIS_THREAD_LOCKED_ERROR_CODE, PHIS_THREAD_LOCKED_ERROR_CODE);
});
