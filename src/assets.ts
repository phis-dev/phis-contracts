import type { PhiMediaUploadPlan, PhisSignedDownload, PhisSignedDownloadOptions } from "./media-storage.js";

/**
 * Files on a row: `@phis/server/assets:v1`.
 *
 * The slots are declared in the schema descriptor -- a name, a cardinality, a size ceiling, the media
 * types it takes, who may fetch it -- and this is how they are filled. An Add-on says which row and
 * which slot; where the object goes, what it is called and whether it arrived are Core's answers.
 *
 * There is one upload lifecycle in Core and this is not a second one. Core reserves, receives, measures
 * and hashes without knowing who asked; the purpose stated here is read back at the last step, where
 * the finished object becomes a row in the Add-on's table.
 *
 * **No method takes an object key and none returns one.** A key an Add-on chooses is a key Core cannot
 * recognise later, and an object Core cannot recognise is one it can neither deliver nor account for.
 * What comes back instead is a Media Asset id, which the delivery Core already has takes.
 */

/**
 * The most bytes one `put` takes, whatever the slot's `maxBytes` and the Site's object ceiling say: the
 * bytes of a `put` are held in the Add-on's memory and Core's at once, so the call is for the small
 * file a package or a job carries (a cover picture, a logo), not for an artifact. The effective limit
 * is the least of the three; a larger file goes through `begin` and `finalize`.
 */
export const PHIS_ASSET_PUT_MAX_BYTES = 8 * 1024 * 1024;

export type PhisAddonAssetView = {
  id: string;
  slot: string;
  ownerId: string;
  /** The file itself, as Core records it. */
  mediaAssetId: number;
  /**
   * Where the file is served from, Site-relative, as Core addresses its own Media.
   *
   * Given rather than left to be composed, because composing it means knowing two things an Add-on has
   * no way to be told: the route, and the cache revision it carries. A path built without the revision
   * still delivers the file and never gets an immutable cache -- every viewer revalidates every time,
   * and nothing about the result looks wrong enough to investigate.
   *
   * Read at the moment it is used, never stored. The revision rotates whenever the file's delivery
   * changes, and a path kept from an earlier read would then be the stale one it exists to retire.
   *
   * What the path answers with is the slot's `delivery`: `public` to anyone, `authenticated` to a
   * session, `internal` only to Core's own caller. The address is not the permission.
   */
  contentPath: string;
  byteSize: number;
  contentType: string;
  /**
   * The digest that was established, with the algorithm that produced it -- or null where none was.
   *
   * Established means one of two things: the endpoint verified what the client stated and would have
   * refused anything else, or Core received the body and hashed it in flight. Null is a truthful "not
   * established" -- an `etag` is an HTTP header and not a content hash, and a wrong digest here would
   * be worse than none, because it invites a comparison.
   *
   * The algorithm is part of the answer and not an assumption. Which one an endpoint can attest to
   * differs between Providers, so a bare value would be a number whose meaning the reader has to guess.
   */
  checksum: { algorithm: string; value: string } | null;
  createdAt: string;
};

/**
 * A place made for a file, and how to deliver it.
 *
 * The plan is the Provider's answer, not Core's: an endpoint that can take a body directly says so, and
 * one that cannot names a Core route to stream through. An Add-on passes it to its client unread.
 */
export type PhisAddonAssetReservationView = {
  /** What the transfer is carried out against, and what `finalize` is called with. */
  token: string;
  plan: PhiMediaUploadPlan;
  expiresAt: string;
};

