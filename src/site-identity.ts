/**
 * The Site's own key pair: something a Site can prove it is, to whoever it chooses to prove it to.
 *
 * A paid Add-on checks its licence itself, against its vendor's licence server, and a licence is bound to
 * a Site rather than to a machine: a Site moved to another host, or restored from a backup, is still the
 * Site that bought it. What the Add-on needs for that is an identity that belongs to the Site and outlives
 * a reinstall of the Add-on -- a key the Add-on generated and kept itself is gone with its tables. So Core
 * holds one Ed25519 key pair per Site and offers two neutral helpers through `site-identity:v1`: read the
 * public half, and have Core sign something with the private half, which never leaves Core.
 *
 * **Core decides nothing about licences.** It does not know what a licence is, which vendor an Add-on
 * talks to, what was bought or whether it is valid; it signs what an Add-on hands it, under that Add-on's
 * name, and nothing it signs grants anything on this Site. Any vendor can use it, and none is preferred.
 *
 * What the identity is, and what it is not:
 * - `siteUuid` is the Site's stable identifier for this purpose: made once, with the first key, and never
 *   replaced -- not by a rotation, not by renaming the Site's key, not by a restore. A database backup
 *   restored elsewhere carries the identity along, which is intended: the restored Site is the same Site.
 *   A cloned staging Site restored from production is the same Site too, until its operator rotates it.
 * - The key is replaceable (`phis site identity rotate`). A rotation makes a new key with a new `kid`;
 *   the old public key stays readable as `previous` for `PHIS_SITE_IDENTITY_PREVIOUS_KEY_DAYS`, so a
 *   licence server can learn the new key from a statement the Site signs with it while it still knows the
 *   old one. The old private key is destroyed at the rotation and signs nothing after it.
 * - `kid` is the first 16 lowercase hex digits of SHA-256 over the raw 32-byte public key, the rule
 *   `@phis/licenses` uses for its proofs, so either side computes it from the key alone.
 *
 * **What Core signs** (`encodePhisSiteIdentitySignedText`): the UTF-8 bytes of four lines, every line
 * ending in LF (`\n`, the last one too):
 *
 * ```
 * phis-site-identity:v1
 * <the calling Add-on's id>
 * <purpose>
 * <base64url, no padding, of SHA-256 over the payload's bytes>
 * ```
 *
 * The Add-on id is Core's, taken from the caller and never from an argument, and the purpose is the
 * Add-on's own word for what the statement is. An Add-on therefore cannot make the Site sign anything in
 * another Add-on's name, and a signature made for one purpose does not verify as another. The payload is
 * covered by its digest, so it may be anything up to `PHIS_SITE_IDENTITY_PAYLOAD_MAX_BYTES`; a string is
 * signed as its UTF-8 bytes. `signedAt` in the answer is not covered: an Add-on that needs a time, a nonce
 * or the `siteUuid` bound into a statement puts it into the payload.
 *
 * A verifier reads the Site's public key (handed over by the Add-on from `read()`), rebuilds the text with
 * the Add-on id it expects and the purpose it expects, and checks the Ed25519 signature over its bytes
 * (node: `crypto.verify(null, bytes, publicKey, signature)`).
 *
 * Not a signer for packages or manifests: a `phis-signed:v1` signature (`PhisSignatureV1`, packages.ts)
 * covers another text and is made with the publisher's own key, never the Site's. The two tags keep the
 * statements apart, so a Site signature cannot be passed off as a package signature.
 */

import type { PhisSignatureAlgorithm } from "./packages.js";

/** The first line of every text the Site's key signs: what kind of statement it is, and its version. */
export const PHIS_SITE_IDENTITY_SIGNED_TAG = "phis-site-identity:v1";

/**
 * A purpose: the Add-on's own word for what a statement is (`licence.activate`, `licence.refresh`).
 * Lowercase letters, digits, `.` and `-`, a letter first, at most 64 characters -- the shape Core's own
 * event names have, so it can never hold a line break.
 */
export const PHIS_SITE_IDENTITY_PURPOSE_PATTERN = /^[a-z][a-z0-9.-]{0,63}$/u;

/** The largest payload `sign` takes, in bytes (64 KiB); a string counts as its UTF-8 bytes. */
export const PHIS_SITE_IDENTITY_PAYLOAD_MAX_BYTES = 65_536;

