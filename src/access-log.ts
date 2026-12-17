import type { PhisClientPlatform } from "./addon.js";

/**
 * The Site's access records: `@phis/server/access-log:v1`.
 *
 * A record is one page request, normalized by Core. The first source is built in: the Site's own process
 * notes every page request in a buffer and posts it to Core (`PhiAccessBatch`, `PHI_ACCESS_RECORDS_PATH`),
 * with no file access and no log format involved. Web-server logs (the journal, a file) are further sources
 * behind the same record; their parsers are the service kind `@phis/server/service/access-log`
 * (`PhisAccessLogSourceAdapterV1` below), a contract without a Core delivery yet.
 *
 * **Core normalizes and classifies, for every source.** What a source supplies is raw (an address, a
 * User-Agent, a referrer); what a consumer reads is `PhisAccessRecord`: the browser, the system and the
 * device class, bot or not, the referring host, the language, and -- only where the Site's admin granted
 * the field -- the network prefix of the address, a daily pseudonymous visitor key and the raw User-Agent.
 * An address is never stored whole and never handed out whole.
 *
 * **Recording is the Site admin's, and so is the consumer.** Recording runs while the Site's access Module
 * is active (`PHIS_ACCESS_MODULE_ID`) *and* some Add-on holds a grant on the Site: no consumer, no
 * collection. Without a grant an Add-on reads no record at all; the grant names the optional fields
 * (`PHIS_ACCESS_FIELDS`) the Add-on may see. A manifest asking for more than was granted keeps the old
 * grant until the admin grants again.
 *
 * **Pull only.** The consumer's own scheduled job pulls (`read`) and keeps the cursor itself; Core holds no
 * consumer state, and there is no per-line event. Core's buffer is short (7 days unless the admin sets
 * otherwise, 30 at most): a consumer keeps its own aggregates.
 */

/** The Module that switches recording on for a Site; the Site's resolved config says whether it emits. */
export const PHIS_ACCESS_MODULE_ID = "@phis/ui/modules/access";

/** Where the Site posts its batches, with the Site's own key (`{ token: "site" }`). */
export const PHI_ACCESS_RECORDS_PATH = "/api/v1/access/records";

/** The most records one batch carries; a bigger one is refused whole. */
export const PHI_ACCESS_BATCH_MAX_RECORDS = 500;
/** The Site's own buffer holds at most this many records; the oldest are dropped and counted in `dropped`. */
export const PHI_ACCESS_BUFFER_MAX_RECORDS = 5_000;
/** The seconds the Site buffers before it posts, as the Site's admin sets it (resolved config `accessSendIntervalSeconds`). */
export const PHI_ACCESS_SEND_INTERVAL_MIN_SECONDS = 5;
export const PHI_ACCESS_SEND_INTERVAL_MAX_SECONDS = 300;
export const PHI_ACCESS_SEND_INTERVAL_DEFAULT_SECONDS = 10;
/** A record's `ts` must lie within this window before now, and `PHI_ACCESS_FUTURE_SKEW_MS` after it. */
export const PHI_ACCESS_PAST_WINDOW_MS = 15 * 60_000;
export const PHI_ACCESS_FUTURE_SKEW_MS = 60_000;

/** Longest path a record keeps (without query or fragment). */
export const PHIS_ACCESS_PATH_MAX_LENGTH = 1024;
/** Longest User-Agent a record carries. */
export const PHIS_ACCESS_USER_AGENT_MAX_LENGTH = 512;
/** The most records one `read` returns. */
export const PHIS_ACCESS_READ_MAX_RECORDS = 1000;
/** The longest Core keeps records; the Site's admin chooses 1 to this many days, 7 by default. */
export const PHIS_ACCESS_RETENTION_MAX_DAYS = 30;
export const PHIS_ACCESS_RETENTION_DEFAULT_DAYS = 7;

/* ---- The Site's wire: what the Site UI posts and Core answers ------------------------------------------- */

/**
 * One page request as the Site saw it. Core drops what it does not keep (the address, the raw User-Agent
 * unless granted) after normalizing.
 */
