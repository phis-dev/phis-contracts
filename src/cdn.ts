/**
 * A Site's CDN: files published once, served from a host of their own, never through a serving process.
 *
 * Three roads lead into Core's catalogue, and all three run one pipeline in Core: the operator's
 * `phis cdn publish`, a Maintainer's upload on the Admin page `CDN`, and an Add-on's
 * import through `cdn-publish:v1`. The catalogue holds every file offered under the Site's name, so Core
 * knows all of them and can withdraw any of them -- a file Core copied into the CDN bucket
 * (`storage: "cdn"`) and a file Core only links to where its source keeps it (`storage: "link"`).
 *
 * What an Add-on reads is that catalogue, through `cdn:v1`: it can list, link and count. What it may put
 * into it is bounded by Core and not by the Add-on: `cdn-publish:v1` hands Core an address, a size and a
 * SHA-256, and Core fetches the bytes itself, from hosts the operator allowed, under a name no other
 * origin holds, and of a type the CDN serves (`PhisCdnPublishCapabilityV1`). An Add-on never streams a
 * release onto the public host, because a package that could would be a package that could plant one. The
 * one exception is small and generated: `put` takes bytes the Add-on made itself -- a signed JSON
 * manifest -- up to `PHIS_CDN_PUT_MAX_BYTES`, under the same names, types and keys. What it published it may
 * also take back (`withdraw`), and nothing else.
 *
 * A file may be Private (`PhisCdnFileFlag.Private`): bytes in a separate private bucket, no plain address,
 * and `requires` -- the products one of which a person must hold. Core decides the entitlement and mints a
 * short-lived signed address (`cdn-deliver:v1`, `PhisCdnDeliverCapabilityV1`) that the CDN host verifies; the
 * bytes never pass Core. An Add-on only says who the person is. Everything about private files is
 * optional and absent from a server that does not build it yet: a publish with `Private` is then refused
 * or throws, and an Add-on requiring `cdn-deliver:v1` is refused at install.
 *
 * A file's key is `<name>/<version>/<file>` and is its whole identity. A key is never written twice,
 * so a URL that delivered a file once delivers the same bytes for as long as it delivers anything.
 */

import type { PhisEntitlementSubject } from "./entitlements.js";
import { PHIS_SIGNED_DOWNLOAD_MAX_SECONDS, PHIS_SIGNED_DOWNLOAD_MIN_SECONDS } from "./media-storage.js";
import type { PhisProductId } from "./products.js";

/**
 * One segment of a CDN key: a name or a file name, and the version as far as the version's own pattern
 * does not widen it (`PHIS_CDN_KEY_VERSION_PATTERN`).
 *
 * No slash, nothing a URL or a shell would have to escape beyond `+`, and no dot, tilde or colon as the
 * first character. A tilde is taken anywhere after the first character, because Debian versions sort a
 * prerelease with it (`1.0.0~beta.1-1`) and a file carries its version in its name
 * (`phis_1.0.0~beta.1-1+noble_amd64.deb`). Shared so a route that receives the three segments as path
 * parameters refuses exactly what publishing refuses: each segment against its own pattern.
 */
export const PHIS_CDN_KEY_SEGMENT_PATTERN = /^[A-Za-z0-9_+-][A-Za-z0-9._+~-]{0,199}$/u;

/**
 * The version segment of a CDN key: what `PHIS_CDN_KEY_SEGMENT_PATTERN` takes, and a colon as well,
 * neither as the first character.
 *
 * A colon stands where a Debian version names its epoch (`1:2.0-1`). It is a version's alone: a name or a
 * file name with one is refused, so the colon never reaches a file system or a download's file name. A
 * slash stays refused here as everywhere -- it would make a fourth segment.
 */
export const PHIS_CDN_KEY_VERSION_PATTERN = /^[A-Za-z0-9_+-][A-Za-z0-9._+~:-]{0,199}$/u;

/**
 * The operating systems a file is for, as bits (`PhisCdnFileV1.os`). Zero: not stated.
 *
 * Several bits are one file for several systems -- a script, an archive of Java. `Other` is a system this
 * list does not name. Bit 6 is free for one more before `Other`. iOS covers iPadOS.
 */
export const PhisCdnFileOs = {
  Linux: 1 << 0,
  Windows: 1 << 1,
  MacOS: 1 << 2,
  Android: 1 << 3,
  /** iOS and iPadOS. */
  IOS: 1 << 4,
  ChromeOS: 1 << 5,
  Other: 1 << 7,
} as const;

/** Every bit `PhisCdnFileOs` names. */
export const PHIS_CDN_FILE_OS_MASK =
  PhisCdnFileOs.Linux | PhisCdnFileOs.Windows | PhisCdnFileOs.MacOS | PhisCdnFileOs.Android |
  PhisCdnFileOs.IOS | PhisCdnFileOs.ChromeOS | PhisCdnFileOs.Other;

/**
 * The processor architectures a file is for, as bits (`PhisCdnFileV1.arch`). Zero: not stated, which is
 * also what a file for every architecture states -- a script, a document, a universal binary named once.
 */
export const PhisCdnFileArch = {
  X64: 1 << 0,
  Arm64: 1 << 1,
  X86: 1 << 2,
  Arm32: 1 << 3,
  RiscV64: 1 << 4,
} as const;

/** Every bit `PhisCdnFileArch` names. */
export const PHIS_CDN_FILE_ARCH_MASK =
  PhisCdnFileArch.X64 | PhisCdnFileArch.Arm64 | PhisCdnFileArch.X86 | PhisCdnFileArch.Arm32 |
  PhisCdnFileArch.RiscV64;

/**
 * Where a catalogued file's bytes are. `cdn`: Core copied them into the Site's CDN bucket, and the CDN
 * host serves them. `link`: Core keeps the entry and the source keeps the bytes; whoever offers the file
 * sends a visitor to the source's address.
 */
export type PhisCdnFileStorage = "cdn" | "link";

