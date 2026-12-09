# @lowdefy/api

Server-side API handler for Lowdefy applications. Executes requests, manages connections, and handles authentication context.

## Purpose

This package provides the server-side logic that:

- Executes data requests against configured connections
- Handles custom API endpoints
- Manages authentication/authorization context
- Serves page and menu configurations to the client

## Key Exports

```javascript
import {
  callEndpoint, // Execute custom API endpoints
  callRequest, // Execute data requests
  createApiContext, // Create server context with auth info
  createInjectedApiContext, // The same for an injected caller, with the organization policy and the gate's enforcement facts from auth.json
  getHomeAndMenus, // Fetch menu configuration
  getAuthConfig, // Auth.js configuration
  getPageConfig, // Fetch page configuration
  getRootConfig, // Fetch app root configuration
  logClientError, // Process client errors with schema validation
  ConfigurationError,
  RequestError,
  ServerError,
} from '@lowdefy/api';
```

## Architecture

### Request Flow

```
Client Action (Request)
        │
        ▼
┌───────────────────┐
│   callRequest()   │
└───────────────────┘
        │
        ▼
┌───────────────────┐     ┌────────────────────────┐
│ getRequestConfig  │────▶│ Read from build output │
└───────────────────┘     └────────────────────────┘
        │
        ▼
┌───────────────────┐
│authorizeRequest() │  ◀── Check user roles/permissions
└───────────────────┘
        │
        ▼
┌───────────────────┐
│  getConnection()  │  ◀── Load connection handler (MongoDB, HTTP, etc.)
└───────────────────┘
        │
        ▼
┌───────────────────┐
│evaluateOperators()│  ◀── Resolve _secret, _user, etc. in connection/request
└───────────────────┘
        │
        ▼
┌───────────────────┐
│  validateSchemas  │  ◀── Validate connection/request properties
└───────────────────┘
        │
        ▼
┌───────────────────┐
│callRequestResolver│  ◀── Execute the actual database/API call
└───────────────────┘
        │
        ▼
    Response
```

### Endpoint Flow (Custom API)

Endpoints allow multi-step server-side routines:

```
Client Action (Endpoint)
        │
        ▼
┌───────────────────┐
│  callEndpoint()   │
└───────────────────┘
        │
        ▼
┌───────────────────┐
│getEndpointConfig()│
└───────────────────┘
        │
        ▼
  InternalApi or link? ──yes──▶ throw "does not exist"
        │ no
        ▼
┌───────────────────┐
│authorizeEndpoint()│
└───────────────────┘
        │
        ▼
┌───────────────────┐
│   runRoutine()    │  ◀── Dispatch by prefix: request:, endpoint:, control
└───────────────────┘
     │          │
     ▼          ▼
 handleRequest  handleEndpointCall
     │              │
     │              ▼
     │          invokeEndpoint ──▶ runRoutine (child)
     │              ▲
     │              │
     │       callApi (resolver-side, constructed in callRequestResolver)
     ▼
   Response/Error
```

`invokeEndpoint` is the shared chokepoint for endpoint-to-endpoint calls. Both the routine `CallApi` step (via `handleEndpointCall`) and the resolver-side `callApi` function (constructed in `callRequestResolver` and passed into the request resolver argument bag) flow through it. The routine-step path wraps the returned envelope with `addStepResult` and status mapping; the resolver path throws on `error`/`reject` and returns the response otherwise.

### Agent Flow

Agents handle AI chat with streaming responses:

```
Client (AgentChat block)
        │
        ▼
POST /api/agent/{pageId}/{agentId}?conversationId=...
Body: { messages: UIMessage[], urlQuery }
        │
        ▼
┌───────────────────┐
│   callAgent()     │
└───────────────────┘
        │
        ▼
┌───────────────────┐     ┌──────────────────────────────┐
│ getAgentConfig()  │────▶│ Read from agents/{id}.json   │
└───────────────────┘     └──────────────────────────────┘
        │
        ▼
┌───────────────────┐
│getAgentResolver() │  ◀── Get agent type (ClaudeAgent, OpenAIAgent, etc.)
└───────────────────┘
        │
        ▼
┌───────────────────┐
│evaluateOperators()│  ◀── Resolve _secret, _user in agent properties, then the
└───────────────────┘      agent type's prepareProperties (providerOptions)
        │
        ▼
┌───────────────────┐
│  getConnection()  │  ◀── Load AI provider (Anthropic, OpenAI, Google)
└───────────────────┘
        │
        ▼
┌───────────────────┐
│ resolver(context) │  ◀── Calls handleAgentChat in @lowdefy/ai-utils
└───────────────────┘
        │
        ▼
   Streaming Response (text/event-stream)
```

