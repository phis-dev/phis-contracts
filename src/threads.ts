/**
 * Threads, in the words both ends read them with.
 *
 * A thread is a conversation between people on one Site: two colleagues, a group, two groups, or a
 * customer and a Support queue. Core stores it, the site UI renders it, and an Add-on may be handed a
 * bounded view of one -- three readers of one shape, which is why the shape lives here rather than in
 * any of them.
 *
 * It was two shapes before this file existed. The Site routes answered with database records carrying
 * addresses, `threads:v1` answered with a projection that deliberately carried none, and the Support
 * Module typed itself against the first. The same thread therefore had two descriptions, and the one a
 * reader got depended on which door they came through.
 *
 * Who may see what is not in this file and cannot be: visibility is decided in Core, per reader, and a
 * vocabulary shared with a browser is the last place to state a rule. What is here is what a visible
 * thread looks like once Core has decided it is one.
 */

import type { PhisUserProjection } from "./capabilities.js";
import type { PhisNoticeSeverityValue } from "./notices.js";

/**
 * Who a thread is between.
 *
 * The kind is fixed when the thread is opened and is not a filter over its participants: it says which
 * conversation this is, and each one is offered, or not, by the Modules a Site runs -- except `File` and
 * `Notice`, which Core always offers and which have no participants.
 */
export const PhisThreadKind = {
  /** Staff to Staff, between people who share a group. */
  Direct: 0,
  /** Inside one group, its members among themselves. */
  Group: 1,
  /** Between groups, each participating as a whole. */
  CrossGroup: 2,
  /** A requester and a Support queue's group. */
  Support: 3,
  /**
   * A person's file on a Site: Staff's record of them, one per person and Site, never readable by the
   * person. Calls, notes and what Add-ons report (an order paid, a key issued) are its messages, all
   * `Internal`, only ever added to. Support and accounting read it beside the person's Support threads.
   */
  File: 4,
  /**
   * Something on the Site that needs a person, told to its staff by Core or an Add-on
   * (`@phis/contracts/notices`): one thread per sender, topic and key, its state in
   * `PhisThreadSummary.notice`. No participants: Core addresses the Staff whose standing on the sender's
   * ladder meets the topic's audience, read when the thread is read, and the Site's Admins where nobody
   * does; the Admin may always open one. Staff read it, mark it read and reply; nobody archives an open
   * one -- it mirrors a condition only its sender can clear. `threads:v1` never reaches it.
   */
  Notice: 5,
} as const;

export type PhisThreadKindValue =
  (typeof PhisThreadKind)[keyof typeof PhisThreadKind];

/**
 * Where a thread stands.
 *
 * One row carries it, so archiving is the thread being closed for everyone in it rather than one reader
 * hiding it from themselves.
 */
export const PhisThreadStatus = {
  Open: 0,
  Archived: 1,
} as const;

export type PhisThreadStatusValue =
  (typeof PhisThreadStatus)[keyof typeof PhisThreadStatus];

/** What is true of a thread, as bit flags. */
export const PhisThreadFlag = {
  /**
   * No new messages are accepted; what is there stays readable.
   *
   * A message to a locked thread is refused with a stable code, so a surface can say why rather than show
   * a failure: Core's Site routes answer `409` with `{ error, code: PHIS_THREAD_LOCKED_ERROR_CODE }`.
   */
  Locked: 1 << 0,
} as const;

/** The code of the refusal of a message to a locked thread (`PhisThreadFlag.Locked`): HTTP 409. */
export const PHIS_THREAD_LOCKED_ERROR_CODE = "thread_locked" as const;

/**
 * What a participant is to the thread, as bit flags.
 *
 * `Requester` is the one that changes what a reader sees rather than what they may do: it marks the
 * person a Support thread is *about*, and internal messages are written past them.
 */
export const PhisThreadParticipantFlag = {
  /** The person this Support thread belongs to. At most one participant carries it. */
  Requester: 1 << 0,
  /**
   * This requester has acknowledged that the conversation is mirrored outside.
   *
   * Their messages are exported only once it is set. A customer's words are their own, and handing them
   * to a third party is not a decision Staff may take for them.
   */
  ExternalConsent: 1 << 1,
  /** Left the thread; their messages stay, and nothing new reaches them. */
  Left: 1 << 2,
  /** Still in it, without being notified. */
  Muted: 1 << 3,
} as const;