/**
 * Bit flags of `PhisCdnFileV1.flags`, and of the `flags` of a publish request.
 *
 * `Private`: a gated file. Its bytes live in the Site's separate private bucket, which no public path
 * reaches, and it carries `requires`: the products one of which a person must hold. Nobody gets a plain
 * address for it (`url` is `""`); Core mints a short-lived signed one for a person it found entitled
 * (`PhisCdnDeliverCapabilityV1`). A private file is never returned to a caller that did not ask for it
 * (`PhisCdnQueryFlag.IncludePrivate`, which the manifest must declare: `PhisAddonCdnDescriptor.private`).
 */
export const PhisCdnFileFlag = {
  Private: 1 << 0,
} as const;

/** Every bit `PhisCdnFileFlag` names; a request with another bit throws (`PhisCdnError`, `invalid_input`). */
export const PHIS_CDN_FILE_FLAG_MASK = PhisCdnFileFlag.Private;

/** The most products one file requires. */
export const PHIS_CDN_REQUIRES_MAX = 20;

/**
 * Bits of the `flags` of a read (`PhisCdnQueryV1`, and the queries of `files` and `filesPage`).
 *
 * Without `IncludePrivate` a Private file reads as `null` or is not listed, whoever the caller is. With it
 * the caller needs the manifest's `cdn.private` (`PhisAddonCdnDescriptor`); without the declaration the
 * call throws `forbidden` (`PhisCdnError`).
 */
export const PhisCdnQueryFlag = {
  IncludePrivate: 1 << 0,
} as const;

/** Every bit `PhisCdnQueryFlag` names; a read with another bit throws `invalid_input`. */
export const PHIS_CDN_QUERY_FLAG_MASK = PhisCdnQueryFlag.IncludePrivate;

/** What `cdn:v1.file` is asked besides the key. */
export type PhisCdnQueryV1 = {
  /** `PhisCdnQueryFlag`. Absent: 0. */
  flags?: number;
};

/**
 * Why `cdn:v1` or `cdn-deliver:v1` refused a call by throwing (`PhisCdnError.code`). A refusal a caller
 * could not have known is not thrown: publishing and minting answer it as a result.
 *
 * - `invalid_input`: not of the contract's shape -- a key that is no key, a bit nothing names, a TTL
 *   outside its bounds, a `requires` over `PHIS_CDN_REQUIRES_MAX`.
 * - `forbidden`: the manifest did not declare it -- `IncludePrivate` or `grantCounts` without
 *   `cdn.private` -- or the caller is an unverified hook. (A `subject` other than the acting user's
 *   without `cdn.deliver.onBehalf` is a mint result, `on-behalf-refused`, not this.)
 *
 * May grow in a minor release; an unknown code is a refusal like any other.
 */
export type PhisCdnErrorCode = "invalid_input" | "forbidden";

/**
 * What every thrown refusal of the CDN capabilities is: an `Error` whose `name` is `"PhisCdnError"` and whose
 * `code` says why. Read it with `isPhisCdnError`, never with `instanceof` or the message.
 */
export type PhisCdnError = Error & { readonly name: "PhisCdnError"; readonly code: PhisCdnErrorCode };

/** Whether `error` is a refusal of the CDN capabilities (`PhisCdnError`), by its `name` and `code`. */
export function isPhisCdnError(error: unknown): error is PhisCdnError {
  return error instanceof Error && error.name === "PhisCdnError"
    && typeof (error as { code?: unknown }).code === "string";
}

/** The most files one `filesPage` answers; also the default and the cap of `files`. */
export const PHIS_CDN_FILES_PAGE_MAX = 500;

/** One published file, as `cdn:v1` hands it over. */
export type PhisCdnFileV1 = {
  /** `<name>/<version>/<file>`. */
  key: string;
  name: string;
  version: string;
  fileName: string;
  sizeBytes: number;
  /**
   * Lowercase hex of the whole file's SHA-256: computed by Core for a file it stored, stated by the source
   * for a link -- a link is never recorded without one.
   */
  sha256: string;
  contentType: string;
  /** ISO instant. */
  publishedAt: string;
  /**
   * The file's public address: for `storage: "cdn"` the CDN's base URL and the encoded key, for
   * `storage: "link"` the source's address, which Core recorded when the file was linked. Everything
   * `cdn:v1` lists without `IncludePrivate` is publicly addressable here. For a Private file it is the
   * empty string: there is no plain address, only a minted one (`PhisCdnDeliverCapabilityV1`).
   */
  url: string;
  /**
   * Where the bytes are (`PhisCdnFileStorage`). A server from 0.8.1 on always states it; absent, from an
   * older one, the file is `cdn` -- the only kind there was.
   */
  storage?: PhisCdnFileStorage;
  /**
   * The operating systems the file is for, as `PhisCdnFileOs` bits; 0 where nobody stated them. A server
   * from 0.8.1 on always states it; absent reads as 0.
   */
  os?: number;
  /**
   * The architectures the file is for, as `PhisCdnFileArch` bits; 0 where nobody stated them. A server
   * from 0.8.1 on always states it; absent reads as 0.
   */
  arch?: number;
  /**
   * `PhisCdnFileFlag` bits; absent reads as 0 (a server before 0.14 sets none). A listing an Add-on hands to
   * the public -- a public hook such as the Releases Add-on's `cdn-files`, a download page, an update
   * feed -- skips every file with `Private` set, whatever it was given, unless it states in its own
   * contract that names of gated files are public.
   */
  flags?: number;
  /**
   * The products one of which a person must hold to be handed the file: `1..PHIS_CDN_REQUIRES_MAX` on a
   * Private file, any-of, `[]` on a public one. Absent from servers before 0.14. Core decides the
   * entitlement (`entitlements:v1`, `Entitled` or `InGrace`); an Add-on only says who the person is.
   */
  requires?: readonly PhisProductId[];
};

