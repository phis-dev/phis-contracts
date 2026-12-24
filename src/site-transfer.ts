import { createHash } from "node:crypto";

import { isPhiCmsAreaKey, readPhiCmsInstanceIdDescriptor } from "./cms.js";

/**
 * The file a Site export writes and an import reads: one Site's Builder state, portable between Sites and
 * installations (phis-server, CLI.md, "Site export and import").
 *
 * `phis`, `phis-site`, the Site and Core read, check and narrow a file with this code. Nothing here touches a
 * file or a database. Node only (`node:crypto`).
 *
 * **Site-neutral.** The file names no Site, no Site id and no path on disk. Ids that only mean something
 * on the Site they were read from -- an Asset id, a Site Page's scope id -- stay in the trees as they were
 * and are listed once in `references` by what identifies them anywhere: an Asset by its Space, folder
 * path and file name, a Site Page by Area and path. An import maps each through that list onto the
 * target and refuses what it cannot map (Core's plan).
 *
 * **Deterministic.** The same Site state is the same bytes: object keys are sorted at every depth, lists
 * that are sets are sorted by their identity, and the file carries no time stamp. A diff of two exports
 * is therefore a diff of two states.
 *
 * **Versioned per part.** Each part carries its own `version`, so one part's shape can change without
 * declaring every other part's file unreadable. A reader refuses a version it does not know.
 *
 * Not a backup of the database: drafts, revision history, Media files, people and Add-on data are not in
 * it. It is what the Builder publishes, in a form that survives a move.
 */

export const PHIS_SITE_TRANSFER_FORMAT = "phis-site-transfer";
export const PHIS_SITE_TRANSFER_VERSION = 2;

/** The parts, in the order an import applies them. */
export const PHIS_SITE_TRANSFER_PARTS = [
  "settings",
  "theme",
  "modules",
  "structure",
  "pages",
  "navigation",
  "translations",
] as const;

export type PhisSiteTransferPart = (typeof PHIS_SITE_TRANSFER_PARTS)[number];

/**
 * What `--parts` means when it is not given: everything but `settings`, which only moves when somebody
 * asks for it by name -- a Site's name and contact address are rarely what a transfer is about.
 */
export const PHIS_SITE_TRANSFER_DEFAULT_PARTS: readonly PhisSiteTransferPart[] = PHIS_SITE_TRANSFER_PARTS
  .filter((part) => part !== "settings");

/** The version of each part's shape this code reads and writes. */
export const PHIS_SITE_TRANSFER_PART_VERSIONS: Readonly<Record<PhisSiteTransferPart, number>> = {
  settings: 1,
  theme: 1,
  modules: 1,
  structure: 2,
  pages: 2,
  navigation: 1,
  translations: 1,
};

export type PhisSiteTransferContentValue = {
  storage: "text" | "html" | "markdown" | "asset";
  /**
   * The text, or the Asset id for `asset`: the published version, else the current one. `null` only for
   * `asset`: the content shows no image.
   */
  value: string | number | null;
  /**
   * Whether `value` is what the source shows live. A bound Widget whose content was never published
   * carries its current version with `false`: without a value the target could not bind it at all.
   */
  published: boolean;
  /**
   * The source's Publisher took the text off the live Site. The target keeps it off: a Page publish leaves it
   * offline, and only publishing the text itself puts it live. Stated only where it is so, and only beside
   * `published: false`.
   */
  withdrawn?: true;
};

/** Bound Widget content, keyed by the Widget's instance id. */
export type PhisSiteTransferContent = Record<string, PhisSiteTransferContentValue>;

export type PhisSiteTransferModulesPart = {
  version: 1;
  /** Per Area key: the published `{ modules }` config of its Modules revision. */
  areas: Record<string, { config: Record<string, unknown> }>;
};

/*
 * Content that hangs on no tree of the file: what somebody wrote for a Widget of a Module's preset which the
 * Site has not stored (Core's `site_content` row without a published tree that binds it). A preset node's
 * instance id is the same on every Site, so it needs no mapping; the entry names where the content is shown,
 * as Core files it, and nothing about who wrote it.
 */

/** A text or image of a Module's Page, filed under the Page's preset. */
export type PhisSiteTransferPageContent = PhisSiteTransferContentValue & {
  /** A preset node's id (`PhiCmsInstanceId`, origin `preset`). */
  instanceId: string;
  area: string;
  ownerModuleId: string;
  presetKey: string;
};

/** A text or image of an Area's header and footer. */
export type PhisSiteTransferAreaContent = PhisSiteTransferContentValue & {
  instanceId: string;
  area: string;
};

export type PhisSiteTransferStructurePart = {
  version: 2;
  /** Per Area key: the published structure revision's tree (without `area`), and its bound content. */
  areas: Record<string, { tree: Record<string, unknown>; content: PhisSiteTransferContent }>;
  /** Header and footer content no tree of `areas` binds, by instance id. */
  contents: PhisSiteTransferAreaContent[];
};

export type PhisSiteTransferPage = {
  area: string;
  /** A Site Page's path; null for a Module Page's override, which `ownerModuleId`/`presetKey` name. */
  path: string | null;
  ownerModuleId: string | null;
  presetKey: string | null;
  /** The Page's title and description in the Site's source language. */
  meta: { title: string | null; description: string | null };
  /** The published Page revision's tree, without `area`, a Site Page's `path`, `page.id` and the message ids. */
  tree: Record<string, unknown>;
  content: PhisSiteTransferContent;
};

export type PhisSiteTransferPagesPart = {
  version: 2;
  pages: PhisSiteTransferPage[];
  /** Module Page content no tree of `pages` binds, by instance id. */
  contents: PhisSiteTransferPageContent[];
};

export type PhisSiteTransferNavigationPart = {
  version: 1;
  /** Per Navigation key (`<area>:<name>`): the published overlay. */
  menus: Record<string, { overlay: Record<string, unknown> }>;
};

