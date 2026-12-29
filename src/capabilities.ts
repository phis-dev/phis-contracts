/**
 * What Core hands an Add-on, as opposed to what it checks about one.
 *
 * A capability reaches an Add-on already bound to the request it belongs to: the Site and the acting
 * user are closed over, not passed in. There is therefore no argument through which an Add-on could
 * name another Site or ask about somebody else -- the restriction is the shape of the thing rather
 * than a check inside it. `PhisMediaStorageServiceContext` binds a Provider to its own secret in the
 * same way and for the same reason.
 *
 * Only the capabilities an Add-on's manifest declared, and this release offers, are present. The rest
 * are absent rather than throwing: an Add-on that reaches for one it did not declare finds `undefined`
 * at the point where it made the mistake.
 */

import type { PhisAssetChangedEventFacts, PhisAssetsCapabilityV1 } from "./assets.js";
import type { PhisSignedDownload, PhisSignedDownloadOptions } from "./media-storage.js";
import type { PhisBillingCapabilityV1, PhisBillingDocumentChangedEventFacts } from "./billing.js";
import type { PhisAddonEmittedEventId, PhisAddonThreadEventId } from "./core.js";
import type {
  PhisEntitlementChangedEventFacts,
  PhisEntitlementsCapabilityV1,
  PhisEntitlementSubject,
} from "./entitlements.js";
import type { PhisProductChangedEventFacts, PhisProductsCapabilityV1 } from "./products.js";
import type { PhisAddonSecretKind } from "./addon.js";
import type { PhisCdnCapabilityV1, PhisCdnDeliverCapabilityV1, PhisCdnPublishCapabilityV1 } from "./cdn.js";
import type { PhisTranslationsCapabilityV1 } from "./translation.js";
import type { PhisMediaCapabilityV1, PhisMediaReleaseCapabilityV1 } from "./media-library.js";
import type {
  PhisPaymentChangedEventFacts,
  PhisPaymentNotificationsCapabilityV1,
  PhisPaymentsCapabilityV1,
} from "./payments.js";
import type { PhisDataCapabilityV1 } from "./queries.js";
import type { PhisNoticesCapabilityV1 } from "./notices.js";
import type { PhiLadderKey } from "./access.js";
import type { PhiSiteGroupKind } from "./site-groups.js";
import type { PhisResourceLinksCapabilityV1 } from "./resource-links.js";
import type { PhisSupportCapabilityV1 } from "./support.js";
import type { PhisSiteIdentityCapabilityV1 } from "./site-identity.js";
import type { PhisTaxesCapabilityV1 } from "./taxes.js";
import type { PhisThreadsCapabilityV1 } from "./threads.js";
import type { PhisAccessLogCapabilityV1 } from "./access-log.js";
import type { PhisEmailProofCapabilityV1 } from "./email-proof.js";
import type { PhisUserChangedEventFacts, PhisUserRegisteredEventFacts, PhisUserRemovedEventFacts, PhisUsersCapabilityV1 } from "./users.js";

/**
 * The cumulative group levels, by name -- and the levels of every ladder (`/levels`), which are the same.
 *
 * Names rather than numbers cross this boundary. The bits are Core's business, an Add-on has no reason
 * to do arithmetic on them, and a value that never leaves Core is one an Add-on cannot come to depend
 * on. Each level does everything the one before it does and one thing more.
 */
export const PHIS_GROUP_LEVELS = ["member", "author", "editor", "manager"] as const;

export type PhisGroupLevel = (typeof PHIS_GROUP_LEVELS)[number];

/**
 * The level an edge between two groups carries (`groups:v1` `nest`): what every member of the member group
 * holds in the group it is nested in. At most Editor -- a group never makes anybody the Manager of another,
 * because the Manager level administers people, and nesting hands out reach, not administration
 * (GROUPS_AND_STORAGE.md, "Nested groups"; owner, 2026-12-13).
 */
export type PhisGroupEdgeLevel = Exclude<PhisGroupLevel, "manager">;

/** The edge levels, ascending, as a manifest's `nest.maxLevel` and `nest` take them. */
export const PHIS_GROUP_EDGE_LEVELS = ["member", "author", "editor"] as const satisfies readonly PhisGroupEdgeLevel[];

/**
 * What an actor wants to do to one row.
 *
 * Creating is absent on purpose. There is no row to ask about yet, and whether an Add-on may write at
 * all is settled before its handler runs.
 */
export type PhisRowIntent = "read" | "update" | "delete";

/**
 * A Site capability an Add-on may ask after, named symbolically.
 *
 * An Add-on never states a role flag. Which capabilities are askable is then a decision, and Core is
 * free to change what a role means without an installed Add-on holding a stale bitmask.
 */
export const PHIS_SITE_ACCESS = {
  siteAdmin: "site-admin",
  siteMaintenance: "site-maintenance",
  structureAuthoring: "structure-authoring",
  contentEditing: "content-editing",
  publishing: "publishing",
  siteMedia: "site-media",
  support: "support",
  accounting: "accounting",
} as const;

export type PhisSiteAccess = (typeof PHIS_SITE_ACCESS)[keyof typeof PHIS_SITE_ACCESS];

/**
 * The authorization capability: `@phis/server/authorization:v1`.
 *
 * It answers questions and grants nothing. There is no operation here that changes a role, a
 * membership, or an owner, and there must not be one -- a single capability declaration would then be
 * permission to rewrite the authorization model rather than permission to consult it.
 *
 * `mayActOnRow` is the reason this exists. The scope columns on an Add-on's tables are Core's:
 * `ownerScoped` and `groupScoped` mean Core wrote `owner_user_id` and `group_id`, so Core can read
 * them back and apply the ladder itself. The Add-on names a row and an intent; it never reproduces the
 * rule, which is what keeps one rule from becoming one implementation per package.
 *
 * A table that is neither owner- nor group-scoped has nothing for this to decide and always answers
 * false: absence of a scope is not absence of a restriction.
 */
