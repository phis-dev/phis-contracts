import type { PhisBillingDocument, PhisBillingDocumentContent, PhisBillingDocumentKind, PhisBillingPaymentState } from "./billing.js";

/**
 * Billing renderers: turning an issued billing document into its PDF (`@phis/server/service/billing-renderer`).
 *
 * **Core keeps no layout of its own.** What an invoice looks like -- the template, the fonts, a QR bill's
 * payment part, the legal notes per taxability -- is a replaceable Add-on's business, and every issuer
 * (the Shop, `@phis/invoices`, a staff-written invoice) uses the same one: the Site's operator selects
 * which installed renderer a Site prints with (`phis billing renderer set`). None selected: Core renders
 * nothing, and an issuer attaches its own file.
 *
 * **Core asks; the issuer does not.** An issuer issues with `file: "render"` (`billing:v1` `issue`); Core
 * gives the document its number, and then asks the Site's renderer in a task of its own, retried until it
 * answers, and stores the file as it stores an attached one. The renderer is handed the document as Core
 * stores it -- never more -- and answers bytes; it reads nothing of the Site, holds no secret and keeps no
 * state, so asking it again for the same document is harmless and Core keeps one answer only.
 *
 * **Its words are the Site's to translate.** A renderer prints in every language, not in a list of its own:
 * it declares its words once, in its own language (`PhisBillingRendererProbe.texts`, written in the
 * manifest's `sourceLocale`), Core records them in the Site's translation store as an Add-on's words
 * (`translations:v1`, under `<addonId>: billing document`), and hands each rendering the words in the
 * document's language (`PhisBillingRenderInput.texts`) -- a translator's where one is held, else the Site's
 * translation provider's, else the words as declared. A word that is said differently per jurisdiction in
 * the same language (the tax id's label: "MWST-Nr." in Switzerland, "USt-IdNr." in Germany) is declared once
 * per jurisdiction with a context qualifier of its own (`PhisBillingRendererProbe.contexts`), so each is
 * translated on its own. The renderer formats dates and amounts itself, with `Intl` in the document's `locale`.
 *
 * **The Site's look comes from its Theme.** Core hands the branding it derives from the Site's published
 * Theme -- the primary colour as the accent, the brand logo for light backgrounds -- unless the operator set
 * an override with the selection (`phis billing renderer set --logo-asset/--accent`).
 */

/** The most bytes one rendering may answer; a larger answer is refused and asked again later. */
export const PHIS_BILLING_RENDER_MAX_BYTES = 10 * 1024 * 1024;

/** The most bytes of a Site's logo Core hands a renderer (`PhisBillingRenderBranding.logo`). */
export const PHIS_BILLING_RENDER_LOGO_MAX_BYTES = 1024 * 1024;

/** Bit flags of `PhisBillingRendererProbe.flags`: what a renderer prints beyond the document's text. */
export const PhisBillingRendererFlag = {
  /** Prints a Swiss QR bill's payment part from `content.payment.paymentCode` (scheme `swiss-qr-bill`). */
  SwissQrBill: 1 << 0,
  /** Prints an EPC069-12 SEPA transfer code from `content.payment.paymentCode` (scheme `epc-qr`). */
  EpcQr: 1 << 1,
  /** Answers PDF/A (archival PDF). Shown to the operator; Core requires nothing of it. */
  PdfA: 1 << 2,
  /**
   * Renders a preview (`PhisBillingRenderInputFlag.Preview`): marked as such on every page, without a
   * number. Core asks only a renderer declaring it for one (`billing:v1` `preview`): a renderer that does not
   * know the marker would print a preview as a document that looks issued.
   */
  Preview: 1 << 3,
} as const;

/**
 * Bit flags of `PhisBillingRenderInput.flags`: what Core asks beyond printing the document.
 */
export const PhisBillingRenderInputFlag = {
  /**
   * The document is not issued and never will be from this rendering (`billing:v1` `preview`): `number` is
   * `null`, nothing is recorded, and the answer is shown to staff and discarded. The renderer marks it as a
   * preview on every page, plainly and in its own words (`texts`, so the Site translates them), prints no
   * number nor a placeholder for one, and prints everything else as it would for the issued document --
   * the payment part included, so it can be checked.
   */
  Preview: 1 << 0,
} as const;

