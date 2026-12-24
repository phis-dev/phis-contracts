/**
 * Products: what a Site has that somebody can hold (`products:v1`).
 *
 * A product in Core is an identity: that it exists, who supplies it, in what state it is. It is the
 * thing an entitlement entry names, so "this account holds this product" needs no mapping kept anywhere.
 * How it is sold -- a price, a period, a category, stock -- is a seller's listing, and a seller may keep
 * several for one product. How it is delivered -- a key, a file, a version -- is its supplier's.
 *
 * Three kinds of Add-on meet here without knowing each other: a supplier registers products and delivers
 * them, a seller reads them and sells them, a showcase reads them and shows them.
 *
 * Which language a product's texts are written in (`PhisProduct.sourceLocale`) is decided by one rule, for
 * every way a product reaches Core -- several suppliers or publishers may sell through one Site, each
 * writing in their own language:
 *
 * 1. The language the hand-over states always wins: `PhisProductDraft.sourceLocale` of a register,
 *    `sourceLocale` of `@phis/products`' `product.add` and of its Forms ("Language of the texts"), and a
 *    Site package proposal's (`PhisSitePackageProductProposal.sourceLocale`, the package's
 *    `phis.sourceLocale`).
 * 2. Otherwise, where the text is shipped by the Add-on itself -- the products of its manifest, and the
 *    texts it records through `translations:v1` without naming a language -- the manifest's
 *    `sourceLocale` (`PhisAddonManifestV1.sourceLocale`), which a manifest that declares products or
 *    requires `translations:v1` must state.
 * 3. Otherwise the text was typed by a person on the Site -- a staff Form, a seller's listing hint -- and
 *    is in the Site's source language. `@phis/products`' manifest language never stands in for what staff
 *    type into its Form: that is rule 3, unless the Form states another language, which is rule 1.
 *
 * The same language holds for every text of a product: title, summary, description and its link's label.
 *
 * What a consumer may rely on: `title` is the only text every product has. Summary, description, pictures
 * and link are optional presentation and may be empty. A supplier may register an identity-only product (a
 * thin projection: key, type, title) whose presentation stays with the supplier, which shows it itself. The
 * directory is not a mirror of an external catalogue; a bridge to one registers what Core needs to name,
 * gate and entitle the product, not a copy of the catalogue. The key and any reference or idempotency key
 * derived from an external system's identifiers are the bridge's business: derived, stable and never reused.
 */

import { readPhiLinkTarget, type PhiLinkTarget } from "./references.js";

/**
 * A product, named under the Add-on that supplies it: `@scope/name:key`.
 *
 * The supplier's id is the first half, so two Add-ons cannot name the same product. The key is
 * `^[a-z][a-z0-9.-]*$`, at most 96 characters, chosen by the supplier and never reused for something else.
 */
export type PhisProductId = `@${string}/${string}:${string}`;

/**
 * The longest product id, in characters, that Core keeps anywhere a product is held: an entitlement, a
 * delivery report, a payment line. A supplier id and a key that are each within their own bounds may still
 * make a longer id, and Core refuses such a product -- so an Add-on sizes what carries product ids (a
 * licence proof listing a bundle's parts, a parser) by this number.
 */
export const PHIS_PRODUCT_ID_MAX = 255;

/**
 * `draft`: not yet to be had. `active`: can be acquired. `withdrawn`: no longer acquired, and whoever
 * holds it keeps it as it was. `locked`: no longer acquired, and no entry for it counts while it is
 * locked -- the Site operator's alone, for a product that must not be used.
 *
 * A product somebody ever acquired is never deleted; it changes state.
 */
export type PhisProductState = "draft" | "active" | "withdrawn" | "locked";

/**
 * Who sells it. `own`: the Site, through its seller. `referral`: its publisher, at an address of their
 * own -- no seller of the Site lists it and nothing is recorded here unless the publisher reports it.
 * `payout`: the Site, which owes the publisher a share.
 * The list may grow in a minor release; a consumer treats a value it does not know as unsupported and does not fail.
 */
export type PhisProductSale = "own" | "referral" | "payout";

/**
 * What is true of a product, as bit flags (`PhisProduct.flags`). `Counted`, `Free` and `AccountRequired`
 * are the supplier's statement (`PhisProductDraft.flags`); `Supplied` and `Released` are Core's and never
 * written by a supplier. `Counted` and `AccountRequired` have the bits `PhisSitePackageProductFlag` gives
 * them.
 */
export const PhisProductFlag = {
  /** Holding it has a quantity that adds up (seats, hours) rather than being yes or no. Fixed once somebody holds the product. */
  Counted: 1 << 0,
  /**
   * It can only be acquired with an account -- a licence, a subscription -- not by a guest. The supplier
   * knows, and a seller's checkout asks for the sign-in where a product says so.
   */
  AccountRequired: 1 << 1,
  /** It costs nothing; its supplier may grant it without a source's leave (`entitlements:v1`). */
  Free: 1 << 2,
  /** The supplying Add-on is enabled for the Site. Where it is not, nobody delivers and the state is `withdrawn`. */
  Supplied: 1 << 3,
  /**
   * The Site operator released the terms: a publisher's product can be `active` only then; the Site's own
   * (`publisher` null) needs no release and always carries it.
   */
  Released: 1 << 4,
} as const;

/** The bits of `PhisProductFlag` that belong to the released terms (`PhisProductReleasedTerms.flags`). */
export const PHIS_PRODUCT_TERMS_FLAG_MASK = PhisProductFlag.Free | PhisProductFlag.AccountRequired;

