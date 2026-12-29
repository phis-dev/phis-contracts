/**
 * Notices: Threads from Core and Add-ons to a Site's own staff, about something that needs a person.
 *
 * A setting that names a number series nobody created, a delivery that stopped, a renderer that is
 * missing: the cause is on the Site, the sender cannot fix it, and a sentence on one record is read by
 * nobody. A notice is one Thread per cause (`PhisThreadKind.Notice`), addressed by a ladder level or a
 * duty rather than by people, counted while the cause repeats and closed by its sender once it is gone.
 *
 * **An Add-on addresses only its own ladder.** The audience of a topic is declared in the manifest
 * (`PhisAddonManifestV1.notices`), sealed by the digest and checked at install against the levels and
 * duties the same manifest offers (`readPhisAddonNotices`). The call names a topic and nothing about
 * people: there is no argument through which an Add-on could name a user, a group or another ladder.
 * Core resolves who is addressed when the Thread is read, so somebody granted the level later finds it;
 * where nobody holds what the topic asks for, the Site's Admins are addressed instead. The Admin may
 * open every notice, as they hold every level of every ladder.
 *
 * The words are declared like an occasion's (`PhisAddonOccasionLine`): source texts in the manifest's
 * `sourceLocale`, `%1`, `%2`, ... standing for the parameters a line names, translated by Core for each
 * reader. A `text` parameter is inserted as written; a `path` parameter is a Site-relative path into an
 * Area (`/accounting/...`) that Core turns into a link.
 *
 * Core raises notices of its own under `@phis/server/core`, to its ladders or the Admins, in the same
 * Threads; how it declares them is Core's business and not part of this file.
 */

import { PHIS_GROUP_LEVELS, type PhisGroupLevel } from "./capabilities.js";
import type { PhisAddonOccasionLine } from "./addon.js";
import type { PhisDutyBit, PhisKnownLadder } from "./levels.js";

/** How urgent a notice is, as Core stores and the site UI reads it. */
export const PhisNoticeSeverity = {
  /** Worth knowing; a Thread only, never a mail. */
  Info: 0,
  /** Something will go wrong or is degraded until a person acts. */
  Warning: 1,
  /** Something already fails until a person acts. */
  Error: 2,
} as const;

export type PhisNoticeSeverityValue = (typeof PhisNoticeSeverity)[keyof typeof PhisNoticeSeverity];

/**
 * How a manifest names a severity. A declaration travels as text, as a declarable thread kind does, so
 * a manifest stays readable without the numbering; the order is the numbering's.
 */
export const PHIS_NOTICE_SEVERITIES = ["info", "warning", "error"] as const;

export type PhisNoticeSeverityName = (typeof PHIS_NOTICE_SEVERITIES)[number];

/** What a declared severity means, for whoever stores or compares one. */
export const PHIS_NOTICE_SEVERITY_BY_NAME: Readonly<Record<PhisNoticeSeverityName, PhisNoticeSeverityValue>> = {
  info: PhisNoticeSeverity.Info,
  warning: PhisNoticeSeverity.Warning,
  error: PhisNoticeSeverity.Error,
};

/** What is true of a notice, as bit flags. */
export const PhisNoticeFlag = {
  /**
   * Its sender closed it: the cause is gone. The Thread stays readable; the next `raise` of the same
   * topic and key reopens it in the same Thread.
   */
  Resolved: 1 << 0,
} as const;

/** The most topics one manifest declares. */
export const PHIS_ADDON_NOTICES_MAX = 32;
/** The most lines of `lines` or of `resolved`, as an occasion's. */
export const PHIS_ADDON_NOTICE_LINES_MAX = 20;
/** The longest text of a line or a description, in characters, as an occasion's. */
export const PHIS_ADDON_NOTICE_TEXT_MAX = 500;
/** A topic's name, and a parameter's: a lowercase letter, then lowercase letters, digits and `-`, at most 64. */
export const PHIS_NOTICE_TOPIC_PATTERN = /^[a-z][a-z0-9-]{0,63}$/u;
/** A key: what tells causes of one topic apart (a series kind, a domain name), at most 128 characters. */
export const PHIS_NOTICE_KEY_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,127}$/u;
/** The most unresolved notices one sender keeps open on a Site; a `raise` beyond it is refused. */
export const PHIS_NOTICES_OPEN_MAX = 50;
/** The most keys one topic keeps open on a Site; a `raise` beyond it is refused. */
export const PHIS_NOTICE_KEYS_PER_TOPIC_MAX = 20;
/** The longest value of one parameter, in characters. */
export const PHIS_NOTICE_PARAM_MAX_LENGTH = 500;

/** The audience of the Site's Admins only (`PhisAddonNoticeAudience`). */
export const PHIS_NOTICE_AUDIENCE_ADMINS = "admins" as const;

