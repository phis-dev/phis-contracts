/**
 * The numbers a CMS row carries, in the one reading both sides must give them.
 *
 * A status, a Region type, a visibility mask and a flag set are written by the site UI, checked and
 * stored by phi-server, and read back by both -- as columns, as fields of a write payload, and as
 * values inside a stored tree. They are the same kind of agreement as the identity below and were
 * kept the same way the arithmetic was: two files, identical line for line, in two repositories.
 *
 * The visibility mask is the one that shows what that costs. Its bits are not dense -- public 1,
 * app 2, admin 8, editor 16, accounting 64, builder 256, intra 512 -- so a side that renumbered them would not
 * fail anything loudly. It would store a Page in a different Area than the other side reads it from,
 * and every row would look correct where it was written.
 */

import {
  PHI_BASE_ROLE_MASK,
  PHI_CORE_ROLE_PROVIDER_ID,
  PhiBaseRole,
  type PhiViewerAccessPolicy,
} from "./access.js";

export const PhiCmsPageType = {
  Standard: 0,
  Landing: 1,
  Legal: 2,
  System: 3,
  Redirect: 4,
} as const;

export const PhiCmsStatus = {
  Draft: 0,
  Published: 1,
  Archived: 2,
  Deleted: 3,
} as const;

export const PhiCmsRegionStatus = {
  Draft: 0,
  Active: 1,
  Disabled: 2,
} as const;

/** Numbered with room between the groups, so a Region can be added beside its neighbours. */
export const PhiCmsRegionType = {
  HeaderTop: 10,
  HeaderMain: 11,
  HeaderBottom: 12,
  SiderLeft: 20,
  SiderRight: 21,
  Hero: 25,
  Content: 30,
  FooterTop: 39,
  Footer: 40,
  FooterBottom: 41,
  Drawer: 50,
} as const;

export type PhiCmsRegionTypeValue =
  (typeof PhiCmsRegionType)[keyof typeof PhiCmsRegionType];

/*
 * One bit per Area: which Areas a row is visible in, as one value per Area rather than a running number.
 *
 * Bits 2, 5 and 7 are unassigned and stay so. That is what makes the numbers worth stating once: 8 reads
 * like the fourth Area and is the third, and phi-server stores it as `area_id` where nothing spells it out.
 * The registry below names each Area beside its bit; this object keeps the bits under the names code has
 * always read them by.
 */
export const PhiCmsVisibilityContext = {
  PublicArea: 1 << 0,
  AppArea: 1 << 1,
  AdminArea: 1 << 3,
  EditorArea: 1 << 4,
  AccountingArea: 1 << 6,
  BuilderArea: 1 << 8,
  IntraArea: 1 << 9,
} as const;

/**
 * Who an Area is for.
 *
 * `public` is anyone, signed in or not; `customer` is anyone signed in (the App, where a person keeps
 * their own things); `staff` is whoever holds one of the Core roles the Area `admits`. The split is what
 * the Add-on boundary judges a route by: a route in a `public` or `customer` Area declares no level --
 * customers hold none -- and a route in a `staff` Area must declare one (`/levels`).
 */
export type PhiCmsAreaAudience = "public" | "customer" | "staff";

export type PhiCmsAreaDescriptor = {
  /** The Area's name, as paths, presets, navigation keys and route descriptors spell it. */
  key: string;
  /** Its `PhiCmsVisibilityContext` bit, which phi-server stores as `area_id`. */
  bit: number;
  /** What an administration surface calls it, in English, the source language; the Site translates it. */
  label: string;
  audience: PhiCmsAreaAudience;
  /**
   * The Core roles (`PhiBaseRole` flags) that enter a `staff` Area; 0 for the others, which `audience`
   * decides. The Admin is named wherever it enters, although the evaluator lets the Admin through
   * everything anyway: the registry states the rule rather than leaning on the shortcut.
   */
  admits: number;
  /**
   * The Core roles for which this Area is where a person lands after signing in. The registry is ordered,
   * and the first `staff` row whose `home` meets a person's roles wins (`resolvePhiCmsHomeAreaKey`); a
   * person whose roles meet none -- a customer -- lands in the App.
   */
  home: number;
};

