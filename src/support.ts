import type { PhisSecretsCapabilityV1, PhisSettingsCapabilityV1 } from "./capabilities.js";

/**
 * The Support vocabulary Core and the Support Module must spell the same way.
 *
 * A ticket type used to be a number out of a fixed list compiled into phi-server, which settled for
 * every Site what kinds of work exist and left no room for a Site to say that one of its kinds is
 * handled in the open and another is not. The list becomes a per-Site catalogue; what stays Core's --
 * and therefore belongs here -- is what the entries in that catalogue may say about themselves.
 *
 * Two ends read these: Core, which decides what a closing issue does to a ticket and what may leave the
 * Site, and the Support Module, which shows a person the notice that goes with it before they write.
 */

/**
 * What is true of a ticket type, as bit flags.
 *
 * `External` is a flag rather than a type of its own because it cuts across every type: a bug may be
 * handled internally or in a public repository, and a type list carrying both would have to name each
 * kind twice.
 */
export const PhisSupportTicketTypeFlag = {
  /**
   * The conversation of a ticket of this type is mirrored to a linked external system.
   *
   * What still never leaves, whatever this says: internal notes, confidential messages, system messages,
   * and anything that arrived from the integration in the first place.
   */
  External: 1 << 0,
  /**
   * The work is a code change.
   *
   * It is what makes `CodeAccepted` meaningful: a type without it has no merge to wait for, so its
   * tickets are closed by a person.
   */
  CodeChange: 1 << 1,
  /**
   * A requester may choose this type when they open a ticket.
   *
   * `External` and `CodeChange` describe what happens to the work; this one describes who may ask for
   * it, and neither of the others answers that. A listing filtered by them would offer a person a type
   * whose conversation is mirrored into a repository, chosen by someone with no way to know so.
   *
   * Off by default, so a type a Site adds is Staff-only until the Site says otherwise -- the same
   * default-deny that `site_media_config.flags` uses, for the same reason. Where a requestable type also
   * carries `External`, the route that offers it says so before the person writes rather than after.
   */
  Requestable: 1 << 2,
} as const;

/**
 * What is true of one ticket, as bit flags (`support_tickets.flags`).
 *
 * `AwaitingDelivery`: the work is resolved and the fix is not in the requester's hands yet. An integration
 * that tracks releases sets it when the merge resolves the ticket, and the requester window does not start
 * until the release says the fix is out (`delivered_at`): a window that ran out before anybody could have
 * the fix would close a ticket nobody had a chance to object to.
 */
export const PhisSupportTicketFlag = {
  AwaitingDelivery: 1 << 0,
} as const;

/**
 * What is true of a Support queue, as bit flags.
 *
 * `Entry` is where work arrives when nobody named a queue. It is a mark a Site sets rather than a
 * default Core picks, because an unrouted ticket is a ticket nobody is looking at: without one, opening
 * a ticket without naming a queue is refused instead of landing wherever the first row happens to be.
 */
export const PhisSupportQueueFlag = {
  Entry: 1 << 0,
} as const;

/**
 * What is true of one entry of a ticket's history, as bit flags.
 *
 * `ActorRemoved` tells an entry whose actor was a person whose account has since been deleted from one
 * nobody did, which Core wrote itself: both carry no actor. Core sets it when it deletes the account, in
 * the same transaction that clears the actor. Never set by a caller.
 */
export const PhisSupportTicketEventFlag = {
  ActorRemoved: 1 << 0,
} as const;

/**
 * Where a ticket stands, as one value rather than as a set of flags.
 *
 * A ladder and not a bag: a ticket is at exactly one of these, and the order is the order work moves
 * in. The two waiting states are apart because they wait on different people -- a Site chasing its own
 * customer and a Site chasing itself are not the same queue to look at -- and `Resolved` stays distinct
 * from `Closed` throughout, for the reason `PhisSupportClosePolicy` gives.
 *
 * These numbers were spelled out in phis-server alone, as `SUPPORT_TICKET_STATUS_*`, while the types in
 * this file pointed at them in prose. That left every surface outside that process unable to name a
 * status it was being sent: a ticket list could show the number or invent its own table of names. The
 * server now derives its constants from these, so there is one spelling of the ladder.
 */