/**
 * Who on this Add-on's own ladder a topic is for. The ladder is implied: always the declaring Add-on's.
 *
 * - `level`: everybody holding at least this level; it must be a level the manifest's `levels` offers.
 * - `duty`: everybody holding this duty (its bit); it must be one of the manifest's `duties`. A Manager
 *   holds every duty of their ladder, so a duty audience includes the Managers.
 * - `"admins"`: the Site's Admins only -- the one audience of an Add-on without a ladder. A fixed value
 *   rather than an object with a yes/no field: there is nothing about it to say but that it is this one.
 *
 * Whoever the audience names, Core addresses the Site's Admins instead where nobody holds it.
 */
export type PhisAddonNoticeAudience =
  | typeof PHIS_NOTICE_AUDIENCE_ADMINS
  | { level: PhisGroupLevel; duty?: never }
  | { duty: PhisDutyBit; level?: never };

/** One value a topic's lines take, by name. */
export type PhisAddonNoticeParameter = {
  /** `PHIS_NOTICE_TOPIC_PATTERN`; unique within the topic. */
  name: string;
  /** `text` is inserted as written; `path` is a Site-relative path into an Area that Core makes a link. */
  type: "text" | "path";
};

/**
 * One topic this Add-on may raise notices about.
 *
 * Declared rather than composed at the call, as an occasion is: the words and the audience are part of
 * the manifest and therefore of the digest, so who an installed Add-on can address and what it can say
 * there is readable at install and cannot change under a running Site.
 */
