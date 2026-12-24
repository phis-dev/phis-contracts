/**
 * Confirming that a visitor reads an e-mail address: `@phis/server/email-proof:v1`.
 *
 * An Add-on asks Core to mail a six-digit code to an address a visitor typed, and Core checks the code the
 * visitor types back. A right code gives a **proof**: an opaque text the Add-on hands to the browser and shows
 * Core again later, in another request, to learn that this address was confirmed for this purpose and this one
 * undertaking. Core words and sends the mail, counts everything, and knows no account in it.
 *
 * It signs nobody in, is no second factor, confirms no account's address and is no consent: a proof shows that
 * somebody reads the mailbox, not what they agreed to.
 */

/** One thing this Add-on has people confirm an e-mail address for. */
export type PhisAddonEmailProofDescriptor = {
  /** `PHIS_EMAIL_PROOF_PURPOSE_PATTERN`; what the calls name. A code for one purpose is worth nothing for another. */
  purpose: string;
  /** For the operator, at install: what the confirmed address is needed for. 1 to 500 characters. */
  description: string;
  /**
   * One sentence Core puts into the mail, after the code: why the person is asked ("You need it to finish your
   * order."). In English, as an occasion's lines are; Core translates it. Trimmed, 1 to 300 characters, no line
   * break or control character, no `%` placeholder and nothing a mail program reads as a link
   * (`phisMailLineReadsAsLink`). Absent: Core's own sentences stand alone.
   */
  mailLine?: string;
};

export const PHIS_EMAIL_PROOF_PURPOSE_PATTERN = /^[a-z][a-z0-9.-]{0,63}$/u;
export const PHIS_ADDON_EMAIL_PROOFS_MAX = 16;
export const PHIS_ADDON_EMAIL_PROOF_DESCRIPTION_MAX = 500;
export const PHIS_ADDON_EMAIL_PROOF_MAIL_LINE_MAX = 300;

/** How many digits a code has: what a Form checks before it sends one. */
export const PHIS_EMAIL_PROOF_CODE_DIGITS = 6;
export const PHIS_EMAIL_PROOF_SUBJECT_MAX = 200;

const DESCRIPTOR_KEYS: readonly string[] = ["purpose", "description", "mailLine"];
/** `%n` has nothing to stand for, and the line is one line. */
const MAIL_LINE_REFUSED = /%|[\u0000-\u001f\u007f\u2028\u2029]/u;
const MAIL_LINE_LINK = /@|:\/\/|www\.|[\p{L}\p{N}-]\.(?:\p{L}{2,}|xn--)|\d{1,3}(?:\.\d{1,3}){3}|\b(?:mailto|tel|sms|data|javascript):/iu;

/**
 * Whether a mail program would turn something in `text` into a link: `://`, `www.`, `@`, a domain name, an IPv4
 * address or a `mailto:`, `tel:`, `sms:`, `data:` or `javascript:` scheme, read after NFKC. A `mailLine` stands
 * in a mail people trust, so the manifest reader refuses such a line, and Core asks the same of a translation
 * before it sends one.
 */
export function phisMailLineReadsAsLink(text: string): boolean {
  return MAIL_LINE_LINK.test(text.normalize("NFKC"));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && value.trim() === value;
}

/**
 * The manifest's `emailProofs`, read strictly. Absent is no purpose and no issue. That the manifest requires
 * `email-proof:v1` and states a purpose with it is judged where the whole manifest is
 * (`validatePhisAddonManifestAccess`). `emailProofs` is empty whenever there is an issue.
 */
export function readPhisAddonEmailProofs(
  value: unknown,
  where = "emailProofs",
): { emailProofs: PhisAddonEmailProofDescriptor[]; issues: string[] } {
  if (value === undefined) return { emailProofs: [], issues: [] };
  if (!Array.isArray(value)) return { emailProofs: [], issues: [`${where}: must be a list of purposes`] };
  const issues: string[] = [];
  if (value.length > PHIS_ADDON_EMAIL_PROOFS_MAX) {
    issues.push(`${where}: at most ${PHIS_ADDON_EMAIL_PROOFS_MAX} purposes`);
  }
  const purposes = new Set<string>();
  value.forEach((entry: unknown, index: number) => {
    const at = isRecord(entry) && typeof entry.purpose === "string"
      ? `${where}[${index}] (${JSON.stringify(entry.purpose)})`
      : `${where}[${index}]`;
    if (!isRecord(entry)) {
      issues.push(`${at}: must be an object with purpose, description and, if wanted, mailLine`);
      return;
    }
    for (const name of Object.keys(entry)) {
      if (!DESCRIPTOR_KEYS.includes(name)) issues.push(`${at}: unknown property "${name}"`);
    }
    if (typeof entry.purpose !== "string" || !PHIS_EMAIL_PROOF_PURPOSE_PATTERN.test(entry.purpose)) {
      issues.push(`${at}.purpose: must match ${PHIS_EMAIL_PROOF_PURPOSE_PATTERN.source}`);
    } else if (purposes.has(entry.purpose)) {
      issues.push(`${at}.purpose: is already another entry's`);
    } else {
      purposes.add(entry.purpose);
    }
    if (!isText(entry.description, PHIS_ADDON_EMAIL_PROOF_DESCRIPTION_MAX)) {
      issues.push(`${at}.description: must be a trimmed, non-empty text of at most ${PHIS_ADDON_EMAIL_PROOF_DESCRIPTION_MAX} characters`);
    }
    if (entry.mailLine !== undefined
      && (!isText(entry.mailLine, PHIS_ADDON_EMAIL_PROOF_MAIL_LINE_MAX) || MAIL_LINE_REFUSED.test(entry.mailLine)
        || phisMailLineReadsAsLink(entry.mailLine))) {
      issues.push(`${at}.mailLine: must be a trimmed, non-empty line of at most ${PHIS_ADDON_EMAIL_PROOF_MAIL_LINE_MAX} characters with no line break, no % placeholder and nothing a mail program reads as a link (://, www., @, a domain name, an IPv4 address or a mailto:, tel:, sms:, data: or javascript: scheme)`);
    }
  });
  return issues.length > 0 ? { emailProofs: [], issues } : { emailProofs: value as PhisAddonEmailProofDescriptor[], issues };
}

