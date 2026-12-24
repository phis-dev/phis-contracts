# @phis/contracts

The agreements phis (`@phis/server`) keeps with what surrounds it: the site UI (`@phis/ui`), Sites, and
separately shipped Add-ons. Each lives under its own subpath, because they hold between different parties
and change at different moments.

> **Part of phis.** This package is one piece of a larger whole and does nothing on its own. A Phi
> installation is the server [`@phis/server`](https://github.com/phis-dev/phis-server), installed as the
> Debian package `phis` from `apt.phisys.com` (not from npm), plus Sites built on
> [`@phis/ui`](https://github.com/phis-dev/phis-ui), which brings this package along. Installation and
> documentation: [phis.dev](https://phis.dev). Install it directly only to build an Add-on or a Module
> against these contracts.

```
@phis/contracts/addon                what phis and a separately shipped Add-on promise each other
@phis/contracts/payments             the approved Payment consumer, Provider and merchant-profile types
@phis/contracts/billing              the Site's billing documents: archived, issued and numbered by Core, read by their person and staff
@phis/contracts/email-proof          confirming a visitor's e-mail address by a code Core mails (email-proof:v1)
@phis/contracts/billing-renderer     the Add-on that prints a billing document as PDF for Core (service kind)
@phis/contracts/taxes                a sale's tax through Core (taxes:v1), the tax service and the rate source an Add-on supplies
@phis/contracts/access               the authorization vocabulary phis and @phis/ui both evaluate
@phis/contracts/signals              the signal vocabulary and address grammar the UI declares in and phis validates
@phis/contracts/catalog              the Module categories an Add-on declares, the UI groups by and a market filters on
@phis/contracts/cms                  the CMS node identity both sides derive, and must derive alike
@phis/contracts/media                the Asset vocabularies both sides store, filter on and judge
@phis/contracts/module-media         the Media a package declares and what the import answers
@phis/contracts/member-token         a member's token: scopes, format, views and error codes
@phis/contracts/site-host            what Core, phis and phis-site agree on: build report, host files, the Module list
@phis/contracts/site-transfer        the Site export file, its reader and the pure edits made to it
@phis/contracts/http                 the request headers phis and the site UI must spell the same way
@phis/contracts/locale               the locale this software is authored in
@phis/contracts/logging              the structured log vocabulary a Site writes and phis reads back
@phis/contracts/search               the documents a Site writes of its Pages and the hits phis answers a query with
@phis/contracts/server-capabilities  the capability snapshot phis reports and the UI acts on
@phis/contracts/site-groups          the membership levels and the kind of a Site group, as both ends count them
@phis/contracts/levels               ladders: levels and duties, the conditions that ask for them, grants, Team grants, invitations
@phis/contracts/user-state           the shapes a Module may keep a person's decisions in, and the key grammar
@phis/contracts/packages             signed files (packages, manifests) and the package listing a source serves
@phis/contracts/site-identity        the Site's own key pair (site-identity:v1): its stable UUID, public key and the text Core signs
@phis/contracts/references           the Page reference grammar both sides derive and compare
@phis/contracts/resource-links       the links from a Phi record into an Add-on's own system
@phis/contracts/support              the Support ticket vocabulary
@phis/contracts/entitlements         who holds which product: subjects, entries, their standing, delivery and the capability; a bundle's holder holds its parts
@phis/contracts/products             the Site's product directory: products, states, the capability and the event
@phis/contracts/users                a person of the Site for Add-ons: fields by role, the Site's address book, the user events
@phis/contracts/identity-provider    a login provider an Add-on supplies (service kind, no Core delivery yet)
@phis/contracts/threads              the thread vocabulary
@phis/contracts/notices              notices: Threads from Core and Add-ons to the Site's staff, the manifest topics and notices:v1
@phis/contracts/conditions           the runtime condition descriptors and the sources they read, the Page's record among them
@phis/contracts/controls             the Control descriptors
@phis/contracts/forms                the Form descriptors and their parsers
@phis/contracts/layout               the layout vocabulary
@phis/contracts/timeline             the timeline entries
```

## Unreleased

Breaking: payments, taxes, `assets:v1 usage`, `cdn-publish:v1` and the Site transfer file change shape.

- **Subscriptions that cannot be charged** (`/payments`): `PhisPaymentDunningPolicy.unavailableDays` (required,
  0 to 30) is what Core adds to an open period's `graceEndsAt` when an attempt could not be made at all;
  `PhisPaymentSubscriptionFlag.ChargeUnavailable`. On a `charge`, only `customer_action_required`,
  `stored_method_unavailable` and `payment_declined` count as an attempt.
- **`recover` is told `submittedAt`**, by payment and tax Providers alike;
  `PHIS_PAYMENT_RECOVERY_ABSENCE_SECONDS` (600) is how old a command must be before its absence means it never
  arrived.
- **Disputes**: `PhisPaymentDisputeState`, `PhisPaymentProviderObservation.dispute?`, `PhisPaymentFlag.Disputed`
  and `DisputeLost`, and a required `kind` (`PhisPaymentSettlementKind`) on every settlement record.
- **Refunds**: `succeeded` may turn `failed` later; `PhisPaymentRefund` gains `succeededAt`, `replacesId` and
  `idempotencyKey`, `refund` takes `replaces?`, and `listRefunds` lists a payment's refunds. `recordRefund`
  records money the merchant paid back himself, and `PhisPaymentRefund.recorded` tells such a refund apart.
- **Zero and unknown**: `captured` with `capturedMinor` "0" where a customer's code covered everything;
  `receive` answers `ignored` for a payment Core does not have.
- **`PhisPaymentDiscount.lines?`**: the lines a discount reduces.
- **Taking a reversal back** (`/taxes`): `reinstate` and `PhisTaxTransaction.kind` `reinstatement`.
- **`resumeUploadPlan`** takes `partNumbers?` (`/media-storage`): sign only these parts.
- **`products:v1 search`** with `PhisProductSearchInput`, `PhisProductSearchResult` and
  `PHIS_PRODUCT_SEARCH_MAX`, `_QUERY_MAX`, `_WORDS_MAX`. The module product outcome and row types moved here.
- **Member tokens** (`/member-token`) and the headers `PHIS_MEMBER_TOKEN_HEADER`,
  `PHIS_TRANSPORT_ADDRESS_HEADER` and `PHIS_RELAY_TOKEN_HEADER` (`/http`), with what the account's, the Admin's
  and the token's own routes take, answer and refuse.
- **The Site host** (`/site-host`): build report, module usage, host files, the Site's file names and Module list,
  each with a strict reader.
- **Site transfer** (`/site-transfer`) and **module media** (`/module-media`), moved here from Core so
  `phis-site` can read them. A transfer file names its Module packages by `{ name, version }`, no longer by
  `spec`; older files are refused. `pickPhisSiteTransferScopes` cuts a file down to named things;
  a Module Page the Site has overridden is `pages:<area>@<module id>#<preset key>`. The bodies and answers of the
  Site's export, import, revert and translation exchange routes are here too, and
  `PHIS_SITE_IMPORT_PART_ROUTES` says which import route takes which part. An import plan prints the names
  `pickPhisSiteTransferScopes` takes (`structure:<area>`, `pages:...`; before `area:` and `page:`), and `null` for
  what has none. A content entry says `withdrawn: true` where the source's Publisher took the text off the live
  Site (beside `published: false`, else left out), so the target keeps it off.
- **Add-on requests** (`/addon`): `PhisSiteAddonRequestFlag`, `PhisSiteAddonRequestView`,
  `PHIS_SITE_ADDON_REQUEST_NOTE_MAX`, `PhisSiteAddonRequestInput`; and running an Add-on's commands as oneself:
  `PhisSiteAddonCommandView`, `PhisSiteAddonCommandInput`, `PhisSiteAddonCommandAnswer`.
- **`assets:v1 usage().availableBytes`** (required for an implementation or test double): room for one more file
  under the Space's quota and the operator's limit on the Site's whole media library, `null` where neither is
  set. `quotaBytes - (bytes + reservedBytes)` is no longer that figure. `quota-exceeded` of `cdn-publish:v1`
  also stands for the Site's limit.
- **`cdn-publish:v1 withdraw`** (required for an implementation or test double): an Add-on withdraws a file it
  published itself and Core deletes its bytes; the key stays taken.
- **Invitations into a Company or Project** (`/levels`): `PhiTeamInvitation*`, `readPhiTeamInvitationInput` and
  `PHI_TEAM_INVITATION_EMAIL_MAX` are now `PhiGroupInvitation*`, `readPhiGroupInvitationInput` and
  `PHI_GROUP_INVITATION_EMAIL_MAX`; the shapes are unchanged and stand for every group whose members the Site
  writes. Into a Company or Project, accepting makes a member at once and never an account.
- An `internal` route is reached by any visitor through the Site and authorizes its caller itself; the comments
  said otherwise. Nothing changes in behaviour.
- **`email-proof:v1`** (`/email-proof`, re-exported from `/addon`; additive): having a visitor confirm an e-mail
  address by a six-digit code Core mails. `PHIS_CORE_CAPABILITIES.emailProof`,
  `PhisAddonCapabilities.emailProof` (`PhisEmailProofCapabilityV1`: `send`, `confirm`, `check`), the manifest's
  `emailProofs` (`PhisAddonEmailProofDescriptor`, read by `readPhisAddonEmailProofs`; stated exactly with the
  capability) and `PhisEmailProofError`. A `mailLine` is one line without a `%` placeholder and holds nothing a
  mail program reads as a link (`://`, `www.`, `@`, a domain name, an IPv4 address or a `mailto:`-like scheme):
  `readPhisAddonEmailProofs` refuses it, so an Add-on's build check says what installing it would.
  `phisMailLineReadsAsLink` is that test, which Core also asks of a translation before it sends one.

## 0.15.0

Breaking, hence 0.15: a closed enum grows, and a setting without a default no longer blocks `ready`.

- **Notices** (`/notices`, re-exported from `/addon`): telling a Site's own staff that something needs a
  person, one Thread per sender, topic and key. `PhisNoticeSeverity` (Info 0, Warning 1, Error 2; a manifest
  names them `PHIS_NOTICE_SEVERITIES`), `PhisNoticeFlag.Resolved`, `PhisNoticeState`, and the capability
  `PhisNoticesCapabilityV1` (`raise`, `resolve`, `listOpen`) as `notices:v1` (`PHIS_CORE_CAPABILITIES.notices`,
  `PhisAddonCapabilities.notices`). The manifest declares its topics in `notices` (`PhisAddonNoticeDescriptor`:
  name, severity, audience, subject, lines, resolved, parameters `text` | `path`); the audience is on the
  Add-on's own ladder only -- `{ level }` it offers, `{ duty }` it declares, or `"admins"` (`PHIS_NOTICE_AUDIENCE_ADMINS`) -- and the
  call names nobody. `readPhisAddonNotices(value, ladder)` reads them strictly: at most
  `PHIS_ADDON_NOTICES_MAX` (32) topics, every parameter a line names declared, `%n` matching, 1 to 20 lines
  each in `lines` and `resolved`. `validatePhisAddonManifestAccess` runs it against the manifest's own ladder
  and requires `notices:v1` and `sourceLocale` beside a non-empty `notices`. Limits Core enforces at `raise`:
  `PHIS_NOTICES_OPEN_MAX`, `PHIS_NOTICE_KEYS_PER_TOPIC_MAX`, `PHIS_NOTICE_PARAM_MAX_LENGTH`; key pattern
  `PHIS_NOTICE_KEY_PATTERN`.
- **`PhisThreadKind.Notice` = 5** (breaking: a closed enum; an exhaustive switch over `PhisThreadKind` needs the
  case). Always offered, no participants, no `PhisSiteThreadKindFlag` and not declarable; `threads:v1` never
  reaches one. `PhisThreadSummary.notice?` (`PhisThreadNotice`: providerId, topic, key, severity, flags,
  occurrences, firstRaisedAt, lastRaisedAt, resolvedAt) is present exactly for that kind.
- **`PhisAddonSettingDescriptor.required?`** (breaking in meaning): only a setting stating `required: true`
  keeps the Add-on from being ready on a Site while it has neither a stored value nor a `default`. A setting
  without a default used to block `ready`; it is now optional unless it says `required`.
  `PhisAddonSettingView.required` is the descriptor's `required`. An Add-on whose settings must be answered
  states `required: true` on them.
- `user.removed` (`PHIS_ADDON_EVENTS.userRemoved`, `PhisUserRemovedEventFacts` in `/users`, member of
  `PhisCoreEventId` and `PhisAddonEventFacts`, not a thread event): a person is gone from the Site, `scope`
  `account` or `site`. Delivered per Site to enabled Add-ons that declare a handler and require `users:v1`
  or `entitlements:v1`. Additive; an Add-on declaring the handler needs a Core that emits it, since an
  older Core's manifest check refuses an event it does not know.
- **`support:v1` `announceDelivery`** (breaking for an implementation or test double: a required method and a
  required field). `PhisSupportTicket.resolutionToken` (opaque, new at each resolution, null unless
  `Resolved`) and `announceDelivery({ ticketId, expectedResolution, message, externalRef })` answering
  `PhisSupportDeliveryAnnouncement` (`"announced" | "alreadyDelivered" | "resolutionChanged"`): the release
  reply and the start of the requester window in one transaction, deduplicated by `externalRef`.
- **`PhisBillingDocument.customerNumber`** (`string | null`; breaking for code that builds documents, such as a
  test's fake Core): the buyer's customer number as printed (`<PREFIX>-0001234`, the Site's prefix and the
  person's account id), set by Core at issue and never changed. An invoice carries its subject's, a credit
  note and a reminder the one of their invoice; `null` for a guest's purchase, a Site without a prefix, a
  receipt, a confirmation and a Provider's document. Never part of `PhisBillingDocumentIssueInput`: an input
  naming it is refused. `PhisBillingRenderDocument` carries it, and a renderer prints it with the buyer's
  address where it is not `null`.
- **`users:v1` field `customerNumber`** (`PHIS_USER_FIELDS` grows, its bit is 16;
  `PhisUserDescription.customerNumber?: string | null`): the person's customer number on the Site, the same
  Core prints on billing documents; `null` where the Site has no prefix. A field like the others -- listed in
  the manifest, granted for `background`, written to the access log, read by the roads that read `name` --
  because it reveals the account id, by which an Add-on could recognise a person across the Sites of a Core.
- **`billing:v1` `retention?()`** answering `PhisBillingRetention` (`{ years }`); optional until Core offers it
  (January 2027). The retention rule has one time base, the Site's time zone: the start of 1 January after
  the calendar year of `issuedAt` there, plus `years`; an Add-on computes it the same way with its
  context's `site.timeZone`.
- **`PHIS_THREAD_LOCKED_ERROR_CODE`** (`"thread_locked"`): Core's Site routes refuse a message to a locked
  thread with 409 and this code.
- **Group rules in `entitlements:v1`** (breaking for an implementation or test double): `PhisEntitlement.origin`
  (`PhisEntitlementOrigin`: `{ kind: "source" }` or `{ kind: "group", groupId }`), `PhisEntitlementGroupRule`
  and the methods `groupRules`, `setGroupRule`, `removeGroupRule`. Members of a group -- directly or through
  nested groups -- hold the rule's product while they are members; Core writes and revokes those entries
  (origin `group`), and leaving takes back only them. An Add-on sets rules on its own groups, for products
  it may grant.
- **Hook redelivery** (`PhisAddonHookVerificationDescriptor.deliveryRetry?`, `PHIS_ADDON_HOOK_DELIVERY_RETRIES`:
  `"onFailure"`): a verified hook with `deliveryIdHeader` may opt in to having a delivery its handler did not
  complete accepted again -- claim bound to Site, hook and body digest, a lease and completion token per
  attempt, 2xx and permanent refusals complete, throws and 408/429/5xx release, a timeout settles nothing (the
  handler settles its attempt when it ends; the lease only guards against a dead process), a running attempt
  answers 409. Absent: unchanged. `validatePhisAddonManifestAccess` refuses any other value and one without
  `deliveryIdHeader`.
- **`eventDelivery?`** in the manifest (`PhisAddonEventDeliveryDescriptor`: `stallAfterMinutes`, a whole number
  `PHIS_ADDON_EVENTS_STALL_MINUTES_MIN` 10 to `PHIS_ADDON_EVENTS_STALL_MINUTES_MAX` 1440; absent
  `PHIS_ADDON_EVENTS_STALL_MINUTES_DEFAULT` 30): how long this Add-on's oldest owed event may wait before Core
  raises `addon-events-stalled`; the operator may override it per Site in Core's configuration.
  `readPhisAddonEventDelivery` reads it strictly; `validatePhisAddonManifestAccess` runs it and refuses it
  without `eventHandlers`.
- **Button fields in a Form** (`/forms`, additive; owner 2026-12-15): Core's button field
  (`PHI_FORM_BUTTON_FIELD_PROVIDER_KEY`, `@phis/ui/modules/core/form-field/button`) stands among the fields
  and carries `button: PhiFormButtonDescriptor` (`{ kind, value? }`, kinds
  `PHI_FORM_BUTTON_KINDS`: `signal` | `submit`), after HTML's `<button name value>`. A `signal` button sends
  the Form's `command` output with its word (`phiFormButtonCommand`: `key`, or `key=value`,
  `PHI_FORM_BUTTON_COMMAND_SEPARATOR`) and does nothing to the Form; a `submit` button submits it, and only
  the pressed one adds `{ [key]: value }` to the submitted values (`phiFormButtonAnswer`), so a handler reads
  it as a field of the body. `parsePhiFormDescriptor` requires `button` on that field type and refuses it on
  any other, requires `controlLabel` (the words) and a non-empty `value` on a `submit` button, refuses every
  part of a value beside it (`initialValue`, `defaultValue`, `validation`, `derive`, options, `keys`,
  `fields`, `placeholder`, `whenEmpty`, `readOnly`, `translatable`, ...), a button in a list's entries, a
  `=` in a button's key, two buttons with the same key and value, and a key shared with any field that is no
  button; buttons may share a key among themselves. `isPhiFormButtonField` and `PhiFormButtonFieldDescriptor`
  name such a field.
- Doc only (`/users`): what becomes of a removed person's addresses (`PhisSiteAddressFlags.Removed`,
  `PhisSiteAddress`): deleted at once unless a billing document within its retention or a share names
  them, otherwise `Removed` until nothing does; a guest's address is deleted after 30 days on the same
  condition. `describe` answers a removed person's subject alone.

## 0.14.0

Two features whose contract side is complete here; Core and the Add-ons build against it in patches.
The secret instance methods of `secrets:v1` and `cdn:v1.grantCounts` are required members: an
implementation or test double of either capability supplies them. Everything else added is optional.

**Secret instances** (`secrets:v1`). Operator-managed credentials created at run time, per Site, in Core's
own form -- the Add-on never sees the plaintext and keeps only an opaque id.

- Manifest (`/addon`): `secretKinds` (`PhisAddonSecretKind`: key, label, description, 1 to 8 fields, flags
  `ManagerMayManage` / `Shareable`; a field has `name`, `label`, `flags` `Optional` / `Multiline` / `Public`
  and `maxLength`, 4096 by default, 16384 at most) and `secretUses` (`{ from, kind }`, the consumer's half of
  sharing). `readPhisAddonSecretKinds` and `readPhisAddonSecretUses` read them strictly:
  unique keys, field names unique ignoring case, at least one non-Public field. `validatePhisAddonManifestAccess`
  adds: declaring either needs `secrets:v1`, a `secrets` name may not start with `i.`, and
  `ManagerMayManage` needs the Manager level on the Add-on's ladder.
- Capability (`/capabilities`): `readInstance`, `listInstances`, `bindInstance`, `releaseInstance` beside
  `read` (required members), with `PhisSecretInstanceRef`, `PhisSecretInstanceInfo` (carries `publicFields`, never a secret),
  `PhisSecretInstanceRead` (`active` / `withdrawn` / `missing`), `PhisSecretInstanceError` and
  `isPhisSecretInstanceError` (`invalid`, `forbidden`, `unreadable`, `not_found`, `conflict`),
  `phisSecretInstanceFieldName` (`i.<uuid32>.<field>`), and the admin shapes
  (`PhisSecretInstanceCreateRequest`, `...ReplaceRequest`, `...ListV1`, `PhisSecretKindListV1`,
  `PhisSecretInstanceGrantV1`).
- Event (`/core`): `secret-instance.changed` (`PHIS_ADDON_EVENTS.secretInstanceChanged`,
  `PhisSecretInstanceChangedEventFacts`), Core's own and bare-named like `user.changed`.
- Core's side: every secret row is encrypted with its full reference as AAD; `phis secret rotate-key` and
  `reencrypt` move existing rows (server design, not a contract).

**Paid downloads** (`/cdn`, `cdn-deliver:v1`).

- `PhisCdnFileFlag.Private` is now set by Core; `PhisCdnFileV1.requires` (1 to `PHIS_CDN_REQUIRES_MAX` = 20
  products, any-of) and an empty `url` for a Private file. Reads hide Private files unless asked
  (`PhisCdnQueryFlag.IncludePrivate`, which needs the manifest's `cdn.private`); `grantCounts` reads Core's
  mint counts. Publishing (`import`, `put`, upload init) takes `flags` and `requires`; new refusals
  `private-not-configured`, `requires-invalid`, `link-not-private`. The admin file carries `accessFlags`
  beside `flags` and `requires`; the list takes `access`, reports `privateProfileKey` and
  `PhisCdnAdminFlags.SignsAddresses`; `PhisCdnAccessUpdateV1` changes `requires` of a Private file.
  `PhisCdnAccessFlag.PublishedWithinPaidPeriod` is reserved: Core refuses every access flag until it builds
  the rule.
- `cdn-deliver:v1` (`PhisCdnDeliverCapabilityV1`, `PHIS_CORE_CAPABILITIES.cdnDeliver`, capability field
  `cdnDeliver`): `mint` checks the entitlement in Core and answers a signed address (`PhisCdnSignedAddressV1`)
  or a refusal (`PhisCdnMintRefusalV1`, `not-entitled` carries `requires`). `PhisCdnMintFlag.Resume` logs a
  continuation without counting it. The address scheme is stated (`PHIS_CDN_SIGNED_PATH_PREFIX`,
  `PHIS_CDN_SIGNED_PARAMS`, `phisCdnSignedPayload`); lifetime 60 to 3600 seconds, 300 by default.
  `PhisCdnError` / `isPhisCdnError` read the thrown refusals (`invalid_input`, `forbidden`).
- Manifest `cdn` (`PhisAddonCdnDescriptor`, `readPhisAddonCdnDescriptor`): `private: { reason }` and
  `deliver: { onBehalf: { reason } }`, shown at install; `private` needs `cdn:v1`, `deliver` needs
  `cdn-deliver:v1`.
- `cdn-deliver:v1` is named here before the server release that delivers it, as `cdn-publish:v1` was: an
  Add-on requiring it is refused at install by a Core that does not deliver it yet.

## 0.13.1

A patch: no type, export or interface version changes. Layout behaviour of the Form half placements
(`@phis/contracts/forms`) now follows the Form rule -- compact stacks, medium is one column with the label
beside its control, wide has two columns where a form places halves, spacious three only where a form
asks for thirds:

- `PHI_FORM_SIDE_START_HALF` / `PHI_FORM_SIDE_END_HALF`: `compact` label and control 1-25 (stacked; was
  label 1-7 beside control 7-25); `medium` label 1-11, control 11-25 across the whole row, the ranges
  `PHI_FORM_DEFAULT_LAYOUT` gives every one-column field there (was already a half: 1-5 / 5-13 and
  13-17 / 17-25). `wide` and `spacious` unchanged.
- `PHI_FORM_ROW_END_HALF` and `PHI_FORM_STACKED_END_HALF`: `medium` 1-25 (was 13-25); a half from `wide`
  on as before.
- `phiFormFlowHalfColumns` reads a field's own placement at `wide` (was `medium`) to decide whether it
  takes the whole row, so a stated half still pairs with its neighbour.

A Form placed with these constants now has two columns from `wide` (610px of Form) instead of `medium`
(377px). Add-ons that worked around the old ranges with their own `medium` placements can use the
constants again.

## 0.13.0

A minor release because it breaks existing Add-on manifests: `name` is required and `levels` decide
whether an Add-on has a ladder at all. No interface version changes (all stay at 1):

- `billing:v1` `terms()` returns `PhisBillingTerms` (`{ dueDays }`, the Site's payment term for invoices,
  0 to `PHIS_BILLING_DUE_DAYS_MAX` = 90). Issuers compute `content.payment.dueAt` and `collection.dueDays`
  from it unless a person changed the term for one draft. `readPhisBillingTerms` reads the answer strictly.
  A Core or a fake Core implementing `PhisBillingCapabilityV1` must add `terms()`.
- `PhisAddonManifestV1.name` (required, no fallback): the Add-on's display name in its `sourceLocale`,
  trimmed, 1 to `PHIS_ADDON_NAME_MAX_LENGTH` (64) characters; shown wherever people pick or see the Add-on
  (the grants "Role" column), not an identifier. `readPhisAddonName` checks it and reports a missing
  name as an issue (`name: is required`); `validatePhisAddonManifestAccess` includes it, and Core refuses to
  install a manifest without it. Manifests without a `name` are no longer valid.
- Add-on settings on Core's Site route: `GET /api/site/addons/{scope}/{name}/settings` answers
  `PhisAddonSettingsResponse` (`{ settings: PhisAddonSettingView[] }`; a view is the declared descriptor
  plus `value`, the stored value, else the declared default, else `null`, and `required`, a setting without
  a default that keeps the Add-on from being ready until answered). `PUT` takes `PhisAddonSettingsUpdate`,
  a flat body of one key per setting (`Record<string, string | number | boolean | null>`): a partial update,
  names not in it stay as they are, `null` clears a setting so the declared default applies again.
- `PhiLadderStanding.inactiveReason` (`PhiLadderInactiveReason | null`): why a person's grants on a ladder
  do not count as granted. `"staff"`: not Staff on the Site (no Core role, own or a Team's, or a disabled
  membership); `"role"`: without the Area role the ladder needs; `"level"`: granted a level the ladder no
  longer offers, which counts as a lower one. `null` where the grants count.

Breaking for Add-ons that ask for levels without declaring them:

- `PhisAddonManifestV1.levels` (optional): the levels the Add-on's ladder offers, as `PhisLadderLevels`
  flags -- each level by the bit it adds to the one below (Member 1, Author 2, Editor 4, Manager 8), so
  Member, Editor and Manager is 13 and all four 15. Member is in every declared set (`readPhisAddonLevels`
  refuses a set without it, and anything but a whole number 1 to 15). **Absent is no ladder**: the Add-on
  asks for no level, declares no `duties` (`duties` without `levels` is refused), nobody is granted
  anything on it and it does not appear where levels are granted. `validatePhisAddonManifestAccess` also
  refuses a condition (`requires`, `alsoAllowedBy`, `groupWriter.requires`, a slot's `requires`) asking
  for a level the ladder does not offer. A manifest that asks for levels without declaring `levels` is now
  refused; every first-party Add-on that asks for levels declares them (Shop 13, Licenses 13, Products 5,
  Marketplace 9, Releases 9).
- `PhisAddonManifestV1.levelDescriptions` (required where `levels` is declared): one short sentence per
  offered level saying what it lets a person do in this Add-on, keyed by level name
  (`{ member?, author?, editor?, manager? }`). It holds exactly the offered levels, Member included, each
  text non-empty and at most 500 characters (a duty description's limit); without `levels`, a level the
  ladder does not offer or an unknown key it is refused (`readPhisAddonLevelDescriptions`). The texts are in
  `sourceLocale`, which a manifest declaring `levels` must now state; Core translates them for the reader and
  answers them as `levelDescriptions` of `GET /api/site/grants`.
- `PhisKnownLadders` maps a ladder key to `PhisKnownLadder` (`{ levels, duties }`) instead of a set of duty
  bits; `phisAddonKnownLadders(manifest)` builds an Add-on's own entry (empty without `levels`).
- `isPhisLadderLevelOffered`, `phisEffectiveLadderLevel` (a stored level counts as the highest offered
  level not above it, so a grant of a level the ladder stopped offering keeps the ones below),
  `phisOfferedLadderLevels`, `phisLadderLevelFlag`, `PHIS_LADDER_LEVELS_ALL`. `readPhiLadderGrant` and
  `readPhiTeamGrants` stay shape readers: whether a ladder offers a level is the granting side's decision
  (Core answers `409 level_not_offered`).

Narrowing:

- `PHI_TEAM_GRANTABLE_ROLE_MASK` excludes Staff as well as Admin and Maintainer. Every member of a Team is
  Staff already (joining one makes the account Staff), so a Team carrying Staff said nothing.
  `readPhiTeamGrants` refuses `coreRoleFlags` with the Staff bit ("a Team never carries Admin, Maintainer
  or Staff"), so a Team save with it is refused. A Team stored with the bit before this needs it cleared.

## Before the v1 release, interface versions stay at 1

`PHIS_SERVICE_INTERFACE_VERSIONS` and `PHIS_SERVICE_INTERFACE_DIGESTS` in `@phis/contracts/addon` are not
raised while phis is pre-v1, however much an interface changes. The mechanism they drive is real and
deliberate -- Core refuses an Add-on whose recorded manifest names a digest this release does not offer --
and that is exactly why raising a version now is the wrong move: there is no released Add-on to protect, so
it buys no compatibility, and it takes the installation down. The recorded manifest in
`config/phis-addons.json` stops matching, the capability snapshot refuses the desired state, and every
request that resolves a viewer answers 500 until each installed Add-on has been rebundled and upgraded.

An interface that changes before v1 is simply the interface. Both sides are rebuilt from one tree, and the
version is raised once, when there is something in the field that a wrong assumption would break.

There is deliberately no root export. A package you can import from the top invites everything two of
our packages happen to share; a subpath makes you say which agreement you mean.

```sh
npm install @phis/contracts
```

## `/addon`

The types and constants an Add-on declares or implements. Types and constants only: no runtime code, no
`server-only`, no React, no Next.

An Add-on is compiled to a single ESM artifact and installed into a running phis through the `phis` CLI;
it is never built into the server. This subpath is the shared Add-on entrypoint it compiles against, and it must
not depend on phis itself. For an Add-on author it is a build-time dependency: everything it exports is
erased at compile time apart from a handful of constants.

What it covers:

- **Who may do what** -- a `site-user` route and every command name their Area (`area`, a key of
  `PHI_CMS_AREAS`) and what they ask of the person (`requires`, `PhisLevelRequirement`: any one of
  `{ ladder, minLevel }` or `{ ladder, duty }`). Entering the Area is the Core roles' business; a route in
  `public` or `app` asks for no level, one in a staff Area at least Member. Queries (`requires`,
  `alsoAllowedBy`, an insert's `ownerDuty` beside `ownerParameter`), slots (`requires`) and the
  `groupWriter` (`requires`) carry the condition without an Area. Every Add-on has a ladder keyed by its
  `addonId` with the levels Member, Author, Editor, Manager, and declares at most five `duties` on fixed
  bits 0 to 4 (`PhisAddonDutyDescriptor`, labels in its `sourceLocale`). The Admin holds every level and
  duty, a Manager every duty of their ladder. `levels:v1` (`PhisLevelsCapabilityV1`) answers `level()`,
  `hasDuty()` and `duties()` for the handler's finer rules. `validatePhisAddonManifestAccess` checks all of
  it and refuses the vocabulary before ladders (`roles`, `requiresRole`, `alsoAllowedByRole`, `ownerRole`,
  `groupWriter.allowedBy`, `auth: "site-admin"`) by name. `/levels` is re-exported here.
- **Manifest** -- `PhisAddonManifestV1`: identity, version, required Core capabilities, the routes an
  Add-on claims, the services it provides, the jobs it runs and the events it listens to or emits.
- **Jobs and events** -- a job carries a `PhisAddonJobSchedule` (`every` one of
  `PHIS_ADDON_JOB_INTERVALS`, five minutes at the shortest, with `at` and `weekday` for the daily and
  weekly steps) that Core keeps: each moment of a schedule is run by exactly one instance. An event an
  Add-on emits is a `PhisAddonEmittedEventId`, its own id in front (`@scope/name:what.happened`),
  declared under `emits` and sent through the `events` capability (`PhisEventsCapabilityV1`); a listener
  receives a `PhisAddonEmittedEventSubject` with emitter, time, hop count, dedupe key and facts. Core's
  own events keep their bare names. `PHIS_ADDON_EVENT_MAX_HOPS` bounds a chain of handlers emitting.
- **Runtime** -- `PhisAddonRuntimeV1`, `PhisAddonHandler`, `PhisAddonRequestContext`. The artifact
  exports it under the name `phisAddon` (`PhisAddonRuntimeModuleV1`). The request context carries
  `client` (`PhisAddonClient`), the visitor's address (counted through the trusted proxies), User-Agent,
  platform and languages as Core verified them, limited to the fields the manifest asks for in
  `requestContext` (`PHIS_CLIENT_FIELDS`); `null` where no client address was verified. An Add-on never reads
  forwarding or client headers, which Core removes from `headers`. Core stores none of it. A handler answers any `Response` -- XML for an
  update feed, a stream, a redirect -- with its own caching headers; Core only adds `x-request-id`.
- **Settings** -- `PhisAddonManifestV1.settings` declares what an operator may configure
  (`PhisAddonSettingDescriptor`: `name`, `type`, `description`, `default`, `required`). A setting is optional
  unless it states `required: true`; only then does a missing value (nothing stored, no `default`) keep the
  Add-on from being ready on the Site.
- **Notices** -- `PhisAddonManifestV1.notices` declares the topics an Add-on may tell its own staff about
  through `notices:v1` (`/notices`), each with its words and its audience on the Add-on's own ladder;
  `readPhisAddonNotices` checks them, `validatePhisAddonManifestAccess` includes it.
- **Secrets** -- `PhisAddonManifestV1.secrets` declares every secret the Add-on reads
  (`PhisAddonSecretDescriptor`: `name`, `scope` `site` or `addon`, `description`, `flags` with
  `PhisAddonSecretFlag.Required`, or `Generated`: Core creates a random value, 32 bytes as 64 hex characters, where none is stored, never shows it and never overwrites a stored one); `secrets.read` refuses a name and scope not declared, and a hook's
  `verification.secret` names one of them.
  `secretKinds` and `secretUses` add instances created at run time (see 0.14.0): a name starting with `i.`
  is refused in `secrets`.
- **Schema** -- `PhisAddonSchemaDescriptor` and its column, index and constraint descriptors. Tables are
  declared, not migrated by hand; phis applies them. A column points at Core through
  `PHIS_ADDON_CORE_REFERENCES` (`core.site`, `core.user`, `core.group`, `core.mediaAsset`); a `core.group`
  or `core.mediaAsset` column needs a `siteScoped` table and keeps either delete rule, `setNull` clearing
  that column alone.
- **Service kinds** -- the Core-owned kinds an Add-on may supply an implementation of: Media Storage
  (`PhisMediaStorageAdapter`, upload plans, object I/O), Directory, Payments, Translation, Support
  Forwarding and Media Source (`/media-source`: `PhisMediaSourceAdapterV1` lists what an archive offers
  and hands over the bytes of what somebody chose; Core imports them into the Site's library, and the
  same list contract is what a Module's source answers in the browser), and Identity Provider
  (`/identity-provider`: `PhisIdentityProviderAdapterV1` builds the address a browser is sent to and turns
  the callback into an issuer, subject and e-mail; Core keeps the transaction, accounts and sessions, and
  namespaces the issuer as `addon:<provider key>:<issuer>`). The Identity Provider kind is a contract
  without a Core delivery yet: an installed implementation signs nobody in until the server builds it.
  Taxes (`/taxes`: `PhisTaxProviderV1` computes, records and reverses for `taxes:v1`) and Tax Rates
  (`/taxes`: `PhisTaxRateSourceV1` states the countries and categories it covers, reports rates and offers
  presets for the rate table Core keeps) are two kinds, which one Add-on may both supply. Billing Renderer
  (`/billing-renderer`: `PhisBillingRendererV1` prints an issued billing document as PDF for Core) is
  selected per Site by the operator. `PHIS_SERVICE_KINDS` names them
  and `PHIS_SERVICE_INTERFACE_DIGESTS` holds the digest of each kind's current interface; Core refuses an
  Add-on built against a different digest at install.
- **Files on a row** -- `PhisAssetsCapabilityV1` (`assets:v1`). A client's file goes through `begin` and
  `finalize`; bytes the Add-on holds itself (a package's pictures, a job's output) go through `put` in one
  call, under the Add-on's own authority with or without an actor, into a slot of its own row, at most
  `PHIS_ASSET_PUT_MAX_BYTES` and within the slot's and the Site's ceilings. The same bytes in the same slot
  of the same row answer with the file already there; the same bytes anywhere else in the Add-on's Space
  are refused, as `finalize` refuses them. `usage` answers what the Add-on's files take up and, as
  `availableBytes`, the room for one more: bytes only, without variants, subsets and staging copies.
- **Signed downloads** -- `storage:v1` and `assets:v1` `signedDownloadUrl` answer a time-limited address
  (`PhisSignedDownload`, `PHIS_SIGNED_DOWNLOAD_MIN_SECONDS`..`PHIS_SIGNED_DOWNLOAD_MAX_SECONDS`) the Site's
  storage serves one private object from, so a gated download route checks the entitlement and redirects
  instead of streaming through Core; `null` where the storage cannot presign
  (`PhisMediaStorageProbeFlag.PresignedGet`, `PhisMediaStorageAdapter.createDownloadUrl`).
- **CDN** -- `cdn:v1` (`PhisCdnCapabilityV1`) reads the Site's CDN catalogue: every file offered under
  the Site's name as `PhisCdnFileV1`, with `storage` (`cdn`, copied into the bucket, or `link`, kept at
  its source), `os` and `arch` (`PhisCdnFileOs`, `PhisCdnFileArch` bits, 0 for not stated). `files`
  answers at most 500; `filesPage` reads the whole catalogue by cursor. Everything listed is public
  unless the caller asks for Private files (`PhisCdnQueryFlag.IncludePrivate`, declared in the manifest's
  `cdn`); a Private file has `requires` and no plain `url`, and `cdn-deliver:v1` mints its signed address
  (see 0.14.0).
  `cdn-publish:v1` (`PhisCdnPublishCapabilityV1`, a grant of its own) puts a file in and takes the Add-on's own
  back (`withdraw`, bytes included, for good): `import` hands Core
  an https address, a size and a SHA-256, and Core fetches, checks and uploads the bytes itself; `link`
  records the same fields without bytes moving; `put` stores bytes the Add-on generated itself (a signed
  manifest, a feed snapshot; at most `PHIS_CDN_PUT_MAX_BYTES`, 16 MiB, and the Site's largest object), Core
  computing the SHA-256. These three are idempotent per key and SHA-256 and answer a
  refusal rather than throwing for what the caller could not know (`PhisCdnImportRefusalV1`, among them
  `name-not-yours`, `key-taken`, `host-not-allowed`, `too-large` past the Site's largest object and
  `quota-exceeded` past its Space's quota or the operator's limit on its media library). A key is `<name>/<version>/<file>`: name and file name hold
  `PHIS_CDN_KEY_SEGMENT_PATTERN` (a `~` anywhere but first), the version `PHIS_CDN_KEY_VERSION_PATTERN`
  (also a `:`, for an epoch), and no segment a `/`. The CDN page's routes answer the `PhisCdnAdmin*`,
  `PhisCdnUpload*`, `PhisCdnCheckReportV1` and `PhisCdnAdopt*` types.
- **Media library** -- `PhisMediaCapabilityV1` (`media:v1`) reads Assets of the Site's library by id, at
  most `PHIS_MEDIA_GET_MAX_IDS`, with `flags` (`PhisMediaAssetV1Flag.Servable`) and `path` and what a media tile draws (`name`, `title`,
  `alt`, `thumbnailPath`, `previewPath`, `blurDataUrl`); `PhisMediaReleaseCapabilityV1`
  (`media-release:v1`, a grant of its own) gives them up, at most `PHIS_MEDIA_RELEASE_MAX_IDS`, and Core
  deletes each one nothing references any more -- for good, there is no trash. An Asset id an Add-on keeps
  sits in a `core.mediaAsset` column, one row per picture; one in JSON is not counted by the Media
  library's delete guard. A slot of `assets:v1` or such a column: phis's
  [`ADDON_HOWTO.md`](https://github.com/phis-dev/phis-server/blob/main/ADDON_HOWTO.md#a-picture-for-an-add-on-row-slot-or-media-library-reference).
- **Products** -- `/products`: a product's `imageAssetId` (its picture) and `iconAssetId` (a small
  picture beside its title, a logo or an app icon) are accepted only where a visitor is served the Asset
  (ready, public, in the Site's Space or the supplier's own Add-on Space), and a manifest sync of the
  declared products leaves a picture or an icon that is set alone. Its `title`, `summary` and
  `description` are source texts of the Site's translation store, each under the product's own context
  (`product <n> title`), recorded by Core on every `register`; `list` and `get` answer them in a reader's
  language with `locale` (`PhisAddonRequestContext.locale`) and as written without it, and say per text
  whether it answers a translation (`translated`, `PhisProductText` bits; a description only where a person
  translated it). A product's texts are written in its own `sourceLocale` -- several suppliers may sell
  through one Site, each in their language -- decided by one rule, stated at the top of `src/products.ts`:
  (1) the language a hand-over states always wins (`PhisProductDraft.sourceLocale`, `product.add`'s and
  `@phis/products`' Form field, a proposal's); (2) otherwise, for texts the Add-on ships itself (its
  manifest's products, its `translations:v1` texts named without a language), the manifest's
  `sourceLocale`, required where a manifest declares products or requires `translations:v1`; (3)
  otherwise the text was typed on the Site and is in the Site's source language
  (`PhisAddonRequestContext.site.sourceLocale`). Core reads a product written in another language than the
  Site's as an external source, as the TR route does. A product also
  carries a `description` (Markdown, at most `PHIS_PRODUCT_DESCRIPTION_MAX`) and a `gallery`: further pictures in order, at most
  `PHIS_PRODUCT_GALLERY_MAX`, written as Asset ids (`PhisProductDraft.gallery`) under the picture's rules
  and read as `PhisProductGalleryPicture` (`assetId`, the public `path`, `listPath`); a change of either
  owes `product.changed`, and a manifest names no gallery. Every Add-on reads them through `products:v1`;
  a seller keeps no gallery or description of its own. A product may carry a `link`
  (`PhisProductLink`): a `target`, a Page reference or an https address (`PhiLinkTarget`), and a `label`
  in the product's language, translated like the title (`PhisProductText.LinkLabel`); no target, no
  button, and a label without a target is refused (`readPhisProductLink`). A draft, a manifest's product
  and a Site package proposal state it the same way. A Site package (Module) proposes
  products of its own under `phis.products` in its `package.json`: `PhisSitePackageProductProposal`
  (`key`, `sourceLocale` -- the package's `phis.sourceLocale`, `en` where it states none, stated by the
  reader and never per product --, `title`, `summary?`, `description?`, `kind?`, `state?` `draft`/`active`, `flags?` as
  `PhisSitePackageProductFlag` -- `Counted`, `AccountRequired` --, `link?`, `picture?` and `icon?` as keys of the
  package's `phis.media.files`, `gallery?` as a list of such keys in order),
  read by `readPhisSitePackageProductProposals` (a whole package block, strict) and
  `readPhisSitePackageProductProposal` (one, as Core is handed it). Core has the supplier
  `PHIS_SITE_PACKAGE_PRODUCT_SUPPLIER` (`@phis/products`, command `product.add`) make each one once per
  Site, under the key `phisSitePackageProductKey` derives: the package name's parts and the proposal's key
  joined by dots (`@phis/phisys` + `phivoice-ai` is `phis.phisys.phivoice-ai`) -- when a Site Admin
  activates the package in the Builder, as that admin, and once every picture it names is in the Site's
  Media library.
- **An Add-on's own words** -- `PhisTranslationsCapabilityV1` (`translations:v1`, `/translation`): texts an
  Add-on keeps in its tables (a listing's hint) are `record`ed as source texts of the Site's translation
  store under `<addonId>: <context>`, which Core builds, and `translate` answers them in a reader's
  language (`PhisAddonRequestContext.locale`), at most `PHIS_ADDON_TRANSLATION_TEXTS_MAX` texts of
  `PHIS_ADDON_TRANSLATION_TEXT_MAX` characters under a context of at most
  `PHIS_ADDON_TRANSLATION_CONTEXT_MAX`. Editor > Translations lists them beside a Page's words. Both take
  an optional `sourceLocale`, the texts' language: absent, the manifest's `sourceLocale`; what staff typed
  states the Site's (`PhisAddonRequestContext.site.sourceLocale`).
- **Taxes** -- `PhisTaxesCapabilityV1` (`taxes:v1`, `/taxes`), granted per tax profile.
- **Site identity** -- `PhisSiteIdentityCapabilityV1` (`site-identity:v1`, `/site-identity`): one Ed25519
  key pair per Site, held by Core, the private key never handed out. `read()` answers the Site's stable
  `siteUuid`, the public key (base64url of the raw 32 bytes), its `kid` (first 16 hex digits of SHA-256
  over the raw key) and, for `PHIS_SITE_IDENTITY_PREVIOUS_KEY_DAYS` after a rotation, the `previous` key.
  `sign({ purpose, payload })` signs the four lines of `encodePhisSiteIdentitySignedText` --
  `phis-site-identity:v1`, the calling Add-on's id (Core's, never an argument), the purpose
  (`PHIS_SITE_IDENTITY_PURPOSE_PATTERN`) and base64url of SHA-256 over the payload (at most
  `PHIS_SITE_IDENTITY_PAYLOAD_MAX_BYTES`), each ending in LF -- so a statement cannot be made in another
  Add-on's name or for another purpose. A neutral helper for an Add-on that proves its Site to its vendor
  (a licence bound to a Site survives a host move, a restore and a reinstall of the Add-on); Core decides
  nothing about licences.
- **Billing documents** -- `PhisBillingCapabilityV1` (`billing:v1`, `/billing`): an Add-on reads the
  documents of its own sales (`list` by `references`), and an Add-on its manifest declares as an issuer
  (`billing: { issues }`) and the Site's operator allowed as a source issues the merchant's own into Core:
  `issue` allocates the number from a series and fixes the content, `attachFile` adds the PDF once. The
  manifest's `billing.issuedBy` names the Add-ons that may issue for this Add-on's sales. Core's event
  `billing-document.changed` reaches the source and the consumer Add-on.
- **Entitlements** -- `PhisEntitlementsCapabilityV1` (`entitlements:v1`, `/entitlements`). A product's
  delivery is reported by its deliverer -- the first Add-on whose manifest declares it delivers
  (`entitlements: { delivers: { reason } }`, `PhisAddonEntitlementsDescriptor`) and reports for the product
  claims it (`PhisProduct.deliverer`), staff release a claim -- else by its supplier. `grant` takes
  `replaces` (`PhisEntitlement.replaces`), so a supplier reads a switch as one move;
  `PhisEntitlementStateFlag.InGrace` stands while an answer counts only by a subscription's grace.
  A refusal throws a `PhisEntitlementError` (`name` and a machine-readable `code`,
  `PhisEntitlementErrorCode`: `invalid_input`, `not_found`, `forbidden`, `invalid_state`, `conflict`, and
  `delivery_claimed` where another Add-on delivers the product); read it with `isPhisEntitlementError`.
  `products:v1` throws `PhisProductError` alike (`PhisProductErrorCode`, `isPhisProductError`).
  `PhisEntitlementState.quantity` is 0 on a counted product held only through a bundle (a bundle is never
  counted).
- **Notifications** -- a recipient is a member (`user`), a person by entitlement subject (`subject`), or a
  `contact` who gave the Add-on their address.
- **Observing payments** -- an Add-on whose manifest asks (`payments: { observe: { reason } }`,
  `PhisAddonPaymentsDescriptor`) and which the operator grants per payment profile
  (`PhisPaymentProfileDraft.observers`) is told of every payment of that profile (`payment.changed`) and
  reads them (`get`, `getRefund`, `listPayments`), never creating, refunding or changing one.
- **Core capabilities** -- `PHIS_CORE_CAPABILITIES`, the catalogue ids an Add-on may require. Declare
  against these constants rather than spelling the ids out, and read the list before concluding that
  Core lacks something; phis's `SERVER_ADDONS.md` section 13 says what each one is for. Core separately validates delivery to
  Add-ons; a catalogue id such as `authentication` may serve Site Modules without a corresponding
  Add-on context field. Payment ids accompany the implemented Core capability/service/event catalogue.

`PHIS_ADDON_ABI_VERSION` is the single number phis checks an Add-on against.

How an Add-on is laid out, compiled, installed, activated and upgraded is described in phis's
[`ADDON_HOWTO.md`](https://github.com/phis-dev/phis-server/blob/main/ADDON_HOWTO.md); the rules behind it
are in [`SERVER_ADDONS.md`](https://github.com/phis-dev/phis-server/blob/main/SERVER_ADDONS.md).

## `/payments`

The approved v1 consumer capability, Provider adapter, checkout plans, normalized money,
payment/operation/refund records, merchant profile/grant types and owning-consumer event facts.
Apart from the money helpers below, all exports are types; there is no secret accessor
implementation, checkout SDK, exchange-rate conversion or Payment engine here. The same types are
re-exported by `/addon`.

`PhisPaymentMoney` keeps minor units as an integer string. `PHIS_PAYMENT_CURRENCY_EXPONENTS` says how
many of them make one major unit per currency; `phisMinorToMajorAmount` turns a `minor` into the
decimal it states, on the digits; and `formatPhisMoney(money, locale)` writes an amount as the reader's
language writes money, with the currency's own number of places. Everybody who shows a payment's money
uses that one function, so nobody divides by a hundred.

Consumers own their prices in CHF, EUR, USD or another supported currency. Every payment uses one
currency; capture and refunds inherit it. Core never infers conversion or settlement currency.

Core implements Payment execution separately. Its catalogue exports `payments`, `paymentNotifications`,
the Payment service kind/interface digest and `payment.changed`. Notification ingress is available
only in a bound hook context. The Add-on event context discriminates thread and Payment subjects;
thread producers remain explicitly typed as thread events. A checkout can be given an end (`create`
with `expiresAt`) within the method's `checkoutExpiry`.

Everything Provider-specific is declared by the Provider in its method features (`PhisPaymentFeatures`),
per pricing policy, since `probe` is asked per pricing selector: the collection modes a method can run
and for which intervals (`collection`), its currency behaviour (`currency`: conversion into the
customer's local currency, the conversion currencies, the account's settlement currencies, whether it
reports settlements), and the documents it issues and who issues them in law (`documents`). Core records
a profile's features per currency and per policy (`refreshProfileFeatures`, a merchant action) and
answers them from the recording with `profileFeatures` and `chooseCollection`, the two Payment
operations a hook may call; nothing reads a Provider's name.

A subscription is collected in one of four modes (`PhisPaymentCollection`): `automatic` (Core charges
the stored method, with a dunning policy -- an attempt that could not be made extends the grace by
`unavailableDays` instead of counting), `payment-request` (Core asks the customer to pay each period
on a checkout, `leadDays` before the paid one ends), `provider-managed` (the Provider runs the
schedule; prepared in the contract, refused until built) and `invoice` (no Provider: staff start it, each
period is asked for by an invoice of `billing:v1` due `dueDays` after issue, and settled by
`settlePeriodByDocument` once that invoice is paid). Every subscription has its own `graceDays`, 0
to 30: a bound entitlement counts that long after an unpaid period's end, and a period still unpaid then
ends the subscription -- there is no `unpaid` state. `payment.changed` names the `moment` of a requested
period (`requested`, `reminder`, `due`, `grace-ending`) and the `changeId` of a change. A subscription
changes terms with `previewSubscriptionChange` and `changeSubscription` (up at once, with the unused
share of the paid period credited and the rest paid on a checkout, starting a new term; down or sideways
at the period end; under `stated` the quote carries the due's `tax` and `additions`),
`cancelSubscriptionChange`, `listSubscriptionChanges` and `subscriptionCredit`.

After a capture or a refund Core archives the Provider's documents (`listDocuments`, `fetchDocument`) into
`billing:v1` and records what was settled (`observeSettlements`, read with `listSettlements` by Admin and
Accountant only); `totals.presentment` is what the customer saw in their own currency, informational and
never part of Core's arithmetic. Every yes/no fact is a bit of a `flags` number with its flag object
(`PhisPaymentFlag`, `PhisPaymentSubscriptionFlag`, `PhisPaymentFeatureFlag`, ...), never a boolean.
Tax is either `none`, `stated` -- Core calculated it before the payment through `taxes:v1`
(`pricing.taxes`: profile, calculation, business tax id handling), the Provider charges it as stated
(`statedTaxes` on `create` and `charge`) and Core records it at capture (`PhisPayment.taxTransactionId`) and
reverses it on a refund (`refund` with `tax`, `PhisPaymentRefund.taxTransactionId`) -- or
`merchant-of-record`; a Provider never computes the merchant's tax in its checkout. A method states its
`reach` (`PhisPaymentMethodReach`: payer countries, smallest and largest amount in the probed currency),
recorded per policy. A line item names the `product` it sells and the `payee` whose money it is -- a
partner id that is stable for the partner's life, never a Provider account id;
`PhisPaymentPricingFeatureFlag.SplitsAmongPayees` says a Provider splits a payment among them, and the
names `payouts:v1` and `partners:v1` are reserved for moving that money. Under `final` a reverse charge is
stated as a discount with the reserved reference `reverse-charge`.
`totals.instrumentCountry` is the card's issuing country, kept as tax evidence. A dispute is part of the
Provider's observation (`dispute`) and shows as the flags `Disputed` and `DisputeLost`; what it moved is a
settlement record of `kind` `dispute` or `dispute-returned`. A refund that succeeded may later turn `failed`;
`refund` with `replaces` makes it good without a second tax reversal. Money the merchant paid back himself (a
bank transfer, cash) is written with `recordRefund`, which sends nothing to the Provider and cannot be undone.

See the normative [Payment contract](https://github.com/phis-dev/phis-server/blob/main/PAYMENTS.md)
and [Stripe/profile contract](https://github.com/phis-dev/phis-server/blob/main/PAYMENTS_STRIPE.md).

## `/billing`

Every billing document of a Site in one model (`PhisBillingDocument`): the Provider's, fetched by Core
after a payment, and the merchant's own invoices, credit notes, reminders, receipts and confirmations,
issued by Add-ons through `billing:v1` (`PhisBillingCapabilityV1`). Core keeps them in its own private
storage for the Site's retention period (10 years unless set otherwise) after the year of issue, numbers the issued invoices, credit notes and reminders
gap-free from the Site's number series (`PhisBillingNumberSeries`, template `PHI-{YY}{xxxxx}`: the run of
`x` is the serial's minimum width, `{YYYY}`, `{YY}` and `{MM}` are shown only, reset `none` or `yearly`),
and shows a person all of theirs and Admin and Accountant all of them. A document never changes once
issued; a correction is a credit note. Core sets the buyer's `customerNumber` at issue (the Site's prefix
and the person's account id; a credit note's and a reminder's from their invoice), which no issuer hands
over. `PhisBillingDocumentFlag` (`Voided`, `Credited`, `Detached`) and
`PhisBillingNumberSeriesFlag` (`Closed`, `Used`) carry its yes/no facts. The manifest field `billing`
(`PhisAddonBillingDescriptor`) declares what an Add-on issues and who may issue for it. A document's
`totals.taxes` name the `jurisdiction` of each rate, and a document that prints tax names the recorded
tax transaction it prints (`taxTransactionId`), which Core checks against the ledger. Lines carry a
`reference`, a `kind` (`item`, `shipping`, `discount`, `fee`, `interest`) and their `taxability`, as do the
tax totals. Payment instructions are generic (`PhisBillingPaymentInstructions`: reference type, IBAN, BIC,
a `paymentCode` by scheme -- `swiss-qr-bill`, `epc-qr` -- and the issuer's `payRoute`). Money received is
recorded by the issuer as settlements (`recordSettlement`, `PhisBillingSettlement`), from which Core derives
`paymentState`; `writeOff` ends what is open; `creditedMinor` and `phisBillingOpenMinor` give the open
amount; `list` filters by payment state, due and issue dates, number, corrected invoice and issuer. A
reminder refers to its invoice (`content.reminder`: level, open amount) and charges only its own lines.
`readFile` hands the issuer or the consumer the stored file without an acting user. Every sale is
documented by a full invoice; there is no simplified invoice. An issuer attaches its own PDF
(`file: "follows"`) or has Core render it (`file: "render"`) through the Site's billing renderer;
`PhisBillingDocument.rendering` shows where that stands; `preview` renders what a document would look
like, marked as a preview and without a number, and records nothing. Core delivers every invoice, credit
note and reminder (`PhisBillingDocument.delivery`: `email`, sent by Core, or `paper`, listed in Accounting
"to print"); `issue` takes an optional `delivery` and the buyer's address entry (`buyerAddressId`), whose
`PhisSiteAddressFlags.PaperDocuments` -- the buyer's wish for paper -- wins over every default. Core reminds
of open invoices by itself (`PhisBillingDocumentFlag.IssuedByCore` on its reminders, `DunningEnded` on an
invoice whose last level passed). Also re-exported by `/addon`.

## `/billing-renderer`

The service kind `@phis/server/service/billing-renderer` (`PhisBillingRendererV1`): a replaceable Add-on
that prints an issued document as PDF, the same one for every issuer. `probe` states the formats, what it
prints beyond text (`PhisBillingRendererFlag`: `SwissQrBill`, `EpcQr`, `PdfA`) and its own words by key
(`texts`, in the manifest's `sourceLocale`, placeholders `%1`, `%2`), which Core records in the Site's
translation store under `<addonId>: billing document` -- or under `billing document, <qualifier>` for a key
its `contexts` qualifies, so a word said differently per jurisdiction in one language (the tax id's label,
the tax's name) is translated per jurisdiction; `render` is handed the document as Core stores it
(`PhisBillingRenderDocument`: kind, number, the buyer's customer number, dates, issuer, content with seller, buyer, lines, taxes per
taxability, payment instructions with the payment code, notes, a reminder's level, and the invoice a
credit note or reminder refers to), the locale it formats in, its words in that language (`texts`,
translated by the Site like every other text), the Site's time zone and its branding (the Theme's primary colour and its brand logo for light
backgrounds as PNG or JPEG bytes, unless the operator overrides them), and answers the bytes, at most
`PHIS_BILLING_RENDER_MAX_BYTES`. Stateless and without secrets; the operator selects which one a Site
uses, and Core asks it in a retried task of its own. A renderer declaring `PhisBillingRendererFlag.Preview`
also renders previews (`PhisBillingRenderInputFlag.Preview`: no number, marked as a preview on every page,
never stored). Also re-exported by `/addon`.

## `/packages`

What a publisher signs and how it travels. `PhisSignatureV1` covers a subject -- `kind` (`package`,
`manifest`, `file`), `name`, `version` and `sha256` -- with the key id, algorithm (Ed25519) and `signedAt`;
`encodePhisSignedPayload` gives the exact text signed, `readPhisSignature` reads a signature document, and
`PhisTrustedSigningKeyV1` is a key a verifier trusts. `PhisPackageListingV1` is the listing a source
serves (rows, prices, the signed `asset`, `restricted`, `attributes` of `phis.package`). Types and pure
functions only; verifying is the installer's. Also re-exported by `/addon`.

## `/taxes`

A sale's tax through Core (`taxes:v1`, `PhisTaxesCapabilityV1`): `calculate` before the payment, `record`
when a sale without a payment is binding (an invoice on account; a payment under `stated` is recorded by Core
at capture), `reverse` for a credit note or a write-off, `reinstate` to take a reversal back, `validateTaxId` (`format` or `registry`), and
`coverage` of a rates profile's table per country and category. A consumer is granted named operations on
named tax profiles (`PhisTaxProfileGrant`). A profile is Core's built-in rates engine
(`PHIS_TAX_RATES_PROVIDER_KEY`: the operator's table, `PhisTaxRate`) or a tax service an Add-on supplies
(service kind `@phis/server/service/taxes`, `PhisTaxProviderV1`). Rates for the table come from rate sources,
Add-ons of their own service kind (`@phis/server/service/tax-rates`, `PhisTaxRateSourceV1`): each states what
it covers, reports rates (`PhisTaxRateReport`) and may offer presets (`PhisTaxRatePreset`); Core ships none,
proposes what a source reports and changes a row only when a person confirms. Which source proposes where
several cover a country is an order in Core's settings. The yes/no facts are `PhisTaxProviderFeatureFlag`,
`PhisTaxRateFlag`, `PhisTaxCalculationFlag` and `PhisTaxRateSourceFeatureFlag`. Also re-exported by `/addon`.

## `/access`

Claim shapes, policy shapes, and the evaluator that decides them. Unlike `/addon`, this is runtime code
and a real dependency of both packages that use it.

Two processes decide the same question. phis decides it in its guards and API routes; a Site decides it
while rendering -- per navigation entry, per tree node, and in the browser, where phis is not reachable
without a round trip. Neither can defer to the other, so both evaluate, and one compiled source is the
only way both reach the same answer: a stored claim normalised on one side and not on the other admits
on one and refuses on the other, and neither copy looks wrong on its own.

Each side keeps its own viewer type and passes a projection onto `PhiAccessSubject`, so neither package
adopts the other's shape.

Core roles: `PhiBaseRole`, separate bits, no ladder; `PHI_BASE_ROLE_OPTIONS` is the one list both sides
offer and save from (Staff included), `PHI_TEAM_GRANTABLE_ROLE_MASK` what a Team may carry (never Admin,
Maintainer or Staff -- every member of a Team is Staff already). Ladders: `PhiViewerLevelClaim` (`{ ladder, level, duties }`, the effective standing) and the
policy kind `levels` (`{ ladder, minLevel?, duties? }`), both keyed by a provider-neutral `PhiLadderKey`
(`@phis/shop`, later `@phis/server/core:<qualifier>`). `getPhiViewerLevel`, `getPhiViewerDuties`,
`hasPhiLevel` and `hasPhiDuty` apply the two rules every ladder shares: the Admin holds everything, a
Manager every duty. The former kind `addon-roles` reads as no policy.

## `/cms`

The Areas: `PHI_CMS_AREAS`, one ordered table of `{ key, bit, label, audience, admits, home }`, from
which `PHI_CMS_AREA_KEYS`, the bits by key (`PHI_CMS_AREA_BIT_BY_KEY`, `readPhiCmsAreaKeyByBit`), the
staff Areas, who may enter (`canPhiCoreRolesEnterArea`, `phiCmsAreaAccessPolicy`) and where a person
lands (`resolvePhiCmsHomeAreaKey`) are derived. `intra` (bit `1 << 9`) admits every Core role, Staff
included; `accounting` the Accountant and the Admin only.

The encoding of a CMS node's identity: how a Preset node's id is derived from the Module, the preset and
the node key, and how a draft node's id is derived from the revision it was made in.

It is arithmetic both sides must compute alike. A Preset id is derived rather than allocated, so the site
UI can address a node before any row exists and phis can check that stored wiring points at nodes that
really exist. A changed constant on one side produces ids that are still well formed and simply name
nothing. The Page-key convention and the map helper built on top stay with `@phis/ui`.

## `/signals`

The closed vocabularies a Widget's wiring is written in -- scopes, actions, value types -- the shape of a
value schema name, and the address families.

A Widget declares what it emits and listens for, the Builder stores that, phis validates it on the way
in, and the Site delivers it at runtime, so all of them parse the same strings. The rule that says which
receivers a scope admits, and the controller address the Site scope privileges, live here for the same
reason.

Which schemas exist stays with the UI. phis checks that a JSON signal names *a* schema, never which one:
`isPhiSignalValueSchemaShape` checks the shape, not membership. The UI asks the stricter question because
it holds the Module registry; phis must not, or it would refuse every third party's schema.

## `/catalog`

What a Module is for, as one closed list: `foundation`, `workspace`, `content`, `media`, `commerce`,
`identity`, `communication`, `events`, `analytics`, `integration`, `operations`, `other`
(`PHI_RUNTIME_MODULE_CATEGORIES`).

An Add-on declares it per Module, because a package may ship a shop and a report and neither answer would
be true of the other. The site UI groups the Modules page by it, and a marketplace Add-on -- which
compiles against this package and nothing else -- filters on it.

It is not in `/addon` on purpose: `/addon` is the ABI a third party compiles against, and this list grows
with the product. phis does not ask the membership question either; a manifest carries categories as
plain strings, Core checks the shape, and the strict question is asked where a registry is held. The
labels an operator reads are label-set keys owned by the UI; this subpath holds identifiers only.

Beside the vocabulary sits the shape a Module package declares itself in, under `phis` in its
`package.json`: which Modules it carries, each one's category, and the language their titles and
descriptions are written in. Reading that from `package.json` means nobody has to execute a stranger's
package to list it. The author writes it; `phis-site module` checks that the entries are present and well
formed, and a package that declares nothing is refused at intake.

## `/media`

The words and numbers a Site and phis must read the same way about an Asset: the Space kind's wire name,
the media kinds, the Folder flags, the presentation flags, the image variant keys, and the two closed
vocabularies that decide deliverability -- `lifecycle_status` and `delivery_policy`.

These values travel and are judged on the other side. The site UI sends a flag mask as a list filter and
flag values when metadata is saved, and phis filters with `presentation_flags & mask <> 0` and refuses a
value it does not know. An Asset payload carries `lifecycleStatus` and `deliveryPolicy` as stored, and
the UI decides from them whether `next/image` may be pointed at the original.

The resolvers come with their vocabulary: `normalizePhiMediaKind` and `resolvePhiMediaKindFromContentType`
map onto the kind list, so an upload is filed and listed as the same kind on both sides. How a delivery
URL is built stays with each side, and phis's numeric Space kind never reaches a Site.

`resolvePhiImageAssetVariantSpec` is what a variant is: its box, fit, quality, `format` (`webp`, or `jpeg`
for `Share`, the 1200 x 630 picture of a link preview) and `flags` (`PhiImageAssetVariantSpecFlags`).
`ExactSize` promises the variant is always exactly its box, a smaller original enlarged, so the site UI
may state the size in the document head without fetching the picture; phis renders it that way.

## `/http`

The request header names phis reads and the site UI writes: `PHIS_TOKEN_HEADER` (`x-phis-token`),
`PHIS_SITE_KEY_HEADER`, `PHIS_AREA_HEADER`, `PHIS_REQUEST_PATH_HEADER`, `PHIS_REQUEST_SEARCH_HEADER`,
`PHIS_FORM_RELAY_HEADER`, `PHIS_MEMBER_TOKEN_HEADER`, `PHIS_TRANSPORT_ADDRESS_HEADER` and
`PHIS_RELAY_TOKEN_HEADER`.
A disagreement here is not a type error but a 403 or 400 at runtime.

## `/member-token`, `/site-host`, `/site-transfer`, `/module-media`

What the Site host's `phis-site` shares with Core, the operator's `phis` and `@phis/ui`. A member's token
(`PhiMemberTokenScope` bits, `PHI_MEMBER_TOKEN_PATTERN`) narrows what a member may do and never widens it.
`/site-host` holds the build report a host sends, the host files root writes and the Module list in a Site's
tree; its readers throw on an unknown property or a wrong type. `/site-transfer` is the Site export file
(`readPhisSiteTransferFile`), the plan Core answers for an import and the pure edits made to a file; it needs
Node. `/module-media` is what a package declares under `phis.media` and what the import answers.

## `/locale`

`PHI_CANONICAL_SOURCE_LOCALE`: the locale every label, email template and global message is authored in,
and therefore the one a translation starts from. It is not a Site's default locale, which is per-Site
configuration.

## `/logging`

The structured log vocabulary: `PhiLogService` (`phis`, `ui`, `site`, `cli`), `PhiLogLevel`,
`PhiLoggerContext`, `PhiLogEvent` and the `PhiLogger` interface. A Site and phis both write these records
to journald, and the log surface in phis parses them back, filtering by exactly these services and
fields. How a line is serialised is each writer's own concern.

## `/search`

Searching a Site's own Pages, split the only way it can be: the Site writes the documents, phis keeps and
searches them. A Page's words stand in Widget configs, in content phis stores without knowing which Page
shows it, and in documents fetched while the Page is drawn, so only the Site -- resolving a Page as a
visitor's request does -- sees the whole text. It sends one `PhiSearchIndexSet` per Area and language,
named by a `fingerprint` of what it was built from, so a set phis already holds is not written twice;
phis answers a query with `PhiSearchResponse`, each `PhiSearchHit` carrying its Page's path and a
snippet in pieces. `readPhiSearchQuery` and `tokenizePhiSearchQuery` are called on both ends, so a
query the Site calls too short is one phis would not have answered. Only the Public and App Areas are
indexed (`PHI_SEARCH_INDEXED_AREA_MASK`).

## `/server-capabilities`

The snapshot `/api/v1/site/capabilities` reports: per provider (Core or an Add-on), the capabilities it
offers and its state (`PhiCapabilitySnapshot`, `PhiCapabilityProvider`, `PhiCapabilityState`). phis
decides the verdict; the site UI acts on it, deactivating a Module whose provider is not `available` and
naming the reason in its diagnostics.

## `/site-groups`

The membership ladder of a Site group: `PhiGroupMembershipFlags` (`Member`, `Author`, `Editor`,
`Manager`, cumulative bits), `PHI_GROUP_MEMBERSHIP_LEVELS` and `readPhiGroupMembershipLevel`. The site UI
sends `membershipFlags` as an integer and offers the levels to choose from, so both ends must count the
same bits. The Add-on boundary names levels instead (`PHIS_GROUP_LEVELS` in `/addon`). Every ladder
(`/levels`) has the same four levels.

A group's kind, `PhiSiteGroupKind` (`Team` 1, `Company` 2, `Project` 3), fixed at creation; only a Team
carries rights, and a value this release does not name reads as none (`readPhiSiteGroupKind`).

## `/levels`

Ladders: the levels a ladder offers (`PhisLadderLevels` flags, `readPhisAddonLevels`; no declaration is no
ladder; `phisEffectiveLadderLevel` counts a grant as the highest offered level not above it) and at most
five duties (`PhisAddonDutyDescriptor`, `readPhisAddonDuties`), one description per offered level
(`PhisAddonLevelDescriptions`, `readPhisAddonLevelDescriptions`), the
conditions that ask for them (`PhisLevelCondition`, `PhisLevelRequirement`, `readPhisLevelRequirement`,
`readPhisAddonAreaAccess`, `meetsPhisLevelRequirement`, `validatePhisAddonManifestAccess`), and the shapes
of Core's grant routes: a person's own grant (`PhiLadderGrant`), what a Team carries (`PhiTeamGrants`:
Core roles, ladders up to Editor, duties with a minimum Team level; `phiTeamLadderStanding`,
`combinePhiLadderStandings`), where a standing comes from (`PhiUserStanding`), and invitations into a group
(`PhiGroupInvitationInput`, always answered `{ status: "sent" }`; acceptance, and for a Team the join request a
non-Staff account becomes).

## `/user-state`

What a Module may keep per Site about a person who decided something: the closed shape set
(`PHIS_USER_STATE_SHAPES` -- `flag`, `marker`, `value`, `set`), the `<package>/<key>` grammar, the
declaration a Module makes (`PhisDeclarableUserStateKey`), and `readPhisUserStateWrite`, which both ends
call so a refused write is refused the same way in both. phis stores it and is the only party that
validates; the site UI declares the keys and reads them while rendering. Core's own account facts stay
bit flags on the membership and account rows and are not this.

A Form field's `placeholderWhen` (`{ when, text }`: a condition like `visibleWhen`, without `optionFlag`,
and a Form text) and `sizing` (`{ mode: "content", minWidth?, maxWidth? }` or `{ mode: "fixed", width }`, CSS
lengths) are descriptor keys of their own, parsed and kept by `parsePhiFormDescriptor`; they are not
`config` entries, and a `config.sizing` or `config.placeholderWhen` is no longer read.

## `/controls` and `/conditions`

What a choice control offers (`PhiControlOption`, `readPhiControlOptions`) and the condition grammar a
Form field's `visibleWhen` and `disabledWhen` and a Widget's visibility are written in
(`PhiRuntimeConditionExpression`, read and evaluated here so the server that accepts a condition and the
renderer that applies it use one set of rules). An option may carry `flags`, bits whose meaning whoever
answers for the options names (a whole number from 1 to `PHI_CONTROL_OPTION_FLAGS_MAX`; absent is none). The
leaf `{ source: "form", valuePath: "<field key>", operator: "optionFlag", flag: <bits> }` holds where the
option chosen in that field of the same Form carries every bit of `flag`; the renderer hands the chosen
options' flags in as `formOptionFlags`, and a field whose chosen option is not known yet answers
`unavailable`. `parsePhiFormDescriptor` refuses an `optionFlag` condition that names no other field of the
Form with options.

A Form field's written-out options may carry `separator` (`"before"` or `"after"`; anything else is
refused). A field that offers options -- written out or from an Options Provider -- may declare
`emptyOption: { label }`, its "none of these": the renderer lists it last, after a separator, and choosing
it leaves the field with no value, so the field is left out of what the Form submits and a handler reads
the key as absent. It has no value of its own (`value` beside it is refused), and a field without options
cannot declare it.

A Form's `layout.size` (`"small"` or `"medium"`, anything else refused; absent is `medium`) is the size
the descriptor is drawn at where its placement states none: a placement's own size wins over it.

A refusal text with values (`errors.<code>` as `{ template, params, otherwise }`) names each value by a field
name of the answer (`product`) or a dotted path into it (`document.paymentState.state`, `period.index`,
`periodRefusal.error`, `lines.0.label`; `isPhiFormAnswerPath`). `resolvePhiFormErrorText` -- also the
resolver for a success text with values -- reads them with `readPhiFormAnswerValue`: own data properties
only, never a prototype's and never through a getter, an index only into an array. A value that is missing,
empty, or neither a string nor a finite number makes the text `otherwise`.

## Admission rule

Per subpath, and narrow on purpose. Name the two parties and the sentence they promise each other; if that
sentence cannot be written down, it does not go in here.

- `/addon`: only what phis and a separately shipped Add-on must agree on. Declarations, never
  implementations.
- `/access`: only what phis and `@phis/ui` must both evaluate, each in its own process. A helper both
  happen to use is convenience, not a contract.
- `/catalog`: only vocabularies an Add-on declares a Module in and another party reads back -- closed
  lists of identifiers, never the words an operator sees.
- `/media`, `/http`, `/logging`, `/site-groups`, `/server-capabilities`: only what crosses the wire as a
  value and is judged on the other side. A copy is a contract when disagreeing about it changes what a
  request returns.
- `/member-token`, `/site-host`, `/site-transfer`, `/module-media`: only what crosses between two programs as a
  request, an answer or a file, and the pure rules both must apply to it.
- `/levels`: only what phis, `@phis/ui` and an Add-on must read alike about ladders -- the conditions a
  manifest declares, the grants Core's routes take and the standing they answer.
- `/user-state`: only the shapes and the key grammar both ends check a write against. What a Module keeps
  under its keys is the Module's business and never named here.

## License

Apache-2.0. See `LICENSE` and `NOTICE`.
