import type {
  PhisPaymentAddition,
  PhisPaymentBusinessTaxIdHandling,
  PhisPaymentCustomerDetails,
  PhisPaymentDiscount,
  PhisPaymentId,
  PhisPaymentLineItem,
  PhisPaymentMerchantActionPolicy,
  PhisPaymentMoney,
  PhisPaymentPricingBasis,
  PhisPaymentProviderBinding,
  PhisPaymentRefundId,
  PhisPaymentTaxCategory,
} from "./payments.js";

/**
 * Taxes: calculating, recording and reversing the tax of a sale through Core (`taxes:v1`), the tax
 * service an Add-on supplies (`@phis/server/service/taxes`), and the rate source an Add-on supplies
 * (`@phis/server/service/tax-rates`). See phis-server's TAXES.md.
 *
 * Core is the sole supplier of the capability. It hosts the built-in rates engine
 * (`PHIS_TAX_RATES_PROVIDER_KEY`: a table country x tax category that the Site's Admin and Accountant keep)
 * and calls a registered tax service (Stripe Tax first) through `PhisTaxProviderV1`. A consumer calls both
 * the same way; only the tax profile differs.
 *
 * The rate table is Core's, and so are its change log, the schedule on which it is compared and the
 * person's confirmation every change waits for. Where its rates come from is not: a rate source is an
 * Add-on (`PhisTaxRateSourceV1`) that states which countries and categories it covers, reports rates and
 * offers presets. Core ships no source and no preset of its own, so the law it encodes is always one an
 * operator installed and chose. Which source proposes a row where several cover a country is an order the
 * Site's administrator keeps in Core's settings, not a shape of this contract.
 *
 * A calculation counts for nothing until it is recorded. A recorded transaction is the only thing the
 * ledger, the Accounting report and a tax service's thresholds and filing count. A reversal reverses what
 * was recorded and never recalculates with today's rates.
 *
 * Amounts are the payment arithmetic of `payments.ts`: canonical minor-unit strings, never floats. A rate
 * in an answer is a display-only decimal string ("8.1").
 *
 * Every yes/no fact is a bit of a `flags` number, read against the flag object named beside it.
 */

export type PhisTaxCalculationId = string;
export type PhisTaxTransactionId = string;
export type PhisTaxOperationId = string;

/** The provider key of Core's built-in rates engine; its profiles need no Add-on and no credentials. */
export const PHIS_TAX_RATES_PROVIDER_KEY = "@phis/server/taxes/rates" as const;

/**
 * What one line's tax is. `reverse-charge`: a business with a validated tax id owes it (rate 0, the
 * customer's country as jurisdiction). `not-registered`: zero because the seller is not registered there
 * (a tax service's rule; the rates engine refuses with `no_rate` instead).
 */
export type PhisTaxability =
  | "taxable"
  | "zero-rated"
  | "exempt"
  | "outside-scope"
  | "reverse-charge"
  | "not-registered";

/** What a rate row, or a rate source, can say: the four that do not depend on the customer or a registration. */
export type PhisTaxRateTaxability = Extract<PhisTaxability, "taxable" | "zero-rated" | "exempt" | "outside-scope">;

/**
 * The tax id types Core checks, spelled as Stripe spells them so a tax service maps them one to one.
 * `PhisPaymentCustomerDetails.taxIds[].type` carries one of these wherever `taxes:v1` reads it; any other
 * type there is refused (`invalid_input`). The two that have a registry (VIES, the Swiss UID register);
 * a further type is added when it is needed, which breaks nobody.
 *
 * `ch_vat` also takes a Liechtenstein MWST number (five digits) for a customer in `LI`: Switzerland and
 * Liechtenstein are one VAT area. A Liechtenstein number is checked for its format only; the Swiss UID
 * register does not hold it.
 */
export type PhisTaxIdType = "eu_vat" | "ch_vat";

/** A check of one tax id, kept by Core and reused for 24 hours per value. */
export type PhisTaxIdCheck = {
  type: PhisTaxIdType;
  value: string;
  country: string;
  /**
   * What was checked: `format` (well formed, check digit where the country defines one) or `registry`
   * (exists and is active in the government register today). Lower than asked where Core's settings name
   * no registry for the country.
   */
  level: "format" | "registry";
  /**
   * `unavailable`: the registry did not answer. Never counts as `valid`: a calculation then charges the tax
   * (owner, decision 4) and carries this check, so the consumer can say so.
   */
  result: "valid" | "invalid" | "unavailable";
  checkedAt: string;
  /** What the registry answered: VIES's consultation number where the seller's own VAT id was sent, the name. */
  registry: { source: "vies" | "ch-uid"; consultation: string | null; name: string | null } | null;
};

