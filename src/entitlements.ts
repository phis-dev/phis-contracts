import type { PhisPaymentSubscriptionId } from "./payments.js";
import type { PhisProductId } from "./products.js";
import type { PhiPageReference } from "./references.js";

/**
 * Entitlements: who holds which product, from when until when (`entitlements:v1`).
 *
 * The neutral fact between the one who sells and the one who supplies. A source -- a shop, later a
 * reconciler of App Store purchases -- states that a subject holds a product of the Site's directory
 * (`products:v1`); the product's supplier reads whether. Core owns the entries and the rules, so neither
 * needs to see the other's tables, and the Site's operator says which source may write.
 *
 * What holding a product *means* -- a licence key, a download, a seat -- is the business of the Add-on
 * that supplies it. Prices, keys and devices are not Core's words.
 */

/**
 * Who is entitled: a reference Core issues, one per person and Site, and never a user id.
 *
 * An Add-on learns the subject of the acting user and may store it -- a shop on an order, a licence
 * Add-on beside a key -- and two Add-ons of one Site hold the same reference for the same person, which
 * is what lets a purchase in one become a right in the other. Whose it is, only Core knows.
 */
export type PhisEntitlementSubject = string;

/** The source of an entry Core's operator wrote by hand; every other source is an Add-on's id. */
export const PHIS_ENTITLEMENT_CORE_SOURCE = "@phis/server" as const;

/**
 * What is true of one entry, as bit flags (`PhisEntitlement.flags`). An entry with either bit does not
 * count. A source sets and clears `Suspended` through `update` (`setFlags`, `clearFlags`); `Revoked` only
 * `revoke` sets, and nothing clears.
 *
 * Two bits and not one, because they are taken back differently: a revoked entry is over, a suspended one
 * waits -- a period whose payment failed and is being retried.
 *
 * Only the entry's own source sets `Suspended`, on its own entry, and only by a decision of its own (staff
 * holding an order back). Neither the seller of a subscription nor Core sets it for an unpaid period: an
 * entry bound to a subscription follows it by itself, and the grace after an unpaid period's end is read as
 * `PhisEntitlementStateFlag.InGrace`. A supplier or deliverer never sets it either -- the entry is not its
 * own; one that stops a service at the paid end (a hosted instance suspended at `paidUntil`) does so in its
 * own system on `InGrace`, and the entry keeps counting until `until`.
 */
export const PhisEntitlementFlag = {
  Revoked: 1 << 0,
  Suspended: 1 << 1,
} as const;