export type PhisAuthorizationCapabilityV1 = {
  /**
   * Whether the acting user may do this to one row of one of this Add-on's own tables.
   *
   * `table` is a table of this Add-on's schema under the name its descriptor gave it; another
   * Add-on's table is not addressable, because the schema is derived from the caller rather than
   * taken from the argument. A row that does not exist answers false rather than raising -- "may I"
   * about something absent has no other honest answer.
   */
  mayActOnRow(input: {
    table: string;
    id: number | string;
    intent: PhisRowIntent;
  }): Promise<boolean>;

  /** The level the acting user effectively holds in one group, or null when they are not in it. */
  groupLevel(groupId: number): Promise<PhisGroupLevel | null>;

  /** Whether the acting user holds one Site capability, with the Core Admin override applied. */
  hasSiteAccess(access: PhisSiteAccess): Promise<boolean>;
};

/**
 * The capabilities a handler may find on its context, keyed as the Core catalog keys them.
 *
 * Optional throughout: presence follows the manifest, and a capability this release does not offer
 * stops the Add-on at the dispatcher rather than arriving as a broken object.
 */
export type PhisAddonCapabilities = {
  authorization?: PhisAuthorizationCapabilityV1;
  data?: PhisDataCapabilityV1;
  storage?: PhisStorageCapabilityV1;
  assets?: PhisAssetsCapabilityV1;
  secrets?: PhisSecretsCapabilityV1;
  groups?: PhisGroupsCapabilityV1;
  threads?: PhisThreadsCapabilityV1;
  resourceLinks?: PhisResourceLinksCapabilityV1;
  support?: PhisSupportCapabilityV1;
  settings?: PhisSettingsCapabilityV1;
  levels?: PhisLevelsCapabilityV1;
  /** Bound to the declaring consumer and Site when required. */
  payments?: PhisPaymentsCapabilityV1;
  /** Supplied only to an original, bound Payment Provider hook request. */
  paymentNotifications?: PhisPaymentNotificationsCapabilityV1;
  /** Writing to a person about an occasion this Add-on declared; Core owns the frame and the sending. */
  notifications?: PhisNotificationsCapabilityV1;
  /** Announcing an event this Add-on declared under its own name; Core owns the outbox and the delivery. */
  events?: PhisEventsCapabilityV1;
  /** Telling this Add-on's own staff, by a topic it declared, that something needs a person; never in an unverified hook. */
  notices?: PhisNoticesCapabilityV1;
  /** Reading who holds which product, and stating it as a source the Site allowed. */
  entitlements?: PhisEntitlementsCapabilityV1;
  /** Reading the Site's products, and registering this Add-on's own as their supplier. */
  products?: PhisProductsCapabilityV1;
  /** Reading the Site's CDN catalogue: every file offered under the Site's name, copied or linked. */
  cdn?: PhisCdnCapabilityV1;
  /**
   * Putting a file into the Site's CDN catalogue from an address Core fetches itself, as a link, or from
   * small bytes it generated (`put`), with this Add-on as the file's origin, and
   * withdrawing what it put there. Present only where the manifest requires
   * `@phis/server/cdn-publish:v1` and Core delivers it (`@phis/server` 0.8.1 on); never in an unverified
   * hook, which publishes nothing under the Site's name.
   */
  cdnPublish?: PhisCdnPublishCapabilityV1;
  /**
   * Minting a short-lived signed address for one Private CDN file, after Core checked the person's
   * entitlement against the file's `requires` (`PhisCdnDeliverCapabilityV1`). Present only where the manifest
   * requires `@phis/server/cdn-deliver:v1` and Core delivers it; a job, a route or a command gets it, never an
   * unverified hook.
   */
  cdnDeliver?: PhisCdnDeliverCapabilityV1;
  /** Reading Assets of the Site's Media library by id, and whether a visitor is served them. */
  media?: PhisMediaCapabilityV1;
  /** Giving up Media library Assets; Core deletes one nothing references any more. */
  mediaRelease?: PhisMediaReleaseCapabilityV1;
  /** A person's name, e-mail, telephone and the Site's addresses, as far as the acting person or the admin's grant allows. */
  users?: PhisUsersCapabilityV1;
  /** The Site's access records by cursor, as far as the Site's admin granted this Add-on; never in an unverified hook. */
  accessLog?: PhisAccessLogCapabilityV1;
  /** Confirming an e-mail address by a code; `send` and `confirm` only while handling a route. */
  emailProof?: PhisEmailProofCapabilityV1;
  /** This Add-on's own words as source texts of the Site's translation store, and read in a reader's language. */
  translations?: PhisTranslationsCapabilityV1;
  /** The Site's billing documents: reading them by the access rules of `billing:v1`, and issuing the merchant's own as an allowed source. */
  billing?: PhisBillingCapabilityV1;
  /** Calculating, recording and reversing tax on the tax profiles this Add-on was granted; Core owns the ledger. */
  taxes?: PhisTaxesCapabilityV1;
  /**
   * The Site's stable UUID and public key, and signing a statement under this Add-on's id and a purpose with
   * the Site's private key, which stays in Core. Never in an unverified hook.
   */
  siteIdentity?: PhisSiteIdentityCapabilityV1;
};

