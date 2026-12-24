// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import * as cms from "../dist/cms.js";
import * as access from "../dist/access.js";
import * as groups from "../dist/site-groups.js";
import * as levels from "../dist/levels.js";
import * as addonIndex from "../dist/addon-index.js";
import { PHIS_CORE_CAPABILITIES } from "../dist/core.js";

const { PhiBaseRole } = access;
const { PhiGroupMembershipFlags: L } = groups;
const SHOP = "@phis/shop";

/* ---------------------------------------------------------------------------------------------- */
/* Area registry                                                                                  */
/* ---------------------------------------------------------------------------------------------- */

test("the Area registry keeps every existing bit and adds intra at 1 << 9", () => {
  assert.deepEqual(cms.PHI_CMS_AREA_KEYS, ["public", "app", "admin", "builder", "editor", "accounting", "intra"]);
  assert.deepEqual(cms.PHI_CMS_AREA_BIT_BY_KEY, {
    public: 1, app: 2, admin: 8, builder: 256, editor: 16, accounting: 64, intra: 512,
  });
  const context = cms.PhiCmsVisibilityContext;
  assert.equal(context.IntraArea, 1 << 9);
  for (const area of cms.PHI_CMS_AREAS) {
    assert.ok(Object.values(context).includes(area.bit), `${area.key} has a PhiCmsVisibilityContext bit`);
    assert.equal(area.bit & (area.bit - 1), 0, `${area.key} is one bit`);
  }
  assert.equal(new Set(cms.PHI_CMS_AREAS.map((area) => area.bit)).size, cms.PHI_CMS_AREAS.length);
  assert.equal(Object.keys(context).length, cms.PHI_CMS_AREAS.length, "every context bit is an Area of the registry");
  assert.equal(cms.PHI_CMS_ALL_AREAS_MASK, 1 | 2 | 8 | 16 | 64 | 256 | 512);
  assert.equal(cms.PHI_CMS_AREA_BY_KEY.intra.label, "Internal");
});

test("an Area bit reads back to its key, and an unknown bit to null rather than Public", () => {
  for (const area of cms.PHI_CMS_AREAS) assert.equal(cms.readPhiCmsAreaKeyByBit(area.bit), area.key);
  assert.equal(cms.readPhiCmsAreaKeyByBit(4), null);
  assert.equal(cms.readPhiCmsAreaKeyByBit(1024), null);
  assert.equal(cms.readPhiCmsAreaKeyByBit("1"), null);
  assert.equal(cms.isPhiCmsAreaKey("intra"), true);
  assert.equal(cms.isPhiCmsAreaKey("intern"), false);
});

test("staff Areas are every Area but Public and App", () => {
  assert.deepEqual(cms.PHI_CMS_STAFF_AREA_KEYS, ["admin", "builder", "editor", "accounting", "intra"]);
  assert.equal(cms.isPhiCmsStaffAreaKey("app"), false);
  assert.equal(cms.isPhiCmsStaffAreaKey("public"), false);
  assert.equal(cms.isPhiCmsStaffAreaKey("intra"), true);
});

test("accounting admits the Accountant and the Admin only; intra admits every Core role, Staff included", () => {
  const enter = (area, flags) => cms.canPhiCoreRolesEnterArea(area, { authenticated: true, coreRoleFlags: flags });
  assert.equal(enter("accounting", PhiBaseRole.Accountant), true);
  assert.equal(enter("accounting", PhiBaseRole.Admin), true);
  assert.equal(enter("accounting", PhiBaseRole.Maintainer), false);
  assert.equal(enter("accounting", PhiBaseRole.Maintainer | PhiBaseRole.Accountant), true);
  assert.equal(enter("accounting", PhiBaseRole.Staff), false);
  for (const option of access.PHI_BASE_ROLE_OPTIONS) assert.equal(enter("intra", option.flag), true, option.value);
  assert.equal(enter("intra", 0), false);
  assert.equal(enter("admin", PhiBaseRole.Builder), false);
  assert.equal(enter("builder", PhiBaseRole.Builder), true);
  assert.equal(enter("editor", PhiBaseRole.Publisher), true);
  assert.equal(enter("app", 0), true);
  assert.equal(cms.canPhiCoreRolesEnterArea("app", { authenticated: false, coreRoleFlags: 0 }), false);
  assert.equal(cms.canPhiCoreRolesEnterArea("public", { authenticated: false, coreRoleFlags: 0 }), true);
  assert.equal(cms.canPhiCoreRolesEnterArea("intra", { authenticated: false, coreRoleFlags: PhiBaseRole.Admin }), false);
});

test("each role lands in its own Area, by registry order", () => {
  const home = cms.resolvePhiCmsHomeAreaKey;
  assert.equal(home(PhiBaseRole.Admin), "admin");
  assert.equal(home(PhiBaseRole.Maintainer), "admin");
  assert.equal(home(PhiBaseRole.Builder), "builder");
  assert.equal(home(PhiBaseRole.Author), "editor");
  assert.equal(home(PhiBaseRole.Publisher), "editor");
  assert.equal(home(PhiBaseRole.Accountant), "accounting");
  assert.equal(home(PhiBaseRole.Supporter), "intra");
  assert.equal(home(PhiBaseRole.Staff), "intra");
  assert.equal(home(0), "app");
  assert.equal(home(-1), "app");
  assert.equal(home(PhiBaseRole.Builder | PhiBaseRole.Accountant), "builder");
  assert.equal(home(PhiBaseRole.Accountant | PhiBaseRole.Supporter | PhiBaseRole.Staff), "accounting");
});