/** What needs the Site operator's release on a publisher's product, the first time and on every change. */
export type PhisProductReleasedTerms = {
  readonly sale: PhisProductSale;
  readonly referralUrl: string | null;
  /**
   * `PhisProductFlag`. Of the terms only `Free` and `AccountRequired` (`PHIS_PRODUCT_TERMS_FLAG_MASK`) count:
   * in `pendingTerms` no other bit is set, on the product itself every bit is the product's.
   */
  readonly flags: number;
  /** A bundle's parts. Whoever holds the bundle holds each of them (`entitlements:v1` resolves it). */
  readonly parts: readonly PhisProductId[];
};

export type PhisProduct = PhisProductReleasedTerms & {
  readonly id: PhisProductId;
  /** The Add-on that registered it, and delivers it unless a deliverer claimed it (`deliverer`). */
  readonly supplier: string;
  /**
   * The Add-on that claimed the product's delivery by reporting it first, with a manifest that declares it
   * delivers (`PhisEntitlementsCapabilityV1.reportDelivery`); null: nobody did, and the supplier reports.
   * Released by staff under Accounting > Products, never by an Add-on.
   */
  readonly deliverer: string | null;
  /** The supplier's reference for whose product it is; opaque to Core. Null: the Site's own. */
  readonly publisher: string | null;
  /** The supplier's own word for what it is (`addon`, `download`, `plan`). Core keeps no list of them. */
  readonly type: string;
  /**
   * The language title, summary and description are written in, as a locale key in the catalogue's own
   * spelling (`de`, `pt-BR`): the product's own where its supplier stated one, else the Site's source
   * language. Always a language: Core states the Site's where the product keeps none, so a reader never
   * has to know the Site to know what it is reading. Which one it is, the rule at the top of this file
   * says.
   */
  readonly sourceLocale: string;
  /**
   * Which of title, summary, description and the link's label answer a translation into the `locale` read
   * rather than the text as written, as `PhisProductText` bits. Zero without a `locale`, in the product's own language and
   * wherever a provider failed. A description has the bit only where a person translated it whole under
   * Editor > Translations (or imported it): a Markdown document is never handed to a provider whole, and a
   * renderer translates a description without the bit paragraph by paragraph from `sourceLocale`.
   */
  readonly translated: number;
  /**
   * The name, as the supplier wrote it in `sourceLocale` -- or, read with a `locale`
   * (`PhisProductListInput.locale`), in that language.
   *
   * Title, summary and description are source texts of the Site's translation store, each under the
   * product's own context (`product <n> title`, `... summary`, `... description`, `<n>` Core's number for
   * the product), recorded by Core whenever the supplier registers the product: Editor > Translations lists
   * them, a translator translates them there, and a change of the text is a new message whose old
   * translation goes with the old text. A product written in another language than the Site's is read as
   * an external source (phis-server TRANSLATIONS.md, "External and non-canonical sources"): rendered into the
   * Site's language once, and every other language from that rendering.
   */
  readonly title: string;
  /**
   * The short text, as `title`: the source text, or with a `locale` its translation. Empty for none. Read in
   * a language nobody translated it into yet, title and summary are asked of the Site's translation provider
   * once and the answer kept, as a Widget's words are.
   */
  readonly summary: string;
  /**
   * The long description, as Markdown, as `title`: the source text, or with a `locale` the translation a
   * person wrote under Editor > Translations (or imported), the source text where nobody did -- a Markdown
   * document is never handed to a provider whole. Empty for none. What a product page shows under its
   * heading -- a seller shows the product's, it keeps none of its own. At most `PHIS_PRODUCT_DESCRIPTION_MAX`
   * characters.
   */
  readonly description: string;
  /**
   * The picture, as a Media Asset id -- what `assets:v1` answers as `mediaAssetId` for a file in one of
   * the supplier's slots, or an Asset of the Site's Media library.
   *
   * Only an Asset a visitor is served is accepted: it is ready, delivered publicly, and lies in the
   * Site's Space or in the registering supplier's own Add-on Space. An Asset of a User's or a Group's
   * Space, or of another Add-on's, is refused. A manifest names no picture, so a sync of the declared
   * products leaves the one that is set alone.
   */
  readonly imageAssetId: number | null;
  /**
   * Where the picture is served from, Site-relative, as Core addresses its own Media; null without one.
   * Read at the moment it is used and never stored, for the reason `PhisAddonAssetView.contentPath` gives.
   */
  readonly imagePath: string | null;
  /**
   * The icon, a small picture (a logo, an app icon) shown beside the title on the product's page, as a
   * Media Asset id. Accepted under exactly the rules of `imageAssetId`: only an Asset a visitor is served,
   * in the Site's Space or the registering supplier's own Add-on Space. A manifest names no icon either,
   * so a sync of the declared products leaves the one that is set alone.
   */
  readonly iconAssetId: number | null;
  /** Where the icon is served from, as `imagePath` is for the picture; null without one. */
  readonly iconPath: string | null;
  /**
   * The picture as a list or a table shows it: the Media library's `icon` variant (64 x 64, fitted whole
   * on a transparent ground, `PhiImageAssetVariantKey.Icon`), Site-relative and cache-safe (it carries
   * the Asset's revision). Null without a picture or where the picture is not an image. Read at the
   * moment it is used and never stored, as `imagePath`.
   */
  readonly imageListPath: string | null;
  /** The icon as a list or a table shows it, as `imageListPath` is for the picture; null without one. */
  readonly iconListPath: string | null;
  /**
   * Further pictures, first to last, beside `imageAssetId`: what a product page shows as its gallery. Each is
   * accepted under exactly the rules of `imageAssetId` -- only an Asset a visitor is served, in the Site's
   * Space or the registering supplier's own Add-on Space -- so every `path` here is a public address a
   * seller may hand on (a storefront elsewhere, a feed). An Asset deleted from the Media library leaves the
   * gallery; the Media library refuses to delete one a product still shows, as it does for the picture. At
   * most `PHIS_PRODUCT_GALLERY_MAX`. A manifest names no gallery, so a sync of the declared products leaves
   * the one that is set alone.
   */
  readonly gallery: readonly PhisProductGalleryPicture[];
  /**
   * Where the product's button leads -- its own page, a store listing, the publisher's site -- and what the
   * button says. Null: no button. A server before 0.8.1 states no link; absent reads as null.
   */
  readonly link?: PhisProductLink | null;
  readonly state: PhisProductState;
  /**
   * What the publisher asked to change of the released terms and the operator has not released yet. The
   * terms above stay in force until then. Title, summary, picture and icon change at once.
   */
  readonly pendingTerms: PhisProductReleasedTerms | null;
  /**
   * What other Add-ons attached, keyed by the Add-on that wrote it: a mark, a rating, a category of a
   * showcase. Display and filtering data, never authority.
   */
  readonly attributes: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
};

