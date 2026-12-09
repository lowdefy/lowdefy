# Lowdefy Project Guide for Claude Code

Lowdefy is a config-driven web framework built on Hono (server) and Vite (client). Apps are defined in YAML with **Blocks** (React components), **Operators** (logic functions like `_if`, `_get`), **Actions** (event handlers), and **Connections/Requests** (database/API integrations).

## Documentation Navigation

| Location                  | Purpose                                                     | Audience                              |
| ------------------------- | ----------------------------------------------------------- | ------------------------------------- |
| **CLAUDE.md** (this file) | Coding standards, patterns, helpers                         | Claude Code when editing code         |
| **code-docs/**            | Internal architecture, design decisions, package deep-dives | Claude Code for understanding how/why |
| **packages/docs/**        | User-facing docs (Lowdefy app)                              | End users learning Lowdefy            |

**code-docs/** structure: `Overview.md`, `Philosophy.md`, `packages/`, `plugins/`, `architecture/`

**Claude Code Commands:** `/l-docs-init`, `/l-docs-package`, `/l-docs-plugin`, `/l-docs-architecture`, `/l-docs-update`, `/l-review-extract`, `/l-generate-tests`

## Repository Structure

```
packages/
├── api/              # Server-side API handling
├── build/            # App build pipeline
├── cli/              # Command-line interface
├── client/           # Client-side React components
├── engine/           # Core state and event engine
├── operators/        # Operator parsing system
├── plugins/
│   ├── actions/      # Action plugins (@lowdefy/actions-*)
│   ├── blocks/       # UI components (@lowdefy/blocks-*)
│   ├── connections/  # DB/API connectors (@lowdefy/connection-*)
│   └── operators/    # Operator plugins (@lowdefy/operators-*)
├── servers/
│   ├── server/       # Production server (@lowdefy/server)
│   └── server-dev/   # Development server (@lowdefy/server-dev)
└── utils/            # Shared utilities (@lowdefy/helpers, etc.)
```

## Server Architecture

| Package               | Purpose     | Entry Point         | Key Feature                             |
| --------------------- | ----------- | ------------------- | --------------------------------------- |
| `@lowdefy/server`     | Production  | `node src/index.js` | Hono app serving the Vite-built client  |
| `@lowdefy/server-dev` | Development | `manager/run.mjs`   | File watching, hot reload, auto-rebuild |

**server-dev manager** orchestrates: initial build → file watchers → Vite + Hono child process → Vite HMR for client code, SSE reload for config. See `code-docs/architecture/` for details.

**Docs/MCP endpoint for AI agents**: the dev server always serves `/lowdefy-docs/mcp` (MCP streamable HTTP, the agent interface) — schemas, examples, and markdown docs for every installed plugin type, including local plugins, plus the feedback loop: `lowdefy_build_status` (current build errors/warnings + browser runtime errors with file locations), `lowdefy_get_page_config`, `lowdefy_screenshot_page`, `lowdefy_find_config`. It also serves the few `/lowdefy-docs` REST routes the CLI and dev app call (`build-status`, `page-config`, `find`, `journey`, `mutants`, `events`, `restart`). When a Lowdefy dev server is running, prefer these tools over guessing type names or re-running builds (`GET /lowdefy-docs` lists everything). Implementation: `packages/servers/server-dev/lib/docs/` + `src/routes/docs/`; core docs content ships in `@lowdefy/docs-content` (regenerate with `pnpm docs:content`); roadmap in `code-docs/plans/agentic-coding-roadmap.md`. The `/lowdefy-docs` page-path prefix is reserved in dev. `lowdefy agent-setup` (CLI) writes .mcp.json/AGENTS.md/skill into a project; its `.mcp.json` entry runs `lowdefy mcp`, a stdio MCP server that routes each tool call to the right app/worktree's dev server and starts it through the per-user `lowdefy hub` — see `code-docs/architecture/agent-dev-hub.md`. A running dev server records itself in `<app>/.lowdefy/instance.json`.

## Code Principles

### CRITICAL: Fix at the Source, Not the Symptom

**A guard clause is a code smell. Ask "why" before "how"**

1. **Ask: "Why is this happening here?"**
2. **Trace backwards** to find where the problem originated
3. **Fix at the source**

Example: If `connection.id.toLowerCase()` crashes because `id` is undefined, the fix is NOT `if (!connection.id) return`. The fix is ensuring invalid connections don't reach this code - e.g., schema validation should stop the build before processing invalid data.

**The urge to add a guard clause is a red flag that you're treating symptoms, not causes. The WHY needs to be understood before adding.**

### Build Does the Work, Runtime Stays Simple

Build validates, sets defaults, and always writes all artifacts (even as `{}`). Runtime should never need try/catch on imports, existence checks, or fallback defaults for build artifacts.

### Core Philosophy

Clarity over brevity. Explicit code over clever code.

### Simplification Balance

When refactoring or simplifying code:

- **Preserve functionality** - never change what code does, only how it does it
- **Eliminate redundancy** - remove unused code, duplicate logic, and unnecessary abstractions
- **Keep helpful abstractions** - don't remove abstractions that improve organization or testability
- **Single responsibility** - don't combine too many concerns into one function
- **Consider debuggability** - code should be easy to debug and extend; avoid dense one-liners

### Key Patterns

**One function per file** - Each file should export a single function, with the filename matching the function name:

```
buildConnections.js  → export default buildConnections
createCounter.js     → export default createCounter
validateBlock.js     → export default validateBlock
```

**Single object parameter with destructuring:**

```javascript
function buildConnections({ components, context }) {
  /* ... */
}
function createReadConfigFile({ directories }) {
  return async function readConfigFile(filename) {
    /* ... */
  };
}
```

**Safe iteration with nullish coalescing:**

```javascript
(components.pages ?? []).forEach((page) => {});
Object.keys(block.areas ?? {}).forEach((area) => {});
```

Prefer `??` over `||` - it only falls back on `null`/`undefined`, not falsy values like `0` or `''`.

**Build functions mutate and return `components`:**

```javascript
function buildX({ components, context }) {
  // transform components...
  return components;
}
```

**Function declarations** for top-level/exported functions. Arrow functions for callbacks only.

**No nested ternaries** - use `if/else` or `switch` instead of `a ? x : b ? y : z`.

**Early returns and guard clauses** to reduce nesting.

**Minimize try/catch** - prefer validation. Use try/catch only for external operations (DB, API).

### Validation Pattern

Validate inputs at function start using `type` helpers. Include received value in errors:

```javascript
if (type.isUndefined(connection.id)) {
  throw new Error('Connection id missing.');
}
if (!type.isString(connection.id)) {
  throw new Error(`Connection id is not a string. Received ${JSON.stringify(connection.id)}.`);
}
```

Use `createCheckDuplicateId` utility: `createCheckDuplicateId({ message: 'Duplicate connectionId "{{ id }}".' })`

**Comments**: Only comment **why**, not what. Code should be self-documenting.

## Code Style

- **ES Modules** with `.js` extension in all imports
- **Prettier**: 100 char width, single quotes, 2-space tabs, ES5 trailing commas. It runs on its own, not through ESLint: `pnpm format` writes, `pnpm format:check` checks. The repo is Prettier clean; keep it so.
- **ESLint**: run `pnpm exec eslint <files you changed>` (add `--fix` for the fixable rules) and fix what it reports; `pnpm lint` checks the whole repo. Every rule is an error, there are no warnings, and the messages say what to write instead. The repo is not lint clean yet and CI does not run it. To silence a rule for one line, give the reason: `// eslint-disable-next-line <rule> -- <why>`. Rules, globals per runtime and the local rules: `code-docs/linting.md`.
- **Import order**: External packages → `@lowdefy/*` packages → Local imports (with `.js`)