/** What a code and its proof belong to, beside the Site and the calling Add-on, which Core closes over. */
export type PhisEmailProofTarget = {
  /** A purpose of the manifest's `emailProofs`. */
  purpose: string;
  /**
   * The one undertaking the address is confirmed for, in the Add-on's words: its checkout's id, a form's session.
   * 1 to `PHIS_EMAIL_PROOF_SUBJECT_MAX` characters. Core keeps a keyed digest of it.
   *
   * Make it something nobody else can guess (a random UUID the visitor's browser holds). Then nobody else can use
   * up the tries of a visitor's code or replace it. A constant is allowed and gives one code per address for
   * everybody: whoever knows the address can then disturb its owner, though never confirm in their place.
   */
  subject: string;
  /** The address as typed. Core trims and lower-cases it. */
  address: string;
};

export type PhisEmailProofSendResult =
  /** The mail server took the mail. */
  | { status: "sent"; expiresAt: string; resendAfterSeconds: number }
  /** Too soon after the last code of this target, which still stands until `expiresAt`. No mail went out. */
  | { status: "wait"; expiresAt: string; retryAfterSeconds: number }
  /** A limit is reached. Which one is not said; the server's log names it. No mail went out. */
  | { status: "limited"; retryAfterSeconds: number }
  /** Not an e-mail address. */
  | { status: "invalid_address" }
  /** The mail did not go out. The next `send` may follow at once. */
  | { status: "failed" };

export type PhisEmailProofConfirmResult =
  /** `proof` is opaque, at most 128 characters of `[A-Za-z0-9_-]`; the same code answers the same proof again. */
  | { status: "confirmed"; proof: string; expiresAt: string }
  | { status: "wrong" }
  /** Over, replaced, or none was ever sent for this target: not told apart. */
  | { status: "expired" }
  | { status: "too_many_tries" }
  | { status: "limited"; retryAfterSeconds: number };

export type PhisEmailProofState = { confirmedAt: string; expiresAt: string };

/**
 * `@phis/server/email-proof:v1`. What a visitor can cause is an answer; what only the Add-on's author can cause
 * throws `PhisEmailProofError`. Instants are ISO 8601 in UTC, seconds are whole and at least 1.
 */
export type PhisEmailProofCapabilityV1 = {
  /** Mails a new code, which replaces the last one of the same target. Only while handling a route. */
  send(input: PhisEmailProofTarget & {
    /** The language the visitor reads. One the Site does not offer becomes the nearest it does, else its default. */
    locale: string;
  }): Promise<PhisEmailProofSendResult>;
  /** Judges a typed code. Spaces in it are ignored. Only while handling a route. */
  confirm(input: PhisEmailProofTarget & { code: string }): Promise<PhisEmailProofConfirmResult>;
  /**
   * Whether `proof` was given for exactly this target and still stands; `null` for anything else, whatever the
   * reason. Reads only and may be asked again: a proof is not used up. An Add-on that needs the fact for longer
   * asks once and keeps its own record. From a route, a job, a command, an event handler or a verified hook.
   */
  check(input: PhisEmailProofTarget & { proof: string }): Promise<PhisEmailProofState | null>;
};

/**
 * `invalid_input`: a purpose the manifest does not declare; an argument that is not a string; an empty or
 * over-long subject; a `locale` that is no language tag. `forbidden`: any call from an unverified hook; `send`
 * or `confirm` where no route is being handled. A malformed `code` is `wrong` and a malformed `proof` is `null`.
 */
export type PhisEmailProofErrorCode = "invalid_input" | "forbidden";

export type PhisEmailProofError = Error & { readonly name: "PhisEmailProofError"; readonly code: PhisEmailProofErrorCode };

/** Whether `error` is a refusal of `email-proof:v1` (`PhisEmailProofError`), by its `name` and `code`. */
export function isPhisEmailProofError(error: unknown): error is PhisEmailProofError {
  return error instanceof Error && error.name === "PhisEmailProofError"
    && typeof (error as { code?: unknown }).code === "string";
}
