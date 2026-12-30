// Runs against the build: `pnpm test` builds first.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  PHI_FORM_BUTTON_FIELD_PROVIDER_KEY,
  PHI_FORM_BUTTON_KINDS,
  PHI_FORM_DEFAULT_LAYOUT,
  PHI_FORM_GRID_LAST_LINE,
  PHI_FORM_RESPONSIVE_MODES,
  PHI_FORM_ROW_END_HALF,
  PHI_FORM_SIDE_END_HALF,
  PHI_FORM_SIDE_START_HALF,
  PHI_FORM_STACKED_END_HALF,
  PHI_FORM_STACKED_FULL,
  isPhiFormAnswerPath,
  isPhiFormButtonField,
  parsePhiFormDescriptor,
  phiFormButtonAnswer,
  phiFormButtonCommand,
  phiFormFlowHalfColumns,
  readPhiFormAnswerValue,
  resolvePhiFormErrorText,
  resolvePhiFormLayout,
  resolvePhiFormResponsiveValue,
  statedPhiFormGridRange,
  toPhiSlug,
} from "../dist/forms.js";

const label = (key, fallback) => ({ kind: "label", key, fallback });
const form = (field) => ({
  schemaVersion: 1,
  key: "message",
  fields: [{ key: "sourceLang", fieldProviderKey: "phis/field-select", ...field }],
});

test("a field with options declares its empty option by a label", () => {
  const [field] = parsePhiFormDescriptor(form({
    optionsProvider: { providerKey: "core/site-locales" },
    emptyOption: { label: label("other", "Other language") },
  })).fields;
  assert.deepEqual(field.emptyOption, { label: label("other", "Other language") });

  const [written] = parsePhiFormDescriptor(form({
    options: [{ value: "de", label: label("de", "Deutsch") }],
    emptyOption: { label: { kind: "literal", value: "None" } },
  })).fields;
  assert.deepEqual(written.emptyOption, { label: { kind: "literal", value: "None" } });
});

test("a field without one says nothing about it", () => {
  const [field] = parsePhiFormDescriptor(form({ options: [{ value: "de", label: label("de", "Deutsch") }] })).fields;
  assert.equal("emptyOption" in field, false);
});

test("an empty option holds no value, needs a label and stands beside options", () => {
  const options = [{ value: "de", label: label("de", "Deutsch") }];
  assert.throws(
    () => parsePhiFormDescriptor(form({ options, emptyOption: { value: "other", label: label("other", "Other") } })),
    /fields\[0\]\.emptyOption holds no value/u,
  );
  assert.throws(
    () => parsePhiFormDescriptor(form({ options, emptyOption: { value: "", label: label("other", "Other") } })),
    /holds no value/u,
  );
  assert.throws(() => parsePhiFormDescriptor(form({ options, emptyOption: {} })), /emptyOption\.label must say/u);
  assert.throws(() => parsePhiFormDescriptor(form({ options, emptyOption: "Other" })), /emptyOption must be an object/u);
  assert.throws(() => parsePhiFormDescriptor(form({ options, emptyOption: [] })), /emptyOption must be an object/u);
  assert.throws(
    () => parsePhiFormDescriptor(form({ options, emptyOption: { label: "Other" } })),
    /emptyOption\.label must be a Form text descriptor/u,
  );
  assert.throws(
    () => parsePhiFormDescriptor(form({ emptyOption: { label: label("other", "Other") } })),
    /emptyOption needs options or an optionsProvider/u,
  );
});

test("a written-out option keeps its separator, and refuses one that is neither before nor after", () => {
  const [field] = parsePhiFormDescriptor(form({
    options: [
      { value: "de", label: label("de", "Deutsch") },
      { value: "custom", label: label("custom", "Custom"), separator: "before" },
    ],
  })).fields;
  assert.deepEqual(field.options.map((option) => option.separator), [undefined, "before"]);
  assert.throws(
    () => parsePhiFormDescriptor(form({ options: [{ value: "de", label: label("de", "Deutsch"), separator: true }] })),
    /fields\[0\]\.options\[0\]\.separator must be "before" or "after"/u,
  );
});