/**
 * What is true of one message, as bit flags.
 *
 * `Internal` and `Confidential` answer different questions and are deliberately independent. `Internal`
 * is *who may read it* -- Staff participants, and not the requester the note is about. `Confidential`
 * is *where it may go* -- nowhere outside Core: not to an integration, not into the body of a
 * notification, and not to an Add-on, which is handed the message with its text withheld and this flag
 * set. A customer may set it themselves, which is the case that matters: a password pasted into a
 * Support thread must be readable by the people helping and must never be mirrored anywhere.
 */
export const PhisThreadMessageFlag = {
  Internal: 1 << 0,
  Confidential: 1 << 1,
  /** Edited after it was written, at its source where it came from one. */
  Edited: 1 << 2,
  /** Withdrawn: the text is gone, the message stays so the conversation still reads. */
  Redacted: 1 << 3,
  /** Written by an integration from something outside, and therefore never exported back to it. */
  Imported: 1 << 4,
  /**
   * `sourceLang` was recognised by a translator rather than declared by whoever wrote the message.
   *
   * The difference between an assertion and a guess, which is why it is a flag and not a shrug. A writer
   * states the language from something they actually have -- a person picks the one they wrote in, an
   * integration reads a mail header or the locale of the page a form was submitted from -- and a
   * translator states what a model made of the text: right for a paragraph, a coin toss for "bongo".
   * Anything routing or counting on the column has to be able to see which of the two it is looking at.
   *
   * It is set where a translation reported a language for a message that declared none, because the
   * recognition arrives as a field on a translation that was paid for anyway and throwing it away would
   * leave the column empty for every message written in "Other language" or before the picker existed.
   * Never set by a caller: Core sets it together with the value, and a declared language is never
   * overwritten by a detected one.
   */
  LangDetected: 1 << 5,
  /**
   * Written by a person whose account has since been deleted.
   *
   * Core sets it when it deletes the account, in the same transaction that clears the author, so a reader
   * can tell "a person whose account is gone" from "no person" (`author.kind` is `system`). The author is
   * still projected as a user, with `userId` 0 and no name: draw it as a deleted account, with neither
   * avatar nor link. Never set by a caller.
   */
  AuthorRemoved: 1 << 6,
} as const;

/**
 * Which kinds of thread a Site offers at all, as bit flags.
 *
 * Not a switch anybody flips. It is the union of what the Site's active Modules declare, materialized
 * the way declared Media Space kinds are, so a Site gains a kind by running a Module that needs it. A
 * kind that stops being declared hides its threads and deletes nothing.
 */
export const PhisSiteThreadKindFlag = {
  Direct: 1 << 0,
  Group: 1 << 1,
  CrossGroup: 1 << 2,
  Support: 1 << 3,
} as const;

/**
 * How a Module names the kind it needs, in the Area preset.
 *
 * A declaration travels as text, not as a number: it is written into a published Area preset by the
 * Builder and read back by the control plane, and a stored bit would freeze the numbering of a
 * vocabulary that is still allowed to grow. Two ends therefore have to spell these identically, which
 * is why they are here and not in either of them.
 *
 * The order is the serialization order, so an unchanged selection writes byte-identically.
 */
export const PHIS_DECLARABLE_THREAD_KINDS = [
  "direct",
  "group",
  "crossGroup",
  "support",
] as const;

export type PhisDeclarableThreadKind = (typeof PHIS_DECLARABLE_THREAD_KINDS)[number];

/** What a declared name means, for whoever has to turn one into a thread or a Site flag. */
export const PHIS_THREAD_KIND_BY_DECLARATION: Readonly<
  Record<PhisDeclarableThreadKind, PhisThreadKindValue>
> = {
  direct: PhisThreadKind.Direct,
  group: PhisThreadKind.Group,
  crossGroup: PhisThreadKind.CrossGroup,
  support: PhisThreadKind.Support,
};

export const PHIS_SITE_THREAD_KIND_FLAG_BY_DECLARATION: Readonly<
  Record<PhisDeclarableThreadKind, number>
