import type { PhisGroupLevel } from "./capabilities.js";
import type { PhisEntitlementSubject } from "./entitlements.js";

/**
 * A person of a Site as an Add-on may learn of them: `@phis/server/users:v1`.
 *
 * Until this capability an Add-on knew a person by an opaque subject, a user id and at most a display
 * name; an e-mail address, a telephone number or an address never reached one. Support has to recognise
 * a caller, accounting has to see where an order goes, an invoice needs the address it is issued to, and
 * a bridge to another system has to carry a customer over. Each of those is a person acting on this Site
 * or an integration the Site's admin let in, and Core decides which of the two a request is.
 *
 * What is answered follows the acting person, field by field (`PhisUserField`):
 *
 * | Field     | Support (`support` access) | Accounting (`accounting` access), Site Admin | The person themself |
 * | --------- | -------------------------- | -------------------------------------------- | ------------------- |
 * | `name`    | yes                        | yes                                          | yes                 |
 * | `email`   | yes                        | yes                                          | yes                 |
 * | `phone`   | yes                        | yes                                          | yes                 |
 * | `address` | no                         | yes                                          | yes, their own      |
 * | `customerNumber` | yes                 | yes                                          | yes                 |
 *
 * A Maintainer holds both accesses. Everybody else is answered nothing. Without an acting person -- a job,
 * an event handler -- Core answers only an Add-on whose manifest asks for background access
 * (`PhisAddonUsersAccess.background`) and to which the Site's admin granted it for this Site; the grant is
 * per Site, can be withdrawn at any time, and a manifest asking for more fields than were granted keeps the
 * old grant until the admin grants again. A field the manifest does not list in `fields` is refused on
 * every road. Every answer that carries personal data is written to the Site's access log (who, which
 * Add-on, which road, which subjects, which fields), kept as long as the Site's setting says (90 days
 * unless changed).
 *
 * A fourth road is narrower than the three: an Add-on that declares `users.shared` (`PhisAddonUsersShared`)
 * reads, through `addresses`, the address a person handed to it with `shareAddress`, as the staff of its own
 * ladder -- whoever holds the declared level on it, the Site Admin among them -- and nothing else of that
 * person. It needs no grant: the manifest states it, the person's choice of the address for a record of the
 * Add-on is the consent, and every such read is logged (road `shared`).
 *
 * Fields the acting person may not read are absent from the answer, not an error: a list shown to a
 * Supporter and to an Accountant is the same request.
 *
 * An Add-on keeps the subject and the address ids, never copies of names, e-mail addresses or numbers,
 * unless a record of its own must hold them as they were (which is what an address id already gives).
 */

/** The groups of personal data a request names. */
export const PHIS_USER_FIELDS = ["name", "email", "phone", "address", "customerNumber"] as const;
export type PhisUserField = (typeof PHIS_USER_FIELDS)[number];

/** How many people one `describe` names at most; more are refused. */
export const PHIS_USERS_DESCRIBE_MAX = 100;

/**
 * One person as `describe` answers them: the subject always, every other part only where it was asked
 * for and may be read. `name` holds the profile's names and company; `phone` the profile's business
 * telephone and mobile number, which apply on every Site as the rest of the profile does; `addresses` the
 * person's current addresses on this Site (`Removed` and `Superseded` ones are left out).
 */
export type PhisUserDescription = {
  subject: PhisEntitlementSubject;
  /**
   * The field `customerNumber`: the person's customer number on this Site, given once from the Site's
   * customer number series (`PHIS_BILLING_CUSTOMER_NUMBER_SERIES_KEY` in `billing`) and never changed after
   * -- the same Core tells the person at registration and prints on their billing documents
   * (`PhisBillingDocument.customerNumber`). `null` where the person was given none (no open customer number
   * series when they joined, and no invoice since).
   *
   * It is a field like the others -- asked for in the manifest, granted by the Site's admin for `background`,
   * written to the access log -- because it is a personal identifier: it names the same person on every
   * document and in every record that carries it. Read by the same roads as `name`.
   */
  customerNumber?: string | null;
  name?: {
    firstName: string;
    lastName: string;
    /** The name the person is shown under, or null where they chose none. */
    displayName: string | null;
    companyName: string | null;
  };
  /** The person's primary e-mail address. */
  email?: string | null;
  phone?: {
    /** Business telephone, as the person typed it. */
    phone: string | null;
    mobile: string | null;
  };
  addresses?: readonly PhisSiteAddress[];
};