test("a layout states its size as small or medium, and nothing else", () => {
  const sized = (size) => ({ schemaVersion: 1, key: "picker", fields: [], layout: { size } });
  assert.equal(parsePhiFormDescriptor(sized("small")).layout.size, "small");
  assert.equal(parsePhiFormDescriptor(sized("medium")).layout.size, "medium");
  assert.equal("size" in parsePhiFormDescriptor({ schemaVersion: 1, key: "picker", fields: [], layout: {} }).layout, false);
  for (const size of ["large", "", 1, true]) {
    assert.throws(() => parsePhiFormDescriptor(sized(size)), /layout\.size must be "small" or "medium"/u);
  }
});

test("a slug writes German letters out, drops every other mark and joins the rest with single hyphens", () => {
  assert.equal(toPhiSlug("Größe & Übermaß"), "groesse-uebermass");
  assert.equal(toPhiSlug("ÄÖÜ äöü ẞ"), "aeoeue-aeoeue-ss");
  assert.equal(toPhiSlug("Crème brûlée, façon Noël"), "creme-brulee-facon-noel");
  // A decomposed ä is still an ä.
  assert.equal(toPhiSlug("Käse"), "kaese");
  assert.equal(toPhiSlug("  --Hello,   World!--  "), "hello-world");
  assert.equal(toPhiSlug("Kapitel Ⅻ"), "kapitel-xii");
  assert.equal(toPhiSlug("PhiVoice AI 2"), "phivoice-ai-2");
  assert.equal(toPhiSlug("日本語"), "");
  assert.equal(toPhiSlug(""), "");
});

const derived = (derive, from = {}) => ({
  schemaVersion: 1,
  key: "product",
  fields: [
    { key: "title", fieldProviderKey: "phis/field-text", ...from },
    { key: "slug", fieldProviderKey: "phis/field-text", derive },
  ],
});

test("a field derives its value from another field of the Form", () => {
  const [, slug] = parsePhiFormDescriptor(derived({ from: "title", source: "value", transform: "slug" })).fields;
  assert.deepEqual(slug.derive, { from: "title", source: "value", transform: "slug" });
  const [, fromOption] = parsePhiFormDescriptor(derived(
    { from: "title", source: "optionLabel", transform: "slug" },
    { optionsProvider: { providerKey: "core/site-locales" } },
  )).fields;
  assert.equal(fromOption.derive.source, "optionLabel");
  const [title] = parsePhiFormDescriptor(derived(undefined)).fields;
  assert.equal("derive" in title, false);
});

test("a derived field reads another field that derives nothing, and an option label only where there are options", () => {
  assert.throws(() => parsePhiFormDescriptor(derived({ from: "name", source: "value", transform: "slug" })), /fields\[1\]\.derive\.from names "name", which is no other field/u);
  assert.throws(() => parsePhiFormDescriptor(derived({ from: "slug", source: "value", transform: "slug" })), /no other field/u);
  assert.throws(
    () => parsePhiFormDescriptor(derived({ from: "title", source: "value", transform: "slug" }, { derive: { from: "slug", source: "value", transform: "slug" } })),
    /derives its own value/u,
  );
  assert.throws(() => parsePhiFormDescriptor(derived({ from: "title", source: "optionLabel", transform: "slug" })), /offers no options/u);
  assert.throws(() => parsePhiFormDescriptor(derived({ from: "title", source: "label", transform: "slug" })), /derive\.source must be "value" or "optionLabel"/u);
  assert.throws(() => parsePhiFormDescriptor(derived({ from: "title", source: "value", transform: "kebab" })), /derive\.transform must be "slug"/u);
  assert.throws(() => parsePhiFormDescriptor(derived({ from: "", source: "value", transform: "slug" })), /derive\.from must be a non-empty string/u);
  assert.throws(() => parsePhiFormDescriptor(derived("title")), /derive must be an object/u);
});