/**
 * The Areas a Site has: one ordered table, from which every list, mask, label, access rule and start
 * Area is derived.
 *
 * The names, the bits, the labels and the rule who may enter stood in some eight copies across phi-server
 * and the site UI -- a mask map on each side, a second key list, a path-to-mask chain, the scaffold, the
 * Builder's dropdown, the start-Area chain in the server and the access policy in the UI -- and the last
 * two are the same rule written twice, which agree until they do not. A Site gaining an Area gains one row
 * here.
 *
 * The order is the start-Area priority among the staff rows (Admin and Maintainer before Builder before
 * Author and Publisher before Accountant before Supporter and plain Staff) and the order lists are
 * offered in. New rows go to the end; existing bits never move.
 *
 * `accounting` admits the Accountant and the Admin only -- a Maintainer enters it only as an Accountant
 * of their own or of a Team. `intra` is where staff work that is neither structure, content nor money:
 * it admits every Core role, Staff included.
 */
export const PHI_CMS_AREAS = [
  {
    key: "public",
    bit: PhiCmsVisibilityContext.PublicArea,
    label: "Public",
    audience: "public",
    admits: 0,
    home: 0,
  },
  {
    key: "app",
    bit: PhiCmsVisibilityContext.AppArea,
    label: "App",
    audience: "customer",
    admits: 0,
    home: 0,
  },
  {
    key: "admin",
    bit: PhiCmsVisibilityContext.AdminArea,
    label: "Admin",
    audience: "staff",
    admits: PhiBaseRole.Admin | PhiBaseRole.Maintainer,
    home: PhiBaseRole.Admin | PhiBaseRole.Maintainer,
  },
  {
    key: "builder",
    bit: PhiCmsVisibilityContext.BuilderArea,
    label: "Builder",
    audience: "staff",
    admits: PhiBaseRole.Admin | PhiBaseRole.Maintainer | PhiBaseRole.Builder,
    home: PhiBaseRole.Builder,
  },
  {
    key: "editor",
    bit: PhiCmsVisibilityContext.EditorArea,
    label: "Editor",
    audience: "staff",
    admits: PhiBaseRole.Admin | PhiBaseRole.Maintainer | PhiBaseRole.Author | PhiBaseRole.Publisher,
    home: PhiBaseRole.Author | PhiBaseRole.Publisher,
  },
  {
    key: "accounting",
    bit: PhiCmsVisibilityContext.AccountingArea,
    label: "Accounting",
    audience: "staff",
    admits: PhiBaseRole.Admin | PhiBaseRole.Accountant,
    home: PhiBaseRole.Accountant,
  },
  {
    key: "intra",
    bit: PhiCmsVisibilityContext.IntraArea,
    label: "Internal",
    audience: "staff",
    admits: PHI_BASE_ROLE_MASK,
    home: PhiBaseRole.Supporter | PhiBaseRole.Staff,
  },
] as const satisfies readonly PhiCmsAreaDescriptor[];

export type PhiCmsAreaKey = (typeof PHI_CMS_AREAS)[number]["key"];

/** The Areas a Site has, by name, in registry order. */
export const PHI_CMS_AREA_KEYS: readonly PhiCmsAreaKey[] = PHI_CMS_AREAS.map((area) => area.key);

const PHI_CMS_AREA_KEY_SET = new Set<string>(PHI_CMS_AREA_KEYS);

export function isPhiCmsAreaKey(value: unknown): value is PhiCmsAreaKey {
  return typeof value === "string" && PHI_CMS_AREA_KEY_SET.has(value);
}

/** One registry row per Area, by name. */
export const PHI_CMS_AREA_BY_KEY: Readonly<Record<PhiCmsAreaKey, PhiCmsAreaDescriptor>> = Object.fromEntries(
  PHI_CMS_AREAS.map((area) => [area.key, area]),
) as Record<PhiCmsAreaKey, PhiCmsAreaDescriptor>;

