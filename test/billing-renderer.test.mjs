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
  assert.deepEqual(renderer.PhisBillingRendererFlag, { SwissQrBill: 1, EpcQr: 2, PdfA: 4 });
});

test("a renderer declares at most 200 words, keys of 64 and words of 1000 characters, recorded as a billing document's", () => {
  assert.equal(renderer.PHIS_BILLING_RENDERER_TEXTS_MAX, 200);
  assert.equal(renderer.PHIS_BILLING_RENDERER_TEXT_KEY_MAX, 64);
  assert.equal(renderer.PHIS_BILLING_RENDERER_TEXT_MAX, 1000);
  assert.equal(renderer.PHIS_BILLING_RENDERER_TEXTS_CONTEXT, "billing document");
});

test("/addon re-exports /billing-renderer", () => {
  assert.equal(addonIndex.PhisBillingRendererFlag, renderer.PhisBillingRendererFlag);
  assert.equal(addonIndex.PHIS_BILLING_RENDER_MAX_BYTES, renderer.PHIS_BILLING_RENDER_MAX_BYTES);
  assert.equal(addonIndex.PHIS_BILLING_RENDERER_TEXTS_CONTEXT, renderer.PHIS_BILLING_RENDERER_TEXTS_CONTEXT);
});