test("a fourth width, spacious, follows wide until it is stated", () => {
  const resolved = resolvePhiFormLayout(undefined);
  assert.deepEqual(resolved.label.spacious, resolved.label.wide);
  assert.deepEqual(resolved.control.spacious, resolved.control.wide);
  assert.equal(resolved.gap.spacious, resolved.gap.wide);
  assert.equal(resolved.columnGap.spacious, resolved.gap.wide);
  assert.deepEqual(PHI_FORM_RESPONSIVE_MODES, ["compact", "medium", "wide", "spacious"]);

  const stated = parsePhiFormDescriptor({
    schemaVersion: 1,
    key: "wide",
    fields: [{ key: "a", fieldProviderKey: "phis/field-text", placement: { control: { spacious: { start: 1, end: 13 } } } }],
    layout: { gap: { wide: "lg", spacious: "xl" }, label: { spacious: { start: 1, end: 7 } }, control: { spacious: { start: 7, end: 25 } } },
  });
  const layout = resolvePhiFormLayout(stated.layout);
  assert.deepEqual(layout.label.spacious, { start: 1, end: 7 });
  assert.deepEqual(layout.label.wide, { start: 1, end: 9 });
  assert.equal(layout.gap.wide, "lg");
  assert.equal(layout.gap.spacious, "xl");
  assert.equal(resolvePhiFormLayout({ gap: { medium: "lg" } }).gap.spacious, "lg");
  assert.deepEqual(statedPhiFormGridRange(stated.fields[0].placement.control, "spacious"), { start: 1, end: 13 });
  assert.equal(statedPhiFormGridRange(stated.fields[0].placement.control, "wide"), undefined);
  assert.deepEqual(statedPhiFormGridRange({ wide: { start: 1, end: 13 } }, "spacious"), { start: 1, end: 13 });
  assert.deepEqual(resolvePhiFormResponsiveValue({ compact: 1 }, { compact: 0, medium: 0, wide: 0, spacious: 0 }), { compact: 1, medium: 1, wide: 1, spacious: 1 });
  assert.throws(
    () => parsePhiFormDescriptor({ schemaVersion: 1, key: "x", fields: [], layout: { gap: { spacious: "huge" } } }),
    /layout\.gap\.spacious must be a Phi spacing token/u,
  );
  assert.throws(
    () => parsePhiFormDescriptor({ schemaVersion: 1, key: "x", fields: [], layout: { label: { spacious: { start: 9, end: 3 } } } }),
    /layout\.label\.spacious\.end must be greater/u,
  );
});

const field = (key, extra = {}) => ({ key, fieldProviderKey: "phis/field-text", ...extra });
const formOf = (...fields) => ({ schemaVersion: 1, key: "inspector", fields });

test("a list field's entries have fields of their own, parsed and checked per entry", () => {
  const [links] = parsePhiFormDescriptor(formOf(field("links", {
    fieldProviderKey: "phis/field-list",
    config: { addLabel: "Add link", maxItems: 8 },
    fields: [field("label"), field("target.path"), field("slug", { derive: { from: "label", source: "value", transform: "slug" } })],
  }))).fields;
  assert.deepEqual(links.fields.map((entry) => entry.key), ["label", "target.path", "slug"]);
  assert.equal(links.config.maxItems, 8);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("links", { fields: [field("a"), field("a")] }))), /fields\[0\]\.fields contains duplicate key "a"/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("links", { fields: "a" }))), /fields\[0\]\.fields must be an array/u);
  // An entry's derivation names a field of the same entry, not of the Form around it.
  assert.throws(
    () => parsePhiFormDescriptor(formOf(field("title"), field("links", { fields: [field("slug", { derive: { from: "title", source: "value", transform: "slug" } })] }))),
    /fields\[1\]\.fields\[0\]\.derive\.from names "title"/u,
  );
});

test("a key is a dot path owned by one field, keys included", () => {
  const [size] = parsePhiFormDescriptor(formOf(field("size", { keys: { width: "size.width", height: "size.height" } }))).fields;
  assert.equal(size.key, "size");
  // The key and its roles overlap within one field too: size owns size.width already.
  assert.ok(size.keys);
  const [box] = parsePhiFormDescriptor(formOf(field("box.width", { keys: { height: "box.height" } }), field("label"))).fields;
  assert.deepEqual(box.keys, { height: "box.height" });
  assert.throws(() => parsePhiFormDescriptor(formOf(field("a..b"))), /must be a dot path without empty segments/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field(".a"))), /without empty segments/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("address"), field("address.city"))), /fields\[1\] owns "address\.city", which overlaps "address" of fields\[0\]/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("w", { keys: { height: "h" } }), field("h"))), /duplicate key "h"/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("w", { keys: {} }))), /keys must be an object naming at least one role/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("w", { keys: { height: "" } }))), /keys\.height must be a non-empty string/u);
});

