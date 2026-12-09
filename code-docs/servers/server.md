# @lowdefy/server

Production Hono server for deploying Lowdefy applications.

## Overview

The production server is a lightweight [Hono](https://hono.dev) application serving a [Vite](https://vite.dev)-built React client. It:

- Loads pre-built configuration from `./build/`
- Renders an HTML shell per page with the page config embedded as JSON (no SSR — React renders client-side)
- Handles API requests, agent streaming, and authentication (Auth.js via `@hono/auth-js`)
- Serves the content-hashed Vite client assets from `dist/client/`

## Installation

```bash
# Installed automatically by CLI
lowdefy build
```

## Scripts

```json
{
  "build": "cp package.json package.original.json",
  "build:client": "vite build",
  "build:lowdefy": "node lowdefy/build.mjs",
  "start": "node src/index.js"
}
```

`lowdefy build` runs `build:lowdefy` (config → `build/` artifacts) and then `build:client` (Vite bundles `client/main.jsx` → `dist/client/` with a `.vite/manifest.json`). `lowdefy start` runs the `start` script.

## Dependencies

### Core Lowdefy

- `@lowdefy/api` - Backend API logic
- `@lowdefy/client` - Frontend framework (including `@lowdefy/client/adapters/*` — router, Link, Head)
- `@lowdefy/helpers` - Utility functions
- `@lowdefy/layout` - Grid layout system
- `@lowdefy/node-utils` - Node utilities

### Blocks & Actions

- `@lowdefy/actions-core` - Core actions
- `@lowdefy/blocks-antd` - Ant Design blocks
- `@lowdefy/blocks-basic` - Basic blocks
- `@lowdefy/blocks-loaders` - Loading indicators
- `@lowdefy/block-utils` - Block utilities

### Framework

- `hono` + `@hono/node-server` - HTTP server (Web Standards Request/Response)
- `@auth/core` + `@hono/auth-js` - Auth.js engine and Hono integration
- `vite` + `@vitejs/plugin-react` - Client bundling
- `@sentry/node` (with `@sentry/core` for `getCapturedScopesOnSpan`), loaded only when `SENTRY_DSN` is set, + `@sentry/browser` + `@sentry/vite-plugin` - Error tracking and streamed spans
- `react` + `react-dom` (19.3.1) - the one React every app and block plugin renders with
- `pino` (via `@lowdefy/logger`)

## Directory Structure

```
server/
├── src/                       # Hono server (unbundled Node ESM)
│   ├── index.js               # Node entry: initServer(), serve(app), graceful shutdown
│   ├── initServer.js          # Shared startup: Sentry, guards, app import
│   ├── app.js                 # createApp(): routes, middleware, static, onError
│   ├── middleware/
│   │   ├── apiContext.js      # Builds the request context (replaces apiWrapper)
│   │   ├── errorHandler.js    # app.onError — serializes errors for API routes
│   │   └── sentry.js          # Credential scrub on the Sentry scope; span named by route
│   ├── routes/
│   │   ├── agent.js           # POST /api/agent/* — streams the Web Response
│   │   ├── apiPage.js         # GET /api/page/* — page config JSON for SPA nav
│   │   ├── auth.js            # /api/auth/* — authHandler + HEAD pre-check
│   │   ├── clientError.js     # POST /api/client-error
│   │   ├── endpoints.js       # /api/endpoints/* (catch-all): POST calls, GET link endpoints
│   │   ├── request.js         # /api/request/* (catch-all)
│   │   └── usage.js           # POST /api/usage
│   ├── html/
│   │   ├── template.js        # HTML shell (pre-hydration scripts, config embed)
│   │   ├── renderPage.js      # Home redirect, 404 flow, template rendering
│   │   └── getAssets.js       # Vite manifest read once at startup
│   └── lib/
│       ├── safeScriptJson.js  # Script-context JSON escaping
│       └── getPathSegments.js # Catch-all path parsing (nested ids)
├── client/                    # Vite client entry (bundled to dist/client/)
│   ├── main.jsx               # CSS imports, __LOWDEFY_CONFIG__ parse, createRoot
│   ├── App.jsx                # Providers: StyleProvider, XProvider, Auth, Sentry
│   └── Page.jsx               # Wires Client with router/Link/Head adapters, SPA nav
├── lib/
│   ├── build/                 # Build artifact loaders (fs read + deserialize)
│   │   ├── app.js / appMeta.js / auth.js / config.js / i18n.js / logger.js / theme.js
│   ├── server/
│   │   ├── fileCache.js       # LRU cache injected into the api context
│   │   ├── auth/
│   │   │   ├── getAuthConfig.js  # Wires build auth plugins into api getAuthConfig
│   │   │   └── session.js        # getAuthUser(c) → session
│   │   ├── log/               # createLogger, createHandleError, logRequest
│   │   └── sentry/            # initSentry, sentrySdk, sentryDataCollection, scrubSpan, captureSentryError, setSentryUser
│   └── client/
│       ├── createLogUsage.js
│       ├── sentry/            # @sentry/browser init + helpers
│       └── auth/              # Auth.jsx, AuthConfigured.jsx (@hono/auth-js/react)
├── lowdefy/
│   └── build.mjs              # Build orchestration
├── public_default/
├── vite.config.js
├── postcss.config.cjs         # @tailwindcss/postcss (read by Vite)
└── package.json               # "type": "module"
```

## Request Context

**File:** `src/middleware/apiContext.js`

Mounted on `/api/*` and (guarded against double-build) on the page routes. Builds the context consumed by `@lowdefy/api` functions and stores it on the Hono context:

```javascript
const context = {
  rid: uuid(),
  agents,
  appMeta,
  buildDirectory,
  config,
  connections,
  fileCache,
  headers: c.req.header(),
  i18n,
  jsMap,
  logger,
  operators,
  secrets,
  req: { url: c.req.path, method: c.req.method, hostname: c.req.header('host') },
};
context.logger = createLogger({ rid: context.rid });
context.handleError = createHandleError({ context });
context.session = await getSession(c); // skipped for /api/auth/* paths
createApiContext(context); // adds user + authorize
c.set('lowdefyContext', context);
```

## Error Handling

**File:** `src/middleware/errorHandler.js` (registered via `app.onError`)

**Hono routes handler errors to the app-level error handler at each compose dispatch level — upstream middleware `try/catch` around `next()` never sees them.** The error contract therefore lives in `app.onError`:

- API paths: `serializer.serialize(error)` with `~e.received`, `~e.stack` and `~e.configKey` stripped, returned as JSON 500 — byte-compatible with the old `apiWrapper` behavior.
- Page paths: plain `Internal Server Error` 500.
- `context.handleError(error)` (structured pino log + Sentry capture) runs for both.

**Every production entry starts through `initServer`.** `src/initServer.js` runs the startup both production entries need, in order: `initSentryServer()`, `checkEnvironmentGuards` for the current environment, then the app import (after Sentry, so instrumentation observes the module graph). Guards run before the app loads so a misconfigured start fails without importing every plugin under the wrong variables. A guard failure is captured and flushed to Sentry explicitly before it is rethrown: the Vercel launcher catches errors thrown while it imports the function entry, so no global handler would report it. The entries are `src/index.js` (Node and `lowdefy docker-output`) and the Vercel function entry that `lowdefy vercel-output` generates (`packages/cli/src/commands/vercelOutput/apiHandler.js`), which imports it dynamically after its chdir because the build artifacts are read relative to the cwd. A step added to only one entry drifts: Sentry reporting reads the SDK `initSentryServer` stored, so an entry that skips Sentry init silently drops every server event. The Vercel entry passes `initServer({ serverless: true })`, so Sentry reports errors only (no spans, no module hooks, no client reports) unless `logger.sentry.serverTracing` is `true` — see [Sentry Integration](../architecture/error-tracing.md#which-server-sdk-starts). It also flushes Sentry once each request settles and its response closes, including one that fails, through Vercel's `waitUntil`, because the function can be suspended once the response ends; the flush settles at once when the request queued nothing. WebSocket upgrades are not flushed per request. A failed guard throws out of the Vercel entry's module init, so the function fails every request rather than serving with the wrong variables. `server-dev` and `server-e2e` have no Sentry.

## Page Rendering

**Files:** `src/html/renderPage.js`, `src/html/template.js`, `src/routes/mountPageRoutes.js` (routes `GET /`, `GET /404`, `GET /:rest{.*}`)

`renderPage` takes the request path (basePath and the leading `/` removed, still encoded), not a page id:

1. Reads root config. An empty path is the app root: `getHomePath` builds the home page's path with `buildPagePath` (the home link's `pathParams` from `getHomeAndMenus` when home is the first menu link), and when no `homePageId` is configured it 302s there.
2. `getPageConfig(context, { path, urlQuery })` matches the path against `routes.json` with `matchPagePath` and loads `pages/${pageId}.json` for the match. No match, or a page the user may not open, 302s to `/404` (or to sign-in, with a `callbackUrl` of the requested path and query, for a logged-out user). `GET /404` is a fixed route ahead of the matcher and renders the 404 page config **with HTTP 404 status**.
3. Renders the HTML template, embedding `pageId`, `pathParams` and `matchedPath` with `pageConfig`, and returns `c.html(html, status)`.

The template embeds everything the client needs in one response:

- Pre-hydration **layer-order MutationObserver** script (locks `@layer theme, base, antd, components, utilities;` as the first `<head>` child against antd's prependQueue) and the **dark-mode flash prevention** script — both interpolated via `safeScriptJson`.
- `appendHead` / `appendBody` from app config injected as raw HTML.
- `<script id="__LOWDEFY_CONFIG__" type="application/json">` containing `{ pageConfig, rootConfig, session, basePath, sentryDsn }` (escaped by `safeScriptJson`).
- `<link>`/`<script type="module">` asset URLs resolved from `dist/client/.vite/manifest.json`, **read once at startup** (`src/html/getAssets.js`) — deploys must build before restarting. The page's plugin chunks (its types chunk, which carries its icons, and its import closure, `collectPageTypesAssets.js`) are preloaded alongside the main entry, plus the app-wide icons chunk for a page flagged `loadAllIcons` or `loadAllTypes` (`getPageAssets.js`).
- A server-side `<title>` from `pageConfig.properties.title`.

## Caching and Content-Security-Policy

`src/middleware/noStore.js` sets `Cache-Control: private, no-store` after the handler runs, so redirects and error responses carry it too. `app.js` registers it on `/api/page/*`, `/api/user`, `/api/request/*` and `/api/endpoints/*`, and on `/*` after the static middleware (which answers a file without calling `next()`), so it covers the page routes but not public files or `/assets/*`. Server-dev registers the same middleware on the same routes plus `/api/root`.

`config.security.contentSecurityPolicy` is resolved by the build (`build/buildSecurity/`) into `build/security.json`, always written: `{ contentSecurityPolicy: null }` when off, else `{ reportOnly, directives, nonceDirectives, websockets }`. `renderPage.js` calls `createContentSecurityPolicy` from `@lowdefy/api` (`src/csp/`) on each render, which draws a 128-bit nonce, adds `'nonce-<n>'` to the `nonceDirectives` (`script-src`; a directive that allows `'unsafe-inline'` gets none) and the page's websocket origin to `connect-src` when the app has websockets, and sets the header. `template.js` puts the nonce on its scripts, writes a `<meta property="csp-nonce">` tag, and runs `addNonceToElements` over `appendHead`/`appendBody`. The client reads the meta tag (`lib/client/getCspNonce.js`) and passes it to antd through `XProvider`'s `csp` prop; Vite reads the same tag. `style-src` defaults to `'unsafe-inline'` because antd's portal scroll lock, TextArea autosize and Watermark write styles that cannot carry a nonce. Server-dev's `renderDevPage.js` reads `security.json` per request and always allows the page's websocket origin, which Vite's hot reload socket uses.

## Link Endpoints

`src/routes/endpoints.js` (server-dev carries the same file) answers a `GET` on `/api/endpoints/*` with `runLinkEndpoint` from `@lowdefy/api`: an `Api` endpoint with `link: true` runs as the session caller and the route answers 302 to the URL it returns (or a status with no body, or 404 `{ error: 'Not found.' }` for an unknown id). This is how a page embeds a private file at a stable URL, such as an `<img>` a `TiptapInput` saved with `imageSrc`. The browser sends the image `GET` with the session cookie and no Lowdefy headers, so `stampCaller` only adds `x-lowdefy-caller` and `stampBuildId` `x-lowdefy-build` to the answer. `noStore` sets `Cache-Control: private, no-store`, so a redirect to a short-lived presigned URL is never cached. Link ids are matched by longest prefix against the `linkEndpoints.json` build artifact, so a `GET` never reaches a non-link endpoint; a `POST` to a link endpoint is refused by `callEndpoint` as a missing endpoint. Session cookies are `SameSite=Lax`, so a cross-site image load arrives signed out.

## Per-Page Plugin Chunks

The production client does not import the app-wide plugin barrels. The full build counts each page's client types while it builds the page (`createPageTypeCounters` tees every block, action and client-operator increment into a per-page counter), adds the types the page runs without naming them (`buildPages/countImpliedClientTypes.js`: block `meta.actions`/`meta.operators` for events a block registers itself, and the operators the `_js` accessors call, `build/jsAccessorOperators.js`), adds the mandatory set (`build/mandatoryClientTypes.js`), and writes one module per distinct type set to `build/plugins/pageTypes/<hash>.js` plus the registry `build/plugins/pageTypes.js` (`build/full/buildPageTypes.js`, `writePageTypes.js`). Each page carries its `typesKey`. Keys are content hashes, never page ids, so the public registry does not reveal protected pages.

Icons are the fourth category of a page's type set, inlined as data in its module. `build/full/createGetPageIcons.js` restricts the app's icons (`components.imports.icons`, from the whole-app scan in `buildIconImports`) to what the page can reach: the same text scan over the built page, the `_js` sources whose hashes the page references, its blocks' `meta.icons`, the always-bundled client icons, and the names in `menus` and `global` (every page renders or reads them). Names that only arrive at runtime (`theme.icons.include`, endpoints, server `_js`, other pages, state) stay in the app-wide `plugins/icons.js`.

`client/loadPageTypes.js` loads a page's chunk and merges it in place into the long-lived registries in `client/types.js`, which `initLowdefyContext` holds by reference. `main.jsx` awaits the first page's types before rendering (reloading once on failure, `shouldReloadForTypes.js`); `Page.jsx` awaits them on navigation before it swaps the page. `client/loadAllIcons.js` loads the app-wide icons chunk into `types.icons` once per tab (a failed load clears itself so the next miss retries); `Page.jsx` passes it to `Client`, and `createIcon` and the `data-icon` enhancer call it the first time a name is missing, drawing an empty icon of the same size (or nothing, for `data-icon`) until it settles. After one load, a missing name is unknown and draws `icon-missing`.

`_operator` calls an operator by name at runtime. `countOperators` counts the names its config fixes (a literal, the literal branches of an `_if` or `_switch`); a name read at runtime must come with an `operators` list, which is counted instead (the build fails without one) and which `_operator` enforces when it runs, so a page never calls an operator its chunk does not hold.

Dynamic content may use any type the app bundles. `resolveDynamicContent` records fragment types and, when one falls outside the page's set (`build/pageTypeSets.json`, server-only), sets `pageConfig.loadAllTypes` so the client also loads the app-wide barrels, and logs a warning naming the type to declare.

A `loadAllTypes` page also loads every icon, since the blocks outside its set draw their own. `flagIconsOutsidePage` runs the build's icon scan (`@lowdefy/build/collectIconNames`) over the resolved page and sets `pageConfig.loadAllIcons` when it names an app icon (`build/iconImports.json`, server-only) outside the page's icons, so the first render has them without a placeholder; no warning, since runtime content is expected to use such icons.

Plugin packages declare `"sideEffects": ["**/*.css"]` so a page importing one block from a package barrel does not keep the whole package. Hashed assets under `/assets/` are served `Cache-Control: public, max-age=31536000, immutable` (`app.js`, and a route in `lowdefy vercel-output`).

## SPA Navigation

First load renders from the embedded config. Navigation is client-side: `client/Page.jsx` subscribes to the custom router (`@lowdefy/client/adapters/createRouter.js` — History API, scroll restoration, `forceReload` escape hatch) and fetches `GET /api/page/<path>` (`src/routes/apiPage.js`) by the pathname without basePath, still encoded, to swap the page; the root fetches the home page's own path. The response's `pageId`, `pathParams` and `matchedPath` go to `Client` with `pageConfig`. A navigation whose path (basePath and one trailing `/` stripped) equals the shown page's `matchedPath` (only the query changes) skips the fetch and re-renders, so the page context picks up the new URL; another spelling of the same values fetches and lands on the same instance, and dynamic pages refetch on every navigation. Missing pages replace to `/404`; a network failure full-loads the path.

**Stale bundle after a deploy.** The response also carries `buildId` from `build/appMeta.json`, and the client bundle imports the same file at Vite build time. When the two differ the server was redeployed after the tab loaded, and the new config may reference `_js` functions or plugins the running bundle never shipped, so `shouldReloadForBuild` (`@lowdefy/client/shouldReloadForBuild.js`) triggers one `window.location.reload()` (the router has already pushed the target URL). It reloads at most once per server build, recorded in `sessionStorage`, so a rolling deploy answering from mixed versions cannot loop.

A tab left open across a deploy (or restored from the browser cache) keeps working on its old bundle until it navigates. `client/App.jsx` puts the bundle's `buildId` on the `lowdefy` object, and `@lowdefy/client-core`'s `request.js` sends it as `x-lowdefy-build` on every request and endpoint call. The server runs a call naming another build like any other, so a deploy never throws away a form being filled in. Payload checks belong to the request or endpoint: it validates the fields it relies on (`payloadSchema`, or a `ValidateSchema` step), as it must anyway for webhooks and other callers that send no build. An endpoint call from another build whose payload the current `payloadSchema` refuses gets the same config error as any page call, not a 409: a reload would throw away what the user entered. A breaking change to a call that open pages make ships as a planned release. `src/middleware/stampBuildId.js` sets `x-lowdefy-build` on `/api/request/*`, `/api/endpoints/*`, `/api/auth/*` and `/api/user` responses, errors included. The client keeps the build a request or endpoint answer names (`recordServerBuild`), and when it differs from the bundle's (`isBehindServerBuild`) the next navigation to another page in `client/Page.jsx` reloads onto the target URL instead of fetching `/api/page`, at most once per server build (`shouldReloadForBuild`), so a rolling deploy answering from mixed builds does not full-load every navigation. The page the user is on stays untouched until they leave it; the page input a `Link` carries does not survive that load.

The one call that cannot run is one to a request or endpoint the current build no longer has. `@lowdefy/api`'s `missingConfigError` (used by `getRequestConfig`, `getEndpointConfig` and the `InternalApi`/link refusal in `callEndpoint`) answers it with a `UserError` carrying the server's `buildId` instead of the "does not exist" `ConfigError`, and `src/middleware/errorHandler.js` sends that as a 409 `{ name, message, buildId }`. The client reloads once (`shouldReloadForBuild`'s once-per-build guard) and leaves the call's promise unsettled, so no catch action runs and nothing reaches `/api/client-error`. The check runs after the auth fork in those functions: an anonymous caller on an auth'd app still gets `AuthenticationError`, so a made-up build header lists no request or endpoint ids. The client reloads once for that 401 too when no user is rendered and the answer's `x-lowdefy-build` is another build (`shouldReloadForSignedOutBuild`). Only the top-level lookup of a page call passes the caller's build, so a missing endpoint inside a routine stays a config error, and a call naming no build or the server's own gets "does not exist" as before. `src/middleware/logOtherBuild.js` logs each call from another build at info, `event: 'ran_other_build'` when it ran or `'refused_other_build'` for the 409, with `path`, `callerBuildId` and `status`.

Auth calls are not refused either, because a session refetch on window focus would reload away unsaved input: `lib/client/auth/createFetchCheckingBuild.js` (the auth client's `customFetchImpl`) reloads only when an auth call fails and a newer build answered. It takes the bundle's build id from `lib/client/bundleBuildId.js`, kept outside the auth folder because that folder is byte-identical with server-dev's (`authTemplateSync.test.mjs`); server-dev's `bundleBuildId.js` is `null`, since its client imports no `build/appMeta.json` (each dev rebuild rewrites it) and no dev response carries `x-lowdefy-build`.

**Pages follow the caller.** `src/middleware/stampCaller.js` (server-dev carries the same file) sets `x-lowdefy-caller` on every `/api/request/*`, `/api/endpoints/*` and `/api/page/*` response, built by `callerStamp` from `@lowdefy/helpers`:

```
x-lowdefy-caller: <caller>; session=<hash>; roles=<hash>; memberships=<hash>
```

Every hash is the first 16 hex characters of SHA-256. `caller` (`callerHash`) hashes `<user id>:<organization_id>`; `session` the session id; `roles` (`rolesHash`) the JSON of the caller's sorted app roles (`_user.roles`) and sorted organization role tier (`_user.org_roles`) in the active organization, since app config can gate blocks on either; `memberships` the JSON of the sorted ids of every organization the person is a member of under the tenant policy, and of this app's organization alone under pinned, so memberships another app holds in a shared auth database never change this app's stamp. An anonymous caller is the empty string with no fields. A field the server does not know is left out: `session` for a caller with no session (an API strategy, a dev mock or headless caller), `memberships` when the member rows were not read (a session awaiting an organization). `parseCallerStamp` reads the header back into `{ caller, session, roles, memberships }`, with `null` for a missing field.

The session id and the membership list come from `resolveAuthentication` (`@lowdefy/api`), which records them on `context.authSession` (`{ id, memberOrganizationIds }`, `null` for any caller that is not a session caller). The memberships cost no extra database round trip: for a session the membership wall reads every member row of the user in one query on the `{ userId, organizationId }` member index (`readMemberships`) and picks the active organization's row from it. Past 1000 rows the active row is read on its own and `memberships` is left out of the stamp.

The client compares the stamp with the caller it renders (`lowdefy.user`), in `request.js` and `client/Page.jsx` (server-dev: `lib/client/utils/usePageConfig.js`), through `shouldReloadForCaller`. It reloads when the caller differs (`isOtherCaller`), so a sign-in as someone else or an organization switch in another tab never leaves one caller's data under another, and when the app roles or the organization role tier differ (`hasOtherRoles`), so `_user.roles`, `_user.org_roles` and role-gated blocks never show access the person has lost or hide access they gained. The tenant auth journey `a member whose organization role changes sees the new role on their next request` drives this across two browsers. A changed session or membership list with the same caller and roles does not reload. Otherwise the parsed stamp is kept on `lowdefy._internal.callerStamp` (`recordCallerStamp`), the last stamp the tab saw; `initLowdefyContext` carries it across a dev config reload, and in dev the first page config's stamp arrives before the page context is built. `shouldReloadForAuthError` also reloads on a 401 while a user is rendered (the session ended) and on a page request's 403 (the caller lost the page); an endpoint's 403 and a two-factor enrolment refusal are thrown as before. `lib/client/auth/AuthConfigured.jsx` reloads when the session names another user than the resolved caller. All of these share one loop guard, `claimCallerReload`: one reload per 10 seconds per tab, recorded in `sessionStorage` as `lowdefy.reloadedForCaller`; a second difference inside it throws an `AuthenticationError`. An auth action that navigates away (`navigateToTarget` in `createAuthMethods.js`) first calls `suppressSessionReload`, so the session provider's reloads do not race its navigation. The stamp hashes use `sha256Hex`, which implements SHA-256 itself rather than using WebCrypto, which browsers expose only on https and localhost pages, so the comparison runs synchronously on every page, plain http included.

The framework adapters passed to `@lowdefy/client` (`Components.Head`, `Components.Link`, `router`) come from `@lowdefy/client/adapters/*` — there is no framework router dependency.

## Agent Streaming

**File:** `src/routes/agent.js`

`POST /api/agent/*` parses `pageId`/`agentId` from the catch-all, validates with translated messages, and returns the Web `Response` body from `callAgent()` directly as `text/event-stream`. A `hono/body-limit` middleware enforces the 10mb request limit, and the route is excluded from compression so streaming is never buffered.

## Authentication

**Files:** `src/routes/auth.js`, `lib/server/auth/getAuthConfig.js`, `lib/server/auth/session.js`

- When `authJson.configured`, `initAuthConfig` is mounted app-wide; `getAuthConfig` (in `@lowdefy/api`) assembles providers/callbacks/events/adapter from the build plugins and adds the Auth.js v5 needs: `secret: AUTH_SECRET ?? NEXTAUTH_SECRET`, `trustHost: true`, `basePath: '/api/auth'`.
- `/api/auth/*` delegates to `authHandler()` from `@hono/auth-js`. The corporate-email **HEAD pre-check** branches inside this middleware (Hono routes HEAD requests through GET handlers, so a separate HEAD route would never match).
- Server-side sessions come from `getAuthUser(c)`; the client uses `SessionProvider`/`useSession` from `@hono/auth-js/react` (`lib/client/auth/AuthConfigured.jsx`), with `authConfigManager.setConfig({ basePath })` when a Lowdefy basePath is set.

## Unbundled ESM Constraint

The Hono server runs as plain Node ESM — server-side imports from `build/plugins/*.js` use standard Node resolution. Two consequences:

- `lib/build/*.js` artifact loaders read JSON with `fs.readFileSync` + `serializer.deserialize` (no JSON import attributes); client code imports the `build/*.json` files directly through Vite instead.
- Plugin package subpath exports must resolve to **files**, not directories. A `"./*": "./dist/*"` wildcard mapping `pkg/connections` to a `dist/connections/` directory throws `ERR_UNSUPPORTED_DIR_IMPORT` (bundlers silently completed it to `.js`). Packages need explicit entries like `"./connections": "./dist/connections.js"`.

## Vite Configuration

**File:** `vite.config.js`

- `base` from `build/config.json` `basePath`; `build.outDir: 'dist/client'`; `build.manifest: true`; input `client/main.jsx`.
- `define: { 'process.env.NODE_ENV': ... }` — Vite does not replace it inside dependencies.
- `resolve.dedupe` for linked plugin packages: React, antd, dayjs and every `@lowdefy/*` package in the server's dependencies, so a plugin pinned to another release cannot bundle a second copy of the libraries whose module state the client and blocks share.
- `sentryVitePlugin` (source map upload) gated on `SENTRY_AUTH_TOKEN`.
- PostCSS (`@tailwindcss/postcss`) is read automatically from `postcss.config.cjs` — `client/main.jsx` imports `build/layer-order.css` **first**, then `build/globals.css`.

## Key Files

| File                               | Purpose                                        |
| ---------------------------------- | ---------------------------------------------- |
| `src/app.js`                       | Hono app assembly (routes, middleware, static) |
| `src/middleware/apiContext.js`     | Request context setup                          |
| `src/middleware/errorHandler.js`   | `app.onError` — serialized error contract      |
| `src/html/renderPage.js`           | Page render, home redirect, 404 flow           |
| `src/html/template.js`             | HTML shell + pre-hydration scripts             |
| `src/routes/agent.js`              | Agent streaming route                          |
| `client/main.jsx`                  | Client entry (CSS order, config parse)         |
| `lib/server/auth/getAuthConfig.js` | Auth configuration                             |
| `lowdefy/build.mjs`                | Build orchestration                            |
| `vite.config.js`                   | Client build config                            |

## Environment Variables

| Variable            | Purpose                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------- |
| `PORT`              | Server port (default: 3000)                                                               |
| `LOWDEFY_LOG_LEVEL` | Logging level (default: info)                                                             |
| `AUTH_SECRET`       | Session encryption key (`NEXTAUTH_SECRET` still honored)                                  |
| `AUTH_URL`          | App URL for OAuth (`NEXTAUTH_URL` still honored; usually auto-detected via `trustHost`)   |
| `SENTRY_DSN`        | Sentry DSN — used server-side and passed to the client at runtime via the embedded config |
| `SENTRY_AUTH_TOKEN` | Enables source map upload during `vite build`                                             |
