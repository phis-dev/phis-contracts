/**
 * The request headers phis and the site UI must spell the same way.
 *
 * These names are a wire protocol between processes that deploy independently. phis reads them in
 * its guards and route handlers; the site UI writes them in its proxies, gateways and browser widgets.
 * A disagreement is not a type error and not a failing test -- it is a 403 from `guardApiV1` or a 400
 * from `requireSiteFromExplicitKeyRequest`, at runtime, in whichever direction the mismatch happens to
 * point.
 *
 * They were string literals in both repositories before this file existed, eighty-odd of them, and the
 * one place that had bothered to name a constant named it in only one of the two. Renaming the prefix
 * from `x-phi-` to `x-phis-` is what made that visible; the point of collecting them here is that the
 * next such change is one edit rather than a search.
 */

/** Carries the public or internal API token on every `/api/v1/*` request. */
export const PHIS_TOKEN_HEADER = "x-phis-token" as const;

/**
 * Names the Site a request is scoped to, and is the only thing that does.
 *
 * There is deliberately no host, origin or referer fallback: those are caller-controlled, so a request
 * without this header could otherwise claim any Site whose hostname it spoofed.
 */
export const PHIS_SITE_KEY_HEADER = "x-phis-site-key" as const;

/** Names the CMS area a media request acts in, which decides what the actor may reach. */
export const PHIS_AREA_HEADER = "x-phis-area" as const;

/**
 * Hand the original request path and query from the site proxy to the server helpers behind it.
 *
 * Both are set and read inside the site runtime and never reach phis; they exist because a Server
 * Component cannot otherwise see the URL the proxy rewrote.
 */
export const PHIS_REQUEST_PATH_HEADER = "x-phis-request-path" as const;
export const PHIS_REQUEST_SEARCH_HEADER = "x-phis-request-search" as const;

/**
 * Marks a request the site UI's form relay forwards for a visitor.
 *
 * The relay calls phis with the internal token, and the internal token is exempt from the per-address
 * limit because it measures a Site runtime rather than a person. This header tells phis that behind this
 * one request stands a single visitor, so `guardApiV1` counts their submissions -- by session, or by
 * address where there is none. Anybody may send it; all it can do is put the sender under a limit.
 */
export const PHIS_FORM_RELAY_HEADER = "x-phis-form-relay" as const;

/**
 * The route a Site answers on its own port while it takes requests: `200` ready, `503` drained or starting.
 * The Site (`@phis/ui`) serves it, and phis writes it into the health checks and the local-only rule of the
 * web server files (`phis site config nginx|apache|caddy`), so both name it from here.
 */
export const PHIS_SITE_READY_PATH = "/api/site/ready" as const;

/** A member's token on `/api/site/*`; the Site process passes it on for a direct local caller only. */
export const PHIS_MEMBER_TOKEN_HEADER = "x-phis-member-token" as const;

/** Set by the transport host alone: the address that connected to it. Its presence makes Core demand a Site's key. */
export const PHIS_TRANSPORT_ADDRESS_HEADER = "x-phis-transport-address" as const;

/** The Site's key on a request it relays from outside (`/api/v1/hooks/*`): says who relays, never "from inside". */
export const PHIS_RELAY_TOKEN_HEADER = "x-phis-relay-token" as const;
