// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import * as renderer from "../dist/billing-renderer.js";
import * as addonIndex from "../dist/addon-index.js";
import { PHIS_SERVICE_INTERFACE_DIGESTS, PHIS_SERVICE_INTERFACE_VERSIONS, PHIS_SERVICE_KINDS } from "../dist/core.js";

test("the billing renderer is a service kind of Core's, at interface version 1 with its recipe's digest", () => {
  const kind = PHIS_SERVICE_KINDS.billingRenderer;
  assert.equal(kind, "@phis/server/service/billing-renderer");
  assert.equal(PHIS_SERVICE_INTERFACE_VERSIONS[kind], 1);
  assert.equal(PHIS_SERVICE_INTERFACE_DIGESTS[kind], createHash("sha256").update(`phi-server-service-kind:${kind}:v1`).digest("hex"));
});

test("a rendering is bounded at 10 MiB and a logo at 1 MiB", () => {
  assert.equal(renderer.PHIS_BILLING_RENDER_MAX_BYTES, 10 * 1024 * 1024);
  assert.equal(renderer.PHIS_BILLING_RENDER_LOGO_MAX_BYTES, 1024 * 1024);
});

test("what a renderer prints beyond text is a bit each", () => {
  assert.deepEqual(renderer.PhisBillingRendererFlag, { SwissQrBill: 1, EpcQr: 2, PdfA: 4, Preview: 8 });
  assert.deepEqual(renderer.PhisBillingRenderInputFlag, { Preview: 1 });
});

test("a renderer declares at most 200 words, keys of 64 and words of 1000 characters, recorded as a billing document's", () => {
  assert.equal(renderer.PHIS_BILLING_RENDERER_TEXTS_MAX, 200);
  assert.equal(renderer.PHIS_BILLING_RENDERER_TEXT_KEY_MAX, 64);
  assert.equal(renderer.PHIS_BILLING_RENDERER_TEXT_MAX, 1000);
  assert.equal(renderer.PHIS_BILLING_RENDERER_TEXTS_CONTEXT, "billing document");
});

test("a word may be qualified with a context of its own, kept below the billing document's", () => {
  assert.equal(renderer.PHIS_BILLING_RENDERER_TEXT_CONTEXT_MAX, 32);
  assert.equal(renderer.phisBillingRendererTextContext(), "billing document");
  assert.equal(renderer.phisBillingRendererTextContext(null), "billing document");
  assert.equal(renderer.phisBillingRendererTextContext("Switzerland, Liechtenstein"), "billing document, Switzerland, Liechtenstein");
  for (const qualifier of ["Switzerland, Liechtenstein", "Germany", "EU", "Österreich", "U.S."]) assert.equal(renderer.isPhisBillingRendererTextContext(qualifier), true, qualifier);
  for (const qualifier of ["", " Germany", "Germany ", "Ger:many", "[extern]", "a\nb", "x".repeat(33), 7, null]) {
    assert.equal(renderer.isPhisBillingRendererTextContext(qualifier), false, String(qualifier));
  }
});

test("/addon re-exports /billing-renderer", () => {
  assert.equal(addonIndex.PhisBillingRendererFlag, renderer.PhisBillingRendererFlag);
  assert.equal(addonIndex.PHIS_BILLING_RENDER_MAX_BYTES, renderer.PHIS_BILLING_RENDER_MAX_BYTES);
  assert.equal(addonIndex.PHIS_BILLING_RENDERER_TEXTS_CONTEXT, renderer.PHIS_BILLING_RENDERER_TEXTS_CONTEXT);
  assert.equal(addonIndex.phisBillingRendersPaymentRequest, renderer.phisBillingRendersPaymentRequest);
});

test("a renderer prints a payment request only while something is open", () => {
  const at = "2026-12-06T10:00:00.000Z";
  assert.equal(renderer.phisBillingRendersPaymentRequest(null), true);
  assert.equal(renderer.phisBillingRendersPaymentRequest({ state: "open", at, openMinor: "1000" }), true);
  assert.equal(renderer.phisBillingRendersPaymentRequest({ state: "partially-paid", at, openMinor: "400" }), true);
  assert.equal(renderer.phisBillingRendersPaymentRequest({ state: "paid", at, openMinor: "0" }), false);
  assert.equal(renderer.phisBillingRendersPaymentRequest({ state: "written-off", at, openMinor: "0" }), false);
  assert.equal(renderer.phisBillingRendersPaymentRequest({ state: "partially-paid", at, openMinor: "0" }), false);
});