export type PhisTaxRegistrationKind = "domestic" | "oss-union" | "oss-non-union" | "ioss" | "state" | "other";

/** Bit flags of `PhisTaxProviderFeatures.flags`. */
export const PhisTaxProviderFeatureFlag = {
  /** Answers zero where the seller is not registered (lines `not-registered`); without it, it refuses (`no_rate`). */
  ZeroWhereUnregistered: 1 << 0,
  /** The service files returns somewhere itself; paying stays the merchant's. */
  Files: 1 << 1,
} as const;

/**
 * What a tax profile can do, asked of its engine and recorded by Core, so that a destination form reads it
 * without a Provider call. The rates profile's recording is rewritten whenever its rows or registrations change.
 */
export type PhisTaxProviderFeatures = {
  bases: readonly PhisPaymentPricingBasis[];
  categories: readonly PhisPaymentTaxCategory[];
  businessTaxIds: readonly PhisPaymentBusinessTaxIdHandling[];
  /** Where the seller is registered, as the engine knows it: the rates profile's own list, Stripe's registrations. */
  registrations: readonly {
    jurisdiction: string;
    kind: PhisTaxRegistrationKind;
    activeFrom: string;
    expiresAt: string | null;
    /**
     * The seller's tax id under this registration as printed ("DE123456789"), so a calculation names it in
     * `seller.taxId`; absent or `null` where the engine does not know it.
     */
    taxId?: string | null;
  }[];
  /** What the customer's address must hold, per country (`US`: postal code; `*`: every other country). */
  location: readonly { country: string; requires: readonly ("postalCode" | "region")[] }[];
  /** How long a calculation stays recordable, in seconds. */
  calculationSeconds: number;
  /** How many partial reversals one transaction takes; `null`: no limit. */
  maxPartialReversals: number | null;
  /** `PhisTaxProviderFeatureFlag`. */
  flags: number;
};

/** A tax profile's recorded features, as `taxProfileFeatures` reads them. */
export type PhisTaxProfileFeatures = {
  profileKey: string;
  recordedAt: string;
  features: PhisTaxProviderFeatures;
};

/**
 * One tax profile granted to the calling consumer, as `listTaxProfiles` names it: what a seller picks a
 * profile by. No credentials, grants, rows or registrations.
 */
export type PhisTaxProfileSummary = {
  profileKey: string;
  /** `PHIS_TAX_RATES_PROVIDER_KEY`, or a registered tax service's provider key (`@phis/stripe/tax`). */
  providerKey: string;
  /** The Add-on that provides it; `@phis/server` for the rates engine. */
  providerAddonId: string;
  /**
   * A rates profile is always `live`: its rows are the law as the operator applies it, and there is no
   * test law. A test payment's tax is still kept apart (`PhisTaxTransaction.mode`).
   */
  mode: "test" | "live";
  /** As `PhisPaymentProfileSummary.state`: `retired` records nothing new and still reverses its old transactions. */
  state: "enabled" | "disabled" | "retired";
};

/** Bit flags of `PhisTaxRate.flags`. */
export const PhisTaxRateFlag = {
  /** A business with a validated tax id of the row's country pays no tax here (reverse charge). */
  ReverseChargeEligible: 1 << 0,
  /**
   * The row follows the Site's rate sources: a change the first source in the administrator's order that
   * has a rate for the row's country and category reports waits for a person's confirmation. A row without
   * it (an export row, an `outside-scope` row) is never proposed a change.
   */
  Sourced: 1 << 1,
} as const;