/** One source's statement that a subject holds a product. */
export type PhisEntitlement = {
  readonly id: number;
  readonly product: PhisProductId;
  readonly subject: PhisEntitlementSubject;
  /** The Add-on that wrote it, or `PHIS_ENTITLEMENT_CORE_SOURCE` (by hand, or by a group rule: `origin`). */
  readonly source: string;
  /**
   * How the entry came to be: stated by its `source` (a purchase, an invitation, staff by hand), or given
   * by a group rule (`PhisEntitlementGroupRule`) for as long as the subject is a member of that group.
   */
  readonly origin: PhisEntitlementOrigin;
  /**
   * The source's own name for it -- an order number -- unique per source and product. Where the order lives
   * in an external system, deriving the reference from its id is the bridge's business: derived, stable,
   * never reused.
   */
  readonly reference: string;
  readonly startsAt: string;
  /**
   * Null: without an end. On an entry bound to a subscription it is not written by anybody: it is the end
   * of that subscription's latest paid period, as Core reads it now, without the grace -- the entry may
   * go on counting after it (`subscriptionId`), and `PhisEntitlementState.until` says until when.
   */
  readonly endsAt: string | null;
  /**
   * The subscription of `payments:v1` the entry follows, or null. A bound entry counts while the
   * subscription's paid period lasts and, as long as the subscription has not ended, for the
   * subscription's `graceDays` after it (0 to 30, set from what was sold and by an applied change) -- so a
   * renewal needs no write, a late payment does not switch anything off at once, and a period that stays
   * unpaid ends the entitlement by itself, as it ends the subscription. A change of the subscription's
   * terms needs no write either: the end is read from the latest paid period and the grace of then.
   */
  readonly subscriptionId: PhisPaymentSubscriptionId | null;
  /**
   * The entry of the same source this one took the place of (`grant` with `replaces`), named as the source
   * names it; null where it replaced none. Written once with the entry and never changed. What lets a
   * supplier read a switch -- Private to Premium, a single part to the whole bundle -- as one move and
   * resize, re-point a key or carry a device over, rather than deprovision the old product and provision
   * the new one: the old entry's `revoke` is then no deletion.
   */
  readonly replaces: PhisEntitlementReplaced | null;
  /** Null on a product that does not count; at least 1 on one that does. */
  readonly quantity: number | null;
  /** `PhisEntitlementFlag`. */
  readonly flags: number;
  /**
   * How far the entry is delivered, as reported (`reportDelivery`) by each product's deliverer, or by its
   * supplier where no deliverer claimed it: one report per product delivered, in product id order -- the
   * entry's own product, or for an entry on a bundle each part somebody reported. Empty until somebody
   * reports. What the seller's order page shows without knowing who delivered.
   */
  readonly delivery: readonly PhisEntitlementDelivery[];
  /**
   * Whether the entry counts now, and if not, why: `valid` -- neither flag, started, not ended (for a bound
   * entry: its subscription still carries it), and its product not locked. Otherwise the first that
   * applies, in this order: `revoked`, `suspended` (the flags), `product-locked`, `not-started` (`startsAt`
   * still ahead), `ended` (`endsAt` passed, or for a bound entry its subscription no longer carries it).
   */
  readonly standing: PhisEntitlementStanding;
  readonly createdAt: string;
  readonly updatedAt: string;
};

/**
 * How an entry came to be (`PhisEntitlement.origin`).
 *
 * - `source`: its source stated it -- a shop's purchase, an invitation, staff by hand -- and only that source
 *   changes it or takes it back.
 * - `group`: Core wrote it because the subject is a member of `groupId` and a group rule gives that group's
 *   members the product (`PhisEntitlementGroupRule`); its source is `PHIS_ENTITLEMENT_CORE_SOURCE` and its
 *   reference Core's own. Leaving the group, the rule being removed, or the group no longer relaying its
 *   members (retired, or its provider gone) revokes this entry and nothing else: what the same subject holds
 *   by a purchase, an invitation or staff's hand stays. No source's `update` or `revoke` reaches it.
 */
export type PhisEntitlementOrigin =
  | { readonly kind: "source" }
  | { readonly kind: "group"; readonly groupId: number };

/**
 * "Members of this group hold this product": a rule Core carries out (`entitlements:v1` `setGroupRule`).
 *
 * Who is a member is `groups:v1`'s answer -- directly or through nested groups (`nest`), at any level --
 * and Core follows it: joining gives the subject an entry on `product` (origin `group`, without an end, quantity
 * 1 on a counted product and null otherwise), leaving revokes that entry, each with `entitlement.changed`.
 * While the product is not `active` joining gives nothing, as a `grant` would be refused; the entries given
 * before stay, as any entry does, and once it is `active` again every member without one is given it. A
 * member counts only while the group's provider and the provider their membership came from are available
 * on the Site, as for the member's group claims. A rule set on a group
 * that already has members gives each of them an entry, in batches through Core's event outbox; removing
 * it takes back what it gave. One entry per rule and subject, however many ways the subject is in the
 * group; two rules that both lead to a subject give two entries, and leaving one group takes back only its
 * own.
 */
export type PhisEntitlementGroupRule = {
  readonly id: number;
  readonly groupId: number;
  readonly product: PhisProductId;
  /** Who set it: an Add-on's id, or `PHIS_ENTITLEMENT_CORE_SOURCE` where staff set it through Core. */
  readonly setBy: string;
  readonly createdAt: string;
};

/** An entry named by its source's reference on a product (`PhisEntitlement.replaces`, `grant`'s `replaces`). */
export type PhisEntitlementReplaced = {
  readonly product: PhisProductId;
  readonly reference: string;
};

