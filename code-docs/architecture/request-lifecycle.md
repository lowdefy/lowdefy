# Request Lifecycle Architecture

How data flows from user action to database and back in Lowdefy. How a whole page loads and refreshes its data (parallel requests, no cache, page instances, websocket subscriptions, measured costs) is in [page-data-loading.md](./page-data-loading.md).

## Overview

The request lifecycle involves:

1. User action triggers an event
2. Event executes actions (including `request` action)
3. HTTP request sent to API endpoint
4. Server validates, authorizes, and executes connection
5. Response flows back to client state
6. UI re-renders with new data

## Request Flow Diagram

```
USER ACTION (Click/Change)
         ↓
    [Events.triggerEvent]
         ↓
    [Actions.callActions]
         ↓
    [request() action]
         ↓
    [Requests.callRequest]
         ↓
    [HTTP POST: /api/request/{pageId}/{requestId}]
         ↓
    ============ NETWORK BOUNDARY ============
         ↓
    [API: callRequest handler]
         ↓
    [Authorize → Load Config → Evaluate Operators]
         ↓
    [Connection Execution]
         ↓
    [HTTP Response]
         ↓
    ============ NETWORK BOUNDARY ============
         ↓
    [Update context.requests]
         ↓
    [Trigger re-render]
         ↓
    [Display data in UI]
```

## Client-Side Request Flow

### 1. Event Trigger

**File:** `packages/engine/src/Events.js`

```javascript
triggerEvent() {
  eventDescription.loading = true;
  this.block.update = true;
  this.context._internal.update();

  // Execute action chain
  await callActionLoop(actions);

  // Update event history
  eventDescription.loading = false;
  context._internal.update();
}
```

### 2. Action Execution

**File:** `packages/engine/src/Actions.js`

```javascript
callActions() {
  for (action of actions) {
    // Validate action type
    // Parse params with operators
    // Check skip conditions
    // Display loading message

    response = await this.actions[action.type]({
      globals, methods, params
    });

    responses[action.id] = response;
  }
  return { success, responses };
}
```

### 3. Request Action

**File:** `packages/engine/src/actions/createRequest.js`

```javascript
function request(params) {
  // params: string | array | { all: true }
  return context._internal.Requests.callRequests({
    actions,
    arrayIndices,
    blockId,
    event,
    params,
  });
}
```

### 4. Request Manager

**File:** `packages/engine/src/Requests.js`

```javascript
class Requests {
  async callRequest({ requestId, blockId, payload }) {
    const requestConfig = this.requestConfig[requestId];

    // Parse payload with operators
    const { output: payload } = parser.parse({
      input: requestConfig.payload,
      location: requestId,
    });

    // Track request state
    const request = {
      blockId,
      loading: true,
      payload,
      requestId,
      response: null,
    };

    this.context.requests[requestId].unshift(request);
    return this.fetch(request);
  }

  async fetch(request) {
    const response = await this.context._internal.lowdefy._internal.callRequest({
      blockId,
      pageId,
      payload: serialize(request.payload),
      requestId,
    });

    request.response = deserialize(response.response);
    request.loading = false;
    this.context._internal.update();

    return request.response;
  }
}
```

### 5. HTTP Transport

**File:** `packages/client-core/src/createCallRequest.js`

```javascript
function createCallRequest({ basePath }) {
  return function callRequest({ pageId, payload, requestId }) {
    return request({
      url: `${basePath}/api/request/${pageId}/${requestId}`,
      method: 'POST',
      body: { payload },
    });
  };
}
```

## Server-Side Processing

### 1. Request Handler

**File:** `packages/api/src/routes/request/callRequest.js`