> = {
  direct: PhisSiteThreadKindFlag.Direct,
  group: PhisSiteThreadKindFlag.Group,
  crossGroup: PhisSiteThreadKindFlag.CrossGroup,
  support: PhisSiteThreadKindFlag.Support,
};

/** One thread, as a list shows it. */
export type PhisThreadSummary = {
  id: number;
  kind: PhisThreadKindValue;
  status: PhisThreadStatusValue;
  flags: number;
  subject: string | null;
  createdAt: string;
  updatedAt: string;
  latestMessageAt: string | null;
  /** `PhisThreadReaderFlag`: what holds for this reader, beside the thread's own `flags`. */
  readerFlags: number;
  /** The notice this thread carries: present exactly for `PhisThreadKind.Notice`. */
  notice?: PhisThreadNotice;
};

/**
 * A notice as a thread list and a reader show it: who raised it, about what, how often and whether it is
 * still open. The topic's words are the thread's subject and messages; this is the state beside them.
 */
export type PhisThreadNotice = {
  /** The sender: an Add-on's id, or `@phis/server/core`. */
  providerId: string;
  topic: string;
  /** Null where the topic was raised without a key. */
  key: string | null;
  severity: PhisNoticeSeverityValue;
  /** `PhisNoticeFlag`: Resolved. */
  flags: number;
  /** How often it was raised since it was (re)opened. */
  occurrences: number;
  firstRaisedAt: string;
  lastRaisedAt: string;
  /** When it was last resolved; null while it is open and was never resolved. */
  resolvedAt: string | null;
};

/** Bit flags of `PhisThreadSummary.readerFlags`; derived per reader, never stored on the thread. */
export const PhisThreadReaderFlag = {
  /** This reader has messages they have not seen. */
  Unread: 1 << 0,
} as const;

/**
 * Who is in a thread.
 *
 * A group participates as a group: its members are resolved when the thread is read, so somebody who
 * joins the group afterwards is in the conversation and somebody who leaves it is not. Expanding a
 * group into people at the moment it was named would have frozen a membership that keeps moving.
 */
export type PhisThreadParticipant =
  | { kind: "user"; user: PhisUserProjection; flags: number }
  | { kind: "group"; groupId: number; name: string; flags: number };

/**
 * Who wrote a message.
 *
 * A person is projected as a group member sees one: a display name, a company where the group discloses
 * it, never an address. An integration is not dressed up as a person -- it says which provider it is and
 * carries the outside name it is relaying, so "octocat on GitHub" reads as what it is.
 */
export type PhisThreadMessageAuthor =
  | { kind: "user"; user: PhisUserProjection }
  | {
      kind: "integration";
      providerId: string;
      externalName: string | null;
      externalUrl: string | null;
    }
  | { kind: "system" };

/**
 * A file hanging on a message.
 *
 * Readable by whoever may read the message it hangs on, which is the whole rule: it travels inside the
 * message rather than beside it, so an attachment on a note this reader is not shown is not in their
 * copy of the conversation at all. Where the bytes sit -- a person's own Space, an Add-on's -- says who
 * pays for them and who administers them, and answers nothing about who reads.
 *
 * There is no address on the Asset itself. Its delivery policy is `Internal`, and the only way to its
 * bytes is the message that names it.
 */
export type PhisThreadMessageAsset = {
  assetId: number;
  fileName: string;
  contentType: string;
  byteSize: number;
  flags: number;
  /** Where the bytes are fetched from, relative to the Site. */
  href: string;
};

