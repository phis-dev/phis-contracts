// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  PHIS_ADDON_EVENTS_STALL_MINUTES_DEFAULT,
  PHIS_ADDON_EVENTS_STALL_MINUTES_MAX,
  PHIS_ADDON_EVENTS_STALL_MINUTES_MIN,
  readPhisAddonEventDelivery,
} from "../dist/addon.js";
import { validatePhisAddonManifestAccess } from "../dist/levels.js";

const issuesOf = (value) => readPhisAddonEventDelivery(value).issues.join("\n");

test("the stall threshold is a whole number of minutes, 10 to 1440, 30 where absent", () => {
  assert.equal(PHIS_ADDON_EVENTS_STALL_MINUTES_MIN, 10);
  assert.equal(PHIS_ADDON_EVENTS_STALL_MINUTES_MAX, 1440);
  assert.equal(PHIS_ADDON_EVENTS_STALL_MINUTES_DEFAULT, 30);
  assert.deepEqual(readPhisAddonEventDelivery(undefined), { eventDelivery: undefined, issues: [] });
  for (const minutes of [10, 30, 1440]) {
    assert.deepEqual(readPhisAddonEventDelivery({ stallAfterMinutes: minutes }), { eventDelivery: { stallAfterMinutes: minutes }, issues: [] });
  }
  for (const minutes of [5, 9, 1441, 0, -30, 30.5, "30", null, Number.NaN]) {
    assert.match(issuesOf({ stallAfterMinutes: minutes }), /stallAfterMinutes: must be a whole number of minutes, 10 to 1440/u, String(minutes));
  }
});

test("an eventDelivery is an object that declares something and nothing unknown", () => {
  assert.match(issuesOf(30), /must be an object with stallAfterMinutes/u);
  assert.match(issuesOf([]), /must be an object/u);
  assert.match(issuesOf({}), /declares nothing/u);
  assert.match(issuesOf({ stallAfterMinutes: 30, retries: 3 }), /unknown property "retries"/u);
  assert.equal(readPhisAddonEventDelivery({ stallAfterMinutes: 3 }).eventDelivery, undefined);
});

test("the manifest check reads it, and only beside eventHandlers", () => {
  const manifest = (over = {}) => ({
    addonId: "@phis/example",
    name: "Example",
    requiredCoreCapabilities: [],
    apiRoutes: [],
    eventHandlers: [{ id: "on-user", event: "user.changed", handler: "onUser" }],
    eventDelivery: { stallAfterMinutes: 120 },
    ...over,
  });
  assert.deepEqual(validatePhisAddonManifestAccess(manifest()), []);
  assert.deepEqual(validatePhisAddonManifestAccess(manifest({ eventDelivery: undefined })), []);
  assert.match(validatePhisAddonManifestAccess(manifest({ eventDelivery: { stallAfterMinutes: 5 } })).join("\n"), /eventDelivery.stallAfterMinutes/u);
  assert.match(validatePhisAddonManifestAccess(manifest({ eventHandlers: undefined })).join("\n"), /eventDelivery: judges the delivery of events this Add-on handles/u);
  assert.match(validatePhisAddonManifestAccess(manifest({ eventHandlers: [] })).join("\n"), /declare eventHandlers or leave it out/u);
});
