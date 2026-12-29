/**
 * What a phi-server Add-on declares or implements.
 *
 * This package exists so an Add-on has something to build against that is not phi-server itself.
 * phi-server is a private application without an export surface; an Add-on published to a registry
 * could not depend on it, and a type import into the application's internals would bind an Add-on to a
 * file path that can move without anybody noticing.
 *
 * The admission rule is strict, and it is the only thing keeping this from becoming a junk drawer:
 * nothing enters unless at least one Add-on must declare or implement it. No validation, no helpers,
 * no node builtins -- the Add-on states, and Core checks. If something here ever does more than hand
 * back a constant, it is in the wrong package.
 */

import type {
  PhisAddonCapabilities,
  PhisAddonCommandHandler,
  PhisAddonEventHandler,
  PhisAddonJobHandler,
  PhisGroupEdgeLevel,
  PhisSecretScope,
} from "./capabilities.js";
import type { PhiCmsAreaKey } from "./cms.js";
import type { PhisAddonDutyDescriptor, PhisAddonLevelDescriptions, PhisLevelRequirement } from "./levels.js";
import type { PhiSiteGroupKindValue } from "./site-groups.js";
import type {
  PhisAddonEmittedEventId,
  PhisAddonEventId,
  PhisCoreCapabilityId,
  PhisServiceKind,
} from "./core.js";
import type { PhiAddonMediaLimits } from "./server-capabilities.js";
import type { PhisAddonAccessLogAccess } from "./access-log.js";
import type { PhisAddonEmailProofDescriptor } from "./email-proof.js";
import type { PhisAddonUsersAccess } from "./users.js";
import type { PhisAddonBillingDescriptor } from "./billing.js";
import type { PhisAddonPaymentsDescriptor } from "./payments.js";
import type { PhisAddonEntitlementsDescriptor } from "./entitlements.js";
import type { PhisAddonProductDescriptor } from "./products.js";
import type { PhisAddonNoticeDescriptor } from "./notices.js";
import type { PhisAddonQueryCatalog } from "./queries.js";
import type { PhisAddonSchemaDescriptor } from "./schema.js";

export const PHIS_ADDON_MANIFEST_VERSION = 1 as const;
export const PHIS_ADDON_ABI_VERSION = 1 as const;
/** The longest `PhisAddonManifestV1.name`, in characters. */
export const PHIS_ADDON_NAME_MAX_LENGTH = 64;

/**
 * Reads `PhisAddonManifestV1.name` strictly. It is required: it must be a string that is already
 * trimmed and 1 to `PHIS_ADDON_NAME_MAX_LENGTH` characters.
 */
export function readPhisAddonName(value: unknown, where = "name"): { name: string | undefined; issues: string[] } {
  if (value === undefined) return { name: undefined, issues: [`${where}: is required (the Add-on's display name)`] };
  if (typeof value !== "string") return { name: undefined, issues: [`${where}: must be a string`] };
  if (value !== value.trim()) return { name: undefined, issues: [`${where}: must be trimmed`] };
  if (value.length < 1 || value.length > PHIS_ADDON_NAME_MAX_LENGTH) {
    return { name: undefined, issues: [`${where}: must be 1 to ${PHIS_ADDON_NAME_MAX_LENGTH} characters`] };
  }
  return { name: value, issues: [] };
}

/**
 * Who reaches a route at all, before any level is asked.
 *
 * `internal`: the request carries the Site's own transport key, which authenticates the Site and not the
 * caller. The Site relays what a browser sends to `/api/addons` with that key, so any visitor, signed in or
 * not, reaches such a route -- a guest checkout, a download or update feed -- and Core resolves no user: the
 * route authorizes the caller itself. It is no private road. `siteScoped` must be `true`.
 * `site-user`: a person signed in to the Site; the route names its Area and what it asks of them.
 * `operator`: the installation's operator. There is no `site-admin` any more: a route only the Site's
 * Admin used is a `site-user` route in a staff Area asking for Manager, which the Admin holds on every
 * ladder.
 */
export type PhisAddonAuthPolicy =
  | "internal"
  | "site-user"
  | "operator";

export type PhisAddonHttpMethod =
  | "DELETE"
  | "GET"
  | "PATCH"
  | "POST"
  | "PUT";

/**
 * Where a person reaches a route from, and what it asks of them. Core checks both before the handler runs.
 *
 * A `site-user` route names the Area it serves (`PHI_CMS_AREAS` in `/cms`). Entering that Area is the
 * Core roles' business, as for a Page: a route in a staff Area is refused to a person the Area does not
 * admit, whatever they hold on a ladder -- a level never opens an Area. Then `requires` is asked: any one
 * condition holds (`PhisLevelRequirement`). A route in `public` or `app` asks for no level, because
 * customers hold none, and a route in a staff Area must ask for at least Member. A reading route that
 * serves pages in two staff Areas names `intra`, which admits everybody `accounting` admits.
 *
 * Finer rules -- a row's state, an amount, a second duty -- are the handler's, through `levels:v1`.
 * `internal` and `operator` routes have no Area and Core asks nothing of the caller: it resolves no user of
 * the Site there. On an `internal` route that caller may be any visitor, and authorizing them is the handler's.
 */
export type PhisAddonRouteAccess =
  | { auth: "internal" | "operator"; area?: never; requires?: never }
  | { auth: "site-user"; area: PhiCmsAreaKey; requires?: PhisLevelRequirement };

export type PhisAddonApiRouteDescriptor = PhisAddonRouteAccess & {
  id: string;
  method: PhisAddonHttpMethod;
  path: string;
  handler: string;
  siteScoped: boolean;
  bodyLimitBytes?: number;
  rateLimitClass?: string;
  timeoutMs?: number;
};

/**
 * How Core establishes that a hook request is from who it claims to be.
 *
 * A hook is unauthenticated by construction, and until Core could check a signature itself, "verified"
 * was a thing each handler asserted about itself -- so the rule that a request with no actor may not
 * write had to hold for every hook, including the ones that had in fact proved their caller. Stating the
 * check here moves it in front of the handler: Core verifies over the raw body, and a handler that runs
 * has already been vouched for.
 *
 * `secret` names one of this Add-on's own declared secrets (`PhisAddonManifestV1.secrets`), so the value
 * an operator set is never in the manifest. `deliveryIdHeader` names the header the provider identifies a delivery with; where it is
 * given, Core refuses a delivery it has already accepted, which is what makes a webhook retried after a
 * timeout harmless.
 */
export type PhisAddonHookVerificationDescriptor = {
  scheme: "hmac-sha256";
  header: string;
  /** What the header value is prefixed with, where it is -- GitHub sends `sha256=`. */
  prefix?: string;
  secret: string;
  /**
   * The header carrying the provider's id of a delivery. The id must be unique across the provider, not only
   * per Site or per hook: Core keys a claim by (Add-on, delivery id), so one id reused for two Sites or two
   * hooks makes the second a duplicate -- or, with `deliveryRetry`, a refused mismatch -- and never handled.
   */
  deliveryIdHeader?: string;
  /**
   * What becomes of a delivery whose handler did not complete it (`PHIS_ADDON_HOOK_DELIVERY_RETRIES`). Only
   * beside `deliveryIdHeader`, by which a delivery is known again.
   *
   * Absent: a simple claim. Core claims the delivery id once the signature holds, before the handler runs.
   * A 2xx answer keeps the claim, and every later delivery of that id is acknowledged as a duplicate. A
   * handler that fails -- a throw, a timeout, a non-2xx or invalid answer -- gives the claim back, so the
   * same signed delivery may be handled again. This is the behaviour of a hook that never opted in.
   *
   * `onFailure`: in addition to that, a lease, a completion token and a binding to Site, hook and body.
   * A delivery the handler did not complete may be delivered again (by the provider, or by a person asking
   * it to redeliver) and is then handled again:
   *
   * - The signature is checked before every claim, as without it.
   * - The claim stays keyed by (Add-on, delivery id), and is bound at the first claim to the Site, the hook
   *   and the digest of the raw body: a redelivery of that id for another Site, hook or body is refused,
   *   so a retry can never point the original delivery somewhere else.
   * - Each attempt holds a lease with a completion token of its own. Only the current token settles the
   *   claim; an attempt whose lease ran out and was taken over settles nothing when it finishes late.
   * - A handler that answered 2xx completes the claim; a later delivery of the id is acknowledged as a
   *   duplicate. A permanent refusal (4xx other than 408 and 429) completes it as well: asking again
   *   would be refused again.
   * - A handler that threw, or answered a retryable status (408, 429, 5xx), fails the attempt: the claim
   *   is released for the next delivery of the id.
   * - A handler that runs past its `timeoutMs` gets its answer (504) to the provider, but its attempt stays
   *   running: it is settled by its own token when the handler really ends -- completed or released as
   *   above -- never by the timeout, so a redelivery cannot run beside a handler still writing.
   * - While an attempt is running, a delivery of the same id is refused with a retryable status (`409`,
   *   with `Retry-After`), not acknowledged: it is not done yet. The lease only guards against a process
   *   that died: Core renews it while the handler runs, and an attempt whose lease ran out may be taken over.
   *
   * Core never redelivers by itself; it only stops refusing a redelivery. A handler that opts in must be
   * safe to run again after a partial run -- idempotent on what it writes.
   */
  deliveryRetry?: PhisAddonHookDeliveryRetry;
};

