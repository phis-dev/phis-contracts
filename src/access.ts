/**
 * The authorization vocabulary phi-server and the site UI share.
 *
 * Two processes decide the same question. phi-server decides it in its guards, its Add-on capabilities
 * and its API routes; the site decides it while rendering -- per navigation entry, per tree node, per
 * menu item, and in the browser, where phi-server is not reachable without a round trip. Neither can
 * defer to the other, so both evaluate, and the only way both can agree is that both compile the same
 * source.
 *
 * They did not agree before this file existed. `flags: -1` on a stored claim admitted everything on the
 * server and nothing in the UI, because one side normalised the value and the other did not. Nothing was
 * wrong with either copy on its own, which is exactly why it went unnoticed.
 *
 * What belongs here is what two ends of one agreement must both know. Not what both happen to use.
 */

import {
  PhiGroupMembershipFlags,
  readPhiGroupMembershipLevel,
  type PhiGroupMembershipFlagValue,
} from "./site-groups.js";

export const PHI_CORE_ROLE_PROVIDER_ID = "@phis/server/core" as const;

/**
 * The Site roles Core itself grants, as bit flags.
 *
 * Flags rather than names, because these are Core's own and finite, they are stored on a membership row,
 * and a viewer is checked against several at once. They are separate roles, not rungs of a ladder: each
 * one opens the Areas the registry in `/cms` says it opens (`PHI_CMS_AREAS`) and is, inside Core, the
 * right itself. What a person may do inside an Add-on is a level and duties on that Add-on's ladder
 * (`PhiViewerLevelClaim`), never one of these bits.
 */
export const PhiBaseRole = {
  Admin: 1 << 0,
  Builder: 1 << 1,
  Publisher: 1 << 2,
  Author: 1 << 3,
  Maintainer: 1 << 4,
  Supporter: 1 << 5,
  Accountant: 1 << 6,
  /**
   * Works here, and needs nothing else.
   *
   * It grants no capability at all, which is what it is for: being Staff decides who may be written to
   * and who may open a thread with a colleague, and until this bit existed the only way to say it was to
   * hand out a role that also grants something -- a maintainer bit to somebody who never touches a log.
   *
   * Staff is whoever holds *any* Core role, so every role above implies it and this is the one to give
   * somebody who holds none of them. A level on an Add-on's ladder never makes anybody Staff: it says
   * what a person may do inside that Add-on, which is how somebody outside the company can hold one and
   * remain outside it. The Admin and a Maintainer may set it on an existing account; saving an account's
   * roles keeps it like every other bit, because it is one of the options below.
   */
  Staff: 1 << 7,
} as const;

export type PhiBaseRoleFlag = (typeof PhiBaseRole)[keyof typeof PhiBaseRole];

/**
 * Every Core role, once, in the order an administration surface offers them, with its English source
 * label (translated by the Site's catalogue like every other label) and the word the CLI and an API name it by.
 *
 * The one list both sides offer and save from. Staff is among them: a list that left it out made saving
 * an account's roles clear the bit.
 */
export const PHI_BASE_ROLE_OPTIONS = [
  { label: "Admin", value: "admin", flag: PhiBaseRole.Admin },
  { label: "Maintainer", value: "maintainer", flag: PhiBaseRole.Maintainer },
  { label: "Builder", value: "builder", flag: PhiBaseRole.Builder },
  { label: "Author", value: "author", flag: PhiBaseRole.Author },
  { label: "Publisher", value: "publisher", flag: PhiBaseRole.Publisher },
  { label: "Supporter", value: "supporter", flag: PhiBaseRole.Supporter },
  { label: "Accountant", value: "accountant", flag: PhiBaseRole.Accountant },
  { label: "Staff", value: "staff", flag: PhiBaseRole.Staff },
] as const satisfies ReadonlyArray<{ label: string; value: string; flag: PhiBaseRoleFlag }>;

export type PhiBaseRoleKey = (typeof PHI_BASE_ROLE_OPTIONS)[number]["value"];

/** Every bit `PhiBaseRole` names. A stored value with any other bit is not a set of Core roles. */
export const PHI_BASE_ROLE_MASK = PHI_BASE_ROLE_OPTIONS.reduce((mask, option) => mask | option.flag, 0);

/**
 * The Core roles a Team may carry for its members: every role but Admin, Maintainer and Staff. Admin and
 * Maintainer are only ever an account's own; Staff says nothing on a Team, because every member of a Team
 * is Staff already (joining one makes the account Staff). Granted to a Team by the Admin alone, and held
 * by every member of it whatever their level in the Team.
 */
