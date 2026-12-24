/**
 * Levels and duties: what a person may do inside one ladder, and the conditions that ask for it.
 *
 * Core roles (`PhiBaseRole` in `/access`) say which Areas a person enters and are, inside Core, the right
 * itself. Everything finer is a ladder. An Add-on that declares `levels` has one, keyed by its id; Core keeps ladders of
 * its own, keyed under its provider with a qualifier (`@phis/server/core:accounting`). Every shape here
 * names a ladder by that key and never by an Add-on id as such, so a Core ladder is added later without
 * changing any of them.
 *
 * A ladder has the levels of a Site group -- Member 1 < Author 3 < Editor 7 < Manager 15, cumulative --
 * and at most five duties, fixed bits 0 to 4, for what does not fit on the ladder (issuing invoices,
 * admitting a vendor). Each ladder states which of the four levels it offers (`PhisLadderLevels`, an
 * Add-on in its manifest's `levels`), Member always among them; a ladder that states none is no ladder.
 * Reading needs at least Member: a person with no grant on a ladder sees nothing of it, and a new Add-on
 * is seen by the Admin alone until somebody is granted a level.
 *
 * Three rules hold for every ladder alike, and the evaluators in `/access` apply them so no grant spells
 * them out: the Site's Admin holds every level and every duty of every ladder (a Maintainer does not); a
 * Manager of a ladder holds all its duties; and the effective standing is the maximum over the person's
 * own grant and the grants of every Team they are in -- there are no prohibitions.
 *
 * Where the levels cross the Add-on boundary they cross by name (`PhisGroupLevel`, as `groups:v1` does);
 * where they cross the wire between Core and the site UI, and where they are stored, as the
 * `PhiGroupMembershipFlags` value. Duties are a bit (0 to 4) where one is named and a mask (`1 << bit`)
 * where several are held.
 */

import {
  PHI_BASE_ROLE_MASK,
  PHI_LADDER_DUTY_MASK,
  PHI_TEAM_GRANTABLE_ROLE_MASK,
  hasPhiDuty,
  hasPhiLevel,
  isPhiLadderKey,
  type PhiAccessSubject,
  type PhiLadderKey,
} from "./access.js";
import {
  PHIS_ADDON_GROUP_MEMBER_WRITERS,
  PHIS_ADDON_HOOK_DELIVERY_RETRIES,
  PHIS_ADDON_SECRET_INSTANCE_NAME_PREFIX,
  PhisAddonSecretKindFlag,
  readPhisAddonCdnDescriptor,
  readPhisAddonEventDelivery,
  readPhisAddonName,
  readPhisAddonSecretKinds,
  readPhisAddonSecretUses,
} from "./addon.js";
import { PHIS_CORE_CAPABILITIES } from "./core.js";
import { readPhisAddonNotices } from "./notices.js";
import { readPhisAddonEmailProofs } from "./email-proof.js";
import { PHIS_GROUP_EDGE_LEVELS, PHIS_GROUP_LEVELS, type PhisGroupLevel } from "./capabilities.js";
import { PHI_CMS_AREA_BY_KEY, isPhiCmsAreaKey, type PhiCmsAreaKey } from "./cms.js";
import {
  PHI_GROUP_MEMBERSHIP_LEVELS,
  PhiGroupMembershipFlags,
  readPhiGroupMembershipLevel,
  PhiSiteGroupKind,
  readPhiSiteGroupKind,
  type PhiGroupMembershipFlagValue,
} from "./site-groups.js";

/* ------------------------------------------------------------------------------------------------ */
/* Levels                                                                                           */
/* ------------------------------------------------------------------------------------------------ */

const PHIS_LEVEL_VALUE_BY_NAME: Readonly<Record<PhisGroupLevel, PhiGroupMembershipFlagValue>> = {
  member: PhiGroupMembershipFlags.Member,
  author: PhiGroupMembershipFlags.Author,
  editor: PhiGroupMembershipFlags.Editor,
  manager: PhiGroupMembershipFlags.Manager,
};

/** The stored value (`PhiGroupMembershipFlags`) of a level an Add-on names. */
export function phisLevelValue(level: PhisGroupLevel): PhiGroupMembershipFlagValue {
  return PHIS_LEVEL_VALUE_BY_NAME[level];
}

/** The name of a stored level, or null where the value is not one of the four. */
export function readPhisLevelName(value: unknown): PhisGroupLevel | null {
  const level = readPhiGroupMembershipLevel(value);
  if (level === null || level !== value) return null;
  return PHIS_GROUP_LEVELS.find((name) => PHIS_LEVEL_VALUE_BY_NAME[name] === level) ?? null;
}

/* ------------------------------------------------------------------------------------------------ */
/* Offered levels                                                                                   */
/* ------------------------------------------------------------------------------------------------ */

/**
 * The levels a ladder offers, as flags: each level by the one bit it adds to the level below it
 * (`PhiGroupMembershipFlags`: Member 1, Author 1|2, Editor 1|2|4, Manager 1|2|4|8). A declaration is the
 * OR of the levels offered -- Member, Editor and Manager is `Member | Editor | Manager` (13) -- and all four
 * is 15. A set rather than a highest level, because a ladder may skip a level (Member and Manager, nothing
 * between); flags rather than a list of names, because a yes/no per level is a bit everywhere else.
 *
 * Member is in every declared set: reading needs Member, and a ladder nobody could read on is no ladder.
 * No declaration at all is no ladder: the Add-on asks for no level, nobody is granted one on it, and it does
 * not appear where levels are granted.
 */
export const PhisLadderLevels = {
  Member: 1,
  Author: 2,
  Editor: 4,
  Manager: 8,
} as const;

/** Every level offered: Member, Author, Editor and Manager. */
export const PHIS_LADDER_LEVELS_ALL = 15;

/** The flag (`PhisLadderLevels`) a stored level stands for, or 0 where the value is not one of the four. */
export function phisLadderLevelFlag(level: unknown): number {
  const read = readPhiGroupMembershipLevel(level);
  return read === null || read !== level ? 0 : read ^ (read >> 1);
}

/**
 * Reads the levels a ladder offers (`PhisAddonManifestV1.levels`) strictly. Absent is 0 -- no ladder -- and no
 * issue. Anything else must be a whole number 1 to 15 made of `PhisLadderLevels` flags with Member among
 * them; `levels` is 0 whenever there is an issue.
 */
export function readPhisAddonLevels(value: unknown, where = "levels"): { levels: number; issues: string[] } {
  if (value === undefined) return { levels: 0, issues: [] };
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > PHIS_LADDER_LEVELS_ALL) {
    return { levels: 0, issues: [`${where}: must be PhisLadderLevels flags (Member 1, Author 2, Editor 4, Manager 8); leave it out for no ladder`] };
  }
  if ((value & PhisLadderLevels.Member) === 0) {
    return { levels: 0, issues: [`${where}: must include Member (1): reading needs Member`] };
  }
  return { levels: value, issues: [] };
}

/** The longest level description, in characters: the duty description's. */
export const PHIS_ADDON_LEVEL_DESCRIPTION_MAX = 500;