```javascript
async function callRequest(context, { blockId, pageId, payload, requestId }) {
  // Setup context
  context.blockId = blockId;
  context.pageId = pageId;
  context.payload = deserialize(payload);
  context.evaluateOperators = createEvaluateOperators(context);

  // Load configurations
  const requestConfig = await getRequestConfig(context, { pageId, requestId });
  const connectionConfig = await getConnectionConfig(context, { requestConfig });

  // Authorization check
  authorizeRequest(context, { requestConfig });

  // Get connection and resolver
  const connection = getConnection(context, { connectionConfig });
  const requestResolver = getRequestResolver(context, { connection, requestConfig });

  // Evaluate operators in properties
  const { connectionProperties, requestProperties } = evaluateOperators(context, {
    connectionConfig, requestConfig
  });

  // Security checks
  checkConnectionRead(context, { ... });
  checkConnectionWrite(context, { ... });

  // Schema validation
  validateSchemas(context, { ... });

  // Execute request
  const response = await callRequestResolver(context, {
    connectionProperties, requestConfig, requestProperties, requestResolver
  });

  return {
    id: requestConfig.id,
    success: true,
    type: requestConfig.type,
    response: serialize(response)
  };
}
```

### 2. Request Resolver Execution

**File:** `packages/api/src/routes/request/callRequestResolver.js`

```javascript
async function callRequestResolver(
  context,
  { connectionProperties, endpointDepth, requestConfig, requestProperties, requestResolver }
) {
  // callApi closes over context + endpointDepth; throws on target failure.
  const callApi = async ({ endpointId, payload }) => {
    const result = await invokeEndpoint(context, { endpointId, payload, endpointDepth });
    if (result.status === 'error' || result.status === 'reject') throw result.error;
    return result.status === 'return' ? result.response : null;
  };

  try {
    return await requestResolver({
      blockId,
      callApi,
      connection: connectionProperties,
      connectionId: requestConfig.connectionId,
      endpointId,
      pageId,
      payload,
      request: requestProperties,
      requestId: requestConfig.stepId ?? requestConfig.requestId,
      signal: context.signal,
    });
  } catch (error) {
    if (!error.configKey) error.configKey = requestConfig['~k'];
    if (error.isLowdefyError) throw error; // pass-through — no redundant wrapping
    if (signal?.reason?.name === 'AbortError' && error.name === 'AbortError') throw new UserError(...);
    if (ServiceError.isServiceError(error)) throw new ServiceError(...);
    // cause: the resolver's error summarised (summarisedError) — no request properties,
    // no driver fields; the whole error is kept only as non-enumerable devCause
    throw new RequestError(cause.message, { cause, ... });
  }
}
```

**The request signal.** `signal` is `context.signal`: an `AbortSignal` for "nobody is waiting for this work any more". The servers build it per request with `createRequestSignal({ clientSignal, timeoutSignal })` (`@lowdefy/api`): it aborts with an `AbortError` when the client closes the connection before the response is sent (the Node adapter's `c.req.raw.signal`, re-raised as a DOMException because the adapter aborts with a plain string), and with a `TimeoutError` when `requestTimeout` (`servers/server/src/middleware/requestTimeout.js`) answers 504 first. Only the AI connections read it: they pass it to the AI SDK with the request's `maxOutputTokens` and `timeout` (defaults from the connection, `buildCallLimits` in `@lowdefy/ai-utils`). Other connection types (MongoDB, AxiosHttp) and `runRoutine` ignore it and run to their end: their calls and a routine's steps may write, and with no transaction around them, stopping between two would leave data half-written and skip the routine's `:catch` and `:finally`. A slow MongoDB read is bounded by `maxTimeMS` in the request's `options`. What "closed" means per caller:

| Caller                                                                                 | Signal                                                                                                              |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Page request (`/api/request`), endpoint over HTTP, webhook, MCP tool call, cron (sync) | Client disconnect (Node server) + request timeout (not on `/api/agent`, `/api/mcp`, `/api/websocket`)               |
| Routine step, nested `CallApi`, agent tool endpoint                                    | Inherited from the context of the run it belongs to                                                                 |
| `async: true` endpoint, async scheduled endpoint, detached run                         | None: `context.signal` is cleared before the run is scheduled, since it outlives the request                        |
| Agent chat turn (`callAgent`)                                                          | None: the turn runs to its end so `onFinish` persists the conversation; bounded by the agent's `timeout`/`maxSteps` |
| `CallAgent` step                                                                       | The routine's signal, passed to `agent.generate({ abortSignal })`                                                   |
| Auth hooks (`createSystemContext`), dev server                                         | Hooks: none. Dev server: client disconnect only (no request timeout)                                                |

The Vercel entry builds its `Request` without a signal, so on Vercel only the request timeout cancels. The platform stops the function at `maxDuration`, so a request timeout that is not shorter never fires; the build warns about that (`build/src/build/validateRequestTimeout.js`, the build step after `validateConfig`) when the app sets `config.vercel` or the build runs on Vercel (`VERCEL` is set), against `config.vercel.maxDuration` or its 60-second default.

`callApi` is constructed at this chokepoint so it picks up the caller's `endpointDepth` (`0` for page-level requests via `callRequest.js`, the routine frame's depth for routine `request:` steps via `handleRequest.js`). All Lowdefy errors (`isLowdefyError === true`) pass through the catch block unchanged — only raw errors wrap into `RequestError` / `ServiceError`.

