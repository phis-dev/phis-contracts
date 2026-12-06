/**
 * Signed files and the package listing: what a publisher signs, how a verifier learns whom to trust, and
 * the shape of a list of offerings a source serves (phis-server `design/DISTRIBUTION.md` section 10).
 *
 * Fixed in the contracts before anything is signed, because the first signed package freezes the bytes a
 * signature covers: Core's installer, a marketplace, the Releases Add-on and every publisher must produce
 * and check the same ones.
 *
 * **A signature covers a subject, not only bytes.** What is signed is the kind of thing, its name, its
 * version and the SHA-256 of its bytes together (`PhisSignedSubjectV1`), so a correctly signed archive of
 * one package cannot be offered as another, and a signed manifest of version 2 cannot stand in for version
 * 3. The publisher signs once, offline, at release; the signature travels beside the file -- in a listing
 * row, or as a detached document next to a file on the CDN -- and any mirror or cache may carry it without
 * touching integrity. Whoever installs or reads verifies it, never the listing.
 *
 * **The signer holds its own key; Core does not sign these.** A publisher, a marketplace or a Releases
 * Add-on keeps its Ed25519 private key itself (offline, or as its own secret) and produces
 * `PhisSignatureV1` over `encodePhisSignedPayload`. Core only verifies. The Site's key behind
 * `site-identity:v1` cannot stand in: it signs a different, domain-separated text
 * (`encodePhisSiteIdentitySignedText`, tag `phis-site-identity:v1`, the calling Add-on's id and a purpose),
 * so nothing it signs ever verifies as a `phis-signed:v1` payload, nor the other way round.
 *
 * The algorithm is Ed25519 (`PhisSignatureAlgorithm`); a further one would be a new value, which breaks
 * nobody that refuses what it does not know.
 */

/** What a signature is about: an Add-on/Module package archive, a JSON manifest that describes files, or any other file. */
export type PhisSignedSubjectKind = "package" | "manifest" | "file";

/** The signature algorithms a verifier knows. */
export type PhisSignatureAlgorithm = "ed25519";

/** The longest `name` and `version` of a signed subject, in characters. */
export const PHIS_SIGNED_SUBJECT_NAME_MAX = 214;
export const PHIS_SIGNED_SUBJECT_VERSION_MAX = 200;

/** A signing key id: letters, digits and `. _ : -`, at most 128 characters ("phisys-2026-1"). */
export const PHIS_SIGNING_KEY_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/u;

/**
 * What a signature is about.
 *
 * `name`: for a `package` the npm package name as its own `package.json` states it (`@acme/crm`), which the
 * installer compares with the package it unpacked; for a `manifest` or a `file` the name it is published
 * under (a CDN key's name, `phivision-manifest`). `version`: the package's version, or the version segment
 * it is published under. Both without whitespace or control characters. `sha256`: lowercase hex of the
 * whole file's SHA-256.
 */
export type PhisSignedSubjectV1 = {
  kind: PhisSignedSubjectKind;
  name: string;
  version: string;
  sha256: string;
};

/**
 * A signature as it travels: the subject, who signed it with which key and algorithm, when, and the
 * signature value (standard base64 of the 64 bytes Ed25519 produces). Self-describing, so the same
 * document is a listing row's `asset.signature` and a detached `<file>.sig.json` beside a file.
 *
 * A verifier checks, in this order: `alg` is one it knows; `keyId` is a key it trusts for that algorithm
 * and `signedAt` lies within the key's validity (`PhisTrustedSigningKeyV1`); the subject is the one it
 * expected (kind, name and version of what it asked for, the SHA-256 of the bytes it holds); and the
 * signature over `encodePhisSignedPayload` of these fields is valid. Any failure refuses the file.
 */
export type PhisSignatureV1 = PhisSignedSubjectV1 & {
  keyId: string;
  alg: PhisSignatureAlgorithm;
  /** ISO instant, UTC, seconds precision or finer (`2026-12-06T10:00:00Z`). */
  signedAt: string;
  value: string;
};