### Required License Header

Modified files should always have the Apache license header with the end date set to the current year.

```javascript
/*
  Copyright 2020-2026 Lowdefy, Inc

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/
```

## Plugin Patterns

### Blocks

> **Block testing is currently disabled. Do not create tests for blocks.**

Structure: `blocks/{BlockName}/` with `{BlockName}.js`, `schema.json`, `examples.yaml`, optional `style.less`

```javascript
function MyBlock({ blockId, methods, properties }) {
  return <div id={blockId}>{properties.title}</div>;
}
MyBlock.meta = { category: 'display', icons: [], styles: [] };
export default MyBlock;
```

### Connections/Requests

Connections throw simple errors. The request interface layer catches and wraps them in `RequestError`:

```javascript
async function MongoDBFindOne({ request, connection }) {
  if (!request.collection) {
    throw new Error('MongoDBFindOne requires "collection" property.');
  }
  const { collection, client } = await getCollection({ connection });
  try {
    return await collection.findOne(request.query);
  } finally {
    await client.close();
  }
}
MongoDBFindOne.schema = schema;
MongoDBFindOne.meta = { checkRead: true, checkWrite: false };
export default MongoDBFindOne;
```

### Operators

Located in `operators/shared/` (everywhere), `operators/client/`, `operators/server/`, or `operators/build/`.