/** The values of `PhisAddonHookVerificationDescriptor.deliveryRetry`; any other is refused at install. */
export const PHIS_ADDON_HOOK_DELIVERY_RETRIES = ["onFailure"] as const;

export type PhisAddonHookDeliveryRetry = (typeof PHIS_ADDON_HOOK_DELIVERY_RETRIES)[number];

export type PhisAddonHookDescriptor = {
  id: string;
  method: PhisAddonHttpMethod;
  path: string;
  handler: string;
  bodyLimitBytes: number;
  rateLimitClass: string;
  timeoutMs: number;
  /**
   * How this hook's caller is checked, or absent where it cannot be.
   *
   * Absent is not a lesser variant of present: an unverified hook writes nothing at all -- not through
   * `data:v1`, not by opening a thread -- because nothing distinguishes its caller from anybody who
   * found the address. A hook that needs ambient write authority declares how it can be believed.
   * Target v1 Payment notification ingress instead verifies through its bound Core capability and
   * reconciles Core-owned payment state without granting ambient hook write authority.
   */
  verification?: PhisAddonHookVerificationDescriptor;
  /**
   * Whether this hook is told which Site it was called for, through `x-phis-site-key`.
   *
   * A hook is unauthenticated by construction -- that is what makes it reachable by a payment provider
   * or by somebody else's Core. Without a Site it also has no capabilities at all, because every one of
   * them is Site-scoped, so a hook could until now verify a signature and touch no data. Stating the
   * Site is what makes a public read possible; it grants nothing else, and the caller is still nobody.
   *
   * Optional, and absent means false: a hook written before this field existed had not forgotten it.
   */
  siteScoped?: boolean;
};

export type PhisAddonCapabilityDescriptor = {
  id: string;
  interfaceDigest: string;
};

/**
 * One implementation of a Core-owned service kind.
 *
 * `providerKey` is what a Storage Profile row stores, so it must stay stable across releases of the
 * Add-on; `factoryExport` names the entry in the runtime's `serviceFactories` map, which is how Core
 * reaches the implementation without a dynamic import. The interface digest is checked against what
 * this release offers, so an Add-on built for an older interface is refused rather than called.
 */
export type PhisAddonServiceProviderDescriptor = {
  serviceKind: PhisServiceKind;
  providerKey: string;
  interfaceDigest: string;
  factoryExport: string;
  requiredCoreCapabilities: PhisCoreCapabilityId[];
};

/**
 * The steps a job may run at. Every step divides the hour or the day, so the moments a schedule names
 * fall on the clock -- `5m` is :00, :05, :10 -- and every instance of Core computes the same moment
 * from the same clock without asking another.
 *
 * Nothing shorter than five minutes: a job that has to look more often than that is polling for an
 * event, and an event is what it should be given. Jobs run per Site, so a short step multiplies by
 * the Sites of a stage, and the services a job reads from have quotas of their own.
 */
export const PHIS_ADDON_JOB_INTERVALS = ["5m", "15m", "30m", "hourly", "daily", "weekly"] as const;

export type PhisAddonJobInterval = (typeof PHIS_ADDON_JOB_INTERVALS)[number];

/**
 * When a job wants to run. Core keeps it: the schedule is a promise, not a note for the operator.
 *
 * A schedule is a series of moments, and each moment is claimed by exactly one instance of Core --
 * the claim is a row whose key is the moment, so the database, not a leader, decides who runs. A
 * moment nobody claimed while every instance was down is run once at the next start, the latest one
 * only; a job does not receive a week of missed runs after a week of downtime. A job still running
 * when its next moment comes has that moment recorded as skipped rather than run beside itself, which
 * is why a handler must finish well inside its own step.
 */
export type PhisAddonJobSchedule = {
  every: PhisAddonJobInterval;
  /**
   * The time of day, `HH:MM` in UTC, for `daily` and `weekly`; absent means `00:00`. Not for the shorter
   * steps, which fall on the clock by themselves.
   */
  at?: string;
  /** The ISO weekday for `weekly`, 1 (Monday) to 7 (Sunday); absent means Monday. */
  weekday?: number;
};

export type PhisAddonJobDescriptor = {
  id: string;
  handler: string;
  /**
   * When Core runs this job. Absent means it runs only when an operator starts it with `phis addon
   * job`, which also runs a scheduled job out of turn.
   *
   * Optional like every field added after this manifest version was in the wild.
   */
  schedule?: PhisAddonJobSchedule;
};

/**
 * One thing an operator may tell this Add-on to do from the shell, with `phis addon command`.
 *
 * The shell's counterpart of a `site-user` route: a person acting through the Add-on, named on the
 * command line with `--as`, so the Area, the level and the row-level ladder apply to that person exactly
 * as they would in the browser, and what changes has that person as its author. It is not a job -- a job
 * is the Add-on acting on its own data with nobody behind it -- and it is not reachable from a request:
 * Core starts one only for a caller holding the internal token, which is the operator.
 *
 * The input is one JSON value, read from a file or standard input, and the answer is one JSON value
 * the CLI prints. What the input holds is the Add-on's to define and to check, as a route body is.
 */
export type PhisAddonCommandDescriptor = {
  /** The name an operator types, the Add-on's own vocabulary: `product.add`, `order.cancel`. */
  id: string;
  handler: string;
  /** One line `phis addon commands` lists, saying what the command does. */
  description: string;
  /**
   * What the input holds, as `phis addon commands` shows it: the fields by name, or a short example.
   * Absent for a command that takes none.
   */
  input?: string;
  /**
   * The Area the command's work belongs to, as a route's (`PhisAddonRouteAccess`): the person named with
   * `--as` must be admitted to it by their Core roles.
   */
  area: PhiCmsAreaKey;
  /**
   * What the command asks of that person, as a route's: absent in `public` and `app`, at least Member in
   * a staff Area.
   */
  requires?: PhisLevelRequirement;
};

/**
 * One event this Add-on announces under its own name.
 *
 * Declared like a job or a route: the id, its emitter's own id in front, is part of the manifest and
 * therefore of the digest, so what an installed Add-on can say to the others is readable at install.
 * Emitting an undeclared event is refused. `audience` says who may listen: every Add-on of the Site
 * that declares a handler for it, which is the default, because the operator installed each of them;
 * or `self`, for an Add-on that uses the outbox to hand work to its own handler after the fact.
 */
export type PhisAddonEmittedEventDescriptor = {
  id: PhisAddonEmittedEventId;
  description?: string;
  audience?: "stage" | "self";
};

/**
 * One setting an operator may configure for this Add-on.
 *
 * Declared so `phis addon config` can list what is configurable, refuse a name nobody declared, and
 * check a value against its type before it is stored -- the same bargain as the schema and query
 * descriptors, one step smaller.
 *
 * Optional unless it says otherwise: a setting nobody answered keeps nothing from running. Only
 * `required` makes a missing value block the Add-on on a Site, so a setting the Add-on cannot work
 * without states it, and one it can read as "not set" (an optional number, an empty list) does not.
 */
export type PhisAddonSettingDescriptor = {
  name: string;
  type: "text" | "integer" | "boolean";
  /** Shown by the CLI when it lists what an Add-on can be configured with. */
  description?: string;
  /** Answered when the operator has set nothing. Absent, the Add-on reads null for an unset setting and handles it. */
  default?: string | number | boolean;
  /**
   * The Add-on does not work without a value: while a Site has neither stored one nor a `default` answers
   * it, the Add-on is not ready on that Site, and the setting is reported as missing. Absent or false, a
   * missing value never blocks `ready`. Beside a `default` it blocks nothing, since the default answers.
   */
  required?: boolean;
};

/**
 * One declared setting as `GET /api/site/addons/{scope}/{name}/settings` answers it: the descriptor with what the
 * Site has now. `value` is the stored value, else the declared default, else null; `required` is the
 * descriptor's `required` (false where absent): such a setting without a value keeps the Add-on from being
 * ready until it is answered. `description` and `default` are as declared (the Add-on's source language),
 * null where none.
 */
export type PhisAddonSettingView = {
  name: string;
  type: PhisAddonSettingDescriptor["type"];
  description: string | null;
  default: string | number | boolean | null;
  value: string | number | boolean | null;
  required: boolean;
};

/** The answer of `GET /api/site/addons/{scope}/{name}/settings`. */
export type PhisAddonSettingsResponse = { settings: PhisAddonSettingView[] };

/**
 * The body of `PUT /api/site/addons/{scope}/{name}/settings`: one key per setting, a partial update. A name not in it is left
 * as it is; `null` clears the setting so the declared default applies again.
 */
export type PhisAddonSettingsUpdate = Record<string, string | number | boolean | null>;

/**
 * One secret this Add-on reads through `secrets:v1`, by the name and scope it reads it under.
 *
 * Declared so the operator learns from the manifest rather than from a README what to set, and so a
 * missing one shows when the Add-on is checked or enabled for a Site rather than as `null` at the first
 * call. `secrets.read` refuses a name and scope the manifest does not declare -- the same closing over the
 * owner the capability already does for the Site.
 */
export type PhisAddonSecretDescriptor = {
  /** The name `secrets.read` asks for; unique per scope within this Add-on. */
  name: string;
  /** `site`: set per Site; `addon`: one value shared by every Site the Add-on runs on (`PhisSecretScope`). */
  scope: PhisSecretScope;
  /** One line the operator and the Site's Admin read: what it is and where it comes from. */
  description: string;
  /** `PhisAddonSecretFlag`. */
  flags: number;
};