/** One picture of a product's gallery (`PhisProduct.gallery`). */
export type PhisProductGalleryPicture = {
  /** The Media Asset id, as `PhisProduct.imageAssetId` is for the picture. */
  readonly assetId: number;
  /**
   * Where it is served from, Site-relative and cache-safe (it carries the Asset's revision), as
   * `imagePath`; read at the moment it is used and never stored. It changes when the picture does, and a
   * change of the gallery owes `product.changed`, so a seller that copied the addresses elsewhere copies
   * them again.
   */
  readonly path: string;
  /** The picture as a list shows it small, as `imageListPath`; null where it is not an image. */
  readonly listPath: string | null;
};

/** The texts of a product, as bits (`PhisProduct.translated`). */
export const PhisProductText = {
  Title: 1 << 0,
  Summary: 1 << 1,
  Description: 1 << 2,
  /** The label of `PhisProduct.link`. */
  LinkLabel: 1 << 3,
} as const;

/**
 * A product's button: where it leads, and what it says (`PhisProduct.link`).
 *
 * `target` is a Page of the Site, named by its reference and resolved to an address wherever the button
 * is drawn, or an `https:` address elsewhere -- `PhiLinkTarget` of `@phis/contracts/references`, its
 * external kind narrowed to https. A Page reference outlives the Page moving; a Site-relative path is
 * never stored, for the reason `PhiLinkTarget` gives.
 *
 * `label` is a text of the product like its title: written in the product's `sourceLocale`, a source text
 * of the Site's translation store under the product's context (`product <n> link label`), and read with a
 * `locale` in that language -- asked of the Site's provider once where nobody translated it, as title and
 * summary are, with `PhisProductText.LinkLabel` in `translated`. Empty: the button says what the Widget
 * that draws it says by default.
 *
 * No target, no button. A label without a target is no link and is refused (`readPhisProductLink`).
 */
export type PhisProductLink = {
  readonly target: PhiLinkTarget;
  readonly label: string;
};

/** A product's button as a supplier or a proposal states it (`PhisProductDraft.link`). */
export type PhisProductLinkDraft = {
  target: PhiLinkTarget;
  /** In the product's `sourceLocale`, at most `PHIS_PRODUCT_LINK_LABEL_MAX` characters. Absent, null or empty: none. */
  label?: string | null;
};

/** The longest link label Core keeps, in characters. */
export const PHIS_PRODUCT_LINK_LABEL_MAX = 80;

const PHIS_PRODUCT_LINK_FIELDS: readonly string[] = ["target", "label"];

/**
 * Reads a product's link as a hand-over states it, under the rules of `PhisProductLink`: an object with a
 * `target` that `readPhiLinkTarget` takes, a Page or an `https:` address, and an optional `label` of at
 * most `PHIS_PRODUCT_LINK_LABEL_MAX` characters, trimmed, an empty one dropped. Absent or null is no link
 * and no issue. A label without a target, an unknown property, or a target of any other kind is an issue,
 * and `link` is then null.
 */
export function readPhisProductLink(value: unknown): { link: PhisProductLinkDraft | null; issue: string | null } {
  if (value === undefined || value === null) return { link: null, issue: null };
  if (!isPlainRecord(value)) return { link: null, issue: "`link` must be an object with a `target`" };
  const unknown = Object.keys(value).find((name) => !PHIS_PRODUCT_LINK_FIELDS.includes(name));
  if (unknown !== undefined) return { link: null, issue: `\`link\` has an unknown property "${unknown}"` };
  if (value.target === undefined || value.target === null) {
    return { link: null, issue: "`link` needs a `target`: a label without a target is no link" };
  }
  const target = readPhiLinkTarget(value.target);
  if (!target || (target.kind === "external" && !/^https:\/\/[^/]/iu.test(target.href))) {
    return { link: null, issue: "`link.target` must be a Page reference or an https address" };
  }
  const label = value.label;
  if (label !== undefined && label !== null && typeof label !== "string") {
    return { link: null, issue: "`link.label` must be a string" };
  }
  const trimmed = typeof label === "string" ? label.trim() : "";
  if (trimmed.length > PHIS_PRODUCT_LINK_LABEL_MAX) {
    return { link: null, issue: `\`link.label\` must be at most ${PHIS_PRODUCT_LINK_LABEL_MAX} characters` };
  }
  return { link: trimmed ? { target, label: trimmed } : { target }, issue: null };
}

/** The longest description Core keeps, in characters. */
export const PHIS_PRODUCT_DESCRIPTION_MAX = 20000;
/** The most pictures a product's gallery holds. */
export const PHIS_PRODUCT_GALLERY_MAX = 20;