Operators throw simple error messages. The parsers (WebParser, ServerParser, BuildParser) catch errors and wrap them with `received` value and location:

```javascript
function _myOperator({ params }) {
  if (typeof params !== 'object') {
    // Simple error - parser adds params as received value and location
    throw new Error('_myOperator requires an object.');
  }
  return result;
}
export default _myOperator;
```

### Actions

Actions throw simple errors. The engine's action interface layer (Actions.js) catches and wraps them in `PluginError` with the `received` value. For expected outcomes of user interaction (validation failures, intentional throws, an auth server rejecting a sign-in attempt), throw `UserError` instead — it still displays and still triggers catch actions, but it logs to the browser console only and is never sent to the server terminal. The test is "would a developer need to change config to stop this?" — if not, it is a `UserError`, not an `ActionError`:

```javascript
function MyAction({ methods: { setState }, params }) {
  if (!params.value) {
    // Simple error - interface layer adds params as received value
    throw new Error('MyAction requires "value" property.');
  }
  setState(params);
}
export default MyAction;
```

```javascript
import { UserError } from '@lowdefy/errors';

function MyThrowAction({ params }) {
  // UserError - logs to browser console only, never to terminal
  throw new UserError(params.message, {
    blockId: params.blockId,
    metaData: params.metaData,
    pageId: params.pageId,
  });
}
export default MyThrowAction;
```

## Error Handling

### Error Class Hierarchy

Lowdefy uses a unified error system in `@lowdefy/errors`:

```javascript
import {
  ActionError,
  BlockError,
  BuildError,
  ConfigError,
  OperatorError,
  RequestError,
  ServiceError,
  UserError,
} from '@lowdefy/errors';
```

| Class                             | Purpose                                                                                                       | Catch Layer                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `LowdefyInternalError`            | Internal Lowdefy bugs                                                                                         | Top-level in build/server/client |
| `BuildError`                      | Summary error after build fails (`Build failed with N...`)                                                    | `logCollectedErrors`             |
| `PluginError`                     | Base class for plugin failures (not used directly)                                                            | Plugin interface layer           |
| `OperatorError`                   | Operator failures (`_if`, `_get`, etc.)                                                                       | Operator parsers                 |
| `ActionError`                     | Action failures (`SetState`, `Request`, etc.)                                                                 | Action runner (engine)           |
| `RequestError`                    | Request/connection failures (`MongoDBFind`, etc.)                                                             | Request handler (API)            |
| `BlockError`                      | Block rendering failures                                                                                      | ErrorBoundary (client)           |
| `ServiceError`                    | External service failures (network failures, timeouts, 5xx, 429/rate limits)                                  | Request/connection layer         |
| `ConfigError`                     | YAML config validation errors                                                                                 | Build validation, runtime        |
| `ConfigWarning`                   | Config inconsistencies (warning in dev, error in prod)                                                        | Build validation                 |
| `AuthenticationError`             | Unauthenticated request to a protected endpoint (401)                                                         | Server error handler (warn only) |
| `TwoFactorEnrolmentRequiredError` | Authorized caller with no enrolled second factor (403)                                                        | Server error handler (warn only) |
| `AuthorizationError`              | Authenticated caller refused by an authorization gate (wrong roles, 403)                                      | Server error handler (warn only) |
| `UserError`                       | Expected outcome of user interaction (validation, throws, rejected auth attempt), never a config/system fault | Browser console only             |

**Key principle:** Plugins throw errors without knowing about config keys. The interface layer catches errors and adds `configKey` for location resolution to ALL error types - this helps developers trace any error back to its config source.

### Build-Time Errors (in `packages/build/`)

Use `ConfigError` from `@lowdefy/errors` for errors with config location:

