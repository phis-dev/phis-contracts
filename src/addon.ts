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
import type { PhisAddonUsersAccess } from "./users.js";
import type { PhisAddonBillingDescriptor } from "./billing.js";
import type { PhisAddonPaymentsDescriptor } from "./payments.js";
import type { PhisAddonEntitlementsDescriptor } from "./entitlements.js";
import type { PhisAddonProductDescriptor } from "./products.js";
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
 * `internal`: the Site's own door (`/api/addons`), with nobody signed in behind it -- a guest buying.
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
 * `internal` and `operator` routes have no Area and ask nothing: nobody of the Site is acting.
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
  deliveryIdHeader?: string;
};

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
 */
export type PhisAddonSettingDescriptor = {
  name: string;
  type: "text" | "integer" | "boolean";
  /** Shown by the CLI when it lists what an Add-on can be configured with. */
  description?: string;
  /** Answered when the operator has set nothing. Absent means the Add-on must handle null. */
  default?: string | number | boolean;
};

/**
 * One declared setting as `GET /api/site/addons/{scope}/{name}/settings` answers it: the descriptor with what the
 * Site has now. `value` is the stored value, else the declared default, else null; `required` marks a setting
 * without a default, which keeps the Add-on from being ready until it is answered. `description` and
 * `default` are as declared (the Add-on's source language), null where none.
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
} as const;

/**
 * Who may cause this Add-on to create a group or change who is in one.
 *
 * A requirement like a route's, asked of the acting person; the Admin always meets it, so a badly declared
 * condition never locks a Site out of its own groups. What it may create is bounded by kind
 * (`groups:v1`): a Company or a Project, never a Team.
 */
export type PhisAddonGroupWriterDescriptor = {
  requires: PhisLevelRequirement;
};

/**
 * A group this Add-on needs on every Site that runs it.
 *
 * Groups are Core's vocabulary about shared rows, so an Add-on cannot invent one at runtime and cannot
 * put anybody in it -- the groups capability reads and grants nothing. What it can do is say which ones
 * it needs, and Core creates them per Site when the Site asks for the Add-on. Who is in them stays with
 * whoever administers the Site, which is the point: a package should not be able to hand out standing.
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
   * renderer's words (`PhisBillingRendererProbe.texts`), the descriptions of its `levelDescriptions` and the labels and descriptions of its `duties`. An Add-on reads it from its package's
   * `phis.sourceLocale`, the language its Module half is written in; one without a Module half states it here.
   *
   * Required where the manifest declares `products`, `levels` or `duties`, requires `translations:v1` or provides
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
   * address, User-Agent, platform, languages, plus flags. `null` where Core verified no client address (a command, an internal or
   * operator call, `TRUST_PROXY=0`, a chain shorter than the hops claimed): the headers are then not known to
   * be a visitor's -- a Site rendering a page calls Core with its own User-Agent. Present on routes and hooks
   * alike. The headers that speak of the client are removed from `headers`; this is the way to them.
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