/** Each Area's visibility bit, by name. */
export const PHI_CMS_AREA_BIT_BY_KEY: Readonly<Record<PhiCmsAreaKey, number>> = Object.fromEntries(
  PHI_CMS_AREAS.map((area) => [area.key, area.bit]),
) as Record<PhiCmsAreaKey, number>;

const PHI_CMS_AREA_KEY_BY_BIT = new Map<number, PhiCmsAreaKey>(PHI_CMS_AREAS.map((area) => [area.bit, area.key]));

/**
 * The Area one stored bit names, or null where it names none.
 *
 * Null rather than Public: a reader that fell back to Public on an unknown value put a staff row in front
 * of everybody without anything looking wrong. The caller decides what a missing Area means where it is.
 */
export function readPhiCmsAreaKeyByBit(bit: unknown): PhiCmsAreaKey | null {
  return typeof bit === "number" ? PHI_CMS_AREA_KEY_BY_BIT.get(bit) ?? null : null;
}

/** Every Area's bit at once: a row visible everywhere. */
export const PHI_CMS_ALL_AREAS_MASK = PHI_CMS_AREAS.reduce((mask, area) => mask | area.bit, 0);

/** The Areas staff work in, in registry order: where a route must declare a level. */
export const PHI_CMS_STAFF_AREA_KEYS: readonly PhiCmsAreaKey[] = PHI_CMS_AREAS
  .filter((area) => area.audience === "staff")
  .map((area) => area.key);

const PHI_CMS_STAFF_AREA_KEY_SET = new Set<string>(PHI_CMS_STAFF_AREA_KEYS);

/** Whether an Area is one staff work in (`audience` `staff`), rather than Public or the App. */
export function isPhiCmsStaffAreaKey(value: unknown): value is PhiCmsAreaKey {
  return typeof value === "string" && PHI_CMS_STAFF_AREA_KEY_SET.has(value);
}

/**
 * Whether a person may enter an Area by what Core knows of them: signed in or not, and their effective
 * Core role flags (their own and their Teams'). The Admin enters every Area.
 */
export function canPhiCoreRolesEnterArea(
  area: PhiCmsAreaKey,
  viewer: { authenticated: boolean; coreRoleFlags: number },
): boolean {
  const row = PHI_CMS_AREA_BY_KEY[area];
  if (!row) return false;
  if (row.audience === "public") return true;
  if (!viewer.authenticated) return false;
  if (row.audience === "customer") return true;
  const flags = Number.isInteger(viewer.coreRoleFlags) && viewer.coreRoleFlags > 0 ? viewer.coreRoleFlags : 0;
  return (flags & (row.admits | PhiBaseRole.Admin)) !== 0;
}

/**
 * The Area a signed-in person lands in: the first `staff` row whose `home` meets their effective Core
 * role flags, the App otherwise. A person who has not signed in lands in Public, which is the caller's
 * case; so is any reason of the server's own to send somebody to the App first (a password to change).
 */
export function resolvePhiCmsHomeAreaKey(coreRoleFlags: number): PhiCmsAreaKey {
  const flags = Number.isInteger(coreRoleFlags) && coreRoleFlags > 0 ? coreRoleFlags : 0;
  for (const area of PHI_CMS_AREAS) {
    if (area.audience === "staff" && (area.home & flags) !== 0) return area.key;
  }
  return "app";
}

/**
 * The access policy an Area is entered by, as the site UI evaluates it: `anyone` for Public,
 * `authenticated` for the App, and the Area's `admits` as Core role flags for a staff Area. Derived, so
 * the UI's guard and the server's start Area read the same row.
 */