export type PhisSiteTransferThemePart = {
  version: 1;
  /** Per Theme key: the published revision's label and Theme. */
  themes: Record<string, { label: string | null; theme: Record<string, unknown> }>;
  /**
   * The key of the Theme the Site shows (`sites.theme`), one of `themes`; null when the Site shows none
   * of its stored Themes. An import with `--publish` makes this one live and no other.
   */
  live: string | null;
};

export type PhisSiteTransferTranslation = {
  ctx: string;
  msg: string;
  /** Per locale, what the Site's store answers for the message. */
  translations: Record<string, string>;
};

export type PhisSiteTransferTranslationsPart = {
  version: 1;
  entries: PhisSiteTransferTranslation[];
};

/**
 * The Site's own settings that travel: no hostname, no public URL, no sender address derived from them,
 * no secret. A transfer that carried the address would point the target at the source's domain.
 */
export type PhisSiteTransferSettingsPart = {
  version: 1;
  name: string;
  supportEmail: string;
  timeZone: string;
  defaultLocale: string;
  availableLocales: string[];
};

export type PhisSiteTransferParts = {
  settings?: PhisSiteTransferSettingsPart;
  theme?: PhisSiteTransferThemePart;
  modules?: PhisSiteTransferModulesPart;
  structure?: PhisSiteTransferStructurePart;
  pages?: PhisSiteTransferPagesPart;
  navigation?: PhisSiteTransferNavigationPart;
  translations?: PhisSiteTransferTranslationsPart;
};

/** Where an Asset is, said so that another Site can find its copy. */
export type PhisSiteTransferAssetIdentity = {
  /** `site`, `group:<key>` or `addon:<id>`; a person's own Space never travels. */
  space: string;
  /** Folder names from the Space's root, joined by `/`; empty for the root. */
  folder: string;
  name: string;
  /** `<algorithm>:<value>`, where the Asset has one; tells two files of one name apart. */
  checksum: string | null;
};

export type PhisSiteTransferPageIdentity = {
  area: string;
  path: string;
};

export type PhisSiteTransferReferences = {
  /** Keyed by the Asset id the trees carry. */
  assets: Record<string, PhisSiteTransferAssetIdentity>;
  /** Keyed by the Site Page scope id the trees' references carry. */
  pages: Record<string, PhisSiteTransferPageIdentity>;
};

/**
 * The Module packages the Site was built with, as its hosts reported them (`/site-host`), and one
 * hash over the list. The Server cannot parse a Widget's config -- the Site does, with these packages --
 * so an import into a Site built from other packages is refused unless the operator forces it.
 */
export type PhisSiteTransferModulePackages = {
  fingerprint: string;
  packages: Array<{ name: string; version: string }>;
};

export type PhisSiteTransferFile = {
  format: typeof PHIS_SITE_TRANSFER_FORMAT;
  version: typeof PHIS_SITE_TRANSFER_VERSION;
  /**
   * An opaque mark of the Site the file was read from (`sha256:` over its row's identity), never its id.
   * An import into the same Site -- a restore -- keeps the node ids its trees minted on that Site; any
   * other target gets new ones (DB.md, CMS node identity).
   */
  origin: string;
  /** The language the trees' texts and `meta` are written in. */
  sourceLocale: string;
  modulePackages: PhisSiteTransferModulePackages;
  references: PhisSiteTransferReferences;
  parts: PhisSiteTransferParts;
};

/**
 * `--parts a,b,c`, checked: known names, no repeats, in apply order. Absent means the default set.
 */
export function readPhisSiteTransferParts(value: string | readonly string[] | null | undefined): PhisSiteTransferPart[] {
  if (value == null) {
    return [...PHIS_SITE_TRANSFER_DEFAULT_PARTS];
  }
  const names = (typeof value === "string" ? value.split(",") : [...value]).map((name) => name.trim());
  if (names.length === 0 || names.some((name) => !name)) {
    throw new Error(`--parts names one or more of ${PHIS_SITE_TRANSFER_PARTS.join(", ")}, separated by commas.`);
  }
  const seen = new Set<string>();
  for (const name of names) {
    if (!(PHIS_SITE_TRANSFER_PARTS as readonly string[]).includes(name)) {
      throw new Error(`"${name}" is not a part; the parts are ${PHIS_SITE_TRANSFER_PARTS.join(", ")}.`);
    }
    if (seen.has(name)) {
      throw new Error(`--parts names "${name}" twice.`);
    }
    seen.add(name);
  }
  return PHIS_SITE_TRANSFER_PARTS.filter((part) => seen.has(part));
}

/** JSON with object keys sorted at every depth: the same value is the same text. */
export function stringifyPhisSiteTransfer(value: unknown): string {
  return `${JSON.stringify(sortPhisJsonKeys(value), null, 2)}\n`;
}

export function sortPhisJsonKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortPhisJsonKeys);
  }
  if (isPlainRecord(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => value[key] !== undefined)
        .sort()
        .map((key) => [key, sortPhisJsonKeys(value[key])]),
    );
  }
  return value;
}

/**
 * One hash over a Module package list: `sha256:` and the hex digest of the sorted `name@version` lines.
 * Order and duplicates in the list do not change it.
 */
export function computePhisModulePackagesFingerprint(packages: ReadonlyArray<{ name: string; version: string }>) {
  const lines = [...new Set(packages.map((entry) => `${entry.name}@${entry.version}`))].sort();
  return `sha256:${createHash("sha256").update(lines.join("\n")).digest("hex")}`;
}

/** The origin mark of a Site: one hash over what makes its row that row, and survives a dump. */
export function computePhisSiteTransferOrigin(site: { id: number; key: string; createdAt: string }) {
  return `sha256:${createHash("sha256").update(`phis-site|${site.id}|${site.key}|${site.createdAt}`).digest("hex")}`;
}