export const PHI_TEAM_GRANTABLE_ROLE_MASK =
  PHI_BASE_ROLE_MASK & ~(PhiBaseRole.Admin | PhiBaseRole.Maintainer | PhiBaseRole.Staff);

/**
 * Whether a set of Core role flags holds Admin together with any other Core role (Staff included). A Site
 * Admin holds no other Core role -- Admin passes every role check already -- so no write of a person's own
 * Core roles may store such a set: Core refuses it (`admin_exclusive`), nothing normalises it.
 */
export function isPhiAdminExclusiveViolation(flags: unknown): boolean {
  return (
    typeof flags === "number" &&
    Number.isInteger(flags) &&
    (flags & PhiBaseRole.Admin) !== 0 &&
    (flags & PHI_BASE_ROLE_MASK & ~PhiBaseRole.Admin) !== 0
  );
}

/** Whether a set of Core role flags makes somebody Staff: any Core role does. */
export function isPhiStaffRoleFlags(flags: unknown): boolean {
  return typeof flags === "number" && Number.isInteger(flags) && flags > 0 && (flags & PHI_BASE_ROLE_MASK) !== 0;
}

/**
 * What a stored email address says about itself, as bit flags.
 *
 * `user_emails` holds several addresses per account and marks one of them primary. That mark is a flag
 * rather than its own column because the schema keeps every other such answer in `flags`, and a lone
 * boolean is the one place a reader has to remember an exception.
 *
 * The position is fixed from the first row, and here more strictly than elsewhere: the unique index that
 * enforces "one primary address per account" is partial on this very bit. Move the bit and the index
 * silently guards a different question.
 */
export const PhiUserEmailFlag = {
  Primary: 1 << 0,
} as const;

/**
 * Where a stored email address came from.
 *
 * The question this answers is asked after the fact and cannot be reconstructed: did this person type
 * their address themselves, did an administrator set it, or did an identity provider hand it over? An
 * account that can be created from a command line makes that difference worth keeping.
 *
 * Numbers rather than free text, because the set is Core's and a string column accepts every typo as a
 * new source. Below 20 are Core's own origins; from 20 upward are named providers, and they are named
 * rather than left to the Add-on that connects them: the Add-on may be replaced, Google will not be.
 * A provider without a number is `Provider`, and which one it was stands in `user_auth_identities`.
 *
 * There is deliberately no `unknown`. Every writer knows why it writes, and a zero default would let
 * the one that does not pass unnoticed.
 */
export const PhiUserEmailSource = {
  Operator: 1,
  Admin: 2,
  Registration: 3,
  Self: 4,
  Directory: 5,
  Provider: 9,
  Google: 20,
  Apple: 21,
  Microsoft: 22,
  GitHub: 23,
} as const;

export type PhiUserEmailSourceValue =
  (typeof PhiUserEmailSource)[keyof typeof PhiUserEmailSource];

/**
 * Which source a login provider's key stands for.
 *
 * The mapping lives here because the numbers do: it is this file that says 20 means Google. A key with
 * no number of its own is `Provider` rather than a guess, and `user_auth_identities` keeps the detail.
 */
export function phiUserEmailSourceForProvider(providerKey: string): PhiUserEmailSourceValue {
  switch (providerKey.trim().toLowerCase()) {
    case "google":
      return PhiUserEmailSource.Google;
    case "apple":
      return PhiUserEmailSource.Apple;
    case "microsoft":
      return PhiUserEmailSource.Microsoft;
    case "github":
      return PhiUserEmailSource.GitHub;
    default:
      return PhiUserEmailSource.Provider;
  }
}

export type PhiRoleProviderId = `@${string}/${string}`;
export type PhiGroupProviderId = `@${string}/${string}`;

export type PhiViewerRoleClaim = {
  providerId: PhiRoleProviderId;
  flags: number;
};

export type PhiViewerGroupClaim = {
  providerId: PhiGroupProviderId;
  key: string;
  flags: number;
};

/**
 * The key of a ladder: whose levels and duties a grant, a claim, a policy or a condition speaks of.
 *
 * Provider-neutral on purpose. An Add-on's ladder is keyed by its id (`@phis/shop`); a ladder Core may
 * one day keep for one of its own functions is keyed under Core's provider with a qualifier
 * (`@phis/server/core:accounting`). Nothing in a shape that carries a ladder ties it to an Add-on, so a
 * later Core ladder is added without changing one of them. The qualifier is lower-case letters, digits
 * and hyphens after a single colon.
 */