/** What a supplier says of its own product. */
export type PhisProductDraft = {
  /** The key half of the id. */
  key: string;
  publisher?: string | null;
  type: string;
  title: string;
  summary: string;
  /** Markdown, as `PhisProduct.description`. Absent: none. */
  description?: string;
  /**
   * The button, as `PhisProduct.link`; its label in `sourceLocale` like the other texts. Absent or null:
   * none. Refused where `readPhisProductLink` reports an issue -- a label without a target among them.
   */
  link?: PhisProductLinkDraft | null;
  /**
   * The language title, summary, description and the link's label are written in, a locale key Core knows (`fr`, `pt-BR`);
   * refused otherwise. Absent or null: the Site's source language (rule 3 at the top of this file) -- `register` is the whole statement, so a supplier that changes a product written in another
   * language states it again. A change of the language is a change of every text: their translations go.
   */
  sourceLocale?: string | null;
  /** As `PhisProduct.imageAssetId`: refused unless a visitor is served it. Absent: none. */
  imageAssetId?: number | null;
  /** As `PhisProduct.iconAssetId`: refused unless a visitor is served it. Absent: none. */
  iconAssetId?: number | null;
  /**
   * The gallery's Media Asset ids, first to last, as `PhisProduct.gallery`: each refused unless a visitor is
   * served it, none twice, at most `PHIS_PRODUCT_GALLERY_MAX`. Absent: none.
   */
  gallery?: readonly number[];
  /** Absent: `own`. */
  sale?: PhisProductSale;
  referralUrl?: string | null;
  /**
   * `PhisProductFlag`: only `Counted` (fixed once somebody holds the product), `AccountRequired` and `Free`;
   * `Supplied` and `Released` are refused. Absent: 0.
   */
  flags?: number;
  parts?: readonly PhisProductId[];
};

export type PhisProductListInput = {
  /** Exactly these, at most 200, in whatever state unless `states` says otherwise -- a seller's listings. */
  ids?: readonly PhisProductId[];
  supplier?: string;
  publisher?: string;
  type?: string;
  /** Absent: `active` only; with `ids`, absent means every state. */
  states?: readonly PhisProductState[];
  /** Absent: both. `false` is what an operator's release list asks for. */
  released?: boolean;
  cursor?: string | null;
  /** At most 200; absent: 50. */
  limit?: number;
  /**
   * The language to answer `title`, `summary` and `description` in -- a reader's, `PhisAddonRequestContext.locale`
   * of the request a catalogue answers. Null or absent: the texts as the supplier wrote them, in the
   * product's `sourceLocale`, which is what a supplier reads to write its product back and what a seller
   * copies into an order. A language the Site does not translate into is answered the source texts.
   * `PhisProduct.translated` says which text answers a translation.
   */
  locale?: string | null;
};

/** The most ids a search takes and answers. */
export const PHIS_PRODUCT_SEARCH_MAX = 1000;
export const PHIS_PRODUCT_SEARCH_QUERY_MAX = 100;
export const PHIS_PRODUCT_SEARCH_WORDS_MAX = 8;

export type PhisProductSearchInput = {
  /** 1 to `PHIS_PRODUCT_SEARCH_QUERY_MAX` characters, at most `PHIS_PRODUCT_SEARCH_WORDS_MAX` words. */
  query: string;
  /** Only among these, at most `PHIS_PRODUCT_SEARCH_MAX`. Absent: every active product of the Site. */
  ids?: readonly PhisProductId[];
  /** As `PhisProductListInput.locale`. */
  locale?: string | null;
  /** At most, and absent: `PHIS_PRODUCT_SEARCH_MAX`. */
  limit?: number;
};

/**
 * `limited`: `ids` may not be all that matches -- more matched than `ids` holds, or Core stopped looking before
 * every product's text in the asked language was at hand. Narrow the query, or ask again later.
 */
export type PhisProductSearchResult = { readonly ids: readonly PhisProductId[]; readonly limited: boolean };

/**
 * Why `products:v1` refused a call (`PhisProductError.code`), in the vocabulary of `PhisEntitlementErrorCode`:
 *
 * - `invalid_input`: the call is not of the contract's shape -- an id or key that is none, a draft field
 *   out of bounds, a picture, icon or gallery Asset a visitor would not be served, a link to no Page of
 *   the Site, parts that would contain the product itself, attributes that are not a JSON object or pass
 *   the bound of one Add-on's attributes, a cursor this directory did not hand out.
 * - `not_found`: a part (`parts`) that is no product of this Site. A product of this supplier that is not
 *   there is no refusal: `setState` and `annotate` answer null, `remove` false.
 * - `forbidden`: an unverified hook writing (`register`, `setState`, `remove`, `annotate`), and `locked` asked
 *   of `setState` -- locking is the operator's.
 * - `invalid_state`: the product is not in a state for the call -- `setState` on a locked product, `active`
 *   on a publisher's product that is not released, a `register` that changes the publisher, or whether a
 *   product named by an entitlement counts.
 * - `conflict`: something changed under the call; read again and ask again.
 *
 * May grow in a minor release; an unknown code is a refusal like any other.
 */
export type PhisProductErrorCode = "invalid_input" | "not_found" | "forbidden" | "invalid_state" | "conflict";

/**
 * What every refusal of `products:v1` throws: an `Error` whose `name` is `"PhisProductError"` and whose
 * `code` says why; the message is for a log and may change. Read it with `isPhisProductError`, never with
 * `instanceof` or the message. A fault that is not a refusal throws whatever it is.
 */
export type PhisProductError = Error & { readonly name: "PhisProductError"; readonly code: PhisProductErrorCode };

/** Whether `error` is a refusal of `products:v1` (`PhisProductError`), by its `name` and `code`. */
export function isPhisProductError(error: unknown): error is PhisProductError {
  return error instanceof Error && error.name === "PhisProductError"
    && typeof (error as { code?: unknown }).code === "string";
}