/**
 * What an Add-on may learn about the client of a request, each field asked for in the manifest
 * (`PhisAddonManifestV1.requestContext`). Core reads them from the request and keeps none of them.
 */
export const PHIS_CLIENT_FIELDS = ["ip", "userAgent", "platform", "languages"] as const;

export type PhisClientField = (typeof PHIS_CLIENT_FIELDS)[number];

/** The operating system family of a client, as far as Core could read it. */
export type PhisClientPlatform = "android" | "chromeos" | "ios" | "linux" | "macos" | "windows" | "other";

/** Bit flags of `PhisAddonClient.flags`. */
export const PhisClientFlag = {
  /**
   * `Sec-GPC: 1`: the visitor objects to the sale or sharing of their data. Always delivered, whatever the
   * manifest asks for.
   */
  GlobalPrivacyControl: 1 << 0,
  /** `Sec-CH-UA-Mobile: ?1`, or "Mobi" in the User-Agent. Only with `platform` asked for. */
  Mobile: 1 << 1,
} as const;

/**
 * The client of a request, as Core verified it. A field the manifest did not ask for is `null` (`languages`:
 * empty); `flags` carries `GlobalPrivacyControl` regardless.
 */
export type PhisAddonClient = {
  /** Counted from the right through the trusted proxies (`TRUST_PROXY`); never a header the visitor writes. */
  ip: string | null;
  /** At most 512 characters. */
  userAgent: string | null;
  /** From `Sec-CH-UA-Platform` (Chromium, HTTPS), else read from the User-Agent. */
  platform: PhisClientPlatform | null;
  /** From `Accept-Language` in order of preference, `q` above 0, at most 8, BCP 47 spelling (`de-CH`). */
  languages: readonly string[];
  /** `PhisClientFlag` bits. */
  flags: number;
};

/** Bit flags of `PhisAddonSecretDescriptor.flags`. */
export const PhisAddonSecretFlag = {
  /**
   * The Add-on does not work without it: an unset one is reported when the Add-on is checked or enabled
   * for a Site. Without the bit the Add-on works without it and reads `null`.
   */
  Required: 1 << 0,
  /**
   * Core creates a random value where none is stored: on `phis addon reconcile` (the step after every
   * install and upgrade) for each Site the Add-on is enabled for (scope `site`) or once (scope `addon`),
   * and on `phis addon site --enable` for that Site. Until then the Add-on reads `null`. The Add-on reads it like any secret; an operator may still replace it (`phis secret set`), and
   * Core never overwrites a stored value. A Generated secret counts as set once it is generated, so it
   * never shows as missing under `Required`.
   *
   * The value is 32 random bytes from the operating system's CSPRNG, written as 64 lowercase hex
   * characters. Generated implies the secret is never shown: Core neither prints nor logs it, and no
   * Admin surface displays it; the operator learns only that it was generated. Use it for keys only the
   * Add-on itself needs (a signing key for links), never for a credential an external service issues.
   */
  Generated: 1 << 1,
} as const;

/* ------------------------------------------------------------------------------------------------ */
/* Secret kinds and instances                                                                       */
/* ------------------------------------------------------------------------------------------------ */

/**
 * Bit flags of `PhisAddonSecretKindField.flags`.
 *
 * Declared per field because a credential is rarely all secret: an API key has a public prefix, a mail
 * relay has a user name next to its password, a signing key has a certificate. A kind states which of its
 * fields are which, so the operator's form asks for all of them at once and the Add-on reads one
 * consistent set.
 */
export const PhisAddonSecretFieldFlag = {
  /** May be left empty; an empty optional field is cleared on a replace and absent from a read. */
  Optional: 1 << 0,
  /** A text area instead of a password input: a PEM key, a JSON key file. */
  Multiline: 1 << 1,
  /**
   * Not a secret: stored in plain text on the instance, shown in the Credentials list and prefilled in the
   * replace form, and handed back by `readInstance` with the secret fields (`PhisSecretInstanceInfo.publicFields`
   * carries them for pickers). A public key prefix, a user name, an account id, an endpoint, a certificate.
   * Replacing still writes the whole set and raises `version`. A kind needs at least one field without
   * this bit.
   */
  Public: 1 << 2,
} as const;

/** Every bit `PhisAddonSecretFieldFlag` names. */
export const PHIS_ADDON_SECRET_FIELD_FLAG_MASK =
  PhisAddonSecretFieldFlag.Optional | PhisAddonSecretFieldFlag.Multiline | PhisAddonSecretFieldFlag.Public;

/** The most fields one kind has. */
export const PHIS_ADDON_SECRET_KIND_FIELDS_MAX = 8;
/** The most kinds one manifest declares. */
export const PHIS_ADDON_SECRET_KINDS_MAX = 20;
/** The most `secretUses` one manifest declares. */
export const PHIS_ADDON_SECRET_USES_MAX = 20;
/** The longest label of a kind or a field, in characters. */
export const PHIS_ADDON_SECRET_LABEL_MAX = 120;
/** The longest description of a kind or a field, in characters. */
export const PHIS_ADDON_SECRET_DESCRIPTION_MAX = 500;
/** What a field accepts, in UTF-8 bytes, where it states no `maxLength`. */
export const PHIS_ADDON_SECRET_FIELD_MAX_LENGTH_DEFAULT = 4096;
/** The most a field may state as `maxLength`: room for a PEM key. */
export const PHIS_ADDON_SECRET_FIELD_MAX_LENGTH_CAP = 16384;

/** A field name: a letter, then letters and digits, at most 32. Unique within the kind, case-insensitively. */
export const PHIS_ADDON_SECRET_FIELD_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/u;
/** A kind's key: lowercase, at most 48 characters, unique within the Add-on. */
export const PHIS_ADDON_SECRET_KIND_KEY_PATTERN = /^[a-z][a-z0-9.-]{0,47}$/u;

/**
 * Names of `PhisAddonManifestV1.secrets` may not start with this. Core stores the field values of an
 * instance as secret rows named `i.<uuid32>.<field>` (`phisSecretInstanceFieldName`), and `secrets.read`
 * must never be able to name one. Compared lowercase, as Core's references are.
 */
export const PHIS_ADDON_SECRET_INSTANCE_NAME_PREFIX = "i.";

/** One field of a kind: what the operator is asked for, and how it is shown. */
export type PhisAddonSecretKindField = {
  /** `PHIS_ADDON_SECRET_FIELD_NAME_PATTERN`; unique within the kind, case-insensitively. The capability returns this spelling. */
  name: string;
  /** What the form calls it; operator-facing, written in `sourceLocale` and translated like other manifest text. */
  label: string;
  description?: string;
  /** `PhisAddonSecretFieldFlag`. */
  flags: number;
  /**
   * Rejected above this many UTF-8 bytes. Absent: `PHIS_ADDON_SECRET_FIELD_MAX_LENGTH_DEFAULT`; at most
   * `PHIS_ADDON_SECRET_FIELD_MAX_LENGTH_CAP`.
   */
  maxLength?: number;
};

/** Bit flags of `PhisAddonSecretKind.flags`. */
export const PhisAddonSecretKindFlag = {
  /**
   * Holders of Manager on this Add-on's own ladder may create, replace and withdraw instances of this kind
   * -- and nothing else: they never grant, never see another kind. Without it, the Site's Admin alone
   * manages the kind. The declaring manifest must offer the Manager level (`levels`).
   */
  ManagerMayManage: 1 << 0,
  /** The Site's Admin may grant one instance of this kind to another Add-on that declared it in `secretUses`. */
  Shareable: 1 << 1,
} as const;

/** Every bit `PhisAddonSecretKindFlag` names. */
export const PHIS_ADDON_SECRET_KIND_FLAG_MASK =
  PhisAddonSecretKindFlag.ManagerMayManage | PhisAddonSecretKindFlag.Shareable;

/**
 * A family of write-only fields an operator fills in -- `registrar.ionos` with an API key, `smtp.relay` with
 * a user name and a password. One kind per credential shape, so the form asks exactly what the adapter
 * needs. Instances of a kind are created at run time, per Site, through Core (`PhisSecretsCapabilityV1`);
 * the manifest declares only the shape, which is why it is sealed by the digest and the Add-on cannot
 * invent a kind later.
 */
export type PhisAddonSecretKind = {
  /** `PHIS_ADDON_SECRET_KIND_KEY_PATTERN`; unique within the Add-on. */
  key: string;
  /** What the operator picks it by. */
  label: string;
  /** Where the operator gets these values. */
  description: string;
  /** One to `PHIS_ADDON_SECRET_KIND_FIELDS_MAX`, at least one without `Public`. */
  fields: PhisAddonSecretKindField[];
  /** `PhisAddonSecretKindFlag`. */
  flags: number;
};

/**
 * A kind of another Add-on this one reads instances of: the consumer's half of sharing. It permits
 * nothing by itself -- the owner's kind must be `Shareable` and the Site's Admin grants a single instance
 * to this Add-on. Checked when granting, not at install, so install order is free.
 */
export type PhisAddonSecretUse = {
  /** The owner's `addonId`. */
  from: string;
  /** The owner's kind key. */
  kind: string;
};

function isSecretRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function secretText(value: unknown, max: number): string {
  return typeof value === "string" && value === value.trim() && value.length > 0 && value.length <= max ? value : "";
}

const SECRET_FIELD_KEYS: readonly string[] = ["name", "label", "description", "flags", "maxLength"];
const SECRET_KIND_KEYS: readonly string[] = ["key", "label", "description", "fields", "flags"];

/**
 * Reads a manifest's `secretKinds` strictly and reports every violation: not a list, more than
 * `PHIS_ADDON_SECRET_KINDS_MAX` kinds, an unknown property, a key off its pattern or used twice, a label or
 * description empty, untrimmed or too long, flags with a bit nobody named, no field or more than
 * `PHIS_ADDON_SECRET_KIND_FIELDS_MAX`, a field name off its pattern or used twice ignoring case, a
 * `maxLength` that is not a whole number from 1 to `PHIS_ADDON_SECRET_FIELD_MAX_LENGTH_CAP`, and a kind
 * whose fields are all `Public`. Absent is no kinds and no issue. `kinds` is empty whenever there is an
 * issue. That `ManagerMayManage` needs the Manager level and that the manifest requires `secrets:v1` is
 * judged where the whole manifest is (`validatePhisAddonManifestAccess`).
 */
export function readPhisAddonSecretKinds(
  value: unknown,
  where = "secretKinds",
): { kinds: PhisAddonSecretKind[]; issues: string[] } {
  if (value === undefined) return { kinds: [], issues: [] };
  if (!Array.isArray(value)) return { kinds: [], issues: [`${where}: must be a list`] };
  const issues: string[] = [];
  if (value.length > PHIS_ADDON_SECRET_KINDS_MAX) issues.push(`${where}: at most ${PHIS_ADDON_SECRET_KINDS_MAX} kinds`);
  const keys = new Set<string>();
  const kinds: PhisAddonSecretKind[] = [];
  value.forEach((entry: unknown, index: number) => {
    const at = `${where}[${index}]`;
    if (!isSecretRecord(entry)) {
      issues.push(`${at}: must be an object with key, label, description, fields and flags`);
      return;
    }
    const before = issues.length;
    for (const name of Object.keys(entry)) {
      if (!SECRET_KIND_KEYS.includes(name)) issues.push(`${at}: unknown property "${name}"`);
    }
    const key = typeof entry.key === "string" ? entry.key : "";
    if (!PHIS_ADDON_SECRET_KIND_KEY_PATTERN.test(key)) {
      issues.push(`${at}: key must match ${PHIS_ADDON_SECRET_KIND_KEY_PATTERN.source}`);
    } else if (keys.has(key)) {
      issues.push(`${at}: key "${key}" is already another kind's`);
    }
    keys.add(key);
    const label = secretText(entry.label, PHIS_ADDON_SECRET_LABEL_MAX);
    if (!label) issues.push(`${at}: label must be a trimmed, non-empty text of at most ${PHIS_ADDON_SECRET_LABEL_MAX} characters`);
    const description = secretText(entry.description, PHIS_ADDON_SECRET_DESCRIPTION_MAX);
    if (!description) issues.push(`${at}: description must be a trimmed, non-empty text of at most ${PHIS_ADDON_SECRET_DESCRIPTION_MAX} characters (where the operator gets these values)`);
    const flags = entry.flags;
    if (typeof flags !== "number" || !Number.isInteger(flags) || flags < 0 || (flags & ~PHIS_ADDON_SECRET_KIND_FLAG_MASK) !== 0) {
      issues.push(`${at}: flags must be a whole number made of PhisAddonSecretKindFlag bits`);
    }
    const fields: PhisAddonSecretKindField[] = [];
    if (!Array.isArray(entry.fields) || entry.fields.length < 1 || entry.fields.length > PHIS_ADDON_SECRET_KIND_FIELDS_MAX) {
      issues.push(`${at}: fields must be a list of 1 to ${PHIS_ADDON_SECRET_KIND_FIELDS_MAX} fields`);
    } else {
      const names = new Set<string>();
      entry.fields.forEach((field: unknown, fieldIndex: number) => {
        const fieldAt = `${at}.fields[${fieldIndex}]`;
        if (!isSecretRecord(field)) {
          issues.push(`${fieldAt}: must be an object with name, label and flags`);
          return;
        }
        const fieldBefore = issues.length;
        for (const name of Object.keys(field)) {
          if (!SECRET_FIELD_KEYS.includes(name)) issues.push(`${fieldAt}: unknown property "${name}"`);
        }
        const name = typeof field.name === "string" ? field.name : "";
        if (!PHIS_ADDON_SECRET_FIELD_NAME_PATTERN.test(name)) {
          issues.push(`${fieldAt}: name must match ${PHIS_ADDON_SECRET_FIELD_NAME_PATTERN.source}`);
        } else if (names.has(name.toLowerCase())) {
          issues.push(`${fieldAt}: name "${name}" is already another field's (names are compared ignoring case)`);
        }
        names.add(name.toLowerCase());
        const fieldLabel = secretText(field.label, PHIS_ADDON_SECRET_LABEL_MAX);
        if (!fieldLabel) issues.push(`${fieldAt}: label must be a trimmed, non-empty text of at most ${PHIS_ADDON_SECRET_LABEL_MAX} characters`);
        if (field.description !== undefined && !secretText(field.description, PHIS_ADDON_SECRET_DESCRIPTION_MAX)) {
          issues.push(`${fieldAt}: description must be a trimmed, non-empty text of at most ${PHIS_ADDON_SECRET_DESCRIPTION_MAX} characters, or left out`);
        }
        const fieldFlags = field.flags;
        if (typeof fieldFlags !== "number" || !Number.isInteger(fieldFlags) || fieldFlags < 0 || (fieldFlags & ~PHIS_ADDON_SECRET_FIELD_FLAG_MASK) !== 0) {
          issues.push(`${fieldAt}: flags must be a whole number made of PhisAddonSecretFieldFlag bits`);
        }
        const max = field.maxLength;
        if (max !== undefined && (typeof max !== "number" || !Number.isInteger(max) || max < 1 || max > PHIS_ADDON_SECRET_FIELD_MAX_LENGTH_CAP)) {
          issues.push(`${fieldAt}: maxLength must be a whole number from 1 to ${PHIS_ADDON_SECRET_FIELD_MAX_LENGTH_CAP}`);
        }
        if (issues.length === fieldBefore) {
          fields.push({
            name,
            label: fieldLabel,
            ...(field.description === undefined ? {} : { description: field.description as string }),
            flags: fieldFlags as number,
            ...(max === undefined ? {} : { maxLength: max as number }),
          });
        }
      });
      if (fields.length === entry.fields.length && fields.every((field) => (field.flags & PhisAddonSecretFieldFlag.Public) !== 0)) {
        issues.push(`${at}: a kind needs at least one field that is not Public; a kind of public values is no secret`);
      }
    }
    if (issues.length === before) {
      kinds.push({ key, label, description, fields, flags: flags as number });
    }
  });
  return issues.length > 0 ? { kinds: [], issues } : { kinds, issues };
}

const SECRET_USE_KEYS: readonly string[] = ["from", "kind"];

/**
 * Reads a manifest's `secretUses` strictly: not a list, more than `PHIS_ADDON_SECRET_USES_MAX`, an unknown
 * property, a `from` that is not an Add-on id (`@scope/name`) or is the Add-on's own (`addonId`, where
 * given: it reads its own kinds without a use), a `kind` off `PHIS_ADDON_SECRET_KIND_KEY_PATTERN`, the same
 * pair twice. Whether the owner is installed and its kind `Shareable` is not judged here; Core checks it
 * when the Site's Admin grants. Absent is no uses. `uses` is empty whenever there is an issue.
 */
export function readPhisAddonSecretUses(
  value: unknown,
  addonId?: string,
  where = "secretUses",
): { uses: PhisAddonSecretUse[]; issues: string[] } {
  if (value === undefined) return { uses: [], issues: [] };
  if (!Array.isArray(value)) return { uses: [], issues: [`${where}: must be a list`] };
  const issues: string[] = [];
  if (value.length > PHIS_ADDON_SECRET_USES_MAX) issues.push(`${where}: at most ${PHIS_ADDON_SECRET_USES_MAX} uses`);
  const seen = new Set<string>();
  const uses: PhisAddonSecretUse[] = [];
  value.forEach((entry: unknown, index: number) => {
    const at = `${where}[${index}]`;
    if (!isSecretRecord(entry)) {
      issues.push(`${at}: must be an object with from and kind`);
      return;
    }
    const before = issues.length;
    for (const name of Object.keys(entry)) {
      if (!SECRET_USE_KEYS.includes(name)) issues.push(`${at}: unknown property "${name}"`);
    }
    const from = typeof entry.from === "string" ? entry.from : "";
    if (!/^@[^/:\s]+\/[^/:\s]+$/u.test(from) || from.length > 214) {
      issues.push(`${at}: from must be the owner's Add-on id (@scope/name)`);
    } else if (from === addonId) {
      issues.push(`${at}: from is this Add-on; it reads its own kinds without a use`);
    }
    const kind = typeof entry.kind === "string" ? entry.kind : "";
    if (!PHIS_ADDON_SECRET_KIND_KEY_PATTERN.test(kind)) {
      issues.push(`${at}: kind must match ${PHIS_ADDON_SECRET_KIND_KEY_PATTERN.source}`);
    }
    if (issues.length === before) {
      const pair = `${from}\u0000${kind}`;
      if (seen.has(pair)) issues.push(`${at}: ${from} ${kind} is already declared`);
      seen.add(pair);
    }
    if (issues.length === before) uses.push({ from, kind });
  });
  return issues.length > 0 ? { uses: [], issues } : { uses, issues };
}

