import type { PhisEntitlementSubject } from "./entitlements.js";
import type {
  PhisPaymentId,
  PhisPaymentMoney,
  PhisPaymentRefundId,
  PhisPaymentSubscriptionId,
  PhisPaymentTaxCategory,
} from "./payments.js";
import type { PhisTaxability, PhisTaxTransactionId } from "./taxes.js";

/**
 * Billing documents: every invoice, receipt, credit note, reminder and confirmation of a Site, in one place
 * (`billing:v1`).
 *
 * Core keeps them -- the Provider's, fetched after a captured payment or a succeeded refund
 * (`PhisPaymentProviderV1.listDocuments`), and the merchant's own, issued by Add-ons -- in its own private
 * storage, never the Media library, an Add-on's store or a public address. It numbers the issued ones from
 * the Site's number series, gap-free, and shows a person all of theirs in their own App space and staff
 * all of them in the Accounting Area (the Core module "Billing"). No Add-on owns the list: the documents
 * come from several issuers, and each Add-on works without the others.
 *
 * A document is immutable once issued: kind, number, customer number, issuer, content, subject, reference
 * and links never change. Only the file (once), the status, the settlements (added, never changed), a write-off,
 * `creditedMinor`, `Credited`, `Detached`, `DunningEnded` and the delivery (until it went out) move, and
 * `paymentState` follows from them. A correction is a credit note, never an edit; cancelling an available
 * invoice is a credit note of its remaining total.
 * Core keeps no layout of its own: an issuer attaches its own file after `issue` has given it its number,
 * or issues with `file: "render"` and Core has the file rendered by the Site's billing renderer, a
 * replaceable Add-on (`@phis/server/service/billing-renderer`, `@phis/contracts/billing-renderer`).
 *
 * Every sale is documented by a full invoice: the buyer with name and address, the service and its date,
 * the rate and the tax per rate. There is no simplified invoice; a `receipt` or `confirmation` never
 * stands in for one.
 *
 * **Delivery is Core's.** Every invoice, credit note and reminder states how it reaches its buyer
 * (`PhisBillingDocument.delivery`): by `email`, which Core sends itself once the document is available, or
 * on `paper`, which Accounting lists "to print" until staff mark it printed. The issuer sends no mail of its
 * own about a document Core delivers. The buyer's wish at their address (`PhisSiteAddressFlags.PaperDocuments`)
 * wins over every default (`PhisBillingDocumentIssueInput.delivery`).
 *
 * **Dunning is Core's.** Core reminds of every open invoice of every issuer by itself, level by level as the
 * Site's settings say (Accounting > Billing settings: the levels, the period after each, a fee per level,
 * an interest rate -- each entered by staff, nothing charged that nobody entered). Each reminder is a
 * `reminder` document Core issues on the merchant's behalf (`PhisBillingDocumentFlag.IssuedByCore`), with
 * the invoice's issuer, source, consumer, subject and reference; Core counts the levels of every reminder of
 * the invoice (`correctsId`), whoever issued it. After the last level's period has passed with the invoice
 * still open, Core reminds no more and marks the invoice to be handled by staff
 * (`PhisBillingDocumentFlag.DunningEnded`).
 *
 * Who reads what (Core checks it for the acting user, by the Site role and never by the broader Site
 * access `accounting`, which also includes Maintainers):
 *
 * - the person: their own documents (`subject` theirs), every issuer, never detached ones; opens them;
 * - Admin and Accountant: every document of the Site; open them;
 * - a Supporter: the list of the requester of a support ticket they may work on while it is open, through
 *   Core's ticket route only, without `content` and without `open`;
 * - a Maintainer: nothing;
 * - an Add-on (machine): the documents it issued and those of its own sales (`consumerAddonId`); across
 *   issuers by `subject` only for an acting user who is that person, or Admin or Accountant; a file
 *   through `open`, for an acting user who may open it by these rules, or through `readFile`, the
 *   documents it issued or of its own sales, without one.
 *
 * Retention: `retainUntil` is the start of 1 January after the calendar year of `issuedAt`, both in the
 * Site's time zone, plus the Site's retention period in years (`retention()`; a Site setting, 10 unless the
 * operator sets another for the Site's law -- 8 in Germany), the same for every issuer, Provider copies
 * under Merchant of Record included; then Core removes the file and the record. A person's deletion request inside that time detaches (`Detached`) rather than deletes. A
 * document keeps the `retainUntil` it was given when the setting changes later.
 */

export type PhisBillingDocumentId = string;

/**
 * What a document is. A Provider produces `invoice`, `receipt` and `credit-note`; an Add-on may issue all
 * five. `confirmation` is a seller's confirmation of what was paid, never a tax invoice. A `reminder` is
 * not an invoice either: it refers to one invoice (`correctsId`), states its open amount and a new due date
 * (`content.reminder`, `content.payment`), and its own lines are only what the reminder itself charges --
 * a reminder fee, interest -- each with its own taxability. Core's dunning issues them by itself
 * (`PhisBillingDocumentFlag.IssuedByCore`); an Add-on allowed to issue `reminder` still may.
 */
export type PhisBillingDocumentKind = "invoice" | "credit-note" | "reminder" | "receipt" | "confirmation";

/** The kinds numbered from a number series; `receipt` and `confirmation` carry their issuer's own number. */
export type PhisBillingNumberedDocumentKind = "invoice" | "credit-note" | "reminder";

/** A party as printed on a document. */
export type PhisBillingParty = {
  name: string;
  /** The address lines as printed, without the name and the country. */
  addressLines: readonly string[];
  postalCode: string | null;
  city: string | null;
  /** ISO 3166-1 alpha-2. */
  country: string;
  /**
   * The tax number as printed ("CHE-123.456.789 MWST"); `null` where none is printed. A seller without one
   * states `null` and its file prints nothing in its place, never a placeholder; such a seller normally
   * charges no tax, and its lines say why (`taxability`, such as `not-registered` or `outside-scope`).
   */
  taxId: string | null;
};

