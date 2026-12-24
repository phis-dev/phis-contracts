// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import * as payments from "../dist/payments.js";
import * as billing from "../dist/billing.js";
import * as billingRenderer from "../dist/billing-renderer.js";
import * as entitlements from "../dist/entitlements.js";
import * as users from "../dist/users.js";
import {
  PHIS_ADDON_EVENTS,
  PHIS_CORE_CAPABILITIES,
  PHIS_SERVICE_INTERFACE_DIGESTS,
  PHIS_SERVICE_INTERFACE_VERSIONS,
  PHIS_SERVICE_KINDS,
} from "../dist/core.js";
import * as products from "../dist/products.js";
import * as taxes from "../dist/taxes.js";
import { PhisTranslationProbeFlag, PhisTranslationResultFlag } from "../dist/translation.js";
import { PhiTimelineEntryFlag } from "../dist/timeline.js";
import { PhisMediaAssetV1Flag } from "../dist/media-library.js";
import { PhisMediaSourceProbeFlag } from "../dist/media-source.js";
import { PhisSupportForwardingProbeFlag, PhisSupportForwardRequestFlag, PhisSupportTicketEventFlag } from "../dist/support.js";
import { PhisMediaStorageProbeFlag, PhisMediaStorageProvisionFlag } from "../dist/media-storage.js";
import { PhiSearchIndexWriteResultFlag, PhiSearchSnippetSegmentFlag } from "../dist/search.js";
import { PhisThreadMessageFlag, PhisThreadReaderFlag } from "../dist/threads.js";
import { PhisAddonInstallationFlag, PhisAddonSecretFlag } from "../dist/addon.js";
import * as addonIndex from "../dist/addon-index.js";
import * as cdn from "../dist/cdn.js";

const flagObjects = {
  PhisThreadMessageFlag,
  PhisSupportTicketEventFlag,
  PhisPaymentFlag: payments.PhisPaymentFlag,
  PhisPaymentFeatureFlag: payments.PhisPaymentFeatureFlag,
  PhisPaymentStoredFeatureFlag: payments.PhisPaymentStoredFeatureFlag,
  PhisPaymentPricingFeatureFlag: payments.PhisPaymentPricingFeatureFlag,
  PhisPaymentSubscriptionFlag: payments.PhisPaymentSubscriptionFlag,
  PhisPaymentAdditionFlag: payments.PhisPaymentAdditionFlag,
  PhisPaymentScheduleFeatureFlag: payments.PhisPaymentScheduleFeatureFlag,
  PhisPaymentCurrencyFeatureFlag: payments.PhisPaymentCurrencyFeatureFlag,
  PhisPaymentDocumentFeatureFlag: payments.PhisPaymentDocumentFeatureFlag,
  PhisBillingDocumentFlag: billing.PhisBillingDocumentFlag,
  PhisBillingNumberSeriesFlag: billing.PhisBillingNumberSeriesFlag,
  PhisBillingRendererFlag: billingRenderer.PhisBillingRendererFlag,
  PhisBillingRenderInputFlag: billingRenderer.PhisBillingRenderInputFlag,
  PhisSiteAddressFlags: users.PhisSiteAddressFlags,
  PhisEntitlementFlag: entitlements.PhisEntitlementFlag,
  PhisEntitlementStateFlag: entitlements.PhisEntitlementStateFlag,
  PhisEntitlementListFlag: entitlements.PhisEntitlementListFlag,
  PhisProductFlag: products.PhisProductFlag,
  PhisTranslationProbeFlag,
  PhisTranslationResultFlag,
  PhiTimelineEntryFlag,
  PhisMediaAssetV1Flag,
  PhisMediaSourceProbeFlag,
  PhisSupportForwardingProbeFlag,
  PhisSupportForwardRequestFlag,
  PhisMediaStorageProbeFlag,
  PhisMediaStorageProvisionFlag,
  PhiSearchIndexWriteResultFlag,
  PhiSearchSnippetSegmentFlag,
  PhisThreadReaderFlag,
  PhisAddonInstallationFlag,
  PhisAddonSecretFlag,
  PhisTaxProviderFeatureFlag: taxes.PhisTaxProviderFeatureFlag,
  PhisTaxRateFlag: taxes.PhisTaxRateFlag,
  PhisTaxCalculationFlag: taxes.PhisTaxCalculationFlag,
  PhisTaxRateSourceFeatureFlag: taxes.PhisTaxRateSourceFeatureFlag,
  PhisCdnFileFlag: cdn.PhisCdnFileFlag,
};

for (const [name, flags] of Object.entries(flagObjects)) {
  test(`${name} is single bits from bit 0 on, each used once`, () => {
    assert.ok(flags, `${name} is exported`);
    const values = Object.values(flags);
    assert.ok(values.length > 0);
    values.forEach((value, index) => assert.equal(value, 1 << index, `${name} bit ${index}`));
  });
}

test("the switching and settlement flags have the bits the design names", () => {
  assert.equal(payments.PhisPaymentSubscriptionFlag.CustomerActionRequired, 1);
  assert.equal(payments.PhisPaymentSubscriptionFlag.CancelAtPeriodEnd, 2);
  assert.equal(payments.PhisPaymentSubscriptionFlag.TaxRefused, 4);
  assert.equal(payments.PhisPaymentPricingFeatureFlag.SplitsAmongPayees, 8);
  assert.equal(entitlements.PhisEntitlementStateFlag.Renews, 2);
  assert.equal(payments.PhisPaymentFeatureFlag.PartialRefund, 8);
  assert.equal(payments.PhisPaymentCurrencyFeatureFlag.SettlementRecords, 1);
  assert.equal(billing.PhisBillingDocumentFlag.Detached, 4);
  assert.equal(billing.PhisBillingNumberSeriesFlag.Used, 2);
});