/**
 * A key a verifier trusts. `publicKey` is the standard base64 of the 32-byte raw Ed25519 public key.
 * `signer` names who holds the private key, for people ("phisys"). `validFrom` and `validUntil` bound the
 * `signedAt` it is accepted for; `validUntil` `null`: open. A retired key keeps verifying what it signed
 * while it was valid.
 *
 * Which keys an installation trusts is its own configuration (today: the phisys key alone); a Site may
 * publish the keys it signs with as `PhisTrustedSigningKeysV1`, which a verifier pins on first use and never
 * takes as trust by itself.
 */
export type PhisTrustedSigningKeyV1 = {
  keyId: string;
  alg: PhisSignatureAlgorithm;
  publicKey: string;
  signer: string;
  validFrom: string;
  validUntil: string | null;
};

/** A published list of signing keys. */
export type PhisTrustedSigningKeysV1 = {
  keysVersion: 1;
  keys: readonly PhisTrustedSigningKeyV1[];
};

/** The first line of every signed payload: what kind of statement the bytes are, and its version. */
export const PHIS_SIGNED_PAYLOAD_TAG = "phis-signed:v1";

const SHA256_PATTERN = /^[0-9a-f]{64}$/u;
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/u;
const TOKEN_PATTERN = /^[^\s\x00-\x1f\x7f]+$/u;
const SUBJECT_KINDS: readonly PhisSignedSubjectKind[] = ["package", "manifest", "file"];
const ALGORITHMS: readonly PhisSignatureAlgorithm[] = ["ed25519"];

/**
 * Reads a signature document, as a verifier does before anything else: every field present and of its
 * shape, nothing checked against a key yet. `issue` names the first field that is not; extra fields are
 * ignored, never refused.
 */
export function readPhisSignature(value: unknown): { signature: PhisSignatureV1 | null; issue: string | null } {
  const refuse = (issue: string) => ({ signature: null, issue });
  if (!value || typeof value !== "object" || Array.isArray(value)) return refuse("not an object");
  const entry = value as Record<string, unknown>;
  const { kind, name, version, sha256, keyId, alg, signedAt, value: signatureValue } = entry;
  if (!SUBJECT_KINDS.includes(kind as PhisSignedSubjectKind)) return refuse("kind");
  if (typeof name !== "string" || name.length > PHIS_SIGNED_SUBJECT_NAME_MAX || !TOKEN_PATTERN.test(name)) return refuse("name");
  if (typeof version !== "string" || version.length > PHIS_SIGNED_SUBJECT_VERSION_MAX || !TOKEN_PATTERN.test(version)) return refuse("version");
  if (typeof sha256 !== "string" || !SHA256_PATTERN.test(sha256)) return refuse("sha256");
  if (typeof keyId !== "string" || !PHIS_SIGNING_KEY_ID_PATTERN.test(keyId)) return refuse("keyId");
  if (!ALGORITHMS.includes(alg as PhisSignatureAlgorithm)) return refuse("alg");
  if (typeof signedAt !== "string" || !INSTANT_PATTERN.test(signedAt) || Number.isNaN(Date.parse(signedAt))) return refuse("signedAt");
  if (typeof signatureValue !== "string" || !/^[A-Za-z0-9+/]{86}==$/u.test(signatureValue)) return refuse("value");
  return {
    signature: {
      kind: kind as PhisSignedSubjectKind, name, version, sha256, keyId, alg: alg as PhisSignatureAlgorithm, signedAt,
      value: signatureValue,
    },
    issue: null,
  };
}

/**
 * The exact text a signature covers, to be signed and verified as its UTF-8 bytes: the tag and then kind,
 * name, version, sha256, keyId, alg and signedAt, each on a line of its own, every line ending in `\n`.
 * None of the fields may hold a line break -- `readPhisSignature` refuses them -- so the text is
 * unambiguous; the signature value itself is not part of it.
 */