export function buildPhisModulePackages(
  packages: ReadonlyArray<{ name: string; version: string }>,
): PhisSiteTransferModulePackages {
  const sorted = [...new Map(packages.map((entry) => [`${entry.name}@${entry.version}`, entry])).values()]
    .map((entry) => ({ name: entry.name, version: entry.version }))
    .sort((left, right) => left.name.localeCompare(right.name) || left.version.localeCompare(right.version));
  return { fingerprint: computePhisModulePackagesFingerprint(sorted), packages: sorted };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** One leading slash, none trailing: how the Builder stores a Site Page's path. */
function normalizePagePath(input: string) {
  const trimmed = input.trim().replace(/^\/+/, "").replace(/\/+$/, "");
  return trimmed ? `/${trimmed}` : "/";
}

/**
 * How a Page is addressed in an Area: `<area>/<path>` a Site Page, `<area>@<module id>#<preset key>` a Module
 * Page the Site has overridden, which has no path of its own. No Area key holds `/` or `@`, so the first of
 * the two says which it is.
 */
function pageAddress(page: Pick<PhisSiteTransferPage, "area" | "path" | "ownerModuleId" | "presetKey">) {
  return page.path != null ? `${page.area}${page.path}` : `${page.area}@${page.ownerModuleId}#${page.presetKey}`;
}

function fail(path: string, message: string): never {
  throw new Error(`Site transfer file: ${path} ${message}`);
}

function readRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isPlainRecord(value)) fail(path, "must be an object.");
  return value;
}

function readString(value: unknown, path: string): string {
  if (typeof value !== "string") fail(path, "must be a string.");
  return value;
}

function readNullableString(value: unknown, path: string): string | null {
  if (value === null) return null;
  return readString(value, path);
}

/**
 * A Site Page's path as the Builder stores it (`normalizePagePath`): one leading slash, none trailing.
 * An empty one is refused rather than read as the root.
 */
function readPagePath(value: unknown, path: string): string {
  const text = readString(value, path);
  if (!text.trim()) fail(path, "must be a path.");
  return normalizePagePath(text);
}

function readAreaKey(value: string, path: string) {
  if (!isPhiCmsAreaKey(value)) fail(path, `names "${value}", which is not an Area.`);
  return value;
}

function readPartVersion(record: Record<string, unknown>, part: PhisSiteTransferPart, path: string) {
  if (record.version !== PHIS_SITE_TRANSFER_PART_VERSIONS[part]) {
    fail(`${path}.version`, `is ${JSON.stringify(record.version)}; this PhiS reads version ${PHIS_SITE_TRANSFER_PART_VERSIONS[part]} of the ${part} part.`);
  }
}

function readContentValue(item: Record<string, unknown>, path: string): PhisSiteTransferContentValue {
  const storage = item.storage;
  if (storage !== "text" && storage !== "html" && storage !== "markdown" && storage !== "asset") {
    fail(`${path}.storage`, "must be text, html, markdown or asset.");
  }
  if (storage === "asset") {
    if (item.value !== null && (!Number.isSafeInteger(item.value) || (item.value as number) <= 0)) {
      fail(`${path}.value`, "must be an Asset id or null.");
    }
  } else {
    readString(item.value, `${path}.value`);
  }
  if (typeof item.published !== "boolean") fail(`${path}.published`, "must be true or false.");
  if (item.withdrawn !== undefined && (item.withdrawn !== true || item.published)) {
    fail(`${path}.withdrawn`, "must be true, beside published false, or left out.");
  }
  return {
    storage,
    value: item.value as string | number | null,
    published: item.published,
    ...(item.withdrawn === true ? { withdrawn: true as const } : {}),
  };
}

function readContent(value: unknown, path: string): PhisSiteTransferContent {
  const record = readRecord(value, path);
  const content: PhisSiteTransferContent = {};
  for (const [instanceId, entry] of Object.entries(record)) {
    content[instanceId] = readContentValue(readRecord(entry, `${path}.${instanceId}`), `${path}.${instanceId}`);
  }
  return content;
}

/**
 * The content of a part that hangs on no tree. One entry an instance over both parts (`seen`): two would be
 * written over each other.
 */
function readStandaloneContents<T extends { instanceId: string; area: string }>(
  value: unknown,
  path: string,
  seen: Map<string, string>,
  place: (item: Record<string, unknown>, path: string) => Omit<T, keyof PhisSiteTransferContentValue | "instanceId" | "area">,
): T[] {
  if (!Array.isArray(value)) fail(path, "must be a list.");
  return (value as unknown[]).map((entry, index) => {
    const at = `${path}[${index}]`;
    const item = readRecord(entry, at);
    const instanceId = readString(item.instanceId, `${at}.instanceId`);
    if (readPhiCmsInstanceIdDescriptor(instanceId)?.origin !== "preset") {
      fail(`${at}.instanceId`, "must be the id of a preset node.");
    }
    const earlier = seen.get(instanceId);
    if (earlier !== undefined) fail(at, `names the same Widget as ${earlier}.`);
    seen.set(instanceId, at);
    return {
      instanceId,
      area: readAreaKey(readString(item.area, `${at}.area`), `${at}.area`),
      ...place(item, at),
      ...readContentValue(item, at),
    } as unknown as T;
  });
}

/**
 * Reads a transfer file strictly: an unknown format, version, part or field shape is an error naming
 * where it is, never a part quietly skipped. Trees are checked for their outline only; their content is
 * checked by the Builder's validation when the import writes them.
 */