export type PhiLadderKey = `@${string}/${string}`;

const LADDER_KEY_PATTERN = /^@[^/:\s]+\/[^/:\s]+(?:\/[^/:\s]+)*(?::[a-z][a-z0-9-]{0,63})?$/u;

/** Whether a value is a ladder key: a provider id, optionally with a `:qualifier`. */
export function isPhiLadderKey(value: unknown): value is PhiLadderKey {
  return typeof value === "string" && value.length <= 214 && LADDER_KEY_PATTERN.test(value);
}

/**
 * Every duty bit a ladder can have: five, bits 0 to 4 (`PHIS_ADDON_DUTIES_MAX` in `/levels`).
 *
 * A Manager on a ladder holds all of them, and so does the Site's Admin on every ladder -- the two rules
 * the evaluators below apply, so no grant has to spell them out.
 */
export const PHI_LADDER_DUTY_MASK = 0b11111;

/**
 * What this viewer holds on one ladder, as Core computed it from their own grant and their Teams'.
 *
 * `level` is a `PhiGroupMembershipFlags` value (Member 1, Author 3, Editor 7, Manager 15) -- every grant
 * carries at least Member, so a viewer with a claim can read; `duties` is a mask of duty bits
 * (`1 << bit`). Both are the effective answer -- the maximum over the personal grant and every Team,
 * each counted as the highest level the ladder offers not above it (`phisEffectiveLadderLevel` in
 * `/levels`) -- so a reader compares and never combines. The Admin rule and the Manager rule are not folded in: the
 * evaluators below apply them, for every ladder alike.
 */
export type PhiViewerLevelClaim = {
  ladder: PhiLadderKey;
  level: number;
  duties: number;
};

export type PhiViewerAccessPolicy =
  | { access: "anyone" }
  | { access: "anonymous" }
  | { access: "authenticated" }
  | {
      access: "roles";
      providerId: PhiRoleProviderId;
      allowedRoleFlags: number;
    }
  | {
      access: "groups";
      providerId: PhiGroupProviderId;
      allowedGroupKeys: readonly string[];
    }
  | {
      /**
       * A level, or a duty, on one ladder: passes for a viewer whose level is at least `minLevel`, or who
       * holds any duty in `duties`. At least one of the two is stated. The Admin passes, as everywhere.
       */
      access: "levels";
      ladder: PhiLadderKey;
      minLevel?: PhiGroupMembershipFlagValue;
      /** A mask of duty bits (`1 << bit`), any one of which admits. */
      duties?: number;
    };

/**
 * The least a viewer has to be for a policy to be decided about them.
 *
 * Deliberately smaller than either side's own viewer. phi-server carries `authenticated: boolean` and
 * the UI carries an `access` that also drives rendering; making one of those shapes the shared one would
 * have pushed a foreign concern into the other package. Each side keeps its own and passes a projection.
 */
export type PhiAccessSubject = {
  authenticated: boolean;
  roleClaims?: readonly PhiViewerRoleClaim[];
  groupClaims?: readonly PhiViewerGroupClaim[];
  /** Absent means none are known here, not that none are held: a `levels` policy then denies. */
  levelClaims?: readonly PhiViewerLevelClaim[];
};

/**
 * Flags as they may be trusted.
 *
 * A stored claim is data, and data can be wrong. A negative value passes a bitwise test against every
 * mask there is, so reading it as written turns one bad row into every permission. Anything that is not
 * a non-negative integer is read as no flags at all.
 */
function readRoleFlags(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}

export function getPhiViewerRoleFlags(
  subject: Pick<PhiAccessSubject, "roleClaims">,
  providerId: PhiRoleProviderId,
) {
  return readRoleFlags(subject.roleClaims?.find((claim) => claim.providerId === providerId)?.flags);
}

export function hasProviderRole(
  subject: Pick<PhiAccessSubject, "roleClaims">,
  providerId: PhiRoleProviderId,
  roleFlag: number,
) {
  const wanted = readRoleFlags(roleFlag);
  return wanted !== 0 && (getPhiViewerRoleFlags(subject, providerId) & wanted) !== 0;
}

