/**
 * What Core, the operator's `phis` and the Site host's `phis-site` agree on: the report of what a Site host
 * holds, the host files root writes for `phis-site`, and the names of the files in a Site's tree.
 *
 * The readers are strict: an unknown property or a wrong type throws and names the field.
 */

import { isPhisModuleMediaPackageName } from "./module-media.js";

export const PHIS_SITE_BUILD_REPORT_ROUTE = "/api/v1/site/build-report" as const;
export const PHIS_SITE_MODULE_USAGE_ROUTE = "/api/v1/site/module-usage" as const;
/** Releases in one report. */
export const PHIS_SITE_BUILD_RELEASES_MAX = 60;
/** Packages in one release. */
export const PHIS_SITE_BUILD_PACKAGES_MAX = 200;

export type PhisSiteBuildPackage = { name: string; version: string };

export type PhisSiteBuildRelease = {
  releaseId: string;
  buildId: string;
  uiVersion: string;
  siteCliVersion: string;
  builtAt: string;
  /** The Module packages of the build, sorted by name. */
  packages: readonly PhisSiteBuildPackage[];
  /** The instances that run it, as in runtime metrics: `single` or a number. Empty: kept, not running. */
  instances: readonly string[];
};

/** Everything one host holds of the Site; it replaces what that host reported before. */
export type PhisSiteBuildReport = {
  hostId: string;
  /** A development server: it keeps no releases of its own. */
  development: boolean;
  releases: readonly PhisSiteBuildRelease[];
};

export type PhisSiteBuildReportAnswer = { ok: true; recordedAt: string; coreVersion: string };

/** The `code` of a 400: the report is not one (`readPhisSiteBuildReport`), or `package` is no package name. */
export type PhisSiteHostErrorCode = "invalid_report" | "invalid_package";

/** What Core knows of a Site's hosts. */
export type PhisSiteBuildState = {
  coreVersion: string;
  hosts: readonly (PhisSiteBuildReport & { reportedAt: string })[];
};

/** Where a Module package's blocks stand on the Site's pages. */
export type PhisSiteModuleUsage = {
  packageName: string;
  blocks: number;
  areas: readonly {
    area: string;
    blocks: number;
    entries: readonly {
      kind: "area" | "page";
      path: string | null;
      ownerModuleId: string | null;
      presetKey: string | null;
      blocks: number;
    }[];
  }[];
};

export const PHIS_SITE_HOST_DIRECTORY = "/etc/phis/sites" as const;
export const PHIS_HOST_FILE = "/etc/phis/host.json" as const;

/** `<PHIS_SITE_HOST_DIRECTORY>/<key>.json`, written by root (`phis site config host`), read by `phis-site`. */
export type PhisSiteHostFile = {
  formatVersion: 1;
  siteKey: string;
  sourcePath: string;
  staticPoolPath: string;
  staticPoolReleases: number;
  /** The unit that builds; absent on a development host, where the build runs in the caller's process. */
  buildUnit?: string;
  instances: readonly { id: string; port: number; linkPath: string; unit: string; runtimeDirectory: string }[];
};

/** `PHIS_HOST_FILE`. Absent file: one build at a time, host id = the host's name. */
export type PhisHostFile = {
  formatVersion: 1;
  hostId?: string;
  concurrentBuilds?: number;
  buildLockDirectory?: string;
};

/** The credential name the Site's unit loads its key under. */
export const PHIS_SITE_CREDENTIAL_NAME = "phis-site-credential" as const;
/** The Site's key, the member token and the Module list, relative to the Site's source directory. */
export const PHIS_SITE_CREDENTIAL_FILE = "config/phis-site-credential" as const;
export const PHIS_SITE_MEMBER_TOKEN_FILE = "config/phis-member-token" as const;
export const PHIS_SITE_MODULES_FILE = "config/phis-modules.json" as const;