The steps from `getAgentConfig()` to `getConnection()` are `loadAgent`, which returns a new agent config and never writes onto the cached one. The resolver context includes `callEndpoint` (for tool execution) and `prepareSubAgent` (runs `loadAgent` for a sub-agent, for the same caller).

See [Agent System Architecture](../architecture/agent-system.md) for the complete flow.

## Key Modules

### `/context/`

| Module                        | Purpose                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `createApiContext.js`         | Initializes context with user session, state, and helper functions (steps/payload live on routineContext, not here) |
| `createInjectedApiContext.js` | `createApiContext` for a caller no auth engine resolved; see [Injected callers](#injected-callers)                  |
| `createAuthorize.js`          | Creates authorization checker for role-based access                                                                 |
| `createReadConfigFile.js`     | Utility to read build output files                                                                                  |
| `createEvaluateOperators.js`  | Server-side operator evaluation; accepts `steps`/`payload` per call for routine isolation                           |
| `errors.js`                   | Error types: ConfigurationError, RequestError, ServerError                                                          |

#### Injected callers

An injected caller is one no auth engine resolved: the dev server's mock and headless users and its data-session requests, the e2e server's cookie user (or no cookie), and a test harness user. `createApiContext` reads `context.organization` and `context.authEnforcement` from what the auth engine retained, so with no engine it leaves both null. `createInjectedApiContext(context, { authJson })` calls `createApiContext` and then takes both from the built `auth.json`, so the caller meets the gate production's caller does:

- `context.authEnforcement` (`pagesProtectedByDefault`, `twoFactorEnrolPageId`, `twoFactorRequired`) when `authJson.configured` is true, through `routes/auth/createAuthEnforcement.js`, the one mapping `registerAuthEnforcement` also uses. `context.authorizeOutcome` closes over the facts it was built with, so it is built again.
- `context.organization = { policy, pinned: null }` when the app declares organizations, so the tenant wall engages under `policy: tenant`.

With the facts set, a signed-out injected caller is told to authenticate (`AuthenticationError`) for a missing or internal request or endpoint, gets `unauthenticated` for an unknown path when unlisted pages are protected, and a caller carrying `two_factor_enrolled: false` gets `enrol_required` under `twoFactor.required`. A caller with no `two_factor_enrolled` key passes the enrolment floor, as an API strategy caller does. An app with no auth configured keeps the null facts and the null organization. `server-dev` (`lib/server/createLowdefyContext.js`, when no engine ran), `server-e2e` (`src/middleware/apiContext.js`) and `@lowdefy/test-utils` call it; `@lowdefy/server` never does.

### `/routes/request/`

| Module                    | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `callRequest.js`          | Main entry point for request execution                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `authorizeRequest.js`     | Check if user can execute this request                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `getRequestConfig.js`     | Load request definition from build output                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `getConnectionConfig.js`  | Load connection definition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `getConnection.js`        | Get the connection handler (e.g., MongoDB client)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `evaluateOperators.js`    | Resolve operators in connection/request properties                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `checkConnectionRead.js`  | Verify read permissions on connection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `checkConnectionWrite.js` | Verify write permissions on connection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `validateSchemas.js`      | Validate properties against connection/request schemas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `resolveTenancy.js`       | Resolve the tenant verdict (`{ field, value }`, filter and stamp) and the unscoped guard (`{ field, readOnly }`) in one call, so no call site (page request, routine step, webhook verifier, websocket) can take the verdict and miss the guard. A `tenant: none` request on a scoped connection only reads: a write request type (`writes`, from the resolver's `meta.checkWrite`) is refused, and the guard is `readOnly: true`. A `tenant: shared` connection the build marked `walled` gets the write guard (`readOnly: false`). A caller-less write with no bound organization fails with `TenantIntegrityError`; a caller-less read with `AuthenticationError`. |
| `callRequestResolver.js`  | Execute the resolver function. Constructs `callApi` (closing over `context` + `endpointDepth`) and threads it into the resolver argument bag. Lowdefy errors pass through unchanged; raw errors wrap into `RequestError` / `ServiceError`.                                                                                                                                                                                                                                                                                                                                                                                                                            |

### `/routes/endpoints/`

| Module                        | Purpose                                                                                                                                                                                                                                                                                                                |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `callEndpoint.js`             | HTTP entry point for endpoint execution; blocks `InternalApi` and `link: true`                                                                                                                                                                                                                                         |
| `runRoutine.js`               | Dispatch steps by ID prefix: `request:`, `endpoint:`, control. Catch sets `error.handled = true` so a single error crossing multiple `runRoutine` boundaries (e.g. a deep `callApi` chain) triggers `context.handleError` exactly once.                                                                                |
| `handleRequest.js`            | Execute a database/API request step                                                                                                                                                                                                                                                                                    |
| `handleRenderNotification.js` | Execute a `RenderNotification` step: interpolate + validate + resolve links + render one notification to `{ subject, title, preview, html, text, data }`. Does not store or send. See [Notification Rendering](../architecture/notifications.md).                                                                      |
| `handleEndpointCall.js`       | Execute a `CallApi` step. Evaluates operator-form `endpointId` / `payload`, calls `invokeEndpoint`, then maps the returned envelope (`addStepResult` + status mapping).                                                                                                                                                |
| `invokeEndpoint.js`           | Shared helper: depth check → load config → authorize → build child `routineContext` → `runRoutine`. Used by `handleEndpointCall` (routine `CallApi` step) and `callApi` (resolver-side, constructed in `callRequestResolver`).                                                                                         |
| `addStepResult.js`            | Store step results in `routineContext.steps`                                                                                                                                                                                                                                                                           |
| `getEndpointConfig.js`        | Load endpoint config from build artifacts                                                                                                                                                                                                                                                                              |
| `authorizeApiEndpoint.js`     | Check user access to endpoint                                                                                                                                                                                                                                                                                          |
| `runLinkEndpoint.js`          | GET entry for `link: true` endpoints: matches path segments against `linkEndpoints.json` (longest id first, `matchLinkEndpoint`), authorizes the session caller (401/403, no body), runs the routine with `{ path, query }`. Unknown id: 404, or 401 to an anonymous human on an auth'd app.                           |
| `createLinkAnswer.js`         | A link route's answer: 302 to the returned URL, a `:reject` status, 400, or a fixed 500. A `:return` that is no absolute http(s) URL or origin path (`//host` refused) logs a `ConfigError`.                                                                                                                           |
| `control/`                    | Control flow handlers (if, for, try, switch, return, etc.). `controlThrow` and `controlReject` build `UserError` so routine-step and JS-boundary surfaces carry the same class for user-authored failures. `controlSetState` writes to `routineContext.state` — state is scoped to the routine frame, not the request. |

### `/routes/agent/`

| Module                | Purpose                                                         |
| --------------------- | --------------------------------------------------------------- |
| `callAgent.js`        | Main entry point for agent chat execution with streaming        |
| `getAgentConfig.js`   | Load agent definition from build artifacts (`agents/{id}.json`) |
| `getAgentResolver.js` | Load agent type resolver from plugin registry                   |
| `loadAgent.js`        | Load an agent or sub-agent for one caller, onto a new object    |

### `/routes/auth/`

Handles Auth.js configuration retrieval.

| Module                                | Purpose                                                     |
| ------------------------------------- | ----------------------------------------------------------- |
| `callbacks/createSessionCallback.js`  | Assembles session from OIDC claims, userFields, and plugins |
| `callbacks/validateSessionRoles.js`   | Validates `session.user.roles` is an array of strings       |
| `callbacks/createJWTCallback.js`      | JWT token assembly                                          |
| `callbacks/addUserFieldsToSession.js` | Maps provider fields to session via `auth.userFields`       |
| `callbacks/addUserFieldsToToken.js`   | Maps provider fields to JWT token via `auth.userFields`     |
| `callbacks/createCallbackPlugins.js`  | Filters callback plugins by type                            |

**Email-code send cap (apps with a mobile section).** `requestHooks/createEmailSendLimit.js` caps sign-in and password-reset codes at 5 per 15 minutes. It counts in the auth database's verification records, so every instance shares the count. Each send takes a slot (`reserveSendSlot`): the record is written first and the count read after, so parallel sends never pass the cap. A per-address cap alone lets anyone who knows an address keep its person out of code sign-in. So:

- A phone sends its device key (`x-lowdefy-device-key`, a random secret in the shell's secure storage that survives sign-out).
- A send with a key counts against its own (address, device) cap.
- A phone that signed in by code with the address before skips the address's cap. `mobile/createKnownDeviceHook.js` records it, hashed, for 90 days: a request after-hook registered after the two-factor challenge, so only a sign-in that kept its session counts.
- An address has one live code, and a few wrong tries kill it. A known phone that asks for a code holds it until it expires (`requestHooks/holdEmailCode.js`). `createEmailCodeHolderGate` then refuses every other try as a wrong code, before Better Auth counts it. With a mobile section, Better Auth's `resendStrategy` is `reuse`, so another send resends the live code and moves its expiry and the hold on. While a phone holds the code, the same person signing in from a browser gets "invalid code" until it expires.
- Browsers, new phones and made-up keys count against the address cap, so a stranger can still hold off a new phone or a browser for up to 15 minutes, but not a known phone.
- On a 429 the shell's sign-in screen moves to the code step, so a code already sent can still be used.
- The server stores only the key's SHA-256 (`mobile/readDeviceKeyHash.js`), and only for requests that are a shell's own (`isNativeAuthRequest`).

### `/routes/auth/organizations/`

| Module                                  | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `createActiveOrgPolicyHook.js`          | `session.create` hook applying the active-organization policy, including the tenant signup mint under `create: auto`, which tries `org-<userId>`, then `-2`, `-3` and on, through `mintOrganization`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `mintOrganization.js`                   | Writes an organization and its creator's owner row (with `creatorAppRoles`), shared by the signup mint and `provisionOrganization`. The organization is written with server-only `mintPending` and `mintCreatorId` markers, then the owner row, then the marker is cleared; only a marked organization whose mint is the same creator's and in progress (under ten minutes old, no other member) is joined as owner, another creator's marker is left alone, and any other marker is cleared as stale. Lost races on the unique slug or member index are recovered by reading the winner's row.                                                                                                                    |
| `provisionOrganization.js`              | The `CreateOrganization` step's write, passed to every auth step by `handleAuthStep`. Awaits `ensureAuthIndexes`, then writes through `mintOrganization` with a creator or as one unmarked write without; returns `null` for a slug another organization holds. Strips the marker fields and parses `metadata` so the result matches the org plugin's endpoint output.                                                                                                                                                                                                                                                                                                                                             |
| `ensureAuthIndexes.js`                  | Ensures the unique indexes the organization writes rely on (organization `slug`, member `(userId, organizationId)`) through the auth adapter's `adapter.options.ensureUniqueIndexes` capability. Run at startup by `getBetterAuth` and awaited by the signup mint, which refuses with 503 `ORGANIZATION_SETUP_UNAVAILABLE` without them, and by `provisionOrganization`, which throws the index error. Success is kept per auth instance (no database read per mint); a failure is logged once and kept for a 30 s cool-down, during which mints are refused without touching the database, then one retry. Startup rather than build/CLI because only the running server reliably reaches the database it serves. |
| `ensureOrganization.js`                 | Ensure-by-slug seeding of the pinned organization (id = slug).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `createAcceptExistingMemberHook.js`     | Request `hooks.before` on `/organization/accept-invitation` (registered in `requestHooks/buildRequestHooks.js`). When the caller already holds a member row in the invitation's organization, it marks the invitation accepted (compare-and-set on `pending`), sets the organization active only if the session has none, and answers `{ invitation, member }` without touching the membership. Everything the route would refuse first falls through to the route.                                                                                                                                                                                                                                                |
| `isActiveMember.js`                     | The one membership predicate: a member row admits its holder only when it is not `suspended`. Read by `resolveMemberCaller`, `readMemberships` (the caller stamp's organizations), both sign-in policies, the tenant signup mint (`mintOrganization` hands back only an unsuspended membership), `isEmailAdmitted`, `createMcpAccessTokenClaims`, `createAcceptExistingMemberHook` (never makes a suspended organization active) and the auth-step floor's caller check. The floor's `targetUser` check reads any row, so administrators still reach a suspended member. `SuspendMember`/`UnsuspendMember` (plugin-better-auth) write the flag; `SuspendMember` refuses an owner.                                  |
| `createSuspendedMemberGate.js`          | Request `hooks.before` on every `/organization/*` client endpoint except the few that need no membership (`MEMBERSHIP_FREE_PATHS`), so an endpoint the plugin adds later is closed by default (tenant only; pinned disables them). Gathers every organization the request could act in (id, slug, a cancelled invitation's organization, else the active one) and refuses with the endpoint's own `USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION` if the caller is suspended in any (`readSuspendedOrganizationIds`, which reads suspended rows only). Clearing the active organization passes.                                                                                                                         |
| `createSuspendedOrganizationsFilter.js` | Request `hooks.after` on `/organization/list` (tenant only): drops organizations the caller is suspended in (`readSuspendedOrganizationIds`) from `ListOrganizations`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `createBeforeUpdateMemberRoleHook.js`   | The organization plugin's `beforeUpdateMemberRole` hook: refuses making a suspended member an owner (`SUSPENDED_MEMBER_CANNOT_BE_OWNER`). With `SuspendMember` refusing owners, no suspended row holds owner, so the plugin's owner guards, which count every owner row, stay exact. Runs inside the endpoint, so it covers the `UpdateMemberOrgRole` step and the tenant client call.                                                                                                                                                                                                                                                                                                                             |

### `/routes/page/`

Serves page configuration to the client.

**Matching a path to a page.** `matchPagePath({ routes, path })` (in `@lowdefy/node-utils`, so the server-dev page route and the journey tools share it) is the one matcher from a request path (`basePath` and the leading `/` removed) to `{ pageId, pathParams }`, or `null`. `routes` is the build's `routes.json`, `[{ pageId, path, auth }]`, where `path` is the page's pattern or, for a page without one, its id. The matcher strips one trailing `/`; any other empty segment, a segment that fails `decodeURIComponent`, and a segment that decodes to `.` or `..` match nothing. Each segment is decoded once, so a `%2F` inside a value survives as `/`, and callers pass the path still encoded. Candidates are the patterns with the same segment count whose fixed segments equal the decoded segments (case-sensitive); walking left to right, at the first position where they differ a fixed segment beats a placeholder. The build refuses ties, so one candidate is left. The routes are grouped by segment count once per `routes` array.

`getPageConfig(context, { path, urlQuery })` matches the path, then reads `pages/${pageId}.json` by the matched id and authorises it. It returns `{ status, pageId, pathParams, pageConfig }`: `pageConfig` on `ok` only, `pageId` and `pathParams` whenever the path matched. An unmatched path answers as an unknown page id did: `unauthenticated` under `pagesProtectedByDefault` for a signed-out caller, else `not_found`. A dynamic page's `resolveDynamicContent` gets `pathParams`, and each `Dynamic` endpoint's payload carries it next to `urlQuery`.

**Dynamic content (`routes/page/dynamic/`).** `resolveDynamicContent` calls each `Dynamic` block's endpoint in-process with `literalData` (`@lowdefy/operators` `createLiteralData`: the block's policy id, the app's client operator names from `plugins/clientOperators.json`, and the data-tracking state). The endpoint's `:return` is the trust boundary between data and page config:

- `ServerParser` scans every non-pass-through operator result for anything the client would run as an operator (`getPossibleOperators`, the one rule every check shares: vanishing siblings count, keys that name no client or server operator, such as `_score`, are data) and marks the result's tracked objects (a string `type` or a client operator key) as data by identity (`markDataObjects`). The copying reads carry the marks to their copies: `_get` and `_args` by position in what they read (`markCopiedData`), and a `_function` body that holds data by content digest as each call parses its copy (`indexDataShapes`, `markDataShape`). An object `_object.assign` merges data into becomes data too. Nothing else is matched by content, so an object built from `:return` config is never data, whatever it equals.
- `controlReturn` then runs `checkLiteralContent` on the finished `:return`: without a policy, a block or action (walked through slots, areas, skeletons, events and control branches) that is data is refused; under any policy, data that the client could run as an operator after a merge is refused.
- `checkDynamicContent` applies the policy (`policy/checkPolicy.js`) and builds the fragment. The policy judges URLs by the block schema's `urlKind` marks (`policy/collectSchemaKinds.js`, which reads every keyword in one walk) (`urlKind: false` opts a URL-named property out) and falls back to key names for every value no schema marks. A value is a URL only where it is used as a link (a `urlKind` mark or URL key). `textKind` marks how a block draws a string: `html` (through `renderHtml`) keeps the `html` rule but skips the whole-value, markdown, protocol-relative and (unless the policy allows HTML) CSS `url()` scans; `text` (escaped text) skips the `html` rule too; with `html: true`, `href`/`src`/`srcset` attributes in any string not drawn as text are judged as links and sources (`policy/findHtmlUrls.js`); `data` (a value the block never draws, such as an option value) makes every string under it text, judged only by the operator rules (with `dataWith`, only beside a string at that sibling key). `SetState` values are data too (`checkAction.js`) when the policy sets `state`, except one bound to a content input whose `valueType` is `object` (rich text, uploads, table inputs); `checkPolicy` then refuses a `_state` read of data state (those keys, and inputs holding data options or rows) outside a `CallAPI`'s params, an action's `skip`, a `SetState` value or an `:if`/`:case` condition, and a `rowsKind` mark (`policy/findDataRows.js`) makes a table's rows data when every column has a text type, no cell option reads a row field and no `drawnBy` property is set. Unmarked values keep every scan. `_state` reads must name a literal key under `policy.state`. A same-origin navigation URL is matched with `matchPagePath` against `routes.json`, and the matched `pageId` must be in the policy's `links.pages`; a `pageId` value is checked as it is.

### `/routes/rootConfig/`

Serves app configuration, menus, and home page info.

`getRootConfig` returns `pagePaths`, `{ [pageId]: path }` for every page with a `path` (placeholders or not) whose route auth is not `deny` for this caller, filtered as menu links are (`getPagePaths`). A page without a `path` is left out: the client builds its URL from its id.

## Design Decisions

### Why Server-Side Operators?

Operators like `_secret` and `_user` must run server-side because:

- Secrets should never reach the client
- User session data comes from server
- Some operators need database access

### Why Separate Request and Endpoint?

**Requests** are simple data operations:

- Single connection, single operation
- Suitable for CRUD operations
- Limited to what the connection supports

**Endpoints** are programmable APIs:

- Multi-step routines with control flow
- Can chain multiple requests
- Support custom logic and transformations

### Connection Isolation

Each request gets a fresh connection context. Connections are:

- Loaded from the connection plugin
- Validated against schemas
- Given only the properties they need

## Integration Points

- **@lowdefy/build**: Consumes build output files (pages, requests, connections)
- **@lowdefy/operators**: Uses ServerParser for operator evaluation
- **plugin-better-auth**: Provides auth providers, API strategies and admin steps
- **Connection plugins**: Provides request resolvers (MongoDB, HTTP, etc.)

## Error Handling

Three error types for different scenarios:

| Error                | When Used                                         |
| -------------------- | ------------------------------------------------- |
| `ConfigurationError` | Invalid config (wrong schema, missing connection) |
| `RequestError`       | Expected errors (validation failed, unauthorized) |
| `ServerError`        | Unexpected errors (connection failed, bug)        |

### Error Classes with Config Tracing

All error classes support optional `configKey` parameter for build artifact tracing:

```javascript
import { ConfigurationError, RequestError, ServerError } from '@lowdefy/api';

// Throw error with config location tracking
throw new ConfigurationError({
  message: 'Connection "mongoDB" not found',
  configKey: request['~k'], // Links error to source YAML location
});

// Error without location (still valid)
throw new ServerError({ message: 'Database connection failed' });
```

**Implementation:** `packages/api/src/context/errors.js`

The error classes accept an options object:

- `message` (string, required): Error message
- `configKey` (string, optional): The `~k` value for error tracing

When errors reach the client or logs, the `configKey` can be resolved to show file:line location using `resolveConfigLocation` from `@lowdefy/helpers`.

### Client Error Logging & Plugin Schema Validation

Client-side errors are sent to the server for centralized logging via the `logClientError` route. When errors carry `received` data (the params/properties that caused the failure), the server validates them against plugin schemas to produce more helpful error messages.

**Client-side:** `lowdefy._internal.handleError(error)` serializes the error with `serializer.serialize()` (using the `~e` marker) and POSTs to `/api/client-error`. The `received` property is preserved in the payload for server-side schema validation.

**Server route:** `packages/api/src/routes/log/logClientError.js`

Processes client errors:

1. Deserializes error via `serializer.deserialize()` — restores correct Lowdefy error class
2. **Schema validation** — if the error is a `BlockError`, `ActionError`, or `OperatorError` with `received` data, validates against plugin schemas (see below)
3. Calls `loadAndResolveErrorLocation()` — reads keyMap/refMap from build artifacts
4. Sets `error.source` and `error.config` on the error object
5. If validation produced a `ConfigError`, logs that (with cause chain preserving the original error)
6. Returns `{ source, configError }` to client — `configError` is the serialized validation error if schema validation failed

### `/routes/log/` — Plugin Schema Validation

| Module                               | Purpose                                                            |
| ------------------------------------ | ------------------------------------------------------------------ |
| `validatePluginSchema.js`            | Validates data against a plugin's JSON schema using `@lowdefy/ajv` |
| `formatSchemaError` (`@lowdefy/ajv`) | Converts AJV errors into human-readable messages                   |
| `logClientError.js`                  | Orchestrates error logging with optional schema validation         |

**Validation flow in `logClientError`:**

```
Client sends error (e.g., BlockError with received: { title: 123 })
    │
    ▼
┌──────────────────────────┐
│ Look up schema for type  │  ◀── Read from plugins/blockSchemas.json
└──────────────────────────┘
    │
    ▼
┌──────────────────────────┐
│  validatePluginSchema()  │  ◀── Validate received data against schema
└──────────────────────────┘
    │ (if invalid)
    ▼
┌──────────────────────────┐
│   formatSchemaError()    │  ◀── Convert AJV errors to readable messages
└──────────────────────────┘
    │
    ▼
ConfigError with cause chain → logged to terminal
```

**Schema map files** (generated at build time):

| Error Type      | Schema File                    | Schema Key   | Field Label |
| --------------- | ------------------------------ | ------------ | ----------- |
| `BlockError`    | `plugins/blockSchemas.json`    | `properties` | property    |
| `ActionError`   | `plugins/actionSchemas.json`   | `params`     | param       |
| `OperatorError` | `plugins/operatorSchemas.json` | `params`     | param       |

**Example output:**

```
/Users/dev/app/pages/home.yaml:15
[ConfigError] Block "Button" property "title" must be type "string".
  Caused by: [BlockError] Error rendering block "submitBtn".
```

**Operator method names:** For operators with method-qualified names (e.g., `_yaml.parse`), the validation extracts params from the method-style `received` key (e.g., `{ '_yaml.parse': { on: ... } }`) and uses the display name `_yaml.parse` in error messages.

**Graceful degradation:** If schema files are missing, the plugin has no schema, or validation itself fails, the original error is logged unchanged. Schema validation never prevents error logging.

See [Error Tracing System](../architecture/error-tracing.md) for complete documentation.