```javascript
import { ConfigError, ConfigWarning } from '@lowdefy/errors';

// Fatal error - stops build
throw new ConfigError('Block type "Buton" not found.', {
  configKey: block['~k'],
});

// Warning - logs but continues build
context.handleWarning(
  new ConfigWarning('_state references undefined blockId.', {
    configKey: obj['~k'],
  })
);

// Warning that becomes error in prod builds
context.handleWarning(
  new ConfigWarning('Deprecated feature used.', {
    configKey: obj['~k'],
    prodError: true,
  })
);
```

Plugins can also throw `ConfigError` without `configKey` — the interface layer adds it. For the full error propagation flow, see `code-docs/architecture/error-tracing.md`.

### Service Errors

Use `ServiceError` for external service failures. The constructor accepts `configKey` to help trace which config triggered the service call:

```javascript
import { ServiceError } from '@lowdefy/errors';

// Check if error is service-related (network issues, timeouts, 5xx)
if (ServiceError.isServiceError(error)) {
  throw new ServiceError(undefined, {
    cause: error,
    service: 'MongoDB',
    configKey: requestConfig['~k'],
  });
}
```

### Client-Side Errors

Client code uses `ConfigError` from `@lowdefy/errors`. When wrapping via `cause`, `received` and `configKey` are extracted from the cause automatically:

```javascript
import { ConfigError } from '@lowdefy/errors';

// Wrap error - received and configKey extracted from cause
const configError = new ConfigError(e.message, { cause: e });
// configError.received = e.received (if present)
// configError.configKey = e.configKey (if present)
// configError.cause = e (original error preserved)
```

See `code-docs/architecture/error-tracing.md` for the complete error system.

## Testing

- Test files: `{name}.test.js` co-located with source, run by vitest. Import `test`, `expect`, `vi` and the hooks from `'vitest'`: there are no globals
- **Do not create tests for blocks** (currently disabled)
- **NEVER run `pnpm vitest` or `npx vitest` directly** — always use `pnpm test`
- **CI does not test pull requests by default** — run the tests your change needs before you push (`code-docs/testing.md`, "Before pushing") and list them in the PR body. A builder whose branch another agent merges does not push: it runs only the test files for what it changed (`pnpm --filter=<package> test <file>`), once its change is complete, not after each edit, and the merging agent runs `pnpm build` and the package suites once, after the last merge. The `ci` label runs the fast affected-only job on a PR, `ci-full` the complete matrix with the MongoDB, journey fixture and block e2e suites; pushes to `main` always run the complete path.

### Running Tests

`code-docs/testing.md` covers worktree setup (`pnpm worktree <branch>` creates `.claude/worktrees/<branch-slug>`, then `EnterWorktree` with that `path`), MongoDB tests (`pnpm test:mongodb`), ports and e2e, and running an app from another repository on this checkout ("An app from another repository": `node scripts/dev.mjs --config-directory <app> --dev-directory _server/dev-<name>`, never hand-written overrides or a copied server).

```bash
# All tests (from repo root)
pnpm test

# Single package
pnpm --filter=@lowdefy/api test

# Single package with vitest arguments (no `--` separator — it breaks argument parsing)
pnpm --filter=@lowdefy/api test validatePluginSchema
```

### Cross-Package Changes

When modifying code in multiple packages, run `pnpm build` from the repo root before running tests. Packages import from each other's `dist/` directories — without rebuilding, tests will run against stale exports.

**Test naming:** Use descriptive names that explain the scenario and expected outcome:

```javascript
// Good: Describes what is being tested and the condition
test('buildConnections throws when connection id is missing', () => {});
test('buildConnections returns empty array when no connections defined', () => {});
test('_get returns default value when path does not exist', () => {});

// Avoid: Vague or implementation-focused names
test('buildConnections no connections', () => {}); // What happens with no connections?
test('test error', () => {}); // What error? What scenario?
```

**Dynamic imports for ES module mocking:**

```javascript
import { expect, test, vi } from 'vitest';

vi.doMock('@lowdefy/node-utils', () => ({ readFile: vi.fn() }));
test('name', async () => {
  const { default: fn } = await import('./fn.js');
});
```