/**
 * What each level a ladder offers lets a person do in it, one short sentence per level, keyed by the level's
 * name (`PhisGroupLevel`). A ladder that offers a level describes it, and describes no other. The texts are
 * source texts in the Add-on's `sourceLocale`, which Core translates for the reader like a duty's.
 */
export type PhisAddonLevelDescriptions = Partial<Record<PhisGroupLevel, string>>;

/**
 * Reads a manifest's `levelDescriptions` strictly against the levels the ladder offers (`levels`, the result of
 * `readPhisAddonLevels`; 0 where the manifest declares none). With levels, it must hold exactly the offered
 * levels, Member included, each a non-empty text of at most `PHIS_ADDON_LEVEL_DESCRIPTION_MAX` characters; a
 * missing level, a level the ladder does not offer and an unknown key are issues. Without levels there is
 * nothing to describe: absent is no issue, anything else is one. `descriptions` is empty whenever there is an
 * issue.
 */
export function readPhisAddonLevelDescriptions(
  value: unknown,
  levels: number,
  where = "levelDescriptions",
): { descriptions: PhisAddonLevelDescriptions; issues: string[] } {
  if (levels === 0) {
    return { descriptions: {}, issues: value === undefined ? [] : [`${where}: a ladder's level descriptions need its levels; declare levels (at least Member) or leave ${where} out`] };
  }
  if (value === undefined) {
    return { descriptions: {}, issues: [`${where}: required where the manifest declares levels; describe each level the ladder offers`] };
  }
  if (!isPlainRecord(value)) return { descriptions: {}, issues: [`${where}: must be an object keyed by level name (${PHIS_GROUP_LEVELS.join(", ")})`] };
  const issues: string[] = [];
  const descriptions: PhisAddonLevelDescriptions = {};
  for (const name of Object.keys(value)) {
    if (!(PHIS_GROUP_LEVELS as readonly string[]).includes(name)) issues.push(`${where}: unknown level "${name}"`);
  }
  for (const name of PHIS_GROUP_LEVELS) {
    const offered = isPhisLadderLevelOffered(levels, phisLevelValue(name));
    const entry = value[name];
    if (!offered) {
      if (entry !== undefined) issues.push(`${where}.${name}: the ladder does not offer ${name} (its levels); describe only the levels it offers`);
      continue;
    }
    const text = typeof entry === "string" ? entry.trim() : "";
    if (!text || text.length > PHIS_ADDON_LEVEL_DESCRIPTION_MAX) {
      issues.push(`${where}.${name}: must be a non-empty text of at most ${PHIS_ADDON_LEVEL_DESCRIPTION_MAX} characters`);
    } else {
      descriptions[name] = text;
    }
  }
  return issues.length > 0 ? { descriptions: {}, issues } : { descriptions, issues };
}

/** Whether a ladder offering `offered` (`PhisLadderLevels` flags) offers the stored level `level`. */
export function isPhisLadderLevelOffered(offered: number, level: unknown): boolean {
  const flag = phisLadderLevelFlag(level);
  return flag !== 0 && (offered & flag) !== 0;
}

/**
 * What a stored level amounts to on a ladder offering `offered`: the highest offered level not above it
 * (levels are cumulative, so a grant of a level the ladder no longer offers still holds the ones below it),
 * or 0 where none is -- a value that is no level, or a ladder offering nothing.
 */
export function phisEffectiveLadderLevel(level: unknown, offered: number): number {
  const read = readPhiGroupMembershipLevel(level);
  if (read === null) return 0;
  for (let index = PHI_GROUP_MEMBERSHIP_LEVELS.length - 1; index >= 0; index -= 1) {
    const candidate = PHI_GROUP_MEMBERSHIP_LEVELS[index]!;
    if (candidate <= read && (offered & (candidate ^ (candidate >> 1))) !== 0) return candidate;
  }
  return 0;
}

/** The stored levels a ladder offering `offered` offers, ascending. */
export function phisOfferedLadderLevels(offered: number): PhiGroupMembershipFlagValue[] {
  return PHI_GROUP_MEMBERSHIP_LEVELS.filter((level) => (offered & (level ^ (level >> 1))) !== 0);
}

/**
 * The highest level anybody but the Admin hands out on a ladder, and the highest a Team carries: Editor.
 *
 * An Add-on's Manager grants levels up to Editor and its duties, to people and to Teams; a Manager is made
 * by the Admin alone. Nobody grants anything to themselves.
 */
export const PHI_LADDER_GRANTABLE_LEVEL_MAX = PhiGroupMembershipFlags.Editor;

/* ------------------------------------------------------------------------------------------------ */
/* Duties                                                                                           */
/* ------------------------------------------------------------------------------------------------ */

/** A duty's bit: its identity on the ladder, fixed in the manifest and never handed to another duty. */
export type PhisDutyBit = 0 | 1 | 2 | 3 | 4;

export const PHIS_DUTY_BITS = [0, 1, 2, 3, 4] as const satisfies readonly PhisDutyBit[];

/** At most this many duties per ladder: bits 0 to 4. */
export const PHIS_ADDON_DUTIES_MAX = 5;

/** The longest duty label, in characters. */
export const PHIS_ADDON_DUTY_LABEL_MAX = 80;

/** The longest duty description, in characters. */
export const PHIS_ADDON_DUTY_DESCRIPTION_MAX = 500;

export { PHI_LADDER_DUTY_MASK, isPhiLadderKey, type PhiLadderKey };

/**
 * One duty an Add-on declares: something a person may be trusted with apart from their level.
 *
 * `bit` is the duty's identity. Grants store it, so it is frozen from the first grant: a duty that goes
 * away leaves its bit unused, and a new duty takes a bit nobody had. Core refuses two duties on one bit.
 *
 * `label` and `description` are source texts in the Add-on's own language -- the manifest's
 * `sourceLocale`, which a manifest declaring duties must state -- and the Site translates them into its
 * language like every other label. They are what the Admin and the Add-on's Manager read when they hand
 * the duty out; Core attaches no meaning to them.
 */
