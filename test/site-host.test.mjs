// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import * as host from "../dist/site-host.js";

const release = {
  releaseId: "r1",
  buildId: "b1",
  uiVersion: "1.0.0",
  siteCliVersion: "1.0.0",
  builtAt: "2026-01-02T03:04:05.000Z",
  packages: [{ name: "@acme/shop", version: "1.2.3" }],
  instances: ["1", "2"],
};
const report = { hostId: "web1", development: false, releases: [release] };

test("a build report is read as sent", () => {
  assert.deepEqual(host.readPhisSiteBuildReport(report), report);
});

test("a build report names the field it refuses", () => {
  const read = (change) => () => host.readPhisSiteBuildReport({ ...report, ...change });
  assert.throws(read({ development: "no" }), /development/);
  assert.throws(read({ extra: 1 }), /extra is not a property/);
  assert.throws(read({ releases: [release, release] }), /names "r1" twice/);
  assert.throws(read({ releases: [{ ...release, instances: ["one"] }] }), /releases\[0\]\.instances\[0\]/);
  assert.throws(read({ releases: [{ ...release, packages: [{ name: "@acme/shop" }] }] }), /packages\[0\]\.version/);
  const many = Array.from({ length: host.PHIS_SITE_BUILD_RELEASES_MAX + 1 }, (_, i) => ({ ...release, releaseId: `r${i}` }));
  assert.throws(read({ releases: many }), /at most 60/);
});

test("the host files and the Module list are read strictly", () => {
  const file = {
    formatVersion: 1,
    siteKey: "acme",
    sourcePath: "/srv/acme",
    staticPoolPath: "/srv/static",
    staticPoolReleases: 3,
    instances: [{ id: "single", port: 3000, linkPath: "/srv/acme/current", unit: "acme.service", runtimeDirectory: "acme" }],
  };
  assert.deepEqual(host.readPhisSiteHostFile(file), file);
  assert.throws(() => host.readPhisSiteHostFile({ ...file, formatVersion: 2 }), /formatVersion/);
  assert.deepEqual(host.readPhisHostFile({ formatVersion: 1 }), { formatVersion: 1 });
  assert.throws(() => host.readPhisHostFile({ formatVersion: 1, concurrentBuilds: 0 }), /concurrentBuilds/);
  const modules = { formatVersion: 1, modules: [{ packageName: "@acme/shop", origin: "resolved", spec: "^1.0.0" }] };
  assert.deepEqual(host.readPhisSiteModulesFile(modules), modules);
  assert.throws(
    () => host.readPhisSiteModulesFile({ formatVersion: 1, modules: [{ packageName: "@acme/shop", origin: "npm" }] }),
    /modules\[0\]\.origin/,
  );
});