/** Whether one entry counts now, and why not (`PhisEntitlement.standing`). */
export type PhisEntitlementStanding = "valid" | "not-started" | "ended" | "revoked" | "suspended" | "product-locked";

/**
 * How far what an entry holds is delivered: `pending` (on its way -- a key being made, an
 * account being set up), `delivered`, or `failed` (it gave up; the seller's staff look into it). Separate
 * from `standing`: an entry counts whether or not its product reached the person, and a delivery report
 * never makes one count or stop counting.
 */
export type PhisEntitlementDeliveryState = "pending" | "delivered" | "failed";

/** The longest delivery link label Core keeps, in characters. */
export const PHIS_ENTITLEMENT_DELIVERY_LABEL_MAX = 80;

/**
 * Where the person finds what was delivered, and what the link says ("Show licence").
 *
 * `page` is a Page reference, resolved to an address wherever the link is drawn -- usually a Module Page
 * of the supplier (`createPhiPageReference({ kind: "module", ... })`), which a supplier can name without
 * knowing the Site. Never a Site path: a stored path is a link that has thrown its Page's identity away.
 * `label` is written in the supplier's manifest `sourceLocale`, at most
 * `PHIS_ENTITLEMENT_DELIVERY_LABEL_MAX` characters, and is required: a link without words says nothing.
 */
export type PhisEntitlementDeliveryLink = {
  readonly page: PhiPageReference;
  readonly label: string;
};

/** One report on one entry and product, by its deliverer or supplier (`PhisEntitlement.delivery`). */
export type PhisEntitlementDelivery = {
  /** The product delivered: the entry's own, or a part of the bundle the entry is on. */
  readonly product: PhisProductId;
  readonly state: PhisEntitlementDeliveryState;
  /** `null`: no link. */
  readonly link: PhisEntitlementDeliveryLink | null;
  /** When the supplier last reported a change. */
  readonly reportedAt: string;
};

/**
 * Whether a subject holds a product now.
 *
 * Whoever holds a bundle holds each of its parts (`parts` of `products:v1`), also through a bundle inside a
 * bundle, so a supplier asks about its own product and never looks for the bundles it is sold in. The
 * entries that count are therefore the valid ones on the product itself and on every bundle that contains
 * it. A locked product passes nothing on: a locked part is held through no bundle, and a locked bundle --
 * held directly or inside another one -- gives none of its parts.
 *
 * `Entitled` (`flags`) is set while at least one of those entries is valid. `until` is the moment the answer
 * stops counting: the latest instant at which one of them stops counting, by the very rule that makes it
 * valid -- an entry's `endsAt`, and for an entry bound to a subscription its paid period's end plus the
 * subscription's `graceDays` while the subscription has not ended, the period's end once it has. So `until`
 * is never in the past while `Entitled` is set, also during the grace; it is null when one of them has no
 * end or nobody is entitled.
 * `paidUntil` is the end of what was paid, without any grace: the latest `endsAt` among the same entries
 * (for a bound entry the end of its subscription's latest paid period). It is null when one of them has no
 * end or nobody is entitled. During a grace it lies in the past while `Entitled` is set and `until` is
 * ahead: that stretch is the grace, which a supplier may show ("payment overdue, still active until ...").
 * `Renews` (`flags`) is set while at least one of those entries is bound to a subscription that has not
 * ended and is not cancelled at its period end -- also while it is `past_due`. An entry without a
 * subscription (lifetime, written by hand) never sets it, so `Renews` never stands without `Entitled`.
 * `InGrace` (`flags`) is set exactly while the payment for the current period is overdue and `until` lies
 * ahead: the answer counts only by a grace. Overdue means past `paidUntil` -- except under the collection
 * mode `invoice`, where it means past the due date of the period's invoice (a renewal invoice not yet due
 * is not overdue, whatever its `dueDays`). It never stands without `Entitled`.
 * `quantity` is the product's own: on a counted product the sum over the valid entries on the product
 * itself, less those a valid entry of the same subject and source replaces (`grant`'s `replaces`) -- 0
 * when it is held through bundles only, since a bundle is never counted -- and null on one that
 * does not count or when nobody is entitled; Core counts no use. So `Entitled` with `quantity` 0 is a
 * normal answer: the subject holds the counted product, through a bundle (`via` names it), and no seat
 * count comes with that. A supplier that needs one -- a licence's device places -- takes its own rule
 * for a bundle-held product (one place, say) rather than reading 0 as none.
 */