/**
 * Who issued a document in law: the merchant, or the Provider as Merchant of Record ("Sold through Link, LLC").
 * `kind` may grow in a minor release; a consumer treats a kind it does not know as unsupported and does not fail.
 */
export type PhisBillingDocumentIssuer = {
  kind: "merchant" | "provider";
  name: string;
  taxId: string | null;
};

/** Where a document came from: fetched from a Provider Add-on, or issued by an Add-on. */
export type PhisBillingDocumentSource = {
  kind: "provider" | "addon";
  /** `@phis/stripe` for a Provider's; `@phis/invoices` or `@phis/shop` for an issued one. */
  addonId: string;
};

/**
 * What a document line is. `item`: what was sold. `shipping`. `discount`: subtracted from the document's
 * total. `fee`: a charge of its own, such as a reminder fee. `interest`: interest for late payment, on a
 * reminder, never taxable (`outside-scope`). Amounts stay magnitudes; the kind says the direction, so a
 * credit note needs no negative line.
 */
export type PhisBillingDocumentLineKind = "item" | "shipping" | "discount" | "fee" | "interest";

/** One line of an issued document, as printed. */
export type PhisBillingDocumentLine = {
  /**
   * The line's reference, unique within the document: for a line taxed through `taxes:v1` the reference
   * of the calculation's line (`PhisTaxCalculationLine.reference`, `shipping` for shipping), so a credit
   * note reverses tax by the lines it names (`taxes.reverse`).
   */
  reference: string;
  kind: PhisBillingDocumentLineKind;
  description: string;
  /** A decimal string as printed: "1", "2.5". */
  quantity: string;
  /** The unit as printed ("h", "pcs"); `null` where none. */
  unit: string | null;
  /** The price of one unit as printed, in minor units of the document's currency (`PhisPaymentMoney.minor`). */
  unitMinor: string;
  /** The line's amount as printed, in minor units of the document's currency. */
  lineMinor: string;
  /** Display-only decimal string ("8.1"); `null` where no tax applies. Never enters Core arithmetic. */
  taxRate: string | null;
  taxCategory: PhisPaymentTaxCategory;
  /**
   * Why the line is taxed as it is, as the tax calculation said (`PhisTaxCalculationLine.taxability`):
   * `reverse-charge`, `exempt`, `zero-rated`, `outside-scope` and `not-registered` are what a renderer
   * prints its legal note from -- the wording stays the issuer's template. A reminder fee is taxable where
   * the seller's law says so (Switzerland) and `outside-scope` where it is damages (Germany, Austria);
   * interest is always `outside-scope`.
   */
  taxability: PhisTaxability;
  servicePeriod: { from: string; to: string } | null;
};

/**
 * A machine-readable payment code as printed on a document, so it can be drawn again without the file.
 * `swiss-qr-bill`: the Swiss QR bill's payload as encoded (`SPC` 0200 ...), at most 997 characters;
 * `epc-qr`: the EPC069-12 SEPA credit transfer code (`BCD` ...), at most 331 bytes. The vocabulary grows
 * with the countries served: a new country is a new `scheme`, which a reader that does not know it shows no
 * code for.
 */
export type PhisBillingPaymentCodeScheme = "swiss-qr-bill" | "epc-qr";

export type PhisBillingPaymentCode = {
  scheme: PhisBillingPaymentCodeScheme;
  payload: string;
};

/** The longest `payload` Core keeps per scheme, in UTF-8 bytes. */
export const PHIS_BILLING_PAYMENT_CODE_MAX_BYTES: Readonly<Record<PhisBillingPaymentCodeScheme, number>> = {
  "swiss-qr-bill": 997,
  "epc-qr": 331,
};

/**
 * What the creditor reference is: `qr-reference` (the Swiss QR reference, 27 digits, with a QR-IBAN),
 * `iso11649` (`RF...`), or `none`.
 */
export type PhisBillingReferenceType = "qr-reference" | "iso11649" | "none";

/** How a merchant's invoice or reminder is to be paid (`PhisBillingDocumentContent.payment`). */
export type PhisBillingPaymentInstructions = {
  dueAt: string;
  /** The creditor reference as printed; `null` exactly where `referenceType` is `none`. */
  reference: string | null;
  referenceType: PhisBillingReferenceType;
  iban: string | null;
  bic: string | null;
  /** The payment code printed on the document; `null` where none is. */
  paymentCode: PhisBillingPaymentCode | null;
  /**
   * Where the person pays the document online: the `id` of a `GET` route the issuing Add-on's manifest
   * declares (`apiRoutes`, auth `site-user`), never a path. Core's Billing page shows "Pay online" for an
   * open document with one, and links to that route with the document's id; the route answers with the
   * checkout it starts. `null`: not payable online.
   */
  payRoute: string | null;
};