export type PhisThreadMessage = {
  id: number;
  author: PhisThreadMessageAuthor;
  /** Null where the text is withheld from this reader: redacted, or confidential to an Add-on. */
  bodyText: string | null;
  bodyMarkdown: string | null;
  /**
   * The language the body is written in, as its writer declared it. Null is `not declared`.
   *
   * Never to be read as the Site's default. **The writer declares it.** A person writing on a Site picks
   * it beside the message -- the Site's languages, opening on their own, plus "Other language", which
   * declares nothing -- and the Site's thread and Support write routes take it as an optional
   * `sourceLang`. An integration declares it through `messageSourceLang` on `threads:v1` `create` and
   * `reply` and on `support:v1` `create`, from something it already knows: a mail header, the locale of
   * the page a form came from. Either way the key is stored as it resolves (`zh-CN` as `zh-Hans`) and
   * without `LangDetected`; a key the platform does not know is refused, not stored as null.
   *
   * It is also filled afterwards, by the translation of a message that declared none: the language comes
   * back as a field on a translation somebody paid for, and dropping it would keep the column empty for
   * everything written in "Other language" or before anybody was asked. Such a value carries
   * `LangDetected`, because a recognition is a guess and a declaration is not, and a declared language is
   * never overwritten by one.
   *
   * What a surface does with it is the translate link: offered where the language is unknown or differs
   * from the reader's, and not on a message already written in the reader's language.
   *
   * It sits on the message and not on the thread, because two people writing to each other in different
   * languages is the case it exists for.
   */
  sourceLang: string | null;
  flags: number;
  /** What hangs on it, in the order it was attached. Empty for a message carrying only text. */
  assets: PhisThreadMessageAsset[];
  createdAt: string;
  updatedAt: string;
};

export type PhisThreadDetail = {
  thread: PhisThreadSummary;
  participants: PhisThreadParticipant[];
  /** A window of the conversation, oldest first. */
  messages: PhisThreadMessage[];
  /** Whether older messages remain beyond the window `messages` carries. */
  hasMoreMessages: boolean;
};

/**
 * The threads capability: `@phis/server/threads:v1`.
 *
 * **With an actor, an Add-on sees what its actor sees.** Every read goes through the predicate Core
 * applies to its own thread routes, so there is no listing here a person could not have obtained
 * themselves, and no way to turn a Site's threads into something an Add-on can walk.
 *
 * **Without an actor -- a job, a verified hook, an event -- it reaches a thread it owns or one it is
 * linked to**, and nothing else. It owns the threads it opened with no actor behind it. It is linked to
 * a thread when a `resource-links:v1` row of its own carries `Synced` and points at that thread, at a
 * ticket, or at a ticket task whose thread it is -- and that row was written by a person who could see
 * the thread. The link is therefore that person's consent, for one integration and one conversation,
 * and removing it withdraws the access. There is still no listing: an actorless Add-on finds a thread by
 * the reference it recorded, never by walking.
 *
 * `Internal` messages are never handed to an actorless Add-on. `Confidential` ones arrive with their
 * text withheld, whatever the Add-on's actor could read.
 *
 * A `Notice` is never reached here, with or without an actor, and `create` refuses the kind: notices are
 * raised through `notices:v1`, and their sender does not read what staff reply.
 */