/**
 * `products:v1`.
 *
 * Reading is open to every Add-on that requires the capability. A supplier writes its own products and
 * nobody else's: another supplier's product is not found, never refused. Any Add-on writes its own
 * entry of a product's attributes. Releasing, locking, and withdrawing somebody else's product are the
 * Site operator's and not here.
 *
 * An unverified hook -- a public read point, where nobody is signed in -- reads `active` products and
 * nothing else: `get` answers null for a product in any other state, `list` answers active ones whatever
 * `states` asks for, and `pendingTerms` is null there. It writes nothing. A catalogue is public; what is
 * not yet or no longer in it is not. Attributes are therefore public as well, and an Add-on puts nothing
 * there that is not.
 *
 * Every refusal throws a `PhisProductError` with a `code` (`PhisProductErrorCode`, which lists the cases).
 */
export type PhisProductsCapabilityV1 = {
  list(input?: PhisProductListInput): Promise<{ products: readonly PhisProduct[]; nextCursor: string | null }>;
  /**
   * The active products whose title or summary holds every word of `query`, best first: title before summary,
   * then Core's order. Looks in the texts as `locale` reads them and in the source texts; case and accents do
   * not count. A malformed input is refused (`invalid_input`).
   */
  search(input: PhisProductSearchInput): Promise<PhisProductSearchResult>;
  /** One product; `locale` as `PhisProductListInput.locale`. */
  get(input: { id: PhisProductId; locale?: string | null }): Promise<PhisProduct | null>;
  /**
   * Registers this supplier's product, or changes it. Idempotent on the key: the same draft twice changes
   * nothing. A new product starts as `draft`. On a released product of a publisher, changed terms are
   * held as `pendingTerms`. Title, summary and description are recorded as the Site's source texts in the
   * same transaction (`PhisProduct.title`), and the answer is in the source language, `sourceLocale` the
   * draft's or the Site's.
   *
   * Refused where `imageAssetId`, `iconAssetId` or an entry of `gallery` names an Asset a visitor would not
   * be served: one that is not ready, not delivered publicly, or in neither the Site's Space nor this
   * supplier's own Add-on Space. The message says so without saying whether an Asset of that id exists
   * elsewhere. A change of the description or of the gallery -- its pictures or their order -- is a change
   * like any other: it raises the version and owes `product.changed`.
   */
  register(input: PhisProductDraft): Promise<PhisProduct>;
  /**
   * Moves this supplier's own product between `draft`, `active` and `withdrawn`. `active` is refused for
   * a publisher's product that is not released, and every move is refused on a locked one. Null where it
   * has none by that key.
   */
  setState(input: { key: string; state: "draft" | "active" | "withdrawn" }): Promise<PhisProduct | null>;
  /** Removes this supplier's own product that nobody ever acquired. False where somebody did, or it has none. */
  remove(input: { key: string }): Promise<boolean>;
  /** Writes the calling Add-on's own attributes of a product, whole; null takes them away. */
  annotate(input: { id: PhisProductId; data: Readonly<Record<string, unknown>> | null }): Promise<PhisProduct | null>;
};

/**
 * Core's event when a product was registered, changed (its description and its gallery included), released,
 * moved to another state, lost or regained its supplier, or its deliverer claimed or was released (`deliverer`). It carries no state -- a handler reads the product -- and reaches every enabled
 * Add-on of the Site that declares a handler for it. A seller takes a product out of sale on it.
 */
export type PhisProductChangedEventFacts = {
  event: "product.changed";
  subject: { kind: "product"; productId: PhisProductId };
};

/**
 * A product a package carries, declared in its manifest and registered when the Add-on is enabled for a
 * Site. What an Add-on makes at runtime it registers through the capability.
 *
 * The manifest is the statement of every field it carries, and of nothing else: it names no picture, no
 * icon and no gallery, so a sync (enabling the Add-on, reconciling a release) neither sets nor clears
 * `imageAssetId`, `iconAssetId` or `gallery`. It may carry a `description` and a `link`, which it then states
 * as every other text: absent is none. A manifest knows no Page of a Site, so a link's Page target names a
 * Module Page (`createPhiPageReference({ kind: "module", ... })`), else an https address. Its texts are in the manifest's `sourceLocale` (rule 2 at the top of this file), which a manifest declaring products must state; a descriptor names no language of its own.
 */
export type PhisAddonProductDescriptor = Omit<PhisProductDraft, "publisher" | "imageAssetId" | "iconAssetId" | "gallery" | "sourceLocale">;

/**
 * Who makes the products a Site package proposes: `@phis/products`, the supplier of the Site's own
 * products made by hand, through its command `product.add`. Core names it rather than looking for a
 * supplier, because a proposal is a product the Site will keep as its own -- edited, withdrawn or removed
 * on the Products page like any other -- and that is the one supplier whose products those are.
 */
export const PHIS_SITE_PACKAGE_PRODUCT_SUPPLIER = {
  addonId: "@phis/products",
  command: "product.add",
} as const;

/** What a proposed product is besides its texts, as bits (`PhisSitePackageProductProposal.flags`). */
export const PhisSitePackageProductFlag = {
  /** Holding it has a quantity that adds up (seats, hours): `product.add`'s `counted`. */
  Counted: 1 << 0,
  /** It can only be acquired with an account: `product.add`'s `accountRequired`. */
  AccountRequired: 1 << 1,
} as const;

/** Every bit `PhisSitePackageProductFlag` names. */
export const PHIS_SITE_PACKAGE_PRODUCT_FLAG_MASK =
  PhisSitePackageProductFlag.Counted | PhisSitePackageProductFlag.AccountRequired;