### 3. Connection Lookup

**File:** `packages/api/src/routes/request/getConnection.js`

```javascript
function getConnection({ connections }, { connectionConfig }) {
  const connection = connections[connectionConfig.type];
  if (!connection) {
    throw new ConfigurationError(`Connection type "${connectionConfig.type}" not found.`);
  }
  return connection;
}
```

### 4. Request Type Lookup

**File:** `packages/api/src/routes/request/getRequestResolver.js`

```javascript
function getRequestResolver({}, { connection, requestConfig }) {
  const requestResolver = connection.requests[requestConfig.type];
  if (!requestResolver) {
    throw new ConfigurationError(`Request type "${requestConfig.type}" not found.`);
  }
  return requestResolver;
}
```

## Connection Architecture

### Connection Structure

**Example:** `packages/plugins/connections/connection-mongodb/src/connections/MongoDBCollection/MongoDBCollection.js`

```javascript
export default {
  schema: {
    /* JSON Schema */
  },
  requests: {
    MongoDBAggregation,
    MongoDBDeleteMany,
    MongoDBDeleteOne,
    MongoDBFind,
    MongoDBFindOne,
    MongoDBInsertMany,
    MongoDBInsertOne,
    MongoDBUpdateMany,
    MongoDBUpdateOne,
  },
};
```

### Request Handler Example

**File:** `packages/plugins/connections/connection-mongodb/src/connections/MongoDBCollection/MongoDBFindOne/MongoDBFindOne.js`

```javascript
async function MongodbFindOne({ request, connection }) {
  const { query, options } = deserialize(request);
  const { collection, client } = await getCollection({ connection });

  try {
    const res = await collection.findOne(query, options);
    return serialize(res);
  } finally {
    await client.close();
  }
}

MongodbFindOne.meta = {
  checkRead: true,
  checkWrite: false,
};
```

## Security Validation

### Read/Write Checks

**Files:** `packages/api/src/routes/request/checkConnectionRead.js`, `checkConnectionWrite.js`

```javascript
function checkConnectionRead(context, { connectionProperties, requestResolver }) {
  if (requestResolver.meta.checkRead && connectionProperties.read === false) {
    throw new ConfigurationError(`Connection does not allow reads.`);
  }
}

function checkConnectionWrite(context, { connectionProperties, requestResolver }) {
  if (requestResolver.meta.checkWrite && connectionProperties.write !== true) {
    throw new ConfigurationError(`Connection does not allow writes.`);
  }
}
```

### Schema Validation

**File:** `packages/api/src/routes/request/validateSchemas.js`

```javascript
function validateSchemas(
  context,
  { connection, connectionProperties, requestResolver, requestProperties }
) {
  validate({ schema: connection.schema, data: connectionProperties });
  validate({ schema: requestResolver.schema, data: requestProperties });
}
```

## Client Response Handling

### State Manager

**File:** `packages/engine/src/State.js`