/**
 * The events capability: `@phis/server/events:v1`.
 *
 * An Add-on says that something happened; Core writes one outbox row per Add-on of this Site that
 * declares a handler for the event, and delivers them the way it delivers its own events -- after the
 * fact, in the order one Add-on emitted them, retried until they arrive. Emitting is only a write to the outbox, so it is cheap and
 * never waits for a listener.
 *
 * `facts` are values about what happened, as JSON, bounded in size, and never references into another
 * Add-on's tables: a listener runs with authority over its own tables only, and a fact it cannot read
 * is a fact it should have been handed. `dedupeKey` makes a repeated emit safe -- a second call with
 * the same key writes nothing for a listener already owed the first.
 *
 * Refused: an event the manifest does not declare under `emits`, a call from an unverified hook, and
 * an emit from a handler already at `PHIS_ADDON_EVENT_MAX_HOPS`. Answers how many listeners were
 * written for; zero means nobody on this Site listens, which is not a failure.
 */
export type PhisEventsCapabilityV1 = {
  emit(input: PhisAddonEmitEventInput): Promise<{ recipients: number }>;
};

export type PhisAddonEmitEventInput = {
  event: PhisAddonEmittedEventId;
  facts?: Readonly<Record<string, unknown>>;
  /** Unique within the Site and the event; a second emit with the same key writes nothing new. */
  dedupeKey?: string;
};

/**
 * What a listener is handed about an event another Add-on -- or the same one -- emitted.
 *
 * The emitter's id says who, `occurredAt` when (the moment the outbox row was written), `hop` how many
 * handlers the chain has passed through so far, and `facts` what the emitter said. `dedupeKey` is the
 * emitter's, where it gave one; the delivery's own key, stable across retries, is `deliveryId` on the
 * context, as for every event.
 */
export type PhisAddonEmittedEventSubject = {
  kind: "emitted";
  emitter: string;
  occurredAt: string;
  hop: number;
  dedupeKey: string | null;
  facts: Readonly<Record<string, unknown>>;
};

/**
 * The levels capability: `@phis/server/levels:v1`.
 *
 * What the acting user holds on a ladder: their level and their duties, as Core computed them from their
 * own grant and their Teams' -- the maximum of both, the Admin holding every level and duty of every
 * ladder and a Manager every duty of theirs. For the finer rules a descriptor cannot state: a second duty
 * on top of a level, a summary that shows a Manager more, a step allowed only on some rows.
 *
 * The descriptor stays the gate. Core has already checked the route's Area and `requires` before the
 * handler runs; this answers what the handler branches on after that.
 *
 * A ladder this Add-on may ask about is its own (the default, keyed by its `addonId`) and a ladder Core
 * keeps for itself (`@phis/server/core:<qualifier>`) once it keeps any; another Add-on's ladder is refused
 * with an error, as an undeclared query is. There is no writer, for the reason `settings:v1` has none: an
 * Add-on able to grant levels could grant itself whatever they guard. Where nobody is acting -- a job, an
 * event handler, a hook -- `level` answers null and `hasDuty` false.
 */
export type PhisLevelsCapabilityV1 = {
  /** The acting user's level on the ladder, or null where they hold none (and nobody reads without one). */
  level(ladder?: PhiLadderKey): Promise<PhisGroupLevel | null>;
  /** Whether the acting user holds this duty (its bit, 0 to 4) on the ladder. */
  hasDuty(duty: number, ladder?: PhiLadderKey): Promise<boolean>;
  /** Every duty the acting user holds on the ladder, as a mask (`1 << bit`); 0 for none. */
  duties(ladder?: PhiLadderKey): Promise<number>;
};

/**
 * The storage capability: `@phis/server/storage:v1`.
 *
 * A private object store, bound to this Add-on and this Site. Keys are the Add-on's own and relative:
 * Core puts them under a prefix it derives, and never hands the physical key back. An Add-on therefore
 * cannot store an address, and cannot reach another Add-on's objects or another Site's by constructing
 * one -- the same rule the install root follows, where a stored string never becomes an import
 * specifier.
 *
 * This is not the Media library. Assets that a person uploads, browses, and references belong in a
 * Media Space with its folders, quotas and delivery policies. This is for what an Add-on keeps for
 * itself: a release artifact, a generated preview, an export waiting to be fetched. An Asset of the Media
 * library is kept by id in a `core.mediaAsset` column and read through `media`.
 */