/**
 * The CDN capability: `@phis/server/cdn:v1`.
 *
 * Bound to the Site of the call. A Site without a CDN is not an error: `configured()` answers false and
 * every read answers empty, so an Add-on can offer CDN files wherever the operator set one up and stay
 * silent elsewhere. A file somebody withdrew is not listed and reads as null, whether or not its bytes
 * are still anywhere. Copied and linked files are read alike; `storage` tells them apart.
 */
export type PhisCdnCapabilityV1 = {
  /** Whether this Site has a CDN at all. */
  configured(): Promise<boolean>;
  /**
   * One file by its key, or null when it was never published or has been withdrawn -- and, without
   * `PhisCdnQueryFlag.IncludePrivate`, when it is Private.
   */
  file(key: string, query?: PhisCdnQueryV1): Promise<PhisCdnFileV1 | null>;
  /**
   * The Site's offered files, ordered by name, then newest first within a name.
   *
   * `name` narrows to one name; `limit` defaults to and is capped at 500. A catalogue larger than that is
   * cut without saying so: read it with `filesPage`.
   */
  files(query?: { name?: string; limit?: number; flags?: number }): Promise<PhisCdnFileV1[]>;
  /**
   * `files` a page at a time, in the same order: `limit` defaults to 100 and is at most
   * `PHIS_CDN_FILES_PAGE_MAX`; `cursor` is the answer's, `null` on the last page, and opaque. A public
   * listing passes the cursor on rather than stopping at one page.
   */
  filesPage(query?: { name?: string; limit?: number; cursor?: string | null; flags?: number }): Promise<{
    files: PhisCdnFileV1[];
    cursor: string | null;
  }>;
  /**
   * How often Core minted an address for each Private file, in `[since, until)` (ISO instants; `until`
   * absent: now): `grants` counts mints without `PhisCdnMintFlag.Resume`, `subjects` the distinct subjects
   * among them. Core's own count, kept per mint -- not what a client then downloaded. A key that is not a
   * Private file of this Site, or has no grant in the window, is answered with zeros or left out
   * (`keys` absent: every Private file with grants). Needs the manifest's `cdn.private`; without it the
   * call throws `forbidden` (`PhisCdnError`).
   */
  grantCounts(query: {
    keys?: readonly string[];
    since: string;
    until?: string;
  }): Promise<readonly { key: string; grants: number; subjects: number }[]>;
};

/**
 * A file an Add-on asks Core to fetch and publish (`PhisCdnPublishCapabilityV1.import`).
 *
 * Core fetches `url` itself: https on port 443 only, no credentials in the address, at most five
 * redirects, every host on the way on the operator's import host list, never a private, loopback or
 * link-local address. What the source answers is read once, hashed as it is read, and compared before
 * the upload is completed; nothing of it is kept where it does not match.
 *
 * A private source -- a release asset of a private repository -- is not supported yet. It is meant to
 * arrive as a further optional field, `credential`, naming one of the calling Add-on's own declared
 * secrets (never the value), which Core would send to the first host alone. Adding an optional field
 * breaks no caller, so the field is not reserved here; until it exists, a source that needs a credential
 * fails as `source-failed`. A link (`PhisCdnLinkRequestV1`) can never be private: a visitor follows it
 * without the Site's credentials.
 *
 * A request that is not of this shape -- a size that is not a positive integer, a `sha256` that is not
 * 64 lowercase hex digits, an address that does not parse, bits `PhisCdnFileOs` or `PhisCdnFileArch` do
 * not name -- is a fault of the caller and throws; a refusal answers what the caller could not know.
 */
export type PhisCdnImportRequestV1 = {
  /** Checked against `PHIS_CDN_KEY_SEGMENT_PATTERN`; `api` is reserved and refused as `invalid-key`. */
  name: string;
  /** Checked against `PHIS_CDN_KEY_VERSION_PATTERN`. */
  version: string;
  /** Checked against `PHIS_CDN_KEY_SEGMENT_PATTERN`. */
  fileName: string;
  /** Where Core fetches the file: https only, every hop on the operator's import host list. */
  url: string;
  /** What the source states. A different length aborts the import as `size-mismatch`. */
  sizeBytes: number;
  /**
   * Lowercase hex of the SHA-256 as the source states it; null where the source states none (an older
   * GitHub release asset). A different hash aborts the import as `checksum-mismatch`. Core records the
   * hash it computed either way.
   */
  sha256: string | null;
  /**
   * Absent: the type the file name's extension stands for. HTML, SVG, XML and JavaScript are refused as
   * `content-type-refused`, as `phis cdn publish` refuses them, and so is a source that answers HTML.
   */
  contentType?: string;
  /** `PhisCdnFileOs` bits. Absent: 0, not stated. */
  os?: number;
  /** `PhisCdnFileArch` bits. Absent: 0, not stated. */
  arch?: number;
  /**
   * `PhisCdnFileFlag` bits. Absent: 0, a public file. `Private` stores the bytes in the private bucket and
   * needs `requires`; a Site without one answers `private-not-configured`.
   */
  flags?: number;
  /**
   * The products one of which the person must hold: required, `1..PHIS_CDN_REQUIRES_MAX`, products Core
   * knows, with `Private`; refused without it (`requires-invalid`).
   */
  requires?: readonly PhisProductId[];
};

/**
 * Why Core did not publish a file it was asked to import.
 *
 * - `not-configured`: the Site has no CDN.
 * - `invalid-key`: a segment does not hold its pattern, or the name is reserved (`api`).
 * - `name-not-yours`: the name holds files of another origin -- the operator's, a Maintainer's upload,
 *   another Add-on's. An Add-on imports only under a name that is new or holds nothing but its own.
 * - `key-taken`: the key is published with other bytes (another SHA-256), or was and has been withdrawn.
 *   Keys are never written twice; asking again answers the same.
 * - `busy`: an upload of this key is open elsewhere.
 * - `host-not-allowed`: the address, or a redirect, leaves https or the operator's import host list.
 * - `content-type-refused`: a type the CDN does not serve.
 * - `too-large`: larger than one object the Site's Media settings allow (`max_object_bytes`).
 * - `quota-exceeded`: storing it would pass the quota of the Site's Space, which copied CDN files count
 *   in, or the operator's limit on the Site's whole media library; `message` says which. Where neither is
 *   set there is no such refusal.
 * - `size-mismatch`, `checksum-mismatch`: the source delivered other bytes than it stated.
 * - `source-failed`: the source did not deliver -- an HTTP status, a timeout, DNS, too many redirects.
 * - `storage-failed`: the CDN's storage did not take it.
 * - `private-not-configured`: `Private` on a Site whose CDN has no private bucket or no signing secret.
 * - `requires-invalid`: `requires` empty with `Private`, given without it, longer than
 *   `PHIS_CDN_REQUIRES_MAX`, naming a product Core does not know, or naming one twice.
 * - `link-not-private`: `Private` asked of a link, which a visitor follows without the Site's credentials.
 */