```javascript
class State {
  set(field, value) {
    set(this.context.state, field, value);
  }

  resetState() {
    // Restore from frozenState snapshot
    const frozen = deserializeFromString(this.frozenState);
    Object.keys(frozen).forEach((key) => this.set(key, frozen[key]));
  }
}
```

### Context Structure

**File:** `packages/engine/src/getContext.js`

```javascript
const ctx = {
  pageId: config.pageId,
  eventLog: [],
  requests: {}, // Indexed by requestId
  state: {},
  _internal: {
    State: new State(ctx),
    Actions: new Actions(ctx),
    Requests: new Requests(ctx),
    update: () => _internal.RootAreas.update(),
  },
};

// Access in templates:
// {{ requests.getUserData[0].response.user.name }}
```

## API Endpoints (Routines)

### Endpoint Handler

**File:** `packages/api/src/routes/endpoints/callEndpoint.js`

```javascript
async function callEndpoint(context, { blockId, endpointId, pageId, payload }) {
  context.evaluateOperators = createEvaluateOperators(context);

  const endpointConfig = await getEndpointConfig(context, { endpointId });

  // InternalApi endpoints are server-only — block HTTP access
  if (endpointConfig.type === 'InternalApi') {
    throw new ConfigError(`API Endpoint "${endpointId}" does not exist.`);
  }

  authorizeApiEndpoint(context, { endpointConfig });

  const routineContext = {
    steps: {}, // Per-invocation step results
    payload: serializer.deserialize(payload), // Per-invocation payload
    arrayIndices: [],
    items: {},
    endpointDepth: 0, // Recursion depth counter
  };

  const { error, response, status } = await runRoutine(context, routineContext, {
    routine: endpointConfig.routine,
  });

  return { error, response, status, success: !['error', 'reject'].includes(status) };
}
```

**`routineContext` carries per-invocation state** — each routine invocation gets its own `steps` and `payload`. This enables endpoint-to-endpoint calls (see below) where a called endpoint has an isolated namespace.

### Routine Execution

**File:** `packages/api/src/routes/endpoints/runRoutine.js`

```javascript
async function runRoutine(context, routineContext, { routine }) {
  if (type.isObject(routine)) {
    if (routine.id?.startsWith?.('request:')) {
      return await handleRequest(context, routineContext, { request: routine });
    }
    if (routine.id?.startsWith?.('endpoint:')) {
      return await handleEndpointCall(context, routineContext, { step: routine });
    }
    return await handleControl(context, routineContext, { control: routine });
  }

  if (type.isArray(routine)) {
    for (const item of routine) {
      const res = await runRoutine(context, routineContext, { routine: item });
      if (['return', 'error', 'reject'].includes(res.status)) {
        return res;
      }
    }
    return { status: 'continue' };
  }
}
```

Steps are dispatched by ID prefix: `request:` → database/API call via `handleRequest`, `endpoint:` → server-side endpoint call via `handleEndpointCall`, no prefix → control flow via `handleControl`.

### Endpoint-to-Endpoint Calls

**Files:** `packages/api/src/routes/endpoints/invokeEndpoint.js`, `handleEndpointCall.js`

The depth check → load config → authorize → child `routineContext` → `runRoutine` sequence is factored into a shared helper, `invokeEndpoint`. It is the single point where endpoint-to-endpoint calls actually happen, regardless of whether the trigger is a routine `CallApi` step or a connection plugin resolver calling `callApi` from JS:

```javascript
async function invokeEndpoint(context, { endpointId, payload, endpointDepth }) {
  if (endpointDepth >= 10) {
    throw new ConfigError('Endpoint call depth exceeded maximum of 10. ...');
  }
  const endpointConfig = await getEndpointConfig(context, { endpointId });
  authorizeApiEndpoint(context, { endpointConfig });

  const childRoutineContext = {
    steps: {},
    payload: payload ?? {},
    arrayIndices: [],
    items: {},
    state: {},
    endpointDepth: endpointDepth + 1,
  };

  return runRoutine(context, childRoutineContext, { routine: endpointConfig.routine });
}
```