export const PhisSupportTicketStatus = {
  New: 0,
  Triaged: 1,
  Assigned: 2,
  InProgress: 3,
  WaitingCustomer: 4,
  WaitingInternal: 5,
  Escalated: 6,
  Resolved: 7,
  Closed: 8,
} as const;

export type PhisSupportTicketStatusValue =
  (typeof PhisSupportTicketStatus)[keyof typeof PhisSupportTicketStatus];

/** How the ticket arrived. `Internal` is a Supporter opening one on somebody's behalf. */
export const PhisSupportTicketChannel = {
  Portal: 0,
  Email: 1,
  GitHub: 2,
  Api: 3,
  Internal: 4,
} as const;

export type PhisSupportTicketChannelValue =
  (typeof PhisSupportTicketChannel)[keyof typeof PhisSupportTicketChannel];

/** How soon it wants an answer. What the Site promises per level is the Site's, not this contract's. */
export const PhisSupportTicketPriority = {
  Low: 0,
  Normal: 1,
  High: 2,
  Urgent: 3,
} as const;

export type PhisSupportTicketPriorityValue =
  (typeof PhisSupportTicketPriority)[keyof typeof PhisSupportTicketPriority];

/** How much is broken, which is not the same question as how soon somebody wants it answered. */
export const PhisSupportTicketSeverity = {
  Minor: 0,
  Major: 1,
  Critical: 2,
} as const;

export type PhisSupportTicketSeverityValue =
  (typeof PhisSupportTicketSeverity)[keyof typeof PhisSupportTicketSeverity];

/**
 * What ends a ticket of this type.
 *
 * `Resolved` and `Closed` stay distinct throughout: resolved is technically done, closed is confirmed.
 * Neither policy ever resolves a ticket because an issue was closed as not planned -- that is a decision
 * somebody took about the external work, not about the Support work, and a repository's own stale
 * automation must not be able to close a customer's ticket.
 */
export const PhisSupportClosePolicy = {
  /** A Supporter confirms. The default, and the only one available without a code change. */
  Confirm: 0,
  /**
   * The merge is acceptance.
   *
   * A merged pull request completes its task; when every engineering task is done the ticket is
   * resolved, and the requester window or a Supporter closes it. Waiting for a release instead would
   * leave a ticket open for work nobody is doing any more -- what a release adds is what is said, not
   * when the state moves.
   */
  CodeAccepted: 1,
} as const;

export type PhisSupportClosePolicyValue =
  (typeof PhisSupportClosePolicy)[keyof typeof PhisSupportClosePolicy];

/**
 * How long a resolved ticket waits for its requester before it closes itself, in days.
 *
 * The Site default, which a ticket type may narrow or widen, and `0` means the type's tickets wait for a
 * Supporter instead. The window starts when the requester could actually have the fix -- at the release
 * message where releases are tracked, at the merge otherwise -- so it is a chance to object rather than
 * a deadline for reading email.
 */
export const PHIS_SUPPORT_REQUESTER_WINDOW_DEFAULT_DAYS = 14 as const;

/**
 * A queue a Module needs the Site to have, named rather than created.
 *
 * `groupKey` names a group from the same `seed`, not a group id: what a Module declares cannot contain
 * an id, because the row it refers to does not exist until the same publish makes it. The materialization
 * resolves the two in order, which is why the order is not the Module's to script.
 *
 * A Site that runs Support needs exactly one of these marked `Entry`, and the declaration is where that
 * comes from: a Site with no Entry queue refuses a ticket that names no queue rather than dropping it
 * somewhere, and nobody should have to know that before they can answer anybody.
 */
export type PhisDeclaredSupportQueue = {
  readonly key: string;
  readonly name: string;
  readonly groupKey: string;
  /** `PhisSupportQueueFlag`. Absent is none. */
  readonly flags?: number;
};

