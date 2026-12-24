// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import * as memberToken from "../dist/member-token.js";

test("the scope bits fill the mask and a token has one shape", () => {
  const bits = Object.values(memberToken.PhiMemberTokenScope);
  assert.equal(bits.reduce((mask, bit) => mask | bit, 0), memberToken.PHI_MEMBER_TOKEN_SCOPE_MASK);
  assert.equal(new Set(bits).size, bits.length);
  const token = `${memberToken.PHI_MEMBER_TOKEN_PREFIX}_${"a".repeat(32)}_${"b".repeat(64)}`;
  assert.match(token, memberToken.PHI_MEMBER_TOKEN_PATTERN);
  assert.doesNotMatch(`${token}0`, memberToken.PHI_MEMBER_TOKEN_PATTERN);
});