export type PhisStorageCapabilityV1 = {
  /**
   * Both directions are streams, because two of the three things this store is for -- a release
   * artifact and an export waiting to be fetched -- are the things that grow. A buffer would make the
   * Site's largest allowed object the memory one call costs, on a path that only moves bytes.
   *
   * `byteSize` is declared rather than measured. The store's ceiling is booked before a byte is
   * written, so that a write arriving at the same time as another cannot find room that the other
   * already took, and nothing can be booked that has not been stated. Core counts while it writes and
   * refuses a body that turns out not to be the size it claimed, so the declaration is a promise the
   * Add-on is held to rather than one it is trusted on.
   *
   * An Add-on that already holds its bytes wraps them in a one-chunk `ReadableStream` and states
   * `bytes.byteLength`.
   */
  put(input: {
    key: string;
    body: ReadableStream<Uint8Array>;
    byteSize: number;
    contentType: string;
  }): Promise<{ key: string; byteSize: number }>;
  /**
   * Null rather than throwing for an object that is not there.
   *
   * The body arrives as it is read. `byteSize` comes with it so a caller that does need every byte can
   * decide before it starts collecting them.
   */
  get(key: string): Promise<{
    body: ReadableStream<Uint8Array>;
    byteSize: number;
    contentType: string;
  } | null>;
  head(key: string): Promise<{ key: string; byteSize: number; contentType: string } | null>;
  /**
   * A time-limited address the Site's storage serves one of this Add-on's objects from, so a gated download
   * does not stream through Core: the Add-on's route checks who may have it (`entitlements.check`), then
   * redirects there (`302`, `Cache-Control: no-store`).
   *
   * `null` for an object that is not there, and where the Site's storage cannot presign
   * (`PhisMediaStorageProbeFlag.PresignedGet` unset, the Local storage) -- the Add-on then streams the object
   * from `get` through its route, as before. Refused (`invalid_input`) for an `expiresInSeconds` outside
   * `PHIS_SIGNED_DOWNLOAD_MIN_SECONDS`..`PHIS_SIGNED_DOWNLOAD_MAX_SECONDS`. No acting user is needed; an
   * unverified hook gets none.
   */
  signedDownloadUrl(input: PhisSignedDownloadOptions & { key: string }): Promise<PhisSignedDownload | null>;
  /** Whether an object was removed. Removing what is not there is not an error. */
  remove(key: string): Promise<boolean>;
  /** The Add-on's own keys under a prefix, relative as they were given. */
  list(prefix?: string): Promise<string[]>;
  /**
   * What this Add-on holds on this Site, and what it is allowed to hold.
   *
   * The ceilings are the operator's and are enforced by Core: a `put` past one is refused whether or
   * not anybody read this first. It is here so an Add-on can say *why* -- a refusal an interface can
   * explain before it happens beats one that arrives as an error, and a vendor who can see they are at
   * their limit does not file a bug about it.
   *
   * `null` means no ceiling. Both counts are kept as running totals rather than counted on demand,
   * because counting would mean listing the store -- the unbounded read the ceiling exists to prevent.
   */
  usage(): Promise<{
    bytes: number;
    objects: number;
    quotaBytes: number | null;
    quotaObjects: number | null;
  }>;
};

/**
 * The secrets capability: `@phis/server/secrets:v1`.
 *
 * An Add-on reads the secrets an operator set for it and no others. The owner is bound here, so there
 * is no argument through which another Add-on's reference could be named -- the resolver enforces the
 * same rule a second time, because the two are different kinds of mistake.
 *
 * There is no writer, neither for a named secret nor for an instance. An operator sets a secret with
 * `phis secret set`, and creates, replaces or withdraws an instance in Core's own form
 * (`PhisSecretInstanceCreateRequest`), which posts from the browser to Core; the Add-on's server never sees the
 * request or the plaintext. A package that could write its own would be a package that could plant one.
 *
 * The four instance methods are part of the capability from Core 0.14 on and always present. An Add-on
 * whose manifest declares neither `secretKinds` nor `secretUses` gets `invalid` from `readInstance` for any
 * kind and an empty list from `listInstances`.
 */
export type PhisSecretsCapabilityV1 = {
  /**
   * The value, or null when the operator has not configured it.
   *
   * `scope` says which of the two an operator can set: `"site"` (the default) is the one set with
   * `--site` for the Site this call runs on; `"addon"` is the one set without `--site`, shared by every
   * Site the Add-on runs on -- one credential for one external account, such as a single app
   * registration. The two are never substituted for each other: a Site secret that is missing is
   * `null`, not the shared one.
   *
   * Not reinterpreted by instances: `read` names only what the manifest's `secrets` declares, and a name
   * that starts with `i.` is refused there, so no instance's field can be reached by name.
   */
  read(name: string, scope?: PhisSecretScope): Promise<string | null>;
  /**
   * The values of one instance (`secretKinds`, or a kind this Add-on declared in `secretUses` and was
   * granted), as one consistent set: every field of one `version`, never a mix of two. Public fields are
   * in `fields` beside the secret ones; an optional field left empty is omitted.
   *
   * The instance must belong to this Site and be this Add-on's own or granted to it, of `ref.kind`; any
   * other id answers `missing`, one answer for unknown, another Site, another kind, another Add-on and not
   * granted, so ids are no existence oracle. A kind the manifest neither declares in `secretKinds` nor
   * in `secretUses` throws (`PhisSecretInstanceError`, `invalid`), as `read` does for an undeclared name.
   * A value that cannot be decrypted throws `unreadable` with a redacted message, never `missing`. The
   * returned object is frozen and Core never caches plaintext between calls: read at the start of each
   * call to the external system and do not keep it.
   */
  readInstance(ref: PhisSecretInstanceRef): Promise<PhisSecretInstanceRead>;
  /**
   * Metadata of this Site's instances, for pickers and checks: this Add-on's own, and those granted to it.
   * `kind` narrows. Never carries a secret value; public fields are carried.
   */
  listInstances(query?: { kind?: string }): Promise<PhisSecretInstanceInfo[]>;
  /**
   * Records what uses the instance -- a non-secret label of at most `PHIS_SECRET_INSTANCE_BOUND_LABEL_MAX`
   * characters -- and clears "unused", so Core does not purge it as an abandoned form. Idempotent; the
   * label may change. Changes a label, not authority: allowed for any instance the caller can read.
   */
  bindInstance(ref: PhisSecretInstanceRef, boundLabel: string): Promise<void>;
  /**
   * The Add-on stopped using the instance (its profile was deleted). The instance is kept and shown as
   * unused; deleting it is the operator's.
   */
  releaseInstance(ref: PhisSecretInstanceRef): Promise<void>;
};

/**
 * One instance by its kind and id. The kind is part of the address on purpose: a caller states what it
 * expects, and an id of another kind is `missing`, not a surprise.
 */