test("a field may carry a heading, a default it shows, what an emptied value submits, read-only and a translation register", () => {
  const [parsed] = parsePhiFormDescriptor(formOf(field("color", {
    heading: label("appearance", "Appearance"),
    defaultValue: "#336699",
    whenEmpty: "omit",
    readOnly: true,
    translatable: "message",
  }))).fields;
  assert.deepEqual(parsed.heading, label("appearance", "Appearance"));
  assert.equal(parsed.defaultValue, "#336699");
  assert.equal(parsed.whenEmpty, "omit");
  assert.equal(parsed.readOnly, true);
  assert.equal(parsed.translatable, "message");
  const [plain] = parsePhiFormDescriptor(formOf(field("color"))).fields;
  for (const key of ["heading", "defaultValue", "whenEmpty", "readOnly", "translatable", "keys", "fields"]) assert.equal(key in plain, false, key);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("c", { whenEmpty: "drop" }))), /whenEmpty must be "omit" or "keep"/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("c", { readOnly: "yes" }))), /readOnly must be true or false/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("c", { translatable: true }))), /translatable must be "label" or "message"/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("c", { heading: "Appearance" }))), /heading must be a Form text descriptor/u);
});

test("options carry a preview, a group heading and a parent, and hold text or number values of one kind", () => {
  const [fonts] = parsePhiFormDescriptor(formOf(field("font", { options: [
    { value: "serif", label: label("serif", "Serif"), group: label("classic", "Classic"), preview: { kind: "font", fontFamily: "Georgia, serif" } },
    { value: "slab", label: label("slab", "Slab"), parentValue: "serif", preview: { kind: "background", backgroundColor: "#fff", other: "x" } },
  ] }))).fields;
  assert.deepEqual(fonts.options[0].preview, { kind: "font", fontFamily: "Georgia, serif" });
  assert.deepEqual(fonts.options[0].group, label("classic", "Classic"));
  assert.equal(fonts.options[1].parentValue, "serif");
  assert.deepEqual(fonts.options[1].preview, { kind: "background", backgroundColor: "#fff" });
  const [count] = parsePhiFormDescriptor(formOf(field("columns", { options: [
    { value: 1, label: label("one", "One") }, { value: 2, label: label("two", "Two"), parentValue: 1 },
  ] }))).fields;
  assert.deepEqual(count.options.map((option) => option.value), [1, 2]);
  assert.throws(
    () => parsePhiFormDescriptor(formOf(field("columns", { options: [{ value: 1, label: label("one", "One") }, { value: "2", label: label("two", "Two") }] }))),
    /fields\[0\]\.options mixes text and number values/u,
  );
  assert.throws(
    () => parsePhiFormDescriptor(formOf(field("columns", { options: [{ value: 1, label: label("one", "One") }, { value: 1, label: label("uno", "Uno") }] }))),
    /duplicate key "1"/u,
  );
  assert.throws(() => parsePhiFormDescriptor(formOf(field("c", { options: [{ value: Number.NaN, label: label("x", "X") }] }))), /value must be a non-empty string or a finite number/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("c", { options: [{ value: "a", label: label("x", "X"), preview: { kind: "color" } }] }))), /preview\.kind must be "font" or "background"/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(field("c", { options: [{ value: "a", label: label("x", "X"), group: "Classic" }] }))), /group must be a Form text descriptor/u);
});

const literal = (value) => ({ kind: "literal", value });
const template = (text, params) => ({ template: literal(text), params, otherwise: literal("Recorded.") });

test("an answer path is a field name or a dotted path, an index only after the first segment", () => {
  for (const path of ["product", "document.paymentState.state", "period.index", "periodRefusal.error", "lines.0.label", "a_1.b2.10"]) {
    assert.equal(isPhiFormAnswerPath(path), true, path);
  }
  for (const path of ["", "0.label", "document.", ".state", "document..state", "lines.01", "lines.-1", "a b", "a.b-c", 7, null, "a".repeat(201)]) {
    assert.equal(isPhiFormAnswerPath(path), false, String(path));
  }
});