export type PhisCdnImportRefusalV1 =
  | "not-configured"
  | "invalid-key"
  | "name-not-yours"
  | "key-taken"
  | "busy"
  | "host-not-allowed"
  | "content-type-refused"
  | "too-large"
  | "quota-exceeded"
  | "size-mismatch"
  | "checksum-mismatch"
  | "source-failed"
  | "storage-failed"
  | "private-not-configured"
  | "requires-invalid"
  | "link-not-private";

/** What an import or a link that succeeded says besides the file, as bits (`flags` of the result). */
export const PhisCdnPublishResultFlags = {
  /**
   * The key was in the catalogue already with the same SHA-256 -- and, for a link, as a link with the same
   * size -- so nothing was fetched or stored; the file answered is the one that was there. A link asked for
   * from another address of those bytes now points there (`url`), since a visitor gets the same file; that
   * is all a repeated call records. What makes a call safe to repeat: a job that lost its lease asks again
   * and is told so.
   */
  Already: 1 << 0,
} as const;

/** What an import answers. `flags`: `PhisCdnPublishResultFlags`, 0 for a file published by this call. */
export type PhisCdnImportResultV1 =
  | { ok: true; file: PhisCdnFileV1; flags: number }
  | { ok: false; refusal: PhisCdnImportRefusalV1; message: string };

/**
 * A file an Add-on asks Core to record as a link (`PhisCdnPublishCapabilityV1.link`): the fields of an
 * import, without bytes moving.
 *
 * Core fetches nothing. It records the entry under the Site's name with the size and SHA-256 the source
 * states, so it knows every file offered there and can withdraw it like a copied one; whoever offers the
 * file sends a visitor to `url`. Without a SHA-256 there is no link: a visitor's download has to be
 * checkable against what the Site announced.
 *
 * A request that is not of this shape throws, as for `PhisCdnImportRequestV1`.
 */
export type PhisCdnLinkRequestV1 = Omit<PhisCdnImportRequestV1, "sha256"> & {
  /** Lowercase hex of the SHA-256 as the source states it. Required: a link is never recorded without. */
  sha256: string;
};

/**
 * Why Core did not record a link: those of an import that can apply where nothing is fetched or stored.
 *
 * `host-not-allowed` applies as for an import -- the address must be https and its host on the
 * operator's import host list -- because Core does not send a visitor under the Site's name anywhere the
 * operator has not named. `too-large` applies too (the Site's largest object); `quota-exceeded` does not,
 * because a link stores nothing.
 */
export type PhisCdnLinkRefusalV1 = Extract<
  PhisCdnImportRefusalV1,
  | "not-configured"
  | "invalid-key"
  | "name-not-yours"
  | "key-taken"
  | "busy"
  | "host-not-allowed"
  | "content-type-refused"
  | "too-large"
  | "requires-invalid"
  | "link-not-private"
>;

/**
 * What a link answers. `flags`: `PhisCdnPublishResultFlags`; `Already` where the key was recorded with the
 * same SHA-256 and size before, as a link -- answered with the request's `url` where that differs from the
 * recorded one. A key published as a copy, with another SHA-256 or size, or withdrawn, is `key-taken`.
 */
export type PhisCdnLinkResultV1 =
  | { ok: true; file: PhisCdnFileV1; flags: number }
  | { ok: false; refusal: PhisCdnLinkRefusalV1; message: string };

/** The most bytes one `put` takes, whatever the Site's Media settings allow: 16 MiB. */
export const PHIS_CDN_PUT_MAX_BYTES = 16 * 1024 * 1024;

/**
 * Bytes an Add-on made itself and asks Core to publish (`PhisCdnPublishCapabilityV1.put`): an immutable,
 * versioned copy of a signed model manifest (JSON). For generated files, not for releases: a model or a
 * package is imported from where its build put it. Not for an appcast or any other feed: the CDN refuses
 * XML here as everywhere (`contentType`), and a feed changes, so the Add-on serves it live from a public
 * hook of its own (`PhisAddonHandler` answers any `Response`).
 *
 * The key rules, the content types and the name rule are those of an import (`PhisCdnImportRequestV1`,
 * `PhisCdnImportRefusalV1`). Core computes the SHA-256 and the size; the Add-on states neither.
 *
 * A request that is not of this shape -- a segment or `contentType` that is not a string, a `body` that is
 * neither a `Uint8Array` nor a string or that is empty, bits `PhisCdnFileOs`, `PhisCdnFileArch` or
 * `PhisCdnFileFlag` do not name -- is a fault of the caller and throws.
 */
export type PhisCdnPutRequestV1 = {
  /** Checked against `PHIS_CDN_KEY_SEGMENT_PATTERN`; `api` is reserved and refused as `invalid-key`. */
  name: string;
  /** Checked against `PHIS_CDN_KEY_VERSION_PATTERN`. */
  version: string;
  /** Checked against `PHIS_CDN_KEY_SEGMENT_PATTERN`. */
  fileName: string;
  /** Absent: the type the file name's extension stands for. Refused as for an import (`content-type-refused`). */
  contentType?: string;
  /** The file's bytes; a string is taken as its UTF-8. At least one byte. */
  body: Uint8Array | string;
  /** `PhisCdnFileOs` bits. Absent: 0, not stated. */
  os?: number;
  /** `PhisCdnFileArch` bits. Absent: 0, not stated. */
  arch?: number;
  /**
   * `PhisCdnFileFlag` bits. Absent: 0. A bit `PHIS_CDN_FILE_FLAG_MASK` does not name throws; `Private`
   * needs `requires`, as for an import.
   */
  flags?: number;
  /** As for an import: required with `Private`, refused without it. */
  requires?: readonly PhisProductId[];
};

