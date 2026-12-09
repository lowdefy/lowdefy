# Error Tracing System

Config-aware error tracing that maps runtime and build-time errors back to their source YAML configuration files.

> **IMPORTANT: Collect Errors, Don't Throw Immediately**
>
> Build-time validation errors MUST be collected using `collectExceptions()` instead of throwing `ConfigError` directly. This allows the build to continue and report ALL errors at once, rather than stopping at the first error.
>
> ```javascript
> // WRONG - stops build at first error
> throw new ConfigError('...', { configKey });
>
> // CORRECT - collects error, build continues
> import collectExceptions from '../utils/collectExceptions.js';
> collectExceptions(context, new ConfigError('...', { configKey }));
> ```
>
> When collecting errors, return early from the current function to avoid continuing with invalid data. The error will be reported with all other errors at the build checkpoint.

## Context

When Lowdefy throws errors (client, server, or build), developers need to trace them back to the specific location in their YAML configuration. This system uses build artifacts (`keyMap.json` and `refMap.json`) to resolve error locations with file paths and line numbers.

## Key Components

### Build-Time Tracking

The build pipeline tracks the origin of every config value:

| Artifact      | Purpose                                | Contents                                                           |
| ------------- | -------------------------------------- | ------------------------------------------------------------------ |
| `keyMap.json` | Maps internal keys to config locations | `{ "abc123": { s: "[0:header]", p: "abc122", r: "ref1", l: 15 } }` |
| `refMap.json` | Maps ref IDs to source files           | `{ "ref1": { path: "pages/home.yaml" } }`                          |

Production server builds (`servers/server` and `servers/server-e2e` `lowdefy/build.mjs`) pass `writeCompressedMaps: true` to `build()`, so `writeMaps` also writes `keyMap.json.gz` and `refMap.json.gz` (zlib's default level, no timestamp in the header, so the same maps give the same bytes on one platform; the header's OS byte differs between macOS and Linux). `refMap.json.gz` is gzipped from the same string as `refMap.json`. `writeMaps` writes `keyMap.json` with `JSON.stringify`: an entry holds strings, numbers, `null` and `true`, so the serializer's replacer has nothing to add, and calling it for every value of a million entries took longer than writing them. The exception is an entry whose `i` is a list of check slugs: it is the config's own array, the serializer writes it with the array's line marker (`"i":{"~arr":["state-refs"],"~l":7}`), and `writeMaps` serializes those entries on their own so the file is the same. Dev readers parse the file with the serializer, which turns it back into the array. `keyMap.json.gz` holds the key map in columns (`encodeColumnarKeyMap` in `@lowdefy/errors`, see [Columnar key map](#columnar-key-map)), not `keyMap.json`'s text: a server keeps the key map for its lifetime, and parsed as plain JSON a large app's key map is a million objects. The `.gz` files are what a deploy ships. Dev, journeys scope, fixture and test builds write only the plain files, which `lowdefy journeys` and other build-folder readers keep using.

`lowdefy vercel-output` and `lowdefy docker-output` copy the build folder without the root `keyMap.json` and `refMap.json`, so a deploy carries only the `.gz` maps. The filter (`cli/src/utils/createSkipPlainMapsFilter.js`) applies to the @vercel/nft trace as well as to the build folder copy: the server's `path.join(process.cwd(), 'build')` makes nft trace every build file. Files of the same name deeper in the build folder are copied as usual.

A key map entry stores its own path segment (`s`) and its parent's id (`p`); `r` (ref id) is written only where it differs from the parent's resolved ref, with `r: null` for a node with no ref under a parent that has one (build-created nodes such as `events.onMountAsync` resolve to `lowdefy.yaml`); `l` is the line and `i` the `~ignoreBuildChecks` value. The readers in `@lowdefy/errors`, `resolveKeyEntry` and `createKeyPathResolver`, rebuild the full path (`root.pages[0:home].blocks[0:header]`) and ref from the parent chain, and nothing else reads entry fields. They also read the full shape older builds wrote (`{ key, '~k_parent', '~r', '~l', '~ignoreBuildChecks' }`), which journeys scope can meet; that branch can go once no supported version writes it. See [errors.md](../utils/errors.md#key-map-readers).

**Property markers added during build:**

- `~k` (configKey): Unique key identifying the config location
- `~l` (line): Line number in the source file
- `~r` (ref): Reference ID linking to the source file

#### Keys across dev rebuilds

`~k` values come from the `makeId` counter. The dev server rebuilds config without restarting, and a page loaded, or a request started, before a rebuild still reports errors with the earlier build's keys, while `keyMap.json` already holds the new build. If every build numbered its keys from 1, an old key would name some other node of the new build and the error would point at the wrong config.

So each dev skeleton build (`shallowBuild`) resets `makeId` with a fresh random prefix (`a1b2_1`, `a1b2_2`, ...) and writes `{ prefix, counter }` to `idCounter.json`. JIT page builds continue from it with a prefix of their own: the config build's prefix plus a random id per dev server process (`a1b2_c3d4e5_1`, see `server-dev/lib/server/continueJitKeys.js`), so a restarted server, which continues the same config build, never hands out a key the previous process used. Within a process the counter only moves forward, so every key in a dev session names one node. A key from an earlier build is simply absent from the live maps, and its location resolves to nothing rather than to the wrong node. Production builds (`build()`) keep unprefixed keys: they run once per server start.

#### JIT keys live in `jitMaps/`

In dev, `keyMap.json` and `refMap.json` hold only what the config build wrote. A JIT page build never rewrites them: it writes the key and ref entries its build context added while the build ran to a new file, `jitMaps/<processId>-<context>-<write>.json` (`{ keyMap, refMap }`, written by `writeJitMaps` in `@lowdefy/build`). It writes when the build succeeds and when it throws, so an error thrown after `addKeys` resolves from disk. Pages build concurrently on one context, so a file can repeat an entry another build added; that build writes it again when it ends, with its ref paths filled in, and readers apply files in write order. JIT refs take counter ids rather than walker paths, which repeat from page to page, so files of different build contexts never name different refs with one id. The entries a build added are found from id logs, not by walking the maps: `createJitMaps` gives the context's key and ref maps each a log (`utils/mapIdLogs.js`, a WeakMap keyed by the map), `addKeys` and `makeRefDefinition` log each id they add (`logMapId`), and a build slices the logs from the mark it took when it started (`markJitMaps`). Walking the maps took about 0.8 s a page build on a production app's 84 MB key map. A map with no log, such as the copy of `refMap` a page path check works on, logs nothing.

Each build context the dev server makes is numbered, and its files carry that number. `pageBuildRecords` records the file each page build wrote. When the dev server makes a context, it keeps only the files the latest build of each of the current generation's pages wrote, with the files its page builds still running have written or are writing (a build's record is written when it ends), and removes the rest (`pruneJitMaps`). It prunes only then, so between contexts every rebuild adds a file, and the folder's size peaks with the map budget: on a 286 MB key map, about 88 MB before a new context and 17 MB after it. A config publish removes them all as stale files. Passing the map budget (`contextMapBudget`) makes a new context in the same generation: pages built on the released one stay current, and so do their files. A key from an older context may stop resolving; it is then logged without a location. The JIT page builder also skips `jitMaps/` writes (and any `keyMap.json`/`refMap.json` write) when the live `idCounter.json` prefix is no longer the one its build context was created from, so a page build that outlives a rebuild cannot leave files describing the old build (`server-dev/lib/server/skipStaleMapWrites.js`). For that check to hold, the manager's `publishBuildDirectory` moves `idCounter.json` into the live build directory before any other file, so the new prefix is live before the new maps are.

Dev readers resolve a key against the skeleton maps plus every `jitMaps/` file (`server-dev/lib/server/readMergedMaps.js`): server errors through `createHandleError` and client errors through `logClientError`, both via the request context's `readMaps`, and `/lowdefy-docs/find/{id}`. `loadAndResolveErrorLocation` takes `readMaps` as an option and reads `keyMap.json`/`refMap.json` without it through `readConfigFile` without it.

#### Production and e2e servers read the gzipped maps

The production and e2e servers resolve keys from `keyMap.json.gz` and `refMap.json.gz`, the gzipped maps their build scripts ask the build to write, and never read the plain maps, which deploy output leaves out. `readMaps` (`servers/{server,server-e2e}/lib/server/log/readMaps.js`) reads both with `fs`, gunzips them with `zlib` and parses them with `JSON.parse` (neither carries serializer markers), then hands the key map's columns to `createColumnarKeyMap`, which every key map reader in `@lowdefy/errors` takes in place of a plain key map. `zlib` stays out of `@lowdefy/errors`, which the browser bundle imports, and `readConfigFile` cannot read them, since it decodes every file as UTF-8.

The maps load once per process, on the first error that carries a `configKey`, and stay in a module-level promise, not in the 100-entry `fileCache` LRU behind `readConfigFile`, which would evict them on a large app. Errors that arrive while the first load runs share it. `createHandleError` imports `readMaps` rather than reading the context, because `@lowdefy/api`'s `createSystemContext` builds the auth-hook context from a fixed field list; `apiContext` sets `context.readMaps` for `logClientError`.

#### Columnar key map

`keyMap.json.gz` stores the key map in columns, because the servers hold it for their lifetime. A full build's key ids are base-36 counters (`makeId`), so each id less the smallest is an index into every column: `segment` (an index into `segments`, the distinct path segments, -1 where no entry has that id), `parent` (the parent's index, -1 when the parent is not in the map), `line` (0 for none), and two sparse lists, `refs` (`[index, refId]` for each entry that sets `r`) and `ignoreBuildChecks` (`[index, value]`). `encodeColumnarKeyMap` throws on an id that is not a canonical base-36 counter id or an entry not in the short shape, so a build never writes columns a server reads wrong.

`createColumnarKeyMap` holds the columns as `Int32Array`s and builds an entry, in the short shape, only when a reader asks for it with `get(id)`. An entry whose parent is not in the map (a tree root) has no `p`, so `resolveKeyEntry` gives it `parentId: null` where the plain map names the unwritten id; paths, refs, lines and ignored checks are the same. The readers read entries through the internal `readKeyMapEntry`, which takes either kind of map.

On a large app (1.16 million keys) the columns gzip to 3.3 MB against 10.4 MB for `keyMap.json`, and a server that loads them keeps about 48 MB instead of 151 MB of heap, peaks about 166 MB above its baseline while loading instead of about 550 MB, and loads in about 70 ms instead of about 500 ms. Resolving a key takes the same few microseconds.

A build without the `.gz` files (one from before them, or a deploy that strips them) is remembered: the first `ENOENT` resolves to no maps, and no later error touches the filesystem, so a request that logs an error does not pay for two failed reads each time. Any other fault (a read error, a bad gzip, invalid JSON) may be transient: it is logged once per process at `warn`, and the next error reads again. Either way the error is logged without a location.

### Location Resolution

Three functions handle different resolution contexts (all in `@lowdefy/errors`):