test("billing:v1 is a Core capability with its event", () => {
  assert.equal(PHIS_CORE_CAPABILITIES.billing, "@phis/server/billing:v1");
  assert.equal(PHIS_ADDON_EVENTS.billingDocumentChanged, "billing-document.changed");
});

test("user.removed is a Core event, not a thread event", () => {
  assert.equal(PHIS_ADDON_EVENTS.userRemoved, "user.removed");
  assert.equal(Object.values(PHIS_ADDON_EVENTS).filter((event) => event === "user.removed").length, 1);
});

test("the limits are stated", () => {
  assert.equal(billing.PHIS_BILLING_DOCUMENT_NUMBER_MAX_LENGTH, 40);
  assert.equal(entitlements.PHIS_ENTITLEMENT_LIST_MAX, 500);
  assert.equal(entitlements.PHIS_ENTITLEMENT_NAMED_MAX, 100);
  assert.equal(entitlements.PHIS_ENTITLEMENT_DELIVERY_LABEL_MAX, 80);
});

test("a product's Counted and AccountRequired keep the bits a Site package proposal gives them", () => {
  assert.equal(products.PhisProductFlag.Counted, products.PhisSitePackageProductFlag.Counted);
  assert.equal(products.PhisProductFlag.AccountRequired, products.PhisSitePackageProductFlag.AccountRequired);
  assert.equal(products.PHIS_PRODUCT_TERMS_FLAG_MASK, products.PhisProductFlag.Free | products.PhisProductFlag.AccountRequired);
});

test("taxes:v1 is a Core capability, and taxes and tax rates are two service kinds", () => {
  assert.equal(PHIS_CORE_CAPABILITIES.taxes, "@phis/server/taxes:v1");
  assert.equal(PHIS_SERVICE_KINDS.taxes, "@phis/server/service/taxes");
  assert.equal(PHIS_SERVICE_KINDS.taxRates, "@phis/server/service/tax-rates");
  assert.equal(taxes.PHIS_TAX_RATES_PROVIDER_KEY, "@phis/server/taxes/rates");
  assert.equal(addonIndex.PHIS_TAX_RATES_PROVIDER_KEY, taxes.PHIS_TAX_RATES_PROVIDER_KEY, "/addon re-exports /taxes");
});

test("every service kind has interface version 1 and the digest its documented recipe gives", async () => {
  const { createHash } = await import("node:crypto");
  for (const kind of Object.values(PHIS_SERVICE_KINDS)) {
    assert.equal(PHIS_SERVICE_INTERFACE_VERSIONS[kind], 1, kind);
    const digest = createHash("sha256").update(`phi-server-service-kind:${kind}:v1`).digest("hex");
    assert.equal(PHIS_SERVICE_INTERFACE_DIGESTS[kind], digest, kind);
  }
});

test("0.11 adds its bits where the design names them", () => {
  assert.equal(entitlements.PhisEntitlementStateFlag.InGrace, 4);
  assert.equal(PhisMediaStorageProbeFlag.PresignedGet, 2);
  assert.equal(cdn.PhisCdnFileFlag.Private, 1);
});

test("the 0.11 limits are stated", () => {
  assert.equal(products.PHIS_PRODUCT_ID_MAX, 255);
  assert.equal(billing.PHIS_BILLING_SETTLEMENTS_MAX, 100);
  assert.deepEqual(billing.PHIS_BILLING_PAYMENT_CODE_MAX_BYTES, { "swiss-qr-bill": 997, "epc-qr": 331 });
  assert.equal(cdn.PHIS_CDN_FILES_PAGE_MAX, 500);
  assert.equal(addonIndex.PHIS_SIGNED_DOWNLOAD_MIN_SECONDS, 60);
  assert.equal(addonIndex.PHIS_SIGNED_DOWNLOAD_MAX_SECONDS, 3600);
  assert.equal(addonIndex.PHIS_PACKAGE_LISTING_VERSION, 1, "/addon re-exports /packages");
});

test("0.11.1 adds its bits where the design names them", () => {
  assert.equal(users.PhisSiteAddressFlags.PaperDocuments, 64);
  assert.equal(billing.PhisBillingDocumentFlag.IssuedByCore, 8);
  assert.equal(billing.PhisBillingDocumentFlag.DunningEnded, 16);
  assert.equal(billingRenderer.PhisBillingRendererFlag.Preview, 8);
  assert.equal(billingRenderer.PhisBillingRenderInputFlag.Preview, 1);
  assert.equal(addonIndex.PhisSiteAddressFlags, users.PhisSiteAddressFlags, "/addon re-exports /users");
  assert.equal(addonIndex.PhisBillingRenderInputFlag, billingRenderer.PhisBillingRenderInputFlag, "/addon re-exports /billing-renderer");
});

test("the removed-author flags have the bits the schema comments name", () => {
  assert.equal(PhisThreadMessageFlag.AuthorRemoved, 64);
  assert.equal(PhisSupportTicketEventFlag.ActorRemoved, 1);
});

test("0.18 adds its bits where the design names them", () => {
  assert.equal(payments.PhisPaymentFlag.Disputed, 2);
  assert.equal(payments.PhisPaymentFlag.DisputeLost, 4);
  assert.equal(payments.PhisPaymentSubscriptionFlag.ChargeUnavailable, 8);
  assert.equal(payments.PHIS_PAYMENT_RECOVERY_ABSENCE_SECONDS, 600);
  assert.equal(products.PhisSiteModuleProductFlag.Found, 1);
});