/** How many days after a rotation the previous public key is still read back as `previous`. */
export const PHIS_SITE_IDENTITY_PREVIOUS_KEY_DAYS = 30;

const ADDON_ID_PATTERN = /^@[^/\s]+\/[^/\s]+(?:\/[^/\s]+)*$/u;
const DIGEST_PATTERN = /^[A-Za-z0-9_-]{43}$/u;

/** One public key of the Site. `publicKey` is base64url (no padding) of the raw 32 bytes. */
export type PhisSiteIdentityKeyV1 = {
  publicKey: string;
  /** First 16 lowercase hex digits of SHA-256 over the raw public key. */
  kid: string;
  algorithm: PhisSignatureAlgorithm;
  /** ISO instant the key was made. */
  createdAt: string;
};

/** What `read()` answers: the Site's identifier and current public key, and its predecessor during the grace. */
export type PhisSiteIdentityV1 = PhisSiteIdentityKeyV1 & {
  /**
   * The Site's stable UUID for this purpose. Not the numeric `site.id` of a handler's context and not the
   * Site's key: both are local names, the first differs between installations and the second can change.
   */
  siteUuid: string;
  /**
   * The key before the last rotation, for `PHIS_SITE_IDENTITY_PREVIOUS_KEY_DAYS` after `retiredAt`; `null`
   * outside that time or when the key was never rotated. It verifies what it signed; it signs nothing more.
   */
  previous: (PhisSiteIdentityKeyV1 & { retiredAt: string }) | null;
};

/** What `sign` is handed. */
export type PhisSiteIdentitySignInput = {
  /** `PHIS_SITE_IDENTITY_PURPOSE_PATTERN`. */
  purpose: string;
  /** At most `PHIS_SITE_IDENTITY_PAYLOAD_MAX_BYTES`; a string is signed as its UTF-8 bytes. */
  payload: string | Uint8Array;
};

/** What `sign` answers. `signature` is base64url (no padding) of the 64-byte Ed25519 signature. */
export type PhisSiteIdentitySignatureV1 = {
  signature: string;
  /** The key that signed: `read().kid` at the moment of signing. */
  kid: string;
  /** ISO instant of the signing, for the Add-on's records; not part of the signed text. */
  signedAt: string;
};

/**
 * The site identity capability: `@phis/server/site-identity:v1`.
 *
 * Bound to the Site of the call and to the calling Add-on. The Site's key pair is made on the first call
 * that needs it, by Core, and kept in Core's database with the private key encrypted at rest. Refused to
 * an unverified hook, which nobody stands behind. There is no way to name another Site, to read the
 * private key, or to sign under another Add-on's id.
 */
export type PhisSiteIdentityCapabilityV1 = {
  read(): Promise<PhisSiteIdentityV1>;
  /** Throws for a purpose outside the pattern, a payload of another type, or one past the limit. */
  sign(input: PhisSiteIdentitySignInput): Promise<PhisSiteIdentitySignatureV1>;
};

/** Whether a value is a purpose `sign` takes. */
export function isPhisSiteIdentityPurpose(value: unknown): value is string {
  return typeof value === "string" && PHIS_SITE_IDENTITY_PURPOSE_PATTERN.test(value);
}

/**
 * The exact text the Site's key signs, to be signed and verified as its UTF-8 bytes: the tag, the Add-on
 * id, the purpose and the payload's digest, every line ending in `\n`. `payloadSha256` is base64url without
 * padding (43 characters) of SHA-256 over the payload's bytes; computing it is left to the caller, so this
 * package stays free of node builtins. Throws for an Add-on id, a purpose or a digest not of its shape, so
 * no field can carry a line break into the text.
 */
export function encodePhisSiteIdentitySignedText(input: { addonId: string; purpose: string; payloadSha256: string }): string {
  if (!ADDON_ID_PATTERN.test(input.addonId)) throw new Error(`${JSON.stringify(input.addonId)} is not an Add-on id.`);
  if (!isPhisSiteIdentityPurpose(input.purpose)) throw new Error(`${JSON.stringify(input.purpose)} is not a site identity purpose.`);
  if (!DIGEST_PATTERN.test(input.payloadSha256)) throw new Error("payloadSha256 is not base64url of a SHA-256.");
  return `${[PHIS_SITE_IDENTITY_SIGNED_TAG, input.addonId, input.purpose, input.payloadSha256].join("\n")}\n`;
}