/** A proposal's own key: a lower-case word, or words joined by dashes, at most 48 characters. */
export const PHIS_SITE_PACKAGE_PRODUCT_KEY_PATTERN = /^[a-z][a-z0-9-]*$/;
export const PHIS_SITE_PACKAGE_PRODUCT_KEY_MAX = 48;
/** The product's kind (`product.add`'s `kind`, Core's `type`), as `@phis/products` takes it. */
export const PHIS_SITE_PACKAGE_PRODUCT_KIND_PATTERN = /^[a-z][a-z0-9-]*$/;
export const PHIS_SITE_PACKAGE_PRODUCT_KIND_MAX = 64;
/** As Core keeps them (`phis.products`: `VARCHAR(200)`, `VARCHAR(1000)`). */
export const PHIS_SITE_PACKAGE_PRODUCT_TITLE_MAX = 200;
export const PHIS_SITE_PACKAGE_PRODUCT_SUMMARY_MAX = 1000;
/** As Core keeps it (`PHIS_PRODUCT_DESCRIPTION_MAX`). */
export const PHIS_SITE_PACKAGE_PRODUCT_DESCRIPTION_MAX = PHIS_PRODUCT_DESCRIPTION_MAX;
/** As a product's gallery holds them (`PHIS_PRODUCT_GALLERY_MAX`). */
export const PHIS_SITE_PACKAGE_PRODUCT_GALLERY_MAX = PHIS_PRODUCT_GALLERY_MAX;
/** A product key in Core (`^[a-z][a-z0-9.-]*$`, at most 96 characters). */
const PHIS_PRODUCT_KEY_PATTERN = /^[a-z][a-z0-9.-]*$/;
const PHIS_PRODUCT_KEY_MAX = 96;
/** A package name, or each half of a scoped one, that can stand in a product key. */
const PHIS_SITE_PACKAGE_NAME_PART_PATTERN = /^[a-z][a-z0-9-]*$/;

/**
 * A product a Site package proposes, under `phis.products` in its `package.json`.
 *
 * What `@phis/products`' `product.add` takes, and nothing else: a Site package proposes products the Site
 * then owns, so it can say what a person on the Products page could say. Core makes each one once per Site
 * (`phis-site module products sync`), keyed by the package and this key, and never again: a product the Site
 * already had under the key, or changed or removed since, is left as it is. Title, summary and description
 * are in the package's `phis.sourceLocale` (`PhisModulePackageDeclaration`, null meaning `en`), which the
 * reader states on every proposal as `sourceLocale` and Core hands on to `product.add`.
 *
 * Core takes them when a Site Admin activates the package in the Builder (publishes an Area's Module
 * selection that holds one of its Modules), as that admin; `phis-site area modules --publish` does so as
 * the member whose token it uses.
 */
export type PhisSitePackageProductProposal = {
  /** The package's own name for it, unique in the package; the product's key is derived from it (`phisSitePackageProductKey`). */
  key: string;
  /**
   * The language its texts are written in: the package's `phis.sourceLocale`, `en` where it states none.
   * Never written per product in `package.json` -- one package is written by one hand -- but stated by
   * `readPhisSitePackageProductProposals` on each proposal it reads, and required of one Core is handed.
   */
  sourceLocale: string;
  title: string;
  /** Absent: none. */
  summary?: string;
  /** Markdown, at most `PHIS_SITE_PACKAGE_PRODUCT_DESCRIPTION_MAX` characters. Absent: none. */
  description?: string;
  /**
   * The button, as `PhisProduct.link`, its label in `sourceLocale`: a Module Page of the package
   * (`createPhiPageReference({ kind: "module", ... })`) or an https address, since a package knows no Page
   * of the Site. Read by `readPhisProductLink`; a label without a target is refused. Absent: none.
   */
  link?: PhisProductLinkDraft;
  /** Absent: `@phis/products`' default, `product`. */
  kind?: string;
  /** Absent: `draft`, as `product.add` makes it. */
  state?: "draft" | "active";
  /** `PhisSitePackageProductFlag`. Absent: none. */
  flags?: number;
  /** The key of one of this package's own Media files (`phis.media.files[].key`), imported into the Site's Media library. */
  picture?: string;
  /** As `picture`, for the small picture beside the title. */
  icon?: string;
  /**
   * The gallery, first to last: keys of this package's own Media files as `picture` is, none twice, at most
   * `PHIS_SITE_PACKAGE_PRODUCT_GALLERY_MAX`. Core takes the proposal only once every one of them is in the
   * Site's Media library. Absent: none.
   */
  gallery?: string[];
};

/**
 * The key a proposal's product has at the Site: the package name's parts and the proposal's key, joined by
 * dots -- `@phis/phisys` and `phivoice-ai` are `phis.phisys.phivoice-ai`, the product
 * `@phis/products:phis.phisys.phivoice-ai`. Two packages cannot collide, because neither the parts nor the
 * key may hold a dot. Null where the package name cannot stand in a key (a dot, an underscore, a leading
 * digit) or the whole is longer than Core keeps.
 */