test("readPhiFormAnswerValue reads own data properties only, an index only into an array", () => {
  const answer = JSON.parse('{"document":{"paymentState":{"state":"paid"},"lines":[{"label":"Pro"}]},"__proto__":{"polluted":"yes"}}');
  assert.equal(readPhiFormAnswerValue(answer, "document.paymentState.state"), "paid");
  assert.equal(readPhiFormAnswerValue(answer, "document.lines.0.label"), "Pro");
  assert.equal(readPhiFormAnswerValue(answer, "document.lines.1.label"), undefined);
  assert.equal(readPhiFormAnswerValue(answer, "document.lines.length"), undefined);
  assert.equal(readPhiFormAnswerValue(answer, "document.paymentState.0"), undefined);
  assert.equal(readPhiFormAnswerValue(answer, "document.constructor"), undefined);
  assert.equal(readPhiFormAnswerValue(answer, "document.toString"), undefined);
  assert.equal(readPhiFormAnswerValue({}, "__proto__"), undefined);
  // An own "__proto__" key of parsed JSON is data, not the prototype.
  assert.equal(readPhiFormAnswerValue(answer, "__proto__.polluted"), "yes");
  assert.equal(readPhiFormAnswerValue(Object.create({ inherited: "no" }), "inherited"), undefined);
  let ran = false;
  const withGetter = { get secret() { ran = true; return "x"; } };
  assert.equal(readPhiFormAnswerValue(withGetter, "secret"), undefined);
  assert.equal(ran, false);
  assert.equal(readPhiFormAnswerValue(null, "a"), undefined);
  assert.equal(readPhiFormAnswerValue({ a: "x" }, "a.b"), undefined);
  assert.equal(readPhiFormAnswerValue({ "a.b": "x" }, "a.b"), undefined);
});

test("resolvePhiFormErrorText fills dotted paths into the answer and says otherwise where one is not a value", () => {
  const answer = {
    document: { paymentState: { state: "paid", paidMinor: "1200" } },
    period: { index: 3 },
    periodRefusal: { code: "invalid_state", error: "The period is settled." },
  };
  assert.equal(resolvePhiFormErrorText(template("Now %1, period %2.", ["document.paymentState.state", "period.index"]), answer), "Now paid, period 3.");
  assert.equal(resolvePhiFormErrorText(template("Not settled: %1", ["periodRefusal.error"]), answer), "Not settled: The period is settled.");
  assert.equal(resolvePhiFormErrorText(template("Now %1.", ["document.paymentState"]), answer), "Recorded.");
  assert.equal(resolvePhiFormErrorText(template("Now %1.", ["periodRefusal.error"]), { periodRefusal: null }), "Recorded.");
  assert.equal(resolvePhiFormErrorText(template("Now %1.", ["document.constructor"]), answer), "Recorded.");
  assert.equal(resolvePhiFormErrorText(template("%1 left.", ["product"]), { product: " Lamp " }), "Lamp left.");
});

test("a refusal template takes dotted params and refuses what is no answer path", () => {
  const errors = (params) => ({ ...form({ options: [{ value: "en", label: label("en", "English") }] }), errors: { refused: template(params.map((_, index) => `%${index + 1}`).join(" "), params) } });
  assert.deepEqual(parsePhiFormDescriptor(errors(["document.paymentState.state", "lines.0.label"])).errors.refused.params, ["document.paymentState.state", "lines.0.label"]);
  assert.throws(() => parsePhiFormDescriptor(errors(["0.label"])), /dotted path/u);
  assert.throws(() => parsePhiFormDescriptor(errors(["document..state"])), /dotted path/u);
});