export type PhisAddonDutyDescriptor = {
  bit: PhisDutyBit;
  label: string;
  description: string;
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDutyBit(value: unknown): value is PhisDutyBit {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 4;
}

const DUTY_FIELDS: readonly string[] = ["bit", "label", "description"];

/**
 * Reads a manifest's `duties` and reports every violation: not a list, more than
 * `PHIS_ADDON_DUTIES_MAX`, an unknown property, a bit outside 0 to 4 or used twice, a label or description
 * that is empty, too long or (a label) used twice. Absent is no duties and no issue. `duties` is empty
 * whenever there is an issue.
 */
export function readPhisAddonDuties(value: unknown): { duties: PhisAddonDutyDescriptor[]; issues: string[] } {
  const issues: string[] = [];
  if (value === undefined) return { duties: [], issues };
  if (!Array.isArray(value)) return { duties: [], issues: ["duties: must be a list"] };
  if (value.length > PHIS_ADDON_DUTIES_MAX) {
    issues.push(`duties: at most ${PHIS_ADDON_DUTIES_MAX} duties, bits 0 to 4`);
  }
  const bits = new Set<number>();
  const labels = new Set<string>();
  const duties: PhisAddonDutyDescriptor[] = [];
  value.forEach((entry: unknown, index: number) => {
    const where = `duties[${index}]`;
    if (!isPlainRecord(entry)) {
      issues.push(`${where}: must be an object with bit, label and description`);
      return;
    }
    const before = issues.length;
    for (const name of Object.keys(entry)) {
      if (!DUTY_FIELDS.includes(name)) issues.push(`${where}: unknown property "${name}"`);
    }
    if (!isDutyBit(entry.bit)) {
      issues.push(`${where}: bit must be a whole number from 0 to 4`);
    } else if (bits.has(entry.bit)) {
      issues.push(`${where}: bit ${entry.bit} is already another duty's`);
    }
    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    if (!label || label.length > PHIS_ADDON_DUTY_LABEL_MAX) {
      issues.push(`${where}: label must be a non-empty text of at most ${PHIS_ADDON_DUTY_LABEL_MAX} characters`);
    } else if (labels.has(label)) {
      issues.push(`${where}: label "${label}" is already another duty's`);
    }
    const description = typeof entry.description === "string" ? entry.description.trim() : "";
    if (!description || description.length > PHIS_ADDON_DUTY_DESCRIPTION_MAX) {
      issues.push(`${where}: description must be a non-empty text of at most ${PHIS_ADDON_DUTY_DESCRIPTION_MAX} characters`);
    }
    if (isDutyBit(entry.bit)) bits.add(entry.bit);
    if (label) labels.add(label);
    if (issues.length === before && isDutyBit(entry.bit)) {
      duties.push({ bit: entry.bit, label, description });
    }
  });
  return issues.length > 0 ? { duties: [], issues } : { duties, issues };
}

/** The mask (`1 << bit`) of a list of duty bits. */
export function phisDutyMask(bits: Iterable<number>): number {
  let mask = 0;
  for (const bit of bits) {
    if (isDutyBit(bit)) mask |= 1 << bit;
  }
  return mask;
}

/* ------------------------------------------------------------------------------------------------ */
/* Conditions                                                                                       */
/* ------------------------------------------------------------------------------------------------ */

/**
 * One way to satisfy a requirement: a level at least `minLevel` on a ladder, or one duty on it.
 *
 * Written in a manifest, so the level is named (`PhisGroupLevel`) and the duty is its bit. The ladder is
 * the Add-on's own id this release -- Core refuses any other -- and stays a key in the shape so a Core
 * ladder can be named later.
 */
export type PhisLevelCondition =
  | { ladder: PhiLadderKey; minLevel: PhisGroupLevel; duty?: never }
  | { ladder: PhiLadderKey; duty: PhisDutyBit; minLevel?: never };

/** A duty condition alone, as `ownerDuty` names one. */
export type PhisDutyCondition = Extract<PhisLevelCondition, { duty: PhisDutyBit }>;

/**
 * What a route, a command, a query, a slot or a group writer asks of the acting person: any one of the
 * conditions holds. Never empty where it is stated -- an empty list would admit nobody and read like a
 * requirement nobody wrote. Absent is the statement "no level asked", which only a route or command in a
 * Public or App Area, or a query or slot whose rows judge themselves, may make.
 *
 * Where nobody is acting -- a job, an event handler, a verified hook -- a query's or slot's requirement is
 * not asked: the Add-on runs under its own authority there, as it did before levels existed.
 */
export type PhisLevelRequirement = readonly PhisLevelCondition[];

/** One ladder a reader may resolve a condition against: the levels it offers and the duty bits it declares. */
export type PhisKnownLadder = {
  /** `PhisLadderLevels` flags, Member always among them. */
  levels: number;
  duties: ReadonlySet<number>;
};

/**
 * The ladders a reader may resolve a condition against, by key.
 *
 * For an Add-on's manifest that is its own ladder alone, and only where the manifest declares `levels`
 * (`phisAddonKnownLadders`); Core's own ladders join the map where Core reads.
 */
export type PhisKnownLadders = ReadonlyMap<string, PhisKnownLadder>;

/**
 * An Add-on's own ladder as its manifest declares it: `levels` and the bits of its `duties`, keyed by
 * `addonId`. Empty where the manifest declares no levels (or malformed ones): then it has no ladder, and
 * a condition naming it is refused.
 */
export function phisAddonKnownLadders(manifest: { addonId: string; levels?: unknown; duties?: readonly { bit: number }[] }): PhisKnownLadders {
  const { levels } = readPhisAddonLevels(manifest.levels);
  if (levels === 0) return new Map();
  return new Map([[manifest.addonId, { levels, duties: new Set((manifest.duties ?? []).map((duty) => duty.bit)) }]]);
}

const CONDITION_FIELDS: readonly string[] = ["ladder", "minLevel", "duty"];

/**
 * Reads one requirement and reports every violation under `where`: not a non-empty list, an entry that is
 * not exactly `{ ladder, minLevel }` or `{ ladder, duty }`, a ladder not in `ladders`, a level that is not
 * one of `PHIS_GROUP_LEVELS` or not one the ladder offers, a duty the ladder does not declare, or the same
 * condition twice. Absent is
 * `null` and no issue; whether absence is allowed is the caller's question.
 */
export function readPhisLevelRequirement(
  value: unknown,
  ladders: PhisKnownLadders,
  where: string,
): { requirement: PhisLevelCondition[] | null; issues: string[] } {
  const issues: string[] = [];
  if (value === undefined) return { requirement: null, issues };
  if (!Array.isArray(value) || value.length === 0) {
    return { requirement: null, issues: [`${where}: must be a non-empty list of { ladder, minLevel } or { ladder, duty }; leave it out to ask for nothing`] };
  }
  const seen = new Set<string>();
  const requirement: PhisLevelCondition[] = [];
  value.forEach((entry: unknown, index: number) => {
    const at = `${where}[${index}]`;
    if (!isPlainRecord(entry)) {
      issues.push(`${at}: must be { ladder, minLevel } or { ladder, duty }`);
      return;
    }
    const unknownField = Object.keys(entry).find((name) => !CONDITION_FIELDS.includes(name));
    if (unknownField !== undefined) {
      issues.push(`${at}: unknown property "${unknownField}"${unknownField === "role" ? " (roles are gone: name a level or a duty)" : ""}`);
      return;
    }
    const ladder = entry.ladder;
    if (!isPhiLadderKey(ladder)) {
      issues.push(`${at}: ladder must be a ladder key such as @scope/name`);
      return;
    }
    const known = ladders.get(ladder);
    if (!known) {
      issues.push(`${at}: ladder ${ladder} is not one this declaration may name (an Add-on's own ladder needs its levels declared)`);
      return;
    }
    const duties = known.duties;
    const hasLevel = entry.minLevel !== undefined;
    const hasDuty = entry.duty !== undefined;
    if (hasLevel === hasDuty) {
      issues.push(`${at}: names exactly one of minLevel and duty`);
      return;
    }
    if (hasLevel) {
      if (typeof entry.minLevel !== "string" || !(PHIS_GROUP_LEVELS as readonly string[]).includes(entry.minLevel)) {
        issues.push(`${at}: minLevel must be one of ${PHIS_GROUP_LEVELS.join(", ")}`);
        return;
      }
      if (!isPhisLadderLevelOffered(known.levels, phisLevelValue(entry.minLevel as PhisGroupLevel))) {
        issues.push(`${at}: ${ladder} does not offer ${entry.minLevel} (its levels)`);
        return;
      }
      const key = `${ladder}\u001flevel\u001f${entry.minLevel}`;
      if (seen.has(key)) issues.push(`${at}: the same condition twice`);
      seen.add(key);
      requirement.push({ ladder, minLevel: entry.minLevel as PhisGroupLevel });
      return;
    }
    if (!isDutyBit(entry.duty) || !duties.has(entry.duty)) {
      issues.push(`${at}: duty ${JSON.stringify(entry.duty)} is not a duty bit ${ladder} declares`);
      return;
    }
    const key = `${ladder}\u001fduty\u001f${entry.duty}`;
    if (seen.has(key)) issues.push(`${at}: the same condition twice`);
    seen.add(key);
    requirement.push({ ladder, duty: entry.duty });
  });
  return issues.length > 0 ? { requirement: null, issues } : { requirement, issues };
}

/**
 * Whether a subject meets a requirement: any one condition holds, under the Admin and Manager rules of
 * `/access`. An empty requirement is met by nobody.
 */
export function meetsPhisLevelRequirement(
  subject: Pick<PhiAccessSubject, "roleClaims" | "levelClaims">,
  requirement: PhisLevelRequirement,
): boolean {
  return requirement.some((condition) =>
    condition.duty !== undefined
      ? hasPhiDuty(subject, condition.ladder, condition.duty)
      : hasPhiLevel(subject, condition.ladder, phisLevelValue(condition.minLevel)),
  );
}

/**
 * Reads the Area and requirement of a route or a command and reports every violation under `where`.
 *
 * - `auth` `internal` or `operator` (a route only): no Area and no requirement -- Core resolves no user of
 *   the Site there, so it has nobody to ask it of. An `internal` route is reached by any visitor through the
 *   Site and authorizes its caller itself;
 * - otherwise (`site-user` routes and every command) the Area is required and must be one the registry
 *   names (`PHI_CMS_AREAS`);
 * - an Area for the public or for customers (`public`, `app`) takes no requirement: customers hold no
 *   level, so staff work never sits behind a customer's door;
 * - a staff Area takes a requirement, at least Member: entering the Area is a Core role's business,
 *   reading inside it is a level's.
 */
export function readPhisAddonAreaAccess(
  value: { auth?: unknown; area?: unknown; requires?: unknown },
  ladders: PhisKnownLadders,
  where: string,
): { area: PhiCmsAreaKey | null; requirement: PhisLevelCondition[] | null; issues: string[] } {
  if (value.auth === "internal" || value.auth === "operator") {
    const issues: string[] = [];
    if (value.area !== undefined) issues.push(`${where}: an ${value.auth} route names no Area`);
    if (value.requires !== undefined) issues.push(`${where}: an ${value.auth} route asks for no level`);
    return { area: null, requirement: null, issues };
  }
  if (!isPhiCmsAreaKey(value.area)) {
    return { area: null, requirement: null, issues: [`${where}: area must name one of the Site's Areas`] };
  }
  const area = value.area;
  if (PHI_CMS_AREA_BY_KEY[area].audience !== "staff") {
    return value.requires === undefined
      ? { area, requirement: null, issues: [] }
      : { area, requirement: null, issues: [`${where}: a route or command in the ${area} Area asks for no level; staff work belongs in a staff Area`] };
  }
  if (value.requires === undefined) {
    return { area, requirement: null, issues: [`${where}: a route or command in the ${area} Area must state requires, at least Member`] };
  }
  const { requirement, issues } = readPhisLevelRequirement(value.requires, ladders, `${where}.requires`);
  return { area, requirement, issues };
}

/* ------------------------------------------------------------------------------------------------ */
/* A manifest's access declarations                                                                 */
/* ------------------------------------------------------------------------------------------------ */

function describe(list: string, index: number, entry: unknown) {
  const id = isPlainRecord(entry) ? (entry.id ?? entry.name) : undefined;
  return typeof id === "string" ? `${list}[${index}] (${JSON.stringify(id)})` : `${list}[${index}]`;
}

/**
 * Checks everything an Add-on manifest declares about who may do what, and reports every violation.
 *
 * What it covers: `levels` (`readPhisAddonLevels`) -- absent, the Add-on has no ladder, so it declares no
 * `duties` and no condition names its ladder --; `duties` (`readPhisAddonDuties`), with `sourceLocale`
 * required beside them; the Area and
 * requirement of every route and command (`readPhisAddonAreaAccess`); `requires` and `alsoAllowedBy` of
 * every query, `ownerParameter` with `ownerDuty`, and `requires` of every slot; `groupWriter.requires` and
 * `groupWriter.members`;
 * the `kind` and `nest` of every declared group; the topics of `notices` (`readPhisAddonNotices`), whose
 * audience is a level or duty of the Add-on's own ladder or its Admins, with `notices:v1` and `sourceLocale`
 * required beside them; `cdn` (`readPhisAddonCdnDescriptor`); `eventDelivery` (`readPhisAddonEventDelivery`),
 * only beside `eventHandlers`; `emailProofs`
 * (`readPhisAddonEmailProofs`), there exactly with `email-proof:v1`; a hook's `verification.deliveryRetry`, one of `PHIS_ADDON_HOOK_DELIVERY_RETRIES`
 * and only beside `deliveryIdHeader`. Conditions resolve against the Add-on's own ladder alone, and a level they ask for
 * must be one it offers.
 *
 * The vocabulary before ladders is refused by name rather than ignored -- `roles`, `requiresRole`,
 * `alsoAllowedByRole`, `ownerRole`, a slot's `requiresRole`, `groupWriter.allowedBy` and the route policy
 * `site-admin` -- so a manifest built against it fails loudly where it is read, not later at a request.
 * The rest of the manifest is Core's to check.
 */
export function validatePhisAddonManifestAccess(manifest: unknown): string[] {
  const issues: string[] = [];
  if (!isPlainRecord(manifest)) return ["manifest: must be an object"];
  const addonId = manifest.addonId;
  if (!isPhiLadderKey(addonId)) return ["addonId: must be @scope/name to key the Add-on's ladder"];

  if (manifest.roles !== undefined) {
    issues.push("roles: Add-on roles are gone; declare duties and ask for levels (requires)");
  }
  issues.push(...readPhisAddonName(manifest.name).issues);
  const { levels, issues: levelIssues } = readPhisAddonLevels(manifest.levels);
  issues.push(...levelIssues);
  // Malformed levels are already an issue; their descriptions are judged once they read.
  if (levels > 0 || manifest.levels === undefined) issues.push(...readPhisAddonLevelDescriptions(manifest.levelDescriptions, levels).issues);
  const { duties, issues: dutyIssues } = readPhisAddonDuties(manifest.duties);
  issues.push(...dutyIssues);
  if (manifest.duties !== undefined && manifest.levels === undefined) {
    issues.push("duties: a ladder's duties need its levels; declare levels (at least Member) or leave duties out");
  }
  if (manifest.levels !== undefined && (typeof manifest.sourceLocale !== "string" || !manifest.sourceLocale.trim())) {
    issues.push("sourceLocale: required where the manifest declares levels, whose descriptions are written in it");
  } else if (Array.isArray(manifest.duties) && manifest.duties.length > 0 && (typeof manifest.sourceLocale !== "string" || !manifest.sourceLocale.trim())) {
    issues.push("sourceLocale: required where the manifest declares duties, whose labels are written in it");
  }
  const requiredCapabilities = Array.isArray(manifest.requiredCoreCapabilities) ? manifest.requiredCoreCapabilities : [];
  const requiresSecrets = requiredCapabilities.includes(PHIS_CORE_CAPABILITIES.secrets);
  if (Array.isArray(manifest.secrets)) {
    manifest.secrets.forEach((secret: unknown, index: number) => {
      if (isPlainRecord(secret) && typeof secret.name === "string"
        && secret.name.toLowerCase().startsWith(PHIS_ADDON_SECRET_INSTANCE_NAME_PREFIX)) {
        issues.push(`${describe("secrets", index, secret)}: a name may not start with "${PHIS_ADDON_SECRET_INSTANCE_NAME_PREFIX}"; Core keeps the field rows of secret instances under it`);
      }
    });
  }
  const { kinds: secretKinds, issues: secretKindIssues } = readPhisAddonSecretKinds(manifest.secretKinds);
  issues.push(...secretKindIssues);
  const { issues: secretUseIssues } = readPhisAddonSecretUses(manifest.secretUses, addonId);
  issues.push(...secretUseIssues);
  if ((manifest.secretKinds !== undefined || manifest.secretUses !== undefined) && !requiresSecrets) {
    issues.push(`secretKinds, secretUses: declaring either requires ${PHIS_CORE_CAPABILITIES.secrets} in requiredCoreCapabilities`);
  }
  secretKinds.forEach((kind, index) => {
    if ((kind.flags & PhisAddonSecretKindFlag.ManagerMayManage) !== 0 && (levels & PhisLadderLevels.Manager) === 0) {
      issues.push(`${describe("secretKinds", index, { id: kind.key })}: ManagerMayManage needs the Manager level on the Add-on's own ladder; declare levels offering Manager or drop the flag`);
    }
  });

  const { cdn, issues: cdnIssues } = readPhisAddonCdnDescriptor(manifest.cdn);
  issues.push(...cdnIssues);
  if (cdn?.private !== undefined && !requiredCapabilities.includes(PHIS_CORE_CAPABILITIES.cdn)) {
    issues.push(`cdn.private: requires ${PHIS_CORE_CAPABILITIES.cdn} in requiredCoreCapabilities`);
  }
  if (cdn?.deliver !== undefined && !requiredCapabilities.includes(PHIS_CORE_CAPABILITIES.cdnDeliver)) {
    issues.push(`cdn.deliver: requires ${PHIS_CORE_CAPABILITIES.cdnDeliver} in requiredCoreCapabilities`);
  }

  const hooks = Array.isArray(manifest.hooks) ? manifest.hooks : [];
  hooks.forEach((hook: unknown, index: number) => {
    if (!isPlainRecord(hook) || !isPlainRecord(hook.verification) || hook.verification.deliveryRetry === undefined) return;
    const where = `${describe("hooks", index, hook)}.verification.deliveryRetry`;
    if (!(PHIS_ADDON_HOOK_DELIVERY_RETRIES as readonly unknown[]).includes(hook.verification.deliveryRetry)) {
      issues.push(`${where}: must be one of ${PHIS_ADDON_HOOK_DELIVERY_RETRIES.join(", ")}`);
    }
    if (hook.verification.deliveryIdHeader === undefined) {
      issues.push(`${where}: needs deliveryIdHeader, by which a delivery is known again`);
    }
  });

  issues.push(...readPhisAddonEmailProofs(manifest.emailProofs).issues);
  const requiresEmailProof = requiredCapabilities.includes(PHIS_CORE_CAPABILITIES.emailProof);
  if (requiresEmailProof && (manifest.emailProofs === undefined
    || (Array.isArray(manifest.emailProofs) && manifest.emailProofs.length === 0))) {
    issues.push(`emailProofs: must state at least one purpose with ${PHIS_CORE_CAPABILITIES.emailProof}`);
  }
  if (!requiresEmailProof && manifest.emailProofs !== undefined) {
    issues.push(`emailProofs: requires ${PHIS_CORE_CAPABILITIES.emailProof} in requiredCoreCapabilities`);
  }

  issues.push(...readPhisAddonEventDelivery(manifest.eventDelivery).issues);
  if (manifest.eventDelivery !== undefined && !(Array.isArray(manifest.eventHandlers) && manifest.eventHandlers.length > 0)) {
    issues.push("eventDelivery: judges the delivery of events this Add-on handles; declare eventHandlers or leave it out");
  }

  const ladders: PhisKnownLadders = levels === 0
    ? new Map()
    : new Map([[addonId, { levels, duties: new Set<number>(duties.map((duty) => duty.bit)) }]]);

  issues.push(...readPhisAddonNotices(manifest.notices, ladders.get(addonId) ?? null).issues);
  if (Array.isArray(manifest.notices) && manifest.notices.length > 0) {
    if (!requiredCapabilities.includes(PHIS_CORE_CAPABILITIES.notices)) {
      issues.push(`notices: requires ${PHIS_CORE_CAPABILITIES.notices} in requiredCoreCapabilities`);
    }
    if (typeof manifest.sourceLocale !== "string" || !manifest.sourceLocale.trim()) {
      issues.push("sourceLocale: required where the manifest declares notices, whose words are written in it");
    }
  }

  const routes = Array.isArray(manifest.apiRoutes) ? manifest.apiRoutes : [];
  routes.forEach((route: unknown, index: number) => {
    const where = describe("apiRoutes", index, route);
    if (!isPlainRecord(route)) return;
    if (route.auth === "site-admin") {
      issues.push(`${where}: auth "site-admin" is gone; use "site-user" with an Area and requires`);
      return;
    }
    if (route.auth !== "internal" && route.auth !== "operator" && route.auth !== "site-user") {
      issues.push(`${where}: auth must be internal, site-user or operator`);
      return;
    }
    issues.push(...readPhisAddonAreaAccess(route, ladders, where).issues);
  });

  const commands = Array.isArray(manifest.commands) ? manifest.commands : [];
  commands.forEach((command: unknown, index: number) => {
    if (!isPlainRecord(command)) return;
    issues.push(...readPhisAddonAreaAccess({ area: command.area, requires: command.requires }, ladders, describe("commands", index, command)).issues);
  });

  const tables = isPlainRecord(manifest.schema) && Array.isArray(manifest.schema.tables) ? manifest.schema.tables : [];
  const tableByName = new Map<string, Record<string, unknown>>();
  tables.forEach((table: unknown, tableIndex: number) => {
    if (!isPlainRecord(table)) return;
    if (typeof table.name === "string") tableByName.set(table.name, table);
    const judged = table.ownerScoped === true || table.groupScoped === true;
    const slots = Array.isArray(table.assets) ? table.assets : [];
    slots.forEach((slot: unknown, slotIndex: number) => {
      if (!isPlainRecord(slot)) return;
      const where = `${describe("schema.tables", tableIndex, table)}.${describe("assets", slotIndex, slot)}`;
      if (slot.requiresRole !== undefined) issues.push(`${where}: requiresRole is gone; state requires`);
      const read = readPhisLevelRequirement(slot.requires, ladders, `${where}.requires`);
      issues.push(...read.issues);
      if (!judged && slot.requires === undefined && slot.requiresRole === undefined) {
        issues.push(`${where}: a slot on a table nobody owns and no group holds must state requires`);
      }
    });
  });

  const queries = isPlainRecord(manifest.queries) && Array.isArray(manifest.queries.queries) ? manifest.queries.queries : [];
  queries.forEach((query: unknown, index: number) => {
    if (!isPlainRecord(query)) return;
    const where = describe("queries", index, query);
    for (const old of ["requiresRole", "alsoAllowedByRole", "ownerRole"] as const) {
      if (query[old] !== undefined) {
        issues.push(`${where}: ${old} is gone; state ${old === "requiresRole" ? "requires" : old === "alsoAllowedByRole" ? "alsoAllowedBy" : "ownerDuty"}`);
      }
    }
    const addonAuthority = query.authority === "addon";
    if (addonAuthority && (query.requires !== undefined || query.alsoAllowedBy !== undefined)) {
      issues.push(`${where}: a query under the Add-on's own authority asks for no level`);
    }
    if (query.requires !== undefined && query.alsoAllowedBy !== undefined) {
      issues.push(`${where}: requires narrows and alsoAllowedBy widens; one query states one of them`);
    }
    if (query.alsoAllowedBy !== undefined && query.kind !== "update" && query.kind !== "delete") {
      issues.push(`${where}: alsoAllowedBy is for an update or a delete, where a row is judged`);
    }
    issues.push(...readPhisLevelRequirement(query.requires, ladders, `${where}.requires`).issues);
    issues.push(...readPhisLevelRequirement(query.alsoAllowedBy, ladders, `${where}.alsoAllowedBy`).issues);
    const hasOwnerParameter = query.ownerParameter !== undefined;
    const hasOwnerDuty = query.ownerDuty !== undefined;
    if (hasOwnerParameter || hasOwnerDuty) {
      if (query.kind !== "insert") issues.push(`${where}: ownerParameter and ownerDuty are for an insert`);
      if (hasOwnerParameter !== hasOwnerDuty) issues.push(`${where}: ownerParameter and ownerDuty come together`);
      if (addonAuthority) issues.push(`${where}: an insert naming its owner runs under the caller's authority, never the Add-on's`);
      const table = typeof query.table === "string" ? tableByName.get(query.table) : undefined;
      if (table && table.ownerScoped !== true) issues.push(`${where}: ownerParameter needs an ownerScoped table`);
      if (hasOwnerDuty) {
        const read = readPhisLevelRequirement([query.ownerDuty], ladders, `${where}.ownerDuty`);
        issues.push(...read.issues);
        if (read.requirement && read.requirement[0]?.duty === undefined) {
          issues.push(`${where}.ownerDuty: must name a duty, { ladder, duty }`);
        }
      }
    }
  });

  if (manifest.groupWriter !== undefined) {
    if (!isPlainRecord(manifest.groupWriter)) {
      issues.push("groupWriter: must be { requires, members? }");
    } else {
      if (manifest.groupWriter.allowedBy !== undefined) issues.push("groupWriter.allowedBy is gone; state groupWriter.requires");
      if (manifest.groupWriter.requires === undefined) {
        issues.push("groupWriter.requires: required, at least one condition");
      } else {
        issues.push(...readPhisLevelRequirement(manifest.groupWriter.requires, ladders, "groupWriter.requires").issues);
      }
      const members = manifest.groupWriter.members;
      if (members !== undefined && !(PHIS_ADDON_GROUP_MEMBER_WRITERS as readonly unknown[]).includes(members)) {
        issues.push(`groupWriter.members: must be ${PHIS_ADDON_GROUP_MEMBER_WRITERS.map((value) => JSON.stringify(value)).join(" or ")}; leave it out for "addon"`);
      }
    }
  }

  const groups = Array.isArray(manifest.groups) ? manifest.groups : [];
  groups.forEach((group: unknown, index: number) => {
    if (isPlainRecord(group) && readPhiSiteGroupKind(group.kind) === null) {
      issues.push(`${describe("groups", index, group)}: kind must be a PhiSiteGroupKind (Team 1, Company 2, Project 3)`);
    }
    if (isPlainRecord(group) && group.nest !== undefined) {
      const where = `${describe("groups", index, group)}.nest`;
      // A Company or a Project: the kinds an Add-on's groups are, and the ones an edge may point into.
      const kind = readPhiSiteGroupKind(group.kind);
      if (kind !== null && kind !== PhiSiteGroupKind.Company && kind !== PhiSiteGroupKind.Project) {
        issues.push(`${where}: only a Company or a Project takes member groups`);
      }
      if (!isPlainRecord(group.nest) || !(PHIS_GROUP_EDGE_LEVELS as readonly unknown[]).includes(group.nest.maxLevel)) {
        issues.push(`${where}: must be { maxLevel } with maxLevel ${PHIS_GROUP_EDGE_LEVELS.map((level) => JSON.stringify(level)).join(", ")}; an edge never carries the Manager level`);
      }
    }
  });

  return issues;
}

/* ------------------------------------------------------------------------------------------------ */
/* Grants (Core's routes and CLI; phi-server and the site UI)                                        */
/* ------------------------------------------------------------------------------------------------ */

/**
 * A person's own grant on one ladder: a level, at least Member, and duties beside it.
 *
 * Who grants: the Admin anything; the ladder's Manager levels up to `PHI_LADDER_GRANTABLE_LEVEL_MAX`
 * (Editor) and every duty; nobody to themselves. Stored per ladder key, with no reference to an Add-on
 * row, so a Core ladder is granted the same way.
 */
export type PhiLadderGrant = {
  ladder: PhiLadderKey;
  level: PhiGroupMembershipFlagValue;
  /** A mask of duty bits (`1 << bit`); 0 for none. */
  duties: number;
};

/** One duty a Team carries, for members standing at least at `minTeamLevel` in the Team. */
export type PhiTeamDutyGrant = {
  duty: PhisDutyBit;
  minTeamLevel: PhiGroupMembershipFlagValue;
};

/**
 * What a Team carries on one ladder: a highest level, at most Editor, and duties each with the Team level
 * a member must stand at to hold it. A member's level from it is the lower of `maxLevel` and their own
 * level in the Team (`phiTeamLadderStanding`); a duty's `minTeamLevel` is checked against the Team level,
 * not against that result.
 */
export type PhiTeamLadderGrant = {
  ladder: PhiLadderKey;
  maxLevel: PhiGroupMembershipFlagValue;
  duties: readonly PhiTeamDutyGrant[];
};

/**
 * Everything one Team carries for its members. Only a group of kind Team carries rights
 * (`PhiSiteGroupKind`).
 *
 * `coreRoleFlags` are Core roles every member holds, whatever their level in the Team; never Admin,
 * Maintainer or Staff (`PHI_TEAM_GRANTABLE_ROLE_MASK`; every member is Staff already), granted by the
 * Admin alone. `ladders` are granted by the
 * Admin or the ladder's Manager. A retired Team carries nothing from that moment; reactivating a Team
 * that carries anything is the Admin's.
 */
export type PhiTeamGrants = {
  groupId: number;
  coreRoleFlags: number;
  ladders: readonly PhiTeamLadderGrant[];
};

/** What one grant amounts to on a ladder: the level (0 for none) and the duty mask. */
export type PhiLadderStandingValue = { level: number; duties: number };

/**
 * What a Team member holds on a ladder from one Team grant: `min(maxLevel, teamLevel)` and the duties
 * whose `minTeamLevel` the Team level reaches. A Team level that is not one of the four gives nothing.
 */
export function phiTeamLadderStanding(grant: PhiTeamLadderGrant, teamLevel: unknown): PhiLadderStandingValue {
  const level = readPhiGroupMembershipLevel(teamLevel);
  if (level === null) return { level: 0, duties: 0 };
  let duties = 0;
  for (const entry of grant.duties) {
    if (isDutyBit(entry.duty) && level >= entry.minTeamLevel) duties |= 1 << entry.duty;
  }
  return { level: Math.min(grant.maxLevel, level), duties };
}

/** The effective standing from several grants: the highest level and every duty any of them gives. */
export function combinePhiLadderStandings(standings: Iterable<PhiLadderStandingValue>): PhiLadderStandingValue {
  let level = 0;
  let duties = 0;
  for (const standing of standings) {
    level = Math.max(level, readPhiGroupMembershipLevel(standing.level) ?? 0);
    duties |= standing.duties & PHI_LADDER_DUTY_MASK;
  }
  return { level, duties };
}

function checkDuties(mask: number, ladder: string, ladders: PhisKnownLadders | undefined, where: string, issues: string[]) {
  const declared = ladders?.get(ladder)?.duties;
  if (!declared) return;
  for (const bit of PHIS_DUTY_BITS) {
    if ((mask & (1 << bit)) !== 0 && !declared.has(bit)) issues.push(`${where}: duty ${bit} is not one ${ladder} declares`);
  }
}

/**
 * Reads a personal grant as a route or the CLI is handed it. With `ladders`, the ladder must be known and
 * the duties declared by it. Whether the ladder offers the level (`isPhisLadderLevelOffered`) is the
 * granting side's decision, not the grant's shape: Core answers it as a conflict (`level_not_offered`).
 */
export function readPhiLadderGrant(
  value: unknown,
  ladders?: PhisKnownLadders,
): { grant: PhiLadderGrant | null; issues: string[] } {
  const issues: string[] = [];
  if (!isPlainRecord(value)) return { grant: null, issues: ["grant: must be { ladder, level, duties }"] };
  const unknownField = Object.keys(value).find((name) => !["ladder", "level", "duties"].includes(name));
  if (unknownField !== undefined) issues.push(`grant: unknown property "${unknownField}"`);
  if (!isPhiLadderKey(value.ladder)) {
    issues.push("grant.ladder: must be a ladder key");
  } else if (ladders && !ladders.has(value.ladder)) {
    issues.push(`grant.ladder: ${value.ladder} is no ladder of this Site`);
  }
  const level = readPhiGroupMembershipLevel(value.level);
  if (level === null || level !== value.level) issues.push("grant.level: must be Member 1, Author 3, Editor 7 or Manager 15");
  const duties = value.duties;
  if (typeof duties !== "number" || !Number.isInteger(duties) || duties < 0 || (duties & ~PHI_LADDER_DUTY_MASK) !== 0) {
    issues.push("grant.duties: must be a mask of duty bits 0 to 4");
  } else if (isPhiLadderKey(value.ladder)) {
    checkDuties(duties, value.ladder, ladders, "grant.duties", issues);
  }
  if (issues.length > 0) return { grant: null, issues };
  return { grant: { ladder: value.ladder as PhiLadderKey, level: level!, duties: duties as number }, issues };
}

/**
 * Reads what a Team is to carry, as the Admin's or a Manager's route is handed it: `coreRoleFlags` within
 * `PHI_TEAM_GRANTABLE_ROLE_MASK` (a bit outside it is refused, not dropped), each ladder once, `maxLevel`
 * Member to Editor, each duty once with a valid `minTeamLevel`. With `ladders`, every ladder must be known
 * and its duties declared. Whether a ladder offers `maxLevel` is the granting side's decision, as for a
 * personal grant (`readPhiLadderGrant`).
 */
export function readPhiTeamGrants(
  value: unknown,
  ladders?: PhisKnownLadders,
): { grants: PhiTeamGrants | null; issues: string[] } {
  const issues: string[] = [];
  if (!isPlainRecord(value)) return { grants: null, issues: ["team: must be { groupId, coreRoleFlags, ladders }"] };
  const unknownField = Object.keys(value).find((name) => !["groupId", "coreRoleFlags", "ladders"].includes(name));
  if (unknownField !== undefined) issues.push(`team: unknown property "${unknownField}"`);
  const groupId = value.groupId;
  if (typeof groupId !== "number" || !Number.isSafeInteger(groupId) || groupId <= 0) issues.push("team.groupId: must be a group id");
  const flags = value.coreRoleFlags;
  if (typeof flags !== "number" || !Number.isInteger(flags) || flags < 0 || (flags & ~PHI_BASE_ROLE_MASK) !== 0) {
    issues.push("team.coreRoleFlags: must be PhiBaseRole flags");
  } else if ((flags & ~PHI_TEAM_GRANTABLE_ROLE_MASK) !== 0) {
    issues.push("team.coreRoleFlags: a Team never carries Admin, Maintainer or Staff");
  }
  const list = value.ladders;
  const read: PhiTeamLadderGrant[] = [];
  if (!Array.isArray(list)) {
    issues.push("team.ladders: must be a list");
  } else {
    const seenLadders = new Set<string>();
    list.forEach((entry: unknown, index: number) => {
      const where = `team.ladders[${index}]`;
      if (!isPlainRecord(entry)) {
        issues.push(`${where}: must be { ladder, maxLevel, duties }`);
        return;
      }
      const before = issues.length;
      const unknownEntryField = Object.keys(entry).find((name) => !["ladder", "maxLevel", "duties"].includes(name));
      if (unknownEntryField !== undefined) issues.push(`${where}: unknown property "${unknownEntryField}"`);
      const ladder = entry.ladder;
      if (!isPhiLadderKey(ladder)) {
        issues.push(`${where}.ladder: must be a ladder key`);
      } else if (seenLadders.has(ladder)) {
        issues.push(`${where}.ladder: ${ladder} is granted twice`);
      } else if (ladders && !ladders.has(ladder)) {
        issues.push(`${where}.ladder: ${ladder} is no ladder of this Site`);
      }
      if (isPhiLadderKey(ladder)) seenLadders.add(ladder);
      const maxLevel = readPhiGroupMembershipLevel(entry.maxLevel);
      if (maxLevel === null || maxLevel !== entry.maxLevel || maxLevel > PHI_LADDER_GRANTABLE_LEVEL_MAX) {
        issues.push(`${where}.maxLevel: must be Member 1, Author 3 or Editor 7; a Team never carries Manager`);
      }
      const duties: PhiTeamDutyGrant[] = [];
      if (!Array.isArray(entry.duties)) {
        issues.push(`${where}.duties: must be a list`);
      } else {
        const seenDuties = new Set<number>();
        entry.duties.forEach((duty: unknown, dutyIndex: number) => {
          const at = `${where}.duties[${dutyIndex}]`;
          if (!isPlainRecord(duty) || Object.keys(duty).some((name) => name !== "duty" && name !== "minTeamLevel")) {
            issues.push(`${at}: must be { duty, minTeamLevel }`);
            return;
          }
          if (!isDutyBit(duty.duty)) {
            issues.push(`${at}.duty: must be a duty bit 0 to 4`);
            return;
          }
          if (seenDuties.has(duty.duty)) issues.push(`${at}.duty: duty ${duty.duty} is granted twice`);
          seenDuties.add(duty.duty);
          if (isPhiLadderKey(ladder)) checkDuties(1 << duty.duty, ladder, ladders, `${at}.duty`, issues);
          const minTeamLevel = readPhiGroupMembershipLevel(duty.minTeamLevel);
          if (minTeamLevel === null || minTeamLevel !== duty.minTeamLevel) {
            issues.push(`${at}.minTeamLevel: must be Member 1, Author 3, Editor 7 or Manager 15`);
            return;
          }
          duties.push({ duty: duty.duty, minTeamLevel });
        });
      }
      if (issues.length === before && isPhiLadderKey(ladder) && maxLevel !== null) {
        read.push({ ladder, maxLevel, duties });
      }
    });
  }
  if (issues.length > 0) return { grants: null, issues };
  return { grants: { groupId: groupId as number, coreRoleFlags: flags as number, ladders: read }, issues };
}

/* ------------------------------------------------------------------------------------------------ */
/* Where a standing comes from (the user-management surface)                                       */
/* ------------------------------------------------------------------------------------------------ */

/** Where one part of a person's standing comes from: their own grant, or a Team they are in. */
export type PhiGrantOrigin =
  | { kind: "personal" }
  | { kind: "team"; groupId: number; groupName: string; teamLevel: PhiGroupMembershipFlagValue };

/** A person's Core roles: the effective flags, and which origin gives which. */
export type PhiCoreRoleStanding = {
  flags: number;
  origins: readonly { origin: PhiGrantOrigin; flags: number }[];
};

/**
 * Why a person's grants on a ladder do not count as granted: `"staff"` -- not Staff on the Site (no Core role,
 * own or a Team's, or a disabled membership), `"role"` -- without the Area role the ladder needs, `"level"` --
 * granted a level the ladder no longer offers, which counts as a lower one.
 */
export type PhiLadderInactiveReason = "staff" | "role" | "level";

/**
 * A person's standing on one ladder: the effective level and duties, and what each origin gives.
 * `inactiveReason` is null where the grants count as granted.
 */
export type PhiLadderStanding = {
  ladder: PhiLadderKey;
  level: number;
  duties: number;
  inactiveReason: PhiLadderInactiveReason | null;
  origins: readonly ({ origin: PhiGrantOrigin } & PhiLadderStandingValue)[];
};

/**
 * Everything a person holds on a Site, with its origins -- what the user-management surface shows
 * ("Accountant through Team Accounting"). The Admin holds every level and duty without a grant; the
 * surface reads that from `coreRoles.flags`, it is not listed per ladder.
 */
export type PhiUserStanding = {
  userId: number;
  coreRoles: PhiCoreRoleStanding;
  ladders: readonly PhiLadderStanding[];
};

/* ------------------------------------------------------------------------------------------------ */
/* Group invitations                                                                                */
/* ------------------------------------------------------------------------------------------------ */

/**
 * Somebody is invited into a group of any kind (`PhiSiteGroupKind`) by e-mail address, at a level up to Editor.
 *
 * Into a Team the Team's Manager and the Admin invite; into a Company or a Project its Manager, Maintainer
 * and Admin, and whoever meets the `groupWriter.requires` of the Add-on the group belongs to. Only a group
 * whose members the Site writes takes invitations (`PhisAddonGroupWriterDescriptor.members`).
 *
 * The answer is always `{ status: "sent" }`, whether the address belongs to an account or not: accounts
 * are the installation's, not the Site's, and any other answer would tell the inviter who has one.
 *
 * What accepting does depends on the kind. **Team:** an address without an account gets one, made Staff and
 * put into the Team. An existing account accepts; if it is not Staff, its acceptance becomes a request to the
 * Site's Maintainer and Admin (`PhiTeamJoinRequest`), never a membership by itself -- a Team Manager admits
 * Staff accounts only. **Company or Project:** the account with the address is a member at once. Accepting
 * makes no account and no membership of the Site: somebody without them registers first, and the invitation
 * stays open meanwhile.
 */
export type PhiGroupInvitationInput = {
  groupId: number;
  email: string;
  level: PhiGroupMembershipFlagValue;
};

export type PhiGroupInvitationAnswer = { status: "sent" };

/** Accepting, from the link in the invitation; the page is the site UI's, reached through its catch-all. */
export type PhiGroupInvitationAcceptInput = { token: string };

/**
 * `joined`: the person is in the group now (for a Team a new account made Staff, or an existing Staff account).
 * `requested`: a Team only, and an existing account that is not Staff; the Site's Maintainer or Admin decides.
 */
export type PhiGroupInvitationAcceptAnswer =
  | { outcome: "joined"; groupId: number }
  | { outcome: "requested" };

/**
 * A Team's invitation accepted and waiting for the Site's Maintainer or Admin: make the account Staff and
 * admit it, or not.
 */
export type PhiTeamJoinRequest = {
  id: number;
  groupId: number;
  groupName: string;
  userId: number;
  displayName: string | null;
  email: string;
  level: PhiGroupMembershipFlagValue;
  invitedByUserId: number;
  requestedAt: string;
};

export type PhiTeamJoinRequestDecision = { decision: "approve" | "decline" };

/** The longest e-mail address an invitation takes. */
export const PHI_GROUP_INVITATION_EMAIL_MAX = 254;

/** Reads an invitation as the route is handed it: a group id, an address, and a level Member to Editor. */
export function readPhiGroupInvitationInput(value: unknown): { input: PhiGroupInvitationInput | null; issues: string[] } {
  const issues: string[] = [];
  if (!isPlainRecord(value)) return { input: null, issues: ["invitation: must be { groupId, email, level }"] };
  const unknownField = Object.keys(value).find((name) => !["groupId", "email", "level"].includes(name));
  if (unknownField !== undefined) issues.push(`invitation: unknown property "${unknownField}"`);
  const groupId = value.groupId;
  if (typeof groupId !== "number" || !Number.isSafeInteger(groupId) || groupId <= 0) issues.push("invitation.groupId: must be a group id");
  const email = typeof value.email === "string" ? value.email.trim() : "";
  if (!email || email.length > PHI_GROUP_INVITATION_EMAIL_MAX || !/^[^\s@]+@[^\s@]+$/u.test(email)) {
    issues.push("invitation.email: must be an e-mail address");
  }
  const level = readPhiGroupMembershipLevel(value.level);
  if (level === null || level !== value.level || level > PHI_LADDER_GRANTABLE_LEVEL_MAX) {
    issues.push("invitation.level: must be Member 1, Author 3 or Editor 7");
  }
  if (issues.length > 0) return { input: null, issues };
  return { input: { groupId: groupId as number, email, level: level! }, issues };
}