/**
 * Why Core did not publish the bytes of a `put`: those of an import that apply where nothing is fetched.
 *
 * `too-large`: more than `PHIS_CDN_PUT_MAX_BYTES`, or more than one object the Site's Media settings allow
 * (`max_object_bytes`), whichever is less. `quota-exceeded`: the bytes count in the Site Space and in the
 * Site's media limit as an import's do. `key-taken`: the key holds other bytes (another SHA-256), or was
 * published and withdrawn -- a key is written once, so a new snapshot is a new version.
 */
export type PhisCdnPutRefusalV1 = Extract<
  PhisCdnImportRefusalV1,
  | "not-configured"
  | "invalid-key"
  | "name-not-yours"
  | "key-taken"
  | "busy"
  | "content-type-refused"
  | "too-large"
  | "quota-exceeded"
  | "storage-failed"
  | "private-not-configured"
  | "requires-invalid"
>;

/** What a `put` answers. `flags`: `PhisCdnPublishResultFlags`, 0 for a file published by this call. */
export type PhisCdnPutResultV1 =
  | { ok: true; file: PhisCdnFileV1; flags: number }
  | { ok: false; refusal: PhisCdnPutRefusalV1; message: string };

/**
 * One file an Add-on asks Core to withdraw (`PhisCdnPublishCapabilityV1.withdraw`). A `key` that is not a
 * string is a fault of the caller and throws; any other that names no file of the Site is `not-found`.
 */
export type PhisCdnWithdrawRequestV1 = {
  /** `<name>/<version>/<file>`, as `PhisCdnFileV1.key`. */
  key: string;
};

/**
 * Why Core did not withdraw a file.
 *
 * - `not-configured`: the Site has no CDN.
 * - `not-found`: the Site's catalogue holds no such key, offered or not. An import still running is not in it yet.
 * - `not-yours`: the file has another origin -- the operator's, a Maintainer's upload, another Add-on's. Also a
 *   file of the caller's that the operator withdrew and kept: what becomes of it is then the operator's to say.
 * - `storage-failed`: the CDN's storage did not remove the bytes, or its bucket is not attached any more. The
 *   file is withdrawn all the same; asking again removes the bytes.
 *
 * There is no refusal for a file something still refers to. Core keeps no record of who names a key -- a
 * release of this Add-on, a page's link, another Add-on's row -- so it cannot tell, and the caller makes
 * sure first.
 */
export type PhisCdnWithdrawRefusalV1 = "not-configured" | "not-found" | "not-yours" | "storage-failed";

/**
 * What a withdraw answers. `already`: the file was withdrawn and its bytes gone before this call, by whomever,
 * and nothing changed -- what makes a call safe to repeat.
 */
export type PhisCdnWithdrawResultV1 =
  | { ok: true; already: boolean }
  | { ok: false; refusal: PhisCdnWithdrawRefusalV1; message: string };

/**
 * `@phis/server/cdn-publish:v1`: putting a file into the Site's CDN catalogue -- from an address, as a
 * link, or from bytes the Add-on generated (`put`) -- and withdrawing what the Add-on put there.
 *
 * Bound to the Site and to the calling Add-on, which becomes the file's origin. A job, a route or a
 * command gets it; an unverified hook does not. Withdrawing needs no grant beyond this one, because it reaches
 * the Add-on's own files alone: those of another origin are withdrawn on the Site's CDN page or with
 * `phis cdn withdraw`.
 */
export type PhisCdnPublishCapabilityV1 = {
  /**
   * Fetches `url`, uploads it to `<name>/<version>/<file>` and records it, before it resolves.
   *
   * Idempotent: the same key with the same SHA-256 answers `ok` with `PhisCdnPublishResultFlags.Already`. Honours the
   * caller's signal (a job's lease); an aborted import leaves nothing behind, and the next one starts
   * from the beginning.
   */
  import(request: PhisCdnImportRequestV1, options?: { signal?: AbortSignal }): Promise<PhisCdnImportResultV1>;
  /**
   * Records `url` under `<name>/<version>/<file>` as a link (`storage: "link"`), before it resolves.
   * Idempotent as `import` is, for the same SHA-256 and size; the same bytes from another address move
   * the link to that address.
   */
  link(request: PhisCdnLinkRequestV1): Promise<PhisCdnLinkResultV1>;
  /**
   * Stores `body` under `<name>/<version>/<file>` (`storage: "cdn"`) and records it, before it resolves.
   * Core hashes the bytes and counts them in the Site Space, as an import's.
   *
   * Idempotent: the same key with the same bytes (the same SHA-256) answers `ok` with
   * `PhisCdnPublishResultFlags.Already` and stores nothing; other bytes are `key-taken`. A key is never
   * written twice, so what changes -- the next manifest -- goes under a new version.
   */
  put(request: PhisCdnPutRequestV1): Promise<PhisCdnPutResultV1>;
  /**
   * Withdraws one file this Add-on imported, linked or put, public or Private, and deletes its bytes, before it
   * resolves: what `phis cdn withdraw --delete` does. The file is no longer listed, reads as null and gets no
   * minted address; a copy's bytes leave the bucket and stop counting in the Site Space, a link had none.
   *
   * For good. The key stays taken (`key-taken` for any later import, link or put of it, the same bytes
   * included), and nothing brings the file back. A cache in front of the CDN may serve a copy until it expires.
   *
   * One file a call, as every method here: each has an answer of its own, and a caller that goes through a
   * list repeats it safely after an interruption (`already`).
   */
  withdraw(request: PhisCdnWithdrawRequestV1): Promise<PhisCdnWithdrawResultV1>;
};