export function hasPhiBaseRole(
  subject: Pick<PhiAccessSubject, "roleClaims">,
  roleFlag: number,
) {
  return hasProviderRole(subject, PHI_CORE_ROLE_PROVIDER_ID, roleFlag);
}

export function hasProviderGroup(
  subject: Pick<PhiAccessSubject, "groupClaims">,
  providerId: PhiGroupProviderId,
  groupKey: string,
) {
  return subject.groupClaims?.some(
    (claim) => claim.providerId === providerId && claim.key === groupKey,
  ) === true;
}

function readDutyMask(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value & PHI_LADDER_DUTY_MASK : 0;
}

/**
 * The level this subject holds on one ladder, as a `PhiGroupMembershipFlags` value, or 0 for none.
 *
 * The Admin holds Manager on every ladder; this is where that rule lives, once, for Core's ladders and
 * every Add-on's alike. A stored level that is not one of the four reads as none.
 */
export function getPhiViewerLevel(
  subject: Pick<PhiAccessSubject, "roleClaims" | "levelClaims">,
  ladder: PhiLadderKey,
): number {
  if (hasPhiBaseRole(subject, PhiBaseRole.Admin)) {
    return PhiGroupMembershipFlags.Manager;
  }
  const claim = subject.levelClaims?.find((entry) => entry.ladder === ladder);
  return readPhiGroupMembershipLevel(claim?.level) ?? 0;
}

/**
 * The duty bits this subject holds on one ladder, as a mask.
 *
 * A Manager of the ladder holds every duty, and the Admin every duty of every ladder.
 */
export function getPhiViewerDuties(
  subject: Pick<PhiAccessSubject, "roleClaims" | "levelClaims">,
  ladder: PhiLadderKey,
): number {
  if (getPhiViewerLevel(subject, ladder) >= PhiGroupMembershipFlags.Manager) {
    return PHI_LADDER_DUTY_MASK;
  }
  return readDutyMask(subject.levelClaims?.find((entry) => entry.ladder === ladder)?.duties);
}

/** Whether this subject stands at least at `minLevel` (a `PhiGroupMembershipFlags` value) on a ladder. */
export function hasPhiLevel(
  subject: Pick<PhiAccessSubject, "roleClaims" | "levelClaims">,
  ladder: PhiLadderKey,
  minLevel: number,
): boolean {
  const wanted = readPhiGroupMembershipLevel(minLevel);
  return wanted !== null && getPhiViewerLevel(subject, ladder) >= wanted;
}

/** Whether this subject holds one duty (its bit, 0 to 4) on a ladder. */
export function hasPhiDuty(
  subject: Pick<PhiAccessSubject, "roleClaims" | "levelClaims">,
  ladder: PhiLadderKey,
  duty: number,
): boolean {
  return Number.isInteger(duty) && duty >= 0 && duty <= 4 &&
    (getPhiViewerDuties(subject, ladder) & (1 << duty)) !== 0;
}

/**
 * Whether this subject may reach something guarded by this policy.
 *
 * A missing policy is `anyone`: a surface that states no requirement has none. Site Admin passes
 * everything, which is the one shortcut in here and the reason a locked-out Site can always be reopened.
 */
export function canPhiAccessSubjectReach(
  subject: PhiAccessSubject,
  policy: PhiViewerAccessPolicy | null | undefined,
) {
  const resolved = policy ?? { access: "anyone" as const };
  if (resolved.access === "anyone") {
    return true;
  }
  if (resolved.access === "anonymous") {
    return !subject.authenticated;
  }
  if (!subject.authenticated) {
    return false;
  }
  if (resolved.access === "authenticated") {
    return true;
  }
  if (hasPhiBaseRole(subject, PhiBaseRole.Admin)) {
    return true;
  }
  if (resolved.access === "groups") {
    return resolved.allowedGroupKeys.some((key) =>
      hasProviderGroup(subject, resolved.providerId, key),
    );
  }
  if (resolved.access === "levels") {
    return (resolved.minLevel !== undefined && hasPhiLevel(subject, resolved.ladder, resolved.minLevel)) ||
      (resolved.duties !== undefined && (getPhiViewerDuties(subject, resolved.ladder) & resolved.duties) !== 0);
  }
  return resolved.allowedRoleFlags > 0 &&
    (getPhiViewerRoleFlags(subject, resolved.providerId) & resolved.allowedRoleFlags) !== 0;
}