Two surfaces wrap it:

- **`handleEndpointCall`** (routine `CallApi` step) — evaluates the step's operator-form `endpointId` and `payload`, calls `invokeEndpoint`, then maps the returned envelope: `:return` → `addStepResult` + `{ status: 'continue' }`; `error`/`reject` propagate to the routine engine.
- **`callApi`** (constructed in `callRequestResolver`) — calls `invokeEndpoint` directly, throws if `status` is `error` or `reject`, returns the `:return` response (or `null`) otherwise. Skips `addStepResult` — there is no calling step at the JS boundary.

**Isolation:** The called endpoint's internal step results, payload, and state never appear in the caller's `routineContext` — only the `:return` value flows back (and only for the routine-step wrapper). This prevents namespace collisions between routines.

**Endpoint types:** `Api` endpoints are callable from both HTTP and other endpoints. `InternalApi` endpoints are server-only — `callEndpoint` blocks HTTP access, but both `invokeEndpoint` wrappers can reach them.

### Organization binding (`organization` and `caller` on a `CallApi` step)

**Files:** `packages/api/src/routes/endpoints/resolveCallBinding.js`, `context/createBoundSystemContext.js`, `context/applySystemTrust.js`, `routes/request/resolveTenancy.js`.

A `CallApi` step naming `organization` (and optionally `caller: { id, name }`) runs its target as a system run bound to that organization. `resolveCallBinding` accepts it only when the calling run is already a system run (`context.system === true`: cron, hook, verified webhook, or a detached run from one) and refuses naming a different organization or caller inside a bound run. `createBoundSystemContext` copies the context and applies `applySystemTrust` with the binding, which sets `boundOrganizationId` and `user` (null, or the stand-in `{ id, name, organization_id, system: true }`), then rebuilds `evaluateOperators` so `_user` reads the stand-in. The copy holds for the target and its nested calls; the calling run keeps its own context. `resolveTenancy` takes a system run's organization from `boundOrganizationId` and every other run's from `user.organization_id`, so an unbound system run still fails closed. The build (`validateCallBinding`) refuses a `caller` without `organization` and static values of the wrong shape; trust is a runtime check, since one endpoint can run from a schedule and from a signed-in caller.

### Background Execution

**Files:** `packages/api/src/routes/endpoints/scheduleBackground.js`, `runDetachedEndpoint.js`, and `routes/detached.js` in both servers.

Two additive controls decouple routine execution from the response:

- **`async: true` on an endpoint** — `callEndpoint` (and `runScheduledEndpoint` for cron fires) responds `{ accepted: true }` immediately after authorization and hands the routine promise to `scheduleBackground`. The work runs in the _same_ invocation: on serverless it stays bounded by the function's `maxDuration`; the outcome exists only in logs (`background_endpoint_done` / `_failed` events) and whatever the routine writes.
- **`detached: true` on a `CallApi` step** — `handleEndpointCall` short-circuits before `invokeEndpoint`: it fire-and-forgets a `POST` to the deployment's own `/api/detached/<endpointId>` route (via `context.origin`, captured in each server's `apiContext` middleware) and continues with `{ detached: true, endpointId }` as the step result. The dispatch carries the dispatcher's principal (its `user`, or `system: true` for cron, hook and verified-webhook runs, with the `organizationId` and stand-in `user` of an organization binding). The route has two gates, both failing closed. `CRON_SECRET` lets the request in. The call must also be signed (`signDetachedCall`): the sender posts `{ call, signature }`, the call being the exact JSON text of `{ endpointId, issuedAt, payload, principal, credentials }` and the signature its HMAC-SHA256 under `context.detachedSigningKey`. `acceptDetachedEndpoint` checks it with `verifyDetachedCall` before answering: a missing or wrong signature, another endpoint's call, or a call issued more than a minute ago (30 seconds of clock skew allowed ahead) is logged `detached_unauthorized` with a `reason` and answered `401`. The production server resolves the key once per process (`resolveDetachedSigningKey`): derived from the auth secret with a fixed label when auth is configured, else from `LOWDEFY_DETACHED_SECRET`, else `null`, and then `sendDetachedRequest` fails the step with a `ConfigError`. The dev server signs with a random key made at startup, since its hops loop back to the same process. `CRON_SECRET` is sent whole on every hop and held by whatever fires the crons, including other apps that forward to this one, so it proves nothing about the caller: the signature is what lets the receiver trust the principal (LDF-542). The route then runs the target through `runDetachedEndpoint`, which rehydrates that principal (`applySystemTrust` for a system dispatcher) and authorizes the target with `authorizeApiEndpoint` exactly as `invokeEndpoint` does, so nested calls and the target itself are checked against the carried identity. `InternalApi` is callable, and `endpointDepth` resets to 0, so the 10-level depth cap does not chain across detached hops. At-most-once, no retry. The send is `sendDetachedRequest`, unless the context carries `sendDetached`: only the test hosts set it (`@lowdefy/test-utils`' `createDetachedRecorder` on a build, and the dev server's headless host, `createDevServerHost`, each record the call and never run its target); on a server, and for a browser journey's requests on the dev server, it is unset.

