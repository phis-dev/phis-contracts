// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import * as addon from "../dist/addon-index.js";
import * as notices from "../dist/notices.js";
import { PHIS_CORE_CAPABILITIES } from "../dist/core.js";
import { PhisThreadKind } from "../dist/threads.js";
import { PhisLadderLevels, phisAddonKnownLadders, validatePhisAddonManifestAccess } from "../dist/levels.js";

const SHOP = "@acme/shop";
/** Member, Editor and Manager, duty 0 "Issue invoices": the Shop's ladder. */
const LADDER = { levels: PhisLadderLevels.Member | PhisLadderLevels.Editor | PhisLadderLevels.Manager, duties: new Set([0]) };

const topic = (over = {}) => ({
  name: "invoice-series-missing",
  severity: "error",
  audience: { duty: 0 },
  subject: { text: "Invoices cannot be issued" },
  lines: [
    { text: "No number series is open for %1.", parameters: ["kind"] },
    { text: "%1 sales are waiting. Create one under %2.", parameters: ["waiting", "settings"] },
  ],
  resolved: [{ text: "Fixed. %1 invoices were issued late.", parameters: ["issued"] }],
  parameters: [
    { name: "kind", type: "text" },
    { name: "waiting", type: "text" },
    { name: "settings", type: "path" },
    { name: "issued", type: "text" },
  ],
  ...over,
});
const read = (value, ladder = LADDER) => notices.readPhisAddonNotices(value, ladder);
const issuesOf = (value, ladder = LADDER) => read(value, ladder).issues.join("\n");

/* ---------------------------------------------------------------------------------------------- */
/* Vocabulary                                                                                     */
/* ---------------------------------------------------------------------------------------------- */

test("severities are 0, 1, 2 and a manifest names them info, warning, error, in that order", () => {
  assert.deepEqual(notices.PhisNoticeSeverity, { Info: 0, Warning: 1, Error: 2 });
  assert.deepEqual(notices.PHIS_NOTICE_SEVERITIES, ["info", "warning", "error"]);
  notices.PHIS_NOTICE_SEVERITIES.forEach((name, index) => assert.equal(notices.PHIS_NOTICE_SEVERITY_BY_NAME[name], index));
  assert.equal(notices.PhisNoticeFlag.Resolved, 1);
});

test("a notice is thread kind 5, and notices:v1 is in Core's catalogue", () => {
  assert.equal(PhisThreadKind.Notice, 5);
  assert.equal(new Set(Object.values(PhisThreadKind)).size, Object.keys(PhisThreadKind).length);
  assert.equal(PHIS_CORE_CAPABILITIES.notices, "@phis/server/notices:v1");
  assert.equal(addon.readPhisAddonNotices, notices.readPhisAddonNotices);
});

test("topics and keys follow their patterns", () => {
  assert.ok(notices.PHIS_NOTICE_TOPIC_PATTERN.test("invoice-series-missing"));
  assert.ok(!notices.PHIS_NOTICE_TOPIC_PATTERN.test("Invoice"));
  assert.ok(!notices.PHIS_NOTICE_TOPIC_PATTERN.test(`a${"b".repeat(64)}`));
  assert.ok(notices.PHIS_NOTICE_KEY_PATTERN.test("credit-note"));
  assert.ok(notices.PHIS_NOTICE_KEY_PATTERN.test("example.com:transfer_1"));
  assert.ok(!notices.PHIS_NOTICE_KEY_PATTERN.test("-leading"));
  assert.ok(!notices.PHIS_NOTICE_KEY_PATTERN.test(`a${"b".repeat(128)}`));
});

/* ---------------------------------------------------------------------------------------------- */
/* readPhisAddonNotices                                                                           */
/* ---------------------------------------------------------------------------------------------- */

test("absent notices are no topics and no issue; a well-formed list reads back", () => {
  assert.deepEqual(read(undefined), { notices: [], issues: [] });
  assert.deepEqual(read(undefined, null), { notices: [], issues: [] });
  const input = [topic(), topic({ name: "billing-renderer-missing", severity: "warning", audience: { level: "manager" },
    lines: [{ text: "No renderer is selected." }], resolved: [{ text: "A renderer is selected." }], parameters: [] })];
  assert.deepEqual(read(input), { notices: input, issues: [] });
});

