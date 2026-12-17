import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PHIS_ACCESS_FIELDS,
  PHI_ACCESS_BATCH_MAX_RECORDS,
  PHI_ACCESS_RECORDS_PATH,
  PhisAccessFieldBit,
  PhisAccessRecordFlag,
} from "../dist/access-log.js";
import { PHIS_CORE_CAPABILITIES, PHIS_SERVICE_KINDS } from "../dist/core.js";

test("access-log:v1 is a capability and its parser kind a service kind", () => {
  assert.equal(PHIS_CORE_CAPABILITIES.accessLog, "@phis/server/access-log:v1");
  assert.equal(PHIS_SERVICE_KINDS.accessLog, "@phis/server/service/access-log");
});

test("the optional fields have one bit each, in the order of the list", () => {
  assert.deepEqual(PHIS_ACCESS_FIELDS.map((field) => PhisAccessFieldBit[field]), [1, 2, 4]);
});

test("record flags are distinct bits", () => {
  const bits = Object.values(PhisAccessRecordFlag);
  assert.equal(new Set(bits).size, bits.length);
  assert.ok(bits.every((bit) => Number.isInteger(Math.log2(bit))));
});

test("the Site's wire", () => {
  assert.equal(PHI_ACCESS_RECORDS_PATH, "/api/v1/access/records");
  assert.equal(PHI_ACCESS_BATCH_MAX_RECORDS, 500);
});