/**
 * Where a catalogued file came from, as Core stores it (numbers in the database, names on the wire:
 * `PhisCdnFileOriginKind`).
 */
export const PhisCdnFileOrigin = {
  /** The operator's `phis cdn publish`, or `phis cdn check --adopt`. */
  Cli: 1,
  /** A Maintainer's upload on the Site's CDN page. */
  Upload: 2,
  /** An Add-on's import, link or put through `cdn-publish:v1`. */
  Addon: 3,
} as const;

/** The name of a `PhisCdnFileOrigin`, as the Admin API answers it. */
export type PhisCdnFileOriginKind = "cli" | "upload" | "addon";

/**
 * A file's state on the CDN page. `offered`: listed through `cdn:v1`. `withdrawn`: no longer offered, the
 * key stays taken. `deleted`: withdrawn and its bytes removed -- for a link, withdrawn and the entry kept,
 * since there were no bytes to remove.
 */
export type PhisCdnAdminFileState = "offered" | "withdrawn" | "deleted";

/** One file as the CDN page shows it: what `cdn:v1` hands over, and its state and origin. */
export type PhisCdnAdminFileV1 = PhisCdnFileV1 & {
  storage: PhisCdnFileStorage;
  os: number;
  arch: number;
  /**
   * `PhisCdnAccessFlag` of the access rule of a Private file; absent reads as 0. A server from 0.14 on
   * states `flags` and `requires` (inherited, `[]` on a public file) and this on every file.
   */
  accessFlags?: number;
  state: PhisCdnAdminFileState;
  origin: {
    kind: PhisCdnFileOriginKind;
    /** The Add-on that imported, linked or put it; null otherwise. */
    addonId: string | null;
    /** The person who uploaded it; null otherwise, and where the account is gone. */
    actorUserId: number | null;
    /** The address an Add-on's file was fetched from or links to; null otherwise, and for a put. */
    sourceUrl: string | null;
  };
};

/** What the CDN of a Site is, as bits (`PhisCdnAdminListV1.cdn.flags`). */
export const PhisCdnAdminFlags = {
  /** The CDN's storage checks a signed SHA-256 of every part it is sent. */
  VerifiesSha256: 1 << 0,
  /**
   * Private files can be published and delivered: the Site has a private bucket and a signing secret
   * (`phis cdn attach --private-profile`). Without it a Private publish is `private-not-configured`.
   */
  SignsAddresses: 1 << 1,
} as const;

/** The largest page `GET /api/site/admin/cdn` answers. */
export const PHIS_CDN_ADMIN_PAGE_SIZE_MAX = 200;
/** The page it answers where the query names none. */
export const PHIS_CDN_ADMIN_PAGE_SIZE_DEFAULT = 50;

/** Which files the CDN page lists by access: public ones, Private ones, or both. */
export type PhisCdnAdminAccessFilter = "public" | "private" | "all";

/** What `GET /api/site/admin/cdn` is asked, as its query parameters. */
export type PhisCdnAdminListQueryV1 = {
  /** Searched in name and file name. */
  q?: string;
  /** Exactly this name. */
  name?: string;
  /** Absent: `offered`. */
  state?: PhisCdnAdminFileState | "all";
  /** Absent: `all`. */
  access?: PhisCdnAdminAccessFilter;
  /** Absent: `publishedAt`. */
  sort?: "publishedAt" | "name";
  /** Absent: `desc`. */
  dir?: "desc" | "asc";
  /** From 1. Absent: 1. */
  page?: number;
  /** At most `PHIS_CDN_ADMIN_PAGE_SIZE_MAX`. Absent: `PHIS_CDN_ADMIN_PAGE_SIZE_DEFAULT`. */
  pageSize?: number;
};

/**
 * What `GET /api/site/admin/cdn` answers. A Site without a CDN answers `cdn: null` and no files rather
 * than an error, so the page can say how one is attached.
 */
export type PhisCdnAdminListV1 = {
  cdn: {
    publicBaseUrl: string;
    profileKey: string;
    /** `PhisCdnAdminFlags`. */
    flags: number;
    /** The storage profile of the private bucket; null where none is attached, absent from a server before 0.14. */
    privateProfileKey?: string | null;
    /** The hosts the Site's CDN may import files from (`phis cdn import-hosts`), read-only here. */
    importHosts: string[];
  } | null;
  files: PhisCdnAdminFileV1[];
  total: number;
  page: number;
  pageSize: number;
};

/** What a Maintainer's upload starts with (`POST /api/site/admin/cdn/uploads`). */
export type PhisCdnUploadInitV1 = {
  /** Against `PHIS_CDN_KEY_SEGMENT_PATTERN`; `api` is reserved. */
  name: string;
  /** Against `PHIS_CDN_KEY_VERSION_PATTERN`. */
  version: string;
  /** Against `PHIS_CDN_KEY_SEGMENT_PATTERN`. */
  fileName: string;
  /** At most the Site's largest object (Media settings, `max_object_bytes`). */
  sizeBytes: number;
  /** Absent: the type of the extension. */
  contentType?: string;
  /** `PhisCdnFileOs` bits. Absent: 0. */
  os?: number;
  /** `PhisCdnFileArch` bits. Absent: 0. */
  arch?: number;
  /** `PhisCdnFileFlag` bits, as for an import. Absent: 0. */
  flags?: number;
  /** As for an import: required with `Private`, refused without it. */
  requires?: readonly PhisProductId[];
  /**
   * Lowercase hex of the SHA-256 of each part, in order, as the Media upload divides a file; one entry for
   * a file of one part. The same key, size and digests resume the upload that is open.
   */
  partSha256: string[];
};

/** Where an upload stands. `hashing`: all parts are in, and Core computes the whole file's SHA-256. */
export type PhisCdnUploadStatus = "pending" | "uploading" | "hashing" | "published" | "failed" | "aborted";