/** What an issued document says, structured; its file prints the same. */
export type PhisBillingDocumentContent = {
  locale: string;
  currency: string;
  /** `final`: the line amounts contain the tax; `net`: it is added. */
  basis: "final" | "net";
  seller: PhisBillingParty;
  /**
   * The buyer as addressed, with name and address: required on an invoice, a credit note and a reminder;
   * `null` only for a receipt or confirmation without an address.
   */
  buyer: PhisBillingParty | null;
  lines: readonly PhisBillingDocumentLine[];
  totals: {
    net: PhisPaymentMoney;
    /**
     * One entry per jurisdiction, rate and taxability. `jurisdiction` as `PhisPaymentAddition.jurisdiction`
     * ("DE", "US-CA"), so an OSS invoice names the member state whose rate it charged; `null` where the
     * document states none. `taxability` as the lines it sums: a reverse-charged base is an entry of its
     * own with a zero tax beside the taxed ones. `rate` as `PhisPaymentAddition.rate`, a percentage
     * ("8.1"); `null` where the tax service stated none -- the document then prints the tax without a rate,
     * and Core compares it with the recorded tax by jurisdiction only. Where the recorded tax states a rate,
     * the entry states the same one.
     */
    taxes: readonly {
      rate: string | null;
      jurisdiction: string | null;
      taxability: PhisTaxability;
      base: PhisPaymentMoney;
      tax: PhisPaymentMoney;
    }[];
    total: PhisPaymentMoney;
  };
  servicePeriod: { from: string; to: string } | null;
  notes: string | null;
  /**
   * How a merchant's invoice or reminder is to be paid -- for a reminder, the new due date and what pays
   * the open amount with the reminder's own lines; `null` for every other document.
   */
  payment: PhisBillingPaymentInstructions | null;
  /**
   * For a reminder: its level (1 for the first) and the referred invoice's open amount on the reminder's
   * date, in minor units of the document's currency, as printed. `null` for every other document.
   */
  reminder: { level: number; openMinor: string } | null;
};

/**
 * Core's rendering of a document issued with `file: "render"`.
 *
 * `pending`: not rendered yet. `error` is why the last attempt failed, in an operator's words and shown to
 * staff (`null` before the first attempt); `nextAttemptAt` is when Core asks again. Core keeps asking and
 * never voids the document for waiting; the issuer may still attach its own file or withdraw it.
 * `rendered`: the stored file is the renderer's; `renderer` names the Add-on that rendered it.
 * `skipped`: Core rendered nothing because the issuer attached its own file first or withdrew the document.
 *
 * It moves without `version` and without `billing-document.changed`, except where it becomes `rendered`:
 * that is the document becoming `available`, which carries both.
 */
export type PhisBillingDocumentRendering = {
  state: "pending" | "rendered" | "skipped";
  /** The renderer Add-on whose file is stored; `null` unless `rendered`. */
  renderer: string | null;
  /** Attempts made so far. */
  attempts: number;
  error: string | null;
  /** `null` unless `pending`. */
  nextAttemptAt: string | null;
};

/** Bit flags of `PhisBillingDocument.flags`. */
export const PhisBillingDocumentFlag = {
  /**
   * Never completed: its file did not follow (Core voids an issued document still `pending` after 24 hours,
   * reason "not completed" -- never one Core is still rendering), or its issuer withdrew it before it was
   * available. Its number stays used.
   */
  Voided: 1 << 0,
  /** Corrected in full by credit notes (`correctsId`); it stays as it was issued. */
  Credited: 1 << 1,
  /** Its person asked to be deleted: `subject` is gone; kept for the retention period and listed in nobody's own space. */
  Detached: 1 << 2,
  /**
   * A reminder Core issued by itself on the merchant's behalf (its dunning), not its source Add-on: `source`,
   * `consumerAddonId`, `subject` and `reference` are those of the invoice it refers to, so it reaches the
   * same Add-ons' events and lists, and `issuedBy` is `null`. Its own lines (a fee, interest) are settled,
   * written off or voided by staff in Accounting only, never by an Add-on.
   */
  IssuedByCore: 1 << 3,
  /**
   * An invoice whose dunning is over: the period of Core's last reminder level passed while it was still
   * open. Core reminds of it no more, and Accounting lists it to be handled -- a write-off, a credit note, a
   * collection agency. Never cleared; whether it is still open is `paymentState`'s to say.
   */
  DunningEnded: 1 << 4,
} as const;

/**
 * How a document reaches its buyer. `email`: Core sends it to the subject's primary e-mail address once it
 * is available. `paper`: printed and posted (or packed with the goods) by staff from Accounting's list "to
 * print"; registered post is paper too. The list may grow in a minor release; a consumer treats a value it
 * does not know as unsupported and does not fail.
 */
export type PhisBillingDeliveryChannel = "email" | "paper";

/**
 * How a document was or is to be delivered (`PhisBillingDocument.delivery`). `at` is when it went out: for
 * `email` when Core handed the mail over, for `paper` when staff marked it printed; `null` while it is still
 * to be sent or printed -- what Accounting's list "to print" shows; Core's dunning issues no next level
 * while the previous reminder has not gone out. `channel` is fixed once `at` is set; before that only
 * staff in Accounting change it (a document still to print sent by e-mail instead).
 */
export type PhisBillingDocumentDelivery = {
  channel: PhisBillingDeliveryChannel;
  at: string | null;
};

/**
 * Where a merchant document's payment stands, as Core derives it from its settlements and a write-off:
 * `open` (nothing settled), `partially-paid`, `paid` (the settlements reach the open amount), or
 * `written-off`.
 */
export type PhisBillingPaymentState = "open" | "partially-paid" | "paid" | "written-off";

/**
 * How money reached a document: `payment` (a payment through `payments:v1`, whatever its method -- a card,
 * TWINT, a wallet; `paymentId` names it), `transfer` (a bank transfer), `cash`, `offset` (netted against a
 * credit note or a prepayment), `other`. Staff recording by hand (Accounting) never record `payment`: it
 * comes with its payment.
 * The list may grow in a minor release; a consumer treats a value it does not know as unsupported and does not fail.
 */
export type PhisBillingSettlementMethod = "payment" | "transfer" | "cash" | "offset" | "other";