| Function                      | Context            | Signature                                                                 |
| ----------------------------- | ------------------ | ------------------------------------------------------------------------- |
| `resolveConfigLocation`       | Sync, post-addKeys | `({ configKey, keyMap, refMap, configDirectory })` → `{ source, config }` |
| `resolveErrorLocation`        | Sync, unified      | `(error, { keyMap, refMap, configDirectory })` — mutates error            |
| `loadAndResolveErrorLocation` | Async, runtime     | `({ error, readConfigFile, configDirectory })` → `{ source, config }`     |

```javascript
import { resolveConfigLocation } from '@lowdefy/errors';

const location = resolveConfigLocation({
  configKey: 'abc123',
  keyMap: context.keyMap,
  refMap: context.refMap,
  configDirectory: '/Users/dev/myapp',
});
// Returns:
// {
//   source: '/Users/dev/myapp/pages/home.yaml:15',  // absolute path:line
//   config: 'pages.0.blocks.0',                      // config path
// }
```

### Error Class Hierarchy

All error classes in `@lowdefy/errors` with single flat entry point:

| Error Class                       | Purpose                                                   | Thrown By                                                | Stack in CLI      |
| --------------------------------- | --------------------------------------------------------- | -------------------------------------------------------- | ----------------- |
| `LowdefyInternalError`            | Internal Lowdefy bugs                                     | Anywhere inside Lowdefy                                  | Yes (bugs)        |
| `ConfigError`                     | Config validation errors                                  | Build validation                                         | No (use source)   |
| `ConfigWarning`                   | Config inconsistencies                                    | Build validation                                         | No (use source)   |
| `BuildError`                      | Summary after errors logged                               | `logCollectedErrors`                                     | No (summary)      |
| `PluginError`                     | Base class (not used directly)                            | —                                                        | —                 |
| `OperatorError`                   | Operator failures                                         | Operator parsers                                         | No (use received) |
| `ActionError`                     | Action failures                                           | Action runner (engine)                                   | No (use received) |
| `RequestError`                    | Request/connection failures                               | Request handler (API)                                    | No (use location) |
| `BlockError`                      | Block rendering failures                                  | ErrorBoundary (client)                                   | No (use received) |
| `ServiceError`                    | External service failures (network, timeout, 5xx, 429)    | Plugin interface layer                                   | No (use service)  |
| `AuthenticationError`             | Unauthenticated request (401)                             | API authorization gates                                  | No (warn line)    |
| `TwoFactorEnrolmentRequiredError` | Unenrolled caller under `twoFactor.required` (403)        | Authorization gate                                       | No (warn line)    |
| `AuthorizationError`              | Authenticated caller refused by a gate (wrong roles, 403) | Request/endpoint/agent/websocket/auth-step gates         | No (warn line)    |
| `UserError`                       | Expected user-interaction outcome                         | Validate, Throw, `:throw`/`:reject`, client auth methods | No (client-only)  |

**Key markers:** All classes set `isLowdefyError = true` — survives serialization, replaces `instanceof` checks.

### Faults vs. expected outcomes

Every error is one of two things, and the class says which:

- **A fault** — something a developer (config) or Lowdefy (internal) or an operator (service) has to fix. `ConfigError`, `LowdefyInternalError`, `ServiceError` and the `PluginError` subclasses are faults. They are logged at error level, resolved to a config location where one exists, captured to Sentry, and a browser-originated one is POSTed to `/api/client-error` so the server can log it with its source line.
- **An expected outcome** — the system worked and said no. `UserError` (validation failed, the author's `Throw`, a rejected sign-in), `AuthenticationError` (no credentials, 401), `AuthorizationError` (authenticated but wrong roles, 403 — the gate's message may stay deliberately generic so it does not reveal what exists) and `TwoFactorEnrolmentRequiredError` (403) are expected. They still surface to the caller — the message displays, `catch:` actions run, the HTTP status is right — but they log as one warn line on the server or to the browser console only, never at error level, never to Sentry, never against a config location.

The test when classifying: _would a developer need to change config to stop this from happening?_ If not, it is not an `ActionError`/`RequestError`/`ConfigError`.

`expectedErrorNames` (`@lowdefy/errors`) is the set of these four names, and `isExpectedError(error)` is the one test over it, keyed on `name` because a serializer round trip or another package's copy of a class keeps the name but not the class identity. Every consumer that tells the two apart calls it: the client `handleError` (console only, no POST, no dev error bar), the dev server's `evaluateInvariants` (never an `action-error` for a journey) and its agent feed, the servers' error handlers, `runRoutine`, websocket frames, Dynamic block fallbacks, background and detached runs, the MCP and auth hook paths and the phone shell's `reportShellError`. Before the shared test, each site hand-coded a subset and they drifted: the same refusal logged at warn over HTTP and at error over a websocket or a nested `CallApi`. The servers' error handlers answer an expected outcome themselves as `{ name, message }` with a 400, 401 or 403 and no `~e` marker (the status, warning line and page text for each name come from one table, `expectedAnswers` in `@lowdefy/errors`, which all three servers read), so `client-core/src/request.js` rebuilds its class from `name`; without that the client threw a plain `Error`, the action runner wrapped it as an `ActionError`, and a role refusal was reported and failed journeys as a fault.

**A refused endpoint payload is classified by who built it.** `validatePayload` (`packages/api/src/routes/endpoints/`) throws a `ConfigError` carrying the endpoint's `configKey` when the app's own config built the payload: a page's `CallAPI` (a call that names its page), a `CallApi` step, a detached target, a Dynamic block's endpoint, an auth or agent hook, a `schedule.payload`. Only an outside caller's payload (`outsideCaller`: an API client that names no page, an MCP tool call, an agent tool call, whose model wrote the input) is refused with a `UserError`. A page sending a payload its own endpoint refuses is a config fault, so it is logged as one and fails a journey.