export function readPhisSiteTransferFile(value: unknown): PhisSiteTransferFile {
  const file = readRecord(value, "the file");
  if (file.format !== PHIS_SITE_TRANSFER_FORMAT) {
    fail("format", `must be "${PHIS_SITE_TRANSFER_FORMAT}".`);
  }
  if (file.version !== PHIS_SITE_TRANSFER_VERSION) {
    fail("version", `is ${JSON.stringify(file.version)}; this PhiS reads version ${PHIS_SITE_TRANSFER_VERSION}. Export the Site again with the same PhiS as the target.`);
  }
  const sourceLocale = readString(file.sourceLocale, "sourceLocale");
  const origin = readString(file.origin, "origin");
  if (!/^sha256:[0-9a-f]{64}$/u.test(origin)) fail("origin", "must be sha256:<64 hex digits>.");

  const packagesRecord = readRecord(file.modulePackages, "modulePackages");
  if (!Array.isArray(packagesRecord.packages)) fail("modulePackages.packages", "must be a list.");
  const packages = (packagesRecord.packages as unknown[]).map((entry, index) => {
    const item = readRecord(entry, `modulePackages.packages[${index}]`);
    return {
      name: readString(item.name, `modulePackages.packages[${index}].name`),
      version: readString(item.version, `modulePackages.packages[${index}].version`),
    };
  });
  const modulePackages = buildPhisModulePackages(packages);
  if (packagesRecord.fingerprint !== modulePackages.fingerprint) {
    fail("modulePackages.fingerprint", "does not match its package list.");
  }

  const referencesRecord = readRecord(file.references, "references");
  const assets: PhisSiteTransferReferences["assets"] = {};
  for (const [id, entry] of Object.entries(readRecord(referencesRecord.assets, "references.assets"))) {
    if (!/^[1-9]\d*$/u.test(id)) fail(`references.assets.${id}`, "is not an Asset id.");
    const item = readRecord(entry, `references.assets.${id}`);
    assets[id] = {
      space: readString(item.space, `references.assets.${id}.space`),
      folder: readString(item.folder, `references.assets.${id}.folder`),
      name: readString(item.name, `references.assets.${id}.name`),
      checksum: readNullableString(item.checksum, `references.assets.${id}.checksum`),
    };
  }
  const pageRefs: PhisSiteTransferReferences["pages"] = {};
  for (const [id, entry] of Object.entries(readRecord(referencesRecord.pages, "references.pages"))) {
    if (!/^[1-9]\d*$/u.test(id)) fail(`references.pages.${id}`, "is not a Page scope id.");
    const item = readRecord(entry, `references.pages.${id}`);
    pageRefs[id] = {
      area: readAreaKey(readString(item.area, `references.pages.${id}.area`), `references.pages.${id}.area`),
      path: readPagePath(item.path, `references.pages.${id}.path`),
    };
  }

  const partsRecord = readRecord(file.parts, "parts");
  const parts: PhisSiteTransferParts = {};
  const standalone = new Map<string, string>();
  for (const name of Object.keys(partsRecord)) {
    if (!(PHIS_SITE_TRANSFER_PARTS as readonly string[]).includes(name)) {
      fail(`parts.${name}`, `is not a part; the parts are ${PHIS_SITE_TRANSFER_PARTS.join(", ")}.`);
    }
  }

  if (partsRecord.settings !== undefined) {
    const record = readRecord(partsRecord.settings, "parts.settings");
    readPartVersion(record, "settings", "parts.settings");
    if (!Array.isArray(record.availableLocales)) fail("parts.settings.availableLocales", "must be a list.");
    parts.settings = {
      version: 1,
      name: readString(record.name, "parts.settings.name"),
      supportEmail: readString(record.supportEmail, "parts.settings.supportEmail"),
      timeZone: readString(record.timeZone, "parts.settings.timeZone"),
      defaultLocale: readString(record.defaultLocale, "parts.settings.defaultLocale"),
      availableLocales: (record.availableLocales as unknown[])
        .map((locale, index) => readString(locale, `parts.settings.availableLocales[${index}]`)),
    };
  }

  if (partsRecord.theme !== undefined) {
    const record = readRecord(partsRecord.theme, "parts.theme");
    readPartVersion(record, "theme", "parts.theme");
    const themes: PhisSiteTransferThemePart["themes"] = {};
    for (const [key, entry] of Object.entries(readRecord(record.themes, "parts.theme.themes"))) {
      const item = readRecord(entry, `parts.theme.themes.${key}`);
      themes[key] = {
        label: readNullableString(item.label, `parts.theme.themes.${key}.label`),
        theme: readRecord(item.theme, `parts.theme.themes.${key}.theme`),
      };
    }
    if (record.live === undefined) fail("parts.theme.live", "must name the live Theme's key, or be null.");
    const live = readNullableString(record.live, "parts.theme.live");
    if (live != null && themes[live] === undefined) fail("parts.theme.live", `names "${live}", which is not one of the part's Themes.`);
    parts.theme = { version: 1, themes, live };
  }

  if (partsRecord.modules !== undefined) {
    const record = readRecord(partsRecord.modules, "parts.modules");
    readPartVersion(record, "modules", "parts.modules");
    const areas: PhisSiteTransferModulesPart["areas"] = {};
    for (const [area, entry] of Object.entries(readRecord(record.areas, "parts.modules.areas"))) {
      readAreaKey(area, `parts.modules.areas.${area}`);
      const item = readRecord(entry, `parts.modules.areas.${area}`);
      areas[area] = { config: readRecord(item.config, `parts.modules.areas.${area}.config`) };
    }
    parts.modules = { version: 1, areas };
  }

  if (partsRecord.structure !== undefined) {
    const record = readRecord(partsRecord.structure, "parts.structure");
    readPartVersion(record, "structure", "parts.structure");
    const areas: PhisSiteTransferStructurePart["areas"] = {};
    for (const [area, entry] of Object.entries(readRecord(record.areas, "parts.structure.areas"))) {
      readAreaKey(area, `parts.structure.areas.${area}`);
      const item = readRecord(entry, `parts.structure.areas.${area}`);
      areas[area] = {
        tree: readRecord(item.tree, `parts.structure.areas.${area}.tree`),
        content: readContent(item.content, `parts.structure.areas.${area}.content`),
      };
    }
    parts.structure = {
      version: 2,
      areas,
      contents: readStandaloneContents<PhisSiteTransferAreaContent>(record.contents, "parts.structure.contents", standalone, () => ({})),
    };
  }

  if (partsRecord.pages !== undefined) {
    const record = readRecord(partsRecord.pages, "parts.pages");
    readPartVersion(record, "pages", "parts.pages");
    if (!Array.isArray(record.pages)) fail("parts.pages.pages", "must be a list.");
    const addresses = new Map<string, number>();
    parts.pages = {
      version: 2,
      contents: readStandaloneContents<PhisSiteTransferPageContent>(record.contents, "parts.pages.contents", standalone, (item, at) => ({
        ownerModuleId: readString(item.ownerModuleId, `${at}.ownerModuleId`),
        presetKey: readString(item.presetKey, `${at}.presetKey`),
      })),
      pages: (record.pages as unknown[]).map((entry, index) => {
        const path = `parts.pages.pages[${index}]`;
        const item = readRecord(entry, path);
        const area = readAreaKey(readString(item.area, `${path}.area`), `${path}.area`);
        const pagePath = item.path === null ? null : readPagePath(item.path, `${path}.path`);
        const ownerModuleId = readNullableString(item.ownerModuleId, `${path}.ownerModuleId`);
        const presetKey = readNullableString(item.presetKey, `${path}.presetKey`);
        if ((pagePath == null) === (ownerModuleId == null || presetKey == null)) {
          fail(path, "names a Page by path or by ownerModuleId and presetKey, one of them.");
        }
        // One entry per Page: two with one address would be written over each other.
        const address = pageAddress({ area, path: pagePath, ownerModuleId, presetKey });
        const earlier = addresses.get(address);
        if (earlier !== undefined) fail(path, `addresses the same Page as parts.pages.pages[${earlier}] (${address}).`);
        addresses.set(address, index);
        const meta = readRecord(item.meta, `${path}.meta`);
        return {
          area,
          path: pagePath,
          ownerModuleId,
          presetKey,
          meta: {
            title: readNullableString(meta.title, `${path}.meta.title`),
            description: readNullableString(meta.description, `${path}.meta.description`),
          },
          tree: readRecord(item.tree, `${path}.tree`),
          content: readContent(item.content, `${path}.content`),
        };
      }),
    };
  }

  if (partsRecord.navigation !== undefined) {
    const record = readRecord(partsRecord.navigation, "parts.navigation");
    readPartVersion(record, "navigation", "parts.navigation");
    const menus: PhisSiteTransferNavigationPart["menus"] = {};
    for (const [key, entry] of Object.entries(readRecord(record.menus, "parts.navigation.menus"))) {
      const separator = key.indexOf(":");
      if (separator <= 0) fail(`parts.navigation.menus.${key}`, "is not a Navigation key (<area>:<name>).");
      readAreaKey(key.slice(0, separator), `parts.navigation.menus.${key}`);
      const item = readRecord(entry, `parts.navigation.menus.${key}`);
      menus[key] = { overlay: readRecord(item.overlay, `parts.navigation.menus.${key}.overlay`) };
    }
    parts.navigation = { version: 1, menus };
  }

  if (partsRecord.translations !== undefined) {
    const record = readRecord(partsRecord.translations, "parts.translations");
    readPartVersion(record, "translations", "parts.translations");
    if (!Array.isArray(record.entries)) fail("parts.translations.entries", "must be a list.");
    parts.translations = {
      version: 1,
      entries: (record.entries as unknown[]).map((entry, index) => {
        const path = `parts.translations.entries[${index}]`;
        const item = readRecord(entry, path);
        const translations: Record<string, string> = {};
        for (const [locale, text] of Object.entries(readRecord(item.translations, `${path}.translations`))) {
          translations[locale] = readString(text, `${path}.translations.${locale}`);
        }
        return { ctx: readString(item.ctx, `${path}.ctx`), msg: readString(item.msg, `${path}.msg`), translations };
      }),
    };
  }

  return {
    format: PHIS_SITE_TRANSFER_FORMAT,
    version: PHIS_SITE_TRANSFER_VERSION,
    origin,
    sourceLocale,
    modulePackages,
    references: { assets, pages: pageRefs },
    parts,
  };
}

