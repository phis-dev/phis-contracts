/**
 * What an Add-on says about the tables it owns.
 *
 * An Add-on ships no SQL. It states the shape it wants and Core derives the statements, which is what
 * lets an Add-on outlive a change of database system and what turns most of the rules in section 15 of
 * the Add-on contract from something checked afterwards into something that cannot be expressed at all.
 *
 * The vocabulary is deliberately poorer than SQL. There are no triggers, functions, views, expression or
 * partial indexes, and no free-form check, because each of those would be SQL again and would put back
 * exactly what this removes. An Add-on that needs one of them is either cut wrong or needs a Core
 * service.
 */

import type { PhisLevelRequirement } from "./levels.js";

export const PHIS_ADDON_SCHEMA_DESCRIPTOR_VERSION = 1 as const;

/**
 * What a column holds, said abstractly so Core can map it.
 *
 * `identity` is a generated key and may appear only in a primary key; the width is Core's business, not
 * the Add-on's.
 */
export type PhisAddonColumnType =
  | "identity"
  | "smallInteger"
  | "integer"
  | "bigInteger"
  | "text"
  | "string"
  | "boolean"
  | "instant"
  | "json"
  | "uuid"
  | "binary";

/** The closed vocabulary a default may be drawn from. Anything wider would be an expression. */
export type PhisAddonColumnDefault =
  | { kind: "literal"; value: string | number | boolean }
  | { kind: "now" };

/**
 * A Core table an Add-on may point at, named symbolically.
 *
 * An Add-on never writes `phis.sites(id)`. Core is then free to rename its own tables without breaking
 * an installed Add-on, and which Core tables are referenceable becomes a decision instead of a
 * consequence of what happens to be reachable.
 *
 * A group exists only inside a Site, so a table pointing at `core.group` must be Site-scoped and Core
 * binds the pair rather than the id alone. Core never references a group any other way, and an Add-on
 * that could would be able to name a group belonging to a different Site. A `core.mediaAsset` column is
 * bound the same way, for the same reason.
 *
 * Such a column keeps the delete rule it declares. `setNull` (on a nullable column, as everywhere)
 * clears the referencing column alone, `ON DELETE SET NULL (column)`, because the key covers the Site
 * column too and that one is never nulled.
 */
export const PHIS_ADDON_CORE_REFERENCES = {
  site: "core.site",
  user: "core.user",
  group: "core.group",
  /**
   * A stored file, which is the one Core row an Add-on points at without having written it.
   *
   * Core keeps the facts about an object -- where it is, how big, what type, which digest -- in one
   * place for every upload it has ever handled, whoever asked. An Add-on's asset row names one of them
   * and holds nothing about it, so there is no second copy to fall out of step, and no key an Add-on
   * could pass anywhere.
   *
   * The Media library counts such a column: deleting an Asset that a row of an installed Add-on still
   * names on the Site is refused there (`media_asset_in_use`, a reference of scope `addon`), whether or
   * not the Add-on is enabled, the way a Page's reference refuses it, and `media-release:v1` keeps such an
   * Asset for the same reason. The column's delete rule stays what the database does where an Asset
   * goes some other way: `cascade` takes the row along, `setNull` clears the column alone. The links Core keeps for an Add-on's own slots are not counted -- deleting such a file in
   * the Media view is meant to work.
   *
   * Keep every Asset id in such a column, one per Asset: a gallery is a table with one row per picture
   * and its position, not a JSON list. An id in JSON or text has no foreign key, so the delete guard does
   * not count it and `media-release:v1` cannot see it. Whether a picture belongs here or in a slot
   * (`assets`) is decided in phis's `ADDON_HOWTO.md`, "A picture for an Add-on row".
   */
  mediaAsset: "core.mediaAsset",
} as const;

export type PhisAddonCoreReference =
  (typeof PHIS_ADDON_CORE_REFERENCES)[keyof typeof PHIS_ADDON_CORE_REFERENCES];

