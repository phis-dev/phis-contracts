// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import { phisBillingOpenMinor } from "../dist/billing.js";

const document = (total, creditedMinor, paymentState) => ({
  total: { currency: "CHF", minor: total },
  creditedMinor,
  paymentState,
});
const state = (value, paidMinor) => ({ state: value, paidMinor, at: "2026-12-06T10:00:00Z" });

test("an open invoice owes its total", () => {
  assert.equal(phisBillingOpenMinor(document("10000", "0", state("open", "0"))), "10000");
});

test("credit notes and settlements both reduce what is open", () => {
  assert.equal(phisBillingOpenMinor(document("10000", "2500", state("partially-paid", "3000"))), "4500");
});

test("a paid invoice owes nothing, and never less than nothing", () => {
  assert.equal(phisBillingOpenMinor(document("10000", "0", state("paid", "10000"))), "0");
  assert.equal(phisBillingOpenMinor(document("10000", "5000", state("paid", "6000"))), "0");
});

test("a written-off invoice and a document without a payment state owe nothing", () => {
  assert.equal(phisBillingOpenMinor(document("10000", "0", state("written-off", "2000"))), "0");
  assert.equal(phisBillingOpenMinor(document("10000", "0", null)), "0");
});