/** One receipt of money for a document, as its issuer recorded it (`recordSettlement`). Never changed or removed. */
export type PhisBillingSettlement = {
  at: string;
  /** Minor units of the document's currency received; positive. */
  minor: string;
  method: PhisBillingSettlementMethod;
  /** The payment through `payments:v1` that brought it; `null` for any other way. */
  paymentId: PhisPaymentId | null;
  /** The bank's or the payer's reference ("camt.054 entry ..."); `null` where none. */
  reference: string | null;
  /** The person who recorded it by hand; `null` where the issuer recorded it on its own (a payment event). */
  recordedBy: PhisEntitlementSubject | null;
  /** When Core recorded it. */
  recordedAt: string;
};

/** How many settlements one document takes; one more is refused. */
export const PHIS_BILLING_SETTLEMENTS_MAX = 100;

/** One billing document of the Site. */
export type PhisBillingDocument = {
  id: PhisBillingDocumentId;
  kind: PhisBillingDocumentKind;
  /** As printed: from a number series for an issued invoice, credit note or reminder, the issuer's own for the others, the Provider's for its documents; `null` where none. */
  number: string | null;
  /**
   * The buyer's customer number as printed with the buyer: the person's number on the Site, given once from
   * the Site's customer number series (`PHIS_BILLING_CUSTOMER_NUMBER_SERIES_KEY`) and never changed. Set by
   * Core when the document is issued, like the number, and never changed after -- it stays when the document
   * is detached, as the buyer's name and address do. Never handed over by an issuer: `issue` and `preview`
   * take none and refuse an input naming one.
   *
   * An invoice carries its subject's; issuing one for a person who has no number yet gives them one from the
   * open customer number series, in the same transaction. A credit note and a reminder carry the one of the
   * invoice they refer to (`correctsId`), whoever issues them. `null` for a guest's purchase (no subject),
   * where the Site had no open customer number series when the invoice was issued, for a receipt, a
   * confirmation and a Provider's document.
   */
  customerNumber: string | null;
  /** A line for lists: "PhiVoice AI Pro, yearly", "Order 2611-ABCDEF". */
  label: string;
  issuer: PhisBillingDocumentIssuer;
  source: PhisBillingDocumentSource;
  issuedAt: string;
  total: PhisPaymentMoney;
  /** What the customer saw and paid in their local currency where the Provider converted; informational, `null` otherwise. */
  presentment: PhisPaymentMoney | null;
  /**
   * `pending`: the record exists, its file is still to come (fetched from the Provider, attached by the
   * issuer, or rendered by Core). `available`: it can be opened. `voided`: never completed (`Voided`). `failed`: fetching it
   * from the Provider was given up after 14 days of retries.
   */
  status: "pending" | "available" | "voided" | "failed";
  /** The file; `null` for a receipt or confirmation issued without one, which Core shows from `content`, and while none is stored. */
  file: { contentType: "application/pdf" | "text/html"; byteSize: number; sha256: string } | null;
  /** The structured content of an issued document; `null` for a Provider's, whose file is all there is. */
  content: PhisBillingDocumentContent | null;
  /** Core's rendering of its file, for a document issued with `file: "render"`; `null` for every other. */
  rendering: PhisBillingDocumentRendering | null;
  /**
   * Where a merchant's invoice's payment stands, derived by Core: `paidMinor` is the sum of `settlements`,
   * `at` the latest settlement's or the write-off's moment (the issue, while open). For a reminder it
   * concerns the reminder's own lines only (a fee, interest) and is `null` where it has none -- the debt
   * itself stays the invoice's. `null` for every other document.
   */
  paymentState: { state: PhisBillingPaymentState; paidMinor: string; at: string } | null;
  /** Every receipt of money for it, oldest first, at most `PHIS_BILLING_SETTLEMENTS_MAX`; empty where none. */
  settlements: readonly PhisBillingSettlement[];
  /** The write-off (`writeOff`); `null` where it was not written off. */
  writtenOff: { at: string; reason: string; recordedBy: PhisEntitlementSubject | null } | null;
  /** `content.payment.dueAt`, so a list needs no `content`; `null` where the document has no payment terms. */
  dueAt: string | null;
  /**
   * For an invoice: what credit notes correcting it (`correctsId`) took off, in minor units of its
   * currency; "0" for every other document. Its open amount is `total - creditedMinor - paidMinor`, and
   * nothing once it is written off (`phisBillingOpenMinor`).
   */
  creditedMinor: string;
  /** Whose document it is: the buyer's subject; `null` for a guest's purchase and once detached. */
  subject: PhisEntitlementSubject | null;
  /** The Add-on whose sale it documents (the Shop). */
  consumerAddonId: string;
  /** That sale's reference: an order or subscription number. */
  reference: string;
  payment: { paymentId: PhisPaymentId; refundId: PhisPaymentRefundId | null } | null;
  subscription: { subscriptionId: PhisPaymentSubscriptionId; periodIndex: number | null } | null;
  /** The tax transaction whose tax it prints: a sale for an invoice, a reversal for a credit note; `null` where none. */
  taxTransactionId: PhisTaxTransactionId | null;
  /** The document this one corrects or refers to: a credit note's or a reminder's invoice; `null` otherwise. */
  correctsId: PhisBillingDocumentId | null;
  /** The person who issued it by hand (a staff-written invoice), as `issue` was told; `null` where an Add-on issued it on its own. */
  issuedBy: PhisEntitlementSubject | null;
  /** Until when Core keeps it; then the file and the record go. */
  retainUntil: string;
  /**
   * How it reaches its buyer, for an invoice, a credit note or a reminder of the merchant's
   * (`PhisBillingDocumentIssueInput.delivery`); `null` for a receipt, a confirmation, a Provider's document,
   * and one Core does not deliver -- a guest's that its issuer delivers itself, or one issued before Core
   * delivered documents. Core always answers it, `null` included; optional in the type only so code written
   * against 0.11.0 that builds documents (a test's fake Core) keeps compiling.
   */
  delivery?: PhisBillingDocumentDelivery | null;
  /** `PhisBillingDocumentFlag`. */
  flags: number;
  createdAt: string;
  version: number;
};