/**
 * Who may cause this Add-on to create a group or change who is in one.
 *
 * A requirement like a route's, asked of the acting person; the Admin always meets it, so a badly declared
 * condition never locks a Site out of its own groups. What it may create is bounded by kind
 * (`groups:v1`): a Company or a Project, never a Team.
 */
export type PhisAddonGroupWriterDescriptor = {
  requires: PhisLevelRequirement;
  /**
   * Who writes the members of the groups this writer makes.
   *
   * `"addon"` (absent means it, as before): the Add-on, through `groups:v1` `addMember`/`removeMember`.
   * `"site"`: the Site's group administration, as for Core's own groups and for the groups the manifest
   * declares -- Maintainer and Admin add people directly; the group's own Manager and whoever meets
   * `requires` above invite them by e-mail address (`PhiGroupInvitationInput` in `/levels`), and change or end
   * the membership of those who are in. The Add-on
   * then keeps `create` and `retire` but no longer chooses the people: `addMember` and `removeMember`
   * refuse, so one membership has one writer (owner, 2026-12-13).
   *
   * A word rather than a flag because it names who writes, not whether something is on. It sits in the
   * digest-covered manifest, which is the opt-in: running code cannot hand its groups to the Site, or take
   * them back, without a release that says so.
   */
  members?: "addon" | "site";
};

/** The values `PhisAddonGroupWriterDescriptor.members` takes. */
export const PHIS_ADDON_GROUP_MEMBER_WRITERS = ["addon", "site"] as const;

/**
 * A group this Add-on needs on every Site that runs it.
 *
 * Groups are Core's vocabulary about shared rows, so an Add-on cannot put anybody in one it declares --
 * the writer of `groups:v1` refuses a declared group. What it can do is say which ones it needs, and Core
 * creates them per Site when the Site asks for the Add-on. Who is in them stays with whoever administers
 * the Site, which is the point: a package should not be able to hand out standing. The Site's group
 * administration fills them as it fills Core's own groups -- Maintainer and Admin directly, the group's Manager
 * and, where the manifest declares a `groupWriter`, whoever meets its `requires` by invitation
 * (owner, 2026-12-13 and 2026-12-22).
 *
 * The group carries this Add-on's id as its provider, and Core already filters group claims against the
 * available providers -- so an Add-on's group stops granting anything the moment the Add-on is gone,
 * without anybody having to remember to clean up.
 */
export type PhisAddonGroupDescriptor = {
  /** Unique within this Add-on. Frozen once a Site has one: memberships point at it by key. */
  key: string;
  /** What an administrator sees in the Site's group list. */
  name: string;
  description?: string;
  /** What the group is (`PhiSiteGroupKind`), fixed when Core first creates it. */
  kind: PhiSiteGroupKindValue;
  /**
   * This declared group takes the Add-on's own groups as members (`groups:v1` `nest`), at most at this
   * level. Absent, the Add-on nests nothing into it: a declared group is the Site's to fill, and nesting is a
   * way of filling one, so the manifest has to say so. A Company or a Project only -- an Add-on declares
   * nothing else (owner, 2026-12-13).
   */
  nest?: { maxLevel: PhisGroupEdgeLevel };
};

/**
 * One event this Add-on wants to be told about.
 *
 * Declared like a route: Core reaches the handler by the name the runtime exports it under, so nothing
 * registers itself and what an Add-on listens to is readable before it runs. Several handlers may name
 * the same event; each is delivered separately and retried separately.
 */
export type PhisAddonEventHandlerDescriptor = {
  id: string;
  event: PhisAddonEventId;
  handler: string;
};

/**
 * The shortest wait after which an Add-on may have its events judged stalled, in minutes: two runs of Core's
 * delivery job, which retries every five minutes (owner 2026-12-15).
 */
export const PHIS_ADDON_EVENTS_STALL_MINUTES_MIN = 10;
/** The longest, in minutes: a day. */
export const PHIS_ADDON_EVENTS_STALL_MINUTES_MAX = 1440;
/** Core's wait where the manifest states none, in minutes. */
export const PHIS_ADDON_EVENTS_STALL_MINUTES_DEFAULT = 30;

/**
 * How Core judges the delivery of the events an Add-on handles (`PhisAddonManifestV1.eventDelivery`).
 *
 * Events reach an Add-on in the order they happened per subject: a thread, a person, a product, a payment or
 * a subscription together with its payments and documents, everything one Add-on emits. A handler that fails
 * holds up the later events about that subject and no others, and nothing may be assumed about the order
 * across subjects.
 *
 * A field of its own beside `eventHandlers` rather than a property of each handler: "stalled" is said of what
 * the Add-on is owed on a Site, not of one handler. Not under `emits` or `events:v1` either, which are what the
 * Add-on sends.
 *
 * `stallAfterMinutes`: how long the oldest event this Add-on is owed on a Site may wait before Core raises
 * its notice `addon-events-stalled` to the Site's Admins -- a whole number of minutes,
 * `PHIS_ADDON_EVENTS_STALL_MINUTES_MIN` to `PHIS_ADDON_EVENTS_STALL_MINUTES_MAX`; absent,
 * `PHIS_ADDON_EVENTS_STALL_MINUTES_DEFAULT`. For an Add-on whose handlers wait on a slow outside system by
 * design, or one whose delay a person should hear of sooner. It is the Add-on's suggestion: the Site's
 * operator may set another value per Site in Core's configuration, longer or shorter, and that one counts.
 */
export type PhisAddonEventDeliveryDescriptor = {
  stallAfterMinutes?: number;
};

/**
 * Reads a manifest's `eventDelivery` strictly: not an object, an unknown property, a `stallAfterMinutes`
 * that is not a whole number from `PHIS_ADDON_EVENTS_STALL_MINUTES_MIN` to
 * `PHIS_ADDON_EVENTS_STALL_MINUTES_MAX`, or a descriptor that declares nothing. Absent is no declaration and
 * no issue. That the manifest also declares `eventHandlers` is judged where the whole manifest is
 * (`validatePhisAddonManifestAccess`). `eventDelivery` is undefined whenever there is an issue.
 */
export function readPhisAddonEventDelivery(
  value: unknown,
  where = "eventDelivery",
): { eventDelivery: PhisAddonEventDeliveryDescriptor | undefined; issues: string[] } {
  if (value === undefined) return { eventDelivery: undefined, issues: [] };
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { eventDelivery: undefined, issues: [`${where}: must be an object with stallAfterMinutes`] };
  }
  const record = value as Record<string, unknown>;
  const issues: string[] = [];
  for (const name of Object.keys(record)) {
    if (name !== "stallAfterMinutes") issues.push(`${where}: unknown property "${name}"`);
  }
  const minutes = record.stallAfterMinutes;
  if (minutes === undefined) {
    issues.push(`${where}: declares nothing; state stallAfterMinutes, or leave eventDelivery out`);
  } else if (typeof minutes !== "number" || !Number.isInteger(minutes)
    || minutes < PHIS_ADDON_EVENTS_STALL_MINUTES_MIN || minutes > PHIS_ADDON_EVENTS_STALL_MINUTES_MAX) {
    issues.push(`${where}.stallAfterMinutes: must be a whole number of minutes, ${PHIS_ADDON_EVENTS_STALL_MINUTES_MIN} to ${PHIS_ADDON_EVENTS_STALL_MINUTES_MAX}`);
  }
  return issues.length > 0
    ? { eventDelivery: undefined, issues }
    : { eventDelivery: record as PhisAddonEventDeliveryDescriptor, issues };
}

/**
 * One sentence of an occasion, with the parameters it takes in order.
 *
 * `%1`, `%2`, ... in `text` stand for the named parameters, the way Core's own templates are written,
 * so the sentence translates as one unit and the values are put in afterwards. A text parameter is
 * escaped where it lands; a path parameter arrives as a link on the Site's own public address.
 */
export type PhisAddonOccasionLine = {
  text: string;
  parameters?: string[];
};

/**
 * One kind of message this Add-on may ask Core to write to a person.
 *
 * Declared rather than composed at the call: the words are part of the manifest and therefore of the
 * digest, so what a Site can say in an Add-on's name is readable at install and cannot change under a
 * running Site. Core renders the lines through its own layout, salutation and translation, and adds
 * what the class owes -- which is why an Add-on cannot produce a mail without Core's frame.
 *
 * `class` is `asked-for` and nothing else this release: the person's own action is the reason for the
 * message (an order they placed, a request they made), no consent bit applies and no unsubscribe link
 * is offered. The sent class -- a message somebody decided to send to people who did not ask today --
 * is Core's own bulk case and is not declarable here until it is.
 */
export type PhisAddonOccasionDescriptor = {
  /** `^[a-z][a-z0-9-]{0,63}$`; the name a `notify` call and the outbox row carry. */
  name: string;
  class: "asked-for";
  description?: string;
  subject: PhisAddonOccasionLine;
  lines: PhisAddonOccasionLine[];
  /**
   * What a call must bring, by name. `text` is inserted as written; `path` is a Site-relative path
   * (`/shop/order/1234`) that Core turns into an absolute link on the Site's public address.
   */
  parameters: { name: string; type: "text" | "path" }[];
};