export function phiCmsAreaAccessPolicy(area: PhiCmsAreaKey): PhiViewerAccessPolicy {
  const row = PHI_CMS_AREA_BY_KEY[area];
  if (row.audience === "public") return { access: "anyone" };
  if (row.audience === "customer") return { access: "authenticated" };
  return { access: "roles", providerId: PHI_CORE_ROLE_PROVIDER_ID, allowedRoleFlags: row.admits };
}

/**
 * The flags a CMS row carries, in the one numbering both sides read them from.
 *
 * Not every flag reaches every kind of row -- `Collapsed` is a Region's answer and `MobileOnly` a
 * renderable's -- but they share one space, because a row is stored as a row whatever it holds. The
 * same numbering serves a config's own `flags`, where a Region's and an Overlay's behaviour live
 * (`Sticky`, `NoCloseButton`, ...): a yes-or-no answer in a stored record is a bit, never a boolean.
 *
 * `NoIndex` is a Page's, and it is the Site's answer rather than the preset's: a Module states what a
 * Page it ships starts out as, and the Builder's switch is what decides from then on. That is why it
 * lives here, on the record, and not on the route descriptor -- a descriptor is read fresh on every
 * request and would overrule the Operator on every one of them.
 */
export const PhiCmsFlags = {
  SiteCustom: 1 << 0,
  Hidden: 1 << 1,
  MobileOnly: 1 << 2,
  DesktopOnly: 1 << 3,
  Collapsed: 1 << 4,
  /** A node that translates its own text leaves it as written. Wins over `StoredTranslationsOnly`. */
  NoTranslate: 1 << 5,
  NoIndex: 1 << 6,
  /*
   * A Region's behaviour, carried in its config's `flags`: a Region stored on a Page is a config under
   * the Page's `layoutConfig` and has no row of its own, so the config is the one place both kinds have.
   */
  /** Stays in view while the page scrolls (Header and Sider families). */
  Sticky: 1 << 7,
  /** A Sider that takes the viewport height below its offset. */
  FullHeight: 1 << 8,
  /** A Sider the viewer can fold to its collapsed width. */
  Collapsible: 1 << 9,
  /**
   * A `sider_left` that keeps its column on a phone. Without it the Sider leaves its column below 768px
   * and opens from the side, over the page, from the Shell's menu button -- the default, so a new Area
   * or Page does not have to ask for it; a narrow icon rail that should stay beside the content says
   * this. Placed above the Overlay bits, which were assigned first; 1 << 17 was `MobileDrawer`, the
   * opposite answer, and stays unassigned so a record that was not swept reads as nothing.
   */
  MobileColumn: 1 << 18,
  /**
   * A node that translates its own text shows only translations that are already stored: none is made for
   * it, and the whole text stands in its source language as soon as one part has none. For texts read in a
   * translation somebody checked, such as terms and a privacy notice. The middle answer between no bit
   * (translated automatically) and `NoTranslate`.
   */
  StoredTranslationsOnly: 1 << 19,
  /*
   * An Overlay's behaviour, carried in its config's `flags` the same way. The bits name the departure
   * from the Overlay's defaults, so an unset flag set is the plain Overlay: a close button, Escape
   * closes, the mask stops the pointer and closes on a click.
   */
  /** The Header chrome renders no close button. */
  NoCloseButton: 1 << 10,
  /** Escape does not request dismissal. */
  NoEscapeClose: 1 << 11,
  /** A Modal centred in the viewport. */
  Centered: 1 << 12,
  /** A Drawer the viewer can resize. */
  Resizable: 1 << 13,
  /** A Drawer that pushes a nested Drawer aside (`pushDistance` states how far). */
  Push: 1 << 14,
  /** Pointer input reaches the page behind the Overlay. */
  MaskPassesPointer: 1 << 15,
  /** An outside pointer action does not request dismissal. */
  MaskKeepsOpen: 1 << 16,
} as const;

export const PhiCmsRevisionFlags = {
  Draft: 1 << 0,
  Published: 1 << 1,
  Deleted: 1 << 2,
} as const;