/**
 * What an Add-on hands Core to issue a document of the merchant's own. What only Core knows is Core's to set
 * and never part of it -- the number of an invoice, credit note or reminder, and the buyer's
 * `PhisBillingDocument.customerNumber`: an input naming `customerNumber` is refused (`invalid_input`).
 */
export type PhisBillingDocumentIssueInput = {
  kind: PhisBillingDocumentKind;
  /** The key of the series it is numbered from: required for `invoice`, `credit-note` and `reminder`, refused for the others. */
  series?: string;
  /** The issuer's own number, for `receipt` and `confirmation` only; unique per source. */
  number?: string;
  /**
   * The same key answers the document it issued before, and refuses other content (`idempotency_conflict`).
   * A key taken from an external system is the bridge's business: derived, stable, never reused.
   */
  idempotencyKey: string;
  label: string;
  /** Whose document it is; `null` for a guest's purchase. */
  subject: PhisEntitlementSubject | null;
  /** The Add-on whose sale it documents; absent: the issuer itself. Only an Add-on whose manifest names the issuer in `billing.issuedBy`. */
  consumerAddonId?: string;
  reference: string;
  /** Absent: now. */
  issuedAt?: string;
  issuer: PhisBillingDocumentIssuer & { kind: "merchant" };
  content: PhisBillingDocumentContent;
  /** For a credit note (required) or a reminder (required): the invoice it corrects or refers to. */
  correctsId?: PhisBillingDocumentId;
  payment?: { paymentId: PhisPaymentId; refundId: PhisPaymentRefundId | null } | null;
  subscription?: { subscriptionId: PhisPaymentSubscriptionId; periodIndex: number | null } | null;
  /**
   * The recorded tax this document prints. Core checks that `content.totals.taxes` equal the transaction's,
   * per jurisdiction and rate, so a document never prints a tax the ledger does not hold. Required where any
   * `totals.taxes` entry has a non-zero `tax`; optional otherwise -- a reverse-charged or exempt invoice may
   * name its sale -- and checked the same way where given. A reminder names the transaction of its own
   * taxed lines (a fee), never its invoice's.
   */
  taxTransactionId?: PhisTaxTransactionId | null;
  /**
   * The person issuing it by hand, for a staff-written invoice: the acting user's subject; absent or `null`
   * where the Add-on issues on its own (a sale's event). Refused where it is not the acting user's.
   */
  issuedBy?: PhisEntitlementSubject | null;
  /**
   * `follows`: the issuer attaches the PDF next, once the number is known. `render`: Core has the PDF rendered
   * by the Site's billing renderer (`PhisBillingDocument.rendering`) -- refused (`invalid_state`) where the
   * Site has none selected, or where its recorded probe does not print the document's payment code's scheme
   * (`PhisBillingRendererProbe`; every locale is printed, in the Site's translation); the issuer may still attach its own file while
   * it is `pending`, and Core then renders nothing. `none`: no file; only for `receipt` and `confirmation`.
   */
  file: "follows" | "render" | "none";
  /**
   * An invoice that is paid when it is issued (a sale paid online): the settlement, recorded in the same
   * transaction as the issue, so the document is `paid` from its first moment and its rendering prints it as
   * paid (`PhisBillingRenderDocument.paymentState`) -- recording it with `recordSettlement` after `issue` would
   * race with the rendering Core starts at once. The same checks as `recordSettlement` (`minor` at most the
   * total, `paymentId` of this sale's Add-on, `recordedBy` the acting user's); refused (`invalid_input`) for a
   * document without a payment state. Its idempotency key is derived from `idempotencyKey`; absent: nothing settled.
   */
  settlement?: Omit<PhisBillingSettlement, "recordedAt"> | null;
  /**
   * The entry of the Site's address book (`users:v1`, `PhisSiteAddress.id`) the buyer is addressed at, as
   * `content.buyer` prints it: the subject's own entry, or a guest's for a document without a subject;
   * refused (`invalid_input`) otherwise. Core reads the buyer's wish from it (`PaperDocuments`) and keeps it
   * with the document, so its reminders follow the address's current version. Absent or `null`: for a
   * credit note or a reminder the invoice's, else none, and no wish is read.
   */
  buyerAddressId?: number | null;
  /**
   * How the document reaches its buyer (`PhisBillingDocument.delivery`); only for `invoice`, `credit-note`
   * and `reminder`, refused (`invalid_input`) for the others, and `email` refused for a document without a
   * subject.
   *
   * Absent or `null`, Core decides, in this order:
   *
   * 1. `paper` where the address `buyerAddressId` names carries `PhisSiteAddressFlags.PaperDocuments` -- the
   *    buyer's wish wins over every default;
   * 2. for a reminder Core issues, the Site's setting for its level, where one is set ("the last reminder
   *    always on paper");
   * 3. for a credit note or a reminder, the channel of the invoice it refers to, where it has one;
   * 4. the Site's setting (Accounting > Billing settings), `email` unless changed;
   * 5. a document without a subject that is not `paper` by then is `null`: Core does not deliver it, and the
   *    issuer delivers it itself (a guest's, whose e-mail address only the issuer holds).
   *
   * Given, it is the issuer's default -- what an issuer knows and Core does not, such as the kind of goods
   * (`paper` for an order of physical goods, packed with them; `email` for software, licences, downloads) --
   * and the buyer's wish still wins: Core takes `paper` wherever the address carries `PaperDocuments`.
   * Only a person issuing by hand (`issuedBy`), who chose it for this document with the wish in view, is
   * taken as given.
   */
  delivery?: PhisBillingDeliveryChannel | null;
};