/** The parts a file holds, in apply order. */
export function listPhisSiteTransferParts(file: Pick<PhisSiteTransferFile, "parts">): PhisSiteTransferPart[] {
  return PHIS_SITE_TRANSFER_PARTS.filter((part) => file.parts[part] !== undefined);
}

/* Editors: pure changes to a file or to one Area of it, as `area modules` and `area set` make them. */

type ModulesConfig = Record<string, unknown> & { modules?: Record<string, unknown> };

/**
 * The Area's Module selection with Modules added and removed. Only `runtimeModules` is Core's to change:
 * what a Module brings with it -- seeds, Media kinds, thread kinds -- is in its package, which the
 * Builder reads and the Server does not. A removed Module takes its seed entry and the auth provider
 * role with it, so the selection never names a Module it does not run.
 */
export function editPhisAreaModules(config: ModulesConfig, add: readonly string[], remove: readonly string[]) {
  const modules = isPlainRecord(config.modules) ? { ...config.modules } : {};
  const running = Array.isArray(modules.runtimeModules)
    ? modules.runtimeModules.filter((id): id is string => typeof id === "string")
    : [];
  const removed = new Set(remove);
  for (const id of remove) {
    if (!running.includes(id)) throw new Error(`The Area does not run ${id}.`);
  }
  for (const id of add) {
    if (running.includes(id)) throw new Error(`The Area already runs ${id}.`);
    if (!/^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*\/modules\/[a-z0-9][\w./-]*$/iu.test(id)) {
      throw new Error(`"${id}" is not a Module id (<package>/modules/<name>).`);
    }
  }
  modules.runtimeModules = [...running.filter((id) => !removed.has(id)), ...add];
  if (Array.isArray(modules.seed)) {
    modules.seed = modules.seed.filter((seed) => !(isPlainRecord(seed) && removed.has(seed.moduleId as string)));
  }
  if (typeof modules.authUiProviderModuleId === "string" && removed.has(modules.authUiProviderModuleId)) {
    modules.authUiProviderModuleId = null;
  }
  return { ...config, modules };
}

/** RFC 7396 JSON Merge Patch: `null` removes a key, an object merges, anything else replaces. */
export function mergePhisJsonPatch(target: unknown, patch: unknown): unknown {
  if (!isPlainRecord(patch)) return patch;
  const result: Record<string, unknown> = isPlainRecord(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete result[key];
    else result[key] = mergePhisJsonPatch(result[key], value);
  }
  return result;
}