export type PhisEntitlementState = {
  readonly product: PhisProductId;
  /** `PhisEntitlementStateFlag`. */
  readonly flags: number;
  /**
   * On a counted product: the sum over the valid entries on the product itself, 0 where it is held only
   * through bundles (a bundle is never counted, above). Null on a product that does not count, and when
   * nobody is entitled.
   */
  readonly quantity: number | null;
  /** Until when the answer counts, grace included (above). */
  readonly until: string | null;
  /** The end of the paid period without grace: the latest `endsAt` of the counting entries; null as `until` (above). */
  readonly paidUntil: string | null;
  /**
   * The products through which the subject holds this one now: the product itself when it has a valid
   * entry, then every bundle with a valid entry that contains it, directly or through nested bundles, in
   * id order. Empty when nobody is entitled.
   */
  readonly via: readonly PhisProductId[];
};

/** Bit flags of `PhisEntitlementState.flags`. */
export const PhisEntitlementStateFlag = {
  /** At least one counting entry, on the product or on a bundle containing it. */
  Entitled: 1 << 0,
  /**
   * At least one counting entry -- on the product, or on a bundle containing it -- is bound to a
   * subscription that has not ended and is not cancelled at its period end (`CancelAtPeriodEnd` unset);
   * set also while that subscription is `past_due`. Never set by an entry without a subscription.
   * Cancelling or resuming at the period end moves it, and Core emits `entitlement.changed` for it.
   */
  Renews: 1 << 1,
  /**
   * The answer counts only by a subscription's grace: `paidUntil` has passed, `until` has not. Core emits
   * `entitlement.changed` once per entry and period when its grace begins (the paid period's end passed
   * unpaid), when a period paid during the grace clears the bit, and when the grace ends unpaid (the entry
   * ends, as before) -- so a supplier that suspends a service at the paid end (the supplier's setting, not
   * Core's) learns of it without polling, and resumes it on the payment. Never set without `Entitled`.
   */
  InGrace: 1 << 2,
} as const;

/** Bit flags of `list`'s `flags`. */
export const PhisEntitlementListFlag = {
  /**
   * With `product`: also the entries on every bundle that contains it, directly or through nested bundles,
   * whatever the bundle's state. Each entry is as it is -- its `product` is the bundle's id, its `standing`
   * the entry's own. Without `product` it changes nothing, since every entry of the subject is listed
   * already.
   */
  ResolveBundles: 1 << 0,
} as const;

/**
 * One entry named by what makes it unique -- its source, and that source's reference on that product --
 * and by whose it must be: `subject`, else the acting user's.
 */
export type PhisEntitlementEntryName = {
  source: string;
  reference: string;
  product: PhisProductId;
  subject?: PhisEntitlementSubject;
};

/** How many entries `listNamed` answers in one call: one page of a table. More are refused. */
export const PHIS_ENTITLEMENT_NAMED_MAX = 100;

/** How many entries `list` answers at most; a read that would answer more is refused rather than cut. */
export const PHIS_ENTITLEMENT_LIST_MAX = 500;