/**
 * What an address is for and where it stands, as bit flags.
 *
 * An address may be both a billing and a shipping address. At most one address of a person on a Site
 * carries `DefaultBilling`, at most one `DefaultShipping`; a checkout proposes those and offers the rest.
 */
export const PhisSiteAddressFlags = {
  Billing: 1 << 0,
  Shipping: 1 << 1,
  DefaultBilling: 1 << 2,
  DefaultShipping: 1 << 3,
  /** A newer version replaced it; records that point at it keep it, nothing new points at it. */
  Superseded: 1 << 4,
  /**
   * The person removed it, or the person was removed from the Site, while a record still points at it: it
   * is gone from their account and every proposal. Core deletes it once no billing document within its
   * retention and no Add-on's share (`shareAddress`) names it any more.
   */
  Removed: 1 << 5,
  /**
   * The person wants the billing documents made out to this address -- invoices, reminders, credit notes --
   * on paper, by post, not by e-mail. Their wish, and it wins over every default: the kind of goods an
   * issuer sells, the Site's setting, a reminder level's setting (`PhisBillingDocumentIssueInput.delivery`).
   * Only a person issuing a document by hand may choose otherwise for that one document, with the wish in
   * view. Changing it is a new version of the address like every change (`createAddress` with `replaces`):
   * an entry that differs from the current one only in this bit is not the same entry.
   */
  PaperDocuments: 1 << 6,
} as const;

/**
 * One entry of a Site's address book.
 *
 * An address never changes: a change is a new entry with a new id, which becomes the current one, and
 * the old one is `Superseded`. An order or an invoice therefore points at the address it was made out
 * to, for as long as it is kept. A person removes an address at will: with nothing pointing at it, it is
 * deleted; otherwise it is `Removed` and stays for those records until their retention ends.
 *
 * When the person is removed from the Site (their account deleted, or their membership of this Site
 * ended), each of their addresses is deleted at once unless a billing document within its retention or an
 * Add-on's share names it; such an address becomes `Removed`, loses its defaults and is deleted by Core as
 * soon as nothing names it any more. A `Removed` address of a person still a member follows the same rule.
 * An Add-on that needs an address beyond that keeps its own snapshot of it, as an order or an invoice does.
 *
 * The book is the Site's: a person who gives one Site another address than another sees each Site only
 * its own. A guest's address (an order without an account) is an entry without a subject; Core deletes it
 * 30 days after it was written unless a billing document within its retention or a share names it.
 */
export type PhisSiteAddress = {
  id: number;
  /** The person it belongs to, or null for a guest's. */
  subject: PhisEntitlementSubject | null;
  flags: number;
  companyName: string | null;
  name: string;
  line1: string;
  line2: string | null;
  postalCode: string | null;
  city: string;
  region: string | null;
  /** ISO 3166-1 alpha-2. */
  country: string;
  /**
   * The addressee's own e-mail address where it differs from the account's (the domain holder, a delivery
   * contact), or null. The profile's own e-mail stays on the person (`PhisUsersCapabilityV1` `email`).
   * Written trimmed, at most 254 characters, of the shape `local@host.tld` without spaces; Core refuses
   * anything else.
   */
  email: string | null;
  /**
   * The addressee's own telephone number where it differs from the account's, or null. As typed, trimmed,
   * at most 64 characters without control characters -- the same form and width as the profile's `phone`,
   * which stays on the person.
   */
  phone: string | null;
  /** The version it replaced, or null for a first one. */
  replacesId: number | null;
  createdAt: string;
};

/** The parts of an address a caller writes; Core keeps the rest. */
export type PhisSiteAddressInput = Pick<
  PhisSiteAddress,
  "companyName" | "name" | "line1" | "line2" | "postalCode" | "city" | "region" | "country" | "email" | "phone"
>;

