import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PHIS_ADDON_EMAIL_PROOFS_MAX,
  isPhisEmailProofError,
  phisMailLineReadsAsLink,
  readPhisAddonEmailProofs,
} from "../dist/email-proof.js";
import { PHIS_CORE_CAPABILITIES } from "../dist/core.js";
import { validatePhisAddonManifestAccess } from "../dist/levels.js";
import { readPhisAddonEmailProofs as fromAddon } from "../dist/addon-index.js";

const entry = (over = {}) => ({ purpose: "checkout", description: "A guest confirms the address of an order.", ...over });
const issuesOf = (value) => readPhisAddonEmailProofs(value).issues;

test("email-proof:v1 is a capability, exported through /addon too", () => {
  assert.equal(PHIS_CORE_CAPABILITIES.emailProof, "@phis/server/email-proof:v1");
  assert.equal(fromAddon, readPhisAddonEmailProofs);
});

test("a valid list reads as it is; absent is none", () => {
  const list = [entry({ mailLine: "You need it to finish your order." }), entry({ purpose: "booking.guest-1" })];
  assert.deepEqual(readPhisAddonEmailProofs(list), { emailProofs: list, issues: [] });
  assert.deepEqual(readPhisAddonEmailProofs(undefined), { emailProofs: [], issues: [] });
});

test("the reader is strict", () => {
  for (const value of [
    {},
    ["checkout"],
    [entry({ other: 1 })],
    [entry(), entry()],
    Array.from({ length: PHIS_ADDON_EMAIL_PROOFS_MAX + 1 }, (_, index) => entry({ purpose: `p${index}` })),
    [entry({ purpose: "Checkout" })],
    [entry({ purpose: "a".repeat(65) })],
    [entry({ description: "" })],
    [entry({ description: " padded " })],
    [entry({ description: "d".repeat(501) })],
    [entry({ mailLine: "" })],
    [entry({ mailLine: "m".repeat(301) })],
    [entry({ mailLine: "two\nlines" })],
    [entry({ mailLine: "See https://example.invalid." })],
    [entry({ mailLine: "See WWW.example.invalid." })],
    [entry({ mailLine: "Your code is %1." })],
  ]) {
    const read = readPhisAddonEmailProofs(value);
    assert.ok(read.issues.length > 0, JSON.stringify(value).slice(0, 80));
    assert.deepEqual(read.emailProofs, []);
  }
  assert.deepEqual(issuesOf([entry({ purpose: "a".repeat(64), description: "d".repeat(500), mailLine: "m".repeat(300) })]), []);
});

test("a mail line holds nothing that reads as a link", () => {
  for (const line of ["Pay at evil.example/x", "Write to help@evil.example", "See WWW.x", "https://x", "Call tel:123",
    "Go to 203.0.113.9 now", "Visit ｅvil．example", "See bücher.example"]) {
    assert.equal(phisMailLineReadsAsLink(line), true, line);
    assert.equal(issuesOf([entry({ mailLine: line })]).length, 1, line);
  }
  for (const line of ["You need it to finish your order.", "You'll need it, e.g. for the order no. 5.",
    "Sie brauchen ihn z.B. für die Bestellung.", "注文を完了するために必要です。次へ"]) {
    assert.equal(phisMailLineReadsAsLink(line), false, line);
    assert.deepEqual(issuesOf([entry({ mailLine: line })]), [], line);
  }
});

test("the manifest states purposes exactly with the capability", () => {
  const manifest = (over) => ({ addonId: "@acme/shop", name: "Shop", requiredCoreCapabilities: [], apiRoutes: [], ...over });
  const about = (value) => validatePhisAddonManifestAccess(manifest(value)).filter((issue) => issue.startsWith("emailProofs"));
  const required = [PHIS_CORE_CAPABILITIES.emailProof];
  const must = "emailProofs: must state at least one purpose with @phis/server/email-proof:v1";
  assert.deepEqual(about({ requiredCoreCapabilities: required }), [must]);
  assert.deepEqual(about({ requiredCoreCapabilities: required, emailProofs: [] }), [must]);
  assert.deepEqual(about({ emailProofs: [entry()] }), ["emailProofs: requires @phis/server/email-proof:v1 in requiredCoreCapabilities"]);
  assert.deepEqual(about({ requiredCoreCapabilities: required, emailProofs: [entry()] }), []);
  assert.equal(about({ requiredCoreCapabilities: required, emailProofs: [entry({ extra: true })] }).length, 1);
});

test("a refusal is known by its name and code", () => {
  const refusal = Object.assign(new Error("no"), { name: "PhisEmailProofError", code: "forbidden" });
  assert.equal(isPhisEmailProofError(refusal), true);
  assert.equal(isPhisEmailProofError(new Error("no")), false);
  assert.equal(isPhisEmailProofError({ name: "PhisEmailProofError", code: "forbidden" }), false);
});