/**
 * Why `entitlements:v1` refused a call (`PhisEntitlementError.code`). The vocabulary of `PhisPaymentErrorCode`
 * and `PhisTaxErrorCode` where they mean the same:
 *
 * - `invalid_input`: the call is not of the contract's shape -- a product id that is none, a reference out
 *   of bounds, a bit that is not accepted, a quantity against the product's rule, `endsAt` beside
 *   `subscriptionId`, a delivery link that is not `{ page, label }`, a product that is neither the entry's
 *   nor a part of its bundle -- or asks for more than a bound (100 products, 100 subjects, 100 names, a
 *   listing of more than `PHIS_ENTITLEMENT_LIST_MAX` entries: ask for less).
 * - `not_found`: what the call names is not on this Site -- the product of a `grant` (or of an `update`
 *   with a quantity), the subject of a `grant`, the subscription of a `grant` (another Add-on's answers
 *   alike), the entry `replaces` names, the Site Page of a delivery link, the product a declaring Add-on
 *   reports on and would claim. An entry of this source that is not there is no refusal: `update` and
 *   `revoke` answer null.
 * - `forbidden`: the caller may not -- an unverified hook (every method), a source the operator did not
 *   allow for the product (`grant`, `update`), staff calls without the Site access they need
 *   (`subjectForUser`, `redeliver`), a delivery report by an Add-on that neither supplies the product nor
 *   declares that it delivers (`PhisAddonEntitlementsDescriptor.delivers`).
 * - `invalid_state`: the call is right but what it names is not in a state for it -- a `grant` on a
 *   product that is not `active`, an `endsAt` on an entry that stays bound to its subscription, a
 *   `redeliver` by an Add-on without a handler for `entitlement.changed`.
 * - `conflict`: something changed under the call -- the product changed whether it counts while the entry
 *   was written. Asking again is right.
 * - `delivery_claimed`: `reportDelivery` on a product another Add-on delivers (`PhisProduct.deliverer`):
 *   the claim is that Add-on's until staff release it. Not an error of this Add-on's -- it leaves the
 *   product to its deliverer.
 *
 * May grow in a minor release; an unknown code is a refusal like any other.
 */
export type PhisEntitlementErrorCode =
  | "invalid_input"
  | "not_found"
  | "forbidden"
  | "invalid_state"
  | "conflict"
  | "delivery_claimed";

/**
 * What every refusal of `entitlements:v1` throws: an `Error` whose `name` is `"PhisEntitlementError"` and
 * whose `code` says why, machine-readable; the message is for a log and may change. Core's class is not
 * the Add-on's to import -- read it with `isPhisEntitlementError`, never with `instanceof` or the message.
 * A fault that is not a refusal (the database is gone) throws whatever it is.
 */
export type PhisEntitlementError = Error & { readonly name: "PhisEntitlementError"; readonly code: PhisEntitlementErrorCode };

/** Whether `error` is a refusal of `entitlements:v1` (`PhisEntitlementError`), by its `name` and `code`. */
export function isPhisEntitlementError(error: unknown): error is PhisEntitlementError {
  return error instanceof Error && error.name === "PhisEntitlementError"
    && typeof (error as { code?: unknown }).code === "string";
}

/**
 * `entitlements:v1`.
 *
 * Reading is open to every Add-on that requires the capability. Writing is for a source the Site's
 * operator allowed -- for every product, or for the products of the suppliers the operator named -- and
 * for a supplier on its own product that carries `PhisProductFlag.Free`, which needs nobody's leave. A
 * source manages its own entries and nobody else's: another source's entry is not found, never refused.
 * An unverified hook reaches none of it.
 *
 * A new entry is refused for a product that is not `active`. An entry that exists is changed and taken
 * back whatever became of its product.
 *
 * A subject may be left out where somebody is acting: it is then theirs.
 *
 * Every refusal throws a `PhisEntitlementError` with a `code` (`PhisEntitlementErrorCode`, which lists the
 * cases); the methods below name theirs. An unverified hook is refused `forbidden` by every method.
 */
