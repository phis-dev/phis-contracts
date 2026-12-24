/**
 * A member's token: how a person lets a program act on their Site under their own rights, narrowed by scope
 * bits. Core issues and checks it, `phis-site` sends it, `@phis/ui` shows it and passes it on
 * (`PHIS_MEMBER_TOKEN_HEADER` in `/http`).
 */

/** What a member's token may do; it never does more than the member may. */
export const PhiMemberTokenScope = {
  /** Builder, Editor and Media reads, no personal data. */
  Read: 1 << 0,
  /** Texts, entries, page titles, translations. */
  Content: 1 << 1,
  /** Pages, Areas, Module selection, Theme, Navigation. */
  Structure: 1 << 2,
  /** Makes any of it live. */
  Publish: 1 << 3,
  /** People, roles, grants. */
  Members: 1 << 4,
  /** Locales, Add-on settings, Add-on requests. */
  Settings: 1 << 5,
  /** Add-on commands, as oneself. */
  Commands: 1 << 6,
  /** Uploads, folders, CDN files. */
  Media: 1 << 7,
} as const;

/** Every bit `PhiMemberTokenScope` names. */
export const PHI_MEMBER_TOKEN_SCOPE_MASK = 255;

/** Bits of `phis.user_site_tokens.flags`. */
export const PhiMemberTokenFlag = { OperatorIssued: 1 << 0 } as const;

export const PHI_MEMBER_TOKEN_PREFIX = "phismt" as const;
/** `phismt_<token id, 32 hex>_<secret, 64 hex>` */
export const PHI_MEMBER_TOKEN_PATTERN = /^phismt_([0-9a-f]{32})_([0-9a-f]{64})$/;
export const PHI_MEMBER_TOKEN_DAYS_DEFAULT = 90;
export const PHI_MEMBER_TOKEN_DAYS_MAX = 365;
export const PHI_MEMBER_TOKEN_LABEL_MAX = 128;
/** Live tokens of one member on one Site. */
export const PHI_MEMBER_TOKENS_MAX = 10;

export type PhiMemberTokenView = {
  id: string;
  label: string;
  /** `PhiMemberTokenScope`. */
  scopeFlags: number;
  /** `PhiMemberTokenFlag`. */
  flags: number;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  lastUsedAddress: string | null;
};

/** As a Site Admin sees it: whose it is. */
export type PhiSiteMemberTokenView = PhiMemberTokenView & { userId: number; name: string; email: string };

/** Answered once, when the token is made. */
export type PhiMemberTokenIssued = { token: string; view: PhiMemberTokenView };

/** What a token answers about itself. */
export type PhiMemberTokenSelf = {
  site: string;
  userId: number;
  email: string;
  roleTags: readonly string[];
  view: PhiMemberTokenView;
};

/** What `GET /api/v1/auth/account/tokens` answers: one's own tokens. */
export type PhiMemberTokenListAnswer = {
  tokens: readonly PhiMemberTokenView[];
  /** `PhiMemberTokenScope`: what the person's roles give today. A wider scope is accepted and has no effect. */
  allowedScopeFlags: number;
};

/** What `GET /api/site/admin/member-tokens` answers. */
export type PhiSiteMemberTokenListAnswer = { tokens: readonly PhiSiteMemberTokenView[] };

/** What `POST /api/v1/auth/account/tokens` takes; it answers `PhiMemberTokenIssued`. */
export type PhiMemberTokenCreateInput = {
  /** At most `PHI_MEMBER_TOKEN_LABEL_MAX` characters. */
  label: string;
  /** `PhiMemberTokenScope`. */
  scopeFlags: number;
  /** At most `PHI_MEMBER_TOKEN_DAYS_MAX`. */
  days: number;
  /** The second factor, given for this token alone; a recovery code is none. */
  factor:
    | { method: "totp"; code: string }
    /** `response`: the browser's answer (`AuthenticationResponseJSON`) to the options of `.../tokens/options`. */
    | { method: "passkey"; response: Record<string, unknown> };
};

/** The `code` of a refusal of the account's token routes. */
export type PhiMemberTokenAccountErrorCode =
  /** 403: the person holds no Core role on the Site. */
  | "staff_only"
  /** 400. */
  | "invalid_token_input"
  /** 401: the code or passkey given is not theirs, or is used up. */
  | "factor_refused"
  /** 409: the account has no second factor to give. */
  | "second_factor_required"
  /** 409: the factor given, or every one the account has, was set up after this session began. Sign in with it first. */
  | "factor_too_new"
  /** 409: `PHI_MEMBER_TOKENS_MAX` live ones exist. */
  | "too_many_tokens";

/** Why a request carrying a token was refused as such, before the member's own rights were asked. */
export type PhiMemberTokenErrorCode =
  /** 401: unknown, revoked, another Site's, disabled account. */
  | "member_token_invalid"
  /** 401. */
  | "member_token_expired"
  /** 403: no token opens this route. */
  | "member_token_route"
  /** 403, with `neededScopeFlags`. */
  | "member_token_scope"
  /** 403: not a direct local caller holding the Site's key. */
  | "member_token_not_local"
  /**
   * 403: the route is open to the token, this act is not. No token changes an account's e-mail address or
   * sends its password mail, whatever its scope: that would outlive the token's revocation.
   */
  | "member_token_account_access"
  /**
   * 403: the write would give or take away the Admin or Maintainer role. No token does that, whatever its
   * scope; a signed-in Admin does it in the browser.
   */
  | "member_token_role_reserved";

/** The body of such a refusal. */
export type PhiMemberTokenRefusal =
  | { error: string; code: Exclude<PhiMemberTokenErrorCode, "member_token_scope"> }
  /** `neededScopeFlags`: every `PhiMemberTokenScope` bit the route asks for. */
  | { error: string; code: "member_token_scope"; neededScopeFlags: number };