test("an option carries a condition on the Form's values, and refuses any other source", () => {
  const when = { source: "form", valuePath: "roles", operator: "contains", value: "editor" };
  const [field] = parsePhiFormDescriptor(form({
    options: [{ value: "admin", label: label("admin", "Admin"), disabledWhen: when }, { value: "editor", label: label("editor", "Editor") }],
  })).fields;
  assert.equal(field.options[0].disabledWhen.valuePath, "roles");
  assert.equal(field.options[0].disabledWhen.operator, "contains");
  assert.equal(field.options[0].disabledWhen.value, "editor");
  assert.equal("disabledWhen" in field.options[1], false);
  for (const bad of [
    { source: "controller", controllerAddress: { packageName: "@phis/x", controllerId: "c" }, valuePath: "a", operator: "truthy" },
    { source: "row", valuePath: "a", operator: "truthy" },
    { source: "form", valuePath: "other", operator: "optionFlag", flag: 1 },
    { nonsense: true },
  ]) {
    assert.throws(() => parsePhiFormDescriptor(form({
      options: [{ value: "a", label: label("a", "A"), disabledWhen: bad }],
    })));
  }
});

test("a half is a half from wide on: compact stacks, medium is one column with the label beside", () => {
  const whole = { start: 1, end: PHI_FORM_GRID_LAST_LINE };
  for (const half of [PHI_FORM_SIDE_START_HALF, PHI_FORM_SIDE_END_HALF]) {
    assert.deepEqual(half.label.compact, whole);
    assert.deepEqual(half.control.compact, whole);
    assert.deepEqual(half.label.medium, PHI_FORM_DEFAULT_LAYOUT.label.medium);
    assert.deepEqual(half.control.medium, PHI_FORM_DEFAULT_LAYOUT.control.medium);
  }
  assert.deepEqual(PHI_FORM_SIDE_START_HALF.label.wide, { start: 1, end: 5 });
  assert.deepEqual(PHI_FORM_SIDE_START_HALF.control.wide, { start: 5, end: 13 });
  assert.deepEqual(PHI_FORM_SIDE_END_HALF.label.wide, { start: 13, end: 17 });
  assert.deepEqual(PHI_FORM_SIDE_END_HALF.control.wide, { start: 17, end: PHI_FORM_GRID_LAST_LINE });
  for (const mode of ["wide", "spacious"]) {
    assert.deepEqual(PHI_FORM_SIDE_START_HALF.label[mode], PHI_FORM_SIDE_START_HALF.label.wide);
    assert.deepEqual(PHI_FORM_SIDE_END_HALF.control[mode], PHI_FORM_SIDE_END_HALF.control.wide);
  }

  assert.deepEqual(PHI_FORM_ROW_END_HALF.compact, whole);
  assert.deepEqual(PHI_FORM_ROW_END_HALF.medium, whole);
  assert.deepEqual(PHI_FORM_ROW_END_HALF.wide, { start: 13, end: PHI_FORM_GRID_LAST_LINE });
  assert.deepEqual(PHI_FORM_ROW_END_HALF.spacious, { start: 13, end: PHI_FORM_GRID_LAST_LINE });
  assert.equal(PHI_FORM_STACKED_END_HALF.label, PHI_FORM_ROW_END_HALF);
  assert.equal(PHI_FORM_STACKED_END_HALF.control, PHI_FORM_ROW_END_HALF);
});

test("flowing halves pairs fields by what they claim at wide", () => {
  const [a, b, full, c, explicitEnd, d] = phiFormFlowHalfColumns([
    field("a"),
    field("b"),
    field("full", { placement: PHI_FORM_STACKED_FULL }),
    field("c"),
    field("explicitEnd", { placement: PHI_FORM_SIDE_END_HALF }),
    field("d"),
  ]);
  assert.equal(a.placement, PHI_FORM_SIDE_START_HALF);
  assert.equal(b.placement, PHI_FORM_SIDE_END_HALF);
  assert.equal(full.placement, PHI_FORM_STACKED_FULL);
  assert.equal(c.placement, PHI_FORM_SIDE_START_HALF);
  // A stated half is whole-row at medium now, but still a half where halves stand: the next field starts a row.
  assert.equal(explicitEnd.placement, PHI_FORM_SIDE_END_HALF);
  assert.equal(d.placement, PHI_FORM_SIDE_START_HALF);
});