/** The Module packages a Site is to be built with (`phis-site module`). */
export type PhisSiteModulesFile = {
  formatVersion: 1;
  modules: readonly { packageName: string; origin: "local" | "resolved" | "source"; spec?: string }[];
};

const INSTANCE_ID_PATTERN = /^(single|[0-9]{1,16})$/u;
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/u;

function reader(file: string) {
  const fail = (path: string, message: string): never => {
    throw new Error(`${file}: ${path} ${message}`);
  };
  const record = (value: unknown, path: string, fields: readonly string[]): Record<string, unknown> => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return fail(path || "the value", "must be an object.");
    const unknown = Object.keys(value).find((name) => !fields.includes(name));
    if (unknown !== undefined) return fail(path ? `${path}.${unknown}` : unknown, "is not a property of it.");
    return value as Record<string, unknown>;
  };
  const text = (value: unknown, path: string, max = 4096): string =>
    typeof value === "string" && value.length > 0 && value.length <= max
      ? value
      : fail(path, `must be a string of 1 to ${max} characters.`);
  const list = (value: unknown, path: string, max = Number.MAX_SAFE_INTEGER): unknown[] =>
    Array.isArray(value) && value.length <= max
      ? value
      : fail(path, max === Number.MAX_SAFE_INTEGER ? "must be a list." : `must be a list of at most ${max}.`);
  const integer = (value: unknown, path: string, min: number, max = Number.MAX_SAFE_INTEGER): number =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max
      ? value
      : fail(path, max === Number.MAX_SAFE_INTEGER ? `must be a whole number of at least ${min}.` : `must be a whole number from ${min} to ${max}.`);
  const unique = (values: readonly string[], path: string) => {
    const seen = new Set<string>();
    for (const value of values) {
      if (seen.has(value)) fail(path, `names "${value}" twice.`);
      seen.add(value);
    }
  };
  const packageName = (value: unknown, path: string): string =>
    isPhisModuleMediaPackageName(value) ? value : fail(path, "must be a package name.");
  const formatVersion = (value: unknown) => {
    if (value !== 1) fail("formatVersion", `is ${JSON.stringify(value)}; this PhiS reads version 1.`);
  };
  return { fail, record, text, list, integer, unique, packageName, formatVersion };
}

/** The body of `POST PHIS_SITE_BUILD_REPORT_ROUTE`. The limits are those of `phis.site_builds`. */
export function readPhisSiteBuildReport(value: unknown): PhisSiteBuildReport {
  const read = reader("Site build report");
  const report = read.record(value, "", ["hostId", "development", "releases"]);
  const hostId = read.text(report.hostId, "hostId", 128);
  if (typeof report.development !== "boolean") read.fail("development", "must be true or false.");
  const releases = read.list(report.releases, "releases", PHIS_SITE_BUILD_RELEASES_MAX).map((entry, index) => {
    const at = `releases[${index}]`;
    const release = read.record(entry, at, ["releaseId", "buildId", "uiVersion", "siteCliVersion", "builtAt", "packages", "instances"]);
    const builtAt = read.text(release.builtAt, `${at}.builtAt`, 64);
    if (!INSTANT_PATTERN.test(builtAt) || Number.isNaN(Date.parse(builtAt))) read.fail(`${at}.builtAt`, "must be an ISO instant.");
    const packages = read.list(release.packages, `${at}.packages`, PHIS_SITE_BUILD_PACKAGES_MAX).map((item, position) => {
      const where = `${at}.packages[${position}]`;
      const entry = read.record(item, where, ["name", "version"]);
      return { name: read.packageName(entry.name, `${where}.name`), version: read.text(entry.version, `${where}.version`, 255) };
    });
    read.unique(packages.map((item) => item.name), `${at}.packages`);
    const instances = read.list(release.instances, `${at}.instances`).map((item, position) =>
      typeof item === "string" && INSTANCE_ID_PATTERN.test(item)
        ? item
        : read.fail(`${at}.instances[${position}]`, 'must be "single" or a number.'));
    return {
      releaseId: read.text(release.releaseId, `${at}.releaseId`, 128),
      buildId: read.text(release.buildId, `${at}.buildId`, 255),
      uiVersion: read.text(release.uiVersion, `${at}.uiVersion`, 64),
      siteCliVersion: read.text(release.siteCliVersion, `${at}.siteCliVersion`, 64),
      builtAt,
      packages,
      instances,
    };
  });
  read.unique(releases.map((release) => release.releaseId), "releases");
  return { hostId, development: report.development as boolean, releases };
}