/**
 * A ticket type a Module needs the Site to have, named rather than created.
 *
 * What a Site opens with before anybody has administered anything. It is declared without
 * `Requestable`, because a type that arrives with the Module has not been looked at by the Site yet, and
 * offering it to the public is a decision the Site takes rather than one it inherits.
 */
export type PhisDeclaredSupportTicketType = {
  readonly key: string;
  readonly name: string;
  /** `PhisSupportTicketTypeFlag`. Absent is none. */
  readonly flags?: number;
  /** Absent is `Confirm`, the only policy available without a code change. */
  readonly closePolicy?: PhisSupportClosePolicyValue;
};

/**
 * The stretch of time a requester's allowance is counted over.
 *
 * Calendar periods rather than a rolling window of days, which is the other clock Support keeps
 * (`requester_window_days`) and is deliberately not this one. That clock measures one ticket's silence,
 * where a rolling window is right because it starts when the ticket does. This is a budget, and a budget
 * a person can plan around is one whose start they can name: "five this year" is a sentence, "five in
 * any three hundred and sixty-five days" is an audit.
 */
export const PhisSupportAllowancePeriod = {
  /** No period, which is what a type without a limit has. */
  None: 0,
  /** From the first of the month. */
  Month: 1,
  /** From the first of January. */
  Year: 2,
} as const;

export type PhisSupportAllowancePeriodValue =
  (typeof PhisSupportAllowancePeriod)[keyof typeof PhisSupportAllowancePeriod];

/**
 * What one person may still ask for, of one ticket type.
 *
 * Two numbers that are not the same kind of thing, and keeping them apart is the point. `limit` is the
 * Site's periodic allowance -- it renews, and what goes unused at the end of the period is gone.
 * `granted` is a stock somebody handed over, which does not renew and is not lost at the boundary: it
 * sits there until it is used or it expires. A ticket spends the periodic allowance first and only
 * reaches the stock when that is empty, so a person who bought ten does not find them quietly eaten in a
 * month where the free five would have covered it.
 *
 * `limit` of `null` is no limit at all, and then `remaining` is `null` too -- absent rather than a large
 * number, because "unlimited" and "very many left" are different answers and a surface that cannot tell
 * them apart will eventually print one as the other.
 */
export type PhisSupportAllowance = {
  readonly typeKey: string;
  /** The periodic allowance, or `null` where this type has none. */
  readonly limit: number | null;
  readonly period: PhisSupportAllowancePeriodValue;
  /** Where the current period began, or `null` where there is no limit. */
  readonly periodStart: string | null;
  /** Tickets this person opened for themselves of this type since then. */
  readonly used: number;
  /** Still-live stock from grants: handed over, not yet spent, not expired, not revoked. */
  readonly granted: number;
  /** What they may still open, counting both, or `null` where there is no limit. */
  readonly remaining: number | null;
};

/**
 * A stock of requests handed to one person by whoever is entitled to hand it over.
 *
 * `reference` is the granting Add-on's own name for the occasion -- an order number, a contract line --
 * and it is required rather than optional because it is what makes the grant idempotent. A payment
 * provider retries its webhook; a shop that had no reference to give would grant the ten twice and have
 * no way to notice. Granting the same reference again is therefore not an error and not a second grant:
 * it answers with the one that already exists.
 */
export type PhisSupportAllowanceGrant = {
  readonly id: number;
  readonly typeKey: string;
  readonly userId: number;
  /** The Add-on that handed it over. */
  readonly providerId: string;
  readonly reference: string;
  readonly amount: number;
  /** How much of it has been spent on tickets. */
  readonly consumed: number;
  /** When it stops counting, or `null` for never. */
  readonly expiresAt: string | null;
  readonly revokedAt: string | null;
  readonly createdAt: string;
};