/** An upload, as every upload route answers it. */
export type PhisCdnUploadStateV1 = {
  token: string;
  state: PhisCdnUploadStatus;
  key: string;
  partSizeBytes: number;
  partCount: number;
  /** Part numbers the storage already holds. */
  uploaded: number[];
  /** ISO instant; an upload without a heartbeat until then is aborted. */
  expiresAt: string;
  heartbeatIntervalMs: number;
  /** Set once `published`. */
  file: PhisCdnAdminFileV1 | null;
  /** Set once `failed`. */
  error: { code: string; message: string } | null;
};

/** What a withdraw says besides the file, as bits (`PhisCdnAdminWithdrawResultV1.flags`). */
export const PhisCdnAdminWithdrawResultFlags = {
  /** The file was withdrawn already, and nothing changed. */
  AlreadyWithdrawn: 1 << 0,
} as const;

/** What `POST /api/site/admin/cdn/files/{name}/{version}/{file}/withdraw` answers. */
export type PhisCdnAdminWithdrawResultV1 = {
  file: PhisCdnAdminFileV1;
  /** `PhisCdnAdminWithdrawResultFlags`; 0 for a file this call withdrew. */
  flags: number;
};

/** What the CDN check found as a whole, as bits (`PhisCdnCheckReportV1.flags`). */
export const PhisCdnCheckReportFlags = {
  /** Bucket and catalogue agree: nothing unrecorded, nothing missing, no size differs. */
  Consistent: 1 << 0,
} as const;

/** What the check says of one object the catalogue does not hold, as bits (`unrecorded[].flags`). */
export const PhisCdnCheckObjectFlags = {
  /** `check/adopt` can take it into the catalogue; else `reason` says why not. */
  Adoptable: 1 << 0,
} as const;

/** What the CDN check finds (`POST /api/site/admin/cdn/check`, `phis cdn check`). Links are not checked. */
export type PhisCdnCheckReportV1 = {
  /** `PhisCdnCheckReportFlags`. */
  flags: number;
  /** Objects in the bucket. */
  objects: number;
  /** Copied files in the catalogue. */
  recorded: number;
  /** Objects the catalogue does not hold; `flags` as `PhisCdnCheckObjectFlags`. */
  unrecorded: { key: string; sizeBytes: number; flags: number; reason: string | null }[];
  /** Keys the catalogue offers and the bucket does not hold. */
  missing: string[];
  sizeMismatch: { key: string; recorded: number; stored: number }[];
};

/** The most keys one `POST /api/site/admin/cdn/check/adopt` takes. */
export const PHIS_CDN_ADOPT_KEYS_MAX = 20;

/** What `POST /api/site/admin/cdn/check/adopt` is asked. */
export type PhisCdnAdoptRequestV1 = { keys: string[] };

/** What it answers: the keys now in the catalogue (origin `cli`), and the others with the reason. */
export type PhisCdnAdoptResultV1 = {
  adopted: string[];
  refused: { key: string; reason: string }[];
};

/**
 * Bits of `PhisCdnAccessUpdateV1.flags`: rules beside `requires` on how entitlement is judged. Bits are
 * reserved here so that building one later needs no contracts release.
 */
export const PhisCdnAccessFlag = {
  /**
   * RESERVED, not built: a person whose entitlement to one of `requires` covered the file's
   * `publishedAt` is handed the file after the entitlement ended -- a perpetual licence keeps the
   * versions published within its paid period. Core refuses every bit (`invalid_input`) until it
   * delivers the rule; nothing else may use this bit.
   */
  PublishedWithinPaidPeriod: 1 << 0,
} as const;

/** Every bit `PhisCdnAccessFlag` names. Core accepts none of them until it builds the rule. */
export const PHIS_CDN_ACCESS_FLAG_MASK = PhisCdnAccessFlag.PublishedWithinPaidPeriod;

/**
 * `PUT /api/site/admin/cdn/files/{name}/{version}/{file}/access`, `phis cdn access`: the one thing about a
 * Private file that can change, audited. The bytes never change. `requires` is the whole new list
 * (`1..PHIS_CDN_REQUIRES_MAX`, products Core knows); the file must be Private.
 */
export type PhisCdnAccessUpdateV1 = {
  requires: readonly PhisProductId[];
  /** `PhisCdnAccessFlag`. Absent: 0, which clears them. */
  flags?: number;
};

/* ------------------------------------------------------------------------------------------------ */
/* cdn-deliver:v1                                                                                   */
/* ------------------------------------------------------------------------------------------------ */

/** The address a minted download has: the part of the path that marks it, never a key's first segment. */
export const PHIS_CDN_SIGNED_PATH_PREFIX = "/.p/";
/** The query parameters of a minted address: expiry (Unix seconds), nonce, signature. */
export const PHIS_CDN_SIGNED_PARAMS = { expires: "e", nonce: "n", signature: "s" } as const;
/** The length of a mint's nonce, in characters; Core stores it per grant and the CDN host logs it. */
export const PHIS_CDN_MINT_NONCE_LENGTH = 16;

/**
 * The character between expiry, path and nonce in `phisCdnSignedPayload`. No CDN key holds it
 * (`PHIS_CDN_KEY_SEGMENT_PATTERN`, `PHIS_CDN_KEY_VERSION_PATTERN`), nor a minted nonce (base64url) or an
 * expiry (digits), and nginx ends a variable's name before it, so `"$arg_e|$uri|$arg_n ..."` reads as written.
 */
export const PHIS_CDN_SIGNED_PAYLOAD_SEPARATOR = "|";