export type PhisAddonManifestV1 = {
  manifestVersion: typeof PHIS_ADDON_MANIFEST_VERSION;
  addonId: string;
  packageName: string;
  /**
   * The Add-on's display name, written in its `sourceLocale`: trimmed, 1 to `PHIS_ADDON_NAME_MAX_LENGTH`
   * characters. Required. Shown wherever people pick or see the Add-on (for example the "Role" column
   * of the grants page, or an Add-on id in a Table). It is not an identifier: `addonId` is. Core refuses
   * to install a manifest without it (`readPhisAddonName`).
   */
  name: string;
  packageVersion: string;
  serverAbi: string;
  capabilities: PhisAddonCapabilityDescriptor[];
  serviceProviders: PhisAddonServiceProviderDescriptor[];
  requiredCoreCapabilities: PhisCoreCapabilityId[];
  apiRoutes: PhisAddonApiRouteDescriptor[];
  hooks: PhisAddonHookDescriptor[];
  jobs: PhisAddonJobDescriptor[];
  /**
   * What an operator may tell this Add-on to do with `phis addon command`. Absent means nothing.
   *
   * Optional like every field added after this manifest version was in the wild.
   */
  commands?: PhisAddonCommandDescriptor[];
  /**
   * The events this Add-on wants delivered. Absent means none.
   *
   * Optional like every field added after this manifest version was in the wild. Declaring one is not
   * receiving it: an event reaches this Add-on only for a thread it holds a synced link to, so an
   * Add-on that declares them and links nothing is told nothing.
   */
  eventHandlers?: PhisAddonEventHandlerDescriptor[];
  /**
   * How Core judges the delivery of the events this Add-on handles (`PhisAddonEventDeliveryDescriptor`).
   * Absent: Core's defaults. Only beside `eventHandlers`.
   */
  eventDelivery?: PhisAddonEventDeliveryDescriptor;
  /**
   * The events this Add-on emits. Absent means none, and an emit of anything is refused.
   *
   * Optional like `eventHandlers`. Declaring an event is not delivering it: a row is written only for
   * an Add-on of the Site that declares a handler for the id, and none at all where nobody listens.
   */
  emits?: PhisAddonEmittedEventDescriptor[];
  /**
   * What an operator may configure. Absent means nothing is.
   *
   * Optional, like every field added after this manifest version was already in the wild. A required
   * addition would make an installed Add-on's stored manifest unreadable the moment Core is upgraded --
   * and its author had not forgotten anything, the field did not exist when they built it. The initial
   * fields may demand an explicit `null`, because no stored manifest predates them; later ones must
   * define what absence means and accept it.
   */
  settings?: PhisAddonSettingDescriptor[];
  /**
   * The secrets this Add-on reads. Absent means none, and `secrets.read` then refuses every name.
   *
   * Optional for the reason `settings` is: it arrived after the manifest version was in the wild.
   */
  secrets?: PhisAddonSecretDescriptor[];
  /**
   * The kinds of credential an operator may create instances of, per Site, at run time
   * (`PhisSecretsCapabilityV1.readInstance`): write-only fields behind Core, referenced by an opaque id the
   * Add-on keeps in its own rows. Absent means none. Declaring it requires `@phis/server/secrets:v1`.
   * `secrets` is untouched and stays for the static, operator-set names; a `secrets` name may not start
   * with `i.`. Strictly checked (`readPhisAddonSecretKinds`).
   *
   * Optional for the reason `settings` is: it arrived after the manifest version was in the wild.
   */
  secretKinds?: PhisAddonSecretKind[];
  /**
   * Kinds of other Add-ons this one reads instances of, once the Site's Admin grants a single instance
   * (`PhisAddonSecretKindFlag.Shareable` on the owner's kind). Absent means none. Declaring it requires
   * `@phis/server/secrets:v1`. Strictly checked (`readPhisAddonSecretUses`).
   */
  secretUses?: PhisAddonSecretUse[];
  /**
   * What this Add-on asks of the Site's CDN beyond reading public files: reading Private files
   * (`private`) and minting for a subject other than the acting user (`deliver.onBehalf`), each with the
   * reason the operator reads at install. Absent means neither: it reads public files and, if it requires
   * `cdn-deliver:v1`, mints for the acting user only. Strictly checked (`readPhisAddonCdnDescriptor`).
   *
   * Optional for the reason `settings` is: it arrived after the manifest version was in the wild.
   */
  cdn?: PhisAddonCdnDescriptor;
  /**
   * The levels this Add-on's ladder offers, as `PhisLadderLevels` flags (Member 1, Author 2, Editor 4,
   * Manager 8), Member always among them: exactly the levels its routes, commands, queries, slots and
   * Module pages ask for, plus Member. The ladder is keyed by `addonId`.
   *
   * Absent means no ladder at all: the Add-on asks for no level and declares no `duties`, nobody is granted
   * anything on it, and it does not appear where levels are granted. A level the ladder does not offer is
   * not granted; a grant of one it stopped offering counts as the highest offered level below it.
   * Strictly checked where present (`readPhisAddonLevels`).
   */
  levels?: number;
  /**
   * What each level the ladder offers lets a person do in this Add-on, one short plain sentence per level,
   * keyed by level name (`member`, `author`, `editor`, `manager`): the text beside a level where Teams and
   * people are granted it. Required exactly where `levels` is declared and holding exactly the levels it
   * offers, Member included; each text is non-empty and at most as long as a duty's description. Without
   * `levels` it is refused, and so is a key that is no level. Written in `sourceLocale`, which a manifest
   * declaring `levels` must state; Core translates it for the reader. Strictly checked
   * (`readPhisAddonLevelDescriptions`).
   */
  levelDescriptions?: PhisAddonLevelDescriptions;
  /**
   * The duties of this Add-on's ladder: at most five, each on a fixed bit 0 to 4. Absent means none.
   *
   * Duties belong to a ladder, so a manifest declaring them declares `levels` too. Duties are for what does
   * not fit on the ladder. A bit is frozen from the first grant -- grants store it -- so a duty that goes
   * away leaves its bit unused. Labels and descriptions are written in `sourceLocale`, which a manifest
   * declaring duties must state.
   *
   * Optional like every field added after the manifest version was in the wild. A stored manifest with
   * the former `roles` is refused rather than read: roles are gone, not renamed.
   */
  duties?: PhisAddonDutyDescriptor[];
  /**
   * The groups this Add-on needs. Absent means none.
   *
   * Optional like every field added after the manifest version was in the wild, and absent means the
   * Add-on asks for no group rather than that it forgot to say so.
   */
  groups?: PhisAddonGroupDescriptor[];
  /**
   * Whether this Add-on may create groups of its own while it runs, and who may cause it to.
   *
   * The declared list above is for the groups a Site always has -- one per Add-on, known when the
   * manifest was written. This is for the ones a Site produces as it runs: one per vendor, per team, per
   * tenant, whose number and names nobody knew in advance.
   *
   * It stays a declaration rather than a capability an Add-on simply has: the manifest is covered by a
   * digest the running code cannot rewrite, so the author states who may cause a group, and Core decides
   * whether the condition is met. Without it, "an Add-on may
   * make groups" would mean "an Add-on may make itself an authority container and fill it".
   *
   * What it may do is bounded by ownership either way: a group it creates carries its own id as the
   * provider, and every write here refuses a group carrying anybody else's.
   */
  groupWriter?: PhisAddonGroupWriterDescriptor;
  /**
   * The occasions this Add-on may write to a person about. Absent means none, and `notify` then has
   * nothing it could be asked for.
   *
   * Optional for the reason `settings` is: it arrived after the manifest version was in the wild.
   */
  occasions?: PhisAddonOccasionDescriptor[];
  /**
   * The topics this Add-on may tell its own staff about through `notices:v1`: per topic its severity, its
   * audience on the Add-on's own ladder (a level it offers, one of its duties, or the Admins) and its words.
   * Absent means none, and `raise` then has nothing it could be asked for. Declaring one requires
   * `@phis/server/notices:v1` and `sourceLocale`, in which the words are written. Strictly checked
   * (`readPhisAddonNotices`), at most `PHIS_ADDON_NOTICES_MAX` topics; covered by the manifest digest like
   * every field, so the audience cannot widen under a running Site.
   *
   * Optional for the reason `settings` is: it arrived after the manifest version was in the wild.
   */
  notices?: PhisAddonNoticeDescriptor[];
  /**
   * The products this package carries and supplies. Absent means none.
   *
   * Core registers them in the Site's product directory when the Add-on is enabled for the Site and on
   * every update, under the id `<addonId>:<key>`; a product the manifest no longer declares is withdrawn,
   * not removed. What the Add-on makes at runtime it registers through `products:v1`.
   *
   * Optional for the reason `settings` is: it arrived after the manifest version was in the wild.
   */
  products?: PhisAddonProductDescriptor[];
  /**
   * The language the texts this Add-on ships are written in, a locale key Core knows (`en`, `fr`, `pt-BR`):
   * the titles, summaries and descriptions of `products`, what it records through `translations:v1`
   * without naming a language (`@phis/contracts/products`, the source-language rule), and a billing
   * renderer's words (`PhisBillingRendererProbe.texts`), the descriptions of its `levelDescriptions`, the labels and descriptions of its `duties` and the words of its `notices`. An Add-on reads it from its package's
   * `phis.sourceLocale`, the language its Module half is written in; one without a Module half states it here.
   *
   * Required where the manifest declares `products`, `levels`, `duties` or `notices`, requires `translations:v1` or provides
   * `@phis/server/service/billing-renderer`, refused there when absent or not a locale Core knows; absent
   * elsewhere, where the Add-on ships no texts. It never stands
   * for what a person types on the Site through the Add-on's Forms: that is the Site's language, or the
   * one the Form states.
   *
   * Optional for the reason `settings` is: it arrived after the manifest version was in the wild.
   */
  sourceLocale?: string;
  /**
   * The Modules this package's other half contributes. Absent means it has no Module half.
   *
   * Each id is `<package name>/<module key>`, and the package name is this manifest's own -- one package
   * carries one product, so there is nothing to resolve. What the field adds is the one thing Core
   * cannot see from an artifact: whether a Module half exists at all. An Add-on that is only an Add-on,
   * like a storage provider, says nothing here and is complete on its own.
   *
   * It is what lets enabling an Add-on for a Site check that the Site actually has the other half. A
   * Site with the Add-on and not the Module has routes with no surface: nothing is broken, but an
   * operator who thinks they switched a feature on finds nothing.
   */
  modules?: string[];
  /**
   * What this Add-on takes as Media through its own Forms: the largest file in bytes, the kinds of file
   * (`PhiMediaKind` values), and the most Assets one multi-Asset field holds. Absent means no limit of the
   * Add-on's own beyond Core's.
   *
   * The Site UI applies it in the Media fields of the Add-on's Module (`media-asset`, `media-assets`):
   * a field's own `max` may be lower, never higher. The Add-on enforces it again where it stores a
   * value, since a Form is not the only way in. Core does not check an upload against it: an upload goes
   * into the Media library and is not addressed to an Add-on.
   */
  media?: PhiAddonMediaLimits;
  /**
   * What this Add-on reads of a person through `users:v1`: the fields at all, and those it reads without an
   * acting person (`background`), which the Site's admin grants per Site. Required with `users:v1`; a field
   * not listed is refused on every road. Optional for the reason `settings` is.
   */
  users?: PhisAddonUsersAccess;
  /**
   * What this Add-on reads of the Site's access records through `access-log:v1`: the optional fields beyond
   * the classes (`ipPrefix`, `visitorKey`, `userAgent`). The Site's admin grants them per Site; a field
   * not granted is `null` in every record. Required with `access-log:v1`, and part of the digest.
   */
  accessLog?: PhisAddonAccessLogAccess;
  /**
   * What this Add-on has visitors confirm an e-mail address for through `email-proof:v1`: the purposes, each
   * with what the operator is told and, if wanted, one sentence for the mail. Required with `email-proof:v1`.
   */
  emailProofs?: PhisAddonEmailProofDescriptor[];
  /**
   * What this Add-on learns about the client of a request (`PhisAddonRequestContext.client`): the fields it
   * asks for, without duplicates. Absent asks for none; `flags.GlobalPrivacyControl` arrives regardless. The
   * Site's admin sees the list, and the Site's privacy notice should name it.
   */
  requestContext?: readonly PhisClientField[];
  /**
   * What this Add-on does with billing documents (`billing:v1`): the kinds it issues (`issues`), which the
   * Site's operator sees before allowing it as a source, and the Add-ons that may issue documents for its
   * sales (`issuedBy`). Absent means it issues none and nobody issues for it; reading needs only the
   * capability. Optional for the reason `settings` is.
   */
  billing?: PhisAddonBillingDescriptor;
  /**
   * What this Add-on asks of payments it did not create (`payments:v1`): to observe the payments of the
   * profiles the Site's operator grants it (`observe`). Absent means it observes none; the payments it
   * creates as a consumer need no declaration. Optional for the reason `settings` is.
   */
  payments?: PhisAddonPaymentsDescriptor;
  /**
   * What this Add-on does with entitlements beyond reading and writing them (`entitlements:v1`): that it
   * delivers products it does not supply (`delivers`), which the Site's operator sees at install. Absent
   * means it reports delivery only for products it supplies. Optional for the reason `settings` is.
   */
  entitlements?: PhisAddonEntitlementsDescriptor;
  /**
   * The tables this Add-on owns, or null when it owns none.
   *
   * There is no list of migration steps beside it. The descriptor is the desired shape; what has been
   * applied is recorded in the database, and Core derives the difference.
   */
  schema: PhisAddonSchemaDescriptor | null;
  /**
   * The statements this Add-on may run against its own tables, or null when it runs none.
   *
   * Declared for the same reason the tables are: Core derives the SQL once, so what an installed
   * Add-on can do to its data is readable before it does it, and nothing is assembled per request.
   *
   * Optional for the reason `settings` is: it arrived after the manifest version was in the wild.
   */
  queries?: PhisAddonQueryCatalog | null;
  /** The version of `schema`, or 0 when there is none. */
  migrationVersion: number;
};