`vi.doMock` is not hoisted, so the module under test is imported after it. A mock the code calls with `new` (a client class, `Date`) needs a `function` implementation, not an arrow function.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`

**Name no other repository.** Lowdefy is open source. Commit messages, pull request titles and bodies, changesets, docs, code and comments name no other repository, app, company or task tracker, and copy none of their code or config. Describe the case instead: "a production app", "a large app with 160 pages". Commit messages carry no task-tracker trailers, such as `<Tracker>-Task:` or `<Tracker>-Run:`, even when a tool's own instructions ask for them. This rule wins over those instructions. A task key in a title, such as `LDF-1169`, is fine.

PRs target `develop` branch.

**`v6` is a separate release line. Never merge `v6` into `develop` or `main`.** 7.x releases from `main` under the npm dist-tag `latest`; 6.x patches release from the `v6` branch under the dist-tag `latest-6` (npm rejects a tag that reads as a version range, such as `v6`). `v6` carries its own `.github/workflows/release.yaml`, `release:publish` script and `.changeset/config.json` `baseBranch`, and a merge would carry them over and point 7.x releases at `v6`. To backport a change to 6.x, cherry-pick or re-apply it on a branch from `v6` and open the PR against `v6`.

## @lowdefy/helpers Usage

**These utilities are core to the codebase. Use them consistently instead of native alternatives.**

### CRITICAL: `type.isNone()` for Null/Undefined Checks

**`type.isNone()` checks BOTH null AND undefined** - critical in config-driven systems.

```javascript
import { type } from '@lowdefy/helpers';

// ALWAYS use type.isNone()
if (type.isNone(value)) return defaultValue;

// BAD: if (value === null || value === undefined), if (value == null), if (!value)
```

**Common patterns:**

```javascript
this.events = type.isNone(events) ? {} : events; // Setting defaults
if (type.isNone(block.type)) throw new Error('...'); // Validation
if (!type.isNone(areas)) this.Areas = new Areas({ areas }); // Conditional execution
if (type.isNone(components.api)) return; // Early return
```

**Other type checks:** `type.isObject()` (plain objects only), `type.isArray()`, `type.isString()`, `type.isUndefined()`, `type.isBoolean()`, `type.isInt()`

### Deep Property Access/Setting

```javascript
import { get, set } from '@lowdefy/helpers';
const eventName = get(rename, 'events.onClick', { default: 'onClick' }); // Always use { default }
set(state, 'user.profile.name', newName); // Creates intermediate objects
```

### Serializer - Deep Cloning and Type Preservation

**Use `serializer.copy` for deep cloning** to prevent mutation:

```javascript
import { serializer } from '@lowdefy/helpers';
this.areas = serializer.copy(areas || []);
```

**Why it matters:** JSON.stringify/parse loses types. Serializer preserves them with markers:

| Marker | Type      | Purpose                            |
| ------ | --------- | ---------------------------------- |
| `~d`   | Date      | Preserves Date objects             |
| `~e`   | Error     | Preserves Error objects            |
| `~r`   | Reference | Build-time file reference tracking |
| `~k`   | Key       | Build-time key tracking            |
| `~arr` | Array     | Preserves `~k`/`~r`/`~l` on arrays |

**Custom revivers/replacers** for special types (e.g., MongoDB ObjectId):

```javascript
function replacer(_, value) {
  if (type.isObject(value)) {
    Object.keys(value).forEach((k) => {
      if (value[k] instanceof ObjectId) value[k] = { _oid: value[k].toHexString() };
    });
  }
  return value;
}
function reviver(_, value) {
  return type.isObject(value) && value._oid ? ObjectId.createFromHexString(value._oid) : value;
}
serializer.copy(obj, { replacer }); // or { reviver }
```

Critical for: MongoDB ObjectId preservation, Date handling across client/server, build-time `_ref` resolution.

### Object Merging

```javascript
import { mergeObjects } from '@lowdefy/helpers';
const config = mergeObjects([connection, request]); // Later objects override earlier
```

### Other Utilities

```javascript
import { unset, swap, applyArrayIndices } from '@lowdefy/helpers';
unset(obj, 'path.to.remove');
swap(array, fromIndex, toIndex);
applyArrayIndices(path, indices);
```

## @lowdefy/block-utils

```javascript
import { renderHtml } from '@lowdefy/block-utils';
renderHtml({ html: properties.content, methods }); // Safe HTML rendering
```