export function encodePhisSignedPayload(signature: Omit<PhisSignatureV1, "value">): string {
  const lines = [
    PHIS_SIGNED_PAYLOAD_TAG,
    signature.kind,
    signature.name,
    signature.version,
    signature.sha256,
    signature.keyId,
    signature.alg,
    signature.signedAt,
  ];
  for (const line of lines) {
    if (/[\r\n]/u.test(line)) throw new Error("A signed payload field holds a line break.");
  }
  return `${lines.join("\n")}\n`;
}

/** The version of the package listing format (`PhisPackageListingV1.listVersion`). */
export const PHIS_PACKAGE_LISTING_VERSION = 1;

/** The `kind` of a listing row Core reads as a phis package; every other kind it steps over. */
export const PHIS_PACKAGE_LISTING_KIND = "phis.package";

/**
 * A package listing: what a source answers to a `GET` (DISTRIBUTION.md section 10). `cursor`: present
 * means there is more, absent means that was everything -- the one promise a consumer cannot repair.
 * `total` and `facets` may be left out by a source that does not know them. Unknown fields are ignored,
 * never refused; a missing optional field means "not available here".
 */
export type PhisPackageListingV1 = {
  listVersion: 1;
  source: string;
  generatedAt: string;
  /** `index` (rows without the long fields) or `full`; a source may answer either whatever was asked. */
  profile?: "index" | "full";
  rows: readonly PhisPackageListingRowV1[];
  cursor?: string;
  total?: number;
  facets?: Readonly<Record<string, Readonly<Record<string, number>>>>;
};

/**
 * One price of an offering. An entry is identified by `currency`, `model` and `period`. `amount` in minor
 * units; absent with a `url`: price on request. `prices: []` on the row says free; `prices` absent says
 * nothing.
 */
export type PhisPackageListingPrice = {
  currency: string;
  amount?: number;
  model: "one-time" | "subscription";
  /** For `subscription`. */
  period?: "day" | "week" | "month" | "year";
  /** Where it is bought: the vendor's own shop, or this Site's product page. */
  url?: string;
};

/**
 * The file a row offers. `sha256` is what installation checks the fetched bytes against, and `signature`
 * (kind `package`, name `attributes.packageName`, version the row's, the same `sha256`) what it checks the
 * publisher by; a row without a signature installs only where the operator allows unsigned packages.
 */
export type PhisPackageListingAsset = {
  url: string;
  sha256: string;
  bytes?: number;
  mediaType?: string;
  signature?: PhisSignatureV1;
};

/** What makes a row a phis package (`kind` `phis.package`). Everything phis-specific lives here. */
export type PhisPackageListingAttributes = {
  /** The npm package name; what the signature names. Required on a row that carries a signed `asset`. */
  packageName?: string;
  /** The Core versions it runs on, as a semver range. */
  phisVersion?: string;
  contributes?: readonly ("addon" | "module")[];
  /** `transported` (fetched and checked against the digest), `resolved` (a package manager fetched it), `built-in`. */
  acquisition?: "transported" | "resolved" | "built-in";
  addonId?: string;
  moduleIds?: readonly string[];
  eligibleAreas?: readonly string[];
};

/** One offering of a listing. `id`, `kind` and `name` are required; everything else is optional. */
export type PhisPackageListingRowV1 = {
  id: string;
  /** A namespaced kind anyone may define; `phis.package` (`PHIS_PACKAGE_LISTING_KIND`) is Core's. */
  kind: string;
  name: string;
  description?: string;
  version?: string;
  url?: string;
  provider?: { name: string; url?: string };
  updatedAt?: string;
  categories?: readonly string[];
  licence?: string;
  media?: readonly { role: string; url: string }[];
  prices?: readonly PhisPackageListingPrice[];
  /** Ratings of people signed in at the source; `value` from 1 to 5. */
  rating?: { value: number; count: number };
  asset?: PhisPackageListingAsset;
  /** The fields this caller did not get although they exist ("asset" for a package not yet bought). */
  restricted?: readonly string[];
  /** For `phis.package`, `PhisPackageListingAttributes`; another kind's are its own. */
  attributes?: PhisPackageListingAttributes | Readonly<Record<string, unknown>>;
};