test("the UI's access policy per Area is derived from the registry", () => {
  assert.deepEqual(cms.phiCmsAreaAccessPolicy("public"), { access: "anyone" });
  assert.deepEqual(cms.phiCmsAreaAccessPolicy("app"), { access: "authenticated" });
  assert.deepEqual(cms.phiCmsAreaAccessPolicy("accounting"), {
    access: "roles", providerId: access.PHI_CORE_ROLE_PROVIDER_ID, allowedRoleFlags: PhiBaseRole.Admin | PhiBaseRole.Accountant,
  });
  const maintainer = { authenticated: true, roleClaims: [{ providerId: access.PHI_CORE_ROLE_PROVIDER_ID, flags: PhiBaseRole.Maintainer }] };
  assert.equal(access.canPhiAccessSubjectReach(maintainer, cms.phiCmsAreaAccessPolicy("accounting")), false);
  assert.equal(access.canPhiAccessSubjectReach(maintainer, cms.phiCmsAreaAccessPolicy("intra")), true);
});

/* ---------------------------------------------------------------------------------------------- */
/* Core roles                                                                                     */
/* ---------------------------------------------------------------------------------------------- */

test("the Core role options are one list with Staff, each bit once", () => {
  const flags = access.PHI_BASE_ROLE_OPTIONS.map((option) => option.flag);
  assert.equal(new Set(flags).size, Object.keys(PhiBaseRole).length);
  assert.ok(access.PHI_BASE_ROLE_OPTIONS.some((option) => option.value === "staff" && option.flag === PhiBaseRole.Staff));
  assert.equal(access.PHI_BASE_ROLE_MASK, 0xff);
  assert.equal(access.PHI_TEAM_GRANTABLE_ROLE_MASK & PhiBaseRole.Admin, 0);
  assert.equal(access.PHI_TEAM_GRANTABLE_ROLE_MASK & PhiBaseRole.Maintainer, 0);
  assert.notEqual(access.PHI_TEAM_GRANTABLE_ROLE_MASK & PhiBaseRole.Accountant, 0);
  assert.equal(access.PHI_TEAM_GRANTABLE_ROLE_MASK & PhiBaseRole.Staff, 0);
  assert.equal(access.isPhiStaffRoleFlags(PhiBaseRole.Staff), true);
  assert.equal(access.isPhiStaffRoleFlags(0), false);
  assert.equal(access.isPhiStaffRoleFlags(1 << 12), false);
});

/* ---------------------------------------------------------------------------------------------- */
/* Group kind                                                                                     */
/* ---------------------------------------------------------------------------------------------- */

test("a group kind reads as Team, Company or Project, and anything else as none, carrying no rights", () => {
  assert.deepEqual(groups.PhiSiteGroupKind, { Team: 1, Company: 2, Project: 3 });
  assert.equal(groups.readPhiSiteGroupKind(1), 1);
  assert.equal(groups.readPhiSiteGroupKind(3), 3);
  for (const value of [0, 4, -1, 1.5, "1", null, undefined]) assert.equal(groups.readPhiSiteGroupKind(value), null, String(value));
  assert.equal(groups.isPhiSiteGroupKindRightsBearing(1), true);
  assert.equal(groups.isPhiSiteGroupKindRightsBearing(2), false);
  assert.equal(groups.isPhiSiteGroupKindRightsBearing(3), false);
  assert.equal(groups.isPhiSiteGroupKindRightsBearing(9), false);
  assert.deepEqual(groups.PHI_SITE_GROUP_KIND_OPTIONS.map((option) => option.value), [1, 2, 3]);
});

/* ---------------------------------------------------------------------------------------------- */
/* Duties                                                                                         */
/* ---------------------------------------------------------------------------------------------- */

const duty = (bit, label = `Duty ${bit}`) => ({ bit, label, description: `What duty ${bit} lets somebody do.` });

