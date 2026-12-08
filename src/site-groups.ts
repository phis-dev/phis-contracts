/**
 * The membership ladder of a Site group, as both ends must count it.
 *
 * These numbers cross the wire. A membership row is written by `PATCH .../members/<userId>` carrying
 * `membershipFlags` as an integer, and the administration surface offers the levels to choose from, so
 * the site UI does arithmetic on the same bits phis stores. (The Add-on boundary is the other case:
 * there a level crosses by name, as `PHIS_GROUP_LEVELS`, because an Add-on has no reason to
 * know the bits at all.)
 *
 * They were declared on both sides and had drifted, which cost a level. phis counts four --
 * `GROUPS_AND_STORAGE.md` enforces `Manager => Editor => Author => Member` -- and the UI counted
 * three, calling `1|2` a Contributor and `1|2|4` a Manager. So the UI's Manager was phis's Editor:
 * granting it left out the bit that administers membership and deletes what others made, and the
 * viewer was shown a level they did not have. An actual Manager, at `1|2|4|8`, the UI could not name.
 *
 * The levels are cumulative, and that is the point of the ordering rather than an implementation
 * detail: "may edit only their own" is a narrowing of "may edit", so an Author sits below an Editor
 * on one ladder rather than beside them on another.
 */

export const PhiGroupMembershipFlags = {
  /** Reads what the group holds. */
  Member: 1,
  /** Creates, and may edit and delete what they created. */
  Author: 1 | 2,
  /** Reaches what others created. */
  Editor: 1 | 2 | 4,
  /** Deletes what anyone created, and administers the group's membership. */
  Manager: 1 | 2 | 4 | 8,
} as const;

export type PhiGroupMembershipFlagValue =
  (typeof PhiGroupMembershipFlags)[keyof typeof PhiGroupMembershipFlags];

/** Ascending, so a selector offers them in the order they widen. */
export const PHI_GROUP_MEMBERSHIP_LEVELS = [
  PhiGroupMembershipFlags.Member,
  PhiGroupMembershipFlags.Author,
  PhiGroupMembershipFlags.Editor,
  PhiGroupMembershipFlags.Manager,
] as const;

/**
 * The level a stored value amounts to, highest bit first, or `null` if it is not one.
 *
 * Reading downwards is what makes an unknown higher bit fail closed rather than round up.
 */
export function readPhiGroupMembershipLevel(value: unknown): PhiGroupMembershipFlagValue | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) return null;
  if (value > PhiGroupMembershipFlags.Manager) return null;
  if ((value & 8) !== 0) return PhiGroupMembershipFlags.Manager;
  if ((value & 4) !== 0) return PhiGroupMembershipFlags.Editor;
  if ((value & 2) !== 0) return PhiGroupMembershipFlags.Author;
  return PhiGroupMembershipFlags.Member;
}

/**
 * What a Site group is, fixed when it is made.
 *
 * A number rather than a flag, because a group is exactly one of these and never two: a Team is staff
 * working together, a Company is an outside organisation (a customer firm, a vendor), a Project is work
 * that people from either side share. Stored as `site_groups.kind`, set by whoever creates the group and
 * never changed afterwards -- there is no route that rewrites it, because what a group may carry depends
 * on it.
 *
 * Only a Team carries rights: Core roles and ladder levels granted to a Team reach its members
 * (`PhiTeamGrants` in `/levels`). A Company or a Project never does; its level reaches the rows that
 * belong to it and nothing else. The database holds no list of allowed values -- Core checks the number
 * when a group is created -- so a value this release does not name can exist in a row written by a later
 * one, and it reads as a kind that carries nothing (`readPhiSiteGroupKind` answers null).
 *
 * Who creates which: a Team only the Site's Admin and Maintainer; a Company also an Add-on
 * (`groups:v1`); a Project also an Add-on and the Manager of a Team or a Project.
 */
export const PhiSiteGroupKind = {
  Team: 1,
  Company: 2,
  Project: 3,
} as const;

export type PhiSiteGroupKindValue = (typeof PhiSiteGroupKind)[keyof typeof PhiSiteGroupKind];

/** The kinds in the order a selector offers them, with their English source labels. */
export const PHI_SITE_GROUP_KIND_OPTIONS = [
  { value: PhiSiteGroupKind.Team, label: "Team" },
  { value: PhiSiteGroupKind.Company, label: "Company" },
  { value: PhiSiteGroupKind.Project, label: "Project" },
] as const satisfies ReadonlyArray<{ value: PhiSiteGroupKindValue; label: string }>;

const PHI_SITE_GROUP_KIND_VALUES = new Set<number>(Object.values(PhiSiteGroupKind));

/**
 * The kind a stored value names, or null where it names none this release knows.
 *
 * Null is not a fourth kind to be guessed at: a reader treats it as a group that carries no rights and
 * that nothing may be granted to.
 */
export function readPhiSiteGroupKind(value: unknown): PhiSiteGroupKindValue | null {
  return typeof value === "number" && PHI_SITE_GROUP_KIND_VALUES.has(value)
    ? (value as PhiSiteGroupKindValue)
    : null;
}

/** Whether a group of this kind carries rights: a Team, and nothing else -- an unknown kind never does. */
export function isPhiSiteGroupKindRightsBearing(kind: unknown): boolean {
  return readPhiSiteGroupKind(kind) === PhiSiteGroupKind.Team;
}

/**
 * A group a Module needs the Site to have, named rather than created.
 *
 * It travels in a Module's `seed` and is written when the Area carrying that Module is published. The
 * key is the Module's own and never changes: it is what makes a second publish find the group it made
 * the first time instead of making another. `provider_id` is the Module's id and is supplied by the
 * materialization, not by the declaration, so a Module cannot claim a group belonging to another.
 *
 * The name is a starting value. Once the row exists it is the Site's, and administration renames it
 * without the next publish undoing that.
 */
export type PhisDeclaredSiteGroup = {
  readonly key: string;
  readonly name: string;
  /**
   * What the group is (`PhiSiteGroupKind`), fixed at the first publish. A Support queue is a Team: the
   * people answering it are staff, and their level in it is what they may do with its tickets.
   */
  readonly kind: PhiSiteGroupKindValue;
};