export type PhiAccessRecordInput = {
  /** Epoch milliseconds the request arrived. */
  ts: number;
  /** The `Host` the request named. Core keeps a record only for the Site's own host. */
  host: string;
  method: string;
  /** The pathname, never the query. */
  path: string;
  /**
   * The answer's status where the Site knew it before posting (a redirect, a not-found page set it on the
   * buffered record), else null.
   */
  status: number | null;
  /** The verified client address (`readPhiSiteClientIp`), or null where there is none. */
  clientAddress: string | null;
  /** At most 512 characters. */
  userAgent: string | null;
  /** The first `Accept-Language` tag. */
  language: string | null;
  /** The `Referer` as sent. Core keeps only an external host. */
  referrer: string | null;
  /** `Sec-GPC: 1`. */
  gpc: boolean;
  /** `Sec-Fetch-Dest: empty`: a client-side navigation rather than a document request. */
  navigation: boolean;
  /** The Site locale of the path prefix, or null. */
  locale: string | null;
};

/** The body of `POST /api/v1/access/records`. */
export type PhiAccessBatch = {
  /** A UUID. A batch is retried with the same id; Core answers a repeat with `duplicate`. */
  batchId: string;
  /** The Site instance that sent it ("1", "2", "single"); never an internal instance id. */
  origin: string;
  /** How many records the Site dropped since its last accepted batch because its buffer was full. */
  dropped: number;
  records: readonly PhiAccessRecordInput[];
};

/**
 * Core's answer. `disabled`: recording is off for this Site (the Module is inactive, or no Add-on holds a
 * grant); the Site drops the batch and does not retry. 429 and 503 mean retry the same batch later.
 */
export type PhiAccessBatchResult = {
  status: "accepted" | "duplicate" | "disabled";
  accepted: number;
  /** Records refused as malformed or outside the time window. */
  rejected: number;
  /** Records whose host was not the Site's own. */
  foreign: number;
};

/* ---- The record a consumer reads ------------------------------------------------------------------------- */

/** What the User-Agent says the client is. */
export const PhisAccessAgentKind = {
  Unknown: 0,
  Browser: 1,
  Bot: 2,
  /** A command-line or library client (curl, a language's HTTP client). */
  Tool: 3,
  /** An uptime or health checker. */
  Monitor: 4,
} as const;
export type PhisAccessAgentKindValue = (typeof PhisAccessAgentKind)[keyof typeof PhisAccessAgentKind];

export const PhisAccessDevice = {
  Unknown: 0,
  Desktop: 1,
  Mobile: 2,
  Tablet: 3,
} as const;
export type PhisAccessDeviceValue = (typeof PhisAccessDevice)[keyof typeof PhisAccessDevice];

/** Bit flags of `PhisAccessRecord.flags`. */
export const PhisAccessRecordFlag = {
  /** `Sec-GPC: 1`. Such a record carries no `ipPrefix`, `visitorKey` or `userAgent`, whatever was granted. */
  GlobalPrivacyControl: 1 << 0,
  /** The source cannot say whether the client sent GPC (a log format without it); treated as "no GPC". */
  GpcUnknown: 1 << 1,
  /** A client-side navigation (`Sec-Fetch-Dest: empty`), not a document request. */
  ClientNavigation: 1 << 2,
  /** A static asset, not a page. Page sources do not send these. */
  Asset: 1 << 3,
  /** An API request, not a page. */
  Api: 1 << 4,
  Mobile: 1 << 5,
  /**
   * Core saw an unusual frequency from this address or its network prefix when it ingested the record
   * (`access.burst` in the logs). A marker for statistics and abuse review; blocking stays at the web server.
   */
  Burst: 1 << 6,
} as const;

/** The kinds of source: the Site's own process, the journal, a file. */
export const PhisAccessSourceKind = {
  Site: 1,
  Journal: 2,
  File: 3,
} as const;
export type PhisAccessSourceKindValue = (typeof PhisAccessSourceKind)[keyof typeof PhisAccessSourceKind];