export type PhisAssetsCapabilityV1 = {
  /**
   * Reserves a place for a file, before any of it is sent.
   *
   * The size is stated now and held to later, and the space is charged now rather than at the end. A
   * ceiling decided at the end would bound the bookkeeping and not the store: ten clients could each
   * write a gigabyte and have five of them refused afterwards, with the bytes already paid for.
   *
   * `sha256` is the client's statement of what it is about to send. Where the Storage Profile was found
   * to verify one, it is signed into the plan and the endpoint refuses anything else -- so a wrong
   * digest never becomes an object, and Core can record the figure as true without having seen a byte.
   * Where it was not, the body comes through Core and Core hashes it instead.
   *
   * Refused where the slot is not declared, where the type is not one it takes, where the size is over
   * the slot's ceiling or the Site's, where the Space is full, and where the acting user may not change
   * the row. Attaching a file to a row changes it, so it is the row's authority that decides.
   */
  begin(input: {
    table: string;
    ownerId: string | number;
    slot: string;
    contentType: string;
    sizeBytes: number;
    sha256?: string;
    /** What the file was called where it came from. Core makes one up when there is nothing to use. */
    filename?: string;
  }): Promise<PhisAddonAssetReservationView>;
  /**
   * Settles a reservation once the bytes are there, and makes the file a row.
   *
   * Core looks at what actually landed rather than believing the report: nothing there is not a file,
   * and a different size than was reserved is not a file either. On a single-valued slot the file being
   * replaced goes in the same transaction -- there is no moment in which the row holds two.
   *
   * Repeating it is safe. A client whose answer was lost cannot tell a finished upload from a failed
   * one, so a second call answers with the same file rather than with an error.
   */
  finalize(input: {
    table: string;
    token: string;
    /** Whatever the plan's issuer asked the client to bring back. Core passes it through unread. */
    completion?: unknown;
  }): Promise<PhisAddonAssetView>;
  /**
   * Puts a file the Add-on already holds into a slot of one of its own rows, in one call.
   *
   * The counterpart of `begin` and `finalize` for the Add-on that has the bytes itself -- a package that
   * carries its pictures in its artifact, a job, an event handler, the moment the Add-on is switched on
   * -- and not a client that will send them. Nothing leaves the Add-on's process: Core takes bytes and
   * fetches nothing from an address.
   *
   * The checks are the ones `begin` and `finalize` make. The slot is declared, the type is one the slot
   * takes, the size is within the least of the slot's `maxBytes`, the Site's object ceiling and
   * `PHIS_ASSET_PUT_MAX_BYTES`, and the bytes must be what the type says (a signature that names another
   * type refuses the file; an SVG with script is refused). The file counts against the Add-on's Space.
   * On a `one` slot it replaces what is there in the same transaction; on a `many` slot it is added.
   * `asset.changed` is owed to the Add-on as it is for an upload, but only when something changed.
   *
   * The authority is the Add-on's own over its own tables, with or without an actor. Where there is an
   * actor -- a request -- the row's authority applies as it does for `begin`, so a request cannot reach
   * a row it may not change. Where Core runs the Add-on on its own account (a job, an event handler, the
   * moment the Add-on is switched on for a Site) there is none to ask and the row is the Add-on's to
   * fill. An unsigned hook is neither, and is refused. The Media Asset records no user as its creator,
   * with an actor as without one: it is the Add-on that made it, and the Asset carries that in its meta.
   *
   * Idempotent. The same bytes already in the same slot of the same row answer with the file that is
   * there and change nothing: no new Asset, no charge, no event. The same bytes already stored in the
   * Add-on's Space for any other row, slot or table are refused, as `finalize` refuses them, naming the
   * Asset: pointing a second row at a file the first one holds is a decision about custody, and the
   * Add-on makes it by using the first row's file path, not by Core doing it quietly.
   *
   * Refused where the row does not exist.
   */
  put(input: {
    table: string;
    ownerId: string | number;
    slot: string;
    contentType: string;
    bytes: Uint8Array;
    /** What the file was called where it came from. Core makes one up when there is nothing to use. */
    fileName?: string;
  }): Promise<PhisAddonAssetView>;
  /**
   * A time-limited address the Site's storage serves one file of this Add-on's slots from (`id` as
   * `PhisAddonAssetView.id`), for a slot whose `delivery` keeps it from the public: the Add-on's route
   * checks who may have it, then redirects there (`302`, `Cache-Control: no-store`) instead of streaming.
   *
   * The authority is the Add-on's own over its own tables, as for `put`: with an acting user the row's
   * read authority applies, without one (a job) the file is the Add-on's. `null` for a file that is not
   * there, and where the Site's storage cannot presign (`PhisMediaStorageProbeFlag.PresignedGet` unset) --
   * the Add-on then serves the file another way. Bounds as for `storage:v1` `signedDownloadUrl`.
   */
  signedDownloadUrl(input: PhisSignedDownloadOptions & { table: string; id: string }): Promise<PhisSignedDownload | null>;
  /** Gives an unredeemed reservation up. An abandoned one expires on its own; this is the tidy path. */
  abandon(input: { table: string; token: string }): Promise<boolean>;
  /**
   * The files of a row. A reservation in flight is not among them, because it is not a file yet.
   *
   * Refused where the acting user may not read the row. Asking what a row carries is reading the row,
   * and a slot's `delivery` does not answer it: a file whose id, name and size come back to anyone has
   * already given up most of what `internal` was keeping. What `delivery` does decide is the slot's
   * role: listing a `public` slot asks none, because its files are fetched by anyone with the address.
   */
  list(input: {
    table: string;
    ownerId: string | number;
    slot?: string;
  }): Promise<PhisAddonAssetView[]>;
  /**
   * Takes a file out of its slot, and the file with it.
   *
   * Refused where the acting user may not change the row, which is the same authority `begin` is
   * measured against -- taking a file away changes the row exactly as putting one there does. A file
   * that is not there answers `false` rather than refusing, because a refusal would say it exists.
   */
  remove(input: { table: string; id: string }): Promise<boolean>;
  /**
   * What this Add-on's files take up on this Site, and what they are allowed to.
   *
   * Here for the reason `storage:v1` has the same call: the ceiling is the operator's and Core enforces
   * it whether or not anybody read this first, so this exists to let an Add-on say *why*. A refusal an
   * interface can explain before a person picks a file beats one that arrives after they waited for the
   * upload, and a vendor who can see they are at their limit does not report it as a fault.
   *
   * The two figures are separate because both are spent. `bytes` is what is stored; `reservedBytes` is
   * held for uploads in flight and is as unavailable as stored bytes until they finish or lapse.
   *
   * `quotaBytes` is the effective ceiling after inheritance -- the Space's own override where there is
   * one, the Site's default for Add-on Spaces otherwise -- so it is the figure that will actually be
   * applied and not a raw column. `null` means no ceiling. An explicit `0` is a revocation, not an
   * absence.
   *
   * `availableBytes` is the room for one more file now, and the figure to compare a file's size with. Two
   * ceilings hold: this Space's (`quotaBytes`) and the operator's limit on the Site's whole media library,
   * which every Space of the Site and the copied CDN files share. It is the smaller of what the two leave --
   * each ceiling less what is stored and held for uploads under it -- in whole bytes and never negative:
   * `0` where either is used up, or was lowered below what is stored. Where only one ceiling is set it is
   * what that one leaves, so it can be a number while `quotaBytes` is `null`. `null` means that neither is
   * set: no limit on the total, never "unknown". It says nothing of the size of a single file (the slot's `maxBytes`,
   * the Site's object ceiling and, for `put`, `PHIS_ASSET_PUT_MAX_BYTES` hold beside it), and it reserves
   * nothing: another Space's upload may take the room before `begin` does.
   *
   * Bytes only, no object count, unlike `storage:v1`. Core keeps a running total of bytes per Space and none
   * of files, and counting them on demand would be the unbounded read the ceiling exists to prevent. The bytes
   * are the files' own: image variants, font subsets and staging copies take disk space beyond them and
   * count against neither ceiling.
   */
  usage(): Promise<{
    bytes: number;
    reservedBytes: number;
    quotaBytes: number | null;
    availableBytes: number | null;
  }>;
};

/**
 * Core's event when the files of one of an Add-on's slots changed: a file arrived, or one went.
 *
 * A slot is filled by Core -- through `assets:v1`, or by a Site's upload widget talking to Core directly,
 * where none of the Add-on's code runs. This is how the Add-on learns of it. It carries no state: a
 * handler reads the slot through `assets:v1` and finds what is there now, which also makes a second
 * delivery harmless. It reaches only the Add-on whose schema declares the slot.
 */
export type PhisAssetChangedEventFacts = {
  event: "asset.changed";
  subject: { kind: "asset"; table: string; ownerId: string; slot: string };
};