/** One row of a rates profile's table, as the operator keeps it. Rows a transaction used are closed, never edited. */
export type PhisTaxRate = {
  id: string;
  /** ISO 3166-1 alpha-2 of the customer's taxing address, or `*`. */
  country: string;
  /** A subdivision (`US-CA`), or `null` for the whole country. */
  region: string | null;
  category: PhisPaymentTaxCategory | "*";
  taxability: PhisTaxRateTaxability;
  /** At most three decimals ("8.1"); "0" for every taxability but `taxable`. */
  rate: string;
  /** Who the tax is owed to: ISO code, optionally `-region`. */
  jurisdiction: string;
  /** As printed: "MWST", "VAT". */
  label: string;
  /** `YYYY-MM-DD` in the Site's time zone; `validTo` `null`: open. */
  validFrom: string;
  validTo: string | null;
  /** `PhisTaxRateFlag`. */
  flags: number;
  /** When a source last confirmed the row; `null` for a manual row. */
  checkedAt: string | null;
};

/**
 * What a rates profile says for one country and category on one date (`coverage`): the row the lookup
 * would take, or none -- a checkout there is refused (`no_rate`).
 */
export type PhisTaxCoverage = {
  country: string;
  category: PhisPaymentTaxCategory;
  row: PhisTaxRate | null;
};

export type PhisTaxCalculateInput = {
  profileKey: string;
  /** The consumer's sale: an order number, a period, an invoice. Opaque to Core. */
  reference: string;
  currency: string;
  basis: PhisPaymentPricingBasis;
  /** `YYYY-MM-DD` in the Site's time zone whose rates apply; absent or `null`: today. */
  taxDate?: string | null;
  /** Country required; region and postal code where the profile's `location` needs them; tax ids as entered. */
  customer: PhisPaymentCustomerDetails;
  /** What a validated tax id does at this sale; the consumer's destination decides, the profile must offer it. */
  businessTaxIds: PhisPaymentBusinessTaxIdHandling;
  /** At most 200, by the bounds of PAYMENTS.md section 12. No reference may be `shipping`. */
  lineItems: readonly PhisPaymentLineItem[];
  shipping: { minor: string; taxCategory: "shipping" } | null;
  /** At most 20; Core spreads them over the lines before any engine is asked. */
  discounts: readonly PhisPaymentDiscount[];
  /**
   * Location evidence besides the address (EU digital supplies); stored with the transaction. `ipCountry`
   * is what the consumer looked up from `PhisAddonRequestContext.client.ip`, never the address itself.
   */
  evidence?: { ipCountry: string | null } | null;
};

export type PhisTaxCalculationLine = {
  /** The line item's reference, or `shipping`. */
  reference: string;
  taxCategory: PhisPaymentTaxCategory;
  /** The line after its share of the discounts, in the calculation's basis. */
  amountMinor: string;
  taxMinor: string;
  /** Display only. */
  rate: string | null;
  /** "CH", "DE", "US-CA". */
  jurisdiction: string | null;
  taxability: PhisTaxability;
  /** The tax's name as the engine gives it ("MWST", "VAT", "Sales tax"), in the engine's words; absent or `null` where it gives none. */
  label?: string | null;
};

/** Bit flags of `PhisTaxCalculation.flags` and `PhisTaxTransaction.flags`. */
export const PhisTaxCalculationFlag = {
  /** At least one line is `reverse-charge`. */
  ReverseCharge: 1 << 0,
  /** At least one line is zero for want of a registration (`not-registered`). */
  NotRegistered: 1 << 1,
} as const;

/**
 * The tax of one sale as calculated; counts for nothing until recorded. `base`, `additions` and `total` are
 * the payment's arithmetic: `base` is exactly what `payments:v1` calls the base amount of the same lines,
 * shipping and discounts, so a consumer shows a calculation with the code that shows a payment's totals.
 *
 * Reuse: an input whose canonical fingerprint equals that of a calculation by the same consumer and profile,
 * made less than 60 minutes ago with the same tax date, answers that calculation without asking the engine.
 */