export type PhisAddonNoticeDescriptor = {
  /** The topic, `PHIS_NOTICE_TOPIC_PATTERN`, unique within the manifest. One Thread per (Add-on, topic, key) on a Site. */
  name: string;
  severity: PhisNoticeSeverityName;
  audience: PhisAddonNoticeAudience;
  /** What the topic is about, for whoever reads the manifest; never shown to the audience. */
  description?: string;
  /** The Thread's subject. Source text in `sourceLocale`, translated by Core. */
  subject: PhisAddonOccasionLine;
  /** The opening message, and the message of a reopening. At least one line. */
  lines: PhisAddonOccasionLine[];
  /** The closing message `resolve` writes. At least one line. */
  resolved: PhisAddonOccasionLine[];
  /** Every value any line of the topic takes. Empty where none takes any. */
  parameters: PhisAddonNoticeParameter[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, max: number): value is string {
  return typeof value === "string" && value === value.trim() && value.length > 0 && value.length <= max;
}

const NOTICE_KEYS: readonly string[] = ["name", "severity", "audience", "description", "subject", "lines", "resolved", "parameters"];
const AUDIENCE_KEYS: readonly string[] = ["level", "duty"];
const PARAMETER_KEYS: readonly string[] = ["name", "type"];
const LINE_KEYS: readonly string[] = ["text", "parameters"];

function readLine(value: unknown, declared: ReadonlySet<string>, where: string, issues: string[]) {
  if (!isRecord(value)) {
    issues.push(`${where}: must be an object with text and, where it takes values, parameters`);
    return;
  }
  for (const name of Object.keys(value)) {
    if (!LINE_KEYS.includes(name)) issues.push(`${where}: unknown property "${name}"`);
  }
  if (!isText(value.text, PHIS_ADDON_NOTICE_TEXT_MAX)) {
    issues.push(`${where}.text: must be a trimmed, non-empty text of at most ${PHIS_ADDON_NOTICE_TEXT_MAX} characters`);
    return;
  }
  let names: unknown[] = [];
  if (value.parameters !== undefined) {
    if (!Array.isArray(value.parameters)) {
      issues.push(`${where}.parameters: must be a list of declared parameter names`);
      return;
    }
    names = value.parameters;
  }
  names.forEach((name, index) => {
    if (typeof name !== "string" || !declared.has(name)) {
      issues.push(`${where}.parameters[${index}]: ${JSON.stringify(name)} is not a parameter this topic declares`);
    }
  });
  // `%1` to `%n` for n named parameters, each used, and nothing beyond n: a placeholder without a value
  // would reach the reader as written.
  const placeholders = new Set(Array.from(value.text.matchAll(/%(\d+)/gu), (match) => Number(match[1])));
  for (let position = 1; position <= names.length; position += 1) {
    if (!placeholders.has(position)) issues.push(`${where}.text: does not use %${position}`);
  }
  for (const position of placeholders) {
    if (position < 1 || position > names.length) issues.push(`${where}.text: uses %${position}, which names no parameter`);
  }
}

function readLines(value: unknown, declared: ReadonlySet<string>, where: string, issues: string[]) {
  if (!Array.isArray(value) || value.length === 0 || value.length > PHIS_ADDON_NOTICE_LINES_MAX) {
    issues.push(`${where}: must be a list of 1 to ${PHIS_ADDON_NOTICE_LINES_MAX} lines`);
    return;
  }
  value.forEach((line, index) => readLine(line, declared, `${where}[${index}]`, issues));
}

function readAudience(value: unknown, ladder: PhisKnownLadder | null, where: string, issues: string[]) {
  if (value === PHIS_NOTICE_AUDIENCE_ADMINS) return;
  if (!isRecord(value)) {
    issues.push(`${where}: must be "${PHIS_NOTICE_AUDIENCE_ADMINS}", { level } or { duty }`);
    return;
  }
  const named = Object.keys(value);
  const unknown = named.find((name) => !AUDIENCE_KEYS.includes(name));
  if (unknown !== undefined) {
    issues.push(`${where}: unknown property "${unknown}" (an audience names no user, group or ladder)`);
    return;
  }
  if (named.length !== 1) {
    issues.push(`${where}: names exactly one of level and duty`);
    return;
  }
  if (ladder === null) {
    issues.push(`${where}: a level or duty audience needs the Add-on's own ladder; declare levels, or address "${PHIS_NOTICE_AUDIENCE_ADMINS}"`);
    return;
  }
  if (value.level !== undefined) {
    const index = (PHIS_GROUP_LEVELS as readonly unknown[]).indexOf(value.level);
    if (index < 0) {
      issues.push(`${where}.level: must be one of ${PHIS_GROUP_LEVELS.join(", ")}`);
    } else if ((ladder.levels & (1 << index)) === 0) {
      // `PhisLadderLevels` gives each level, in `PHIS_GROUP_LEVELS` order, the next bit.
      issues.push(`${where}.level: the Add-on's ladder does not offer ${String(value.level)} (its levels)`);
    }
    return;
  }
  if (typeof value.duty !== "number" || !Number.isInteger(value.duty) || !ladder.duties.has(value.duty)) {
    issues.push(`${where}.duty: ${JSON.stringify(value.duty)} is not a duty bit the Add-on's ladder declares (its duties)`);
  }
}

/**
 * Reads a manifest's `notices` and reports every violation: not a list, more than `PHIS_ADDON_NOTICES_MAX`
 * topics, an unknown property, a name off `PHIS_NOTICE_TOPIC_PATTERN` or used twice, a severity that is not
 * one of `PHIS_NOTICE_SEVERITIES`, an empty or too long text, `lines` or `resolved` empty or longer than
 * `PHIS_ADDON_NOTICE_LINES_MAX`, a line naming a parameter the topic does not declare or whose `%n`
 * disagree with the parameters it names, a parameter declared twice or of another type than `text` or
 * `path`, and an audience the Add-on may not address.
 *
 * `ladder` is the Add-on's own ladder as its manifest declares it (`phisAddonKnownLadders(manifest)` under
 * its `addonId`), null where it declares none. A `level` audience must be a level it offers, a `duty`
 * audience one of its duties; without a ladder only `"admins"` is addressable. Absent is no topics
 * and no issue. That the manifest requires `notices:v1` and states `sourceLocale` is judged where the whole
 * manifest is (`validatePhisAddonManifestAccess`). `notices` is empty whenever there is an issue.
 */
export function readPhisAddonNotices(
  value: unknown,
  ladder: PhisKnownLadder | null,
  where = "notices",
): { notices: PhisAddonNoticeDescriptor[]; issues: string[] } {
  if (value === undefined) return { notices: [], issues: [] };
  if (!Array.isArray(value)) return { notices: [], issues: [`${where}: must be a list of topics`] };
  const issues: string[] = [];
  if (value.length > PHIS_ADDON_NOTICES_MAX) {
    issues.push(`${where}: at most ${PHIS_ADDON_NOTICES_MAX} topics`);
  }
  const names = new Set<string>();
  value.forEach((entry: unknown, index: number) => {
    const at = isRecord(entry) && typeof entry.name === "string"
      ? `${where}[${index}] (${JSON.stringify(entry.name)})`
      : `${where}[${index}]`;
    if (!isRecord(entry)) {
      issues.push(`${at}: must be an object with name, severity, audience, subject, lines, resolved and parameters`);
      return;
    }
    for (const name of Object.keys(entry)) {
      if (!NOTICE_KEYS.includes(name)) issues.push(`${at}: unknown property "${name}"`);
    }
    if (typeof entry.name !== "string" || !PHIS_NOTICE_TOPIC_PATTERN.test(entry.name)) {
      issues.push(`${at}: name must match ${PHIS_NOTICE_TOPIC_PATTERN.source}`);
    } else if (names.has(entry.name)) {
      issues.push(`${at}: name is already another topic's`);
    } else {
      names.add(entry.name);
    }
    if (!(PHIS_NOTICE_SEVERITIES as readonly unknown[]).includes(entry.severity)) {
      issues.push(`${at}.severity: must be one of ${PHIS_NOTICE_SEVERITIES.join(", ")}`);
    }
    readAudience(entry.audience, ladder, `${at}.audience`, issues);
    if (entry.description !== undefined && !isText(entry.description, PHIS_ADDON_NOTICE_TEXT_MAX)) {
      issues.push(`${at}.description: must be a trimmed, non-empty text of at most ${PHIS_ADDON_NOTICE_TEXT_MAX} characters`);
    }
    const declared = new Set<string>();
    if (!Array.isArray(entry.parameters)) {
      issues.push(`${at}.parameters: must be a list, empty where no line takes a value`);
    } else {
      entry.parameters.forEach((parameter: unknown, parameterIndex: number) => {
        const parameterAt = `${at}.parameters[${parameterIndex}]`;
        if (!isRecord(parameter)) {
          issues.push(`${parameterAt}: must be { name, type }`);
          return;
        }
        for (const name of Object.keys(parameter)) {
          if (!PARAMETER_KEYS.includes(name)) issues.push(`${parameterAt}: unknown property "${name}"`);
        }
        if (typeof parameter.name !== "string" || !PHIS_NOTICE_TOPIC_PATTERN.test(parameter.name)) {
          issues.push(`${parameterAt}: name must match ${PHIS_NOTICE_TOPIC_PATTERN.source}`);
        } else if (declared.has(parameter.name)) {
          issues.push(`${parameterAt}: name is already another parameter's`);
        } else {
          declared.add(parameter.name);
        }
        if (parameter.type !== "text" && parameter.type !== "path") {
          issues.push(`${parameterAt}: type must be text or path`);
        }
      });
    }
    readLine(entry.subject, declared, `${at}.subject`, issues);
    readLines(entry.lines, declared, `${at}.lines`, issues);
    readLines(entry.resolved, declared, `${at}.resolved`, issues);
  });
  return issues.length > 0 ? { notices: [], issues } : { notices: value as PhisAddonNoticeDescriptor[], issues };
}

/** One notice of this Add-on on this Site, as the capability answers it. */
export type PhisNoticeState = {
  topic: string;
  /** Null where the topic was raised without a key. */
  key: string | null;
  severity: PhisNoticeSeverityValue;
  /** `PhisNoticeFlag`: Resolved. */
  flags: number;
  /** How often `raise` was called since it was (re)opened. */
  occurrences: number;
  firstRaisedAt: string;
  lastRaisedAt: string;
  /** When it was last resolved; null while it is open and was never resolved. */
  resolvedAt: string | null;
};

/**
 * The notices capability: `@phis/server/notices:v1`.
 *
 * Telling this Add-on's own staff that something needs a person. It works with and without an actor --
 * a job, an event handler, a route -- and is refused from an unverified hook, which may change nothing.
 * It names no participants and grants no read access: the sender never sees the Thread, who was addressed
 * or what staff replied, and `threads:v1` never reaches a Notice.
 *
 * Refused outright: a topic the manifest does not declare, a parameter the topic does not declare or a
 * declared one missing, a value longer than `PHIS_NOTICE_PARAM_MAX_LENGTH`, a key off
 * `PHIS_NOTICE_KEY_PATTERN`, and a `raise` beyond `PHIS_NOTICES_OPEN_MAX` unresolved notices of this
 * Add-on or `PHIS_NOTICE_KEYS_PER_TOPIC_MAX` keys of one topic. A repeat costs one write, so raise once
 * per run and cause, not once per record.
 */
export type PhisNoticesCapabilityV1 = {
  /**
   * Opens the Thread for (topic, key), or updates it.
   *
   * An open one gets `occurrences + 1`, `lastRaisedAt` and the new `params` -- no new message, no unread,
   * no mail. A resolved one is reopened in the same Thread with a new message from the topic's `lines`,
   * which is unread again and, for a Warning or an Error, mails the audience. While a Warning or an Error
   * stays open, Core mails its audience again once a day, so resolve it as soon as its cause is gone.
   */
  raise(input: {
    topic: string;
    /** Distinguishes causes of one topic (a series kind, a domain name); `PHIS_NOTICE_KEY_PATTERN`. Absent or null is no key. */
    key?: string | null;
    params: Readonly<Record<string, string>>;
  }): Promise<PhisNoticeState>;
  /**
   * Writes the topic's `resolved` lines and closes the notice (`PhisNoticeFlag.Resolved`). Null where none
   * is open for (topic, key): safe to repeat. `params` are the values the `resolved` lines take.
   */
  resolve(input: {
    topic: string;
    key?: string | null;
    params?: Readonly<Record<string, string>>;
  }): Promise<PhisNoticeState | null>;
  /** This Add-on's open notices on this Site, so a job resolves only what it raised. */
  listOpen(): Promise<readonly PhisNoticeState[]>;
};