/** The stored context of a renderer's words is `<addonId>: ` followed by this (`translations:v1`, TRANSLATIONS.md). */
export const PHIS_BILLING_RENDERER_TEXTS_CONTEXT = "billing document";
/** The longest context qualifier of a word (`PhisBillingRendererProbe.contexts`), in characters. */
export const PHIS_BILLING_RENDERER_TEXT_CONTEXT_MAX = 32;
/**
 * What a context qualifier is: a letter or digit, then letters, digits, spaces, `,`, `.` or `-`, ending in a
 * letter, digit or `.` -- a name a translator reads beside the word ("Switzerland, Liechtenstein").
 */
const TEXT_CONTEXT_QUALIFIER = /^[\p{L}\p{N}](?:[\p{L}\p{N} ,.-]*[\p{L}\p{N}.])?$/u;

/** Whether `value` is a context qualifier a probe may declare (`PhisBillingRendererProbe.contexts`). */
export function isPhisBillingRendererTextContext(value: unknown): value is string {
  return typeof value === "string" && value.length <= PHIS_BILLING_RENDERER_TEXT_CONTEXT_MAX && TEXT_CONTEXT_QUALIFIER.test(value);
}

/**
 * The context, below the Add-on's name, a renderer's word is kept under in the Site's translation store:
 * `billing document`, or `billing document, <qualifier>` for a word its probe qualifies
 * (`PhisBillingRendererProbe.contexts`). Core stores it as `<addonId>: <context>`.
 */
export function phisBillingRendererTextContext(qualifier?: string | null): string {
  return qualifier ? `${PHIS_BILLING_RENDERER_TEXTS_CONTEXT}, ${qualifier}` : PHIS_BILLING_RENDERER_TEXTS_CONTEXT;
}
/** The most words a renderer declares (`PhisBillingRendererProbe.texts`). */
export const PHIS_BILLING_RENDERER_TEXTS_MAX = 200;
/** The longest key of a renderer's word, in characters. */
export const PHIS_BILLING_RENDERER_TEXT_KEY_MAX = 64;
/** The longest word a renderer declares, in characters: a legal note's sentence, never a page. */
export const PHIS_BILLING_RENDERER_TEXT_MAX = 1000;

/**
 * What a renderer can do and the words it prints, asked when the operator selects it (`phis billing
 * renderer set`, `probe`) and recorded with the selection, and asked again before every rendering, so the
 * words Core hands over are always those of the renderer that prints.
 *
 * Core issues with `file: "render"` only what the recorded probe covers: a printed payment code only where
 * its bit is set. Every language is covered: the words are translated by the Site (`texts`).
 */
export type PhisBillingRendererProbe = {
  /** The formats it answers; Core asks for `application/pdf` and refuses a renderer that does not list it. */
  formats: readonly "application/pdf"[];
  /** `PhisBillingRendererFlag`. */
  flags: number;
  /**
   * The renderer's own words -- headings, column titles, legal notes, the payment sentence -- by key, written
   * in the language of its manifest's `sourceLocale` (required for an Add-on providing a renderer).
   *
   * A key is the renderer's own name for the word (`title.invoice`, `taxabilityNote.reverse-charge`): a
   * letter, then letters, digits, `.` or `-`, at most `PHIS_BILLING_RENDERER_TEXT_KEY_MAX` characters; at most
   * `PHIS_BILLING_RENDERER_TEXTS_MAX` keys. A word is a non-empty text without surrounding spaces or line
   * breaks, at most `PHIS_BILLING_RENDERER_TEXT_MAX` characters, never a value of a document: what changes per
   * document goes in as a positional placeholder `%1`, `%2`, ... (`Please pay %1 by %2.`), filled by the
   * renderer after translation, as every translatable text of the Site is (TRANSLATIONS.md, "Dynamic
   * values"). The same word under two keys is one text to translate.
   *
   * Core records them in the Site's translation store as the words of the Add-on, under the stored context
   * `<addonId>: billing document` (`PHIS_BILLING_RENDERER_TEXTS_CONTEXT`), or under the context its key is
   * qualified with (`contexts`): Editor > Translations lists them, `phis translations export|import --site`
   * carry them. Two different words of one context whose first 50 characters are the same would be one key
   * there, so Core refuses such a probe.
   */
  texts: Readonly<Record<string, string>>;
  /**
   * Optional: a context qualifier per key of `texts`, for a word that is said differently per jurisdiction
   * (or any other circumstance) in the same language. The word under such a key is kept under
   * `<addonId>: billing document, <qualifier>` (`phisBillingRendererTextContext`) and translated on its own,
   * so the same English word may carry a different translation per qualifier: `taxId.ch` "VAT no." under
   * `Switzerland, Liechtenstein` is "MWST-Nr." in German, `taxId.de` "VAT ID" under `Germany` is "USt-IdNr.".
   * A qualifier is `isPhisBillingRendererTextContext` (at most `PHIS_BILLING_RENDERER_TEXT_CONTEXT_MAX`
   * characters); every key it names is a key of `texts`. Keys it does not name stay in the plain context.
   */
  contexts?: Readonly<Record<string, string>>;
};