/**
 * The Area's structure with one node's config patched: a Layout, a Widget or an Overlay by its instance
 * id, or a Region as `region:<id of its root Layout>`. The patch is a JSON Merge Patch on its `config`.
 */
export function patchPhisAreaNode(
  tree: Record<string, unknown>,
  node: string,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const region = node.startsWith("region:");
  const nodeId = region ? node.slice("region:".length) : node;
  let found = 0;
  const patchList = (list: unknown, matches: (node: Record<string, unknown>) => boolean) =>
    Array.isArray(list)
      ? list.map((node) => {
          if (!isPlainRecord(node) || !matches(node)) return node;
          found += 1;
          return { ...node, config: mergePhisJsonPatch(isPlainRecord(node.config) ? node.config : {}, patch) };
        })
      : list;
  const next = region
    ? { ...tree, regions: patchList(tree.regions, (entry) => entry.rootLayoutNodeId === nodeId) }
    : {
        ...tree,
        layoutNodes: patchList(tree.layoutNodes, (entry) => entry.id === nodeId),
        contentWidgets: patchList(tree.contentWidgets, (entry) => entry.id === nodeId),
        overlays: patchList(tree.overlays, (entry) => entry.id === nodeId),
      };
  if (found === 0) throw new Error(`The Area's structure has no ${region ? "Region rooted at" : "node"} ${nodeId}.`);
  return next;
}

/** A file with one part for one Area: what `area modules` and `area set` hand to the import. */
export function narrowPhisSiteTransferFile(
  file: PhisSiteTransferFile,
  part: "modules" | "structure",
  area: string,
  value: Record<string, unknown>,
): PhisSiteTransferFile {
  const parts = part === "modules"
    ? { modules: { version: 1 as const, areas: { [area]: { config: value } } } }
    : { structure: { version: 2 as const, areas: { [area]: { tree: value, content: file.parts.structure?.areas[area]?.content ?? {} } }, contents: [] } };
  return { ...file, parts };
}

/**
 * One thing of a file: `pages:<area>/<path>` (a Site Page), `pages:<area>@<module id>#<preset key>` (a Module
 * Page, `pages:app@@acme/shop/modules/orders#list`), `theme:<key>`, `structure:<area>`, `modules:<area>`,
 * `navigation:<area>:<name>`.
 *
 * The second Page name is what the Site holds of a Module Page, never the Page the Module ships: that one is in
 * its package, not in the file. It is the override, and the content written for the preset that hangs on no
 * tree of the file; a Module Page with neither is not in the file, and naming it throws. `structure:<area>`
 * is likewise the Area's stored tree and its header and footer content without one.
 */
export type PhisSiteTransferScopeName =
  | `pages:${string}/${string}`
  | `pages:${string}@${string}#${string}`
  | `${"theme" | "structure" | "modules" | "navigation"}:${string}`;

/**
 * The name of a Page, as the plan of an import prints it and `pickPhisSiteTransferScopes` takes it.
 */
export function formatPhisSiteTransferPageScope(
  page: Pick<PhisSiteTransferPage, "area" | "path" | "ownerModuleId" | "presetKey">,
): PhisSiteTransferScopeName {
  return `pages:${pageAddress(page)}` as PhisSiteTransferScopeName;
}

/** The name a plan gives content that hangs on no tree: its Module Page's, or the Area's structure. */
export function formatPhisSiteTransferContentScope(
  content: PhisSiteTransferPageContent | PhisSiteTransferAreaContent,
): PhisSiteTransferScopeName {
  return "presetKey" in content
    ? formatPhisSiteTransferPageScope({ ...content, path: null })
    : `structure:${content.area}`;
}