export type PhisTaxCalculation = {
  id: PhisTaxCalculationId;
  profileKey: string;
  providerKey: string;
  reference: string;
  currency: string;
  basis: PhisPaymentPricingBasis;
  taxDate: string;
  customer: PhisPaymentCustomerDetails;
  /**
   * The tax id that was asked to decide a reverse charge, with its check; `null` where none was given or
   * `businessTaxIds` is `charge`. A check that is not `valid` leaves the lines taxed.
   */
  taxId: PhisTaxIdCheck | null;
  /** Who sells, as printed: home country and the tax id of the jurisdiction taxed (else the home one). */
  seller: { country: string; taxId: string | null };
  lines: readonly PhisTaxCalculationLine[];
  /** One `tax` addition per jurisdiction and rate: `collectedBy: "merchant"`, `Inclusive` under `final`. */
  additions: readonly PhisPaymentAddition[];
  /** Lines plus shipping minus discounts: the payment's base amount. */
  base: PhisPaymentMoney;
  tax: PhisPaymentMoney;
  /** What the customer pays: `base` under `final`, `base + tax` under `net`. */
  total: PhisPaymentMoney;
  /** Until when it can be recorded (the engine's `calculationSeconds`). */
  expiresAt: string;
  /** `PhisTaxCalculationFlag`. */
  flags: number;
};

/**
 * A recorded tax: a `sale` (from a calculation), a `reversal` (of a sale) or a `reinstatement` (of a
 * reversal). Amounts are magnitudes; the kind says the direction. A reversal's lines name the sale's lines by
 * `reference`.
 */
export type PhisTaxTransaction = {
  id: PhisTaxTransactionId;
  /** `reinstatement`: takes one reversal back; its amounts count like a sale's, on the day it was made. */
  kind: "sale" | "reversal" | "reinstatement";
  profileKey: string;
  providerKey: string;
  /**
   * The payment's mode where a payment carried it, else the profile's. A `test` transaction never reaches
   * the Accounting report; Core refuses `stated` where a tax service's profile and the payment's differ in mode.
   */
  mode: "test" | "live";
  /** The sale's reference for a `sale`; the credit note's, refund's or write-off's for a `reversal`; the caller's for a `reinstatement`. */
  reference: string;
  /** The calculation recorded; `null` for a reversal and a reinstatement. */
  calculationId: PhisTaxCalculationId | null;
  /** The sale a reversal reverses, or the reversal a reinstatement takes back; `null` for a sale. */
  reversesId: PhisTaxTransactionId | null;
  /** When the liability arose. */
  postedAt: string;
  currency: string;
  basis: PhisPaymentPricingBasis;
  customer: PhisPaymentCustomerDetails;
  taxId: PhisTaxIdCheck | null;
  seller: { country: string; taxId: string | null };
  /**
   * Location evidence: the IP country the calculation was given, and the country that issued the payment
   * instrument (`PhisPaymentObservedTotals.instrumentCountry`), copied from the payment at capture; each
   * `null` where nobody knew it.
   */
  evidence: { ipCountry: string | null; instrumentCountry: string | null };
  lines: readonly PhisTaxCalculationLine[];
  additions: readonly PhisPaymentAddition[];
  base: PhisPaymentMoney;
  tax: PhisPaymentMoney;
  total: PhisPaymentMoney;
  /** The payment (and for a reversal the refund) that carried it; `null` for an invoice on account. */
  payment: { paymentId: PhisPaymentId; refundId: PhisPaymentRefundId | null } | null;
  /** `PhisTaxCalculationFlag`. */
  flags: number;
  createdAt: string;
};

export type PhisTaxErrorCode =
  | "invalid_input"
  | "not_found"
  | "forbidden"
  | "invalid_state"
  | "profile_unavailable"
  | "provider_unavailable"
  | "provider_rejected"
  | "idempotency_conflict"
  | "rate_limited"
  /** The rates engine has no row for a line: nothing is sold there untaxed. */
  | "no_rate"
  /** The service needs a postal code or a region the customer details lack. */
  | "location_insufficient"
  /** The profile cannot do what `businessTaxIds` asks. */
  | "business_tax_ids_unsupported"
  | "calculation_expired"
  /** The calculation was recorded under another idempotency key. */
  | "already_recorded"
  /** The reversal would take a line past zero. */
  | "reversal_exceeds"
  /** One more partial reversal than the engine's `maxPartialReversals`; reverse `all` and record anew. */
  | "too_many_reversals";

/** `validateTaxId` comes with `calculate`; `coverage` and the reads with `read`. */
export type PhisTaxGrantedOperation = "calculate" | "record" | "reverse" | "read";

export type PhisTaxProfileGrant = {
  consumerAddonId: string;
  operations: readonly PhisTaxGrantedOperation[];
  merchantActions: {
    /** Who may ask the engine again for the profile's features (`refreshTaxProfileFeatures`). Absent: nobody. */
    profileRefresh?: PhisPaymentMerchantActionPolicy;
  };
};