/**
 * A delete rule, offered as two values and no third.
 *
 * An Add-on must not be able to refuse a Core deletion: an operator who cannot delete a user because an
 * installed package forbids it is looking at a constraint error from code they may not know they have.
 */
export type PhisAddonDeleteRule = "cascade" | "setNull";

export type PhisAddonValueColumnDescriptor = {
  name: string;
  type: PhisAddonColumnType;
  /** Required for `string`, forbidden otherwise. */
  maxLength?: number;
  nullable?: boolean;
  /**
   * Unique -- within the Site, when the table is Site-scoped.
   *
   * Core prepends the Site column, because the Add-on cannot: it may not declare `site_id` and so has
   * nowhere to name the pair. Without that, uniqueness would reach across every tenant on the instance,
   * and the second Site to install the Add-on would collide with the first over a value neither of them
   * can see. Instance-wide uniqueness is therefore not expressible on a Site-scoped table, which is the
   * intended answer rather than a missing feature.
   */
  unique?: boolean;
  default?: PhisAddonColumnDefault;
};

/**
 * A column that points at something, and therefore has no type of its own.
 *
 * Its type is whatever it references, which is Core's to know: a Core key may be a different width than
 * an Add-on would guess, and stating one here would be a guess that compiles. This is also the only
 * shape a foreign key takes -- there is no separate list of them, and no composite key, because a
 * reference that needs two columns is pointing at something an Add-on should not be reaching into.
 */
export type PhisAddonReferenceColumnDescriptor = {
  name: string;
  /**
   * A Core table under its symbolic name, or one of this Add-on's own tables.
   *
   * A reference to a Site-scoped table is bound together with its Site, the way a group reference is:
   * Core writes `(column, site_id)` against the target's `(key, site_id)`, and both tables must be
   * Site-scoped. The id alone would let a row of one Site name a row of another, and nothing about the
   * declaration would show it -- the column would look exactly the same and the constraint would hold.
   */
  references: PhisAddonCoreReference | { table: string };
  nullable?: boolean;
  unique?: boolean;
  /**
   * `setNull` requires a nullable column. On a Site-bound reference (`core.group`, `core.mediaAsset`, a
   * Site-scoped table of this Add-on) it clears this column alone and never the Site column.
   */
  onDelete: PhisAddonDeleteRule;
};

export type PhisAddonColumnDescriptor =
  | PhisAddonValueColumnDescriptor
  | PhisAddonReferenceColumnDescriptor;

/**
 * A constraint, in structured form.
 *
 * These belong in the first version of a descriptor and are the one part that does not wait: a column
 * can be added later and an index can be added later, but a constraint added later meets the rows that
 * are already there.
 *
 * Regular expressions are absent on purpose. Their syntax differs between database systems, and taking
 * them would buy back the dependency this file exists to remove.
 */
export type PhisAddonTableConstraintDescriptor =
  | {
      kind: "range";
      name: string;
      column: string;
      min?: number;
      max?: number;
      exclusiveMin?: boolean;
      exclusiveMax?: boolean;
    }
  | { kind: "enumeration"; name: string; column: string; values: string[] }
  | { kind: "notEmpty"; name: string; column: string }
  | {
      kind: "columnComparison";
      name: string;
      left: string;
      operator: "<" | "<=" | ">" | ">=";
      right: string;
    }
  /** For the polymorphic row: exactly `nonNullCount` of `columns` is set. */
  | { kind: "nullCardinality"; name: string; columns: string[]; nonNullCount: number };

/**
 * What an index is for, said abstractly so Core can choose the structure.
 *
 * `ordered` is the ordinary one: equality, ranges, and the orderings a paged select runs under.
 * `text` is for substring search, names exactly one text column, and is what makes `contains` more than
 * a scan -- measured on 200,000 rows, 72 ms without it and 0.5 ms with. It cannot be unique, because it
 * indexes fragments rather than values.
 *
 * Absent means `ordered`: an index declared before this field existed had not forgotten it.
 */
