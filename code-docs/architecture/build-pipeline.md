# Build Pipeline Architecture

How Lowdefy transforms YAML configuration into a running application — a Hono server serving a Vite-built React client.

## Overview

The build pipeline is an 8-phase process (Phases 0–7) that:

1. Fetches module sources (GitHub tarballs, local paths)
2. Parses module manifests and resolves module-level operators
3. Loads and resolves all `_ref` operators recursively (including module refs)
4. Scopes module IDs and merges modules into app components
5. Validates configuration against schemas
6. Processes pages, blocks, connections, and auth
7. Extracts and hashes JavaScript code, generates type manifests
8. Outputs JSON artifacts for the Hono server and the Vite client build

## Entry Points

### CLI Build Command

**File:** `packages/cli/src/commands/build/build.js`

```
1. getServer() - Fetch @lowdefy/server package
2. resetServerPackageJson() - Reset to clean state
3. addCustomPluginsAsDeps() - Register custom plugins
4. installServer() - Run pnpm install, unless the last install already satisfies package.json
5. runLowdefyBuild() - Execute core build (pnpm run build:lowdefy)
6. installServer() - Second install for updated deps, skipped only on an exact match
7. runLowdefyBuild() - Again, only when pluginChecksNeedRebuild() says the install gave something new to check, and plugin checks are not skipped
8. runClientBuild() - Vite client build (pnpm run build:client → vite build)
```