test("duties: at most five, bits 0 to 4, each bit and label once", () => {
  assert.deepEqual(levels.readPhisAddonDuties(undefined), { duties: [], issues: [] });
  const five = [0, 1, 2, 3, 4].map((bit) => duty(bit));
  assert.equal(levels.readPhisAddonDuties(five).duties.length, 5);
  assert.match(levels.readPhisAddonDuties([...five, duty(0, "Sixth")]).issues.join("\n"), /at most 5/u);
  assert.match(levels.readPhisAddonDuties([duty(5)]).issues[0], /bit must be a whole number from 0 to 4/u);
  assert.match(levels.readPhisAddonDuties([duty(-1)]).issues[0], /bit must be/u);
  assert.match(levels.readPhisAddonDuties([duty(1.5)]).issues[0], /bit must be/u);
  const twice = levels.readPhisAddonDuties([duty(2, "Invoicing"), duty(2, "Other")]);
  assert.deepEqual(twice.duties, []);
  assert.match(twice.issues[0], /bit 2 is already another duty's/u);
  assert.match(levels.readPhisAddonDuties([duty(0, "Same"), duty(1, "Same")]).issues[0], /label "Same"/u);
  assert.match(levels.readPhisAddonDuties([{ bit: 0, label: "x", description: "" }]).issues[0], /description/u);
  assert.match(levels.readPhisAddonDuties([{ ...duty(0), name: "invoicing" }]).issues[0], /unknown property "name"/u);
  assert.match(levels.readPhisAddonDuties({}).issues[0], /must be a list/u);
});

/* ---------------------------------------------------------------------------------------------- */
/* Conditions                                                                                     */
/* ---------------------------------------------------------------------------------------------- */

const ladders = new Map([[SHOP, { levels: 15, duties: new Set([0, 2]) }]]);

test("a requirement is a non-empty any-of list of a level or a declared duty on a known ladder", () => {
  const read = (value) => levels.readPhisLevelRequirement(value, ladders, "requires");
  assert.deepEqual(read(undefined), { requirement: null, issues: [] });
  assert.deepEqual(read([{ ladder: SHOP, minLevel: "editor" }, { ladder: SHOP, duty: 2 }]).requirement, [
    { ladder: SHOP, minLevel: "editor" }, { ladder: SHOP, duty: 2 },
  ]);
  assert.match(read([]).issues[0], /non-empty list/u);
  assert.match(read([{ ladder: SHOP, duty: 1 }]).issues[0], /not a duty bit @phis\/shop declares/u);
  assert.match(read([{ ladder: SHOP, minLevel: "owner" }]).issues[0], /minLevel must be one of member, author, editor, manager/u);
  assert.match(read([{ ladder: SHOP, minLevel: "member", duty: 0 }]).issues[0], /exactly one of minLevel and duty/u);
  assert.match(read([{ ladder: "@phis/licenses", minLevel: "member" }]).issues[0], /not one this declaration may name/u);
  assert.match(read([{ ladder: SHOP, role: "clerk" }]).issues[0], /roles are gone/u);
  assert.match(read([{ ladder: SHOP, duty: 0 }, { ladder: SHOP, duty: 0 }]).issues[0], /the same condition twice/u);
  const memberAndManager = new Map([[SHOP, { levels: 1 | 8, duties: new Set() }]]);
  assert.match(levels.readPhisLevelRequirement([{ ladder: SHOP, minLevel: "editor" }], memberAndManager, "requires").issues[0], /@phis\/shop does not offer editor/u);
  assert.deepEqual(levels.readPhisLevelRequirement([{ ladder: SHOP, minLevel: "manager" }], memberAndManager, "requires").issues, []);
});

test("routes and commands in Public or App ask for no level; in a staff Area they must", () => {
  const read = (value) => levels.readPhisAddonAreaAccess(value, ladders, "route").issues;
  assert.deepEqual(read({ auth: "site-user", area: "app" }), []);
  assert.deepEqual(read({ auth: "site-user", area: "public" }), []);
  assert.match(read({ auth: "site-user", area: "app", requires: [{ ladder: SHOP, minLevel: "editor" }] })[0], /asks for no level; staff work belongs in a staff Area/u);
  assert.match(read({ auth: "site-user", area: "public", requires: [{ ladder: SHOP, duty: 0 }] })[0], /asks for no level/u);
  assert.match(read({ auth: "site-user", area: "intra" })[0], /must state requires, at least Member/u);
  assert.deepEqual(read({ auth: "site-user", area: "intra", requires: [{ ladder: SHOP, minLevel: "member" }] }), []);
  assert.deepEqual(read({ auth: "site-user", area: "accounting", requires: [{ ladder: SHOP, duty: 0 }] }), []);
  assert.match(read({ auth: "site-user" })[0], /area must name one of the Site's Areas/u);
  assert.match(read({ auth: "site-user", area: "intern" })[0], /area must name/u);
  assert.deepEqual(read({ auth: "internal" }), []);
  assert.match(read({ auth: "internal", area: "app" })[0], /names no Area/u);
  assert.match(read({ auth: "operator", requires: [] })[0], /asks for no level/u);
  // A command has no auth: it is always a person, named with --as.
  assert.match(read({ area: "intra" })[0], /must state requires/u);
});

test("a subject meets a requirement under the Admin and Manager rules", () => {
  const subject = (level, duties, coreFlags = PhiBaseRole.Staff) => ({
    roleClaims: [{ providerId: access.PHI_CORE_ROLE_PROVIDER_ID, flags: coreFlags }],
    levelClaims: level === null ? [] : [{ ladder: SHOP, level, duties }],
  });
  const editorOrInvoicing = [{ ladder: SHOP, minLevel: "editor" }, { ladder: SHOP, duty: 2 }];
  assert.equal(levels.meetsPhisLevelRequirement(subject(L.Editor, 0), editorOrInvoicing), true);
  assert.equal(levels.meetsPhisLevelRequirement(subject(L.Author, 0), editorOrInvoicing), false);
  assert.equal(levels.meetsPhisLevelRequirement(subject(L.Member, 1 << 2), editorOrInvoicing), true);
  assert.equal(levels.meetsPhisLevelRequirement(subject(L.Manager, 0), [{ ladder: SHOP, duty: 4 }]), true, "a Manager holds every duty");
  assert.equal(levels.meetsPhisLevelRequirement(subject(null, 0, PhiBaseRole.Admin), [{ ladder: "@any/ladder", duty: 3 }]), true, "the Admin holds everything");
  assert.equal(levels.meetsPhisLevelRequirement(subject(null, 0, PhiBaseRole.Maintainer), [{ ladder: SHOP, minLevel: "member" }]), false, "a Maintainer does not");
  assert.equal(levels.meetsPhisLevelRequirement(subject(L.Manager, 0), []), false);
  assert.equal(levels.meetsPhisLevelRequirement(subject(16, 0), [{ ladder: SHOP, minLevel: "member" }]), false, "a level above Manager reads as none");
});

/* ---------------------------------------------------------------------------------------------- */
/* A manifest's access declarations                                                               */
/* ---------------------------------------------------------------------------------------------- */

const ALL_DESCRIPTIONS = { member: "Read orders.", author: "Create orders.", editor: "Change orders.", manager: "Manage the shop." };

function manifest(overrides = {}) {
  return {
    addonId: SHOP,
    name: "Shop",
    sourceLocale: "en",
    levels: 15,
    levelDescriptions: ALL_DESCRIPTIONS,
    duties: [duty(0, "Invoicing")],
    apiRoutes: [
      { id: "account.orders", auth: "site-user", area: "app" },
      { id: "staff.orders", auth: "site-user", area: "intra", requires: [{ ladder: SHOP, minLevel: "member" }] },
      { id: "checkout", auth: "internal" },
    ],
    commands: [{ id: "order.cancel", area: "intra", requires: [{ ladder: SHOP, minLevel: "editor" }] }],
    schema: { tables: [
      { name: "orders", ownerScoped: true, assets: [] },
      { name: "categories", assets: [{ name: "icon", requires: [{ ladder: SHOP, minLevel: "editor" }] }] },
    ] },
    queries: { parameters: {}, queries: [
      { kind: "insert", name: "order_for", table: "orders", ownerParameter: "owner", ownerDuty: { ladder: SHOP, duty: 0 } },
      { kind: "update", name: "order_moderate", table: "orders", alsoAllowedBy: [{ ladder: SHOP, minLevel: "editor" }] },
      { kind: "select", name: "orders", table: "orders", requires: [{ ladder: SHOP, minLevel: "member" }] },
      { kind: "update", name: "seat_take", table: "orders", authority: "addon" },
    ] },
    groupWriter: { requires: [{ ladder: SHOP, minLevel: "manager" }] },
    groups: [{ key: "vendors", name: "Vendors", kind: 2 }],
    ...overrides,
  };
}

test("a manifest in the 0.12 vocabulary has no access issues", () => {
  assert.deepEqual(levels.validatePhisAddonManifestAccess(manifest()), []);
});

test("the vocabulary before ladders is refused by name", () => {
  const issues = levels.validatePhisAddonManifestAccess(manifest({
    roles: [{ name: "manager", grantableBy: { siteAccess: "site-admin" } }],
    apiRoutes: [{ id: "stats", auth: "site-admin" }],
    groupWriter: { allowedBy: { role: "curator" } },
    queries: { parameters: {}, queries: [
      { kind: "select", name: "a", table: "orders", requiresRole: "clerk" },
      { kind: "update", name: "b", table: "orders", alsoAllowedByRole: "manager" },
      { kind: "insert", name: "c", table: "orders", ownerParameter: "owner", ownerRole: "invoicing" },
    ] },
    schema: { tables: [{ name: "categories", assets: [{ name: "icon", requiresRole: "manager" }] }] },
  })).join("\n");
  for (const pattern of [/roles: Add-on roles are gone/u, /auth "site-admin" is gone/u, /groupWriter.allowedBy is gone/u,
    /requiresRole is gone; state requires/u, /alsoAllowedByRole is gone; state alsoAllowedBy/u, /ownerRole is gone; state ownerDuty/u,
    /ownerParameter and ownerDuty come together/u]) {
    assert.match(issues, pattern);
  }
});

test("a staff route without a level, and a customer route with one, are refused in a manifest", () => {
  const issues = levels.validatePhisAddonManifestAccess(manifest({
    apiRoutes: [
      { id: "orders.list", auth: "site-user", area: "accounting" },
      { id: "account.refund", auth: "site-user", area: "app", requires: [{ ladder: SHOP, minLevel: "manager" }] },
    ],
  }));
  assert.equal(issues.length, 2);
  assert.match(issues[0], /"orders.list".*must state requires/u);
  assert.match(issues[1], /"account.refund".*asks for no level/u);
});

test("ownerDuty names a declared duty, on an ownerScoped table, never under the Add-on's authority", () => {
  const withQuery = (query) => levels.validatePhisAddonManifestAccess(manifest({ queries: { parameters: {}, queries: [query] } })).join("\n");
  assert.match(withQuery({ kind: "insert", name: "x", table: "orders", ownerParameter: "owner", ownerDuty: { ladder: SHOP, duty: 3 } }), /not a duty bit/u);
  assert.match(withQuery({ kind: "insert", name: "x", table: "orders", ownerParameter: "owner", ownerDuty: { ladder: SHOP, minLevel: "editor" } }), /must name a duty/u);
  assert.match(withQuery({ kind: "insert", name: "x", table: "categories", ownerParameter: "owner", ownerDuty: { ladder: SHOP, duty: 0 } }), /needs an ownerScoped table/u);
  assert.match(withQuery({ kind: "insert", name: "x", table: "orders", authority: "addon", ownerParameter: "owner", ownerDuty: { ladder: SHOP, duty: 0 } }), /never the Add-on's/u);
  assert.match(withQuery({ kind: "select", name: "x", table: "orders", requires: [{ ladder: SHOP, minLevel: "member" }], alsoAllowedBy: [{ ladder: SHOP, minLevel: "editor" }] }), /one query states one of them/u);
  assert.match(withQuery({ kind: "select", name: "x", table: "orders", alsoAllowedBy: [{ ladder: SHOP, minLevel: "editor" }] }), /for an update or a delete/u);
});

test("duties need a source language, a slot nobody judges needs a requirement, a group needs a kind", () => {
  assert.match(levels.validatePhisAddonManifestAccess(manifest({ sourceLocale: undefined })).join("\n"), /sourceLocale: required/u);
  assert.match(levels.validatePhisAddonManifestAccess(manifest({ schema: { tables: [{ name: "categories", assets: [{ name: "icon" }] }] } })).join("\n"), /must state requires/u);
  assert.match(levels.validatePhisAddonManifestAccess(manifest({ groups: [{ key: "vendors", name: "Vendors" }] })).join("\n"), /kind must be a PhiSiteGroupKind/u);
  assert.match(levels.validatePhisAddonManifestAccess(manifest({ groupWriter: {} })).join("\n"), /groupWriter.requires: required/u);
});

test("a declared group takes member groups only where it states nest, up to Editor, as a Company or Project", () => {
  const withGroup = (group) => levels.validatePhisAddonManifestAccess(manifest({ groups: [group] })).join("\n");
  assert.equal(withGroup({ key: "customers", name: "Customers", kind: 2, nest: { maxLevel: "member" } }), "");
  assert.equal(withGroup({ key: "projects", name: "Projects", kind: 3, nest: { maxLevel: "editor" } }), "");
  assert.match(withGroup({ key: "customers", name: "Customers", kind: 2, nest: { maxLevel: "manager" } }), /never carries the Manager level/u);
  assert.match(withGroup({ key: "customers", name: "Customers", kind: 2, nest: "member" }), /must be \{ maxLevel \}/u);
  assert.match(withGroup({ key: "staff", name: "Staff", kind: 1, nest: { maxLevel: "member" } }), /only a Company or a Project/u);
});

test("groupWriter.members names who writes the members of the writer's groups: the Add-on or the Site", () => {
  const requires = [{ ladder: SHOP, minLevel: "manager" }];
  assert.deepEqual(levels.validatePhisAddonManifestAccess(manifest({ groupWriter: { requires, members: "site" } })), []);
  assert.deepEqual(levels.validatePhisAddonManifestAccess(manifest({ groupWriter: { requires, members: "addon" } })), []);
  for (const members of [true, "Site", "", 1]) {
    assert.match(levels.validatePhisAddonManifestAccess(manifest({ groupWriter: { requires, members } })).join("\n"), /groupWriter.members: must be "addon" or "site"/u);
  }
});

/* ---------------------------------------------------------------------------------------------- */
/* The levels policy                                                                              */
/* ---------------------------------------------------------------------------------------------- */

test("a levels policy reads back; the former addon-roles kind is refused", () => {
  assert.deepEqual(access.readPhiViewerAccessPolicy({ access: "levels", ladder: SHOP, minLevel: 7 }), { access: "levels", ladder: SHOP, minLevel: 7 });
  assert.deepEqual(access.readPhiViewerAccessPolicy({ access: "levels", ladder: SHOP, duties: 5 }), { access: "levels", ladder: SHOP, duties: 5 });
  assert.deepEqual(
    access.readPhiViewerAccessPolicy({ access: "levels", ladder: "@phis/server/core:accounting", minLevel: 1 }),
    { access: "levels", ladder: "@phis/server/core:accounting", minLevel: 1 },
  );
  assert.equal(access.readPhiViewerAccessPolicy({ access: "addon-roles", providerId: SHOP, allowedRoles: ["manager"] }), null);
  assert.equal(access.readPhiViewerAccessPolicy({ access: "levels", ladder: SHOP }), null, "neither level nor duties");
  assert.equal(access.readPhiViewerAccessPolicy({ access: "levels", ladder: SHOP, minLevel: 2 }), null, "2 is no level");
  assert.equal(access.readPhiViewerAccessPolicy({ access: "levels", ladder: SHOP, duties: 32 }), null, "bit 5 is no duty");
  assert.equal(access.readPhiViewerAccessPolicy({ access: "levels", ladder: "shop", minLevel: 1 }), null);
  assert.equal(access.readPhiViewerAccessPolicy({ access: "levels", ladder: SHOP, minLevel: 1, roles: [] }), null);
});

test("a levels policy admits by level or duty, the Admin always, a Manager with every duty", () => {
  const core = (flags) => [{ providerId: access.PHI_CORE_ROLE_PROVIDER_ID, flags }];
  const viewer = (level, duties, flags = PhiBaseRole.Staff) => ({
    authenticated: true, roleClaims: core(flags), levelClaims: [{ ladder: SHOP, level, duties }],
  });
  const editor = { access: "levels", ladder: SHOP, minLevel: L.Editor };
  const invoicing = { access: "levels", ladder: SHOP, duties: 1 << 2 };
  assert.equal(access.canPhiAccessSubjectReach(viewer(L.Editor, 0), editor), true);
  assert.equal(access.canPhiAccessSubjectReach(viewer(L.Author, 0), editor), false);
  assert.equal(access.canPhiAccessSubjectReach(viewer(L.Member, 1 << 2), invoicing), true);
  assert.equal(access.canPhiAccessSubjectReach(viewer(L.Editor, 1 << 1), invoicing), false);
  assert.equal(access.canPhiAccessSubjectReach(viewer(L.Manager, 0), invoicing), true);
  assert.equal(access.canPhiAccessSubjectReach({ authenticated: true, roleClaims: core(PhiBaseRole.Admin) }, editor), true);
  assert.equal(access.canPhiAccessSubjectReach({ authenticated: true, roleClaims: core(PhiBaseRole.Maintainer) }, editor), false);
  assert.equal(access.canPhiAccessSubjectReach({ authenticated: false, levelClaims: [{ ladder: SHOP, level: 15, duties: 0 }] }, editor), false);
  assert.equal(access.getPhiViewerDuties({ roleClaims: core(PhiBaseRole.Admin) }, "@x/y"), access.PHI_LADDER_DUTY_MASK);
});

test("a Module gates on its own ladder and Core's, never on a stranger's", () => {
  const owned = (policy) => access.isPhiAccessPolicyProviderOwned(policy, SHOP);
  assert.equal(owned({ access: "levels", ladder: SHOP, minLevel: 1 }), true);
  assert.equal(owned({ access: "levels", ladder: "@phis/server/core:accounting", minLevel: 1 }), true);
  assert.equal(owned({ access: "levels", ladder: "@phis/licenses", minLevel: 1 }), false);
});

test("ladder keys are provider ids with an optional qualifier", () => {
  for (const key of ["@phis/shop", "@phis/server/core:accounting", "@acme/tool/sub"]) assert.equal(access.isPhiLadderKey(key), true, key);
  for (const key of ["phis/shop", "@phis", "@phis/shop:", "@phis/shop:Upper", "@phis/sh op", "@phis/shop:a:b", 7]) assert.equal(access.isPhiLadderKey(key), false, String(key));
});

/* ---------------------------------------------------------------------------------------------- */
/* Grants                                                                                         */
/* ---------------------------------------------------------------------------------------------- */

test("a Team grant gives min(maxLevel, Team level) and the duties whose minimum the Team level reaches", () => {
  const grant = { ladder: SHOP, maxLevel: L.Editor, duties: [{ duty: 0, minTeamLevel: L.Author }, { duty: 2, minTeamLevel: L.Manager }] };
  assert.deepEqual(levels.phiTeamLadderStanding(grant, L.Member), { level: L.Member, duties: 0 });
  assert.deepEqual(levels.phiTeamLadderStanding(grant, L.Author), { level: L.Author, duties: 1 });
  assert.deepEqual(levels.phiTeamLadderStanding(grant, L.Manager), { level: L.Editor, duties: 1 | 4 }, "the duty's minimum is checked against the Team level");
  assert.deepEqual(levels.phiTeamLadderStanding(grant, 0), { level: 0, duties: 0 });
  assert.deepEqual(levels.combinePhiLadderStandings([{ level: L.Author, duties: 1 }, { level: L.Editor, duties: 4 }, { level: 2, duties: 64 }]), { level: L.Editor, duties: 5 });
});

test("Team grants never carry Admin, Maintainer, Staff or Manager, and name each ladder and duty once", () => {
  const read = (value) => levels.readPhiTeamGrants(value, new Map([[SHOP, { levels: 15, duties: new Set([0, 2]) }]]));
  const valid = { groupId: 4, coreRoleFlags: PhiBaseRole.Accountant, ladders: [{ ladder: SHOP, maxLevel: L.Editor, duties: [{ duty: 2, minTeamLevel: L.Member }] }] };
  assert.deepEqual(read(valid).grants, valid);
  assert.match(read({ ...valid, coreRoleFlags: PhiBaseRole.Admin }).issues[0], /never carries Admin, Maintainer or Staff/u);
  assert.match(read({ ...valid, coreRoleFlags: PhiBaseRole.Maintainer | PhiBaseRole.Accountant }).issues[0], /never carries Admin, Maintainer or Staff/u);
  assert.match(read({ ...valid, coreRoleFlags: PhiBaseRole.Staff | PhiBaseRole.Accountant }).issues[0], /never carries Admin, Maintainer or Staff/u, "every member is Staff already");
  assert.match(read({ ...valid, ladders: [{ ...valid.ladders[0], maxLevel: L.Manager }] }).issues[0], /never carries Manager/u);
  assert.match(read({ ...valid, ladders: [valid.ladders[0], valid.ladders[0]] }).issues[0], /granted twice/u);
  assert.match(read({ ...valid, ladders: [{ ...valid.ladders[0], duties: [{ duty: 1, minTeamLevel: 1 }] }] }).issues[0], /duty 1 is not one @phis\/shop declares/u);
  assert.match(read({ ...valid, ladders: [{ ...valid.ladders[0], duties: [{ duty: 0, minTeamLevel: 2 }] }] }).issues[0], /minTeamLevel/u);
});

test("a personal grant carries a level of at least Member and declared duties", () => {
  const known = new Map([[SHOP, { levels: 15, duties: new Set([0]) }]]);
  assert.deepEqual(levels.readPhiLadderGrant({ ladder: SHOP, level: L.Manager, duties: 1 }, known).grant, { ladder: SHOP, level: L.Manager, duties: 1 });
  assert.match(levels.readPhiLadderGrant({ ladder: SHOP, level: 0, duties: 1 }, known).issues[0], /grant.level/u);
  assert.match(levels.readPhiLadderGrant({ ladder: SHOP, level: 1, duties: 2 }, known).issues[0], /duty 1 is not one/u);
  assert.match(levels.readPhiLadderGrant({ ladder: "@phis/other", level: 1, duties: 0 }, known).issues[0], /no ladder of this Site/u);
});

test("an invitation names a group, an address and a level up to Editor", () => {
  assert.deepEqual(levels.readPhiGroupInvitationInput({ groupId: 3, email: " ann@example.org ", level: L.Author }).input, { groupId: 3, email: "ann@example.org", level: L.Author });
  assert.match(levels.readPhiGroupInvitationInput({ groupId: 3, email: "ann", level: 1 }).issues[0], /email/u);
  assert.match(levels.readPhiGroupInvitationInput({ groupId: 3, email: "ann@example.org", level: L.Manager }).issues[0], /level/u);
});

/* ---------------------------------------------------------------------------------------------- */
/* The Add-on boundary                                                                            */
/* ---------------------------------------------------------------------------------------------- */

test("levels:v1 replaces roles:v1, and /addon re-exports /levels", () => {
  assert.equal(PHIS_CORE_CAPABILITIES.levels, "@phis/server/levels:v1");
  assert.equal(Object.values(PHIS_CORE_CAPABILITIES).includes("@phis/server/roles:v1"), false);
  assert.equal(addonIndex.readPhisAddonDuties, levels.readPhisAddonDuties);
  assert.equal(addonIndex.PHIS_ADDON_DUTIES_MAX, 5);
  assert.equal(levels.phisLevelValue("editor"), 7);
  assert.equal(levels.readPhisLevelName(15), "manager");
  assert.equal(levels.readPhisLevelName(2), null);
  assert.equal(levels.PHI_LADDER_GRANTABLE_LEVEL_MAX, L.Editor);
});

/* ---------------------------------------------------------------------------------------------- */
/* Offered levels                                                                                 */
/* ---------------------------------------------------------------------------------------------- */

test("offered levels are flags, one per level: the bit each level adds to the one below", () => {
  assert.deepEqual(levels.PhisLadderLevels, { Member: 1, Author: 2, Editor: 4, Manager: 8 });
  assert.equal(levels.PHIS_LADDER_LEVELS_ALL, 15);
  assert.deepEqual([L.Member, L.Author, L.Editor, L.Manager].map(levels.phisLadderLevelFlag), [1, 2, 4, 8]);
  assert.equal(levels.phisLadderLevelFlag(2), 0, "2 is no level");
  assert.equal(levels.phisLadderLevelFlag(16), 0);
  assert.equal(addonIndex.readPhisAddonLevels, levels.readPhisAddonLevels);
});

test("a declaration is absent (no ladder) or 1 to 15 with Member, nothing else", () => {
  assert.deepEqual(levels.readPhisAddonLevels(undefined), { levels: 0, issues: [] });
  assert.deepEqual(levels.readPhisAddonLevels(1 | 8), { levels: 9, issues: [] });
  assert.deepEqual(levels.readPhisAddonLevels(15), { levels: 15, issues: [] });
  assert.match(levels.readPhisAddonLevels(8).issues[0], /must include Member/u);
  assert.match(levels.readPhisAddonLevels(4 | 8).issues[0], /must include Member/u);
  for (const bad of [0, 16, -1, 1.5, "15", null, [1], { member: true }]) {
    const read = levels.readPhisAddonLevels(bad);
    assert.equal(read.levels, 0, JSON.stringify(bad));
    assert.equal(read.issues.length, 1, JSON.stringify(bad));
  }
});

test("a level counts as the highest offered level not above it", () => {
  const memberEditor = 1 | 4;
  assert.equal(levels.phisEffectiveLadderLevel(L.Manager, memberEditor), L.Editor);
  assert.equal(levels.phisEffectiveLadderLevel(L.Editor, memberEditor), L.Editor);
  assert.equal(levels.phisEffectiveLadderLevel(L.Author, memberEditor), L.Member);
  assert.equal(levels.phisEffectiveLadderLevel(L.Member, memberEditor), L.Member);
  assert.equal(levels.phisEffectiveLadderLevel(L.Editor, 1 | 8), L.Member);
  assert.equal(levels.phisEffectiveLadderLevel(L.Manager, 15), L.Manager);
  assert.equal(levels.phisEffectiveLadderLevel(L.Manager, 0), 0, "a ladder offering nothing gives nothing");
  assert.equal(levels.phisEffectiveLadderLevel(0, 15), 0);
  assert.equal(levels.isPhisLadderLevelOffered(memberEditor, L.Editor), true);
  assert.equal(levels.isPhisLadderLevelOffered(memberEditor, L.Author), false);
  assert.equal(levels.isPhisLadderLevelOffered(memberEditor, 4), false, "4 is no level");
  assert.deepEqual(levels.phisOfferedLadderLevels(1 | 8), [L.Member, L.Manager]);
});

test("a manifest without levels has no ladder: no duties, no condition on it", () => {
  const { levels: _omitted, ...rest } = manifest();
  const issues = levels.validatePhisAddonManifestAccess(rest).join("\n");
  assert.match(issues, /duties: a ladder's duties need its levels/u);
  assert.match(issues, /ladder @phis\/shop is not one this declaration may name/u);
  const plain = levels.validatePhisAddonManifestAccess({
    addonId: "@phis/github", name: "GitHub", apiRoutes: [{ id: "hook", auth: "internal" }, { id: "account", auth: "site-user", area: "app" }],
  });
  assert.deepEqual(plain, [], "an Add-on asking for no level needs no ladder");
  assert.match(levels.validatePhisAddonManifestAccess({ addonId: "@phis/github", name: "GitHub", duties: [] }).join("\n"), /duties: a ladder's duties need its levels/u);
});

test("a manifest asks only for levels it offers, and offers Member", () => {
  const issues = levels.validatePhisAddonManifestAccess(manifest({ levels: 1 | 8 })).join("\n");
  assert.match(issues, /commands\[0\] \("order.cancel"\)\.requires\[0\]: @phis\/shop does not offer editor/u);
  assert.match(issues, /does not offer editor/u);
  assert.match(levels.validatePhisAddonManifestAccess(manifest({ levels: 4 })).join("\n"), /levels: must include Member/u);
  assert.deepEqual(levels.validatePhisAddonManifestAccess(manifest({
    levels: 1 | 4 | 8, levelDescriptions: { member: "Read.", editor: "Edit.", manager: "Manage." },
  })), []);
});

test("level descriptions hold exactly the offered levels, each text non-empty and bounded", () => {
  const issuesOf = (overrides) => levels.validatePhisAddonManifestAccess(manifest(overrides)).join("\n");
  assert.match(issuesOf({ levelDescriptions: undefined }), /levelDescriptions: required where the manifest declares levels/u);
  assert.match(issuesOf({ levelDescriptions: { ...ALL_DESCRIPTIONS, manager: undefined } }), /levelDescriptions\.manager: must be a non-empty text/u);
  assert.match(issuesOf({ levelDescriptions: { ...ALL_DESCRIPTIONS, editor: "  " } }), /levelDescriptions\.editor: must be a non-empty text/u);
  assert.match(issuesOf({ levelDescriptions: { ...ALL_DESCRIPTIONS, member: "x".repeat(501) } }), /levelDescriptions\.member: must be a non-empty text of at most 500/u);
  assert.match(issuesOf({ levelDescriptions: { ...ALL_DESCRIPTIONS, owner: "Own." } }), /unknown level "owner"/u);
  assert.match(issuesOf({ levelDescriptions: [] }), /levelDescriptions: must be an object/u);
  assert.match(issuesOf({ levels: 1 | 8, requires: undefined, levelDescriptions: ALL_DESCRIPTIONS }), /levelDescriptions\.author: the ladder does not offer author/u);
  assert.match(issuesOf({ sourceLocale: undefined }), /sourceLocale: required where the manifest declares levels/u);
  const { levels: _omitted, duties: _duties, ...rest } = manifest({ apiRoutes: [], commands: [], schema: undefined, queries: undefined, groupWriter: undefined });
  assert.match(levels.validatePhisAddonManifestAccess(rest).join("\n"), /levelDescriptions: a ladder's level descriptions need its levels/u);
});

test("readPhisAddonLevelDescriptions trims and returns only what the ladder offers", () => {
  assert.deepEqual(levels.readPhisAddonLevelDescriptions({ member: " Read. ", manager: "Run it." }, 1 | 8), {
    descriptions: { member: "Read.", manager: "Run it." }, issues: [],
  });
  assert.deepEqual(levels.readPhisAddonLevelDescriptions(undefined, 0), { descriptions: {}, issues: [] });
  assert.equal(levels.readPhisAddonLevelDescriptions({ member: "Read." }, 1 | 8).descriptions.member, undefined, "empty on any issue");
});

test("an Add-on's known ladder comes from its manifest's levels and duties", () => {
  assert.deepEqual(levels.phisAddonKnownLadders({ addonId: SHOP }), new Map());
  assert.deepEqual(levels.phisAddonKnownLadders({ addonId: SHOP, levels: 8 }), new Map(), "malformed is none");
  assert.deepEqual(
    levels.phisAddonKnownLadders({ addonId: SHOP, levels: 13, duties: [{ bit: 2 }] }),
    new Map([[SHOP, { levels: 13, duties: new Set([2]) }]]),
  );
});