test("at most 32 topics, each name once", () => {
  const many = (count) => Array.from({ length: count }, (_, n) => topic({ name: `topic-${n}` }));
  assert.deepEqual(read(many(32)).issues, []);
  assert.match(issuesOf(many(33)), /at most 32 topics/u);
  assert.deepEqual(read(many(33)).notices, []);
  assert.match(issuesOf([topic(), topic()]), /already another topic's/u);
  assert.match(issuesOf("x"), /must be a list/u);
  assert.match(issuesOf([null]), /must be an object/u);
});

test("name, severity, description and unknown properties are read strictly", () => {
  assert.match(issuesOf([topic({ name: "Invoice" })]), /name must match/u);
  assert.match(issuesOf([topic({ severity: 2 })]), /severity: must be one of info, warning, error/u);
  assert.match(issuesOf([topic({ severity: "critical" })]), /severity/u);
  assert.match(issuesOf([topic({ description: " padded" })]), /description: must be a trimmed/u);
  assert.deepEqual(read([topic({ description: "Raised by the invoicing job." })]).issues, []);
  assert.match(issuesOf([topic({ recipients: [1] })]), /unknown property "recipients"/u);
});

test("an audience is a level the ladder offers, a duty it declares, or the Admins", () => {
  assert.deepEqual(read([topic({ audience: { level: "editor" } })]).issues, []);
  assert.deepEqual(read([topic({ audience: { level: "member" } })]).issues, []);
  assert.deepEqual(read([topic({ audience: "admins" })]).issues, []);
  assert.match(issuesOf([topic({ audience: { level: "author" } })]), /does not offer author/u);
  assert.match(issuesOf([topic({ audience: { level: "owner" } })]), /level: must be one of member, author, editor, manager/u);
  assert.match(issuesOf([topic({ audience: { duty: 1 } })]), /duty: 1 is not a duty bit/u);
  assert.match(issuesOf([topic({ audience: { duty: "0" } })]), /not a duty bit/u);
  assert.match(issuesOf([topic({ audience: { admins: true } })]), /unknown property "admins"/u);
  assert.match(issuesOf([topic({ audience: "admin" })]), /must be "admins", \{ level \} or \{ duty \}/u);
  assert.match(issuesOf([topic({ audience: { level: "manager", duty: 0 } })]), /exactly one of level and duty/u);
  assert.match(issuesOf([topic({ audience: {} })]), /exactly one/u);
  assert.match(issuesOf([topic({ audience: "manager" })]), /must be "admins", \{ level \} or \{ duty \}/u);
});

test("an audience never names a user, a group or another ladder", () => {
  assert.match(issuesOf([topic({ audience: { userIds: [7] } })]), /unknown property "userIds"/u);
  assert.match(issuesOf([topic({ audience: { groupId: 3 } })]), /unknown property "groupId"/u);
  assert.match(issuesOf([topic({ audience: { ladder: "@phis/server/core:accounting", level: "manager" } })]), /unknown property "ladder"/u);
});

test("without a ladder of its own an Add-on addresses only the Admins", () => {
  assert.deepEqual(read([topic({ audience: "admins" })], null).issues, []);
  assert.match(issuesOf([topic({ audience: { level: "member" } })], null), /needs the Add-on's own ladder/u);
  assert.match(issuesOf([topic({ audience: { duty: 0 } })], null), /needs the Add-on's own ladder/u);
});

test("every parameter a line names is declared, once, as text or path", () => {
  assert.match(issuesOf([topic({ parameters: topic().parameters.filter((p) => p.name !== "issued") })]), /"issued" is not a parameter this topic declares/u);
  assert.match(issuesOf([topic({ parameters: [...topic().parameters, { name: "kind", type: "text" }] })]), /already another parameter's/u);
  assert.match(issuesOf([topic({ parameters: [...topic().parameters, { name: "url", type: "url" }] })]), /type must be text or path/u);
  assert.match(issuesOf([topic({ parameters: [...topic().parameters, { name: "Kind", type: "text" }] })]), /name must match/u);
  assert.match(issuesOf([topic({ parameters: [...topic().parameters, { name: "x", type: "text", default: "" }] })]), /unknown property "default"/u);
  assert.match(issuesOf([topic({ parameters: undefined })]), /parameters: must be a list/u);
  assert.match(issuesOf([topic({ subject: { text: "For %1", parameters: ["series"] } })]), /subject.parameters\[0\]: "series" is not a parameter/u);
});

test("placeholders and named parameters agree in every line", () => {
  assert.match(issuesOf([topic({ subject: { text: "Missing", parameters: ["kind"] } })]), /subject.text: does not use %1/u);
  assert.match(issuesOf([topic({ resolved: [{ text: "Fixed after %2.", parameters: ["issued"] }] })]), /does not use %1/u);
  assert.match(issuesOf([topic({ resolved: [{ text: "Fixed after %2.", parameters: ["issued"] }] })]), /uses %2, which names no parameter/u);
  assert.match(issuesOf([topic({ lines: [{ text: "%1 waiting." }] })]), /uses %1, which names no parameter/u);
});

test("lines and resolved hold 1 to 20 lines of trimmed text up to 500 characters", () => {
  assert.match(issuesOf([topic({ lines: [] })]), /lines: must be a list of 1 to 20 lines/u);
  assert.match(issuesOf([topic({ resolved: [] })]), /resolved: must be a list of 1 to 20 lines/u);
  assert.match(issuesOf([topic({ resolved: undefined })]), /resolved: must be a list/u);
  assert.match(issuesOf([topic({ lines: Array.from({ length: 21 }, () => ({ text: "Line." })) })]), /1 to 20 lines/u);
  assert.deepEqual(read([topic({ lines: Array.from({ length: 20 }, () => ({ text: "Line." })) })]).issues, []);
  assert.match(issuesOf([topic({ subject: { text: "x".repeat(501) } })]), /at most 500 characters/u);
  assert.match(issuesOf([topic({ subject: { text: "" } })]), /subject.text: must be a trimmed, non-empty text/u);
  assert.match(issuesOf([topic({ subject: undefined })]), /subject: must be an object/u);
  assert.match(issuesOf([topic({ lines: [{ text: "Line.", markdown: true }] })]), /unknown property "markdown"/u);
});

/* ---------------------------------------------------------------------------------------------- */
/* In the whole manifest                                                                          */
/* ---------------------------------------------------------------------------------------------- */

const manifest = (over = {}) => ({
  addonId: SHOP,
  name: "Shop",
  sourceLocale: "en",
  levels: LADDER.levels,
  levelDescriptions: { member: "Reads orders.", editor: "Edits orders.", manager: "Runs the shop." },
  duties: [{ bit: 0, label: "Issue invoices", description: "Issues and corrects invoices." }],
  requiredCoreCapabilities: [PHIS_CORE_CAPABILITIES.notices],
  notices: [topic()],
  ...over,
});

test("a manifest's notices resolve against its own ladder", () => {
  assert.deepEqual(validatePhisAddonManifestAccess(manifest()), []);
  assert.deepEqual(notices.readPhisAddonNotices(manifest().notices, phisAddonKnownLadders(manifest()).get(SHOP) ?? null).issues, []);
  assert.match(validatePhisAddonManifestAccess(manifest({ duties: undefined })).join("\n"), /duty: 0 is not a duty bit/u);
  assert.match(
    validatePhisAddonManifestAccess(manifest({
      levels: PhisLadderLevels.Member, levelDescriptions: { member: "Reads orders." }, notices: [topic({ audience: { level: "manager" } })],
    })).join("\n"),
    /does not offer manager/u,
  );
  assert.match(
    validatePhisAddonManifestAccess(manifest({ levels: undefined, levelDescriptions: undefined, duties: undefined })).join("\n"),
    /needs the Add-on's own ladder/u,
  );
});

test("declaring notices requires notices:v1 and a source language", () => {
  assert.match(validatePhisAddonManifestAccess(manifest({ requiredCoreCapabilities: [] })).join("\n"), /notices: requires @phis\/server\/notices:v1/u);
  const withoutLocale = manifest({ levels: undefined, levelDescriptions: undefined, duties: undefined, sourceLocale: undefined,
    notices: [topic({ audience: "admins" })] });
  assert.match(validatePhisAddonManifestAccess(withoutLocale).join("\n"), /sourceLocale: required where the manifest declares notices/u);
  assert.deepEqual(validatePhisAddonManifestAccess(manifest({ notices: [], requiredCoreCapabilities: [] })), []);
});