- **Deployment environments** — `config.environments` declares the app's environments (`url`, `cron.secret`/`cron.enabled`, `email.filter`) and the build step `buildEnvironments` (run from `validateConfig`) resolves the current one from `config.environment` or `LOWDEFY_ENVIRONMENT` into `config.environment` (and `appMeta.environment`), fails the build on the replaced 6.0 `config.cron`, and defaults `logger.sentry.environment`. Feature switches (`cron`/`email`/`sentry`/`posthog`.`enabled: false`) are resolved there too: `appMeta.disabled` lists them for the client (PostHogInit reads it), Sentry gets `client`/`server: false`, `writeApi` registers no crons for a disabled environment, and the mail senders return `{ disabled: true }` per message. Guards (`guards.secrets` / `guards.env` → regex) are validated for every environment and checked for the current one against `process.env` (`checkEnvironmentGuards`, value never echoed), then stripped. `config.json` is server-only: the client takes `basePath` from Vite's `import.meta.env.BASE_URL`, learns only `appMeta.environment` / `appMeta.disabled`, and `client/clientBuildImports.test.mjs` in each server package allowlists the build artifacts client code may import. At runtime `getCurrentEnvironment({ config })` returns `{ name, ...settings }` or null; it is passed to every connection resolver as `environment` (SMTP/SendGrid fall back to its `email.filter`), defaults the `RenderNotification` `serverUrl`, and `getCanonicalUrl` (BetterAuth base URL, MCP resource URIs) falls back to its `url` when `BETTER_AUTH_URL` is unset.
- **Cron environments** — Vercel fires crons only on the production deployment. The build resolves every endpoint's `schedules` onto an object keyed by environment plus `default` (`resolveEndpointSchedules`: own entry → `default` → `[]`) and `writeApi` registers the current environment's schedules, plus — when the current environment has no `cron.secret` of its own, i.e. it is the one Vercel fires crons on — every enabled environment with a `cron.secret` as `forward: true`; without a current environment it registers the `default` schedules. `lowdefy vercel-output` registers forwarded entries as `/api/cron-forward/<environment>/<endpointId>` jobs. The route (`routes/cronForward.js`, same `CRON_SECRET` gate) calls `forwardScheduledEndpoint`, which checks the target environment (declared, not the current one, enabled, has a `cron.secret`), reads the secret from `context.secrets[<cron.secret>]` (fail closed), verifies the endpoint declares the firing cron for that environment, then fire-and-forgets `GET <url>/api/cron/<endpointId>` through `scheduleBackground` with `x-vercel-cron-schedule` and `x-lowdefy-cron-environment` headers and answers `{ accepted: true }`. On the receiving side `runScheduledEndpoint` resolves the environment (`resolveCronEnvironment`: the header, else `config.environment`, else none → `default`) and reads `schedules.<environment>` (`getEnvironmentSchedules`).