/**
 * An Area revision's flags: the shared ones, and whether the revision holds the Area's Module selection
 * rather than its structure.
 *
 * A Modules revision carries `{ area, preset: { config: { modules } } }` and nothing else, so saving or
 * publishing which Modules an Area runs never writes or freezes a structure, and clearing a structure
 * never takes the selection with it (phis-ui design/SITE_SHELLS.md). Page, Navigation and Theme
 * revisions never carry the bit.
 */
export const PhiCmsAreaRevisionFlags = {
  ...PhiCmsRevisionFlags,
  Modules: 1 << 3,
} as const;

export const DEFAULT_PHI_CMS_VISIBILITY_MASK = PhiCmsVisibilityContext.PublicArea;

/**
 * The identity a CMS node carries, in the one encoding both sides must compute alike.
 *
 * A node id is not allocated, it is derived: a Preset node's id is a hash of the Module, the preset
 * and the node key, so the same node has the same id before any row exists and after every
 * republish. The site UI derives it to address blocks and Pages; phi-server derives it to check that
 * stored wiring points at nodes that are really there, and to write Page identities of its own.
 *
 * Which is why this cannot be two implementations agreeing by inspection -- and it was exactly that:
 * `hashPresetIdentity` stood twice, line for line, in `@phis/ui` and in phi-server. The two had to
 * produce identical bytes forever, and a changed constant on one side would not have failed
 * anything loudly. It would have given one process a different Page identity than the other, and
 * Pages would have stopped resolving with nothing to point at.
 *
 * That makes it the exception this package's rule allows for. Everywhere else the rule is shape here,
 * membership with whoever holds the registry; here there is no shape to check, only an arithmetic --
 * and the reason it belongs here is precisely that the arithmetic must be one.
 */

const PHI_CMS_INSTANCE_ID_BYTE_LENGTH = 12;
const PHI_CMS_INSTANCE_ID_ENCODED_LENGTH = 16;
const PHI_CMS_INSTANCE_ID_VERSION = 1;
const PHI_CMS_INSTANCE_ID_ORIGIN_PRESET = 1;
const PHI_CMS_INSTANCE_ID_ORIGIN_DRAFT = 2;
const PHI_CMS_INSTANCE_ID_VERSION_SHIFT = 4;
const PHI_CMS_INSTANCE_ID_ORIGIN_MASK = 0x0f;
const PHI_CMS_INSTANCE_ID_PATTERN = /^[A-Za-z0-9_-]{16}$/;
const PHI_CMS_BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const PHI_CMS_MAX_DRAFT_REVISION_ID = 0xffff_ffff_ffff;
const PHI_CMS_MAX_DRAFT_SEQUENCE = 0xffff_ffff;

declare const PHI_CMS_INSTANCE_ID_BRAND: unique symbol;

export type PhiCmsInstanceId = string & {
  readonly [PHI_CMS_INSTANCE_ID_BRAND]: "PhiCmsInstanceId";
};

export type PhiCmsInstanceOrigin = "preset" | "draft";
export type PhiCmsInstanceDomain = "area" | "page" | "navigation";

const PHI_CMS_INSTANCE_DOMAIN_CODES = {
  area: 1,
  page: 2,
  navigation: 3,
} as const satisfies Record<PhiCmsInstanceDomain, number>;

const PHI_CMS_INSTANCE_DOMAINS_BY_CODE = new Map<number, PhiCmsInstanceDomain>(
  Object.entries(PHI_CMS_INSTANCE_DOMAIN_CODES).map(([domain, code]) => [
    code,
    domain as PhiCmsInstanceDomain,
  ]),
);

export type PhiCmsInstanceIdDescriptor =
  | {
      version: 1;
      origin: "preset";
      domain: PhiCmsInstanceDomain;
    }
  | {
      version: 1;
      origin: "draft";
      domain: PhiCmsInstanceDomain;
      draftRevisionId: number;
      sequence: number;
    };

export type PhiCmsPresetInstanceIdentity = {
  domain: PhiCmsInstanceDomain;
  ownerModuleId: string;
  presetKey: string;
  nodeKey: string;
};