export function phisSitePackageProductKey(packageName: string, key: string): string | null {
  const parts = packageName.startsWith("@") ? packageName.slice(1).split("/") : [packageName];
  if (
    parts.length > 2 ||
    parts.some((part) => !PHIS_SITE_PACKAGE_NAME_PART_PATTERN.test(part)) ||
    !PHIS_SITE_PACKAGE_PRODUCT_KEY_PATTERN.test(key) ||
    key.length > PHIS_SITE_PACKAGE_PRODUCT_KEY_MAX
  ) {
    return null;
  }
  const productKey = [...parts, key].join(".");
  return productKey.length <= PHIS_PRODUCT_KEY_MAX && PHIS_PRODUCT_KEY_PATTERN.test(productKey) ? productKey : null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const PROPOSAL_FIELDS = ["key", "title", "summary", "description", "link", "kind", "state", "flags", "picture", "icon", "gallery"] as const;

/** A locale key as a package states one (`fr`, `pt-BR`); whether Core translates it is Core's to say. */
const PHIS_SITE_PACKAGE_LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

/**
 * Reads one proposal, reporting into `report(where, message)`. `mediaFileKeys` are the keys of the
 * package's `phis.media.files` a `picture` or `icon` must name; null where the caller does not hold the
 * package (Core, which is handed one proposal), and then they need only be a key. `packageSourceLocale` is
 * the package's language where the caller holds the package, and the proposal then names none of its
 * own; null where Core is handed one, which must state its `sourceLocale`.
 */
function readProposal(
  packageName: string,
  entry: unknown,
  where: string,
  mediaFileKeys: ReadonlySet<string> | null,
  packageSourceLocale: string | null,
  report: (where: string, message: string) => void,
): PhisSitePackageProductProposal | null {
  if (!isPlainRecord(entry)) {
    report(where, "must be an object");
    return null;
  }
  let valid = true;
  const fault = (at: string, message: string) => {
    valid = false;
    report(at, message);
  };
  const known: readonly string[] = packageSourceLocale === null ? [...PROPOSAL_FIELDS, "sourceLocale"] : PROPOSAL_FIELDS;
  for (const name of Object.keys(entry)) {
    if (!known.includes(name)) {
      fault(where, name === "sourceLocale" ? "a proposal names no language of its own; the package's phis.sourceLocale is its language" : `unknown property "${name}"`);
    }
  }
  const key = entry.key;
  if (typeof key !== "string" || key.length > PHIS_SITE_PACKAGE_PRODUCT_KEY_MAX || !PHIS_SITE_PACKAGE_PRODUCT_KEY_PATTERN.test(key)) {
    report(where, `key ${JSON.stringify(key)} must be 1 to ${PHIS_SITE_PACKAGE_PRODUCT_KEY_MAX} lowercase letters, digits or hyphens, starting with a letter`);
    return null;
  }
  const at = `${where} (key "${key}")`;
  if (phisSitePackageProductKey(packageName, key) === null) {
    fault(at, `the product key cannot be made from the package name: each part of it must be lowercase letters, digits or hyphens, starting with a letter, and the whole at most ${PHIS_PRODUCT_KEY_MAX} characters`);
  }
  const text = (name: "title" | "summary" | "description", max: number, required: boolean) => {
    const value = entry[name];
    if (value === undefined && !required) return undefined;
    if (typeof value !== "string" || value.trim() === "" || value.trim().length > max) {
      fault(at, `\`${name}\` must be ${required ? "a" : "an optional"} non-empty string of at most ${max} characters`);
      return undefined;
    }
    return value.trim();
  };
  const sourceLocale = packageSourceLocale ?? entry.sourceLocale;
  if (typeof sourceLocale !== "string" || !PHIS_SITE_PACKAGE_LOCALE_PATTERN.test(sourceLocale)) {
    fault(at, `\`sourceLocale\` ${JSON.stringify(sourceLocale)} must be a locale key such as en, fr or pt-BR`);
  }
  const title = text("title", PHIS_SITE_PACKAGE_PRODUCT_TITLE_MAX, true);
  const summary = text("summary", PHIS_SITE_PACKAGE_PRODUCT_SUMMARY_MAX, false);
  const description = text("description", PHIS_SITE_PACKAGE_PRODUCT_DESCRIPTION_MAX, false);
  const { link, issue: linkIssue } = readPhisProductLink(entry.link);
  if (linkIssue !== null) fault(at, linkIssue);
  const kind = entry.kind;
  if (kind !== undefined && (typeof kind !== "string" || kind.length > PHIS_SITE_PACKAGE_PRODUCT_KIND_MAX || !PHIS_SITE_PACKAGE_PRODUCT_KIND_PATTERN.test(kind))) {
    fault(at, `\`kind\` must be a lower-case word, or words joined by dashes, of at most ${PHIS_SITE_PACKAGE_PRODUCT_KIND_MAX} characters`);
  }
  const state = entry.state;
  if (state !== undefined && state !== "draft" && state !== "active") fault(at, "`state` must be draft or active");
  const flags = entry.flags;
  if (flags !== undefined && (!Number.isSafeInteger(flags) || (flags as number) < 0 || ((flags as number) & ~PHIS_SITE_PACKAGE_PRODUCT_FLAG_MASK) !== 0)) {
    fault(at, "`flags` must be a sum of PhisSitePackageProductFlag bits (Counted 1, AccountRequired 2)");
  }
  const isMediaKey = (value: unknown) =>
    typeof value === "string" && (mediaFileKeys ? mediaFileKeys.has(value) : /^[a-z0-9][a-z0-9-]*$/.test(value));
  for (const name of ["picture", "icon"] as const) {
    const value = entry[name];
    if (value === undefined) continue;
    if (!isMediaKey(value)) fault(at, `\`${name}\` ${JSON.stringify(value)} must be the key of one of this package's phis.media.files`);
  }
  const gallery = entry.gallery;
  if (gallery !== undefined) {
    if (!Array.isArray(gallery) || gallery.length > PHIS_SITE_PACKAGE_PRODUCT_GALLERY_MAX) {
      fault(at, `\`gallery\` must be a list of at most ${PHIS_SITE_PACKAGE_PRODUCT_GALLERY_MAX} keys of this package's phis.media.files`);
    } else {
      for (const value of gallery) {
        if (!isMediaKey(value)) fault(at, `\`gallery\` entry ${JSON.stringify(value)} must be the key of one of this package's phis.media.files`);
      }
      if (new Set(gallery).size !== gallery.length) fault(at, "`gallery` names a Media file twice");
    }
  }
  if (!valid || title === undefined || typeof sourceLocale !== "string") return null;
  return {
    key,
    sourceLocale,
    title,
    ...(summary !== undefined ? { summary } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(link ? { link } : {}),
    ...(typeof kind === "string" ? { kind } : {}),
    ...(state === "draft" || state === "active" ? { state } : {}),
    ...(typeof flags === "number" && flags !== 0 ? { flags } : {}),
    ...(typeof entry.picture === "string" ? { picture: entry.picture } : {}),
    ...(typeof entry.icon === "string" ? { icon: entry.icon } : {}),
    ...(Array.isArray(gallery) && gallery.length > 0 ? { gallery: [...gallery] as string[] } : {}),
  };
}

/**
 * Reads `phis.products` of one package's `phis` block and reports every violation, each with the package
 * and the key it is about.
 *
 * Strict, as `phis.media` is read: an unknown property, a wrong type, a key that is not one or comes twice, a
 * `link` `readPhisProductLink` refuses,
 * a package name that cannot stand in a product key, flags this release does not name, and a `picture`,
 * `icon` or `gallery` entry that is no key of the package's `phis.media.files` (or one the gallery names twice). `proposals` is empty when the package
 * proposes nothing or proposes wrongly; `issues` says which. Every proposal carries the package's
 * `phis.sourceLocale` as its `sourceLocale`, `en` where the package states none.
 */
export function readPhisSitePackageProductProposals(
  packageName: string,
  phisBlock: unknown,
): { proposals: PhisSitePackageProductProposal[]; issues: string[] } {
  const issues: string[] = [];
  const report = (where: string, message: string) => issues.push(`${packageName}: ${where}: ${message}`);
  if (!isPlainRecord(phisBlock) || phisBlock.products === undefined) return { proposals: [], issues };
  if (!Array.isArray(phisBlock.products)) {
    report("phis.products", "must be an array");
    return { proposals: [], issues };
  }
  // Null means en, as PhisModulePackageDeclaration says; a malformed one is the declaration reader's to refuse.
  const packageSourceLocale = typeof phisBlock.sourceLocale === "string" && phisBlock.sourceLocale.trim() ? phisBlock.sourceLocale.trim() : "en";
  const media = isPlainRecord(phisBlock.media) && Array.isArray(phisBlock.media.files) ? phisBlock.media.files : [];
  const mediaFileKeys = new Set(media.flatMap((file) =>
    isPlainRecord(file) && typeof file.key === "string" ? [file.key] : []));
  const seen = new Set<string>();
  const proposals: PhisSitePackageProductProposal[] = [];
  phisBlock.products.forEach((entry: unknown, index: number) => {
    const where = `phis.products[${index}]`;
    const proposal = readProposal(packageName, entry, where, mediaFileKeys, packageSourceLocale, report);
    if (!proposal) return;
    if (seen.has(proposal.key)) {
      report(`${where} (key "${proposal.key}")`, "key is already used by another product of this package");
      return;
    }
    seen.add(proposal.key);
    proposals.push(proposal);
  });
  return issues.length > 0 ? { proposals: [], issues } : { proposals, issues };
}

/**
 * One proposal as Core is handed it, without the package around it: the same rules, except that a
 * `picture`, `icon` or `gallery` entry need only be a Media key -- whether the package declares it is the sender's to
 * check, and whether the Site holds it is Core's -- and `sourceLocale` is required, as the package's reader
 * stated it.
 */
export function readPhisSitePackageProductProposal(
  packageName: string,
  value: unknown,
): { proposal: PhisSitePackageProductProposal | null; issues: string[] } {
  const issues: string[] = [];
  const proposal = readProposal(packageName, value, "proposal", null, null, (where, message) =>
    issues.push(`${packageName}: ${where}: ${message}`));
  return { proposal: issues.length > 0 ? null : proposal, issues };
}

/*
 * What Core and the Site's CLI say to each other about proposed products (`phis-site module products`).
 */

/**
 * The bits of `site_module_products.flags`.
 *
 * `Found`: the Site had a product under the derived key already when the proposal was first taken, so
 * Core made nothing and left that product as it was.
 */
export const PhisSiteModuleProductFlag = {
  Found: 1 << 0,
} as const;

/**
 * What one proposal came to.
 *
 * - `created`: `@phis/products` made the product now.
 * - `found`: the Site had a product under the key already; it is recorded as taken and left alone.
 * - `taken`: recorded before; nothing is asked or changed, whatever became of the product since.
 * - `waiting`: not taken yet, and nothing is wrong with it -- it waits for a Site Admin to activate the
 *   package in the Builder (`activation`), `@phis/products` is not on for the Site, or a picture the
 *   proposal names has not been imported (`phis-site module media sync`). The next attempt asks again.
 * - `refused`: `@phis/products` said no (a person without its `editor` role, Core's refusal); not recorded,
 *   so the next sync asks again.
 */
export type PhisModuleProductStatus = "created" | "found" | "taken" | "waiting" | "refused";

export type PhisModuleProductOutcome = {
  packageName: string;
  key: string;
  status: PhisModuleProductStatus;
  /** The product's key under `@phis/products`; the product is `@phis/products:<productKey>`. */
  productKey: string;
  /** For `waiting` and `refused`: a word to sort by. */
  reason?: string;
  /** A sentence for the operator. */
  detail?: string;
};

/** One recorded proposal, as `GET /api/v1/module-products` answers it. */
export type PhisModuleProductRow = {
  packageName: string;
  key: string;
  productKey: string;
  /** `PhisSiteModuleProductFlag`. */
  flags: number;
  createdAt: string;
};

/** One proposal Core keeps as the CLI last handed it over, and why the last attempt left it waiting. */
export type PhisModuleProductProposalRow = {
  packageName: string;
  key: string;
  /** Null before any attempt in the Builder, and once a changed proposal was handed over. */
  waitingReason: string | null;
  waitingDetail: string | null;
};

export type PhisModuleProductMapping = {
  rows: PhisModuleProductRow[];
  /** What Core keeps of the packages' proposals (DB.md `site_module_product_proposals`). */
  proposals: PhisModuleProductProposalRow[];
};