**Auth server rejections are expected outcomes.** BetterAuth's client resolves `{ data, error }`; `unwrap` in `packages/client-core/src/auth/createAuthMethods.js` rethrows an `error.status` in the 4xx range as a `UserError` (with `metaData: { code, status }` for page config to branch on) and anything else — a 5xx or network failure — as a plain `Error`, which the action runner wraps as an `ActionError` and reports. Server-side, `options.onAPIError.onError` (`packages/api/src/routes/auth/createOnAPIError.js`) owns BetterAuth's API-error logging: a 4xx `APIError` is one warn line, everything else goes to the `handleError` of a system context (the callback cannot reach the request's own), unless a hook routine already reported it (`handled`). A hook routine's expected outcome (a `:throw`, a nested refusal) becomes a 400 `APIError`, as `:reject` does. The auth email sends (`runReportingFaults`) report a fault the same way before BetterAuth sees it, and `createAuthLogger` writes BetterAuth's own lines with an `Error` arg under `err` and any other arg by type only. Without it BetterAuth's router logged every 4xx at error level whenever the logger level was `warn` or `debug`, so a wrong password or an expired magic link produced an `ERROR [Better Auth]` line on every attempt.

**Key principle:** Plugins throw errors without knowing about config keys. The interface layer catches all errors and adds `configKey` for location resolution.

### Property Extraction from Cause Chain

All error constructors follow the TC39 standard: `new MyError(message, { cause, ...options })`. When wrapping an error via `cause`, properties are extracted from the cause as fallbacks:

| Property    | ConfigError                             | PluginError (base)                      | ServiceError        |
| ----------- | --------------------------------------- | --------------------------------------- | ------------------- |
| `configKey` | `options.configKey ?? cause?.configKey` | `cause?.configKey ?? options.configKey` | `options.configKey` |
| `received`  | `options.received ?? cause?.received`   | `options.received ?? cause?.received`   | N/A                 |
| `message`   | `message ?? cause?.message`             | `message ?? cause?.message`             | `message`           |

The `cause` property is set via TC39 standard `error.cause`, and the CLI logger walks the cause chain displaying `Caused by:` lines. `extractErrorProps` recursively serializes Error causes.

```javascript
// Plain error with received (e.g., from operator parser)
const err = new Error('bad input');
err.received = { _if: [true, 'a', 'b'] };
err.configKey = 'abc123';

// Wrapping preserves both properties via cause chain
const configError = new ConfigError(undefined, { cause: err });
configError.received; // { _if: [true, 'a', 'b'] }
configError.configKey; // 'abc123'
configError.cause; // err
```

### Error Catch Layers

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           ERROR CATCH LAYERS                                │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  Layer 1: TOP LEVEL (build/server/client entry points)                      │
│  ├─ Catches: Everything that bubbles up                                     │
│  ├─ Calls: context.handleError(error) — resolves location, logs, Sentry     │
│  └─ Re-throws: ConfigError, OperatorError, ActionError, etc. (formatted)    │
│                                                                             │
│  Layer 2: PLUGIN INTERFACE (parsers, action runner, request handler)        │
│  ├─ Catches: All errors from plugin code                                    │
│  ├─ Adds configKey to ALL errors for location tracing                       │
│  ├─ ConfigError: adds configKey if not present, re-throws                   │
│  ├─ ServiceError: creates new ServiceError(undefined, { cause: error, service, configKey }) │
│  └─ Plain Error: wraps in typed error (OperatorError, ActionError, etc.)    │
│                                                                             │
│  Layer 3: BUILD VALIDATION (schema, refs, type checking)                    │
│  ├─ Errors: collectExceptions(context, new ConfigError('...', { configKey }))  │
│  └─ Warnings: context.handleWarning(new ConfigWarning('...', { configKey }))   │
│                                                                             │
│  Layer 4: PLUGIN CODE (operators, actions, blocks, connections)             │
│  ├─ Throws: Plain Error('simple message')                                   │
│  └─ No knowledge of Lowdefy error classes                                   │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## handleError and handleWarning

Error handling is separate from logging. `handleError` and `handleWarning` are explicit functions — not hidden behind logger methods.

### handleError

| Environment | Access                          | Async | Created By                            |
| ----------- | ------------------------------- | ----- | ------------------------------------- |
| **Build**   | `context.handleError`           | Sync  | `createBuildHandleError({ context })` |
| **Server**  | `context.handleError`           | Async | `createHandleError({ ... })`          |
| **Browser** | `lowdefy._internal.handleError` | Async | `createHandleError(lowdefy)`          |
| **CLI**     | `errorHandler` (imported)       | Async | Direct function                       |

**Build handleError** (`packages/build/src/utils/createBuildHandleError.js`):

```javascript
function handleError(error) {
  try {
    resolveErrorLocation(error, {
      keyMap: context.keyMap,
      refMap: context.refMap,
      configDirectory: context.directories?.config,
    });
    context.logger.error(error); // Just logger.error(error) — display layer formats
  } catch {
    try {
      context.logger.error(error);
    } catch {
      console.error(error);
    }
  }
}
```

Three-layer safety net: resolve + log → log without resolve → console.error.

**Server handleError** (`packages/servers/*/lib/server/log/createHandleError.js`):

Per-request, async. Reads keyMap/refMap from build artifacts (in dev, merged with the JIT page builds' `jitMaps/` files through the context's `readMaps`; in production and e2e, the gzipped maps, loaded once per process), resolves location, logs with request metadata (user, URL, headers), captures to Sentry. It also sets `error.handled = true` — the signal the browser reads to know this error was already logged server-side. Once `handleError` has run, the error crosses the wire under the wire policy in [Readers and their policies](#readers-and-their-policies).

**Browser handleError** (`packages/client-core/src/createHandleError.js`):

Deduplicates by `message:configKey`, where the message is the dev error's in dev (see [Dev tools](#dev-tools)) — which is why the wire keeps `configKey`. Two paths:

1. **Already-logged errors** (`handled` is true): Logs to browser console only — the server already logged it, no round-trip needed.
2. **Client-originated errors** (`handled` falsy): Serializes error via `serializer.serialize()` (uses `~e` marker), sends to `/api/client-error`, receives resolved `source` back, displays via shared browser logger.

The gate is `handled`, not `source`. `source` conflates _has a resolved config location_ with _was already logged_, and the two come apart: a `LowdefyInternalError` is logged server-side but never gets a `source`, because location resolution is deliberately skipped for it. Keying on `source` therefore POSTed every internal error back and had it logged twice.

### handleWarning

Build-only. Created by `createHandleWarning({ context })`.

```javascript
function handleWarning(warning) {
  // 1. Check suppression
  if (shouldSuppressBuildCheck(warning, context.keyMap)) return;

  // 2. Escalate in prod if marked prodError
  if (warning.prodError && context.stage === 'prod') {
    collectExceptions(context, warning); // ConfigWarning extends ConfigError
    return;
  }

  // 3. Resolve location
  resolveErrorLocation(warning, { keyMap, refMap, configDirectory });

  // 4. Dedup by source location
  const dedupKey = warning.source ?? warning.message;
  if (context.seenSourceLines?.has(dedupKey)) return;
  context.seenSourceLines?.add(dedupKey);

  // 5. Log
  context.logger.warn(warning);
}
```

**Usage:**

```javascript
context.handleWarning(
  new ConfigWarning('_state references "userName" but no block with id "userName" exists.', {
    configKey: obj['~k'],
    checkSlug: 'state-refs',
    prodError: true,
  })
);
```

## Readers and their policies

A server error has four readers, and each gets its own policy:

| Reader                                                                                                                                                                | Sees                                                                                                                                        | Where                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **End user and app config** (toast, `_actions: x.error`, `_request_details`, client `_error`, websocket `onError`, AgentChat `_event: message`, an app agent's model) | The author's message, or the generic one                                                                                                    | Every Lowdefy route and transport, identical in dev and prod |
| **Dev tools** (error bar, browser console, dev terminal, agent error feed, dev MCP tool results)                                                                      | The full error, through `devError`                                                                                                          | Dev server only                                              |
| **Prod logs and Sentry**                                                                                                                                              | Allowlisted fields per error node, every emitted string scrubbed of known secret values                                                     | Prod server only                                             |
| **Routine and client catch config** (`_error`)                                                                                                                        | An Error with name, message, code, statusCode, a ServiceError's retryAfter and cause; secrets scrubbed; generic again if sent to the client | Identical in dev and prod                                    |

The dev/prod split never touches anything config can read. A `:catch` or a client `catch` list behaves the same on a laptop and in production, so an author cannot write error handling that only works in dev.

The three shapes that walk an error — the wire, the prod log and `_error`'s — are projections over the one serializer walk. `serializer.serialize(value, { projectError })` passes `projectError` to `extractErrorProps`, which calls it once per error node: the cause chain, an `Error`-valued own property, and an `Error` nested in a plain object or array. `project(err)` returns the props to emit for that node, and the walk recurses into the `cause` it returns, so a projection can rename `name`, replace `message`, add `requestId` or drop the cause, at every depth. `@lowdefy/helpers` knows only how to walk; which fields an audience sees stays with the package that owns the audience.

### `code` and `statusCode`

Every projection reads the two fields with `readErrorCodes` (`@lowdefy/errors`), one rule over the conventions libraries already follow instead of a per-driver table that goes stale:

- `code` — the node's own `code` (Node system errors, Postgres SQLSTATE, MongoDB, axios).
- `statusCode` — the first of the node's `statusCode`, `status` and `response.status` that is a number.

The rule reads each node's own fields, so the top-level error must carry them for config to branch on `statusCode` without reading the cause. `PluginError`'s constructor lifts both from its `cause` by the same rule, one level, which covers `RequestError`, `OperatorError` and `ActionError`. `AxiosHttp` sets `code` and `statusCode` (`error.response.status`) on the `Error` it throws for a non-2xx response, because that wrapper has no status of its own for `PluginError` to lift.

### Wire: end user and app config

**Every error a server sends to a user or app config goes through one projection, `createWireProjection(context)`** (`packages/api/src/response/createWireProjection.js`). Three functions exported from `@lowdefy/api` apply it, one per call shape: `redactErrorResponse(context, error)` for an error alone, `redactResponse(context, response)` for a response value that may contain one, and `buildEndpointResult(context, { error, response, status })` for the endpoint wire object. All three own the serialization as well as the policy, so there is no bare `serializer.serialize(error)` in response position for a caller to forget.

`redactResponse` exists because a response is an error-serialization site whenever it holds an error — `makeReplacer` wraps any `Error` it meets anywhere in a value. That is invisible to a grep for `serialize(error)`, which is why it is a function rather than a rule to remember. It governs the `response` field of `buildEndpointResult` and the request body from `callRequest`. It also serializes with `skipMarkers`: a response built from config (a `:return` literal, a `:set_state` value read back) carries that config's hidden `~k`, `~r` and `~l` markers, and the plain `serialize` would write them out as keys and wrap marked arrays as `{ '~arr': [...] }`. A webhook response goes to a third party verbatim and the dev tools return the wire as it is, so the markers stay off the wire.

**Only the author's message crosses.** A library's message embeds whatever the library saw — a URL with credentials, SQL, a hostname — so every error except the pass-through classes becomes:

| Field            | Value                                                                                      | Why it crosses                                                                                                                                                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`           | The class name if it is in `lowdefyErrorNames`, else `Error`                               | Config branches on it. A foreign class name can itself say which library or driver failed.                                                                                                                                                                                         |
| `message`        | `server.genericError`, translated for the request's locale                                 | The one generic message. A per-class set would tell the user nothing more useful.                                                                                                                                                                                                  |
| `code`           | `readErrorCodes`                                                                           | Config tells a duplicate key (`11000`) from anything else.                                                                                                                                                                                                                         |
| `statusCode`     | `readErrorCodes`                                                                           | Config tells a missing record (404) from an outage, and a client `catch` list can branch where a page request has no routine.                                                                                                                                                      |
| `configKey`      | The node's `~k` (`PluginError`'s `null` default becomes `undefined`, which the walk drops) | Names a config node the client already holds, and is half of the browser's dedup key.                                                                                                                                                                                              |
| `requestId`      | `context.rid`                                                                              | Printed on the browser console line; matches the server log line and the Sentry `requestId` tag.                                                                                                                                                                                   |
| `isLowdefyError` | Always `true`                                                                              | The client revives errors without running a constructor, so the flag exists only if the wire carries it. Without it the action runner wraps the error in a new `ActionError` without `handled`, POSTs it to `/api/client-error`, and the server logs and reports it a second time. |
| `handled`        | Copied from the node                                                                       | The already-logged gate (see [Browser handleError](#browser-handleerror)).                                                                                                                                                                                                         |

Nothing else crosses: no cause chain, no `source` or `config`, no `received`, no `stack`, no other own property. The full error stays in the server log, and in dev reaches the developer through `devError`.

**Pass-through classes.** Keyed on `err.name`, not `instanceof`: the error may come from another copy of `@lowdefy/errors` or from a serializer round trip, where the class identity is gone but the name survives.

- **`UserError`** keeps `name`, `message`, `cause`, `metaData`, `blockId`, `pageId`, `isReject`, `configKey`, `handled` and `requestId`, and sends `isLowdefyError: true` whether or not the node has it — an `_error` value rebuilt from a caught `UserError` keeps only its class. `UserError` is what an author or plugin throws when the message is meant for the user: `:throw`, `:reject`, a failed `ValidateSchema` step (its message is built from the schema path and rule, never the data, and it has no cause: the ajv errors stay in the step result and the log), and plugins such as the MCP payload check. Its `cause` is returned raw so the walk projects it too: an `Error` cause takes the generic shape, and a non-`Error` cause is author data, cleaned as a value.
- **Auth refusals** keep their message, like `UserError`, because the framework writes those messages to reveal nothing and clients act on them. `AUTH_REFUSAL_NAMES` lists `AuthenticationError`, `AuthorizationError` and `TwoFactorEnrolmentRequiredError`. The server error handlers answer each directly with `{ name, message }` and a 401 or 403, before the projection; the projection matters where one reaches an endpoint result, a websocket reply or an MCP tool result instead.

**The generic message is translated on the server.** `server.genericError` (English "Something went wrong.") is a built-in i18n string in `builtinMessages.js`, overridable per locale in `config.i18n.messages`. `createWireProjection` translates it once per projection with `translate({ key: 'server.genericError', i18n: context?.i18n })`, where `context.i18n.active` is the locale `createApiContext` resolved from the request headers. Translating on the server needs no wire flag to mark generic errors and covers every transport alike: a websocket broadcast and the agent chat stream carry a bare string, and MCP clients never run the browser's decode. The context is optional — a websocket broadcast has no single request and the server error handler can run before any request context exists — so without one the message is the English default and there is no `requestId`.

**Sites covered.** Every place a server error leaves the process to a user or app config:

- **`redactErrorResponse`**: the hono error handlers' 500 responses for `/api/` paths (`servers/*/src/middleware/errorHandler.js`) and `server-dev`'s page request route.
- **`buildEndpointResult`**: `callEndpoint`, `runScheduledEndpoint`, `runWebhookEndpoint`, `runDetachedEndpoint` and agent endpoint tool calls (`prepareAgent`). An endpoint result body carries an error at HTTP 200, and a cron or detached route returns one to a third party, so this is not only the 500 path.
- **`redactResponse`**: `callRequest`'s response and the `response` field of every endpoint result.
- **Websocket replies.** `createWebSocketConnection`'s `sendErrorPayload` answers a failed subscribe or publish with `{ type: 'error', websocketId, requestId, error: redactErrorResponse(context, error) }`. The client decodes it with `decodeServerError` and rejects the pending action with it.
- **Websocket broadcasts.** `createChannelRegistry`'s `broadcastError` sends a running channel's failure to each subscriber as a `message` string — `createWireProjection({ i18n: subscriber.i18n })(error).message`. Config reads a broadcast error only as a string (the channel's `onError`). The channel's context belongs to whoever subscribed first, so each subscriber object carries its own connection's `i18n` and the message is translated per subscriber. No `requestId`, since no single request raised it, and no `devError`, since the dev terminal already logs it and no dev tool displays a broadcast.
- **MCP tool errors.** Both branches of `createMcpServer` format through `formatErrorForAgent`, which in prod returns `createWireProjection(context)(error).message`: the wire message for a failed endpoint (from the endpoint result), and the projection of an error that never went through an endpoint result on the catch branch. In dev both branches return the full message instead — see [Dev tools](#dev-tools).
- **The agent chat stream.** `prepareAgent` passes `wireErrorMessage` into the agent context, since agent plugins cannot import `@lowdefy/api`. `handleAgentChat`'s `clientErrorText` returns it and is the `onError` of the outer `createUIMessageStream` and of both inner streams (`toUIMessageStream`, `createAgentUIStream`) — the AI SDK's default `onError` writes a tool error or in-stream error to the client raw. The AgentChat block hands that text to config as `_event: message`.
- **An app agent's tool results.** `buildAgentTools` throws the wire message of a failed endpoint back to the model, in both modes. The model's reply reaches the end user, so the model is a reader of the end-user kind, and an agent behaves in dev as it will in prod.

BetterAuth's own route bodies (`/api/auth/*`) are outside this policy: the auth library writes them for the user.

**What app config loses, knowingly.**

- The default error toast of an action shows "Something went wrong." for any server error the author did not write. `messages.error` on the action overrides the toast, and `_error` lets a `:catch` read the real message and choose what to send.
- `received` and `source` never cross. `errorToDisplayString` appends `Received: <json>` when `received` is present, so that branch is dead for every server-originated error, and config that rendered `_actions: x.error.received` reads `undefined`.
- The production browser loses the config location. Prod debugging happens in Sentry, which has it as `extra.configLocation`, and in the log, both found by `requestId`.

### Dev tools

**The dev server adds a `devError` field beside the wire error.** `redactErrorResponse` returns `{ '~e': <wire error> }` in every mode; when `context.mode === 'dev'` it adds `devError: { '~e': <full error> }` — the error as the dev terminal logs it: full cause chain, `stack`, `source` and `config`, plus `requestId`. It is neither scrubbed nor allowlisted, with one exception: `received` is dropped at every node. It holds evaluated values, resolved `_secret` values included, and a dev server can be reached over a LAN or tunnel. A failed request's error carries the connection's error only as a summary (see "A failed request's error carries no inputs" below); `devError` takes the connection's error itself from the error's non-enumerable `devCause`, so the dev tools keep its detail. `normalizeErrorSources` makes each `source` in `devError` config-relative, so the dev tools show the path the developer knows; it keys on the error-node shape (`name` and `message` both strings), so a `source` key inside author data — a `UserError`'s `cause` or `metaData` — is never rewritten.

`devError` sits beside `~e`, not inside it, because the serializer's reviver replaces any object holding `~e` with its error: a plain `serializer.deserialize` of the payload drops `devError`, so no decode path that forgets about it can hand it to config. `buildEndpointResult`'s `error` field is `redactErrorResponse`'s payload, so it carries `devError` in dev; its `response` field never does — an Error in a response value is data the routine returned, not a failure of the request.

**The client decodes server errors in one function.** `decodeServerError(payload)` (`packages/engine/src/decodeServerError.js`) deserializes the wire error and, when the payload has `devError`, records the deserialized dev error in a module-level `WeakMap` keyed by the decoded error. `getDevError(error)` reads it back. Every decode site calls it: `client-core/src/request.js` for non-2xx responses, `engine/src/callAPIHandler.js` for endpoint results (decoded once, so the stored `api.error` and the thrown error are the same object and the key matches), and `client-core/src/websocket/createWebSocketClient.js` for reply error frames. The engine owns the module and exports both functions because `@lowdefy/client` depends on `@lowdefy/engine`, not the reverse, and one module keeps every decode site and the error handler on the same `WeakMap`.

The `WeakMap` is the guarantee that config never reads `devError`. The decoded error is stored as `request.error` / `api.error`, rethrown, and read by config through `_actions`, `_request_details` and `_error`, so any property on it — enumerable or not — is one operator change away from config. The error handler calls `getDevError(error)` instead and shows the dev error when there is one; every other decision (the `UserError` branch, the `handled` gate, the POST to `/api/client-error`) stays on the error config sees. The module also records each decoded error in a `WeakSet` (`isDecodedServerError`), which the action runner uses to pass a server error to a `catch` list's `_error` as decoded.

**`context.mode` is set by the server package.** Each server package sets it when it builds a request or system context: `server-dev`'s `createLowdefyContext` and auth-hook `createSystemContext` set `dev`; `server`'s auth-hook `createSystemContext` and `server`'s and `server-e2e`'s `apiContext` middleware set `prod`. `@lowdefy/api`'s `createSystemContext` takes `mode` and `scrubSecrets` from the server like its other fields. `@lowdefy/api` has no other environment signal. `NODE_ENV` is the wrong one: `lowdefy start` runs the production server on a laptop, and `NODE_ENV` is easy to mis-set on a deployment, while the package that is running cannot be wrong. Nor is `configDirectory`: production leaves it unset by omission, not by contract, and the e2e server sets it for location resolution. The e2e server takes `prod` so end-to-end tests assert what production users and config see. Only the dev-tool branches read `mode` — `redactErrorResponse`'s `devError` and `formatErrorForAgent` — never anything config reads.

**Dedup.** The browser error handler dedups on `${shown.message}:${error.configKey}:${error.requestId}`, where `shown` is the dev error when there is one. Every server failure carries its own `requestId`, so each one logs with the ID support will ask for — in prod, where every server failure has the same generic message, a key without it would log only an action's first failure per page load. One failure reaching `handleError` twice still logs once, and a client error, which has no `requestId`, dedups on message and `configKey` as before. That key is the only dedup for errors bound for `handleError`: `Actions.logActionError` keeps its own `${message}:${action.id}` set only for the `UserError` console line, which bypasses `handleError`. Deduping every error there would, with every server message identical, hide each later failure of an action in dev too.

**`requestId` on the console line.** The browser logger prints `  Request ID: <id>` under a Lowdefy error that carries one. The console, not the toast, carries it: it is what a user or support quotes to find the matching log line and Sentry event.

**Other dev tools.** The dev terminal and the agent error feed (`GET /lowdefy-docs/build-status`) read the server's own logging, never the wire, so they keep full fidelity for every error that reaches `handleError`, but for a failed request's connection error, which they see as its summary. An expected error a routine `:catch` handles — a `RequestError`, `ServiceError` or `UserError` (a provider's 404 in a waterfall) — is logged once at debug by `runRoutine` instead, so it reaches neither the feed nor Sentry; a caught `ConfigError`, `OperatorError`, `LowdefyInternalError` or any other error still goes through `handleError` at error level, once the `:catch` has run (`routineContext.caught` and `routineContext.caughtFaults`, set by `controlTry` and inherited by nested controls and endpoint calls; `runRoutine` adds the fault to `caughtFaults`, and `controlTry`'s `settleCaughtFaults` reports it as `handleError(error, { caught })` before the routine answers, `caught` being false when the `:catch` passed the fault on, as `:throw: { _error: true }` does, or failed, unless an enclosing `:try` with a `:catch` handles it; the production server's sink ignores `caught`, the dev server's sink stamps it on its error store entry and the test hosts' fault sinks record it, so neither a browser nor a headless journey fails on a fault its routine caught); `server-dev` builds its logger with `createNodeLogger`'s default `err` serializer. The dev MCP route serves a coding agent, a dev tool: `formatErrorForAgent` returns the message with ` (at <source>)` and ` Hint: <hint>` appended — `devError`'s for a failed endpoint, the caught error's on the catch branch.

**The agent feed's entries.** Browser and server entries share one shape: `name`, `message`, `hint`, `source`, `config`, `configKey`, `pageId`, plus `blockId` from the browser and `endpointId` and `requestId` from the server. When `logClientError` explains a browser error with a plugin-schema `ConfigError` ("property title must be type string"), `server-dev`'s `clientError.js` records that error, the one the terminal logs, not the original `BlockError`. The server store skips expected errors (`isExpectedError`) and `LowdefyInternalError`, which has no config location.

**A dev tool's own faults.** A dev tool reports outcomes as data (a failed step, a refusal, an app error), so an error it throws is either bad input from the agent, which it throws as a `UserError`, or a fault of the tool itself. `registerDevTool` in `createDocsMcpServer.js` catches a handler's throw: an expected error is answered with its message, anything else goes through `reportDevToolFault`, which logs it with its stack (`event: 'dev_tool_fault'`) and tells the agent the tool failed, not its app. `runJourney` does the same for a programming error (`TypeError`, `ReferenceError`, `RangeError`) in the journey runner, and the mutants route rethrows anything that is not a page build error to the error handler.

**Build status.** `serializeBuildException` keeps `cause` (the cause's message) and `stack` for an internal fault, a `LowdefyInternalError` or any non-Lowdefy error, since it has no source line; a config error stays located by its source alone. A failure before the build's own collection (a plugin that fails to import, a failed publish) is serialized the same way into `buildStatus.json`, and a plugin import failure carries its reason in the message.

**Dev-only exemptions.** `logClientError` returns `configError: serializer.serialize(validationError)` plus an absolute `source` at HTTP 200, and `server-dev`'s `clientError.js` is the only route that forwards them to the browser (prod and e2e return `{ success: true }`). `jitPage` sends build-error `stack` because `BuildErrorPage.jsx` renders it. Both carry more than the wire allows, on the developer's own machine.

**Known residual.** `errorHandler`'s `else` branch, for requests that never got a `lowdefyContext`, logs via `logger.error` without setting `handled` or `source`. The client therefore POSTs such an error back and it is logged twice. Without a context there is no `keyMap` access, so the round trip is what resolves the error's config location, and the duplicate log is the price of getting it.

### Prod logs and Sentry

The prod log cannot enumerate every field a library hides a credential in — axios alone carries them in `config.auth`, `config.params`, `config.headers` and `baseURL`. So it does not try to. Two layers, each covering what the other cannot.

**Layer 1 — the shape comes from an allowlist.** The prod logger (`servers/server/lib/server/log/createLogger.js`) passes `serializeErrorForLog` as pino's `err` serializer. It is the log projection, `projectErrorForLog` (`projectErrorForLog.js`), over the one walk, so it applies at every error node. Each node keeps:

- Every node: `name`, `message`, `stack`, `code`, `statusCode`, `cause`.
- Only nodes whose `name` is in `lowdefyErrorNames`: `configKey`, `source`, `config`, `handled`, `isLowdefyError`, `typeName`, `location`, `service`, `hint`, `methodName`, `metaData`, `blockId`, `pageId`, `isReject`, `collection`, `connectionId`, `organizationId`, `field`, `endpointId`, `stepId`. Libraries reuse some of these names for their own data — axios's `config` carries auth, params and headers — so keying on the field alone would let a library's copy through.

Everything else is dropped: axios's `config`, `request` and `response`, pg's `detail`, Node's `input`, any object a future library invents. Upstream response bodies go with them; that is the debugging cost of not depending on field names. `received` is dropped too: it is an operator's or control's evaluated input — a user's ID number, a token fetched by an earlier step — and the prod log and Sentry name where a fault happened, not the values it ran on. The dev server's log keeps it.

**A failed request's error carries no inputs.** `callRequestResolver` wraps a resolver's error without the evaluated request properties, which hold whatever the request sends (a chat thread, a form, a presigned link), and replaces the connection's error with its summary (`summarisedError`, from `errorSummaryForLog` in `@lowdefy/errors`): at each of up to four nodes the name, code, status code, message cut to 500 characters and stack frames, and no other field, so a MongoDB error's `errInfo` or `writeErrors` and an HTTP client's request body are never logged by any server, at any level, or sent to Sentry. A `ServiceError` reads its status, Retry-After and hint from the connection's error before the summary replaces it as the cause. The wrapper names the step by `endpointId`, `stepId` (a page request's id) and `connectionId`. The connection's error itself is kept as the non-enumerable `devCause`, which only `devError` reads. A connection that refuses a request (a MongoDB duplicate key) throws a plain `Error` with `code` and `hint`, and the `RequestError` keeps the `hint`. An error the connection already typed (a `ServiceError` on a MongoDB time limit, a `ConfigError`) is not re-wrapped, but `stampTypedError` gives it the same ids and summarises its cause the same way. A websocket source's failure is wrapped by the same `wrapResolverError`.

**Credentials derived from a secret are kept out of `received` at the source.** A value derived from a secret (an HMAC of it, a presigned link's signature) is not a known secret, so the scrub would not catch it. A failed request's error carries no request properties at all (above), so a request type's `meta.credentialProperties` (`AwsS3PutObject` names `url`) no longer has anything to mask. An operator whose params can hold one throws its refusals as a `ConfigError`, which the server parser reports without `received`: every `_hmac` refusal does, since its `key` is often derived from a root secret.

**Layer 2 — every emitted string is scrubbed by value.** The allowlist cannot make a message safe: a client library can put an API key into the URL in its message. The server knows every secret it holds, so `createSecretScrubber` (`@lowdefy/node-utils`) removes them from the finished output. Each server package builds it once at startup as `scrubSecrets` (`servers/*/lib/server/scrubSecrets.js`) and puts it on every request context and auth-hook system context beside `secrets`.

- **Which values:** every string leaf of the `LOWDEFY_SECRET_*` secrets (`getSecretsFromEnv`), plus `CRON_SECRET` and `BETTER_AUTH_SECRET`. Authors JSON-encode structured secrets and pick a leaf with `_json.parse`, and the log then holds the leaf, not the whole string, so when a value parses as a JSON object or array each of its string leaves joins the set too. Values shorter than 8 characters are skipped, so a secret like `true` or a port number does not shred unrelated text.
- **Values marked as credentials:** a value a routine makes at runtime (a new API key, a secret derived with `_hmac`) is not a secret the server holds. The `_credential` operator marks it: the server parser hands every operator `markCredential` (`@lowdefy/node-utils`), which adds the value's string leaves to the current credential scope. Each server runs every HTTP request in its own scope (`runInCredentialScope`, an `AsyncLocalStorage` entered by an `app.use('*')` middleware in `src/app.js`), and `createWebSocketConnection` runs each websocket frame in one. The scrub `createSecretScrubber` returns also applies `scrubCredentials`, which reads the scope of the code that writes the line, so a marked value is scrubbed from every log line, Sentry event and `_error` message for the rest of that request, whichever logger writes it. Outside a scope (server start-up) `markCredential` throws, and `scrubCredentials` has nothing to replace.
  - **Work that outlives the scope.** The request's root span ends when the response is written, after the middleware chain (and the scope) has returned, and a span the request started can end later still, so Sentry's hooks can run with no scope. The Sentry middleware puts `bindCredentialScrub()` on the request's Sentry isolation scope as `sdkProcessingMetadata.scrubRequestCredentials`. Sentry copies it onto every error event of the request, and `scrubEvent` applies it in `beforeSend`. Sentry's Http integration gives a request its isolation scope when Node emits the server's `request` event; a WebSocket upgrade arrives on the `upgrade` event instead and would run in the process-wide default scope, where each upgrade would overwrite the scrub every socket shares. `upgradeIsolationScope` (`src/middleware/`, before the Sentry middleware) runs each upgrade in a scope of its own, and the websocket route runs the socket's open, message, close and error events in that scope (`bindIsolationScope`), since they arrive on the connection, outside the upgrade's async context. It forks only upgrades: a normal request's root `http.server` span captured the scope it started in, and the scrub must land on that scope.
  - **Streamed spans.** Sentry 11 streams each span on its own (no transaction events; `beforeSendTransaction` never runs), and `beforeSendSpan` gets the span as plain data with no scope or `sdkProcessingMetadata`. A span ends in three steps: Sentry emits `spanEnd`, then `afterSpanEnd`, whose `SpanStreaming` hook builds the span's data, adds the request's headers and URL to the root span, and runs `beforeSendSpan` at once; then the span is buffered and sent about 500 ms after the root ends, every 5 s, or on `flush()`. `trackSpanCredentialScrubs` (added after `Sentry.init`, whether Lowdefy traces or not) reads the scrub at `spanEnd` from the isolation scope the span started in (`getCapturedScopesOnSpan`, from `@sentry/core`) and keeps it in `spanCredentialScrubs`, a map by span id; `scrubSpan` (`beforeSendSpan`) takes it out and runs `scrubEvent` with it. Its `afterSpanEnd` hook runs after Sentry's and removes the entry of a span Sentry did not send (unsampled), so the map only ever holds spans that are ending right now. Sentry sends a span unchanged when `beforeSendSpan` throws, and sends it anyway when it returns nothing, so `scrubSpan` never throws: when the scrub fails it sends the span with its ids and timing only, named `[REDACTED]` and marked `lowdefy.scrub_failed`. A credential is scrubbed from a span only once it is marked: a span that ended before the request marked a value is sent without that value scrubbed.
  - **The span name is never scrubbed.** When it sends a batch, Sentry refreshes each span's `sentry.segment.name` from the root span's live name, after `beforeSendSpan` has run. The Http integration names the root span by its method alone; the Sentry middleware renames it, once the handler has answered, to the method and the route as registered (`POST /api/endpoints/*`, from Hono's `routePath`), never the request's own path, so nothing the client sent is in it. The path and query, scrubbed, are on the span's `url.*` attributes.
  - **Detached calls.** A `CallApi` with `detached: true` runs its target as a new request with a new scope. The dispatcher sends the values it has marked (`getMarkedCredentials`) in the `CRON_SECRET`-gated body as `credentials`, and `runDetachedEndpoint` marks them before it logs anything.
- **Which forms:** the raw value, its `encodeURIComponent` form, its JSON-escaped form, and its base64 and base64url forms at all three byte alignments, each replaced with `[REDACTED]`. A secret inside a larger base64 payload — a Basic auth header built from `user:password` — only matches the secret's own base64 when both start on the same 3-byte boundary, so the scrubber encodes the value at each offset and keeps only the characters whose bits fall wholly inside the secret. Forms are replaced longest first, so a form is removed whole before a shorter form it contains can break it up.
- **Where, for the log:** pino's `hooks.streamWrite` on the prod logger, through `createNodeLogger`'s `hooks` option. It sees each finished JSON line, so it covers every field of every log call — `err`, debug payloads, request results — with no walker to miss one.
- **Where, for Sentry:** `initSentry` sets `beforeSend`, `beforeSendSpan` and `beforeBreadcrumb`, each running `scrubEvent` (through `scrubSpan` for spans), which scrubs every string in the event. `beforeSend` covers error events with their cause chain; the span hook covers outgoing request URLs with their query strings, sent on every sampled request whether it failed or not; `beforeBreadcrumb` covers the outgoing request URLs the HTTP integration records. `captureSentryError` sends `serializeErrorForLog(error)` as `extra.error` — Sentry's own serialization carries only names, messages and stacks — and adds `requestId` as a tag.
- **What Sentry collects is pinned.** Sentry 11 replaced `sendDefaultPii` with `dataCollection`, whose defaults send cookies (the session cookie among them), request and response bodies, the client IP, database query data and AI inputs and outputs. None of these is a value the scrub knows. `initSentry` passes `sentryDataCollection` (`lib/server/sentry/sentryDataCollection.js`), the Sentry 10 baseline with cookies turned off (Sentry 10 attached the request's cookies to server error events): no user info or cookies, no bodies, headers and query parameters whose names carry the client's address (`forwarded`, `-ip`, `remote-`, `via`, `-user`) filtered on top of Sentry's own sensitive names (auth, token, session, key, cookie...), no database query data, queue arguments, GraphQL variables, AI or MCP content or stack-frame variables, 7 lines of source context (GraphQL documents are sent, with their literal values replaced by Sentry). The request part is one module, `lib/sentry/sentryHttpDataCollection.js`, which the browser SDK (`initSentryClient`) uses as is for user info, cookies, headers, bodies and query parameters, which also stops Sentry inferring the user's IP from browser uploads. Both set `attachStacktrace: false`, Sentry 10's default, so captured messages keep their issue grouping. No `logger.sentry` key changes any of it.
- **Incoming request bodies** are off through `dataCollection.httpBodies: []`: the Http integration uses `'none'` when `incomingRequest` is not listed and no `maxRequestBodySize` is passed. (Sentry 10's `maxIncomingRequestBodySize` is silently ignored by Sentry 11.)
- **The error sink's fallback.** When location resolution or the log call throws, the prod `createHandleError` falls back to `console.error`, which writes to stderr past pino and its line scrub. It writes `scrubSecrets(JSON.stringify(serializeErrorForLog(error)))` so the fallback gets both layers by hand.

**The dev and e2e servers keep the full default.** `server-dev` builds its logger with `createNodeLogger`'s default `err` serializer and no secret scrub, because the CLI's dev terminal is parsed from that pino output and the developer needs the full error. `server-e2e`'s logs belong to a test run and never reach a log drain. Both still build `scrubSecrets`, because `_error` reads it off the context and must behave identically in every mode. Their loggers do run `scrubCredentials` as their `streamWrite` hook, so a value marked with `_credential` never prints there either: agents read the dev log.

**The gap, stated.** A credential the server never held and config did not mark with `_credential` — an OAuth token fetched at runtime, a session token from an upstream — survives layer 2. Layer 1 drops it from library fields such as axios's `config` and from `received`. It still reaches the log when a library writes it into a message. Sentry's own server-side scrubbing is the backstop.

**Personal data stays in the log.** Driver messages quote row data: SQL with bound values, MongoDB E11000 duplicate keys, Postgres constraint text. The scrub removes secrets, not personal data, which is normal practice for error logs.

### `_error`: routine and client catch config

`_error` (`packages/plugins/operators/operators-js/src/operators/shared/error.js`) is one operator registered in both the client and server operator lists. It returns the `error` the parser hands it: the whole Error for `true` or `{ all: true }`, a field through `getFromObject` for a key, and `null` or the default outside a catch. The whole error is returned as is, not through `getFromObject`'s `all` branch, because that copies through the serializer and revives the Error with an enumerable `message`.

**The lexical rule.** Inside a server `:catch`, `_error` is the error of the innermost enclosing `:catch`. After an inner `:try` finishes, the outer `:catch` reads its own error again. A `:finally` reads the error of the `:catch` enclosing its `:try`, or `null`. Two `:parallel` branches each read their own. `:reject` bypasses `:catch`, so `_error` never holds a reject.

**The child routine context.** `controlTry` runs its `:catch` routine with `{ ...routineContext, error }` and runs `:try` and `:finally` with the context it received, the way `controlFor` passes `items`. Setting a field on the shared `routineContext` would break the lexical rule: `controlTry` hands one object to all three routines and `controlParallel` hands it to every branch at once, so an inner `:try` would overwrite the outer error without restoring it and parallel branches would read each other's. The child still shares `steps` and `state`, because routines mutate those objects in place. Every root routine context (`callEndpoint`, `invokeEndpoint`, `runScheduledEndpoint`, `runWebhookEndpoint`, `runDetachedEndpoint`, and `callRequest`'s frame for a page request) starts with `error: null`.

**`operatorScope`.** Every routine step and control evaluates operators through `evaluateRoutineOperators`, which spreads `operatorScope(routineContext)` — `{ error, items, payload, state, steps }`, with `error` defaulting to `null` — into `context.evaluateOperators`. `createEvaluateOperators` forwards `error` to `ServerParser.parse`, which passes it to every operator and to the `parser` it hands operators such as `_function`. A site that picked the frame fields off by hand and missed `error` would make `_error` silently `null` there — a request step inside a `:for` inside a `:catch`, say — and the "`null` outside a catch" rule means nothing would reveal it. A future scope field goes in `operatorScope` once.

On the client, `Actions.callActions` runs the main pass with `parseScope: { error: null }` and the catch pass with `parseScope: { error: caught }`. `callActionLoop`, `callAction`, `callAsyncAction`, `callControl` and `evaluateControlValue` carry `parseScope`, and every `parser.parse` call in that path spreads it; `WebParser.parse` passes `error` to every operator.

**The shape, built by `projectCaughtError`** (`@lowdefy/helpers`, so both sides apply the same field rule). It rebuilds the caught error as an Error — `Object.create` on the class's prototype from `lowdefyErrorTypes`, or `Error` for a foreign name — with only:

- `name`.
- `message`, scrubbed, defined as non-enumerable as on a constructed Error, so `JSON.stringify` skips it and an `_error` sent to a plugin as data (an HTTP body, a database insert) records no message.
- `code` (scrubbed when it is a string) and `statusCode`, by `readErrorCodes`.
- `handled`, copied. The server's error sink sets it once it has logged the error, and the client skips reporting a handled error back to the server, so a rethrown `_error` without it would be logged a second time.
- `retryAfter`, on a `ServiceError` that has one: the Retry-After the service sent (seconds or an HTTP date), so a routine can back off as long as the service asked, as an enrichment worker does for a throttled or out-of-capacity treg call.
- `cause`, when it is an Error, projected the same way down the chain (a cycle is cut, not followed).
- For a `UserError` only: a non-Error `cause` and `metaData`, deep-scrubbed. The author wrote them in config; any other class's non-Error cause is library data, such as a response body.

Nothing else: no `received`, `source`, `config`, `configKey`, `location` or `stack`. A non-Error thrown value becomes `new Error(String(value))` first.

**Why the raw error never enters scope.** `controlTry` builds the value once, when the `:catch` starts: `projectCaughtError(res.error, { scrub: context.scrubSecrets })`. Building it in the operator would rebuild the scrub on every read, and putting the raw error on the child context would hand every operator in scope its `received` — which can hold a token fetched at runtime that the scrub does not know — and its `source`.

**Client values.** For a server error the action runner passes the decoded error as is (`isDecodedServerError`): the wire shape, generic unless the author wrote it. For a client-side error it passes `projectCaughtError(error)` plus `actionId`, unscrubbed and with its real message: the browser built it from data it already holds and holds no server secrets.

**The wire policy follows the value.** `_error` returns an Error, so wherever config sends the whole value — a `:throw`'s `:cause`, a `:return` value, a field inside either — the serializer meets an Error node and applies the wire projection. The natural rethrow, `:throw: Customer lookup failed` with `:cause: { _error: true }`, therefore sends the cause generic. To send the real message the author names it: `:throw: { _error: message }`. `controlThrow` rethrows an Error message unchanged instead of wrapping it in a `UserError` (whose message the wire would pass through as author text), ignoring `:cause`; the wire then makes it generic unless it was a `UserError`, keeping `code` and `statusCode`. `controlReject` given an Error rejects with a `UserError` whose message is that Error's wire message — the author's for a `UserError` or an auth refusal, the generic one otherwise.

## Build-Time Error Handling

### Error Formatting and Collection

Build-time errors use classes from `@lowdefy/errors`:

```javascript
import { ConfigError, ConfigWarning } from '@lowdefy/errors';

// Fatal error — collected, build continues until checkpoint
collectExceptions(
  context,
  new ConfigError(`Block type "Buton" not found.`, {
    configKey: block['~k'],
    checkSlug: 'types',
  })
);

// Warning — suppression, dedup, location resolution
context.handleWarning(
  new ConfigWarning(`_state references "userName" but no block with id "userName" exists.`, {
    configKey: obj['~k'],
    checkSlug: 'state-refs',
    prodError: true,
  })
);
```

**Output format:**

```
/Users/dev/myapp/pages/home.yaml:15
[ConfigError] Block type "Buton" not found. Did you mean "Button"?
```

### Error Collection (Multi-Error Reporting)

Instead of stopping on the first error, the build system collects all errors and reports them at once.

**How it works:**

1. `createContext` initializes `context.errors = []` array
2. `collectExceptions(context, error)` checks suppression via `shouldSuppressBuildCheck`, then pushes to `context.errors`
3. `tryBuildStep` wraps each build phase to catch errors without stopping — also checks suppression
4. After all validation phases, `logCollectedErrors` iterates `context.errors`, calls `context.handleError(error)` for each (resolves location, logs), then throws `new BuildError('Build failed with N error(s).')`

**Example output:**

```
/Users/dev/app/pages/home.yaml:22
[ConfigError] Request "fetchData" not defined on page "home".

/Users/dev/app/pages/products.yaml:10
[ConfigError] Request "loadProducts" references non-existent connection "wrongDb".

Build failed with 2 error(s).
```

### Plugin Interface Examples

**Operators (in parser):**

```javascript
try {
  return operator({ params });
} catch (error) {
  // ConfigError — add configKey for location resolution
  if (error instanceof ConfigError) {
    if (!error.configKey) {
      error.configKey = configKey;
    }
    throw error;
  }
  // Plain errors get wrapped in OperatorError
  throw new OperatorError(error.message, {
    cause: error,
    typeName: '_if',
    received: params,
    configKey,
  });
}
```

**Requests (in callRequestResolver):**

```javascript
try {
  return await requestResolver({ ..., signal: context.signal });
} catch (error) {
  if (!error.configKey) error.configKey = requestConfig['~k'];

  if (error.isLowdefyError) throw error;

  // The client left and the resolver stopped on the request signal: not a fault.
  if (signal?.reason?.name === 'AbortError' && error.name === 'AbortError') {
    throw new UserError(signal.reason.message, { cause: error });
  }

  // No request properties and no driver fields: see "A failed request's error carries no inputs".
  const cause = summarisedError(error);

  if (ServiceError.isServiceError(error)) {
    throw new ServiceError(undefined, {
      cause, // read for status and Retry-After from the connection's error first
      service: connectionId,
      configKey: requestConfig['~k'],
    }); // + endpointId, stepId, connectionId; devCause: error (non-enumerable)
  }

  throw new RequestError(cause.message, {
    cause,
    typeName: requestType,
    configKey: requestConfig['~k'],
  }); // + endpointId, stepId, connectionId; devCause: error (non-enumerable)
}
```

**What is a ServiceError.** `ServiceError.isServiceError` decides it, for every connection: network error codes, a `TimeoutError`, HTTP 5xx and HTTP 429 (from `statusCode`, `status`, `response.status`, `$metadata.httpStatusCode` or a numeric `code`), AWS SDK throttling exceptions (`$retryable.throttling`), and service-sounding messages, following a retrying client's `lastError` and the `cause` chain. 429 counts because throttling is an external condition that passes with time; a developer cannot fix it in config. The wrapped `ServiceError` keeps the service's Retry-After as `retryAfter` (`ServiceError.readRetryAfter`), which the server log projection (`logErrorProjection.js`) keeps.

**Cancelled requests.** Request resolvers receive `signal` (`context.signal`, built by `createRequestSignal` in the server's apiContext). It aborts with an `AbortError` when the client closes the connection before the response is sent, and with a `TimeoutError` when the server's request timeout (`src/middleware/requestTimeout.js`, `config.requestTimeout`) answers first. Only the AI connections read it. A resolver that stopped on it, because the client left or the request timed out, fails with a `UserError` from `createCancellationError`: logged once at debug as `debug_request_cancelled`, marked handled, never sent to Sentry, since the cancellation is the caller's doing and nothing needs fixing. In a routine it is an ordinary step error, so the routine's `:catch` handles it and later steps run. Work that outlives its request (`async: true` endpoints, detached runs, agent chat turns) runs with no signal.

### Operator Key Extraction

`extractOperatorKey.js` extracts top-level keys from operator references. Used by validators to identify referenced IDs.

```javascript
extractOperatorKey({ operatorValue: 'user.name' }); // 'user'
extractOperatorKey({ operatorValue: { key: 'user.name' } }); // 'user'
extractOperatorKey({ operatorValue: null }); // null
```

Used by: `validateStateReferences`, `validatePayloadReferences`, `validateStepReferences`

## Build-Time Validations

The build pipeline validates references and provides helpful error messages:

### Connection Validation (`buildConnections.js`)

```
[ConfigError] Request "getData" at page "home" references non-existent connection "mongoDB".
Did you mean "MongoDB"?
```

### Type Validation (`buildTypes.js`)

```
[ConfigError] Block type "Buton" not found. Did you mean "Button"?
```

### Reference Validations

| Validator                       | Validates                               | Example Warning                                                          |
| ------------------------------- | --------------------------------------- | ------------------------------------------------------------------------ |
| `validateStateReferences`       | `_state` references blockIds            | `_state references "userName" but no block with id "userName" exists`    |
| `validateServerStateReferences` | `_state` not used in request properties | `_state is not available in request properties`                          |
| `validatePayloadReferences`     | `_payload` references payload keys      | `_payload references "query" but key not in request payload definition`  |
| `validateStepReferences`        | `_step` references step IDs             | `_step references "step1" but no step with id "step1" exists in routine` |
| `validateLinkReferences`        | `Link` action references pageIds        | `Link action references page "homePage" but page does not exist`         |
| `validateRequestReferences`     | `Request` action references requestIds  | `Request "getData" not defined on page "home"`                           |

#### Deduplication Between State Validators

`validateStateReferences` and `validateServerStateReferences` have overlapping scope — both can encounter `_state` inside `request.properties`. To avoid duplicate warnings:

- `validateServerStateReferences` uses `traverseConfig` to walk `request.properties`, find the first `_state` object, and report its exact `~k`
- `validateStateReferences` pre-collects all `~k` values inside `request.properties` subtrees and **skips** those objects

#### Skip Condition Handling

| Action Type | Skip Behavior                                             | Rationale                                                             |
| ----------- | --------------------------------------------------------- | --------------------------------------------------------------------- |
| **Request** | Skips validation for `skip: true` OR `skip: { operator }` | Requests are page-scoped, may not be defined in all contexts          |
| **Link**    | Skips validation ONLY for `skip: true`                    | Pages are app-scoped, must exist regardless of conditional navigation |

### Suppressing Build Validation with ~ignoreBuildChecks

The `~ignoreBuildChecks` property allows developers to suppress specific or all build-time validation errors and warnings. Suppression cascades down to all descendant config objects.

```yaml
# Suppress all checks for this object and descendants
~ignoreBuildChecks: true

# Suppress only specific check types
~ignoreBuildChecks:
  - state-refs
  - types
```

**Available Check Slugs:** the built-in slugs are `VALID_CHECK_SLUGS` in `utils/errors/src/shouldSuppressBuildCheck.js`. Plugin rule ids are slugs too, and `plugin-checks` names every plugin rule. The schema and `addKeys` accept any kebab-case slug; `addKeys` records slugs that are not built-in on `context.pluginCheckSlugRefs`. Printed errors and warnings show their slug: `[ConfigError · if-test] message`. The plugin schema check (`build/pluginChecks/runSchemaChecks.js`, run by `runPluginChecks`) reports with slug `plugin-schema` and group `plugin-checks`, as a warning unless the package's `./checks` export sets `schemaLevel: 'error'`. It validates block `properties`, action `params` and operator params with `getConfigSchemaErrors` from `@lowdefy/ajv`, against schemas from `writePluginImports/loadPluginTypeSchema.js`, the loader the schema-map writers use, and locates each finding at the deepest `~k` on the error's path.

**Implementation:** `shouldSuppressBuildCheck(error, keyMap)` walks up the key map parent chain (`p`) looking for `~ignoreBuildChecks` settings (stored as `i`), matching a listed slug against the error's `checkSlug` or `checkGroup`.

### Circular Reference Detection (`recursiveBuild.js`)

```
[ConfigError] Circular reference detected.
File "components/header.yaml" references itself through:
  components/header.yaml -> components/shared.yaml -> components/header.yaml
```

## Client-Side Error Handling

### Browser handleError

Located at `packages/client-core/src/createHandleError.js`. Single mechanism for all browser error handling:

```javascript
function createHandleError(lowdefy) {
  const loggedErrors = new Set();
  const logger = lowdefy._internal.logger;

  function logError(error) {
    lowdefy._runtimeErrorCallback?.(error); // the dev error bar
    logger.error(error);
  }

  return async function handleError(error) {
    // Display the dev server's full error when there is one; decide on the error config sees
    const devError = getDevError(error);
    const shown = devError ?? error;
    const errorKey = `${shown.message}:${error.configKey || ''}`;
    if (loggedErrors.has(errorKey)) return;
    loggedErrors.add(errorKey);

    // UserError is client-only — browser console, never the server or the error bar
    if (error instanceof UserError) {
      logger.error(shown);
      return;
    }

    if (error.isLowdefyError) {
      // The server already logged this one — just display locally
      if (error.handled) {
        logError(shown);
        return;
      }
      // Client-originated errors — send to server for logging + schema validation + location resolution
      const serialized = serializer.serialize(error);  // ~e marker, received preserved
      const response = await fetch(`${lowdefy?.basePath ?? ''}/api/client-error`, { ... });
      if (response.ok) {
        const { source, configError: serializedConfigError } = await response.json();
        if (source) error.source = source;
        // If server produced a ConfigError from schema validation, log it instead
        if (serializedConfigError) {
          logError(serializer.deserialize(serializedConfigError));
          return;
        }
      }
      logError(shown);
      return;
    }

    logError(shown);  // Other errors — just log locally
  };
}
```

**Key behaviors:**

- **Deduplication:** Same error logged only once per session, keyed on `message:configKey:requestId` — the dev error's message in dev, so two different dev failures of one action both show; `configKey` crosses the wire so two errors with the same message at different config locations do not collapse. The seen set is cleared once it holds 500 keys: a native core lives for the whole app session, and every server failure adds its own `requestId`
- **Already-logged errors skip round-trip:** If `error.handled` is set (the server's `handleError` set it before responding), logs to browser only — no `/api/client-error` call
- **Client-originated errors use client-error API:** Serializes with `serializer.serialize()`, sends to server for logging, schema validation, and location resolution
- **Schema validation errors:** If the server produces a `ConfigError` from schema validation (returned as `configError`), the client logs that instead of the original error — the `ConfigError` includes the original error in its cause chain
- **Display:** Browser logger formats Lowdefy errors with `errorToDisplayString`, and prints `Request ID:` under one that carries a `requestId`
- **Dev error:** `getDevError(error)` returns the dev server's full error for a decoded server error; it is displayed in place of the wire error, and never stored on the error config reads

#### UserError — Client-Only, Console-Only

`UserError` represents expected user-facing errors (validation failures, intentional throws). It is **never sent to the server terminal** — it only logs to the browser console.

**Error routing by origin:**

```
Server-originated errors (arrive with handled: true):
  RequestError   → browser console only (server already logged)
  ServiceError   → browser console only (server already logged)
  ConfigError    → browser console only (server already logged)

Client-originated errors (handled not set):
  OperatorError  → handleError() → POST /api/client-error → server terminal
  ActionError    → handleError() → POST /api/client-error → server terminal
  BlockError     → handleError() → POST /api/client-error → server terminal

Client-only:
  UserError      → logger.error() in browser only, NEVER sent to server terminal
```

In `Actions.js`, `UserError` is detected by `instanceof` and routed to the browser logger only.

#### Server-Side Client Error Logging & Schema Validation

`logClientError` (`packages/api/src/routes/log/logClientError.js`) processes **client-originated** errors only (e.g., operator parse failures, block errors). Server-originated errors are logged once by the server's `handleError` and never sent back via this endpoint.

Both servers' `/api/client-error` routes admit a request with no `Origin`: a phone shell's fetch sends none, and the production route refusing it lost every native fault. A browser on another site always sends `Origin` or `Sec-Fetch-Site` on a cross-site POST, so it is still refused. The log line carries `surface` (`mobile`, with the shell's `x-lowdefy-shell` version as `shell`, or `web`).

The native shell's own faults (a failed sync, a push token the server refused, a background task that threw, a render fault its Expo Router `ErrorBoundary` caught) go to `reportShellError` (`packages/shell/src/host/reportShellError.js`): the core's `handleError` once a page has created one, the device console before then. No network and expected outcomes are dropped; a network failure is marked where the platform's fetch rejects (`withNetworkErrors`), so a `TypeError` later in the send path is a fault, not "offline".

1. Deserializes error via `serializer.deserialize()` — restores correct error class
2. **Schema validation** — for `BlockError`, `ActionError`, `OperatorError` with `received` data:
   - Reads schema from build artifact (e.g., `plugins/blockSchemas.json`)
   - Validates `received` data against the plugin's JSON schema
   - If invalid, formats AJV errors into readable messages and creates a `ConfigError` with the original error as `cause`
3. Calls `loadAndResolveErrorLocation()` — reads keyMap/refMap through `context.readMaps`: the dev server's adds `jitMaps/`, the production and e2e servers' read the gzipped maps
4. Sets `error.source` and `error.config`
5. Logs the `ConfigError` (if schema validation failed) or original error via `logger.error()`
6. Returns `{ source, configError }` to client — client logs the `ConfigError` if present

**Example:** A `BlockError` with `received: { title: 123 }` for a Button block is validated against the Button schema. Since `title` should be a string, the server produces:

```
/Users/dev/app/pages/home.yaml:15
[ConfigError] Block "Button" property "title" must be type "string".
  Caused by: [BlockError] Error rendering block "submitBtn".
```

See [api.md](../packages/api.md#client-error-logging--plugin-schema-validation) for implementation details.

## Runtime Error Tracing

### API Control Structures

Control structures include endpoint context in errors:

```javascript
throw new ConfigError(`Invalid :for in endpoint "${endpointId}" - missing :do.`, {
  configKey: control['~k'],
});
```

Control structures use `~k` for operator evaluation location:

```javascript
const array = evaluateOperators({
  input: control[':in'],
  items,
  location: control['~k'] ?? ':for',
});
```

## Sentry Integration

Lowdefy includes built-in Sentry error tracking that captures both client and server errors with config location context.

### Configuration

Sentry is enabled by setting the `SENTRY_DSN` environment variable. Configuration in `lowdefy.yaml`:

```yaml
logger:
  sentry:
    client: true
    server: true
    serverTracing: true # default: true on the Node server, false on Vercel
    tracesSampleRate: 0.1
    replaysOnErrorSampleRate: 0.1
    userFields: ['id', '_id']
```

### Which server SDK starts

`initSentryServer` (`lib/server/sentry/initSentry.js`) imports a Sentry SDK only when `SENTRY_DSN` is set and `server` is not `false`, and stores it in `lib/server/sentry/sentrySdk.js`; every server module that reports to Sentry reads it from there, so no module imports a Sentry package statically.

Both modes run `@sentry/node` (Sentry 11 removed `@sentry/node-core` and its light mode; `@sentry/node` no longer sets up OpenTelemetry). Its Http integration isolates each request's scope through Node's `http.server.request.start` diagnostics channel, so `setSentryUser` and the credential scrub stay per request on a function serving several requests at once, and starts each request's `http.server` root span, on the Node server and in the Vercel function's own HTTP listener alike. Lowdefy starts no span of its own, so a request has exactly one.

- **Tracing** (`serverTracing`, default `true` for the Node server): `tracesSampleRate` set, spans streamed (see [Prod logs and Sentry](#prod-logs-and-sentry) for how they are scrubbed).
- **Errors only** (`serverTracing: false`, the default for a serverless entry, which passes `initServer({ serverless: true })`): no `tracesSampleRate`, so no spans; errors are still sent with their request. When `tracesSampleRate` is not passed, `@sentry/node` reads `SENTRY_TRACES_SAMPLE_RATE` from the environment, so that variable turns spans on in this mode too. `trackSpanCredentialScrubs` is installed in both modes for that reason.
- **Streamed, always.** `initSentry` passes `traceLifecycle: 'stream'`. Without it `@sentry/node` reads `SENTRY_TRACE_LIFECYCLE`, and in the static lifecycle Sentry skips a `beforeSendSpan` not wrapped in `withStaticSpan` and sends transactions, which Lowdefy does not scrub (it has no `beforeSendTransaction`).
- **Module hooks** (`enableRuntimeChannelInjection`): `@sentry/node` installs module hooks that let its library integrations (mongodb, pg...) see those libraries load, so they can make spans for their calls; Sentry 11's Mongo and Postgres integrations get their spans only through them. On by default; `initSentry` turns them off on a serverless function that does not trace, where they would only cost cold start time. A serverless function that traces keeps them: the Vercel output is not bundled, so its database drivers load at runtime as they do on Node.
- **Health probes are not traced.** The liveness route (`/api/lowdefy-health`) answers before any middleware, so the Sentry middleware never names its span, and Sentry would send each probe as a root span named only `GET`. `initSentry` passes the Http integration `ignoreIncomingRequests` for that path, basePath or not.
- **Hono integration left out.** Sentry 11's `Hono` integration (a default even without tracing) prepends middleware that names the root span and calls `captureException` with `handled: false` for every error reaching `onError`, untagged, and adds a `middleware.hono` span per middleware. Lowdefy captures from its error handler with its own tags (`captureSentryError`), so `initSentry` filters the integration out of the defaults and the Sentry middleware names the root span itself. Each error is captured once.
- **Serverless** also turns `sendClientReports` off. A function stays billed until the flush after each response settles, and with client reports on every flush posted one, so every request waited on an upload. The Vercel entry starts its flush once the response closes, which is when the request's root span ends and its spans are queued, so a flush waits only on what that request queued: a captured error, or a sampled request's spans. Sentry 11 also registers a flush of its own on Vercel (`setupVercelKeepAlive`, when `VERCEL` is set); the two overlap.

**Cold-start cost.** Measured by importing a small app's Vercel function entry (`api/index.js`, one page and two API endpoints, built with `lowdefy vercel-output`) in a fresh Node process, 84 runs per configuration. Each figure is the median of per-round differences from the same import with no Sentry, in import time and resident memory:

| Configuration                                                                         | Time   | Memory |
| ------------------------------------------------------------------------------------- | ------ | ------ |
| Sentry 10.78, light mode (`@sentry/node-core/light`)                                  | 62 ms  | 16 MB  |
| Sentry 10.78, `@sentry/node` with tracing                                             | 400 ms | 117 MB |
| Sentry 11.12, tracing off                                                             | 180 ms | 24 MB  |
| Sentry 11.12, tracing off, `enableRuntimeChannelInjection: false` (Lowdefy on Vercel) | 145 ms | 24 MB  |
| Sentry 11.12, tracing on                                                              | 177 ms | 24 MB  |

The machine was loaded while measuring, so differences under about 40 ms are rough. In that app the module hooks wrapped only Hono, whose Sentry integration Lowdefy leaves out.

### Error Context

When capturing errors to Sentry, the following context is included:

- **Tags:** `pageId`, `requestId`, `blockId`, `isServiceError`
- **Extra:** `configLocation` (resolved from keyMap/refMap), `configKey`, and `error` — the log's allowlisted projection of the error (`serializeErrorForLog`)

Every event, span and breadcrumb passes through the secret scrub, and cookies, request bodies and the client's address are not collected — see [Prod logs and Sentry](#prod-logs-and-sentry).

### Graceful Degradation

All Sentry functions are no-ops when Sentry was not started (`sentrySdk.current` is `null`): `SENTRY_DSN` unset or `logger.sentry.server: false`.

## Error Serialization

### Helpers Serializer (~e Marker)

The `@lowdefy/helpers` serializer handles error serialization via the `~e` marker:

- **Replacer:** `extractErrorProps(error, { project })` runs the caller's projection (`projectError` in the serializer options) at each error node — see [Readers and their policies](#readers-and-their-policies). With no projection it captures `message`, `name`, `stack`, `cause` (non-enumerable) + all enumerable properties → wraps as `{ '~e': props }`. Error `cause` values are recursively serialized via `extractErrorProps`. Plain objects, arrays, and non-Error causes are deep-cleaned via `cleanValue` — stripping class instances (replaced with `'[Object: ClassName]'`), detecting circular references (`'[Circular]'`), and capping nesting at 5 levels (`'[Truncated]'`). This prevents `JSON.stringify` crashes on errors with circular structures (e.g., Axios error responses containing Node.js request/response cycles).
- **Reviver:** `Object.create(ErrorClass.prototype)` + property assignment — reconstructs correct Lowdefy class without calling constructors

```javascript
// Round-trip preserves class and all properties
const serialized = serializer.serialize(operatorError);
// { '~e': { name: 'OperatorError', message: '...', typeName: '_if', ... } }
const restored = serializer.deserialize(serialized);
// restored instanceof OperatorError → false (Object.create, not constructor)
// restored.isLowdefyError → true
// restored.name → 'OperatorError'
```

### Pino Error Serialization

`createNodeLogger`'s default `err` serializer is the serializer walk with no projection, unwrapped from `~e`; `server-dev` and `server-e2e` use it. The prod server replaces it with `serializeErrorForLog`, the allowlist projection, and scrubs each finished line in `hooks.streamWrite` — see [Prod logs and Sentry](#prod-logs-and-sentry). The line handler reconstructs errors using the `lowdefyErrorTypes` map from `@lowdefy/errors` and the `Object.create + assign` pattern.

### Transport

Errors cross the HTTP boundary in both directions using the `~e` serialization format:

**Server → Browser (and any other caller):**

`redactErrorResponse` / `buildEndpointResult` serialize the error through the wire projection, and in dev add `devError` beside it — see [Wire](#wire-end-user-and-app-config) and [Dev tools](#dev-tools). This covers every status, not only 500: the hono error handlers (500), endpoint result bodies (200), cron, webhook and detached routes, and websocket reply frames.

The client `request.js` checks for `body['~e']` and decodes it with `decodeServerError`, reconstructing the Lowdefy error class by name (e.g., `RequestError`) and recording `devError` in its `WeakMap`. Server-originated errors keep their class name across the boundary, and the wire's `isLowdefyError: true` makes the engine pass them through without wrapping in `ActionError`.

A body without `~e` whose `name` is in `expectedErrorNames` is an expected outcome the error handler answered itself (a 400, 401 or 403 `{ name, message }`); `request.js` rebuilds it with `lowdefyErrorTypes[name]`, so it too keeps its class and passes through unwrapped. Any other body becomes a plain `Error`. Both decodes are `decodeErrorBody` (`client-core`), which the native shell's own fetches (sync, endpoint calls, the offline queue, sign-in) share through `shell/src/host/readServerError.js`, so a server error reaching the shell keeps its class, `requestId`, `handled` mark and dev error there too.

**Browser → Server (client-error API):**

Browser `handleError` uses `serializer.serialize()` for the POST body to `/api/client-error`. The server uses `serializer.deserialize()` to restore the error class. Only used for **client-originated** errors (`handled` not set).

Note that `received` on this inbound direction is a different thing from `received` on the outbound direction, which the wire never carries: here the browser built the error, so its `received` never left the client, and dev keeps it (`servers/server-dev/src/routes/clientError.js`) so `logClientError` can run plugin-schema validation. Prod deletes it on arrival.

## Config Traversal

`packages/build/src/utils/traverseConfig.js` provides depth-first traversal for validation:

```javascript
traverseConfig({
  config: page,
  visitor: (obj) => {
    if (obj._state !== undefined) {
      const topLevelKey = extractOperatorKey({ operatorValue: obj._state });
      if (topLevelKey && !stateRefs.has(topLevelKey)) {
        stateRefs.set(topLevelKey, obj['~k']);
      }
    }
  },
});
```

## Related Files

### Error Classes and Utilities

- `packages/utils/errors/src/` — All error classes and resolution functions, `lowdefyErrorNames`, `lowdefyErrorTypes`, `readErrorCodes`
- `packages/plugins/operators/operators-js/src/operators/shared/error.js` — The `_error` operator, client and server

### Build Integration

- `packages/build/src/createContext.js` — Wires `context.handleError` and `context.handleWarning`
- `packages/build/src/utils/createBuildHandleError.js` — Build error handler
- `packages/build/src/utils/createHandleWarning.js` — Build warning handler
- `packages/build/src/utils/collectExceptions.js` — Error collector with suppression
- `packages/build/src/utils/tryBuildStep.js` — Build step wrapper with suppression
- `packages/build/src/utils/logCollectedErrors.js` — Logs all errors, throws BuildError

### Client Integration

- `packages/client-core/src/request.js` — Decodes typed errors from non-2xx responses
- `packages/client-core/src/websocket/createWebSocketClient.js` — Decodes websocket reply error frames
- `packages/engine/src/decodeServerError.js` — `decodeServerError`, `getDevError`, `isDecodedServerError`; the dev error `WeakMap`
- `packages/engine/src/Actions.js` — `parseScope` for catch lists, the client `_error` value, the `UserError` console dedup
- `packages/client-core/src/createHandleError.js` — Browser error handler
- `packages/client/src/initLowdefyContext.js` — Wires `lowdefy._internal.handleError`

### Server Integration

- `packages/api/src/response/createWireProjection.js` — The wire policy itself: the author's message or the generic one
- `packages/api/src/response/redactErrorResponse.js` — Applies the wire policy, owns the serialization, adds `devError` in dev
- `packages/api/src/response/redactResponse.js` — Same policy for a response value that may contain errors
- `packages/api/src/response/normalizeErrorSources.js` — Makes `source` in `devError` config-relative
- `packages/api/src/response/buildEndpointResult.js` — The endpoint result wire object (error + response, one policy)
- `packages/api/src/response/wireErrorPolicy.test.js` — Regression tests for the wire policy across real plugin errors and transports
- `packages/api/src/routes/websocket/createWebSocketConnection.js`, `createChannelRegistry.js` — Websocket reply and broadcast errors
- `packages/api/src/routes/mcp/createMcpServer.js` — MCP tool errors, dev and prod
- `packages/api/src/response/formatErrorForAgent.js` — MCP tool error text: full message with source and hint in dev, the wire message in prod
- `packages/api/src/routes/endpoints/control/controlTry.js` — Builds the `_error` value for a `:catch`
- `packages/api/src/routes/endpoints/operatorScope.js`, `evaluateRoutineOperators.js` — The routine operator scope, `error` included
- `packages/utils/helpers/src/projectCaughtError.js` — The `_error` shape
- `packages/utils/errors/src/readErrorCodes.js` — The `code` / `statusCode` rule
- `packages/utils/node-utils/src/createSecretScrubber.js` — The secret scrub
- `packages/servers/*/lib/server/scrubSecrets.js` — Each server package's scrubber, on every request context
- `packages/utils/node-utils/src/markCredential.js`, `scrubCredentials.js`, `runInCredentialScope.js`, `bindCredentialScrub.js`, `getMarkedCredentials.js` — The per-request credential scope behind `_credential`
- `packages/api/src/context/createSystemContext.js`, `packages/servers/{server,server-dev}/lib/server/auth/createSystemContext.js` — Auth-hook system contexts, which carry `mode` and `scrubSecrets` like request contexts
- `packages/servers/server/lib/server/log/projectErrorForLog.js` — The prod log allowlist
- `packages/servers/server/lib/server/log/createLogger.js` — Prod logger: allowlist serializer and `streamWrite` scrub
- `packages/servers/*/src/middleware/errorHandler.js` — Hono app-level handler; 500 responses for `/api/` paths
- `packages/servers/*/lib/server/log/createHandleError.js` — Server error handler; resolves location, logs, sets `handled`
- `packages/servers/{server,server-e2e}/lib/server/log/readMaps.js` — The production and e2e servers' maps: the gzipped copies, loaded once per process
- `packages/api/src/routes/log/logClientError.js` — Client error endpoint (client-originated only)

### Sentry Integration

- `packages/servers/server/lib/server/sentry/` — Server-side Sentry utilities (`initSentry` hooks, `sentryDataCollection`, `scrubEvent`, `scrubSpan`, `trackSpanCredentialScrubs`, `captureSentryError`)
- `packages/servers/server/lib/client/sentry/` — Client-side Sentry utilities

### Issues & PRs

- Issue #1940 — Original feature request (config-aware error tracing)
- Issue #2022 — Logging & error formatting refactor