export type PhisSecretInstanceRef = { kind: string; id: string };

/**
 * Where Core keeps an instance's field values: a secret row named `i.<uuid32>.<field lowercased>`, owner
 * the Add-on, scope Site. Every secret row, these included, is encrypted with its full reference as
 * additional authenticated data, so a ciphertext cannot be moved between fields or instances.
 */
export function phisSecretInstanceFieldName(instanceId: string, field: string): string {
  return `i.${instanceId.replaceAll("-", "").toLowerCase()}.${field.toLowerCase()}`;
}

/** Whether a secret name is one of an instance's field rows (starts with `i.`, compared lowercase). */
export function isPhisSecretInstanceFieldName(name: string): boolean {
  return name.toLowerCase().startsWith("i.");
}

/** The longest label of an instance, in characters. */
export const PHIS_SECRET_INSTANCE_LABEL_MAX = 120;
/** The longest `bindInstance` label, in characters. */
export const PHIS_SECRET_INSTANCE_BOUND_LABEL_MAX = 160;
/**
 * Days after which Core's scheduler deletes an instance nobody bound and nothing read (an abandoned
 * form), audited as a purge.
 */
export const PHIS_SECRET_INSTANCE_UNUSED_PURGE_DAYS = 7;

/** What an instance is: `withdrawn` keeps the metadata and deletes the values. */
export type PhisSecretInstanceState = "active" | "withdrawn";

/** What `PhisSecretInstanceInfo` and the Credentials page say about an instance. Never carries a secret value. */
export type PhisSecretInstanceInfo = {
  id: string;
  kind: string;
  label: string;
  /** Differs from the caller's own id only for an instance granted to it. */
  ownerAddonId: string;
  version: number;
  state: PhisSecretInstanceState;
  /** The non-secret fields (`PhisAddonSecretFieldFlag.Public`) as stored, by declared name; empty when withdrawn. */
  publicFields: Readonly<Record<string, string>>;
  /** ISO instants. */
  createdAt: string;
  rotatedAt: string | null;
  withdrawnAt: string | null;
  /** When `readInstance` last decrypted it; null if never. Written at most once a minute. */
  lastReadAt: string | null;
  /** What the Add-on said uses it (`bindInstance`); null is "unused". */
  boundLabel: string | null;
  /** Add-on ids it is granted to; shown to the owner and the Site's Admin, empty for a grantee. */
  grantedTo: string[];
};

/**
 * What `readInstance` answers. `active`: the whole set of one version -- secret and Public fields by their
 * declared names. `withdrawn`: nothing to read, an operator took the values away. `missing`: unknown,
 * another Site, another kind, another Add-on, or not granted; a revoked grant reads like this.
 */
export type PhisSecretInstanceRead =
  | { state: "active"; version: number; fields: Readonly<Record<string, string>> }
  | { state: "withdrawn"; version: number }
  | { state: "missing" };

/**
 * Why Core refused a call about an instance (`PhisSecretInstanceError.code`), with fixed messages: they
 * carry id, kind and version, never a value or what was typed.
 *
 * - `invalid`: the call is not of the contract's shape -- an undeclared kind, an id that is no UUID, a field
 *   that is unknown, missing, empty where required or longer than its `maxLength` (the message names the
 *   field, never echoes it), a label too long.
 * - `forbidden`: the caller may not do this -- not Site Admin, and not a Manager where the kind says
 *   `ManagerMayManage`; grant or revoke by anyone but the Site's Admin; a kind not `Shareable`.
 * - `unreadable`: the values exist and cannot be decrypted (key missing or changed, damaged row).
 * - `not_found`: the instance to change is not there for this caller.
 * - `conflict`: it is bound, so it cannot be deleted without the Admin's confirmation; or it is withdrawn and
 *   cannot be replaced (create a new one).
 *
 * May grow in a minor release; an unknown code is a refusal like any other.
 */
export type PhisSecretInstanceErrorCode = "invalid" | "forbidden" | "unreadable" | "not_found" | "conflict";

/**
 * What every refused call about an instance throws: an `Error` whose `name` is `"PhisSecretInstanceError"`
 * and whose `code` says why. Read it with `isPhisSecretInstanceError`, never with `instanceof` or the message.
 */
export type PhisSecretInstanceError = Error & {
  readonly name: "PhisSecretInstanceError";
  readonly code: PhisSecretInstanceErrorCode;
};

/** Whether `error` is a refusal about an instance (`PhisSecretInstanceError`), by its `name` and `code`. */
export function isPhisSecretInstanceError(error: unknown): error is PhisSecretInstanceError {
  return error instanceof Error && error.name === "PhisSecretInstanceError"
    && typeof (error as { code?: unknown }).code === "string";
}

/** What happened to an instance, as `PhisSecretInstanceChangedEventFacts` names it. */
export type PhisSecretInstanceChangeAction = "created" | "rotated" | "withdrawn" | "deleted" | "granted" | "revoked";

/**
 * An instance changed: facts only, never a value. Delivered to the owner Add-on and, for `granted` and
 * `revoked`, to the grantee, if they declare a handler. A handler reads the instance through `readInstance`;
 * `version` lets it see a rotation without reading. No event is needed for correctness -- `readInstance`
 * always answers the current state.
 */
export type PhisSecretInstanceChangedEventFacts = {
  event: "secret-instance.changed";
  subject: {
    kind: "secret-instance";
    id: string;
    /** The instance's kind key (`PhisAddonSecretKind.key`). */
    secretKind: string;
    action: PhisSecretInstanceChangeAction;
    version: number;
  };
};