/**
 * One ticket, as an Add-on that is linked to it may see it.
 *
 * Without its conversation, which is the thread and is read through `threads:v1` with the reader's own
 * visibility applied -- internal notes withheld, confidential bodies withheld. Reproducing that rule
 * here would be a second answer to a question that already has one.
 *
 * The type is carried whole rather than as an id, because what an integration has to decide it decides
 * from the type: whether anything may leave the Site at all, and what ends the ticket. An Add-on asking
 * for the id and then for the type would be two calls to learn one thing.
 */
export type PhisSupportTicket = {
  id: number;
  /** Its conversation, to be read and appended to through `threads:v1`. */
  threadId: number;
  subject: string;
  /** `PhisSupportTicketStatus`: the ladder from `New` to `Closed`. */
  status: number;
  /** The queue it was taken into, or none while it is still in triage. */
  queueId: number | null;
  type: {
    id: number;
    key: string;
    /** `PhisSupportTicketTypeFlag`. */
    flags: number;
    closePolicy: PhisSupportClosePolicyValue;
  };
  /**
   * The resolution the ticket stands at, while it is `Resolved`; null at every other status.
   *
   * Opaque: compared, never parsed or built. Core issues a new one each time the ticket is resolved, so a
   * ticket reopened and resolved again carries another token, and nothing else changes it -- unlike
   * `updatedAt`, which any activity moves. It is what `announceDelivery` is asked against: an integration
   * that saw the token when the merge resolved the ticket announces the release of *that* resolution and
   * no later one.
   */
  resolutionToken: string | null;
  createdAt: string;
  updatedAt: string;
};

/**
 * What `announceDelivery` did (`PhisSupportCapabilityV1.announceDelivery`).
 *
 * - `announced`: the message is in the ticket's conversation and the requester window started, both in one
 *   transaction.
 * - `alreadyDelivered`: this resolution was delivered before -- by an earlier release, or by this same call
 *   delivered twice. Nothing was written.
 * - `resolutionChanged`: the ticket no longer stands at `expectedResolution` -- reopened, resolved again,
 *   closed -- so the release does not speak for the work it is at now. Nothing was written.
 */
export type PhisSupportDeliveryAnnouncement = "announced" | "alreadyDelivered" | "resolutionChanged";

/**
 * One piece of work on a ticket.
 *
 * An issue or a pull request hangs on a task rather than on the ticket, because one ticket may need
 * several and because resolving an issue does not resolve the Support work. A task is completed by
 * whoever did it; the ticket decides for itself when it is done.
 */