/**
 * What `preview` takes: what `issue` would, without what only an issued document has -- its idempotency
 * key, its file, the issuer's own number of a receipt or confirmation.
 */
export type PhisBillingDocumentPreviewInput = Omit<PhisBillingDocumentIssueInput, "idempotencyKey" | "file" | "number">;

/** A document rendered as a preview (`preview`): the whole file, at most `PHIS_BILLING_RENDER_MAX_BYTES`. */
export type PhisBillingDocumentPreview = {
  contentType: "application/pdf";
  byteSize: number;
  /** Where the renderer said; `null` otherwise. */
  pages: number | null;
  body: Uint8Array;
};

export type PhisBillingNumberSeriesId = string;

/** `yearly`: the serial starts at 1 again on 1 January in the Site's time zone; `none`: it never does. */
export type PhisBillingNumberSeriesReset = "none" | "yearly";

/**
 * The longest number a series may generate, in characters: the template rendered with the serial at its
 * minimum width must fit. A serial that later grows past its minimum width is never cut and never closes
 * the series.
 */
export const PHIS_BILLING_DOCUMENT_NUMBER_MAX_LENGTH = 40;

/**
 * A Site's number series. Defined by Admin or Accountant in the Accounting Area (or the operator's CLI);
 * read-only to Add-ons.
 *
 * The template is literal text and tokens:
 *
 * - `{x...}`: the serial, exactly once; the number of `x` (at least one) is its **minimum** width,
 *   zero-padded, and past it the serial keeps counting with more digits (`{xxxxx}`: `00042`, and after
 *   `99999` comes `100000`);
 * - `{YYYY}`: the issue year, four digits, in the Site's time zone;
 * - `{YY}`: the issue year, two digits;
 * - `{MM}`: the issue month, two digits -- shown only; it never resets the serial.
 *
 * Each year or month token at most once, no other `{...}`, literal text only of `A-Z a-z 0-9 - _ / .`
 * without spaces, and a `yearly` reset requires `{YYYY}` or `{YY}`. `PHI-{YY}{xxxxx}` with a yearly reset
 * numbers `PHI-2600001` first in 2026, and `PHI-2699999` is followed by `PHI-26100000`.
 *
 * Numbers are allocated by `issue`, atomically and without gaps, in the document's transaction; a voided
 * document's number is a used number, not a gap. Once a series has numbered a document (`Used`), its key,
 * template and reset never change and its kinds can only grow; a new template is a new series with the
 * same key, which closes the old one in the same step. At most one open series per key. A template the Site
 * has numbered by before goes on behind the highest number it gave.
 *
 * The customer number series (`PHIS_BILLING_CUSTOMER_NUMBER_SERIES_KEY`) follows the same template, reset
 * and versioning; its year and month are those of the day a person is given their number, and a number
 * another person of the Site already holds (from an earlier template) is passed over, never given twice.
 */
export type PhisBillingNumberSeries = {
  id: PhisBillingNumberSeriesId;
  /**
   * What `issue` names ("invoice", "credit-note", "reminder"); at most one open series per key.
   * `PHIS_BILLING_CUSTOMER_NUMBER_SERIES_KEY` is the Site's customer number series.
   */
  key: string;
  /** For people: "Invoices 2027 onwards". */
  label: string;
  /** "PHI-{YY}{xxxxx}" (above). */
  template: string;
  reset: PhisBillingNumberSeriesReset;
  /** At least one for a document series; none for the customer number series. */
  kinds: readonly PhisBillingNumberedDocumentKind[];
  /**
   * The Add-ons that may number from it; none for the customer number series. Core's dunning numbers its reminders from the series the Site's
   * dunning settings name, whatever this says.
   */
  sources: readonly string[];
  /** The number the next `issue` would get now; a preview, nothing is reserved. */
  next: string;
  /** `PhisBillingNumberSeriesFlag`. */
  flags: number;
  createdAt: string;
  closedAt: string | null;
};

/**
 * The key of a Site's customer number series: the one series that numbers people, not documents. Every
 * member of the Site gets a number from its open series once -- when they become a member, or when an
 * invoice is issued to them before they have one -- and keeps it: a new template (a new series with this
 * key) numbers only those who have none yet. It names no kinds and no sources, no document is numbered
 * from it, and no Add-on lists it (`listSeries`). Without an open series of this key nobody is given a
 * number, and those without one read `null`. What it gives is `PhisBillingDocument.customerNumber` and the `users:v1` field `customerNumber`.
 */
export const PHIS_BILLING_CUSTOMER_NUMBER_SERIES_KEY = "customer";

/** Bit flags of `PhisBillingNumberSeries.flags`. */
export const PhisBillingNumberSeriesFlag = {
  /** No longer numbers anything; its issued documents stay. */
  Closed: 1 << 0,
  /** It has numbered a document (or, the customer number series, a person): key, template and reset are fixed, kinds can only be added. */
  Used: 1 << 1,
} as const;

/**
 * `billing:v1`.
 *
 * Reading is open to every Add-on that requires the capability, by the access rules above. Issuing is
 * for an Add-on the Site's operator allowed as a source (`phis billing source allow`), for the kinds
 * allowed to it, from a series that names it in `sources`; its manifest declares that it issues
 * (`billing.issues`). A Provider's documents are never issued; Core fetches them. An unverified hook
 * reaches none of it.
 */