/** `POST /api/site/admin/secrets/instances`. `fields` holds every field of the kind, Public ones too. */
export type PhisSecretInstanceCreateRequest = {
  addonId: string;
  kind: string;
  label: string;
  fields: Record<string, string>;
};

/** `PUT /api/site/admin/secrets/instances/{id}`: the whole set again (an optional field left empty is cleared); raises `version`. */
export type PhisSecretInstanceReplaceRequest = {
  label?: string;
  fields: Record<string, string>;
};

/** What create, replace and withdraw answer: metadata, never a value. */
export type PhisSecretInstanceResponse = PhisSecretInstanceInfo;

/** `GET /api/site/admin/secrets/instances?addon&kind`: what the caller may see. `Cache-Control: no-store`. */
export type PhisSecretInstanceListV1 = { instances: PhisSecretInstanceInfo[] };

/** Bits of `PhisSecretKindViewV1.flags`. */
export const PhisSecretKindViewFlag = {
  /** The caller may create, replace and withdraw instances of this kind. */
  MayManage: 1 << 0,
  /** The caller may grant instances of this kind (the Site's Admin, for a `Shareable` kind). */
  MayGrant: 1 << 1,
} as const;

/** A kind as the Credentials page and `PhiSecretInstanceDialog` render it: from the manifest, filtered to what the caller may see. */
export type PhisSecretKindViewV1 = {
  addonId: string;
  addonName: string;
  kind: PhisAddonSecretKind;
  /** `PhisSecretKindViewFlag`. */
  flags: number;
  /** Add-ons that declared a use of it (`secretUses`), the candidates a grant can name. */
  consumers: string[];
};

/** `GET /api/site/admin/secrets/kinds?addon`. */
export type PhisSecretKindListV1 = { kinds: PhisSecretKindViewV1[] };

/** One grant of an instance to another Add-on (`PUT|DELETE .../instances/{id}/grants/{addonId}`, listed on the instance). */
export type PhisSecretInstanceGrantV1 = {
  instanceId: string;
  granteeAddonId: string;
  /** ISO instant. */
  createdAt: string;
  /** The Admin who granted; null where the host operator did, with the CLI. */
  grantedBy: number | null;
};

/** Which secret `PhisSecretsCapabilityV1.read` names: the Site's own, or the one shared by all Sites. */
export type PhisSecretScope = "site" | "addon";

/**
 * The notifications capability: `@phis/server/notifications:v1`.
 *
 * `notify` names **who** and **what happened**, and nothing about how. The occasion is one this Add-on
 * declared in its manifest (`occasions`), so its words are sealed by the digest; Core resolves the
 * address, picks the language, writes the salutation, renders the lines through its own layout and
 * translation, chooses the sender, and sends -- through the outbox, with retry and a record. There is no
 * subject, body, `from`, header or attachment on the call, because every one of those is a decision
 * about how a Site speaks, and a Site speaks with one voice.
 *
 * Three recipients. A `user` is a member of this Site, named by id: the address is resolved when the
 * message is sent, so a corrected address is used and a membership that is gone is not written to.
 * A `subject` is a person named by their entitlement subject (`entitlements:v1`), which is all an event
 * handler knows of a buyer: Core resolves it to the member it stands for when the message is sent, as for
 * a `user`, and the Add-on never learns the user id or the address. A subject that stands for nobody on
 * this Site any more -- gone, detached -- is not written to, and the call answers `null` as for a repeat.
 * A `contact` is a person who has no account here and gave this Add-on their address for exactly this
 * purpose -- a guest who placed an order, somebody who filled in a form. It is the one place an Add-on
 * hands Core an address, and it is admitted on two conditions Core enforces: the occasion is one the
 * person's own action asked for (every declared occasion is, this release), and the locale is stated,
 * because there is no profile to ask.
 *
 * `params` are values about the event, never about the person: a `text` parameter is inserted as
 * written, a `path` parameter is a Site-relative path Core turns into an absolute link on the Site's own
 * public address. An occasion cannot put an arbitrary URL into a Site's outgoing mail.
 *
 * Answers the outbox row's id, or `null` when `dedupeKey` named a message already written -- which is
 * what makes a repeated run safe. Refused outright: an undeclared occasion, a parameter the occasion
 * did not declare or lacks, a `user` who is not a member of this Site, and any call from an
 * unverified hook, which may change nothing.
 */
export type PhisNotificationsCapabilityV1 = {
  notify(input: PhisNotificationInput): Promise<{ notificationId: string | null }>;
};

export type PhisNotificationRecipient =
  | { kind: "user"; userId: number; locale?: string | null }
  | { kind: "subject"; subject: PhisEntitlementSubject; locale?: string | null }
  | { kind: "contact"; address: string; locale: string; name?: string | null };

export type PhisNotificationInput = {
  occasion: string;
  recipient: PhisNotificationRecipient;
  params: Readonly<Record<string, string>>;
  /** Unique within the Site; a second call with the same key writes nothing and answers `null`. */
  dedupeKey?: string | null;
};

/**
 * What an Add-on may learn about a person.
 *
 * Deliberately the same projection one group member gets of another: a display name, a company only
 * where the group discloses it, and never an address. An Add-on renders "listed by" and nothing more.
 */
export type PhisUserProjection = {
  userId: number;
  displayName: string | null;
  companyName: string | null;
};

/**
 * The groups capability: `@phis/server/groups:v1`.
 *
 * Group facts. What follows from them -- may this actor do this -- is `authorization:v1`.
 *
 * Every answer is bounded by the acting user: an Add-on sees the groups its actor is in and the people
 * its actor could already see in them. It cannot become a directory of a Site's users, because there is
 * no question here that reaches past the actor's own membership.
 */
