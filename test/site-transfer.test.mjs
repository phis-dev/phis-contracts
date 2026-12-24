// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import * as cms from "../dist/cms.js";
import * as transfer from "../dist/site-transfer.js";

function file(parts, pages = {}) {
  return {
    format: "phis-site-transfer",
    version: 2,
    origin: `sha256:${"0".repeat(64)}`,
    sourceLocale: "en",
    modulePackages: transfer.buildPhisModulePackages([{ name: "@acme/shop", version: "1.2.3" }]),
    references: { assets: {}, pages },
    parts,
  };
}

const page = (path, extra = {}) => ({
  area: "public",
  path,
  ownerModuleId: null,
  presetKey: null,
  meta: { title: null, description: null },
  tree: {},
  content: {},
  ...extra,
});

const themes = { main: { label: "Main", theme: {} }, dark: { label: null, theme: {} } };

test("the live Theme must be one the part holds", () => {
  const read = (live) => transfer.readPhisSiteTransferFile(file({ theme: { version: 1, themes, live } }));
  assert.equal(read("dark").parts.theme.live, "dark");
  assert.throws(() => read("light"), /parts\.theme\.live names "light"/);
});

test("Page paths are read as the Builder stores them, one entry a Page", () => {
  const read = transfer.readPhisSiteTransferFile(
    file({ pages: { version: 2, contents: [], pages: [page("about/"), page("//team")] } }, { 7: { area: "public", path: "contact/" } }),
  );
  assert.deepEqual(read.parts.pages.pages.map((entry) => entry.path), ["/about", "/team"]);
  assert.equal(read.references.pages["7"].path, "/contact");
  assert.throws(
    () => transfer.readPhisSiteTransferFile(file({ pages: { version: 2, contents: [], pages: [page("/about"), page("about/")] } })),
    /addresses the same Page/,
  );
});

test("Module packages are named by version, and a file naming specs is refused", () => {
  const made = file({});
  assert.deepEqual(transfer.readPhisSiteTransferFile(made).modulePackages, made.modulePackages);
  made.modulePackages = { ...made.modulePackages, packages: [{ name: "@acme/shop", spec: "^1" }] };
  assert.throws(() => transfer.readPhisSiteTransferFile(made), /version must be a string/);
});

test("picking scopes keeps only what is named", () => {
  const all = file({
    theme: { version: 1, themes, live: "dark" },
    pages: { version: 2, contents: [], pages: [page("/"), page("/about")] },
    navigation: { version: 1, menus: { "public:main": { overlay: {} } } },
    translations: { version: 1, entries: [] },
  });
  const picked = transfer.pickPhisSiteTransferScopes(all, ["pages:public/about", "theme:main"]);
  assert.deepEqual(Object.keys(picked.parts).sort(), ["pages", "theme"]);
  assert.deepEqual(picked.parts.pages.pages.map((entry) => entry.path), ["/about"]);
  assert.deepEqual(Object.keys(picked.parts.theme.themes), ["main"]);
  assert.equal(picked.parts.theme.live, null);
  assert.equal(transfer.pickPhisSiteTransferScopes(all, ["pages:public/"]).parts.pages.pages[0].path, "/");
  assert.ok(transfer.pickPhisSiteTransferScopes(all, ["navigation:public:main"]).parts.navigation);
  assert.throws(() => transfer.pickPhisSiteTransferScopes(all, ["theme:light"]), /holds no theme:light/);
  assert.throws(() => transfer.pickPhisSiteTransferScopes(all, []), /at least one/);
});