/**
 * The document as Core stores it, as a renderer is handed it: what an issued document says and nothing of
 * its person, its payment state or its storage. Dates are instants (ISO 8601); a renderer prints them in
 * `PhisBillingRenderInput.timeZone`.
 *
 * For a preview (`PhisBillingRenderInputFlag.Preview`) it is the document as `issue` would store it now:
 * `id` names no stored document, `number` is `null`, `issuedAt` is the given or the present moment, and
 * `paymentState` is what it would be at issue; `customerNumber` is the one `issue` would set.
 *
 * `customerNumber` is the buyer's (`PhisBillingDocument.customerNumber`), set by Core at issue and never
 * changed: a renderer prints it with the buyer's address, under its own word for it (`texts`, so the Site
 * translates the label), where it is not `null`, and prints nothing in its place where it is -- never a
 * number of its own making.
 */
export type PhisBillingRenderDocument = Pick<
  PhisBillingDocument,
  "id" | "kind" | "number" | "customerNumber" | "label" | "issuer" | "issuedAt" | "dueAt" | "total" | "reference"
> & {
  /** Seller, buyer, lines, totals with the taxes per taxability, payment instructions with the payment code, notes, a reminder's level. */
  content: PhisBillingDocumentContent;
  /** For a credit note or a reminder: the invoice it refers to, as printed; `null` for every other document. */
  corrects: { kind: PhisBillingDocumentKind; number: string | null; issuedAt: string } | null;
  /**
   * The document's payment state as Core derives it when the renderer is asked (`PhisBillingDocument.paymentState`
   * and `phisBillingOpenMinor`); `null` for a document without one (a credit note, a receipt, a confirmation).
   * `state` is `open`, `partially-paid`, `paid` or `written-off`; `at` the moment of the latest settlement or of the
   * write-off (the issue, while open); `openMinor` what is still to be paid, in minor units of the document's
   * currency (`total - creditedMinor - paid`, "0" once paid or written off).
   *
   * A renderer prints the payment request (the payment part, the "please pay by" line, the QR bill, the EPC
   * code) only while something is open: `open` as the document says; `partially-paid` for `openMinor`, with the
   * payment code's amount `openMinor` too (the code in `content.payment` states the whole total; the renderer
   * draws the open amount); `paid` as "Paid on <at>" without a payment request; `written-off` without one.
   * Core asks when the document is rendered, and a PDF is kept as it was printed: a document paid at issue
   * (`PhisBillingDocumentIssueInput.settlement`) is rendered as paid, a later payment never changes the file.
   */
  paymentState: PhisBillingRenderPaymentState | null;
};

/** What a renderer is told of a document's payment (`PhisBillingRenderDocument.paymentState`). */
export type PhisBillingRenderPaymentState = {
  state: PhisBillingPaymentState;
  at: string;
  openMinor: string;
};

/**
 * Whether a renderer prints a payment request for a document: only while something is open (`open`, `partially-paid`
 * with `openMinor` above "0"); never for a paid or written-off one, and, for a document without a payment state,
 * as its `content.payment` says.
 */