test("a field keeps its placeholderWhen and sizing as keys of its own", () => {
  const when = { source: "form", valuePath: "stored", operator: "truthy" };
  const text = label("kept", "Stored");
  const [field] = parsePhiFormDescriptor(form({
    placeholderWhen: { when, text },
    sizing: { mode: "fixed", width: "20em" },
  })).fields;
  assert.deepEqual(field.placeholderWhen.when, field.visibleWhen ?? parsePhiFormDescriptor(form({ visibleWhen: when })).fields[0].visibleWhen);
  assert.deepEqual(field.placeholderWhen.text, text);
  assert.deepEqual(field.sizing, { mode: "fixed", width: "20em" });
  const [bounded] = parsePhiFormDescriptor(form({ sizing: { minWidth: "144", maxWidth: "50%" } })).fields;
  assert.deepEqual(bounded.sizing, { mode: "content", minWidth: 144, maxWidth: "50%" });
  const [none] = parsePhiFormDescriptor(form({})).fields;
  assert.equal("placeholderWhen" in none, false);
  assert.equal("sizing" in none, false);
});

test("a malformed placeholderWhen or sizing is refused", () => {
  const when = { source: "form", valuePath: "stored", operator: "truthy" };
  const text = label("kept", "Stored");
  for (const placeholderWhen of [
    "x",
    { when, text, extra: 1 },
    { when: { nope: 1 }, text },
    { when: { source: "widget", widgetKey: "a", valuePath: "b", operator: "truthy" }, text },
    { when: { source: "form", valuePath: "a", operator: "optionFlag", flag: 1 }, text },
    { when },
    { when, text: "plain" },
  ]) {
    assert.throws(() => parsePhiFormDescriptor(form({ placeholderWhen })), JSON.stringify(placeholderWhen));
  }
  for (const sizing of [
    "wide",
    { mode: "fill" },
    { mode: "fixed" },
    { mode: "fixed", width: "wide" },
    { mode: "fixed", width: 1, maxWidth: 2 },
    { mode: "content", width: 1 },
    { maxWidth: "1em2" },
  ]) {
    assert.throws(() => parsePhiFormDescriptor(form({ sizing })), JSON.stringify(sizing));
  }
});

const button = (key, kind, value, extra = {}) => field(key, {
  fieldProviderKey: PHI_FORM_BUTTON_FIELD_PROVIDER_KEY,
  controlLabel: label(`${key}Label`, "Press"),
  button: value === undefined ? { kind } : { kind, value },
  ...extra,
});

test("a button field says what a press does and the value it carries, and buttons may share a key", () => {
  assert.equal(PHI_FORM_BUTTON_FIELD_PROVIDER_KEY, "@phis/ui/modules/core/form-field/button");
  assert.deepEqual(PHI_FORM_BUTTON_KINDS, ["signal", "submit"]);
  const fields = parsePhiFormDescriptor(formOf(
    field("title"),
    button("intent", "submit", "save", { heading: label("finish", "Finish"), label: label("intent", "Then"), visibleWhen: { source: "form", valuePath: "title", operator: "truthy" } }),
    button("intent", "submit", "publish", { disabledWhen: { source: "form", valuePath: "title", operator: "falsy" } }),
    button("preview", "signal"),
    button("plan", "signal", "pro", { placement: { control: { compact: { start: 13, end: 25 } } } }),
  )).fields;
  assert.deepEqual(fields.map((entry) => entry.button), [undefined, { kind: "submit", value: "save" }, { kind: "submit", value: "publish" }, { kind: "signal" }, { kind: "signal", value: "pro" }]);
  assert.deepEqual(fields.map(isPhiFormButtonField), [false, true, true, true, true]);
  assert.deepEqual(fields[1].heading, label("finish", "Finish"));
  assert.ok(fields[1].visibleWhen && fields[2].disabledWhen && fields[4].placement);
  // The word a signal button sends; the answer a pressed submit button adds.
  assert.equal(phiFormButtonCommand(fields[3]), "preview");
  assert.equal(phiFormButtonCommand(fields[4]), "plan=pro");
  assert.deepEqual(phiFormButtonAnswer(fields[2]), { intent: "publish" });
  assert.throws(() => phiFormButtonAnswer(fields[4]), /no submit button with a value/u);
});