export type PhisAddonRequestContext = {
  addonId: string;
  requestId: string;
  /**
   * The request's method. `HEAD` is never declared on a route or hook: it reaches the `GET` one of the same
   * path, and the handler answers it as it answers `GET` -- status and headers -- without the side effects
   * of a `GET` (a count, a write). Core drops whatever body the answer has.
   */
  method: PhisAddonHttpMethod | "HEAD";
  url: string;
  headers: Headers;
  body: Uint8Array;
  path: string;
  pathParams: Readonly<Record<string, string>>;
  site:
    | {
        id: number;
        key: string;
        /**
         * Where this Site answers from, as the outside world reaches it.
         *
         * Core's own addresses are Site-relative, which is right for a page of that Site and useless in
         * anything that leaves it: a listing another Core fetches, a link in an email, a picture in a
         * feed. A handler cannot derive this -- a request carries the host it happened to arrive on, and
         * an internal one carries none at all -- so it is the Site's own record that says it.
         */
        publicBaseUrl: string;
        /**
         * The IANA zone this Site keeps its calendar in, as Core stores it: in its canonical spelling,
         * never empty, and `"UTC"` where the operator named none.
         *
         * For whatever an Add-on counts in days and periods -- sold per day, revenue per month, a period
         * that ends at midnight. A day is the Site's day, not the host's and not UTC's, and the host's
         * zone plays no part. Core offers no date functions in a declared query -- `now` is an instant,
         * and nothing turns one into a day -- so an Add-on that groups by day works the day out itself, in
         * this zone, and stores it beside the instant it belongs to.
         */
        timeZone: string;
        /**
         * The language the Site's own texts are written in, as Core keeps it (`sites.overrides.<siteKey>.sourceLocale`,
         * immutable): what a person on the Site types is in it unless they say otherwise. For a Form's
         * default ("Language of the texts") and for the texts an Add-on records for a person
         * (`translations:v1`'s `sourceLocale`), as the source-language rule of `@phis/contracts/products` says.
         */
        sourceLocale: string;
      }
    | null;
  actor:
    | {
        kind: "operator";
        id: string;
      }
    | {
        kind: "user";
        id: number;
      }
    | {
        kind: "internal";
        id: null;
      }
    | null;
  /**
   * The language the request is read in, as Core resolves it for its own reads: the `x-locale` a Site
   * sends for the page it draws, else the browser's `Accept-Language`, else English -- a locale key
   * (`de`, `pt-BR`). What a handler hands `products:v1` and `translations:v1` to answer a reader in their
   * language. Null where no reader stands behind the request: a command run as a member, which writes and
   * reads the texts as they were written.
   */
  locale: string | null;
  /**
   * The client of this request as Core verified it, limited to what the manifest asked for (`requestContext`):
   * address, User-Agent, platform, languages, plus flags. The verified address alone decides, never the
   * route's `auth`: an `internal` route a visitor reaches through the Site has their client. `null` where Core
   * verified none -- a command, `TRUST_PROXY=0`, a chain shorter than the hops claimed, a Site rendering a page,
   * which calls Core with its own User-Agent and no forwarding header -- because the headers are then not known
   * to be a visitor's. Present on routes and hooks alike; a hook a provider's server delivers directly carries
   * that server's data. The headers that speak of the client are removed from `headers`; this is the way to them.
   * Looked up per request, never stored by Core.
   */
  client: PhisAddonClient | null;
  /**
   * What Core hands this request, bound to the Site and actor above.
   *
   * Only what the manifest declared arrives. A capability is not fetched, looked up, or constructed by
   * the Add-on -- it is here or it is not, and it was already decided before the handler ran.
   */
  capabilities: PhisAddonCapabilities;
  signal: AbortSignal;
};

/**
 * A route's or a hook's handler. Its answer is any `Response`: status, headers and body are the handler's,
 * not only JSON -- an update feed as `application/rss+xml`, a file as a stream, a redirect to a signed
 * download address -- with the `Cache-Control`, `ETag` or `Content-Disposition` it states. Core passes it
 * on as it is and only adds `x-request-id`; a `HEAD` loses its body.
 */
export type PhisAddonHandler = (
  context: PhisAddonRequestContext,
) => Promise<Response> | Response;