function encodeBase64Url(bytes: Uint8Array) {
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = bytes[index + 1] ?? 0;
    const third = bytes[index + 2] ?? 0;
    output += PHI_CMS_BASE64URL_ALPHABET[first >>> 2];
    output += PHI_CMS_BASE64URL_ALPHABET[((first & 0x03) << 4) | (second >>> 4)];
    output += PHI_CMS_BASE64URL_ALPHABET[((second & 0x0f) << 2) | (third >>> 6)];
    output += PHI_CMS_BASE64URL_ALPHABET[third & 0x3f];
  }
  return output;
}

function decodeBase64Url(value: string) {
  if (!PHI_CMS_INSTANCE_ID_PATTERN.test(value)) {
    return null;
  }

  const bytes = new Uint8Array(PHI_CMS_INSTANCE_ID_BYTE_LENGTH);
  for (let index = 0; index < value.length; index += 4) {
    const first = PHI_CMS_BASE64URL_ALPHABET.indexOf(value[index]!);
    const second = PHI_CMS_BASE64URL_ALPHABET.indexOf(value[index + 1]!);
    const third = PHI_CMS_BASE64URL_ALPHABET.indexOf(value[index + 2]!);
    const fourth = PHI_CMS_BASE64URL_ALPHABET.indexOf(value[index + 3]!);
    if (first < 0 || second < 0 || third < 0 || fourth < 0) {
      return null;
    }
    const byteIndex = (index / 4) * 3;
    bytes[byteIndex] = (first << 2) | (second >>> 4);
    bytes[byteIndex + 1] = ((second & 0x0f) << 4) | (third >>> 2);
    bytes[byteIndex + 2] = ((third & 0x03) << 6) | fourth;
  }
  return bytes;
}

function createHeader(origin: number) {
  return (PHI_CMS_INSTANCE_ID_VERSION << PHI_CMS_INSTANCE_ID_VERSION_SHIFT) | origin;
}

function readHeader(bytes: Uint8Array) {
  const version = bytes[0]! >>> PHI_CMS_INSTANCE_ID_VERSION_SHIFT;
  const origin = bytes[0]! & PHI_CMS_INSTANCE_ID_ORIGIN_MASK;
  return { version, origin };
}