/**
 * `taxes:v1`. Core binds Site, consumer and profile; no grant, no access, and a profile without one is not
 * named. Nothing of it is reachable from an unverified hook.
 */
export interface PhisTaxesCapabilityV1 {
  /** The Site's tax profiles this consumer holds any grant on, retired ones too, by `profileKey`. */
  listTaxProfiles(): Promise<readonly PhisTaxProfileSummary[]>;
  /** The recorded features; the engine is never asked. Under `read`. `null` where never probed. */
  taxProfileFeatures(input: { profileKey: string }): Promise<PhisTaxProfileFeatures | null>;
  /** Asks the engine again and records the answer. A merchant action under `profileRefresh`, at most once a minute (`rate_limited`). */
  refreshTaxProfileFeatures(input: { profileKey: string }): Promise<PhisTaxProfileFeatures>;
  /**
   * For a rates profile: per country and category the row the lookup would take on `date` (absent: today),
   * or none -- what a destination form shows before anything is sold there. One answer per pair, in the
   * order asked; at most 50 countries x 7 categories. Under `read`. A tax service's profile answers
   * `invalid_state`: its coverage is `registrations`.
   */
  coverage(input: {
    profileKey: string;
    countries: readonly string[];
    categories: readonly PhisPaymentTaxCategory[];
    date?: string | null;
  }): Promise<readonly PhisTaxCoverage[]>;
  /** Under `calculate`. Changes nothing a consumer counts; takes no idempotency key. */
  calculate(input: PhisTaxCalculateInput): Promise<PhisTaxCalculation>;
  /**
   * Turns a calculation into a sale. Under `record`. Only where no payment carries the calculation -- an
   * invoice on account, at issue (owner, decision 6); a payment under `stated` is recorded by Core at capture
   * (owner, decision 2). Same key: the same transaction; another key: `already_recorded`.
   */
  record(input: {
    calculationId: PhisTaxCalculationId;
    idempotencyKey: string;
    /** When the liability arises; absent or `null`: now. Not before the tax date's day. */
    postedAt?: string | null;
  }): Promise<PhisTaxTransaction>;
  /**
   * Reverses a sale, wholly (`all`: what is left of it) or by line. A line names what the customer gets back
   * for it, tax included; Core splits it into base and tax in the original line's proportion, and the
   * reversal that empties a line takes its exact remainder. Under `reverse`. A payment's refund under
   * `stated` is reversed by Core; this is for a credit note without money back and a write-off.
   */
  reverse(input: {
    transactionId: PhisTaxTransactionId;
    idempotencyKey: string;
    /** The credit note, refund or write-off. */
    reference: string;
    lines: "all" | readonly { reference: string; minor: string }[];
  }): Promise<PhisTaxTransaction>;
  /**
   * Core's own check, whatever the profile's engine; whether and where registries are asked is Core's setting
   * (owner, decision 3). `level` is what the consumer asks: `format` for an address form, which must not wait
   * on a registry, and `registry` before a reverse charge. Under `calculate`.
   */
  validateTaxId(input: {
    type: PhisTaxIdType;
    value: string;
    country: string;
    level: "format" | "registry";
  }): Promise<PhisTaxIdCheck>;
  /**
   * Takes a whole reversal back, for one whose credit note could not be issued: what it gave back counts as sold
   * again and can be reversed anew under a new key (the taken-back reversal's own key is refused). Under
   * `reverse`. Once per reversal; the same key answers the same transaction. Refused (`invalid_state`) for a
   * sale, a reversal taken back already, one a standing document names, one that belongs to a payment's refund,
   * and under a tax service's profile, which cannot do it yet.
   */
  reinstate(input: { transactionId: PhisTaxTransactionId; idempotencyKey: string; reference: string }): Promise<PhisTaxTransaction>;
  /** The consumer's own only; `null` otherwise. Under `read`. */
  getCalculation(calculationId: PhisTaxCalculationId): Promise<PhisTaxCalculation | null>;
  getTransaction(transactionId: PhisTaxTransactionId): Promise<PhisTaxTransaction | null>;
  /**
   * The consumer's own transactions, oldest first, by `reference` or by the transaction they answer
   * (`reversesId`, which finds the reversals of one sale or the reinstatement of one reversal); exactly one of
   * the two. Under `read`.
   */
  listTransactions(input: { reference?: string; reversesId?: PhisTaxTransactionId }): Promise<readonly PhisTaxTransaction[]>;
}