/**
 * What the CDN host's signature covers, as nginx `secure_link_md5` is written: `"<e>|<uri>|<n> <secret>"`,
 * the secret as suffix, `uri` the request path from the first `/` as nginx reads `$uri` (the key's
 * segments percent-decoded, prefixed by `PHIS_CDN_SIGNED_PATH_PREFIX`). The address's `s` is the
 * base64url of the MD5 of this text. `PHIS_CDN_SIGNED_PAYLOAD_SEPARATOR` stands between expiry, path and
 * nonce, so a longer path cannot borrow the start of the nonce: the address of `x.zip.sig` with
 * `n=.sig<nonce>` signs `"<e>|/.p/x.zip|.sig<nonce> ..."`, not what `x.zip.sig` was minted with. The CDN
 * host still holds the nonce to `PHIS_CDN_MINT_NONCE_LENGTH` base64url characters. The scheme is stated
 * here so Core and the vhost it renders cannot drift; computing the digest is theirs.
 */
export function phisCdnSignedPayload(expires: number, uri: string, nonce: string, secret: string): string {
  const sep = PHIS_CDN_SIGNED_PAYLOAD_SEPARATOR;
  return `${expires}${sep}${uri}${sep}${nonce} ${secret}`;
}

/** The default lifetime of a minted address, in seconds. */
export const PHIS_CDN_MINT_TTL_DEFAULT_SECONDS = 300;
/** The shortest, as for any signed download. */
export const PHIS_CDN_MINT_TTL_MIN_SECONDS = PHIS_SIGNED_DOWNLOAD_MIN_SECONDS;
/** The longest, as for any signed download. */
export const PHIS_CDN_MINT_TTL_MAX_SECONDS = PHIS_SIGNED_DOWNLOAD_MAX_SECONDS;

/** Bits of `PhisCdnMintRequestV1.flags`, and echoed in `PhisCdnMintResultV1.flags`. */
export const PhisCdnMintFlag = {
  /**
   * A continuation of a transfer already started -- the client sends `Range: bytes=N-` with N above 0, or
   * mints again after the CDN host answered `410` -- minted and logged, not counted as a new download.
   */
  Resume: 1 << 0,
} as const;

/** Every bit `PhisCdnMintFlag` names; a request with another bit throws (`invalid_input`). */
export const PHIS_CDN_MINT_FLAG_MASK = PhisCdnMintFlag.Resume;

/** What `cdn-deliver:v1.mint` is asked. A malformed request (a bad key, a bit nothing names, a TTL out of bounds) throws. */
export type PhisCdnMintRequestV1 = {
  /** `<name>/<version>/<file>` of a Private file. */
  key: string;
  /**
   * Whom the file is for. Absent: the acting user's subject. Another subject needs the manifest's
   * `cdn.deliver.onBehalf` (`on-behalf-refused` otherwise): an Add-on that proved who the person is by
   * other means, such as a licence key with a device signature. Core still checks `requires` against it.
   */
  subject?: PhisEntitlementSubject;
  /** Absent: `PHIS_CDN_MINT_TTL_DEFAULT_SECONDS`. Outside `PHIS_CDN_MINT_TTL_MIN_SECONDS..MAX`: throws. */
  ttlSeconds?: number;
  /** The name the browser saves it as. Absent: the file's own. */
  fileName?: string;
  /** `PhisCdnMintFlag`. Absent: 0. */
  flags?: number;
};

/**
 * Who verifies the address. `cdn-host`: the Site's CDN host, with nginx `secure_link` (built in 0.14).
 * `storage`: the private bucket's own presigned GET, only where the profile declares `PresignedGet` and the
 * operator says its endpoint is public. The Site's CDN settings pick one; there is no fallback between them.
 */
export type PhisCdnAddressViaV1 = "cdn-host" | "storage";

/** A minted address and what the client checks the download against. Never stored by Core, never listed, never cached. */
export type PhisCdnSignedAddressV1 = {
  url: string;
  /** ISO instant. The CDN host checks it at the request's start: a running transfer is not cut off. */
  expiresAt: string;
  via: PhisCdnAddressViaV1;
  sizeBytes: number;
  /** Lowercase hex SHA-256 of the whole file; the client verifies it at the end. */
  sha256: string;
  contentType: string;
  fileName: string;
};

/**
 * Why Core did not mint:
 * - `not-configured`: no CDN, no private bucket or no signing secret.
 * - `not-found`: unknown, withdrawn or deleted -- and an unknown key.
 * - `not-private`: a public file; use its plain address.
 * - `subject-required`: nobody is acting and no subject was given. An Add-on answers sign-in or `401`
 *   without asking Core.
 * - `not-entitled`: the subject holds none of `requires`; the answer carries them.
 * - `on-behalf-refused`: another subject without `cdn.deliver.onBehalf` in the manifest.
 */
export type PhisCdnMintRefusalV1 =
  | "not-configured"
  | "not-found"
  | "not-private"
  | "subject-required"
  | "not-entitled"
  | "on-behalf-refused";

/**
 * What a mint answers. `ok`: the address, and `flags` as `PhisCdnMintFlag` as recorded on the grant. Not ok:
 * the refusal; `not-entitled` carries `requires` so a button can link to the shop product without a second read.
 */
export type PhisCdnMintResultV1 =
  | { ok: true; address: PhisCdnSignedAddressV1; flags: number }
  | { ok: false; refusal: PhisCdnMintRefusalV1; message: string; requires?: readonly PhisProductId[] };

/**
 * `@phis/server/cdn-deliver:v1`: handing out a Private file.
 *
 * Bound to the Site and the calling Add-on; a job, a route or a command gets it, never an unverified hook.
 * Core decides entitlement from the file's `requires` and `entitlements:v1`; the Add-on authenticates the
 * person (a session, or a licence proof with a device signature) and asks for an address. One
 * grant row per mint is Core's count; a mint marked `Resume` is logged, not counted. The counted action is
 * the mint, so a route answers `302` to the address after calling it. The address is a bearer: whoever holds
 * a live one fetches that one file until `expiresAt`. Minting for the acting user needs nothing beyond
 * requiring the capability; minting for another subject needs `cdn.deliver.onBehalf`.
 */
export type PhisCdnDeliverCapabilityV1 = {
  mint(request: PhisCdnMintRequestV1): Promise<PhisCdnMintResultV1>;
};