export type PhisSupportTicketTask = {
  id: number;
  ticketId: number;
  /** `SUPPORT_TICKET_TASK_TYPE_*`; `2` is engineering. */
  type: number;
  /** `SUPPORT_TICKET_TASK_STATUS_*`: open, in progress, blocked, done, canceled. */
  status: number;
  title: string;
  description: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/**
 * The Support capability: `@phis/server/support:v1`.
 *
 * The workflow record around a conversation -- the type, the queue, the status, the work -- for an
 * integration that mirrors that conversation somewhere else. It exists so that a package in its own
 * repository can reach a Site's tickets without depending on `@phis/support`, which is only the
 * Module: the tables and the rules are Core's.
 *
 * **Reach is the thread's answer, never a second one.** A ticket is readable when its thread is, which
 * for an Add-on with nobody behind it means one of the two ways in `threads:v1` has: it opened the
 * thread itself, or a person who could see the thread linked it to something of this Add-on's and
 * marked that link synced. There is no listing, and no search. An Add-on finds a ticket it was given
 * and never walks a Site's.
 *
 * **What it may not do.** It does not move a ticket's status. Closing is the ticket's own rule -- an
 * issue completes its task, and whether that resolves the Support work depends on the type's close
 * policy and on the other tasks -- so an integration that could set the status directly would be
 * deciding something it cannot see all of.
 */
export type PhisSupportCapabilityV1 = {
  /** One ticket, or null where it is out of reach or absent. */
  get(ticketId: number): Promise<PhisSupportTicket | null>;
  /** The ticket a thread belongs to, for an event that arrived naming the conversation. */
  findByThread(threadId: number): Promise<PhisSupportTicket | null>;
  /**
   * Opens a ticket, its thread owned by this Add-on.
   *
   * For work that arrived from the other side -- an issue opened in a watched repository. The type and
   * the queue are the Site's own rows and are named by key, because an id means nothing in an Add-on's
   * configuration and would not survive the Site being rebuilt.
   */
  create(input: {
    typeKey: string;
    queueKey?: string;
    subject: string;
    message: string;
    /**
     * What the opening message is written in, where the integration knows: `messageSourceLang` of
     * `threads:v1` `create`, on the same terms -- a locale key the platform holds, stored as it resolves
     * and without `LangDetected`, never replaced by a recognised language; absent, null or empty declares
     * nothing, and any other key is refused and no ticket is opened.
     */
    messageSourceLang?: string | null;
    externalRef?: string;
  }): Promise<PhisSupportTicket>;
  /** The work on one ticket, in the order the Site keeps it. */
  listTasks(ticketId: number): Promise<PhisSupportTicketTask[]>;
  /**
   * One task, or null where its ticket is out of reach or it is absent.
   *
   * The way back from a link: an integration that hears about its external record finds the link, the
   * link names a task, and the task names its ticket -- whose conversation a comment belongs in.
   */
  getTask(taskId: number): Promise<PhisSupportTicketTask | null>;
  /** Records a piece of work, which is what a linked issue hangs on. */
  addTask(input: {
    ticketId: number;
    type: number;
    title: string;
    description?: string;
  }): Promise<PhisSupportTicketTask>;
  /** Moves one task, and only the task. */
  setTaskStatus(input: { taskId: number; status: number }): Promise<PhisSupportTicketTask>;
  /**
   * Holds a resolved ticket's requester window until the fix is delivered.
   *
   * For an integration that tracks releases: the merge resolved the ticket, and the requester cannot have
   * the fix until a release carries it. False where the ticket is not resolved -- there is no window to
   * hold -- or where this resolution was delivered already: its window runs, and nothing would let go of the
   * hold again. Reopening or resolving again lets go of it.
   */
  awaitDelivery(ticketId: number): Promise<boolean>;
  /**
   * Says the fix is out: the requester window of a resolved ticket starts now. False where the ticket is
   * not resolved or this resolution was already delivered -- by this call or by `announceDelivery`.
   */
  markDelivered(ticketId: number): Promise<boolean>;
  /**
   * Says the fix is out and tells the requester so, as one step: a reply in the ticket's conversation and
   * the start of the requester window (`delivered_at`, `AwaitingDelivery` cleared) are written in one
   * transaction, or neither is.
   *
   * Core locks the ticket and compares its `resolutionToken` with `expectedResolution`: another resolution,
   * or none, answers `resolutionChanged`; a resolution already delivered answers `alreadyDelivered`. The
   * message is a reply of this Add-on to the ticket's thread, on the terms of `threads:v1` `reply` and
   * readable by the requester; `externalRef` is this Add-on's reference for it, unique within the Add-on,
   * and the same reference again answers `alreadyDelivered` rather than writing a second message -- which
   * is what a release event delivered twice needs. A resolution is delivered once, whichever way: after
   * `markDelivered` or an earlier announcement, it answers `alreadyDelivered`, and `awaitDelivery` does not
   * hold it again. A reference that already names a message of this Add-on outside this ticket's
   * conversation is refused: it is unique within the Add-on, not within the ticket.
   *
   * The same reach as every other call here: a ticket out of reach is refused. A thread that cannot take
   * the message -- locked, archived -- refuses the call as `reply` would, and the window does not start: a
   * window that ran without the notice would close a ticket on a requester who was never told.
   */
  announceDelivery(input: {
    ticketId: number;
    /** The `resolutionToken` the integration saw when the work it is announcing resolved the ticket. */
    expectedResolution: string;
    message: string;
    externalRef: string;
  }): Promise<PhisSupportDeliveryAnnouncement>;

  /**
   * What one person may still ask for, of one type.
   *
   * The read behind a "you have two left" before somebody writes, and the read a shop does before it
   * offers to sell more. It names a person, which nothing else on this capability does -- see `grant`
   * for why that is allowed here and what bounds it.
   */
  allowance(input: { userId: number; typeKey: string }): Promise<PhisSupportAllowance>;

  /**
   * Hands somebody a stock of requests.
   *
   * This is the call the rest of the allowance exists for. A Site's periodic limit is the Site's to set,
   * but "this customer bought ten more" is knowledge no part of Support has: it lives in whatever sold
   * them, and that is by design a package Support does not know about. So Support states the arithmetic
   * and lets somebody else move the number.
   *
   * **Naming a person is bounded by the Site, not by reach.** Every other call here reaches a ticket it
   * was given and walks nothing; this one takes a user id, as `groups:v1` does for the same unavoidable
   * reason -- there is no ticket yet, and the grant is about the person. The bound is the same one
   * `groups:v1` uses: the user must be a member of this Site, and an unverified hook reaches none of it.
   * What that leaves an Add-on able to do is give a member of its own Site something, which is what it
   * was installed to do.
   *
   * Granting is idempotent on `reference`; see `PhisSupportAllowanceGrant`.
   */
  grant(input: {
    userId: number;
    typeKey: string;
    amount: number;
    reference: string;
    /** ISO 8601. Absent is never.  */
    expiresAt?: string | null;
  }): Promise<PhisSupportAllowanceGrant>;

  /**
   * Takes back a stock that has not been spent, by the reference it was granted under.
   *
   * A refund, a chargeback, a contract that ended. What it does not do is undo the tickets already
   * opened against it: those are conversations somebody is having, and a payment reversed later does not
   * make them not have happened. So the unspent remainder stops counting and the spent part stands.
   *
   * An Add-on revokes only what it granted. Null where there is no such grant of its own.
   */
  revokeGrant(input: { reference: string }): Promise<PhisSupportAllowanceGrant | null>;
};

/**
 * What Core hands an implementation of `@phis/server/service/support-forwarding` when it builds one.
 *
 * Built per Site and per forward, so the context names the Site; what the implementation talks to and how
 * it signs in is its own, which is why what it reads from Core is its own configuration and nothing else.
 */
export type PhisSupportForwardingServiceContext = {
  /** The Add-on implementing the kind. */
  providerId: string;
  siteKey: string;
  /**
   * The implementation's own Site secrets and settings, the same two capabilities its hooks and jobs
   * have: where the work goes (a repository, an installation) is per-Site configuration, and so are the
   * credentials it goes with.
   */
  secrets: PhisSecretsCapabilityV1;
  settings: PhisSettingsCapabilityV1;
};

/**
 * One place an implementation can send work to: a repository, a project, a desk.
 *
 * `key` is the implementation's own name for it and comes back unchanged in `PhisSupportForwardRequest`;
 * `label` is shown to a Supporter as it is ("GitHub acme/app").
 */
export type PhisSupportForwardingTarget = {
  key: string;
  label: string;
};

/**
 * Whether this implementation can take work on this Site right now, and where.
 *
 * Asked before a Supporter is offered anything. One implementation may offer several targets -- every
 * repository its installation reaches, say -- and a Supporter chooses one per forward. `findings` say in an
 * operator's terms what does not answer when `Usable` is not set or a target is left out.
 */
export type PhisSupportForwardingProbe = {
  /** `PhisSupportForwardingProbeFlag`. */
  flags: number;
  targets: PhisSupportForwardingTarget[];
  findings: string[];
};

/** Bit flags of `PhisSupportForwardingProbe.flags`. */
export const PhisSupportForwardingProbeFlag = {
  /** The implementation can take work on this Site now. */
  Usable: 1 << 0,
} as const;

/** Bit flags of `PhisSupportForwardRequest.flags`. */
export const PhisSupportForwardRequestFlag = {
  /** The conversation follows the external record: the ticket type carries `External`. */
  Mirror: 1 << 0,
} as const;

/**
 * One ticket's work, handed over.
 *
 * `Mirror` (`flags`) is the ticket type's `External`, decided by Core and not by the implementation: where
 * it is not set the external record is opened from the title alone and nothing of the conversation follows
 * it. Where it is set, `body` is what opens it -- the ticket's first message, and only if the person who
 * wrote it agreed to it leaving the Site. What follows afterwards reaches the implementation as thread
 * events, through the synced link Core writes for it, and Core withholds there what may not leave.
 */
export type PhisSupportForwardRequest = {
  /** The target the Supporter chose, by the key the probe gave it. */
  target: string;
  ticket: { id: number; threadId: number; subject: string; typeKey: string };
  task: { title: string };
  /** `PhisSupportForwardRequestFlag`. */
  flags: number;
  body: string | null;
  /** Who forwarded it, for the external record's attribution. */
  actor: { userId: number; displayName: string | null };
  signal: AbortSignal;
};

/**
 * The external record the work now lives in.
 *
 * `type` and `state` are the implementation's own vocabulary -- an issue, a pull request, open -- and Core
 * stores them on the resource link it writes for the forward without interpreting either, as it does for
 * every link.
 */
export type PhisSupportForwardResult = {
  type: number;
  externalId: string;
  url: string | null;
  state: number | null;
};

/**
 * A record that already exists in the other system, named by a Supporter: what they pasted, as it is.
 *
 * `reference` is whatever the implementation's own people call one -- a URL, `owner/name#12` -- and each
 * implementation reads only its own. Looking one up changes nothing anywhere: whether the link is made is
 * Core's to decide afterwards, and the record hears of it only once it stands (`linked`).
 */
export type PhisSupportLinkLookup = {
  reference: string;
  signal: AbortSignal;
};

/**
 * What an implementation answers about a reference.
 *
 * - `unknown`: not one of its own; Core asks the next implementation.
 * - `refused`: its own, but no work can go there -- closed, out of the Site's reach, gone. `reason` is
 *   shown to the Supporter as it is.
 * - `linkable`: the record, as `forward` would have answered it, and what it is called there, which
 *   becomes the engineering task's title.
 */
export type PhisSupportLinkResult =
  | { status: "unknown" }
  | { status: "refused"; reason: string }
  | { status: "linkable"; record: PhisSupportForwardResult; title: string };

/**
 * A link that now stands, so the record can say where it is linked from, as a forwarded one does in its
 * body. Nothing of the conversation travels with it: a link hands nothing over by itself.
 */
export type PhisSupportLinkedNotice = {
  record: PhisSupportForwardResult;
  ticket: { id: number; threadId: number; subject: string; typeKey: string };
  /** Who linked it, for the record's attribution. */
  actor: { userId: number; displayName: string | null };
  signal: AbortSignal;
};

/**
 * The interface of `@phis/server/service/support-forwarding`, version 1.
 *
 * Whether it can take work, taking it, and linking work that is already there -- an issue somebody opened
 * in the other system before or beside the ticket: `lookup` says what a reference is, Core records the link,
 * and `linked` tells the record. A linked record is followed exactly as a forwarded one is; only how it
 * came to exist differs, and a `linked` that fails leaves the link standing.
 *
 * Everything after the hand-over is the capabilities every Add-on has -- `support:v1` to finish the engineering task the forward created,
 * `threads:v1` to answer in the conversation, `resource-links:v1` to move the link's state -- so that what
 * happens to a ticket stays Core's to decide.
 */
export interface PhisSupportForwardingAdapterV1 {
  probe(input: { signal: AbortSignal }): Promise<PhisSupportForwardingProbe>;
  forward(input: PhisSupportForwardRequest): Promise<PhisSupportForwardResult>;
  lookup(input: PhisSupportLinkLookup): Promise<PhisSupportLinkResult>;
  linked(input: PhisSupportLinkedNotice): Promise<void>;
}