**`scheduleBackground`** wraps the promise so failures log instead of surfacing as unhandled rejections, and passes it to `context.waitUntil` when present. `waitUntil` is a platform adapter hook: the production server's `apiContext` middleware injects one backed by Vercel's request context (`Symbol.for('@vercel/request-context')`, Fluid compute) so the invocation survives until background work settles; `packages/api` itself stays provider-agnostic. On long-lived hosts (dev server, Docker, node) there is no `waitUntil` and the promise simply runs on the live process.

## End-to-End Example

**Scenario:** User searches for data

### Client Side

1. User types "john" in search input
2. Click search button → `onClick` event
3. Event executes: `request('searchUsers')`
4. `Requests.callRequest('searchUsers')`
5. Parse payload: `{{ inputs.searchTerm.value }}` → 'john'
6. HTTP POST `/api/request/dashboard/searchUsers`
7. Set `requests.searchUsers[0].loading = true`
8. UI shows spinner

### Server Side

1. callRequest receives request
2. Load `searchUsers` config
3. Authorize user
4. Get MongoDBCollection connection
5. Get MongoDBFind resolver
6. Evaluate operators
7. Validate schemas
8. Execute: `collection.find({ name: /john/i })`
9. Return serialized response

### Client Response

1. Deserialize response
2. Update: `requests.searchUsers[0].loading = false`
3. Update: `requests.searchUsers[0].response = [...]`
4. Call `context._internal.update()`
5. React re-renders
6. Template evaluates: `{{ requests.searchUsers[0].response }}`

## Key Files

| Component            | File                                                      |
| -------------------- | --------------------------------------------------------- |
| Event Trigger        | `packages/engine/src/Events.js`                           |
| Action Runner        | `packages/engine/src/Actions.js`                          |
| Request Manager      | `packages/engine/src/Requests.js`                         |
| HTTP Client          | `packages/client-core/src/createCallRequest.js`           |
| Server Handler       | `packages/api/src/routes/request/callRequest.js`          |
| Connection Resolver  | `packages/api/src/routes/request/getConnection.js`        |
| Request Resolver     | `packages/api/src/routes/request/getRequestResolver.js`   |
| Operator Evaluator   | `packages/api/src/routes/request/evaluateOperators.js`    |
| Authorization        | `packages/api/src/routes/request/authorizeRequest.js`     |
| Validation           | `packages/api/src/routes/request/validateSchemas.js`      |
| Endpoint Handler     | `packages/api/src/routes/endpoints/callEndpoint.js`       |
| Endpoint Call (step) | `packages/api/src/routes/endpoints/handleEndpointCall.js` |
| Endpoint Invoke      | `packages/api/src/routes/endpoints/invokeEndpoint.js`     |
| Routine Dispatch     | `packages/api/src/routes/endpoints/runRoutine.js`         |
| Step Result Storage  | `packages/api/src/routes/endpoints/addStepResult.js`      |
| State Manager        | `packages/engine/src/State.js`                            |

## Architectural Patterns

1. **Configuration-Driven**: All requests defined in YAML/JSON
2. **Plugin Architecture**: Connections provide request handlers
3. **Security Gates**: Authorization, schema validation, read/write checks
4. **Operator System**: Template syntax for dynamic values
5. **Reactive State**: Updates trigger re-renders
6. **Error Handling**: Try/catch with catch actions
7. **Serialization**: Complex objects serialized for transport
8. **Routine-frame isolation**: `steps`, `payload`, and `state` live on `routineContext`, not the request `context`. Each routine invocation (page request, top-level endpoint, `CallApi` step, resolver `callApi`) gets its own frame. Two frames in the same request never share these values — `:set_state` in one frame is invisible to a sibling.

## Link endpoints (`link: true`)