/**
 * Whether a policy names a provider its owner is allowed to name.
 *
 * A Module may gate on its own Add-on's ladder and on Core's roles and ladders, and not on a stranger's
 * -- otherwise one package could make its surface depend on another's vocabulary, which nobody would be
 * responsible for keeping stable. A Core ladder is one keyed under Core's provider
 * (`@phis/server/core:<qualifier>`).
 */
export function isPhiAccessPolicyProviderOwned(
  policy: PhiViewerAccessPolicy,
  ownerProviderId?: PhiRoleProviderId | null,
) {
  if (policy.access === "levels") {
    return policy.ladder.startsWith(`${PHI_CORE_ROLE_PROVIDER_ID}:`) ||
      (ownerProviderId != null && policy.ladder === ownerProviderId);
  }
  return (
    policy.access !== "roles" &&
    policy.access !== "groups"
  ) ||
    policy.providerId === PHI_CORE_ROLE_PROVIDER_ID ||
    (ownerProviderId != null && policy.providerId === ownerProviderId);
}

const PROVIDER_ID_PATTERN = /^@[^/]+\/[^/]+(?:\/[^/]+)*$/;
const GROUP_KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,159}$/u;

/** Whether a value is a provider id: `@scope/name`, with further segments allowed. */
export function isPhiProviderId(value: unknown): value is `@${string}/${string}` {
  return typeof value === "string" && PROVIDER_ID_PATTERN.test(value);
}

/** Whether a value is a Site group key, as `phis.site_groups.key` accepts it. */
export function isPhiSiteGroupKey(value: unknown): value is string {
  return typeof value === "string" && GROUP_KEY_PATTERN.test(value);
}
/**
 * Reads a stored descriptor back into a policy, or null.
 *
 * Whatever does not read as a policy is refused rather than repaired: a half-understood requirement
 * would decide what somebody is shown, and guessing at it is how a stricter rule quietly becomes a
 * looser one. That includes `addon-roles`, the kind Add-on roles were gated by before ladders replaced
 * them: it reads as null, and a caller keeps treating null as the closed door it already is, never as
 * `anyone`. A stored one is swept by hand, not translated here.
 */
export function readPhiViewerAccessPolicy(value: unknown): PhiViewerAccessPolicy | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (
    record.access === "anyone" ||
    record.access === "anonymous" ||
    record.access === "authenticated"
  ) {
    return { access: record.access };
  }
  if (record.access === "levels") {
    return readLevelsPolicy(record);
  }
  if (typeof record.providerId !== "string" || !PROVIDER_ID_PATTERN.test(record.providerId)) {
    return null;
  }
  const providerId = record.providerId as PhiRoleProviderId;

  if (
    record.access === "roles" &&
    typeof record.allowedRoleFlags === "number" &&
    Number.isInteger(record.allowedRoleFlags) &&
    record.allowedRoleFlags > 0
  ) {
    return { access: "roles", providerId, allowedRoleFlags: record.allowedRoleFlags };
  }
  if (
    record.access === "groups" &&
    Array.isArray(record.allowedGroupKeys) &&
    record.allowedGroupKeys.length > 0 &&
    record.allowedGroupKeys.every((key) => typeof key === "string" && GROUP_KEY_PATTERN.test(key))
  ) {
    return {
      access: "groups",
      providerId,
      allowedGroupKeys: [...new Set(record.allowedGroupKeys as string[])],
    };
  }
  return null;
}

const LEVELS_POLICY_FIELDS: readonly string[] = ["access", "ladder", "minLevel", "duties"];

function readLevelsPolicy(record: Record<string, unknown>): PhiViewerAccessPolicy | null {
  if (Object.keys(record).some((name) => !LEVELS_POLICY_FIELDS.includes(name))) return null;
  if (!isPhiLadderKey(record.ladder)) return null;
  const minLevel = record.minLevel === undefined ? undefined : readPhiGroupMembershipLevel(record.minLevel);
  if (minLevel === null || (minLevel !== undefined && minLevel !== record.minLevel)) return null;
  const duties = record.duties;
  if (
    duties !== undefined &&
    (typeof duties !== "number" || !Number.isInteger(duties) || duties <= 0 || (duties & ~PHI_LADDER_DUTY_MASK) !== 0)
  ) {
    return null;
  }
  if (minLevel === undefined && duties === undefined) return null;
  return {
    access: "levels",
    ladder: record.ladder,
    ...(minLevel !== undefined ? { minLevel } : {}),
    ...(duties !== undefined ? { duties: duties as number } : {}),
  };
}