/** Whether a text, as `--only` is given it, is a name at all; whether a file holds the thing is the file's to say. */
export function isPhisSiteTransferScopeName(value: string): value is PhisSiteTransferScopeName {
  return /^(?:(?:theme|structure|modules|navigation):.|pages:[^/@]+(?:\/|@[^#]+#.))/u.test(value);
}

/**
 * The file cut down to the named things, for an import that writes only what stands in it and deletes nothing.
 * `settings` and `translations` have no scope name and are left out; the live Theme stays named only where it
 * is picked. A name the file does not hold throws.
 */
export function pickPhisSiteTransferScopes(
  file: PhisSiteTransferFile,
  only: readonly PhisSiteTransferScopeName[],
): PhisSiteTransferFile {
  if (only.length === 0) throw new Error("Name at least one scope.");
  const themes: PhisSiteTransferThemePart["themes"] = {};
  const modules: PhisSiteTransferModulesPart["areas"] = {};
  const structure: PhisSiteTransferStructurePart["areas"] = {};
  const menus: PhisSiteTransferNavigationPart["menus"] = {};
  const pages = new Set<PhisSiteTransferPage>();
  const pageContents = new Set<PhisSiteTransferPageContent>();
  const areaContents = new Set<PhisSiteTransferAreaContent>();
  let pickedPages = false;
  let pickedStructure = false;
  const pick = <T>(from: Record<string, T> | undefined, into: Record<string, T>, key: string, scope: string) => {
    const value = from && Object.hasOwn(from, key) ? from[key] : undefined;
    if (value === undefined) throw new Error(`The file holds no ${scope}.`);
    into[key] = value;
  };
  for (const scope of only) {
    if (!isPhisSiteTransferScopeName(scope)) throw new Error(`"${String(scope)}" is not a scope name.`);
    const separator = scope.indexOf(":");
    const kind = scope.slice(0, separator);
    const key = scope.slice(separator + 1);
    if (kind === "theme") pick(file.parts.theme?.themes, themes, key, scope);
    else if (kind === "modules") pick(file.parts.modules?.areas, modules, key, scope);
    else if (kind === "structure") {
      const contents = file.parts.structure?.contents.filter((entry) => entry.area === key) ?? [];
      contents.forEach((entry) => areaContents.add(entry));
      if (contents.length === 0 || Object.hasOwn(file.parts.structure?.areas ?? {}, key)) {
        pick(file.parts.structure?.areas, structure, key, scope);
      }
      pickedStructure = true;
    }
    else if (kind === "navigation") pick(file.parts.navigation?.menus, menus, key, scope);
    else {
      const mark = key.search(/[/@]/u);
      const address = key[mark] === "/" ? `${key.slice(0, mark)}${normalizePagePath(key.slice(mark))}` : key;
      const page = file.parts.pages?.pages.find((entry) => pageAddress(entry) === address);
      const contents = file.parts.pages?.contents.filter((entry) => formatPhisSiteTransferContentScope(entry) === `pages:${address}`) ?? [];
      if (!page && contents.length === 0) throw new Error(`The file holds no ${scope}.`);
      if (page) pages.add(page);
      contents.forEach((entry) => pageContents.add(entry));
      pickedPages = true;
    }
  }
  const parts: PhisSiteTransferParts = {};
  const live = file.parts.theme?.live ?? null;
  if (Object.keys(themes).length > 0) {
    parts.theme = { version: 1, themes, live: live !== null && Object.hasOwn(themes, live) ? live : null };
  }
  if (Object.keys(modules).length > 0) parts.modules = { version: 1, areas: modules };
  if (pickedStructure) {
    parts.structure = {
      version: 2,
      areas: structure,
      contents: (file.parts.structure?.contents ?? []).filter((entry) => areaContents.has(entry)),
    };
  }
  if (pickedPages) {
    parts.pages = {
      version: 2,
      pages: (file.parts.pages?.pages ?? []).filter((page) => pages.has(page)),
      contents: (file.parts.pages?.contents ?? []).filter((entry) => pageContents.has(entry)),
    };
  }
  if (Object.keys(menus).length > 0) parts.navigation = { version: 1, menus };
  return { ...file, parts };
}

/* The plan of an import. */

export type PhisSiteImportAction = "create" | "update" | "unchanged";

export type PhisSiteImportUnresolved =
  | {
      kind: "asset";
      sourceId: number;
      identity: PhisSiteTransferAssetIdentity | null;
      reason: "missing" | "ambiguous" | "personal" | "unknown";
      candidates?: number[];
    }
  | {
      kind: "page";
      sourceId: number;
      identity: { area: string; path: string } | null;
      reason: "missing" | "unknown";
    };

/** What an import would do with one content that hangs on no tree of the file (`contents` of a part). */
export type PhisSiteImportPlanContent = {
  instanceId: string;
  /** `pages:<area>@<module id>#<preset key>` or `structure:<area>`, as `--only` takes it. */
  scope: PhisSiteTransferScopeName;
  action: PhisSiteImportAction;
  /** As the file says it: whether the value was live on the source. */
  published: boolean;
};

/**
 * What an import would do, as Core's import routes answer it and `--json` prints it. Every field is always
 * present; lists are sorted (phis-server, CLI.md, "Site export and import").
 *
 * Every scope it names is a name `pickPhisSiteTransferScopes` takes, so one copied from a plan works in `--only`.
 * What has no name there is `null`, and its `part` says what it is: the settings, and under `theme` the switch
 * of the live Theme.
 */
export type PhisSiteImportPlanReport = {
  site: string;
  parts: PhisSiteTransferPart[];
  dryRun: boolean;
  publish: boolean;
  force: boolean;
  ignoreModuleFingerprint: boolean;
  modulePackages: { file: string; target: string; matches: boolean };
  missingModules: string[];
  unresolved: PhisSiteImportUnresolved[];
  /** Scopes whose tree the Builder's validation refuses, with its words; sorted by scope. */
  invalid: Array<{ scope: PhisSiteTransferScopeName; error: string }>;
  openDrafts: PhisSiteTransferScopeName[];
  scopes: Array<{ part: PhisSiteTransferPart; scope: PhisSiteTransferScopeName | null; action: PhisSiteImportAction }>;
  /** The contents without a tree, sorted by scope and instance id; a scope's own tree is in `scopes`. */
  contents: PhisSiteImportPlanContent[];
  translations: {
    messages: number;
    newMessages: number;
    newTranslations: number;
    changedTranslations: number;
  } | null;
  blockers: string[];
  ready: boolean;
};

/* What the Site's export and import routes take and answer (`/api/site/cms/export` and those below). */

/** Writes Working Drafts. */
export const PHIS_SITE_IMPORT_ROUTE = "/api/site/cms/import" as const;
/** Takes the parts `PHIS_SITE_IMPORT_ROUTE` takes, and publishes them. */
export const PHIS_SITE_IMPORT_PUBLISH_ROUTE = "/api/site/cms/import/publish" as const;
/** Live at once: a translation has no draft. */
export const PHIS_SITE_IMPORT_TRANSLATIONS_ROUTE = "/api/site/cms/import/translations" as const;
/** Live at once. */
export const PHIS_SITE_IMPORT_SETTINGS_ROUTE = "/api/site/cms/import/settings" as const;

/**
 * The import route each part goes to, since each route asks another right. Core refuses a part at a route that is
 * not its own, and `phis-site` splits a file by it.
 */
export const PHIS_SITE_IMPORT_PART_ROUTES = {
  settings: PHIS_SITE_IMPORT_SETTINGS_ROUTE,
  theme: PHIS_SITE_IMPORT_ROUTE,
  modules: PHIS_SITE_IMPORT_ROUTE,
  structure: PHIS_SITE_IMPORT_ROUTE,
  pages: PHIS_SITE_IMPORT_ROUTE,
  navigation: PHIS_SITE_IMPORT_ROUTE,
  translations: PHIS_SITE_IMPORT_TRANSLATIONS_ROUTE,
} as const satisfies Readonly<Record<PhisSiteTransferPart, string>>;

/** `parts` absent: `PHIS_SITE_TRANSFER_DEFAULT_PARTS`. */
export type PhisSiteExportInput = { parts?: readonly PhisSiteTransferPart[] };

export type PhisSiteExportAnswer = { file: PhisSiteTransferFile };

/**
 * The body of every import route. Whether it publishes is the route's to say (`PHIS_SITE_IMPORT_PUBLISH_ROUTE`),
 * never the body's, because it asks another right. A part that is not the route's
 * (`PHIS_SITE_IMPORT_PART_ROUTES`) refuses the whole call.
 */
export type PhisSiteImportInput = {
  file: PhisSiteTransferFile;
  /** Absent: every part the file holds. */
  parts?: readonly PhisSiteTransferPart[];
  /** Plans and writes nothing; the answer is the `PhisSiteImportPlanReport`. */
  dryRun: boolean;
  /** Writes over open Working Drafts. */
  force: boolean;
  /** Writes trees made with other Module packages, and where no host has reported any. */
  ignoreModuleFingerprint: boolean;
};

export type PhisSiteImportApplied = {
  part: PhisSiteTransferPart;
  /** As the plan names it: null for the settings, the translations and the switch of the live Theme. */
  scope: PhisSiteTransferScopeName | null;
  /** The Draft written, or the revision published; null for settings and translations. */
  revisionId: number | null;
  published: boolean;
};

/** A content without a tree as an import wrote it; `published` where it is live on the target. */
export type PhisSiteImportAppliedContent = {
  instanceId: string;
  scope: PhisSiteTransferScopeName;
  published: boolean;
};

/** What an import that was carried out answers. */
export type PhisSiteImportResult = PhisSiteImportPlanReport & {
  applied: PhisSiteImportApplied[];
  contentsApplied: PhisSiteImportAppliedContent[];
  translationsWritten: number;
};

/** 409: the plan has blockers, and nothing was written. */
export type PhisSiteImportBlockedAnswer = { error: string; plan: PhisSiteImportPlanReport };

/**
 * An import that stopped part way: 409 where another write stood in the way, 500 otherwise. `applied` is what
 * stayed written. `failedScope` is where it stopped: null before the first scope, and for what has no name, which
 * `error` then says.
 */
export type PhisSiteImportFailedAnswer = {
  error: string;
  failedScope: PhisSiteTransferScopeName | null;
  applied: PhisSiteImportApplied[];
  contentsApplied: PhisSiteImportAppliedContent[];
};

/** The `code` of a 409: no host of the Site has reported a build (`/site-host`), so its Module packages are unknown. */
export type PhisSiteTransferErrorCode = "no_build_report";

/* Taking an Area back to an earlier revision (`POST /api/site/cms/revisions/restore`). */

/** Whether the revision is the Area's structure or its Module selection is the revision's own to say. */
export type PhisAreaRevertInput = { kind: "revert"; area: string; revisionId: number };

export type PhisAreaRevertResult = {
  site: string;
  area: string;
  /** Which half of the Area the revision belongs to. */
  part: "structure" | "modules";
  restoredFromRevisionId: number;
  /** The Working Draft the old revision was restored into; published where `published` is true. */
  revisionId: number;
  /** Always false from the Site's route: publishing is a call, and a right, of its own. */
  published: boolean;
  /** The shell a structure stands on, which publishing it names; null for a Module selection. */
  sourcePreset: { ownerModuleId: string; presetKey: string } | null;
};

/*
 * A store's translations as a file, for one locale (`/api/site/editor/translations`, `phis translations`). Not
 * the `translations` part above, which moves with a Site: this one goes to a translator and comes back.
 */

export const PHI_TRANSLATION_EXCHANGE_VERSION = 1;

export type PhiTranslationExchangeEntry = {
  /** The message key: hex SHA-256 of the message's first 50 characters. */
  hash: string;
  ctx: string;
  msg: string;
  /** What the store holds for the locale; null where nothing is. The translator's answer goes here. */
  translation: string | null;
};

/** What `GET ?view=exchange&locale=` answers. */
export type PhiTranslationExchangeFile = {
  version: typeof PHI_TRANSLATION_EXCHANGE_VERSION;
  /** `global`, or the Site's key. */
  store: string;
  locale: string;
  exportedAt: string;
  entries: PhiTranslationExchangeEntry[];
};

/** What `GET ?view=status` answers: per locale how many of the store's messages it translates and lacks. */
export type PhiTranslationStatus = {
  store: string;
  messages: number;
  locales: Array<{ locale: string; translated: number; missing: number }>;
};

/** The `PATCH` that writes a file back. */
export type PhiTranslationExchangeInput = {
  action: "exchange";
  file: PhiTranslationExchangeFile;
  /** Also creates the messages the store does not hold. */
  add?: boolean;
  /**
   * Replaces a translation the store already holds and that differs from the file's. Absent or false: it stays,
   * counted and listed as `kept`. An external unit is refused either way, and what `replaceSource` takes over is
   * written either way.
   */
  overwrite?: boolean;
  /** Takes the file's source text over a stored one of the same key; its answers in other locales go. */
  replaceSource?: boolean;
  /** Answers what it would write and writes nothing. */
  dryRun?: boolean;
};

export type PhiTranslationImportOutcome =
  | "created"
  | "written"
  | "replaced"
  | "sourceReplaced"
  | "unchanged"
  | "kept"
  | "refused";

/** With `replaceSource`: a message whose stored text the file's took over, and the answers that went with the old. */
export type PhiTranslationSourceReplacement = {
  hash: string;
  ctx: string;
  /** The new source text's opening. */
  msg: string;
  /** Where the old and the new text first differ, in UTF-16 units. */
  differsAt: number;
  oldExcerpt: string;
  newExcerpt: string;
  /** The answers of other locales that translated the old text and were deleted (the opening of each). */
  dropped: Array<{ locale: string; translation: string }>;
};

export type PhiTranslationImportResult = {
  store: string;
  locale: string;
  dryRun: boolean;
  counts: Record<PhiTranslationImportOutcome, number>;
  /** With `add`: the messages the import created (in a dry run, would create). */
  created: Array<{ hash: string; ctx: string; msg: string }>;
  /** One per entry not written, and why. */
  refused: Array<{ hash: string; ctx: string; msg: string; reason: string }>;
  /** Already translated otherwise, and left as they were for want of `overwrite`. */
  kept: Array<{ hash: string; ctx: string; msg: string }>;
  sourceReplaced: PhiTranslationSourceReplacement[];
};