A `GET` on `/api/endpoints/<endpointId>/<path...>` serves an `Api` endpoint declared `link: true`. The build validates the flag (`validateEndpoint`: `Api` only, not with `webhook` or `async`) and writes `linkEndpoints.json`, `[{ endpointId, segments }]` sorted longest id first and always written (also as `[]`), so `runLinkEndpoint` matches the decoded path segments by prefix without probing endpoint configs, and an id with slashes (`a/b`) wins over a shorter one it starts with. The segments after the id, joined with `/`, are `path`. The routine runs as the session caller, `authorizeApiEndpoint` applies, and the payload `{ path, query }` is checked against any `payloadSchema` (an outside caller's mistake: 400 with no body, logged at debug without the path). `buildMcp` refuses a link endpoint as an MCP tool, since `callEndpoint` refuses every non-GET call to it. `createLinkAnswer` turns the outcome into the answer: a 302 to the returned URL, a `:reject` `:status` (the build allows `:status`, not `:body`, in a link endpoint's routine), 400 for a failed `ValidateSchema`, or 500 with a fixed message; a `:return` that is not an absolute http(s) URL or an origin path is logged as a `ConfigError`. The info log `call_link_endpoint` carries the endpoint id only, never the path, which can be a file name.

## View sessions (MCP App views)

A page shown as an MCP App view calls the app from its host's origin with a bearer view session (`context.viewSession`). See [mcp-server.md](./mcp-server.md) for the whole flow. What it changes on the routes in this document:

- **Refused by default.** `refuseViewSession` answers a view session with 403 on every `/api/*` route that `packages/servers/server/src/lib/viewRoutes.js` does not list. Listed: `/api/view/boot`, `/api/view/root`, `/api/page/*`, `/api/request/*`, `/api/endpoints/*`, `/api/agent/*`, `/api/user`, `/api/client-error`, `/api/usage` and `/api/websocket`. `/api/auth/*` refuses it inside BetterAuth (`buildViewSessionGatePlugin`).
- **CORS.** The listed routes except `/api/websocket` answer the exact view origins (`viewCors`), with no credentials. No other API route sends a CORS header; static files send `Access-Control-Allow-Origin: *` for an app with a view.
- **`/api/request`.** `authorizeViewRequest` runs before the request lookup: the request's page must be a view page. On a grant without `mcp:write`, `authorizeViewRequestResolver` runs only a resolver whose meta is `checkRead: true` and not `checkWrite: true`, and `authorizeViewRequestProperties` refuses `$out` and `$merge`. Both also run for a request step in a routine (`handleRequest`).
- **`/api/endpoints`.** `authorizeViewEndpoint` runs before the endpoint lookup, for the POST route and for link endpoints: the id must be listed for a view page in `mcp.json`. After the role check, `authorizeViewWrite` refuses an endpoint whose listed scope is not `mcp:read` on a read-only grant. Auth steps and `CallAgent` steps are held to the grant too (`authorizeViewAuthStep`, `handleAgentCall`).
- **The refusal.** A write refused for the grant is an `AuthorizationError` with `code: 'view_write_required'`, the one code the error handler passes through in the body.
- **Two new routes.** `GET /api/view/boot` is public and never stored. `GET /api/view/root` answers a view session only, is `no-store` and carries the caller stamp. Both keep the request timeout; neither is stamped with `x-lowdefy-build` or logged by `logOtherBuild`.

## Webhook endpoints (`webhook: true`)

The `/api/endpoints` route checks the target's config first (cached file read): endpoints declaring `webhook: true` bypass the CallAPI envelope entirely — `runWebhookEndpoint` receives the request text as `rawBody` with `query` and `headers`, parses the body (as JSON regardless of content-type; raw string passthrough otherwise), gives the declared `webhook.verify` request `{ body, rawBody, query, headers }` (a sender's signature covers the exact bytes, which re-serialising the parsed body does not reproduce), gives the routine `{ body, query, headers }`, runs the routine as a system context, and the routine's return value is the literal response body, because webhook handshakes (e.g. Event Grid's `validationResponse`) require exact shapes. Caller authentication is the routine's own first step. Non-webhook endpoints follow the standard `callEndpoint` path unchanged.