export type PhisGroupsCapabilityV1 = {
  /**
   * The groups this Add-on declared, on this Site, with the ids Core gave them.
   *
   * The one answer here that is not about the acting user, and it does not have to be: these are the
   * Add-on's own groups, created because its manifest asked for them. It needs the id to write a
   * group-scoped row, and there is no other way to learn one -- a key is what the manifest states, an
   * id is what the database assigns. An unauthenticated hook may ask, because the answer says nothing
   * about anybody.
   */
  declared(): Promise<Array<{ id: number; key: string; name: string }>>;
  /**
   * The groups the acting user belongs to on this Site, and how far into each one they stand.
   *
   * The level is here because an Add-on that administers its own groups has to be able to ask "is this
   * person a Manager of *this* group" -- Core's own check is per Add-on and cannot answer it. Without
   * it, an Add-on whose policy admits its vendors would let any of them into any of its groups.
   */
  myGroups(): Promise<Array<{ id: number; key: string; name: string; level: PhisGroupLevel }>>;
  /** The members of one group the acting user is in, projected as a member sees them. */
  members(groupId: number): Promise<PhisUserProjection[]>;
  /**
   * One person, if the acting user shares a group with them.
   *
   * Null otherwise, and null is the whole point: it is what stops a row's owner id from becoming a
   * lookup into everybody.
   */
  user(userId: number): Promise<PhisUserProjection | null>;
  /**
   * Makes a group of this Add-on's own, or hands back the one that is already there.
   *
   * Only where the manifest declares a `groupWriter`, and only for an acting user who meets its
   * `requires`. The kind is the caller's to state and fixed from then on: a Company (a customer firm, a
   * vendor) or a Project, never a Team -- a Team carries rights, and only the Site's Admin and Maintainer
   * make one. Asking again with a key that exists under another kind is refused.
   * Asking twice is the way to learn an id: the key is the Add-on's to choose and the id is the
   * database's to assign, so the call is an upsert rather than a create that fails the second time.
   *
   * The group carries this Add-on as its provider, which is what every write below checks. Core already
   * filters group claims against the available providers, so one of these stops granting anything the
   * moment the Add-on is gone -- and comes back with it, members included.
   */
  create(input: {
    key: string;
    name: string;
    kind: typeof PhiSiteGroupKind.Company | typeof PhiSiteGroupKind.Project;
  }): Promise<{ id: number; key: string; name: string }>;
  /**
   * Puts somebody in one of this Add-on's groups, at one level.
   *
   * Refused for a group this Add-on does not own, and for somebody who is not a member of the Site --
   * a row owned by an account that cannot sign in here is a row nobody can reach. Refused as well where
   * the Site writes these members (`groupWriter.members: "site"`) and for a group the manifest declares:
   * those are filled in the Site's group administration, directly or by invitation, and one membership has
   * one writer.
   */
  addMember(input: { groupId: number; userId: number; level: PhisGroupLevel }): Promise<boolean>;
  /** Takes somebody out again. False where there was nothing to take out. Refused where `addMember` is. */
  removeMember(input: { groupId: number; userId: number }): Promise<boolean>;
  /**
   * Retires one of this Add-on's groups.
   *
   * Not deleting: the row and its key stay, because access policies are serialized against the
   * provider-qualified key and releasing it would let a later group of the same name inherit them.
   */
  retire(input: { groupId: number }): Promise<boolean>;
  /**
   * Makes one of this Add-on's groups a member of another of its groups, at one level; an upsert, so asking
   * again rewrites the level.
   *
   * Every member of `memberGroupId` then holds `level` in `groupId`, without being written into it one by
   * one: a policy on `groupId` reaches the members of every group nested into it, and a group made later
   * needs only its own edge. Reach, not acquaintance -- a member through an edge is no colleague of the
   * group's direct members, so `members` and `user` never name them (owner, 2026-12-13).
   *
   * Only where the manifest declares a `groupWriter` and the actor meets its `requires`. Both groups are
   * this Add-on's and in service. Into a group the manifest declares only where that group states `nest`,
   * and at most at its `nest.maxLevel`: a declared group is the Site's to fill, and the manifest is where
   * the Add-on asks to fill it this way. Refused where the edge would close a cycle, make a chain longer
   * than three edges, make a group a member of more than eight groups, or give a group more than 10 000
   * member groups.
   */
  nest(input: { groupId: number; memberGroupId: number; level: PhisGroupEdgeLevel }): Promise<boolean>;
  /** Ends that edge. False where there was none. The same writer as `nest`. */
  unnest(input: { groupId: number; memberGroupId: number }): Promise<boolean>;
  /**
   * The edges between this Add-on's own groups on this Site, retired groups' included: a retired group
   * relays nothing, and its edges come back with it.
   */
  nesting(): Promise<Array<{ groupId: number; memberGroupId: number; level: PhisGroupEdgeLevel }>>;
};

/**
 * The settings capability: `@phis/server/settings:v1`.
 *
 * What an operator configures and an Add-on reads: a commission rate, a moderation switch, an endpoint.
 * Distinct from `secrets:v1` on purpose -- a percentage is not a credential, and asking the secret store
 * to hold one would make "what is configured here" unreadable to the operator who configured it.
 *
 * There is no writer. Settings are the operator's, set with `phis addon config set`, and an Add-on that
 * could write its own would be able to widen what it was given.
 *
 * A setting the operator has not set answers with the declared default, so an Add-on has one shape to
 * handle rather than two, and `null` means genuinely unset with no default to fall back to.
 */