export type PhisEntitlementsCapabilityV1 = {
  /** The acting user's subject, issued on first asking; null when nobody is acting. */
  subject(): Promise<PhisEntitlementSubject | null>;
  check(input: { product: PhisProductId; subject?: PhisEntitlementSubject }): Promise<PhisEntitlementState>;
  /**
   * `check` for several products at once, in one read: one answer per product asked for, in the order
   * asked, duplicates answered once each where they stand. At most 100 products; more are refused
   * (`invalid_input`, as an id that is none). What
   * a licence for a bundle of twenty parts needs on every refresh, without twenty round trips.
   */
  checkMany(input: { products: readonly PhisProductId[]; subject?: PhisEntitlementSubject }): Promise<readonly PhisEntitlementState[]>;
  /**
   * The subject of another person of this Site, issued on first asking -- for staff acting on a
   * person's behalf, a licence granted by hand being the case that asked for it. Allowed only while the
   * acting user holds the Site access `accounting` or `support` (an Admin, an Accountant, a Supporter or
   * a Maintainer); refused otherwise, and refused with no acting user (`forbidden`). Null for a user who is not a
   * member of this Site. The Add-on keeps the subject and never the user id, which it holds only for
   * this call.
   */
  subjectForUser(input: { userId: number }): Promise<PhisEntitlementSubject | null>;
  /**
   * Delivers `entitlement.changed` to this Add-on again, for every subject that holds `product` on this
   * Site now (directly or through a bundle containing it), in batches through Core's event outbox -- and
   * to no other Add-on. For an Add-on that starts acting on a product only later, such as a licence rule
   * added after purchases were made: its own handler then catches up on what it missed, and nobody has to
   * ask for it. Needs an acting user holding the Site access `accounting` (Admin, Accountant, Maintainer)
   * and a handler for `entitlement.changed` in the manifest; refused otherwise (`forbidden` without the
   * access, `invalid_state` without the handler). Answers how many subjects
   * were queued; a second call while the first is still being delivered queues nothing new.
   */
  redeliver(input: { product: PhisProductId }): Promise<{ queued: number }>;
  /**
   * The entries behind an answer, of every source, valid or not: of one subject (`subject`, else the
   * acting user's), or of several at once (`subjects`) -- a table of people asked for its page in one
   * read rather than one per row. `subjects` and `subject` are not given together; at most 100 subjects,
   * more are refused, none answers no entries, and a subject that is nobody on this Site has none. The
   * same reading rule as for one subject, and the same answer: entries in id order, each naming its
   * subject. A read that would answer more than `PHIS_ENTITLEMENT_LIST_MAX` (500) entries is refused, never
   * cut short: ask for fewer subjects, or for one product. Refusals: `invalid_input`.
   */
  list(input: {
    subject?: PhisEntitlementSubject;
    subjects?: readonly PhisEntitlementSubject[];
    product?: PhisProductId;
    /** `PhisEntitlementListFlag`; absent: 0, the product's own entries only. */
    flags?: number;
  }): Promise<readonly PhisEntitlement[]>;
  /**
   * Named entries in one read, for a table whose rows each stand for one entry -- a licence key per
   * purchase -- rather than one read per row. One answer per name, in the order asked: the entry of that
   * source, reference and product (of every source, as for `list`), or null where there is none or it is
   * not `subject`'s (else the acting user's) -- another person's entry is not found, never refused. At most
   * `PHIS_ENTITLEMENT_NAMED_MAX` (100) names, more are refused; none answers none. The same reading rule as
   * `list`. Refusals: `invalid_input`.
   */
  listNamed(input: { entries: readonly PhisEntitlementEntryName[] }): Promise<readonly (PhisEntitlement | null)[]>;
  /**
   * This source's statement. Idempotent on `(product, reference)`: a second grant answers the entry the
   * first one wrote and changes nothing, which is what lets a payment handler be delivered twice.
   *
   * Refusals: `invalid_input` (shape, quantity rule, `endsAt` with `subscriptionId`, `replaces` naming the
   * entry itself), `not_found` (the product, the subject, the subscription, the entry `replaces` names),
   * `forbidden` (a source the operator did not allow), `invalid_state` (the product is not `active`),
   * `conflict` (the product changed whether it counts meanwhile; ask again).
   */
  grant(input: {
    subject: PhisEntitlementSubject;
    product: PhisProductId;
    reference: string;
    /** Absent: now. */
    startsAt?: string;
    endsAt?: string | null;
    /**
     * Binds the entry to one of this source's own subscriptions; `endsAt` is then left out. Refused for a
     * subscription the calling Add-on did not create.
     */
    subscriptionId?: PhisPaymentSubscriptionId;
    quantity?: number | null;
    /**
     * The entry of this source this one takes the place of -- the product a subscription moved from, on an
     * upgrade or a downgrade. Recorded on the new entry (`PhisEntitlement.replaces`) and nothing else: the
     * old entry is not touched, and the source revokes it itself after the grant, as before. Refused where
     * this source has no entry by that product and reference, and where it names the entry being granted.
     * Absent: none. A repeated grant answers the first entry, whatever this says.
     *
     * On a counted product the old entry leaves the state's `quantity` sum as soon as the new one is valid,
     * so the moment between this grant and the revoke never counts both; the old entry still holds its
     * product until it is revoked or ends (`Entitled`, `until`). While the new entry is not valid -- not
     * started yet, suspended, revoked -- the old one counts as before.
     */
    replaces?: PhisEntitlementReplaced;
  }): Promise<PhisEntitlement>;
  /**
   * Changes this source's own entry: a renewed period, a suspended one, one that stops following its
   * subscription. Null where it has none by that name.
   *
   * Refusals: `invalid_input` (shape, quantity rule, a `subscriptionId` other than null), `not_found` (a
   * quantity for a product the Site no longer has), `forbidden` (a source the operator did not allow),
   * `invalid_state` (an `endsAt` on an entry that stays bound to its subscription).
   */
  update(input: {
    product: PhisProductId;
    reference: string;
    /** Refused on an entry that stays bound to a subscription, whose end Core reads from it. */
    endsAt?: string | null;
    quantity?: number | null;
    /** Bits of `PhisEntitlementFlag` to set; only `Suspended` is accepted. Absent: 0. */
    setFlags?: number;
    /** Bits of `PhisEntitlementFlag` to clear; only `Suspended` is accepted, and not together with `setFlags` naming it. Absent: 0. */
    clearFlags?: number;
    /**
     * `null`: the entry no longer follows its subscription and counts without an end, or until `endsAt`
     * where that is given in the same call -- a subscription converted into a purchase without an end keeps
     * its entry, and whatever hangs on the entry (a licence key) stays. Only away from a subscription, never
     * onto one; an entry not bound answers unchanged. Emits `entitlement.changed`.
     */
    subscriptionId?: null;
  }): Promise<PhisEntitlement | null>;
  /**
   * Takes this source's own entry back for good. Null where it has none by that name -- also for a product
   * id that is none. Refused (`invalid_input`) only for a reference out of bounds.
   */
  revoke(input: { product: PhisProductId; reference: string }): Promise<PhisEntitlement | null>;
  /**
   * The report on how far one entry is delivered: `pending`, `delivered` or `failed`, with a link where the
   * person finds it. `product` is the entry's own or a part of the bundle the entry is on, directly or
   * through nested bundles, so each part is reported on its own.
   *
   * Who reports a product is its **deliverer**, else its supplier:
   *
   * - A deliverer is an Add-on whose manifest declares that it delivers (`PhisAddonManifestV1.entitlements`,
   *   `delivers`), which the operator sees at install as any other right. The first such Add-on that reports
   *   for a product claims it, Core records it per product (`PhisProduct.deliverer`), and from then on a
   *   report on that product by any other Add-on -- the supplier included -- is refused (`delivery_claimed`). Staff
   *   see the deliverer under Accounting > Products and may release the claim; then the next declaring
   *   Add-on that reports claims it. Two deliverers for one offer are a bundle with two parts.
   * - While nobody has claimed a product, its supplier reports -- the Add-on whose id is the product id's
   *   first half -- as before, and claims nothing by it. An Add-on without the declaration that is not the
   *   supplier is refused (`forbidden`), the seller included.
   *
   * A report by hand -- a product no Add-on delivers, such as a domain registered by staff -- and a
   * correction are made by staff through Core (Accounting, `phis entitlement delivery`), with the acting
   * person recorded; they claim nothing either.
   *
   * Any entry of the Site, of any source and whatever its standing. Needs no acting user, so an event or job
   * handler reports; an unverified hook does not. A report replaces the previous one for that entry and
   * product; `link` absent or `null` removes a link reported before. Emits `entitlement.changed` for the
   * entry's subject and the entry's own product (the bundle, for a part), so the seller that wrote the entry
   * learns of it; a report that changes nothing emits nothing. Answers the entry as it now stands, or null
   * where there is none by that id.
   *
   * Refusals: `delivery_claimed` (another Add-on delivers the product), `forbidden` (neither the supplier
   * nor declaring `delivers`), `not_found` (a declaring Add-on reports on a product the Site does not have,
   * so there is nothing to claim; a link to a Site Page the Site does not have), `invalid_input` (shape, a
   * product that is neither the entry's nor a part of its bundle, a link that is not `{ page, label }`).
   */
  reportDelivery(input: {
    /** `PhisEntitlement.id`. */
    entryId: number;
    product: PhisProductId;
    state: PhisEntitlementDeliveryState;
    link?: PhisEntitlementDeliveryLink | null;
  }): Promise<PhisEntitlement | null>;
  /**
   * The group rules this Add-on may see: those on its own groups (`groups:v1`, provider this Add-on) and
   * those on products it supplies, whoever set them; with `product`, those on that product alone. In id
   * order. Refusals: `invalid_input`.
   */
  groupRules(input: { product?: PhisProductId }): Promise<readonly PhisEntitlementGroupRule[]>;
  /**
   * Makes the members of one of this Add-on's own groups hold a product, for as long as they are members
   * (`PhisEntitlementGroupRule`). An upsert: the rule that exists is answered and nothing changes.
   *
   * A rule grants as `grant` does, so the same leave applies: a source the operator allowed for the product,
   * or the supplier of its own product that carries `PhisProductFlag.Free`. The group is this Add-on's own and
   * in service -- the members of somebody else's group are not this Add-on's to hand anything to, and a rule
   * on one would tell it who joined. Staff set rules on any group and product through Core.
   *
   * Refusals: `invalid_input` (shape), `not_found` (the group or product is not on this Site), `forbidden`
   * (another provider's group, a source the operator did not allow), `invalid_state` (the product is not
   * `active`, the group is retired).
   */
  setGroupRule(input: { groupId: number; product: PhisProductId }): Promise<PhisEntitlementGroupRule>;
  /**
   * Ends a rule on one of this Add-on's own groups, whoever set it, and revokes every entry it gave (in
   * batches through the outbox, as it gave them). Null where there is none. Refusals: `invalid_input`,
   * `forbidden` (another provider's group).
   */
  removeGroupRule(input: { groupId: number; product: PhisProductId }): Promise<PhisEntitlementGroupRule | null>;
};