export type PhisAccessAgent = {
  kind: PhisAccessAgentKindValue;
  /** "Chrome", "Firefox", "Safari", "Edge", ...; empty where not a browser or unknown. */
  browser: string;
  /** The major version, or null. */
  browserMajor: number | null;
  platform: PhisClientPlatform | null;
  device: PhisAccessDeviceValue;
  /** The bot's name where `kind` is `Bot` ("Googlebot"), else null. */
  botName: string | null;
};

/** One page request, as a consumer reads it. */
export type PhisAccessRecord = {
  /** Epoch milliseconds. */
  ts: number;
  source: {
    id: number;
    kind: PhisAccessSourceKindValue;
    /** The Site instance ("1", "2", "single") or the source's label; never an internal instance id. */
    origin: string;
  };
  /** From a fixed set, else `OTHER`. */
  method: string;
  /** No query, no fragment, at most `PHIS_ACCESS_PATH_MAX_LENGTH` characters. */
  path: string;
  /** Null where the source could not know it. */
  status: number | null;
  bytes: number | null;
  durationMs: number | null;
  /** The Site locale of the path prefix, or null. */
  locale: string | null;
  /** The primary `Accept-Language` base tag (`de`), or null. */
  language: string | null;
  /** An external host only; null for none or the Site itself. */
  referrerHost: string | null;
  agent: PhisAccessAgent;
  /** `PhisAccessRecordFlag` bits. */
  flags: number;
  /** IPv4 /24 or IPv6 /48 as CIDR text (`203.0.113.0/24`). Only with the `ipPrefix` grant, else null. */
  ipPrefix: string | null;
  /**
   * 32 hex characters: HMAC-SHA256 over the UTC day's random salt, the Site, the whole address and the
   * User-Agent, cut to 16 bytes. Unlinkable across days and Sites. Only with the `visitorKey` grant.
   */
  visitorKey: string | null;
  /** The raw User-Agent, at most 512 characters. Only with the `userAgent` grant. */
  userAgent: string | null;
};

/** The optional fields of a record the Site's admin grants. The classes are always given with a grant. */
export const PHIS_ACCESS_FIELDS = ["ipPrefix", "visitorKey", "userAgent"] as const;
export type PhisAccessField = (typeof PHIS_ACCESS_FIELDS)[number];

/** The bits `phis.addon_access_log_grants.fields` and the admin route store the fields as. */
export const PhisAccessFieldBit = {
  ipPrefix: 1 << 0,
  visitorKey: 1 << 1,
  userAgent: 1 << 2,
} as const satisfies Record<PhisAccessField, number>;

/** What a manifest asks of `access-log:v1`; the Site's admin grants it, per Site. */
export type PhisAddonAccessLogAccess = {
  /** Optional fields asked for, without duplicates. Absent or empty: the classes only. */
  fields?: readonly PhisAccessField[];
};

export type PhisAccessReadInput = {
  /** The `next` of the previous answer, or null for the oldest record Core still holds. */
  after: string | null;
  /** 1 to `PHIS_ACCESS_READ_MAX_RECORDS`. */
  limit: number;
};

/** Bit flags of `PhisAccessReadResult.flags`. */
export const PhisAccessReadFlag = {
  /** The cursor was older than what Core keeps (or unknown): the answer starts at the oldest record. */
  Gap: 1 << 0,
} as const;

export type PhisAccessReadResult = {
  records: readonly PhisAccessRecord[];
  /** Pass it as `after` next time. Opaque; equal to the input where nothing was readable. */
  next: string | null;
  /** `PhisAccessReadFlag` bits. */
  flags: number;
};

export type PhisAccessSourceInfo = {
  id: number;
  kind: PhisAccessSourceKindValue;
  origin: string;
  /** Epoch milliseconds Core last stored a record from it, or null. */
  lastAt: number | null;
  /** The `ts` of the oldest record Core still holds from it, or null. */
  oldestTs: number | null;
  /** The source should have delivered by now and has not. */
  lagging: boolean;
  /** Records the source reported it dropped. */
  dropped: number;
};