export type PhisAddonIndexKind = "ordered" | "text";

export type PhisAddonIndexDescriptor = {
  name: string;
  kind?: PhisAddonIndexKind;
  columns: string[];
  /**
   * Unique, and read exactly as `unique` on a column: within the Site, on a Site-scoped table, with the
   * Site column prepended by Core.
   *
   * A non-unique index is only an access path and is left as it was written. Which order helps depends
   * on the query, and Core does not know it.
   */
  unique?: boolean;
};

/**
 * A named place on a row where a file belongs.
 *
 * The names are the Add-on's -- `logo`, `package`, `screenshots` -- and the set of them is closed, which
 * is what makes the rest possible. Core can only enforce a size and a type where it knows which slot is
 * being filled, and it can only tell an abandoned object from a live one where the vocabulary is finite.
 * An Add-on that needs no files declares none and gets no table.
 *
 * The object key is Core's, never the Add-on's. Two rows cannot be made to name the same object, a key
 * cannot be spelled that reaches outside the Add-on's prefix, and replacing a file writes a new key
 * rather than overwriting the old -- overwriting destroys the current file before the row that replaces
 * it is committed, and a new key leaves the old one behind for the sweep to collect.
 *
 * Requires `siteScoped`. An object lives in one Site's store, because that is where the Site's Storage
 * Profile points; a row shared across Sites has no store its file could belong to.
 */
export type PhisAddonAssetSlotDescriptor = {
  name: string;
  /**
   * `one` is a slot that holds the current file and forgets the previous one; `many` accumulates.
   *
   * Enforced on the finished file only. An upload replacing a `one` slot exists alongside the file it
   * will replace until it is complete, because the alternative is a row with nothing behind it for as
   * long as the transfer takes -- and a transfer that fails would have destroyed the file it never
   * managed to replace.
   */
  cardinality: "one" | "many";
  /** Refused before a byte is accepted, and not raisable by the Add-on that declared it. */
  maxBytes: number;
  /**
   * The exact types this slot takes, as full media types. Empty is not "anything", it is refused.
   *
   * Stated per slot rather than per Add-on because the answers differ within one package: a logo is a
   * handful of image types and a release artifact is one archive type, and a single list wide enough for
   * both permits an image where the archive goes.
   */
  contentTypes: string[];
  /**
   * Who may fetch the file once it is there. `public` when absent.
   *
   * Stated per slot for the same reason the types are, and the two cases really do differ: the logo on
   * a listing has to be readable by anyone who can see the listing, and the release artifact behind it
   * must not be. Declaring it is what stops a package from having to choose one answer for both.
   *
   * It is here rather than left to a later setting because an installed package would otherwise carry
   * whatever the default happened to be, and a file that was public once has been public.
   */
  delivery?: "public" | "authenticated" | "internal";
  /**
   * A column on the owning table that Core keeps the file's delivery path in.
   *
   * Without it, showing a row's picture means asking for its files -- one question per row, so a page
   * of fifty costs fifty. With it the path arrives with the row, in the statement that was being run
   * anyway, and a listing is one query again.
   *
   * The column is Core's: it is created from this declaration, written when a file is settled, rewritten
   * when a file replaces it, cleared when it is taken away, and refused as an assignment in every
   * declared query. An Add-on that could write it could point a row at somebody else's file.
   *
   * The path rather than the Media Asset id, because the path is what gets used and the id alone is not
   * enough to build one: a delivery path carries the cache revision, and reading that back would be the
   * join this exists to avoid.
   *
   * Only on a `one` slot. A slot that accumulates has no single path to mirror, and a column holding the
   * newest of several would be a fact nobody asked for.
   */
  mirrorColumn?: string;
  /**
   * What the actor must hold to put a file in this slot, take one out, or list what it holds -- the same
   * guard `requires` is on a declared query (any one condition, `PhisLevelRequirement`), refused loudly.
   * No Area: a slot serves whichever route reaches it.
   *
   * Listing a `public` slot is the exception: its files are fetched by anyone with the address, so
   * which files a row carries is no secret, and a visitor's catalogue may ask without a level. Putting
   * a file there or taking one out still needs it, and so does listing any other slot.
   *
   * On an owner- or group-scoped table it narrows: the row's own authority still has to agree. On a
   * table with neither, Core has no row to judge, so a slot there must state one, and the requirement is
   * then the whole authority -- which is what lets a category icon or a shop logo carry a file at all.
   */
  requires?: PhisLevelRequirement;
};