export type PhisThreadsCapabilityV1 = {
  /** The threads the acting user is in, newest activity first. Needs an actor. */
  list(options?: {
    page?: number;
    pageSize?: number;
    unreadOnly?: boolean;
  }): Promise<PhisThreadSummary[]>;
  /** One thread with a window of its messages, or null where it is not reachable. */
  get(
    threadId: number,
    options?: { messageLimit?: number; beforeMessageId?: number | null },
  ): Promise<PhisThreadDetail | null>;
  /**
   * Opens a thread.
   *
   * With no actor the thread is opened as this Add-on's own, which is what an integration reporting an
   * outside event needs and what makes the conversation reachable afterwards. Participants are named as
   * user ids, group ids, or both, and every one is checked against this Site before anything is written.
   *
   * `messageFlags` is normalized rather than trusted: `Internal` requires an actor who is Staff, and
   * `Imported` is Core's to set on what arrives through an integration.
   *
   * One exception, and only in the narrowing direction: without an actor, an Add-on may mark a message it
   * imports -- one carrying `externalRef` -- as `Internal`. What it brings in from outside is its own to
   * keep from the requester, as a maintainer's comment on an issue is; nothing it writes can be made
   * readable to more people this way, only to fewer.
   */
  create(input: {
    kind: PhisThreadKindValue;
    subject?: string | null;
    message: string;
    messageMarkdown?: string | null;
    /**
     * What the opening message is written in, where the integration knows.
     *
     * An integration's declaration, as the language picker is a person's on the Site routes
     * (`sourceLang` there): a value present is stored without `LangDetected` and is never replaced by a
     * language a translation recognises later. An integration that does not know leaves it out, and the
     * message carries null until a translation fills it, flagged `LangDetected`.
     *
     * A locale key the platform holds, aliases resolved (`zh-CN` is stored as `zh-Hans`); absent, null or
     * empty declares nothing, and anything else is refused rather than stored. Core checks that the key is
     * well-formed and not that it is true -- naming a language over text in another one misleads every
     * reader of it, and nothing contradicts the claim.
     */
    messageSourceLang?: string | null;
    messageFlags?: number;
    participantUserIds?: number[];
    participantGroupIds?: number[];
    /**
     * Files to hang on the message, from this Add-on's own Space.
     *
     * Custody follows the uploader: an Add-on attaches what it wrote through `assets:v1`, never a
     * person's file, because attaching somebody else's would put a record on their quota they did not
     * agree to carry. Who may read it is the message's answer and never the Space's -- so a file an
     * Add-on attaches is read by everyone in the conversation, and one it is shown is not thereby its
     * own.
     */
    assetIds?: number[];
    /** This Add-on's own reference for the message, unique within this Add-on. */
    externalRef?: string;
    externalAuthor?: { name: string; url?: string };
  }): Promise<PhisThreadDetail>;
  /**
   * Adds a message to a reachable thread.
   *
   * Idempotent on `externalRef` where one is given: the same reference answers with the thread as it
   * stands instead of writing a second message, which is what a webhook delivered twice needs.
   * `messageFlags` follow the terms `create` states, its exception for an imported `Internal` included.
   */
  reply(input: {
    threadId: number;
    message: string;
    messageMarkdown?: string | null;
    /** What this message is written in, on the terms `create` states. */
    messageSourceLang?: string | null;
    messageFlags?: number;
    /** Files to hang on the reply, from this Add-on's own Space. See `create`. */
    assetIds?: number[];
    externalRef?: string;
    externalAuthor?: { name: string; url?: string };
  }): Promise<PhisThreadDetail | null>;
  /** Brings more people into a reachable thread. Adds only; it never removes. */
  addParticipants(input: {
    threadId: number;
    participantUserIds?: number[];
    participantGroupIds?: number[];
  }): Promise<PhisThreadDetail | null>;
  /** Moves a reachable thread between open and archived, for everyone in it. */
  setStatus(input: {
    threadId: number;
    status: PhisThreadStatusValue;
  }): Promise<boolean>;
  /** Marks the thread read for the acting user, up to its newest message or to one named. */
  markRead(input: { threadId: number; messageId?: number | null }): Promise<boolean>;
  /**
   * The thread carrying one of this Add-on's own message references, or null.
   *
   * How an actorless Add-on arrives at a thread at all. The reference is the one it passed to `create`
   * or `reply`, so it finds its way back to a conversation it already knows about and to no other.
   */
  findByExternalRef(externalRef: string): Promise<PhisThreadDetail | null>;
  /**
   * The file of one person of this Site (`PhisThreadKind.File`), opened on first asking: the thread an
   * Add-on writes what happened with this person into, through `reply` with `messageFlags` `Internal` and
   * an `externalRef` (an event delivered twice writes once) and a resource link to its own record. Messages
   * are only ever added; an Add-on writes a new one ("order refunded") rather than changing an old one.
   * Null for a subject that is no member of this Site. Without an actor it answers only an Add-on with
   * background access to `users:v1` on this Site.
   */
  fileOf(input: { subject: string }): Promise<{ threadId: number } | null>;
  /**
   * Records that a message of a reachable thread was written out to the other system, under that
   * system's id for it. True when recorded now, false when it already was -- an event delivered twice
   * finds its first export and posts nothing.
   *
   * An exported message is never imported back: what this Add-on wrote out and then hears about again is
   * recognised by the reference and left alone.
   */
  recordExport(input: { messageId: number; externalRef: string }): Promise<boolean>;
  /** The other system's id for a message this Add-on exported, or null. */
  findExport(messageId: number): Promise<string | null>;
  /**
   * Changes a message this Add-on imported, as its source changed it: new text marks it `Edited`, `null`
   * withdraws it -- the text is gone and the message stays, `Redacted`, so the conversation still reads.
   * False where this Add-on imported nothing under that reference.
   */
  amendImported(input: { externalRef: string; message: string | null }): Promise<boolean>;
};