export interface PhisBillingCapabilityV1 {
  /**
   * Documents, newest first, by the access rules above; every filter given narrows. `limit` defaults to 50
   * and is at most 100; `cursor` is the answer's, `null` on the last page. What is open or overdue is
   * `paymentStates: ["open", "partially-paid"]` with `dueBefore` now.
   */
  list(input: {
    subject?: PhisEntitlementSubject;
    /** The sales' references (order or subscription numbers) of this Add-on's own sales; at most 100. */
    references?: readonly string[];
    paymentId?: PhisPaymentId;
    subscriptionId?: PhisPaymentSubscriptionId;
    periodIndex?: number;
    kinds?: readonly PhisBillingDocumentKind[];
    /** Documents whose `paymentState.state` is one of these; documents without a payment state never match. */
    paymentStates?: readonly PhisBillingPaymentState[];
    /** `dueAt` before this instant (exclusive); documents without `dueAt` never match. */
    dueBefore?: string;
    /** `dueAt` at or after this instant. */
    dueAfter?: string;
    /** `issuedAt` at or after this instant. */
    issuedFrom?: string;
    /** `issuedAt` before this instant (exclusive). */
    issuedTo?: string;
    /** The number exactly as printed. */
    number?: string;
    /** The credit notes and reminders of one invoice. */
    correctsId?: PhisBillingDocumentId;
    /** Documents issued by this Add-on (`source.addonId`). */
    issuerAddonId?: string;
    cursor?: string | null;
    limit?: number;
  }): Promise<{ documents: readonly PhisBillingDocument[]; cursor: string | null }>;
  /** One document by the access rules above; `null` where there is none this caller may read. */
  get(documentId: PhisBillingDocumentId): Promise<PhisBillingDocument | null>;
  /**
   * A short-lived address the file (or, without a file, Core's view of `content`) is served from to the
   * browser that asked: valid for `ttlSeconds` (default 300, at most 900), for this one document,
   * `Cache-Control: private, no-store`. Needs an acting user who may open the document; a document not
   * `available` is refused (`invalid_state`).
   */
  open(input: {
    documentId: PhisBillingDocumentId;
    disposition: "inline" | "attachment";
    ttlSeconds?: number;
  }): Promise<{ url: string; expiresAt: string }>;
  /**
   * Writes the document and, for a numbered kind, allocates its number from the series in the same
   * transaction. From here its content never changes. With `file: "follows"` it is `pending` until
   * `attachFile`; with `render` until Core has stored the rendered file (or the issuer attached its own);
   * with `none` it is `available` at once. A credit note is refused where the credited
   * total would pass the corrected invoice's; one that reaches it sets `Credited` on the invoice.
   */
  issue(input: PhisBillingDocumentIssueInput): Promise<PhisBillingDocument>;
  /**
   * The PDF a document would have if it were issued now, rendered by the Site's billing renderer and marked
   * as a preview on every page, without a number (`PhisBillingRenderInputFlag.Preview`): what staff check
   * before they issue. Nothing is recorded -- no document, no number taken or reserved, no event, no file
   * kept -- so asking again is harmless, and the bytes are the caller's to show, never a document to send.
   *
   * By the same caller and the same checks as `issue` (an allowed source for the kind, a series that names
   * it, `issuedBy` the acting user's, the payment code's scheme against the renderer's probe), except one:
   * a preview comes before the tax is recorded, so `taxTransactionId` is not required; the taxes printed are
   * the issuer's statement (from `taxes.calculate`), and where a transaction is given it is checked as at
   * issue. Refused (`invalid_state`) where the Site has no renderer selected or its recorded probe does not
   * declare `PhisBillingRendererFlag.Preview`; a renderer that fails or runs past its deadline refuses the
   * call, and nothing is retried.
   */
  preview(input: PhisBillingDocumentPreviewInput): Promise<PhisBillingDocumentPreview>;
  /**
   * The stored file of an `available` document, as a stream, for the Add-on that issued it or whose sale it
   * documents (`consumerAddonId`) -- without an acting user, so a job resends it or attaches it to a mail.
   * The bytes are the file as stored, never a fresh rendering. `null` where there is none this caller may
   * read, or it has no file; a document not `available` is refused (`invalid_state`).
   */
  readFile(documentId: PhisBillingDocumentId): Promise<{
    contentType: "application/pdf" | "text/html";
    byteSize: number;
    sha256: string;
    body: ReadableStream<Uint8Array>;
  } | null>;
  /**
   * The PDF of a `pending` issued document, once and by its issuer; Core checks size and digest while it
   * stores it. Then `available`. Also of a document issued with `render` while Core has not stored a
   * rendering: the issuer's own file wins, and Core renders nothing (`rendering.state` `skipped`).
   */
  attachFile(input: {
    documentId: PhisBillingDocumentId;
    contentType: "application/pdf";
    byteSize: number;
    sha256: string;
    body: ReadableStream<Uint8Array>;
  }): Promise<PhisBillingDocument>;
  /**
   * Withdraws an issued document that is still `pending` (never shown to anybody), by its issuer: `voided`,
   * its number stays used and listed for staff with the reason. An `available` document is never
   * withdrawn; it is corrected or cancelled by a credit note of its remaining total. Never a reminder Core
   * issued (`IssuedByCore`): that one is staff's in Accounting.
   */
  void(input: { documentId: PhisBillingDocumentId; reason: string }): Promise<PhisBillingDocument>;
  /**
   * Records money received for a merchant document that has a payment state, by its issuer only: appended to
   * `settlements`, and `paymentState` follows. Idempotent on `idempotencyKey` per document: the same key
   * answers the document as it stands and refuses another settlement (`idempotency_conflict`). Refused
   * where the settlements would pass the open amount (`total - creditedMinor`), on a written-off document,
   * past `PHIS_BILLING_SETTLEMENTS_MAX`, and with `recordedBy` that is not the acting user's subject. Emits
   * `billing-document.changed`. Settling a subscription's period by its invoice is
   * `payments:v1` `settlePeriodByDocument`, once the invoice is `paid`. A reminder Core issued
   * (`IssuedByCore`) is settled by staff in Accounting only.
   */
  recordSettlement(input: {
    documentId: PhisBillingDocumentId;
    settlement: Omit<PhisBillingSettlement, "recordedAt">;
    idempotencyKey: string;
  }): Promise<PhisBillingDocument>;
  /**
   * Writes off what is still open of a merchant document that has a payment state, by its issuer only:
   * `paymentState` becomes `written-off` and nothing is open any more. Core reverses no tax: an issuer whose
   * settings reduce the tax for a bad debt calls `taxes.reverse` itself. Refused on a document that is
   * `paid` or written off already, and on a reminder Core issued (`IssuedByCore`, staff's in Accounting).
   * Emits `billing-document.changed`.
   */
  writeOff(input: {
    documentId: PhisBillingDocumentId;
    reason: string;
    at: string;
    /** The person writing it off: the acting user's subject; absent or `null` where the issuer does it on its own. */
    recordedBy?: PhisEntitlementSubject | null;
  }): Promise<PhisBillingDocument>;
  /** The open series this Add-on may number from. */
  listSeries(): Promise<readonly PhisBillingNumberSeries[]>;
  /**
   * The Site's payment term for invoices: the whole days from an invoice's issue to its due date. An issuer
   * computes `content.payment.dueAt` and `collection.dueDays` from it, unless a person changed the term for
   * that one draft. Readable by every caller that requires the capability, without an acting user.
   */
  terms(): Promise<PhisBillingTerms>;
  /**
   * The Site's retention period for billing documents, in whole years: a document's `retainUntil` is the
   * start of 1 January after the calendar year of its `issuedAt`, both in the Site's time zone, plus
   * `years`. For an issuer that keeps records of its own sales as long as their documents, and deletes them
   * after -- it computes the same date as Core by the same rule, in the Site's time zone as its request,
   * event or job context names it (`site.timeZone`). A document keeps the `retainUntil` it was given, so a
   * later change of the setting moves only documents issued afterwards. Readable by every caller that
   * requires the capability, without an acting user.
   *
   * Optional while Core does not offer it yet (planned for January 2027, together with the Shop's order
   * retention). An Add-on that finds it absent has no period to count with and deletes nothing by it; it
   * never assumes 10.
   */
  retention?(): Promise<PhisBillingRetention>;
}