/**
 * Core's event when a subject's answer for a product may have changed: an entry was written, changed or
 * taken back, or one ended, or its subscription was cancelled or resumed at the period end (`Renews`), or
 * an entry's paid period ended unpaid and its grace began, or the grace ended (`InGrace`) -- or when an
 * entry's delivery was reported (`reportDelivery`). It carries no state -- a handler reads the current answer through the
 * capability -- and reaches every enabled Add-on of the Site that declares a handler for it.
 *
 * An entry on a bundle changes the answer for its parts as well, so the event is also emitted once for
 * each part, directly or through nested bundles, with the part as `product`: one event per subject and
 * product, however many of the changed entries lead to it. A delivery report changes no answer and is
 * emitted for the entry's own product only.
 */
export type PhisEntitlementChangedEventFacts = {
  event: "entitlement.changed";
  subject: { kind: "entitlement"; subject: PhisEntitlementSubject; product: PhisProductId };
};

/**
 * What an Add-on's manifest says about entitlements (`PhisAddonManifestV1.entitlements`).
 *
 * `delivers`: it delivers products it does not supply -- licence keys for products `@phis/products` keeps,
 * a hosted instance for a product staff made by hand -- and so may report their delivery
 * (`PhisEntitlementsCapabilityV1.reportDelivery`). The first report it makes for a product claims that
 * product for it. `reason` is the one line the operator reads at install ("Issues licence keys").
 * Declared rather than taken, as `payments.observe` is: the manifest is covered by the digest, so what an
 * installed Add-on may claim is readable at install. Absent: it reports only for products it supplies,
 * and only while nobody claimed them. Requires `entitlements:v1`, through which it reports.
 */
export type PhisAddonEntitlementsDescriptor = {
  delivers?: { reason: string };
};