export function readPhisSiteHostFile(value: unknown): PhisSiteHostFile {
  const read = reader("Site host file");
  const file = read.record(value, "", [
    "formatVersion", "siteKey", "sourcePath", "staticPoolPath", "staticPoolReleases", "buildUnit", "instances",
  ]);
  read.formatVersion(file.formatVersion);
  const instances = read.list(file.instances, "instances").map((entry, index) => {
    const at = `instances[${index}]`;
    const instance = read.record(entry, at, ["id", "port", "linkPath", "unit", "runtimeDirectory"]);
    const id = read.text(instance.id, `${at}.id`, 16);
    if (!INSTANCE_ID_PATTERN.test(id)) read.fail(`${at}.id`, 'must be "single" or a number.');
    return {
      id,
      port: read.integer(instance.port, `${at}.port`, 1, 65535),
      linkPath: read.text(instance.linkPath, `${at}.linkPath`),
      unit: read.text(instance.unit, `${at}.unit`),
      runtimeDirectory: read.text(instance.runtimeDirectory, `${at}.runtimeDirectory`),
    };
  });
  read.unique(instances.map((instance) => instance.id), "instances");
  return {
    formatVersion: 1,
    siteKey: read.text(file.siteKey, "siteKey"),
    sourcePath: read.text(file.sourcePath, "sourcePath"),
    staticPoolPath: read.text(file.staticPoolPath, "staticPoolPath"),
    staticPoolReleases: read.integer(file.staticPoolReleases, "staticPoolReleases", 1),
    ...(file.buildUnit === undefined ? {} : { buildUnit: read.text(file.buildUnit, "buildUnit") }),
    instances,
  };
}

export function readPhisHostFile(value: unknown): PhisHostFile {
  const read = reader("Host file");
  const file = read.record(value, "", ["formatVersion", "hostId", "concurrentBuilds", "buildLockDirectory"]);
  read.formatVersion(file.formatVersion);
  return {
    formatVersion: 1,
    ...(file.hostId === undefined ? {} : { hostId: read.text(file.hostId, "hostId", 128) }),
    ...(file.concurrentBuilds === undefined
      ? {}
      : { concurrentBuilds: read.integer(file.concurrentBuilds, "concurrentBuilds", 1) }),
    ...(file.buildLockDirectory === undefined
      ? {}
      : { buildLockDirectory: read.text(file.buildLockDirectory, "buildLockDirectory") }),
  };
}

export function readPhisSiteModulesFile(value: unknown): PhisSiteModulesFile {
  const read = reader("Site Module list");
  const file = read.record(value, "", ["formatVersion", "modules"]);
  read.formatVersion(file.formatVersion);
  const modules = read.list(file.modules, "modules").map((entry, index) => {
    const at = `modules[${index}]`;
    const item = read.record(entry, at, ["packageName", "origin", "spec"]);
    const origin = item.origin;
    if (origin !== "local" && origin !== "resolved" && origin !== "source") {
      return read.fail(`${at}.origin`, "must be local, resolved or source.");
    }
    return {
      packageName: read.packageName(item.packageName, `${at}.packageName`),
      origin: origin as "local" | "resolved" | "source",
      ...(item.spec === undefined ? {} : { spec: read.text(item.spec, `${at}.spec`) }),
    };
  });
  read.unique(modules.map((entry) => entry.packageName), "modules");
  return { formatVersion: 1, modules };
}