export type PhisUsersCapabilityV1 = {
  /**
   * Up to `PHIS_USERS_DESCRIBE_MAX` people, by subject, in the order asked; a subject that is no member
   * of this Site -- a removed person's among them (`user.removed`) -- is answered as the subject alone.
   * Only the fields asked for and readable are filled.
   */
  describe(input: {
    subjects: readonly PhisEntitlementSubject[];
    fields: readonly PhisUserField[];
  }): Promise<readonly PhisUserDescription[]>;
  /**
   * Addresses of this Site's book by id, whatever their flags: what an order or an invoice shows. Needs
   * `address` on one of the roads above; an id of another Site is answered as absent.
   */
  addresses(input: { ids: readonly number[] }): Promise<readonly PhisSiteAddress[]>;
  /**
   * Hands one of the acting person's own addresses to this Add-on for as long as its records use it: from
   * then on, `addresses` answers it to whoever holds the manifest's `users.shared.level` on the Add-on's
   * ladder. Only the person themself may share, only a current address of theirs (not a guest's, not
   * `Superseded` or `Removed`), and only where the manifest declares `users.shared`. Idempotent. The person
   * cannot withdraw a share while it is in use; the Add-on ends it (`endAddressShare`) when none of its
   * records uses the address any more.
   */
  shareAddress(input: { addressId: number }): Promise<void>;
  /**
   * Ends this Add-on's share of an address, on any road (a manager closing a record, a job). An Add-on can
   * end only its own. Answers how many shares ended: 1, or 0 where there was none.
   */
  endAddressShare(input: { addressId: number }): Promise<{ ended: number }>;
  /**
   * Writes an address into this Site's book for a person (their own, or by accounting on their behalf)
   * or for a guest (`subject: null`, from a checkout without an account). An entry equal to the person's
   * current one of that kind is answered instead of a second; `replaces` names the address this one
   * follows, which becomes `Superseded`. The flags given are the address's; a default moves from the
   * address that held it.
   */
  createAddress(input: {
    subject: PhisEntitlementSubject | null;
    address: PhisSiteAddressInput;
    flags: number;
    replaces?: number | null;
  }): Promise<PhisSiteAddress>;
};

/**
 * Staff of this ladder level read the addresses people shared with the Add-on (`shareAddress`). The level is
 * one the Add-on's own ladder offers (`levels`), and `users.fields` lists `address`.
 */
export type PhisAddonUsersShared = { level: PhisGroupLevel };

/**
 * What a manifest asks of `users:v1`: the fields the Add-on reads at all, and those it reads without an
 * acting person. `background` is a subset of `fields`; it takes effect only once the Site's admin granted
 * it for the Site, and an Add-on without it reads nothing in a job or an event handler. `shared` needs no
 * grant: the declaration suffices, and the Site's admin can revoke every share of the Add-on at any time.
 */
export type PhisAddonUsersAccess = {
  fields: PhisUserField[];
  background?: PhisUserField[];
  shared?: PhisAddonUsersShared;
};

/**
 * A person became a member of this Site. Facts only: the handler reads what it may through `users:v1`.
 * Delivered to Add-ons requiring `users:v1` that listen to it.
 */
export type PhisUserRegisteredEventFacts = {
  event: "user.registered";
  subject: { kind: "user"; subject: PhisEntitlementSubject };
};

/**
 * Something of a person changed: which groups of fields, never their values. An address change names
 * `address` once the person's current address on this Site moved to a new version or was removed.
 */
export type PhisUserChangedEventFacts = {
  event: "user.changed";
  subject: { kind: "user"; subject: PhisEntitlementSubject; fields: readonly PhisUserField[] };
};

/**
 * A person is gone from this Site: `scope` `account` where their account was deleted, `site` where only
 * their membership of this Site ended. Facts only. Core has already removed what it holds of them on this
 * Site -- profile, sign-in data, sessions, private files, the addresses nothing retained names -- and
 * detached their billing documents; `users:v1` answers the subject alone from then on. The handler removes what the Add-on holds of the subject and keeps only what a retention
 * period requires, as its own snapshot.
 *
 * Delivered once per Site the person had a subject on, to the enabled Add-ons that declare a handler for
 * it and require `users:v1` or `entitlements:v1` (an Add-on that knows people only by subject, as a
 * licence does). A handler is idempotent: removing what is already gone is no error.
 */
export type PhisUserRemovedEventFacts = {
  event: "user.removed";
  subject: { kind: "user"; subject: PhisEntitlementSubject; scope: "account" | "site" };
};