function assertSafeIntegerInRange(value: number, min: number, max: number, label: string) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${label} must be a safe integer from ${min} through ${max}.`);
  }
}

function writeUnsignedBigEndian(bytes: Uint8Array, offset: number, length: number, value: number) {
  let remaining = value;
  for (let index = offset + length - 1; index >= offset; index -= 1) {
    bytes[index] = remaining % 256;
    remaining = Math.floor(remaining / 256);
  }
}

function readUnsignedBigEndian(bytes: Uint8Array, offset: number, length: number) {
  let value = 0;
  for (let index = offset; index < offset + length; index += 1) {
    value = (value * 256) + bytes[index]!;
  }
  return value;
}

function normalizeIdentityPart(value: string, label: string) {
  const normalized = value.trim();
  if (!normalized) {
    throw new Error(`${label} must not be empty.`);
  }
  return normalized;
}

function hashPresetIdentity(value: string) {
  const bytes = new TextEncoder().encode(value);
  const state = new Uint32Array([0x811c9dc5, 0x9e3779b9, 0x85ebca6b]);
  const primes = [0x01000193, 0x27d4eb2d, 0x165667b1] as const;

  for (const byte of bytes) {
    for (let index = 0; index < state.length; index += 1) {
      state[index] = Math.imul(state[index]! ^ (byte + index * 17), primes[index]!) >>> 0;
      state[index] = state[index]! ^ (state[index]! >>> 13);
    }
  }

  const result = new Uint8Array(10);
  for (let index = 0; index < result.length; index += 1) {
    const lane = index % state.length;
    state[lane] = Math.imul(state[lane]! ^ (index + bytes.length), primes[lane]!) >>> 0;
    result[index] = state[lane]! >>> ((index % 4) * 8);
  }
  return result;
}

export function createPhiDraftCmsInstanceId({
  domain,
  draftRevisionId,
  sequence,
}: {
  domain: PhiCmsInstanceDomain;
  draftRevisionId: number;
  sequence: number;
}): PhiCmsInstanceId {
  assertSafeIntegerInRange(draftRevisionId, 1, PHI_CMS_MAX_DRAFT_REVISION_ID, "Draft revision id");
  assertSafeIntegerInRange(sequence, 1, PHI_CMS_MAX_DRAFT_SEQUENCE, "Draft node sequence");

  const bytes = new Uint8Array(PHI_CMS_INSTANCE_ID_BYTE_LENGTH);
  bytes[0] = createHeader(PHI_CMS_INSTANCE_ID_ORIGIN_DRAFT);
  bytes[1] = PHI_CMS_INSTANCE_DOMAIN_CODES[domain];
  writeUnsignedBigEndian(bytes, 2, 6, draftRevisionId);
  writeUnsignedBigEndian(bytes, 8, 4, sequence);
  return encodeBase64Url(bytes) as PhiCmsInstanceId;
}

export function createPhiPresetCmsInstanceId({
  domain,
  ownerModuleId,
  presetKey,
  nodeKey,
}: PhiCmsPresetInstanceIdentity): PhiCmsInstanceId {
  const identity = [
    `v${PHI_CMS_INSTANCE_ID_VERSION}`,
    domain,
    normalizeIdentityPart(ownerModuleId, "Preset owner module id"),
    normalizeIdentityPart(presetKey, "Preset key"),
    normalizeIdentityPart(nodeKey, "Preset node key"),
  ].join("\u001f");
  const bytes = new Uint8Array(PHI_CMS_INSTANCE_ID_BYTE_LENGTH);
  bytes[0] = createHeader(PHI_CMS_INSTANCE_ID_ORIGIN_PRESET);
  bytes[1] = PHI_CMS_INSTANCE_DOMAIN_CODES[domain];
  bytes.set(hashPresetIdentity(identity), 2);
  return encodeBase64Url(bytes) as PhiCmsInstanceId;
}

export function readPhiCmsInstanceIdDescriptor(value: unknown): PhiCmsInstanceIdDescriptor | null {
  if (typeof value !== "string" || value.length !== PHI_CMS_INSTANCE_ID_ENCODED_LENGTH) {
    return null;
  }
  const bytes = decodeBase64Url(value);
  if (!bytes) {
    return null;
  }
  const header = readHeader(bytes);
  if (header.version !== PHI_CMS_INSTANCE_ID_VERSION) {
    return null;
  }
  const domain = PHI_CMS_INSTANCE_DOMAINS_BY_CODE.get(bytes[1]!);
  if (!domain) {
    return null;
  }
  if (header.origin === PHI_CMS_INSTANCE_ID_ORIGIN_PRESET) {
    return { version: 1, origin: "preset", domain };
  }
  if (header.origin !== PHI_CMS_INSTANCE_ID_ORIGIN_DRAFT) {
    return null;
  }
  const draftRevisionId = readUnsignedBigEndian(bytes, 2, 6);
  const sequence = readUnsignedBigEndian(bytes, 8, 4);
  if (draftRevisionId < 1 || sequence < 1) {
    return null;
  }
  return { version: 1, origin: "draft", domain, draftRevisionId, sequence };
}

export function isPhiCmsInstanceId(value: unknown): value is PhiCmsInstanceId {
  return readPhiCmsInstanceIdDescriptor(value) !== null;
}

export function readPhiCmsInstanceId(value: unknown): PhiCmsInstanceId | null {
  return isPhiCmsInstanceId(value) ? value : null;
}

export function comparePhiCmsInstanceIds(left: PhiCmsInstanceId, right: PhiCmsInstanceId) {
  return left === right ? 0 : left < right ? -1 : 1;
}