export type PhisAddonTableDescriptor = {
  name: string;
  /**
   * Core adds the Site column, its foreign key, and its cascade, puts the Site filter into every query
   * that reads this table, and prepends it to every uniqueness rule the table declares. The Add-on
   * neither writes the column nor is able to forget it.
   *
   * This is more than a reference column: it is the boundary a query is compiled against. A table that
   * merely wants to mention a Site uses a reference column instead.
   *
   * Required, and required as a word rather than as an absence. `false` is a real answer -- a category
   * list, a currency table, a set of country codes belong to the Add-on and to no Site -- but it is an
   * answer somebody has to give. Left optional, the unguarded table is what an author gets for saying
   * nothing, and every other boundary in this file works the other way round: Core supplies it and the
   * Add-on cannot forget it. Here it cannot supply it, so it insists on being told.
   */
  siteScoped: boolean;
  /**
   * Core adds the owner column and its foreign key, and answers whether a row belongs to the acting
   * user. The Add-on neither writes the column nor decides what "own" means, which is the point: the
   * rule that a person may edit and delete what they created is one rule, not one per package.
   *
   * The column is nullable and a deleted user leaves it null rather than taking the rows along. A row
   * without an owner therefore belongs to nobody, and no membership level reaches it through ownership.
   *
   * Requires `siteScoped`, for the reason a group does. Everywhere else Core weighs a person it weighs
   * them on a Site -- an authorization is read as a pair, and a disabled membership answers no. Ownership
   * without a Site is the one place that pair would come apart: the same account would reach a row from
   * a Site it was never admitted to, and the comparison that let it through looked at nothing but a user
   * id.
   *
   * This is authority, not history. A table that only wants to record who created a row uses an
   * ordinary `core.user` reference column, which grants nothing.
   */
  ownerScoped?: boolean;
  /**
   * Core adds the group column and binds it to the Site's group, which makes the group membership
   * levels applicable to this table. Requires `siteScoped`, because a group has no meaning without one.
   *
   * As with the Site, this is more than a reference column: it says the rows are group property and are
   * read through a membership level. A table that merely wants to mention a group uses a `core.group`
   * reference column instead.
   */
  groupScoped?: boolean;
  columns: PhisAddonColumnDescriptor[];
  primaryKey: string[];
  indexes?: PhisAddonIndexDescriptor[];
  constraints?: PhisAddonTableConstraintDescriptor[];
  /**
   * The files rows of this table may carry, which Core keeps in a table of its own beside this one.
   *
   * A child table rather than a column per slot, because the slots are the Add-on's to name and their
   * number is the Add-on's to choose -- and because a gallery is a slot with more than one file in it,
   * which no column can hold. The child cascades: removing a row removes the rows describing its files,
   * and the objects they named become collectable.
   */
  assets?: PhisAddonAssetSlotDescriptor[];
};

/**
 * The shape an Add-on's schema should have -- not the steps to reach it.
 *
 * `version` is the schema version the manifest reports, and Core compares this description against the
 * one it recorded to decide what to run.
 */
export type PhisAddonSchemaDescriptor = {
  descriptorVersion: typeof PHIS_ADDON_SCHEMA_DESCRIPTOR_VERSION;
  version: number;
  tables: PhisAddonTableDescriptor[];
};