export function phisBillingRendersPaymentRequest(state: PhisBillingRenderPaymentState | null): boolean {
  if (state === null) return true;
  return (state.state === "open" || state.state === "partially-paid") && BigInt(state.openMinor) > 0n;
}

/**
 * How the Site's documents look, read by Core from the Site itself: `accentColor` is the published Theme's
 * primary colour (for light mode where the Theme sets one per mode), `logo` the bytes of the Theme's brand
 * logo for light backgrounds (else its only one). The operator's override with the selection (`phis billing
 * renderer set --accent`, `--logo-asset`) wins over the Theme for either.
 *
 * `logo` is a raster picture a renderer draws, PNG or JPEG, at most `PHIS_BILLING_RENDER_LOGO_MAX_BYTES`:
 * Core hands no SVG: an SVG brand logo is rasterised to a PNG by Core first (at most 600 px, transparent), and
 * a logo Core cannot hand is `null`, so the renderer prints the seller's name in its place. `accentColor` is `#rrggbb` in lower case. Either is `null` where neither the Theme nor the operator
 * gives one, and the renderer prints its own default.
 */
export type PhisBillingRenderBranding = {
  logo: { contentType: "image/png" | "image/jpeg"; bytes: Uint8Array } | null;
  accentColor: string | null;
};

/** What Core asks a renderer to print. */
export type PhisBillingRenderInput = {
  document: PhisBillingRenderDocument;
  /** The document's `content.locale` (BCP 47), which dates, amounts and numbers are formatted in (`Intl`). */
  locale: string;
  /**
   * The renderer's words (`PhisBillingRendererProbe.texts` of the probe Core asked just before) in the
   * document's language, every key the probe declared and no other, placeholders as declared.
   *
   * Core reads them from the Site's translation store for the document's locale where the Site keeps that
   * locale, else for the Site's locale of the same language (`de-CH` reads `de` on a Site that offers `de`),
   * else for the document's locale itself: a translator's text where one is held, else the Site's translation
   * provider's, asked for what is missing and kept, else the word as declared -- and the words as declared
   * where the document is in the renderer's own language. Nobody is waited for: a word nobody translated yet
   * is printed as declared. The renderer prints them as handed and fills the placeholders.
   */
  texts: Readonly<Record<string, string>>;
  /** The Site's IANA time zone, which every date on the document is printed in. */
  timeZone: string;
  branding: PhisBillingRenderBranding;
  /**
   * `PhisBillingRenderInputFlag`; absent or 0 for a document Core stores. Core sets `Preview` only for a
   * renderer whose probe declares `PhisBillingRendererFlag.Preview`.
   */
  flags?: number;
  signal: AbortSignal;
};

/**
 * A rendering. `body` is the whole file, at most `PHIS_BILLING_RENDER_MAX_BYTES`, starting with `%PDF-`;
 * Core hashes and stores it as it arrived. `pages`, where given, is a positive whole number.
 */
export type PhisBillingRenderResult = {
  contentType: "application/pdf";
  body: Uint8Array;
  pages?: number;
};

/**
 * What Core hands the factory of `@phis/server/service/billing-renderer`, called with `(null, context)` per
 * Site and call. A renderer needs no configuration, credential or capability of Core's.
 */
export type PhisBillingRendererServiceContext = {
  /** The Add-on implementing the kind. */
  providerId: string;
  providerKey: string;
  siteKey: string;
};

/**
 * The interface of `@phis/server/service/billing-renderer`, version 1.
 *
 * Every call carries Core's deadline as an `AbortSignal` (probe 15 s, render 60 s), which an implementation
 * honours. A `render` that throws, times out or answers something Core refuses leaves the document
 * `pending` with the reason shown to staff (`PhisBillingDocument.rendering`), and Core asks again later; it
 * is never voided for waiting. Core asks once per document while nothing went wrong, and never after the
 * issuer attached a file of its own. A preview (`PhisBillingRenderInputFlag.Preview`) is asked once per
 * `billing:v1` `preview` call, not retried, and its answer is never stored.
 */
export interface PhisBillingRendererV1 {
  probe(input: { signal: AbortSignal }): Promise<PhisBillingRendererProbe>;
  render(input: PhisBillingRenderInput): Promise<PhisBillingRenderResult>;
}