test("a Module Page the Site has overridden has a name of its own", () => {
  const override = (area, presetKey) =>
    page(null, { area, ownerModuleId: "@acme/shop/modules/orders", presetKey, meta: { title: presetKey, description: null } });
  // A Site Page whose path looks like an override's name: the first of `/` and `@` decides.
  const all = file({ pages: { version: 2, contents: [], pages: [
    page("/@acme/shop/modules/orders#list"), override("public", "list"), override("public", "detail"), override("app", "list"),
  ] } });
  assert.equal(transfer.readPhisSiteTransferFile(all).parts.pages.pages.length, 4);
  const pick = (...only) => transfer.pickPhisSiteTransferScopes(all, only).parts.pages.pages;
  assert.deepEqual(pick("pages:public@@acme/shop/modules/orders#list"), [all.parts.pages.pages[1]]);
  assert.deepEqual(pick("pages:app@@acme/shop/modules/orders#list"), [all.parts.pages.pages[3]]);
  assert.deepEqual(pick("pages:public/@acme/shop/modules/orders#list"), [all.parts.pages.pages[0]]);
  assert.equal(pick("pages:public@@acme/shop/modules/orders#list", "pages:public@@acme/shop/modules/orders#detail").length, 2);
  // Not overridden: the file does not hold it.
  assert.throws(() => pick("pages:app@@acme/shop/modules/orders#detail"), /holds no pages:app@@acme/);
  for (const bad of ["pages:public@@acme/shop/modules/orders", "pages:public@#list", "pages:public@@acme/shop/modules/orders#", "pages:public", "pages:/about"]) {
    assert.throws(() => pick(bad), /is not a scope name/, bad);
  }
});

test("every name an import plan can print is one `--only` takes", () => {
  const module = "@acme/shop/modules/orders";
  const all = file({
    settings: { version: 1, name: "S", supportEmail: "a@example.org", timeZone: "UTC", defaultLocale: "en", availableLocales: ["en"] },
    theme: { version: 1, themes, live: "dark" },
    modules: { version: 1, areas: { public: { config: {} } } },
    structure: { version: 2, contents: [], areas: { app: { tree: {}, content: {} } } },
    pages: { version: 2, contents: [], pages: [page("/"), page("/about"), page(null, { ownerModuleId: module, presetKey: "list" })] },
    navigation: { version: 1, menus: { "public:main": { overlay: {} } } },
    translations: { version: 1, entries: [] },
  });
  const printed = {
    theme: Object.keys(themes).map((key) => `theme:${key}`),
    modules: ["modules:public"],
    structure: ["structure:app"],
    pages: all.parts.pages.pages.map(transfer.formatPhisSiteTransferPageScope),
    navigation: ["navigation:public:main"],
  };
  assert.deepEqual(printed.pages, ["pages:public/", "pages:public/about", `pages:public@${module}#list`]);
  // A plan names nothing of these two: `scope` is null there.
  const unnamed = ["settings", "translations"];
  assert.deepEqual([...Object.keys(printed), ...unnamed].sort(), [...transfer.PHIS_SITE_TRANSFER_PARTS].sort());
  for (const [part, names] of Object.entries(printed)) {
    for (const name of names) {
      assert.ok(transfer.isPhisSiteTransferScopeName(name), name);
      assert.deepEqual(Object.keys(transfer.pickPhisSiteTransferScopes(all, [name]).parts), [part], name);
    }
    assert.deepEqual(transfer.pickPhisSiteTransferScopes(all, names).parts[part], all.parts[part]);
  }
  // What plans printed before.
  for (const old of ["area:app", "page:public/about", "live-theme", "settings"]) assert.ok(!transfer.isPhisSiteTransferScopeName(old), old);
});

test("every part goes to exactly one import route", () => {
  assert.deepEqual(Object.keys(transfer.PHIS_SITE_IMPORT_PART_ROUTES).sort(), [...transfer.PHIS_SITE_TRANSFER_PARTS].sort());
  const routes = [transfer.PHIS_SITE_IMPORT_ROUTE, transfer.PHIS_SITE_IMPORT_TRANSLATIONS_ROUTE, transfer.PHIS_SITE_IMPORT_SETTINGS_ROUTE];
  // Publishing is the same parts' other address, never a part's own.
  assert.deepEqual([...new Set(Object.values(transfer.PHIS_SITE_IMPORT_PART_ROUTES))].sort(), routes.sort());
});