The first install passes `skipIfInstalled` to `installIfPackageJsonChanged` (`@lowdefy/node-utils`); the second does not. Every install, by any caller, records what it installed in `node_modules/.lowdefy-install-state.json`: the `dependencies` and `devDependencies` (name to spec) and a hash of the install settings, which are the rest of `package.json`, `pnpm-workspace.yaml` and `.npmrc`, the workspace files read after the install since pnpm may rewrite `pnpm-workspace.yaml` while it installs. It also records a hash of the `pnpm-lock.yaml` the install wrote, and no install is skipped, with or without the option, once the lockfile differs from it or is gone: pnpm installs on its own before `pnpm run` when it finds the lockfile out of date, and a CI or Vercel build restores `node_modules` from its cache into a fresh checkout with no lockfile, so either way `node_modules` may no longer be what the state records (LDF-1231). With `skipIfInstalled`, an install is skipped when the settings hash matches and every dependency in `package.json` was recorded with the identical spec in the same field; extra recorded packages do not count, since the server loads only what `writePluginImports` lists. So the reset `package.json` at step 4, a subset of what the last build installed, no longer installs and so removes the app's plugins. That `package.json` is a subset of what is installed, which pnpm's check before `pnpm run` reads as an outdated lockfile (in CI its frozen install fails, elsewhere it installs and removes the plugins), so `runLowdefyBuild` runs `build:lowdefy` with `--config.verify-deps-before-run=false`. Step 6 skips only on an exact match of the last install, which a rebuild with unchanged plugins still is, so the lockfile always matches the final `package.json` and the `pnpm run build:client` after it, in step 8 or in a deploy's `vercel.build.sh`, passes pnpm's check. A plugin the app stopped using is pruned there. Without the option (`lowdefy dev`, the dev server's `installPlugins.mjs`, the mobile shell) only an exact match of the `.lowdefy-install-hash` skips. Both files live in `node_modules`, so deleting it, or `getServer` cleaning the folder for another server package or version, forces an install. `lowdefy emails` runs the same steps 2 to 6 the same way. Its `pnpm add` of react-email afterwards rewrites the lockfile, so the next `lowdefy emails` or `lowdefy build` runs both installs.

A default Lowdefy plugin is never pending: its schemas and whether it has `./checks` ship with the build in `defaultTypesMap` (see [plugin-system.md](./plugin-system.md)), so the first build checks it whether or not it is installed. Custom plugins are installed before step 5, so in practice nothing is pending and `lowdefy build` and the dev server build once; what follows is the safety net for a package that is neither default nor installed. Such a plugin can't be checked, so the build lists it in `build/plugin-checks-pending.json` as `{ name, schemaChecked }`, `schemaChecked` being whether it owns a block, action or operator type. Step 6 installs it. Step 7 builds once more only when that checks something new: `pluginChecksNeedRebuild` (`@lowdefy/node-utils`) is true when a listed package is schema-checked or now resolves `./checks` from the server directory. A plugin that only adds connections or requests and ships no rules costs no second build. There is no third pass.

The build warns `Plugin checks for <package> did not run: package not installed.` only for a pending package that owns a block, action or operator type, and not with `--skip-plugin-checks`. A connection or request package may ship no `./checks`, and that can't be known before it is installed, so it never warns. Step 5 runs with `LOWDEFY_BUILD_PLUGIN_INSTALL_FOLLOWS=true` (`lowdefy/build.mjs` passes it to `build()` as `pluginInstallFollows`), which holds these warnings: step 6 installs the packages, and step 7 warns for any still missing. The dev server's initial build does the same (`initialBuild.mjs` passes `pluginInstallFollows` to its first `shallowBuild`), and builds the second time from `checkPendingPlugins.mjs` once the server answers, rather than before it starts. Callers that never install before building again (dev page builds, journeys config trees, `lowdefy emails`) warn on their one pass. The dev server's config watcher builds before `syncServer` knows whether the build added a package to install, so it warns too, and a package that `syncServer` then installs gives no warning on the build after. `--skip-plugin-checks` sets `LOWDEFY_BUILD_SKIP_PLUGIN_CHECKS=true` for the build process, which `lowdefy/build.mjs` passes to `build()` as `skipPluginChecks`.

The client build is skipped with `--no-client-build` (`--no-next-build` is kept as a deprecated, hidden alias). `runClientBuild` (`packages/cli/src/utils/runClientBuild.js`) spawns `pnpm run build:client` in the server directory and parses the gzip bundle size from the Vite output.

### Dev Command

**File:** `packages/cli/src/commands/dev/dev.js`

Uses `@lowdefy/server-dev` instead of `@lowdefy/server`, outputs to `directories.dev`.

## Directory Structure

**File:** `packages/cli/src/utils/getDirectories.js`

```
.lowdefy/
├── server/
│   └── build/                    # Production build output
│       ├── config.json
│       ├── app.json
│       ├── auth.json
│       ├── global.json
│       ├── menus.json
│       ├── keyMap.json
│       ├── refMap.json
│       ├── types.json
│       ├── pages/
│       │   ├── {pageId}.json
│       │   └── {pageId}/requests/{requestId}.json
│       ├── connections/{connectionId}.json
│       ├── api/{endpointId}.json
│       └── plugins/
│           ├── actionSchemas.json     # Action param schemas (for runtime validation)
│           ├── blockSchemas.json      # Block property schemas (for runtime validation)
│           ├── blockMetas.json        # Block runtime metadata (category, valueType, initValue)
│           ├── operatorSchemas.json   # Operator param schemas (for runtime validation)
│           └── operators/
│               ├── clientJsMap.js
│               └── serverJsMap.js
└── dev/                          # Development output
```

The Vite client build (`vite build`, run after the core build) writes `dist/client/` inside the server directory — content-hashed assets plus `.vite/manifest.json`, which the production server reads once at startup (`src/html/getAssets.js`) to resolve the CSS `<link>` and `<script type="module">` URLs in the HTML shell.

## Core Build Pipeline

**File:** `packages/build/src/index.js`

### Phase 0: Fetch Modules

```javascript
fetchModules(); // Download GitHub tarballs, resolve local file: paths
```

Runs inside the build process. GitHub modules are cached in `.lowdefy/modules/`. Local `file:` sources resolve to disk paths. See [module-fetching.md](module-fetching.md).

### Phase 1: Build Module Definitions

```javascript
buildModuleDefs(); // Three-phase module processing:
// 1a. Local resolve — _ref + _module.var, extract exports/deps
// 1b. Validate wiring — auto-wire + validate dependency mappings
// 1c. Full resolve — cross-module _ref + _module.*Id operators
```

Processes modules in three steps to support mutual dependencies (e.g., contacts ↔ companies):

1. **Local resolve** — For each module, walk `module.lowdefy.yaml` with `shouldStop` preserving pages, API, connections, and menu link content. Local `_ref`s, `_module.var`, and `_build.*` resolve, producing concrete `components` and `menus` arrays. Extract `dependencies` and `exports` declarations.
2. **Validate wiring** — `resolveModuleDependencies` auto-wires dependencies by exact name match, then validates all mappings (no unmapped deps, no unknown keys, targets exist, no self-references).
3. **Full resolve** — Walk each manifest again with `moduleDependencies` set. Cross-module `_ref: { module, component }` looks up content in concrete arrays from step 1. `_module.*Id: { id, module }` operators validate against target exports.

After Phase 1, `context.modules` contains fully resolved manifests with all cross-module refs inlined and all `_module.*Id` operators resolved to concrete string IDs. See [module-system.md](module-system.md) for details.

### Phase 2: Ref Resolution

```javascript
createContext(); // Initialize build context
buildRefs(); // Load and resolve all _ref operators
// EXTENDED: handles _ref { module, component/menu }
```

When the walker encounters `_ref: { module, component }`, it calls `getModuleRefContent` to look up the export in the already-resolved manifest from Phase 1.

### Phase 3: Build Modules

```javascript
buildModules(); // Scope IDs, merge into app components
```

By Phase 3, all `_module.*Id` operators have already been resolved to concrete string IDs by the walker (Phase 1 full resolve and Phase 2 component/menu refs). Phase 3 only does structural work: prefixes page/connection/API/menu IDs with `{entryId}/` and appends module content to the app's `components`. See [module-system.md](module-system.md).

### Phase 4: Schema Validation

```javascript
testSchema(); // Validate against schema (unchanged)
```

### Phase 5: Domain Building

```javascript
buildApp(); // Process app.html, app.git_sha; default app.email branding from name/theme
validateConfig(); // Validate basePath and config
addDefaultPages(); // Generate 404 if missing
buildRoutes(); // Route table: every page's path (its id when it has none), ties, home and 404 path rules
buildAuth(); // Process authentication (MODIFIED: wildcard auth matching)
validateAuthPagePaths(); // Auth pages: no placeholders, authPages URLs name the page's path
buildConnections(); // Process data connections
buildApi(); // Process API endpoints
buildPages(); // Process pages, blocks, requests
buildMenu(); // Build navigation structure
```

Auth matching now supports wildcard glob patterns (`team-users/*`) for module page access rules.

`buildRoutes` parses each page's `path` (`parsePathPattern` from `@lowdefy/helpers`) or takes its id as an all-fixed pattern, refuses ties (`checkRouteTies`: same length, placeholders in the same positions, fixed segments equal ignoring case) and placeholders on the `homePageId` page or any `path` on the `404` page, and keeps the table on `context.routes`. `writeRoutes` writes it as `routes.json` (`[{ pageId, path, auth }]`), which the server matcher (`matchPagePath` in `@lowdefy/node-utils`) and the server-side URL builders read. `buildPages` writes each page's `linkPaths` (the paths of the pages its collected links target) and checks those links' `pathParams`; `buildMenu` checks menu links' `pathParams`.

### Phase 6: Finalization

```javascript
buildJs(); // Extract and hash JS functions
addKeys(); // Add path tracking metadata
buildTypes(); // Create types manifest
buildImports(); // Generate import statements
```

### Phase 7: File Writing

```javascript
cleanBuildDirectory();
writeApp(), writeAuth(), writeConfig();
writeConnections(), writePages(), writeRequests();
writeApi(), writeGlobal(), writeMenus();
writeMaps(), writeTypes(), writePluginImports();
// writePluginImports includes:
//   - Import files (blocks.js, actions.js, operators/*.js, etc.)
//   - Schema maps (blockSchemas.json, actionSchemas.json, operatorSchemas.json)
//   - CSS artifacts via writeGlobalsCss (globals.css, layer-order.css,
//     tailwind-candidates.css, per-page tailwind HTML files)
```

## The buildRefs System

**File:** `packages/build/src/build/buildRefs/buildRefs.js`

The `_ref` operator system resolves all configuration file references in a single async tree walk.

### How It Works: Single-Pass Walker

**File:** `packages/build/src/build/buildRefs/walker.js`

The walker replaces the old multi-pass `recursiveBuild` pipeline (which used 5+ `serializer.copy` JSON round-trips per ref) with a single `resolve()` function that handles `_ref`, `_var`, `_module.var`, and `_build.*` operators in one traversal.

**Traversal order:**

- **Top-down:** `_ref` is detected _before_ descending into children (intercepts the whole subtree)
- **Bottom-up:** `_var`, `_module.var`, `_module.*Id`, and `_build.*` operators evaluate _after_ all children have resolved

**Core `resolve(node, ctx)` flow:**

1. Primitives pass through unchanged
2. `_ref` objects → `resolveRef()` (or create `~shallow` marker if `ctx.shouldStop` matches)
   - For `_ref: { module, component/menu }` → `getModuleRefContent()` looks up the export in the resolved manifest
3. Arrays/objects → walk children in-place, then:
   a. `_var` → `resolveVar()`, re-walk result
   b. `_module.var` → `resolveModuleVar()` (reads consumer value from `ctx.moduleEntry.consumerVars`, otherwise lazy-resolves the manifest default and caches on `ctx.moduleEntry.resolvedVarCache`)
   c. `_module.*Id` → `resolveModuleIdOperator()` (reads from `ctx.moduleEntry`, validates against exports)
   d. `_build.*` → `evaluateOperators()` with `_build.` prefix

**`resolveRef()` steps:**

1. Create ref definition and register in `refMap`
2. Store unresolved vars (before mutation) for JIT rebuild
3. Resolve dynamic path/vars/key via recursive `resolve()` in parent context
4. Update `refMap` with resolved path
5. Circular reference detection via `ctx.refChain`
6. Load content via `getRefContent()`
7. Create child context with `forRef()` (new vars, refChain copy)
8. Walk content recursively
9. Run transformer (optional)
10. Extract key (`_ref.key`)
11. Tag all result nodes with `~r` provenance via `tagRefDeep()`
12. Propagate `~ignoreBuildChecks` marker

**`WalkContext`** carries immutable context through the walk:

- `child(segment)` — appends to JSON path for stop-path matching
- `forRef()` — creates child context for entering a new file (new vars, fresh refChain Set copy); for cross-module refs, switches `moduleEntry`, `moduleDependencies`, and `packageRoot` to the target module's values
- `moduleEntry` — the module entry object, propagated through both `child()` and `forRef()` (constant across all nesting depths within a module). Carries `id`, `connections` (remapping), `exports` (validation), `consumerVars` (raw vars passed by the app), `varDefs` (raw manifest declarations including unresolved `default` expressions), and `resolvedVarCache` (lazy resolution cache)
- `moduleDependencies` — maps abstract dependency names to concrete entry IDs
- `moduleRoot` — module root directory; used by `resolveRef` to resolve relative `_ref` paths against the module root in every module-context walk. During Phase 1a (when `moduleEntry` is not yet populated) it also signals the walker to preserve `_module.var` for the full-resolve pass instead of throwing
- Path tracks through ref boundaries, enabling `shouldStop` to match `pages.*.blocks` paths

**`evaluateStaticOperators`** runs once at the end (not per-file) using `evaluateOperators` from `@lowdefy/operators`.

### \_ref Object Structure

```yaml
_ref:
  path: 'blocks/header.yaml' # File path
  vars: # Template variables
    title: 'My Title'
  key: 'blocks[0]' # Extract specific key
  resolver: './customResolver' # Custom resolver function
  transformer: './transform' # Custom transformer
```

### File Parsing

**File:** `packages/build/src/build/buildRefs/parseRefContent.js`

| Extension       | Parser                            |
| --------------- | --------------------------------- |
| `.yaml`, `.yml` | yaml library                      |
| `.json`         | JSON5 (supports comments)         |
| `.njk`          | Nunjucks → detect final extension |

## Component Building

### Connections

**File:** `packages/build/src/build/buildConnections.js`

- Rename `id` to `connectionId`
- Set `id` to `connection:{connectionId}`
- Count operator types in properties

### Pages

**File:** `packages/build/src/build/buildPages/buildPages.js`

For each page:

- Validate pageId
- Process nested blocks via `buildBlock()`
- Collect requests from blocks

### buildBlock

**File:** `packages/build/src/build/buildPages/buildBlock/buildBlock.js`

```javascript
validateBlock(); // Check structure
setBlockId(); // Assign unique ID
normalizeLayout(); // Normalize layout config
moveAreasToSlots(); // Deprecation: areas → slots
countBlockOperators(); // Count operator usage
buildEvents(); // Process on* handlers
buildRequests(); // Extract requests
normalizeClassAndStyles(); // Normalize class/style to canonical form
moveSubBlocksToSlot(); // blocks → slots.content.blocks
moveSkeletonBlocksToSlot(); // Handle skeleton block markers
validateSlots(); // Validate slot structure
countBlockTypes(); // Track usage
buildSubBlocks(); // Recurse into children
```

### Menus

**File:** `packages/build/src/build/buildMenu.js`

- Generate default menu from pages if none specified
- Validate referenced pages exist
- Set menu item auth from page auth

## JavaScript Extraction

**Files:** `packages/build/src/build/full/buildJs.js`, `packages/build/src/build/buildJs/jsMapParser.js`

1. Scan component tree for `_js` operators
2. Hash each function body (SHA1 for deduplication)
3. Store in `context.jsMap.client` or `context.jsMap.server`
4. Replace `_js` value with hash in config
5. Generate import files:
   - `plugins/operators/clientJsMap.js`
   - `plugins/operators/serverJsMap.js`

`jsMapParser` walks its input and returns it with each `_js` operator replaced by a new node holding the hash. It copies as little as the output allows, where it used to copy everything through a JSON round trip:

- A `_js` operator's replacement has no `~k`, `~r` or `~l`, so the `addKeys` pass after `buildJs` gives it a new key.
- Every node above a replaced `_js` is copied, with its markers.
- A node without a `~k` is copied, and so is every node above it. Build steps that run after the second `addKeys` pass create such nodes and can put one in two places: `buildMenu` sets a menu link's `auth` to its page's `auth` object, and `buildRequests` gives every request its page's. The last `addKeys` pass keys each place on its own, which needs each to be its own object.
- Every other node is shared between input and result: a subtree where every node has a `~k` and none is a `_js`.
- A key set to `undefined` counts as absent, as it was after the JSON round trip: `{ _js: source, other: undefined }` is a `_js` operator, and `{ _js: undefined }` is not.

So a caller owns the tree it passes in, and drops it or leaves the shared nodes unchanged. `buildJs` parses a `target: both` page once, into the page's own map for `_jsEntries`, and adds that map to the web map.

### Generated Code Template

```javascript
export default {
  'hash1': ({ actions, event, input, ... }) => { /* function body */ },
  'hash2': ({ item, payload, secrets, ... }) => { /* function body */ },
};
```

## Key Mapping & Tracking

**File:** `packages/build/src/build/addKeys.js`

After all components are built:

1. Traverse entire tree recursively
2. Create `keyMap` entries in the short shape `{ s, p, r?, l?, i? }`: the node's own path segment (`root`, `.blocks`, `[0:header:Box]`, `[1]`), its parent's id, its ref id only where it differs from the parent's resolved ref (`r: null` for no ref under a parent with one), its line and its `~ignoreBuildChecks` value. The recursion passes each parent's resolved ref down, so no entry walks its chain while it is written; an already-keyed node moved under a new parent by a build step resolves its own ref once through `resolveKeyEntry`
3. Attach `~k` property pointing to keyMap entry
4. Remove `~r`, `~l` and `~ignoreBuildChecks` (moved into the entry)

Full paths are rebuilt from the chain by the readers in `@lowdefy/errors` (see [errors.md](../utils/errors.md#key-map-readers)). No entry field starts with `~`, so `keyMap.json` reads the same with `JSON.parse` as with `serializer.deserialize`.

Arrays use the `~arr` serializer wrapper to preserve `~k`, `~r`, and `~l` through JSON round-trips. Servers deserialize build artifacts with `serializer.deserialize()` to restore these markers at runtime.

**Purpose:** Enable runtime error messages with exact YAML locations.

## Types Manifest

**File:** `packages/build/src/build/buildTypes.js`

Builds manifest of used component types:

- Count all types via `context.typeCounters`
- Add mandatory types (Message, validators)
- Add default blocks (loaders, basic)

Output: `types.json` - used by server for validation and plugin loading.

## Context Object

**File:** `packages/build/src/createContext.js`

```javascript
context = {
  directories: { config, build, server, dev },
  jsMap: { client: {}, server: {} },
  keyMap: {},
  refMap: {},
  logger, // Wrapped with ConfigWarning/ConfigError formatting
  readConfigFile,
  writeBuildArtifact,
  refResolver,
  seenSourceLines, // Set for deduplicating warnings by source:line
  stage: 'prod' | 'dev',
  typeCounters: {
    actions,
    auth,
    blocks,
    connections,
    requests,
    operators: { client, server },
  },
  typesMap,
};
```

`createContext` wraps `logger.warn` and `logger.error` to handle `ConfigWarning`/`ConfigError` formatting with deduplication. It detects Pino loggers (via `logger.child`) vs console loggers and formats output accordingly:

- **Pino**: `logger.warn({ source }, message)` (structured JSON)
- **Console**: `logger.warn('message\n    at source')` (plain text)

## Build Flow Diagram

```
CLI: build command
     ↓
getServer() → resetServerPackageJson() → addCustomPluginsAsDeps()
     ↓
installServer() → runLowdefyBuild()
     ↓
[packages/build/src/index.js] build()
     ↓
fetchModules() → buildModuleDefs()
  ├─ Fetch GitHub tarballs / resolve local paths
  ├─ Local resolve: parse each module.lowdefy.yaml, resolve local _ref + _module.var
  ├─ Extract exports + dependencies, validate plugin deps + secret allowlists
  ├─ Validate wiring: auto-wire dependencies by name match, validate mappings
  └─ Full resolve: resolve cross-module _ref + _module.*Id operators
     ↓
createContext() → buildRefs()
  ├─ Start with lowdefy.yaml
  ├─ Recursively scan for _ref (incl. _ref { module, component/menu })
  ├─ Load/parse files
  ├─ Process _var templates
  ├─ Apply transformers
  └─ Evaluate _build.* operators
     ↓
buildModules()
  ├─ Scope IDs (prefix pages, connections, APIs, menus with entryId/)
  ├─ Scope menu item IDs (scopeMenuItemIds)
  └─ Merge into app components
     ↓
testSchema() → buildApp() → buildAuth() → buildConnections()
     ↓
buildApi() → buildPages() → buildMenu()
     ↓
buildJs() → addKeys() → buildTypes() → buildImports()
     ↓
cleanBuildDirectory() → Write all artifacts
     ↓
.lowdefy/server/build/ populated
     ↓
installServer() → runClientBuild()
     ↓
Hono server + Vite client bundle in .lowdefy/server/
(client assets in dist/client/ with .vite/manifest.json)
```

## Data Transformation Stages

**Stage 1: Raw YAML**

```yaml
pages:
  - id: home
    blocks:
      - _ref: blocks/header.yaml
```

**Stage 2: After buildRefs**

```javascript
{
  pages: [{
    id: 'home',
    blocks: [{ type: 'Header', properties: {...} }],
    '~r': refId1,  // Track original file
  }]
}
```

**Stage 3: After buildPages**

```javascript
{
  pages: [{
    pageId: 'home',
    id: 'page:home',
    blocks: [{
      blockId: 'block0',
      id: 'page:home:block:block0',
      type: 'Header'
    }],
    requests: [...]
  }]
}
```

**Stage 4: Final Output**

```json
{
  "pageId": "home",
  "id": "page:home",
  "blocks": [...],
  "~k": "keyId123"
}
```

## Key Files

| File                                                                    | Purpose                                                                                                                             |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `packages/cli/src/commands/build/build.js`                              | CLI orchestration                                                                                                                   |
| `packages/build/src/index.js`                                           | Main pipeline                                                                                                                       |
| `packages/build/src/build/fetchModules.js`                              | Module source fetching (GitHub tarballs, local paths)                                                                               |
| `packages/build/src/build/buildModuleDefs.js`                           | Module manifest parsing, var resolution, validation                                                                                 |
| `packages/build/src/build/buildModules.js`                              | ID scoping (prefix with entryId), merging into components                                                                           |
| `packages/build/src/build/resolveModuleOperators.js`                    | `scopeMenuItemIds` — prefixes menu item IDs with entry ID                                                                           |
| `packages/build/src/build/resolveDepTarget.js`                          | Shared utility for cross-module dependency name resolution                                                                          |
| `packages/build/src/build/buildRefs/buildRefs.js`                       | \_ref resolution entry point                                                                                                        |
| `packages/build/src/build/buildRefs/walker.js`                          | Single-pass async tree walker (`resolve`, `resolveRef`, `resolveVar`, `resolveModuleVar`, `resolveModuleIdOperator`, `WalkContext`) |
| `packages/build/src/build/buildRefs/getModuleRefContent.js`             | Resolve `_ref: { module, component/menu }`                                                                                          |
| `packages/operators/src/evaluateOperators.js`                           | In-place operator evaluator (replaces `BuildParser`)                                                                                |
| `packages/build/src/build/buildRefs/evaluateStaticOperators.js`         | Post-walk static operator pass                                                                                                      |
| `packages/build/src/createContext.js`                                   | Context initialization                                                                                                              |
| `packages/build/src/build/buildPages/buildPages.js`                     | Page processing                                                                                                                     |
| `packages/build/src/build/buildMenu.js`                                 | Menu building                                                                                                                       |
| `packages/build/src/build/buildJs/buildJs.js`                           | JS extraction                                                                                                                       |
| `packages/build/src/build/addKeys.js`                                   | Path tracking                                                                                                                       |
| `packages/build/src/build/buildTypes.js`                                | Type manifest                                                                                                                       |
| `packages/build/src/build/writePluginImports/writeBlockSchemaMap.js`    | Block schema collection                                                                                                             |
| `packages/build/src/build/writePluginImports/writeActionSchemaMap.js`   | Action schema collection                                                                                                            |
| `packages/build/src/build/writePluginImports/writeOperatorSchemaMap.js` | Operator schema collection                                                                                                          |

## Dev Mode: Shallow Build + JIT Page Build

In development, the build uses a two-phase strategy for faster rebuilds.

### Phase 1: Shallow Build (`shallowBuild`)

**File:** `packages/build/src/build/jit/shallowBuild.js`

Runs the full build pipeline but stops `_ref` resolution at page content boundaries. The walker's `shouldStop` callback uses semantic path matching:

**File:** `packages/build/src/build/jit/isPageContentPath.js`

```javascript
const PAGE_CONTENT_KEYS = ['blocks', 'areas', 'slots', 'events', 'requests', 'layout'];

function isPageContentPath(jsonPath) {
  if (!jsonPath.startsWith('pages.')) return false;
  const segments = jsonPath.split('.');
  for (let i = 1; i < segments.length; i++) {
    if (PAGE_CONTENT_KEYS.includes(segments[i])) return true;
  }
  return false;
}
```

When the walker encounters a `_ref` at a matching path, it creates a `~shallow` marker instead of resolving:

```javascript
{ '~shallow': true, _ref: { path: 'components/header.yaml' }, _refId: 'ref123' }
```

The walker also deletes page content keys (`blocks`, `areas`, `events`, `requests`, `layout`) from page objects during traversal, preventing unnecessary `_build.*` evaluation on content that will be resolved later by JIT.

The shallow build then:

1. Collects **skeleton source files** from `~r` markers on non-page components (before `addKeys` removes them)
2. Collects all string content from pages via `collectPageContent()` into `context.tailwindContentMap` (before stripping)
3. Strips page content keys from pages (`stripPageContent`)
4. Runs skeleton build steps (buildApp, buildRoutes, buildAuth, buildConnections, buildApi, buildMenu) and writes `routes.json`. `path` is a top-level page key, not a page content key, so the skeleton resolves it behind `_ref`, `_build.*` and `_var` as it resolves `id`, and the dev server can match URLs before any page is built.
5. Creates a **page registry** with page metadata and source file references
6. Adds all types from installed packages (since page-level types aren't counted)
7. Writes skeleton artifacts + `pageRegistry.json` + `jsMap.json` + `skeletonSourceFiles.json`
8. Writes per-page tailwind HTML files via `writeGlobalsCss` (from `tailwindContentMap`)

**Output:** `{ components, pageRegistry, context }`

### Phase 2: JIT Page Build (`buildPageJit`)

**File:** `packages/build/src/build/jit/buildPageJit.js`

When a page is requested, uses the walker to resolve page content:

```
1. Look up page in pageRegistry
2. Resolve unresolved vars (if any) via walker's resolve() with fresh WalkContext
3. Load page file content via getRefContent/makeRefDefinition
4. Walk content with resolve() (shouldStop: null — JIT resolves everything)
5. evaluateStaticOperators()
6. tagRefDeep() on result
7. addKeys() — add ~k tracking metadata
8. buildPage() — validate blocks, process events, extract requests
9. validatePageTypes() — check block/action/operator types exist
10. validateLinkReferences(), validateStateReferences(), etc.
11. jsMapParser() — extract _js functions (client + server)
12. writePageJit() — write page JSON, request JSONs, updated jsMap, per-page tailwind HTML; writeJitMaps() (also on failure) writes the keys and refs the build added to a new jitMaps/ file
```

### The JIT build context

The dev server keeps one build context (the **kept context**) across page builds and page
edits; it is recreated only when a config build is published or its maps pass a budget (see
[server-dev JIT page build flow](../servers/server-dev.md#jit-page-build-flow)). Pages build
concurrently on it, so `buildPageJit` never runs a step on the kept context itself:

- **`prepareJitContext(keptContext)`** (`jit/prepareJitContext.js`) fills, once, every field
  build code would otherwise fill on first use: `authConfigProjection` (read from its
  artifact), `iconContextPromise` (the icon set load starts with the context), `jitMaps`,
  `deferred`, `unresolvedRefVars`, `dynamicIconData`, and `websocketIds` (filled in place).
  The dev server calls it when it makes the context; `buildPageJit` calls it too, so a caller
  that passes a bare context stays correct (it only fills what is missing).
- **`createPageBuildContext(keptContext)`** (`jit/createPageBuildContext.js`) returns the
  context one page build runs on: a shallow copy of the kept context, so `keyMap`, `refMap`,
  `jsMap`, `dynamicIconData`, `modules`, `deferred`, `unresolvedRefVars`, `jitMaps`,
  `seenSourceLines`, `readConfigFile`, `importAppCode`, `writeBuildArtifact`, `websocketIds`
  and the tenant targets are shared by reference, with the fields in `pageBuildOwnedFields`
  fresh: `errors`, `warnings`, `typeCounters`, `pageTypeCounters`, the five action-reference
  lists, and `handleError`/`handleWarning` made over the copy. So a page with an unknown block
  type no longer fails every page built after it (`validatePageTypes` and
  `detectMissingPluginPackages` read the build's own counters), and concurrent builds keep
  their own error lists.
- A build's own warning list is not deduplicated against other pages; only the terminal log
  is (`createHandleWarning` lists each warning once per handler, and logs it once per
  `seenSourceLines`, which the dev server clears on every change event).

`pageBuildInputs.integration.test.js` holds both rules: a guard test runs JIT builds of a
fixture app (file refs, refs with vars, a `.njk` ref, a module page, a resolver, a
transformer, a `.js` ref) with `fs` reads observed and fails on a config read that bypasses
`context.readConfigFile` and `context.importAppCode`; a field test fails when a page build
leaves an own field outside `pageBuildOwnedFields` on its context. The dev server's content
check is only sound while every page input passes those two channels.

`context.importAppCode(filePath)` (`utils/createImportAppCode.js`, set by `createContext`) is
the single place a build loads app code: ref resolvers, transformers, `_ref` to a `.js` file,
module resolvers and the global ref resolver all go through `getUserJavascriptFunction`, which
calls it.

### Supporting Modules

| Module                       | File                                | Purpose                                                                      |
| ---------------------------- | ----------------------------------- | ---------------------------------------------------------------------------- |
| `collectSkeletonSourceFiles` | `jit/collectSkeletonSourceFiles.js` | Walks `~r` markers to derive skeleton source file set for watcher            |
| `createPageRegistry`         | `jit/createPageRegistry.js`         | Extracts page metadata + raw content from shallow-built components           |
| `createFileDependencyMap`    | `jit/createFileDependencyMap.js`    | Maps config files → page IDs for targeted invalidation                       |
| `writePageRegistry`          | `jit/writePageRegistry.js`          | Serializes page registry to `pageRegistry.json`                              |
| `writePageJit`               | `jit/writePageJit.js`               | Writes page/request JSONs + updated maps + JS files + per-page tailwind HTML |
| `collectPageContent`         | `collectPageContent.js`             | Extracts all string content from page blocks for Tailwind scanning           |
| `isPageContentPath`          | `jit/isPageContentPath.js`          | Semantic segment matching for stop paths                                     |
| `pageContentKeys`            | `jit/pageContentKeys.js`            | List of page content keys (`blocks`, `areas`, etc.)                          |

### Dev Entry Point

**File:** `packages/build/src/indexDev.js`

```javascript
export { default as buildModuleDefs } from './build/buildModuleDefs.js';
export { default as buildModules } from './build/buildModules.js';
export { default as shallowBuild } from './build/jit/shallowBuild.js';
export { default as buildPageJit } from './build/jit/buildPageJit.js';
export { default as createPageBuildContext } from './build/jit/createPageBuildContext.js';
export { default as pageBuildOwnedFields } from './build/jit/pageBuildOwnedFields.js';
export { default as prepareJitContext } from './build/jit/prepareJitContext.js';
export { default as createPageRegistry } from './build/jit/createPageRegistry.js';
export { default as createContext } from './createContext.js';
export { default as createReadConfigFile } from './utils/readConfigFile.js';
export { default as makeId } from './utils/makeId.js';
```

Imported by the dev server as `@lowdefy/build/dev`.

### Build Output (Dev Mode)

In dev mode, the build directory contains additional JIT artifacts:

```
.lowdefy/dev/
├── build/
│   ├── pageRegistry.json      # Page metadata + source refs for JIT
│   ├── jsMap.json             # JS hash maps (restored by JIT build context)
│   ├── skeletonSourceFiles.json # Source files that affect skeleton (for watcher)
│   ├── invalidatePages        # Change signal (timestamp, read by value) — JIT pages are checked
│   ├── globals.css            # Generated CSS with @source, @theme, layer order
│   ├── layer-order.css        # Standalone @layer order statement (first CSS import)
│   ├── tailwind-candidates.css # Trigger file — rewritten to invalidate Vite's CSS module
│   ├── pages/{pageId}/        # Written by JIT build on first request
│   │   ├── {pageId}.json
│   │   └── requests/{requestId}.json
│   └── ... (standard skeleton artifacts)
└── lowdefy-build/
    └── tailwind/              # Per-page content files for Tailwind scanning
        ├── {pageId1}.html     # Written by skeleton build + updated by JIT/watcher
        └── {pageId2}.html
```

There is no compiled CSS artifact in dev. `globals.css` is in Vite's dev module graph (imported by `client/main.jsx`), so Vite's CSS pipeline (PostCSS + Tailwind) recompiles and hot-replaces CSS whenever `globals.css` or anything it imports changes. JIT page builds and the file watcher touch `tailwind-candidates.css` (imported by `globals.css`) to trigger Tailwind recompilation for newly discovered classes. See [theme-and-styling.md](theme-and-styling.md) "Dev Mode: CSS Hot Reload".

## Customization Points

1. **Custom Ref Resolvers**: `--refResolver` or `LOWDEFY_BUILD_REF_RESOLVER`
   (`--skip-plugin-checks` sets `LOWDEFY_BUILD_SKIP_PLUGIN_CHECKS` beside it, read by every entry point that reads the resolver: both servers' `lowdefy/build.mjs`, the dev manager, the dev server's JIT page builder, the journeys config-tree build and `build/src/scripts/run.js`.)
2. **Custom Transformers**: Define in `_ref` object
3. **Custom Plugins**: Via dependencies in package.json
4. **Build Operators**: `_build.*` operators during buildRefs