/** The Site's retention period for billing documents (`PhisBillingCapabilityV1.retention`). */
export type PhisBillingRetention = {
  years: number;
};

/** The longest payment term of an invoice in days, as `payments:v1` bounds `dueDays` (0 to 90). */
export const PHIS_BILLING_DUE_DAYS_MAX = 90;

/**
 * The Site's billing terms (`PhisBillingCapabilityV1.terms`).
 *
 * `dueDays`: whole days from an invoice's issue to its due date, 0 to `PHIS_BILLING_DUE_DAYS_MAX`. It is
 * the default of the Site, not a promise about a document: a person may change it for one draft, and the
 * issuer states the result in `content.payment.dueAt` and `collection.dueDays`.
 */
export type PhisBillingTerms = {
  dueDays: number;
};

/**
 * Reads the answer of `terms()` strictly: an object with exactly `dueDays`, a whole number 0 to
 * `PHIS_BILLING_DUE_DAYS_MAX`. Returns the terms and the issues found (empty where it is well-formed;
 * `terms` is `null` otherwise).
 */
export function readPhisBillingTerms(value: unknown): { terms: PhisBillingTerms | null; issues: string[] } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { terms: null, issues: ["terms: must be an object"] };
  }
  const issues: string[] = [];
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== "dueDays") issues.push(`terms.${key}: unknown field`);
  }
  const dueDays = record.dueDays;
  if (typeof dueDays !== "number" || !Number.isInteger(dueDays) || dueDays < 0 || dueDays > PHIS_BILLING_DUE_DAYS_MAX) {
    issues.push(`terms.dueDays: must be a whole number of days, 0 to ${PHIS_BILLING_DUE_DAYS_MAX}`);
  }
  return issues.length > 0 ? { terms: null, issues } : { terms: { dueDays: dueDays as number }, issues };
}

/**
 * What an Add-on's manifest says about billing documents (`PhisAddonManifestV1.billing`).
 *
 * `issues`: the kinds it issues into `billing:v1`, so the operator sees them before allowing it as a
 * source; absent: none. `issuedBy`: the Add-ons that may issue documents for this Add-on's sales
 * (`consumerAddonId`), by id; absent: none.
 */
export type PhisAddonBillingDescriptor = {
  issues?: readonly PhisBillingDocumentKind[];
  issuedBy?: readonly string[];
};

/**
 * Core's event when a document was issued, became available, was voided, credited, a settlement was
 * recorded or it was written off, it went out (`delivery.at`), its dunning ended (`DunningEnded`), or
 * fetching it was given up. It carries no state -- a handler reads the document -- and reaches the
 * document's source Add-on and, where different, its consumer Add-on; a reminder Core issued reaches those
 * of its invoice.
 */
export type PhisBillingDocumentChangedEventFacts = {
  event: "billing-document.changed";
  subject: { kind: "billing-document"; documentId: PhisBillingDocumentId; reference: string; version: number };
};

/**
 * What is still to be paid of a document, in minor units of its currency: `total - creditedMinor -
 * paymentState.paidMinor`, never below "0"; "0" where it has no payment state or is written off. For a
 * reminder that is its own lines' open amount, not the invoice's.
 */
export function phisBillingOpenMinor(
  document: Pick<PhisBillingDocument, "total" | "creditedMinor" | "paymentState">,
): string {
  const state = document.paymentState;
  if (!state || state.state === "written-off") return "0";
  const open = BigInt(document.total.minor) - BigInt(document.creditedMinor) - BigInt(state.paidMinor);
  return open > 0n ? open.toString() : "0";
}