test("a merge patch removes on null and merges objects", () => {
  assert.deepEqual(transfer.mergePhisJsonPatch({ a: 1, b: { c: 2 } }, { a: null, b: { d: 3 } }), { b: { c: 2, d: 3 } });
});

test("a content entry says withdrawn only where it is so", () => {
  const read = (entry) => transfer.readPhisSiteTransferFile(file({
    pages: { version: 2, contents: [], pages: [page("/about", { content: { w1: { storage: "text", value: "x", ...entry } } })] },
  })).parts.pages.pages[0].content.w1;
  assert.equal(read({ published: false, withdrawn: true }).withdrawn, true);
  assert.ok(!("withdrawn" in read({ published: false })));
  for (const wrong of [{ published: false, withdrawn: false }, { published: false, withdrawn: 1 }, { published: true, withdrawn: true }]) {
    assert.throws(() => read(wrong), /withdrawn must be true, beside published false, or left out/);
  }
});

const presetId = (nodeKey) =>
  cms.createPhiPresetCmsInstanceId({ domain: "page", ownerModuleId: "@acme/shop/modules/orders", presetKey: "list", nodeKey });
const text = { storage: "text", value: "Hello", published: true };
const pageContent = (nodeKey, extra = {}) =>
  ({ instanceId: presetId(nodeKey), area: "public", ownerModuleId: "@acme/shop/modules/orders", presetKey: "list", ...text, ...extra });
const areaContent = (nodeKey, area = "public") => ({ instanceId: presetId(nodeKey), area, ...text });
const standaloneFile = (pageContents, areaContents = []) => file({
  pages: { version: 2, pages: [page("/about")], contents: pageContents },
  structure: { version: 2, areas: {}, contents: areaContents },
});

test("content without a tree is read strictly, one entry a Widget over both parts", () => {
  const read = transfer.readPhisSiteTransferFile(standaloneFile([pageContent("a")], [areaContent("b")]));
  assert.deepEqual(read.parts.pages.contents, [pageContent("a")]);
  assert.deepEqual(read.parts.structure.contents, [areaContent("b")]);
  const refused = (pages, areas, pattern) =>
    assert.throws(() => transfer.readPhisSiteTransferFile(standaloneFile(pages, areas)), pattern);
  refused(undefined, [], /parts\.pages\.contents must be a list/);
  refused([pageContent("a", { instanceId: "w1" })], [], /instanceId must be the id of a preset node/);
  refused([pageContent("a", { presetKey: null })], [], /presetKey must be a string/);
  refused([pageContent("a", { area: "nowhere" })], [], /not an Area/);
  refused([pageContent("a", { value: 4 })], [], /value must be a string/);
  refused([pageContent("a")], [areaContent("a")], /names the same Widget/);
});

test("a file of the version before is refused with a sentence", () => {
  assert.throws(
    () => transfer.readPhisSiteTransferFile({ ...file({}), version: 1 }),
    /version is 1; this PhiS reads version 2\. Export the Site again/,
  );
});

test("--only takes a Module Page's content without a tree and leaves foreign content behind", () => {
  const all = standaloneFile([pageContent("a")], [areaContent("b"), areaContent("c", "app")]);
  const stored = transfer.pickPhisSiteTransferScopes(all, ["pages:public/about"]);
  assert.deepEqual(stored.parts.pages.contents, []);
  assert.equal(stored.parts.structure, undefined);
  const scope = "pages:public@@acme/shop/modules/orders#list";
  assert.equal(transfer.formatPhisSiteTransferContentScope(all.parts.pages.contents[0]), scope);
  const picked = transfer.pickPhisSiteTransferScopes(all, [scope, "structure:app"]);
  assert.deepEqual(picked.parts.pages, { version: 2, pages: [], contents: [pageContent("a")] });
  assert.deepEqual(picked.parts.structure, { version: 2, areas: {}, contents: [areaContent("c", "app")] });
  assert.throws(() => transfer.pickPhisSiteTransferScopes(all, ["structure:admin"]), /holds no structure:admin/);
});