/**
 * A service factory, as the runtime exports it.
 *
 * Core states the shape of `config` and `context` per service kind; the manifest's interface digest is
 * what makes that agreement checkable. The factory receives schema-validated profile configuration and
 * a restricted context, never a database handle or a general secret accessor.
 */
export type PhisAddonServiceFactory = (
  config: unknown,
  context: unknown,
) => unknown;

export type PhisAddonRuntimeV1 = {
  manifest: PhisAddonManifestV1;
  apiHandlers?: Readonly<Record<string, PhisAddonHandler>>;
  hookHandlers?: Readonly<Record<string, PhisAddonHandler>>;
  serviceFactories?: Readonly<Record<string, PhisAddonServiceFactory>>;
  jobHandlers?: Readonly<Record<string, PhisAddonJobHandler>>;
  commandHandlers?: Readonly<Record<string, PhisAddonCommandHandler>>;
  eventHandlers?: Readonly<Record<string, PhisAddonEventHandler>>;
};

export type PhisAddonRuntimeModuleV1 = {
  phisAddon: PhisAddonRuntimeV1;
};

/** Bit flags of an installed Add-on's entry (`PhisAddonBuildEntry.flags`, `PhisAddonDesiredStateEntry.flags`). */
export const PhisAddonInstallationFlag = {
  /** The Add-on may run. */
  Enabled: 1 << 0,
} as const;

export type PhisAddonBuildEntry = {
  /** `PhisAddonInstallationFlag`. */
  flags: number;
  manifestDigest: string;
  manifest: PhisAddonManifestV1;
  load: () => Promise<PhisAddonRuntimeModuleV1>;
};

export type PhisAddonBuildManifest = Readonly<
  Record<string, PhisAddonBuildEntry>
>;

/**
 * One installed Add-on, as the operator's desired state records it.
 *
 * The entry carries the descriptors as well as the digests. Code and description then travel together
 * as one per-instance unit, and the database is left to say only whether the Add-on may run. The two
 * digests bind the three apart: `manifestDigest` covers the descriptors below, `artifactDigest` covers
 * the file in the install root, and the loader refuses a file that no longer matches.
 */
export type PhisAddonDesiredStateEntry = {
  addonId: string;
  packageName: string;
  packageVersion: string;
  manifestDigest: string;
  /** SHA-256 of the installed artifact, and the cache key its load address carries. */
  artifactDigest: string;
  /** The validated descriptors, as read from the artifact at installation. */
  manifest: PhisAddonManifestV1;
  /** `PhisAddonInstallationFlag`. */
  flags: number;
};

export type PhisAddonDesiredState = {
  formatVersion: 1;
  addons: PhisAddonDesiredStateEntry[];
};

/* ------------------------------------------------------------------------------------------------ */
/* CDN descriptor                                                                                   */
/* ------------------------------------------------------------------------------------------------ */

/** The longest `reason` of a CDN declaration, in characters. */
export const PHIS_ADDON_CDN_REASON_MAX = 200;

/**
 * What an Add-on asks of the Site's CDN beyond reading public files (`PhisAddonManifestV1.cdn`). Declared,
 * as `entitlements.delivers` is, because the manifest is covered by the digest: what an installed Add-on
 * may reach is readable at install, with the reason the operator is shown.
 */
export type PhisAddonCdnDescriptor = {
  /**
   * Reads Private files (`PhisCdnQueryFlag.IncludePrivate`) and their grant counts. Requires `cdn:v1`;
   * `IncludePrivate` without it throws `forbidden`.
   */
  private?: { reason: string };
  /**
   * Mints for a subject other than the acting user's -- a licence route that proved who the person is
   * without a session. Requires `cdn-deliver:v1`. Minting for the acting user needs no declaration.
   */
  deliver?: { onBehalf?: { reason: string } };
};

const CDN_KEYS: readonly string[] = ["private", "deliver"];

function readCdnReason(value: unknown, where: string, issues: string[]) {
  if (!isSecretRecord(value)) {
    issues.push(`${where}: must be an object with reason`);
    return;
  }
  for (const name of Object.keys(value)) {
    if (name !== "reason") issues.push(`${where}: unknown property "${name}"`);
  }
  if (!secretText(value.reason, PHIS_ADDON_CDN_REASON_MAX)) {
    issues.push(`${where}.reason: must be a trimmed, non-empty text of at most ${PHIS_ADDON_CDN_REASON_MAX} characters (the line the operator reads at install)`);
  }
}

/**
 * Reads a manifest's `cdn` strictly: not an object, an unknown property, a `reason` that is empty,
 * untrimmed or longer than `PHIS_ADDON_CDN_REASON_MAX`, `deliver.onBehalf` without a reason, or a
 * descriptor that declares nothing. Absent is no declaration and no issue. That the manifest requires the
 * capabilities the declarations belong to is judged where the whole manifest is
 * (`validatePhisAddonManifestAccess`). `cdn` is undefined whenever there is an issue.
 */
export function readPhisAddonCdnDescriptor(
  value: unknown,
  where = "cdn",
): { cdn: PhisAddonCdnDescriptor | undefined; issues: string[] } {
  if (value === undefined) return { cdn: undefined, issues: [] };
  if (!isSecretRecord(value)) return { cdn: undefined, issues: [`${where}: must be an object with private and/or deliver`] };
  const issues: string[] = [];
  for (const name of Object.keys(value)) {
    if (!CDN_KEYS.includes(name)) issues.push(`${where}: unknown property "${name}"`);
  }
  if (value.private === undefined && value.deliver === undefined) {
    issues.push(`${where}: declares nothing; state private or deliver, or leave cdn out`);
  }
  if (value.private !== undefined) readCdnReason(value.private, `${where}.private`, issues);
  if (value.deliver !== undefined) {
    if (!isSecretRecord(value.deliver)) {
      issues.push(`${where}.deliver: must be an object, with onBehalf where it mints for another subject`);
    } else {
      for (const name of Object.keys(value.deliver)) {
        if (name !== "onBehalf") issues.push(`${where}.deliver: unknown property "${name}"`);
      }
      if (value.deliver.onBehalf !== undefined) readCdnReason(value.deliver.onBehalf, `${where}.deliver.onBehalf`, issues);
    }
  }
  return issues.length > 0 ? { cdn: undefined, issues } : { cdn: value as PhisAddonCdnDescriptor, issues };
}

/*
 * A Site Admin asking the operator for an Add-on (`/api/site/admin/addon-requests`).
 */

/** Bits of `phis.site_addon_requests.flags`; none set: open. */
export const PhisSiteAddonRequestFlag = { Fulfilled: 1 << 0, Declined: 1 << 1, Withdrawn: 1 << 2 } as const;

export const PHIS_SITE_ADDON_REQUEST_NOTE_MAX = 500;

export type PhisSiteAddonRequestView = {
  id: string;
  addonId: string;
  /** `null` where the Add-on is not installed, so nothing names it yet. */
  name: string | null;
  note: string;
  answer: string | null;
  requestedBy: { userId: number; name: string } | null;
  createdAt: string;
  closedAt: string | null;
  /** `PhisSiteAddonRequestFlag`. */
  flags: number;
};

/** What `GET /api/site/admin/addon-requests` answers. */
export type PhisSiteAddonRequestListAnswer = { requests: readonly PhisSiteAddonRequestView[] };

/** What `POST /api/site/admin/addon-requests` takes; it answers the `PhisSiteAddonRequestView` it made. */
export type PhisSiteAddonRequestInput = {
  /** Need not be installed. */
  addonId: string;
  /** At most `PHIS_SITE_ADDON_REQUEST_NOTE_MAX` characters. */
  note?: string;
};

/** The `code` of a refused request or withdrawal. */
export type PhisSiteAddonRequestErrorCode =
  /** 409: an open request for the Add-on stands. */
  | "already_requested"
  /** 409: the Site has the Add-on. */
  | "already_enabled"
  /** 409, withdrawing: it is answered or withdrawn already. */
  | "closed"
  /** 429: the Site holds as many open requests as it may; one has to be withdrawn first. */
  | "too_many_open"
  /** 429: the Site made as many requests within a day as it may. */
  | "too_many_today";

/*
 * Running an Add-on's commands as oneself (`/api/site/addons/{scope}/{name}/commands`).
 */

/** One command as the person asking sees it. */
export type PhisSiteAddonCommandView = Pick<PhisAddonCommandDescriptor, "id" | "description" | "input" | "area"> & {
  /** Whether this person enters its Area and holds what it requires. */
  permitted: boolean;
};

/** What `GET .../commands` answers. */
export type PhisSiteAddonCommandListAnswer = { commands: readonly PhisSiteAddonCommandView[] };

/** What `POST .../commands/{commandId}` takes, at most 1 MiB; `null` for a command that takes none. */
export type PhisSiteAddonCommandInput = { input: unknown };

/**
 * What a command that ran answers: 200, or 422 where the Add-on refused the input (`ok: false`). `actor` is the
 * person it ran as.
 */
export type PhisSiteAddonCommandAnswer = {
  addonId: string;
  commandId: string;
  siteKey: string;
  actor: { id: number; email: string };
  runId: string;
} & (
  | { ok: true; result: unknown }
  | { ok: false; error: string }
);

/** The `code` of a 409: why the command did not run for this person. A 409 without one is not about the person. */
export type PhisSiteAddonCommandErrorCode =
  /** They do not enter the command's Area. */
  | "area_not_entered"
  /** They lack the level or duty it requires. */
  | "requires_not_held";