/* The tax service an Add-on supplies: service kind `@phis/server/service/taxes`. */

export type PhisTaxProviderConfigV1 = {
  profileKey: string;
  mode: "test" | "live";
  accountIdentity: string | null;
};

export type PhisTaxProviderContextV1 = {
  providerKey: string;
  readCredentials(): Promise<Readonly<Record<string, string>> | null>;
};

export type PhisTaxProviderProbe = {
  accountIdentity: string;
  mode: "test" | "live";
  features: PhisTaxProviderFeatures;
};

/**
 * What Core asks a tax service to calculate: the lines after Core spread the discounts, shipping as a line
 * `shipping`, and only tax ids Core validated at the level the profile asks (none under `charge`).
 */
export type PhisTaxProviderCalculateInput = {
  currency: string;
  basis: PhisPaymentPricingBasis;
  taxDate: string;
  customer: PhisPaymentCustomerDetails;
  lines: readonly {
    reference: string;
    quantity: number;
    taxCategory: PhisPaymentTaxCategory;
    /** As `PhisPaymentLineItem.providerTaxCodes`. */
    providerTaxCodes: Readonly<Record<string, string>> | null;
    amountMinor: string;
  }[];
  signal: AbortSignal;
};

export type PhisTaxProviderCalculation =
  | { outcome: "calculated"; binding: PhisPaymentProviderBinding; lines: readonly PhisTaxCalculationLine[]; expiresAt: string }
  | { outcome: "rejected"; code: PhisTaxErrorCode };

/** Core's transaction id is the Provider's unique `reference` (Stripe requires one per account). */
export type PhisTaxProviderCommand = {
  operationId: PhisTaxOperationId;
  transactionId: PhisTaxTransactionId;
  providerIdempotencyKey: string;
  signal: AbortSignal;
} & (
  | { action: "record"; calculation: PhisPaymentProviderBinding; postedAt: string }
  | {
      action: "reverse";
      original: PhisPaymentProviderBinding;
      mode: "full" | "partial";
      /** As Core split them; empty under `full`. Magnitudes. */
      lines: readonly { reference: string; amountMinor: string; taxMinor: string }[];
      postedAt: string;
    }
);

export type PhisTaxProviderExecution =
  | { outcome: "applied"; binding: PhisPaymentProviderBinding }
  | { outcome: "rejected"; code: PhisTaxErrorCode }
  | { outcome: "unknown" };

/**
 * A tax service: computes, records and reverses for Core. It tells no rates for the table; an Add-on that
 * can also do that (`@phis/stripe`) supplies a rate source beside it, a second service kind with an
 * adapter and a configuration of its own.
 */
export interface PhisTaxProviderV1 {
  probe(input: { signal: AbortSignal }): Promise<PhisTaxProviderProbe>;
  calculate(input: PhisTaxProviderCalculateInput): Promise<PhisTaxProviderCalculation>;
  record(input: PhisTaxProviderCommand & { action: "record" }): Promise<PhisTaxProviderExecution>;
  reverse(input: PhisTaxProviderCommand & { action: "reverse" }): Promise<PhisTaxProviderExecution>;
  /** Settles an `unknown`: replays the same key within its window or finds the transaction by its reference. Never records twice. */
  recover(input: {
    command: PhisTaxProviderCommand;
    binding: PhisPaymentProviderBinding | null;
    /** As `PhisPaymentProviderV1.recover`'s: ISO instant at which Core reserved the command; not sent before. */
    submittedAt: string;
  }): Promise<PhisTaxProviderExecution>;
}

/*
 * A rate source an Add-on supplies: service kind `@phis/server/service/tax-rates`.
 *
 * A source never computes a tax and is never asked during a checkout. It proposes; a person confirms.
 * Core asks the sources on its schedule for every `Sourced` row's jurisdiction and category, writes what
 * differs into its change log as a proposed change, and changes nothing until Admin or Accountant confirms
 * it. Several sources may be installed at once; the administrator orders them in one list in Core's
 * settings, and per country and category the first source that has a rate proposes it -- a later one only
 * fills what the earlier ones lack.
 */