/**
 * `@phis/server/access-log:v1`. Delivered to jobs, commands and routes, never to an unverified hook. Every
 * call answers only what the Site's grant for this Add-on allows; without one, `read` throws.
 *
 * The cursor is gap-free: rows carry the transaction that wrote them, and `read` answers only rows whose
 * transaction is finished for everybody, ordered by (transaction, id). A record committed late by another
 * instance is never skipped.
 */
export type PhisAccessLogCapabilityV1 = {
  read(input: PhisAccessReadInput): Promise<PhisAccessReadResult>;
  sources(): Promise<readonly PhisAccessSourceInfo[]>;
};

/* ---- Provider side: web-server log parsers (a contract without a Core delivery yet) ---------------------- */

/**
 * The fields a log format can yield, as bits (`PhisAccessLogFormat.yields`). A format without
 * `gpc` makes its records `GpcUnknown`.
 */
export const PhisAccessLogLineField = {
  ts: 1 << 0,
  host: 1 << 1,
  method: 1 << 2,
  target: 1 << 3,
  status: 1 << 4,
  bytes: 1 << 5,
  durationMs: 1 << 6,
  clientAddress: 1 << 7,
  userAgent: 1 << 8,
  referrer: 1 << 9,
  gpc: 1 << 10,
} as const;

/** Bit flags of `PhisAccessLogProbe.flags`. */
export const PhisAccessLogProbeFlag = {
  /** The implementation can parse at least one format. */
  Usable: 1 << 0,
} as const;

/** What to put into a web server's configuration so it writes the format. */
export type PhisAccessLogConfigHint = {
  /** "nginx", "apache", "caddy", "iis". */
  server: string;
  /** The configuration line or block, ready to paste. */
  line: string;
};

export type PhisAccessLogFormat = {
  key: string;
  label: string;
  /** `PhisAccessLogLineField` bits. */
  yields: number;
  /** The syslog identifier the server writes under, as a suggestion the operator may follow. */
  journalIdentifier?: string;
  configHints: readonly PhisAccessLogConfigHint[];
};

export type PhisAccessLogProbe = {
  /** `PhisAccessLogProbeFlag` bits. */
  flags: number;
  formats: readonly PhisAccessLogFormat[];
  /** Plain remarks for the operator. */
  findings: readonly string[];
};

/** At most this many lines per `parse`, of at most `PHIS_ACCESS_LOG_LINE_MAX_BYTES` bytes each. */
export const PHIS_ACCESS_LOG_PARSE_MAX_LINES = 1000;
export const PHIS_ACCESS_LOG_LINE_MAX_BYTES = 16 * 1024;
/** The deadline of `probe` and of `parse`, passed as the call's `AbortSignal`. */
export const PHIS_ACCESS_LOG_PROBE_TIMEOUT_MS = 5_000;
export const PHIS_ACCESS_LOG_PARSE_TIMEOUT_MS = 5_000;

export type PhisAccessLogParseInput = {
  format: string;
  lines: readonly string[];
  signal: AbortSignal;
};

/** What a line yielded; a field the line does not carry is null. */
export type PhisAccessLogParsedLine = {
  ts: number | null;
  host: string | null;
  method: string | null;
  target: string | null;
  status: number | null;
  bytes: number | null;
  durationMs: number | null;
  clientAddress: string | null;
  userAgent: string | null;
  referrer: string | null;
  gpc: boolean | null;
};

/** One entry per input line in input order, null where the line is unreadable. */
export type PhisAccessLogParseResult = readonly (PhisAccessLogParsedLine | null)[];

/** What Core hands the factory: one implementation of one Site, nothing else. */
export type PhisAccessLogServiceContext = {
  providerId: number;
  providerKey: string;
  siteKey: string;
};

/**
 * The adapter of `@phis/server/service/access-log`, built by the factory `(null, context)`. A pure parser:
 * it reads no file, no journal and no network; Core reads the lines and hands them over.
 */
export type PhisAccessLogSourceAdapterV1 = {
  probe(input: { signal: AbortSignal }): Promise<PhisAccessLogProbe>;
  parse(input: PhisAccessLogParseInput): Promise<PhisAccessLogParseResult>;
};