test("a button holds no value somebody fills in, and refuses every part of one", () => {
  const refused = {
    keys: { other: "x" },
    placeholder: label("p", "P"),
    placeholderWhen: { when: { source: "form", valuePath: "a", operator: "truthy" }, text: label("p", "P") },
    autoComplete: "off",
    initialValue: "save",
    defaultValue: null,
    whenEmpty: "omit",
    readOnly: false,
    translatable: "label",
    options: [{ value: "a", label: label("a", "A") }],
    optionsProvider: { providerKey: "phis/options" },
    emptyOption: { label: label("none", "None") },
    derive: { from: "title", source: "value", transform: "slug" },
    validation: [{ providerKey: "phis/required" }],
    fields: [field("a")],
  };
  for (const [name, value] of Object.entries(refused)) {
    assert.throws(
      () => parsePhiFormDescriptor(formOf(field("title"), button("go", "submit", "go", { [name]: value }))),
      new RegExp(`fields\\[1\\]\\.${name} is refused on a button`, "u"),
      name,
    );
  }
  assert.throws(() => parsePhiFormDescriptor(formOf(button("go", "submit", "go", { controlLabel: undefined }))), /controlLabel is required on a button/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(button("go", "submit"))), /button\.value is required on a submit button/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(button("go", "signal", " "))), /button\.value must be a non-empty text/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(button("go", "signal", 3))), /button\.value must be a non-empty text/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(button("go", "reset"))), /button\.kind must be "signal" or "submit"/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(button("go", "signal", undefined, { button: { kind: "signal", primary: true } }))), /button\.primary is not part of a button/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(button("go", "signal", undefined, { button: undefined }))), /button must say what the button does/u);
  // `button` belongs to the button type alone.
  assert.throws(() => parsePhiFormDescriptor(formOf(field("go", { button: { kind: "signal" } }))), /button belongs to a field of @phis\/ui\/modules\/core\/form-field\/button/u);
});

test("a button's key is no other field's, its word has one separator, and key and value are one answer", () => {
  assert.throws(() => parsePhiFormDescriptor(formOf(field("intent"), button("intent", "submit", "save"))), /duplicate key "intent"/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(button("intent", "submit", "save"), field("intent.kind"))), /overlaps "intent"/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(button("intent", "submit", "save"), button("intent", "submit", "save"))), /fields\[1\] repeats the key and value of another button/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(button("go", "signal"), button("go", "signal"))), /repeats the key and value/u);
  assert.throws(() => parsePhiFormDescriptor(formOf(button("a=b", "signal"))), /key must not hold "="/u);
  // A value may hold the separator: the word's key ends at the first one.
  assert.equal(phiFormButtonCommand(parsePhiFormDescriptor(formOf(button("q", "signal", "a=b"))).fields[0]), "q=a=b");
  assert.throws(
    () => parsePhiFormDescriptor(formOf(field("links", { fieldProviderKey: "phis/field-list", fields: [field("label"), button("remove", "signal")] }))),
    /fields\[0\]\.fields\[1\] is a button, which stands among a Form's own fields/u,
  );
  assert.throws(
    () => parsePhiFormDescriptor(formOf(button("go", "signal"), field("slug", { derive: { from: "go", source: "value", transform: "slug" } }))),
    /derive\.from names "go", a button/u,
  );
});

test("a submit carries a condition that holds it back, on form and controller values only", () => {
  const submit = (disabledWhen, fields = [{ key: "coupon", fieldProviderKey: "@phis/test/forms/fields/text" }]) =>
    parsePhiFormDescriptor({ schemaVersion: 1, key: "checkout", fields, submit: { disabledWhen } }).submit;
  const onForm = { source: "form", valuePath: "coupon", operator: "truthy" };
  assert.deepEqual(submit(onForm).disabledWhen.valuePath, "coupon");
  assert.equal(submit({ source: "controller", controllerAddress: "controller:@phis/x/forms:main", valuePath: "a", operator: "truthy" }).disabledWhen.source, "controller");
  assert.equal("disabledWhen" in parsePhiFormDescriptor({ schemaVersion: 1, key: "k", fields: [], submit: { align: "end" } }).submit, false);
  assert.throws(() => submit({ source: "row", valuePath: "a", operator: "truthy" }), /submit\.disabledWhen may use only form or controller/u);
  assert.throws(() => submit({ nonsense: true }), /submit\.disabledWhen must be a valid/u);
  assert.throws(() => submit({ source: "form", valuePath: "coupon", operator: "optionFlag", flag: 1 }), /submit\.disabledWhen reads the option chosen in "coupon"/u);
});