/** Bit flags of `PhisTaxRateSourceProbe.flags`. */
export const PhisTaxRateSourceFeatureFlag = {
  /**
   * Answers for a date ahead of today, so a change is seen before it applies (the EU's TEDB answers
   * `situationOn`); without it Core asks for today only and learns of a change on or after its day.
   */
  LooksAhead: 1 << 0,
  /**
   * Asking it costs the merchant money at the source (Stripe Tax bills each calculation), so Core shows
   * the operator what a run asks before the schedule is set.
   */
  Billed: 1 << 1,
} as const;

/** What one source covers: a country, and the categories it tells a rate for there. */
export type PhisTaxRateSourceCoverage = {
  /** ISO 3166-1 alpha-2. A source that covers regions (`US-WA`) is asked for them under their country. */
  country: string;
  categories: readonly PhisPaymentTaxCategory[];
};

/** A preset as a source names it before it is fetched. */
export type PhisTaxRatePresetSummary = {
  /** The source's own key, stable across its releases: `ch`, `eu-oss`. */
  key: string;
  /** For the operator: "Switzerland and Liechtenstein". */
  label: string;
  /** `YYYY-MM-DD`: the day the preset's rates were stated for. */
  asOf: string;
  /** ISO 3166-1 alpha-2 of every country it holds rows for. */
  countries: readonly string[];
};

/**
 * One row of a preset: a `PhisTaxRate` before it is the operator's. It carries no id, end or check;
 * `flags` may hold `ReverseChargeEligible` only. An import shows the rows before Core writes them, and from
 * then on they are the operator's rows: Core never updates them from the preset.
 */
export type PhisTaxRatePresetRow = Omit<PhisTaxRate, "id" | "validTo" | "checkedAt">;

export type PhisTaxRatePreset = PhisTaxRatePresetSummary & {
  rows: readonly PhisTaxRatePresetRow[];
};

/** What a source says about itself; Core records it for the Accounting pages and its order. */
export type PhisTaxRateSourceProbe = {
  /** The account at the source where there is one (Stripe's), else `null`. */
  accountIdentity: string | null;
  coverage: readonly PhisTaxRateSourceCoverage[];
  /** The presets it offers; empty where it offers none. */
  presets: readonly PhisTaxRatePresetSummary[];
  /** `PhisTaxRateSourceFeatureFlag`. */
  flags: number;
};

/** One answer of a rate source (`reportRates`). `rate`, `taxability` and `label` are set only for `reported`. */
export type PhisTaxRateReport = {
  jurisdiction: string;
  category: PhisPaymentTaxCategory;
  /** `unknown`: the source cannot say (not registered there, not covered); the row stays as confirmed. */
  outcome: "reported" | "unknown";
  rate: string | null;
  taxability: PhisTaxRateTaxability | null;
  label: string | null;
};

/** One configured source, as Core hands it to the factory; the key is the Site's, as a tax profile's is. */
export type PhisTaxRateSourceConfigV1 = {
  sourceKey: string;
};

export type PhisTaxRateSourceContextV1 = {
  providerKey: string;
  /** `null` for a source that needs none (a public register). */
  readCredentials(): Promise<Readonly<Record<string, string>> | null>;
};

export interface PhisTaxRateSourceV1 {
  probe(input: { signal: AbortSignal }): Promise<PhisTaxRateSourceProbe>;
  /**
   * The rate per jurisdiction and category on `date`, one answer per pair asked. Core asks only for what
   * the probe declared covered, and for a date ahead only where it declared `LooksAhead`. A source that
   * cannot answer at all throws: Core keeps every row as it was confirmed and asks again at the next run.
   */
  reportRates(input: {
    /** "DE", "FR", "US-WA". */
    jurisdictions: readonly string[];
    categories: readonly PhisPaymentTaxCategory[];
    /** `YYYY-MM-DD` the rates apply on. */
    date: string;
    signal: AbortSignal;
  }): Promise<readonly PhisTaxRateReport[]>;
  /**
   * One preset the probe named, in full, for an operator to import into a rates profile by hand. Required
   * of a source whose probe names any preset; Core never calls it otherwise.
   */
  preset?(input: { key: string; signal: AbortSignal }): Promise<PhisTaxRatePreset>;
}