export type PhisSettingsCapabilityV1 = {
  read(name: string): Promise<string | number | boolean | null>;
  all(): Promise<Readonly<Record<string, string | number | boolean | null>>>;
};

/**
 * What a job receives.
 *
 * No request, no headers, and above all no actor: a job is the Add-on acting on its own data, not a
 * person acting through it. That is why the row-level ladder does not apply inside one, and why a job
 * is started only by Core's scheduler at the moments its `schedule` names, or by an operator with
 * `phis addon job`, and never from a route -- an Add-on that could start its own job from a request
 * would have built itself a way around the ladder.
 */
export type PhisAddonJobContext = {
  addonId: string;
  jobId: string;
  /** This run, for correlating what the job logs with what the operator started. */
  runId: string;
  /**
   * The Site this run is for. A job always runs against exactly one.
   *
   * `timeZone` is the Site's IANA zone, exactly as on a request (`PhisAddonRequestContext`): never
   * empty, `"UTC"` where none was named, and the zone a job's days and periods are counted in. Core
   * offers no date functions in a declared query, so the job works the day out itself and stores it.
   */
  site: { id: number; key: string; timeZone: string };
  capabilities: PhisAddonCapabilities;
  signal: AbortSignal;
};

/**
 * What a command receives: one person's instruction from the shell (`phis addon command`).
 *
 * A command has an actor, unlike a job. The operator names a member of the Site with `--as`, and the
 * capabilities are bound to that person as a `site-user` route's are -- the command's Area and
 * `requires` are checked for them, `levels:v1` answers for them, the guarded queries refuse what they may
 * not do, and rows they write carry them as the author. A command
 * therefore cannot do anything that person could not do in the browser; it is a second door to the same
 * rooms, not a key to more of them.
 */
export type PhisAddonCommandContext = {
  addonId: string;
  commandId: string;
  /** This run, for correlating what the command logs with what the operator started. */
  runId: string;
  /**
   * The Site the command runs on, as on a request (`PhisAddonRequestContext`).
   *
   * `timeZone` is the Site's IANA zone: never empty, `"UTC"` where none was named, and the zone the
   * command's days and periods are counted in. Core offers no date functions in a declared query, so
   * the command works the day out itself and stores it. `sourceLocale` is the language the Site's own
   * texts are written in, as on a request.
   */
  site: { id: number; key: string; publicBaseUrl: string; timeZone: string; sourceLocale: string };
  actor: { kind: "user"; id: number };
  /** The parsed JSON the operator handed over, `null` where none was. The Add-on checks its shape. */
  input: unknown;
  capabilities: PhisAddonCapabilities;
  signal: AbortSignal;
};

/**
 * Runs a command and answers with one JSON-serializable value, which the CLI prints.
 *
 * A refusal is thrown: the message is what the operator reads, and the command counts as failed.
 */
export type PhisAddonCommandHandler = (
  context: PhisAddonCommandContext,
) => Promise<unknown> | unknown;

/**
 * One event Core hands an Add-on after the fact.
 *
 * A handler runs with no actor -- nobody called it, something happened -- and reaches exactly what the
 * link that caused the delivery reaches. It is the counterpart of a hook: a hook is the outside telling
 * this Site something, an event is this Site telling an Add-on something, and both run as the Add-on
 * rather than as a person.
 *
 * Thread delivery is bounded by a synced link. The Payment event reaches its stored consuming Add-on and,
 * for a payment's facts, every Add-on the operator let observe the payment's profile. The entitlement event and the product event reach every enabled Add-on that declares a handler for them. The asset event reaches only the Add-on whose slot it concerns. The user events reach every enabled Add-on that requires `users:v1` and declares a handler for them; `user.removed` also reaches one that requires `entitlements:v1` instead. The secret instance event reaches the Add-on that owns the instance and, for a grant or its revocation, the grantee, where they require `secrets:v1` and declare a handler. The billing document event reaches the document's source Add-on and, where different, its consumer Add-on. The subject kind and event discriminate those two ownership models; approved
 * Payment facts are delivered through Core's durable owner-directed outbox.
 */
export type PhisAddonEventFacts =
  | {
      event: PhisAddonThreadEventId;
      subject: { kind: "thread"; threadId: number; messageId: number | null };
    }
  | PhisPaymentChangedEventFacts
  | PhisEntitlementChangedEventFacts
  | PhisProductChangedEventFacts
  | PhisAssetChangedEventFacts
  | PhisUserRegisteredEventFacts
  | PhisUserChangedEventFacts
  | PhisUserRemovedEventFacts
  | PhisSecretInstanceChangedEventFacts
  | PhisBillingDocumentChangedEventFacts
  | {
      event: PhisAddonEmittedEventId;
      subject: PhisAddonEmittedEventSubject;
    };

export type PhisAddonEventContext = PhisAddonEventFacts & {
  addonId: string;
  /** This delivery, stable across retries, so a handler can recognise one it already settled. */
  deliveryId: string;
  /**
   * The Site the event happened on.
   *
   * `timeZone` is the Site's IANA zone, exactly as on a request (`PhisAddonRequestContext`): never
   * empty, `"UTC"` where none was named, and the zone a handler counts days and periods in -- the day a
   * payment was made is the day it was on this Site. Core offers no date functions in a declared query,
   * so the handler works the day out itself and stores it.
   */
  site: { id: number; key: string; timeZone: string };
  capabilities: PhisAddonCapabilities;
  signal: AbortSignal;
};

export type PhisAddonEventHandler = (
  context: PhisAddonEventContext,
) => Promise<void> | void;

export type PhisAddonJobHandler = (
  context: PhisAddonJobContext,
) => Promise<void> | void;
