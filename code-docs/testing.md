# Testing

How to run and write tests in the monorepo, including from parallel git worktrees. Coding
rules for tests (naming, co-location, ES module mocking) live in `CLAUDE.md`.

## Test levels

Test each change at the lowest level that fails when the change breaks. Each kind of test has one
way to write it (LDF-1022, "One way for each kind of test"); the first four levels are what a
Lowdefy app's own tests use, and this repository has suites that prove each of them.

| Level            | Proves                                                                                                                                                          | Runs on                                                            | Cost                                         | Suites here that cover it                                                                                |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Browser journey  | what a page shows, how it reacts, paths across pages, sign-up and sign-in                                                                                       | a dev server and a real Chromium                                   | seconds to tens of seconds a journey         | [Journey fixture app](#journey-fixture-app), [Auth journeys](#auth-journeys)                             |
| Headless journey | a page's logic and state, what it sends and writes (by `blockId`); endpoint and server logic, page-less (`call`, `request`, `webhook`, `cases`, `stubs`, races) | a production build, in the CLI's process, no browser               | a build, then no browser time                | [Journey fixture app](#journey-fixture-app), `@lowdefy/journey-headless`' `test:fixture`                 |
| The access table | who can reach which page and endpoint, as one committed `tests/access.yaml`                                                                                     | a production build, in the CLI's process (`lowdefy test --access`) | a build, then milliseconds for the whole app | [Endpoint test harness](#endpoint-test-harness) (`accessMatrix`), the CLI's `test` unit tests (the step) |
| Unit test        | one function of a package, plugin or Lambda                                                                                                                     | vitest, no app                                                     | milliseconds                                 | [Unit tests](#unit-tests)                                                                                |
| test-utils test  | only what a journey cannot say: a value computed in code, an answer computed from the request, rows generated in code                                           | a production build, in the test's process, a `mongod`              | a build, then 2 to 3 seconds a test file     | [Endpoint test harness](#endpoint-test-harness)                                                          |

- **Each check has one way.** A page's logic, state and writes are a journey that targets blocks by
  `blockId` and asserts with `expect.state`, `expect.calls` or `expect: { db }`, so it runs headless
  (`lowdefy test`, or `lowdefy test --build` on a build); a write journey ends with `expect: { db }`. Endpoint and
  server logic is a page-less journey: `call`, `request` and `webhook` steps; a `cases` table for
  many cases of one check, with computed values written into its rows; `stubs` for outside answers
  (`answer`) and forced failures (`fail`); `hold` and `release` for races; `as: system` for cron and
  internal endpoints; `expect: { sunk }` for what an outside service was asked. A payload's shape is
  the endpoint's `payloadSchema`, so journey cases test data scope. A browser journey, the most
  expensive check, is for what a page shows. Never write a journey per role over every page: that
  table is the access table's.
- **A test-utils test is the escape hatch**, and its file says why a journey can't express it.
  Apps no longer test with `@lowdefy/e2e-utils`; Lowdefy keeps it for its block e2e suites
  ([Block tests](#block-tests)).
- **Headless journeys on a build, test-utils tests and the access table read a build**, so a config
  edit needs a build first. While editing an app, call the endpoint on the dev server
  (`lowdefy_run_endpoint` or `lowdefy_run_request` with `user` and `data`), and run the tests once
  before calling the change done.
- **The access table proves nothing until `tests/access.yaml` is committed.** After a change to auth,
  roles or the set of pages or endpoints, run `lowdefy build --no-client-build && lowdefy test --access`
  once, before calling the change done; `lowdefy test --build` checks it too. Accept a
  change with `lowdefy test --update-access` and name each changed cell in the pull request. No test
  calls `accessMatrix` to snapshot the table.
- Block behaviour is covered by e2e specs, not by any of these ([Block tests](#block-tests)).

`lowdefy agent-setup` writes the same rules into an app's `AGENTS.md`
(`packages/cli/src/commands/agentSetup/testingRules.js`) and each journey skill
(`skills/testLevel.js`). The user docs are `packages/docs/testing/config-tests.md` for journeys and
their grammar, `endpoint-tests.md` for the test-utils escape hatch, `access-table.md` for the access
table, and `e2e-utils-migration.md` for an app moving off e2e-utils. The package is described in
[utils/test-utils.md](./utils/test-utils.md).

## Getting a worktree ready

Create a worktree with the script, then (as a Claude Code agent) move the session into it with
the `EnterWorktree` tool and the path the script prints:

```bash
pnpm worktree fix/my-change                      # checkout + install + build, ~30s
pnpm worktree fix/my-change --base origin/v7     # another base
```

`scripts/worktree.mjs` creates `.claude/worktrees/<branch-slug>` in the main checkout (where
Claude Code keeps its own), installs from the shared pnpm store and builds every package. A
new branch starts from `origin/<current branch>` unless `--base` is given; an existing local or
remote branch is checked out instead of created.

Don't call `EnterWorktree` without a `path`, and don't use a bare `git worktree add`: both
skip the install and build, and `EnterWorktree` on its own branches from `main`, not
`develop`.

Everything expensive is shared between worktrees by default, so nothing needs setting up
twice:

| Shared resource       | Location                    |
| --------------------- | --------------------------- |
| pnpm packages         | global pnpm store           |
| MongoDB test binaries | `~/.cache/mongodb-binaries` |
| Playwright browsers   | user `ms-playwright` cache  |

Per worktree state stays per worktree: `node_modules`, `dist`, `_server/`, `.lowdefy/`.

Git state that is _not_ per worktree: branches, tags, the stash and the `rerere` cache. Avoid
`git stash` when several worktrees (or agents) work at once, since one worktree's
`git stash pop` can apply another's entry, and a conflict resolved during it is recorded by
`rerere` and replayed on the owner's later pop. Compare against the base with `git diff` or
`git show HEAD:<file>` instead.

## Unit tests

```bash
pnpm test                                           # every package except connection-mongodb
pnpm --filter=@lowdefy/api test                     # one package
pnpm --filter=@lowdefy/api test endpoint             # one package, files matching a name
```

Tests run on vitest. Each package has a `vitest.config.js` that caps the workers at 2, and
test files import `test`, `expect`, `vi` and the hooks from `'vitest'`, since there are no
globals. Tests that do real work (build fixtures, child processes) set a generous
`testTimeout` (and the same `hookTimeout`) so they survive a loaded machine; don't tune
timeouts down to what one idle run needs.

Never pass `--` before vitest arguments, and never call `pnpm vitest` or `npx vitest` directly.
Packages import each other from `dist/`, so run `pnpm build` after changing more than one
package.

### React Native tests

`@lowdefy/client-native`, `@lowdefy/blocks-native` and `@lowdefy/shell` test with
[vitest-native](https://github.com/danfry1/vitest-native)'s native engine: React Native's own
JavaScript, Flow stripped with `@react-native/babel-preset`, over a mocked native side, with
`@testing-library/react-native`. The real `react-native-svg` runs (`presets: { svg: false }`), and
each package's `src/test/resetColorScheme.js` puts the device in light mode before each test,
since a page's ThemeProvider sets the app's colour scheme. Native-only Expo modules (`@expo/ui`,
`expo-image`, the shell's device features) are aliased to stand-ins in `src/test/`.

`patches/vitest-native@0.14.1.patch` makes the native side report what React Native's Jest preset
reported: `isDisableAnimations: false`, so `Animated` runs real animations, not `AnimatedMock`
(which ends each one as it starts), and a native-driven animation ends a frame after it starts,
not inside `start()`. A vitest-native update carries the patch over.

What runs is React Native, not the Jest preset's mocks:

- `Text` adds `overflow: 'hidden'` to its style, and passes an array: flatten a style
  (`StyleSheet.flatten`) before reading it.
- Component methods are real: spy on what a test checks
  (`vi.spyOn(TextInput.prototype, 'focus')`, `vi.spyOn(Linking, 'openSettings')`). ScrollView's
  `scrollTo` is per instance, so a test spies on the native command it sends
  (`ScrollViewCommands.scrollTo`).
- `ActivityIndicator` draws its style on a View around the native indicator.
- An iOS `Modal` stays mounted until the native side dismisses it, which never happens in a test.
- `vi.mock` reaches imports, not a `require()` (a lazily required module, a test's own
  `require`): import what a test mocks. A factory gives the module's exports, so a default
  export is `{ default: ... }`.

## Dependency check

`pnpm test` starts with `pnpm test:dependencies` (one to three seconds). It parses every source
file under `packages/` and fails when a file imports a package that its `package.json` does
not declare. In the monorepo such an import still resolves through another package's
install, so only the published package (or a later lockfile change) breaks.

- Published files (`files` in `package.json`; `src/` counts as `dist/`) may import
  `dependencies`, `peerDependencies` and `optionalDependencies`.
- Tests (`*.test.js`, `test/`, `tests/`, `test-utils/`, `__mocks__/`), unpublished files,
  block e2e helpers (reachable from a package's `./e2e` export) and private packages may
  also import `devDependencies`. So do the servers' `lowdefy/` build scripts and the
  webpack-bundled `@lowdefy/nunjucks`, listed in `scripts/lib/findUndeclaredImports.mjs`.
- Tests import `vitest`, which every package with tests declares as a devDependency.

The check reads what is declared, not what resolves: in a pnpm workspace most undeclared
imports still resolve, so a resolver-based check (such as the ESLint import plugin the repo
no longer uses) misses them. Lint and format checks are in [Linting](./linting.md).

## MongoDB tests

`@lowdefy/connection-mongodb` runs against a real single-node replica set started by
`mongodb-memory-server-core`, which the package's vitest global setup
(`mongodbGlobalSetup.js`) starts once per run and hands to the tests as `MONGO_URL`. The root
`pnpm test` skips it, since it needs a `mongod` binary that the first run downloads. Run it
with:

```bash
pnpm test:mongodb
```

`pnpm test:mongodb` also runs `@lowdefy/api`'s `*.mongodb.test.js` suites
(`pnpm --filter=@lowdefy/api test:mongodb`, `vitest.mongodb.config.js`), which drive engine code
through a real BetterAuth instance and the MongoDB auth adapter, for example the tenant signup
mint under concurrent sessions. Name an api test `*.mongodb.test.js` when it needs a real
server; the plain `pnpm test` run ignores those files. It also runs `@lowdefy/test-utils`'s
`*.mongodb.test.js` suites (`pnpm --filter=@lowdefy/test-utils test:mongodb`,
`vitest.mongodb.config.js`, no global setup): the data sessions
(`src/dataSets/openDataSession.mongodb.test.js`, which start the data store's own mongod), the
data store's port, stop and replacement after its mongod dies (`getDataStore.mongodb.test.js`,
which kills that mongod), a test run's data store (`getRunDataStore.mongodb.test.js`: one mongod
for every join, the cache cap, the sweep by run, the store gone once its owner process has
exited, been killed or been interrupted, and a test file whose runner was killed) and a session
put back to its data set
(`reloadDataSession.mongodb.test.js`). And it runs `@lowdefy/server-dev`'s `*.mongodb.test.mjs` suites
(`pnpm --filter=@lowdefy/server-dev test:mongodb`): a data session read back through the journey
data cookie (`lib/docs/dataSets/readDataSession.mongodb.test.mjs`) and the data set journeys end
to end (`dataSetJourneys.chromium.mongodb.test.mjs`: real Chromium over a build of a fixture app
with tenant auth and a local module, with a database on the suite's MongoDB server standing in for
the developer's, auth collections included, snapshotted before and compared after; skipped without
a Chromium). To reproduce a race deterministically,
pause one session inside the real adapter (wrap `adapter.create` from `auth.$context`) and
run the other to completion before releasing it.

CI runs it on the complete path, before every release (see [CI](#ci)), and on a pull
request with the `run-mongodb-tests` label. Each vitest run
starts its own `mongod` on a free port, so worktrees can run it at the same time.

## Auth journeys

The tenant auth reference app (`apps/auth-reference-tenant`) carries config tests for the
real auth path: sign-up with email verification, sign-in refusals, sign-out, magic link,
invitations (including expired and cancelled ones), tenant isolation, organization
switching, member removal and a role change seen by an open page (`tests/journeys/*.yaml`,
all `user: none`). Run them with:

```bash
pnpm test:journeys:auth                      # builds first, like pnpm dev
pnpm test:journeys:auth --skip-build         # reuse the current build
pnpm test:journeys:auth --filter invitation  # journeys whose name matches
pnpm test:journeys:auth --app auth-reference # another app (default auth-reference-tenant)
```

The pinned-organization app (`apps/auth-reference`) carries the password reset journey. The
pinned invite-only app (`apps/auth-reference-b`, `--app auth-reference-b`) carries an
invitee accepting a pending invitation, and an invitee whose invitation the owner cancels
after they sign in; its `scripts/seed-journeys.mjs` writes the org owner and the invitations,
since nobody can sign up to an empty invite-only app.

`scripts/test-journeys-auth.mjs` starts a single-node memory replica set (fresh every run,
auth indexes provisioned, then seeded by the app's `scripts/seed-journeys.mjs` when it has
one), then this checkout's dev server (`scripts/dev.mjs`) with the
app's secrets, a pinned `BETTER_AUTH_URL`, the dev mail sink (`LOWDEFY_DEV_SMTP_PORT`) and
`INVITATION_EXPIRES_IN=60` (read by the app's build, so invitations expire after the
60 second minimum and the expiry journey can wait one out, about a minute of the run),
runs this checkout's `lowdefy test --url` against it, and stops everything. It uses four
consecutive free ports from `--port` (default 3200): app, internal, mail sink, MongoDB. The
dev server log goes to `apps/<app>/.lowdefy/journeys-dev-server.log`. It
needs no Docker MongoDB or Mailpit, only the shared MongoDB binaries and a Chromium.

An app outside the monorepo runs its own auth journeys against a checkout the same way:
`node scripts/dev.mjs --config-directory <app> --port <port> --no-open` for the server, and
`node packages/cli/dist/index.js test --journeys-directory <dir> --url <url>` for the run.
Keeping such journeys in their own directory (not `tests/journeys/`) keeps them out of the
app's everyday `lowdefy test`, which may run against a shared database.

CI does not run it; run it when changing auth, tenancy, the journey runner or the dev
server. It uses `_server/dev`, so run one at a time per worktree. To iterate on one journey, keep a dev server running with the same environment
and use `node packages/cli/dist/index.js test --config-directory apps/auth-reference-tenant
--url http://localhost:<port> --filter <name>`; a journey that signs up needs an empty
database, since signing up an existing address sends no email.

## Journey fixture app

`apps/journey-fixture` is a small app the journey runner's real-Chromium tests drive through
this checkout's dev server: the exercised path (pages, request counts, nested `CallApi`
endpoints), config mutants reaching the page, request, endpoint and detached routes, and
what later journey features assert. Its auth is strategies-only (no database, no login) and gates one
endpoint, so a journey can be refused by a real auth gate. Run it after `pnpm build`:

```bash
pnpm --filter=@lowdefy/server-dev test:fixture   # the runner, the observer, the grammar, mutants
pnpm --filter=lowdefy test:fixture                # `lowdefy journeys harden` and `lowdefy test` selections from the built CLI
```

Each vitest global setup (`test/journeyFixture/globalSetup.mjs` in either package) calls
`scripts/lib/startJourneyFixture.mjs`, which starts a memory replica set for the app's
`fixture_db` connection and `scripts/dev.mjs --skip-build --dev-directory
_server/dev-journey-fixture` with `CRON_SECRET` set, on three free ports from 3300
(`LOWDEFY_JOURNEY_FIXTURE_PORT` moves them), then runs one journey on every page so Vite's
first compile and each page's first build happen before any test. It never touches `_server/dev`, so it runs beside
`pnpm app:dev`; the two packages' suites share `_server/dev-journey-fixture`, so do not run them
at once in one worktree. With no Chromium every test skips.
The dev server log is `apps/journey-fixture/.lowdefy/fixture-dev-server.log`. CI runs it on
the complete path, before every release (see [CI](#ci)). Run it when
changing the journey runner, journey cookies or mutants. Which page, data set and test covers
which journey feature is listed under "Fixture app" in `code-docs/architecture/journeys.md`.

`lowdefy test` runs the journeys that need no browser, headless, and lists the rest with the
command that runs them (`--thorough` runs each journey headless when it can and in the browser when
it can't, and takes the journeys found to need a browser partway through there too; `--browser`
runs every journey in the browser; see "Where each journey runs" in
`code-docs/architecture/journeys.md`). It runs one browser journey at a time by default. `--concurrency <n>` (1 to 3, or
`LOWDEFY_JOURNEY_CONCURRENCY`; `concurrency` on `lowdefy_run_tests`) keeps up to n data-set
journeys in flight through `runJourneyPool`, and runs journeys with no data set, or marked
`serial: true`, alone after them. Headless runs always go one at a time. Every browser operation on
the machine shares three browser slots, so at 2 or more another session's screenshot or state
inspection can wait several journeys for a slot: in the large-app measurement with two runs at 2
each, 7 of 13 screenshots waited over 60 s. When changing the pool, run the fixture's suite with
`lowdefy test --url <fixture url> --browser --concurrency 2`, then `--concurrency 1`, and compare. See
"Running journeys side by side" in `code-docs/architecture/journeys.md`.

### Headless parity

The server-dev fixture suite also checks every journey it posts that `classifyJourney` calls
headless gives the same result headless (`test/journeyFixture/checkParity.mjs`): its global setup
builds the fixture into `_server/parity-journey-fixture`, and each check runs the journey with
`@lowdefy/journey-headless` on that build. A difference fails the test;
`LOWDEFY_JOURNEY_PARITY=report` records differences without failing, `=off` turns the check off.
Each check is recorded in `apps/journey-fixture/.lowdefy/parity/<pid>.jsonl` (same, browser-only,
browser-only at run time, needs a server host, mutant or different).
The block stand-ins have parity journeys of their own: `standInParity.test.mjs` runs each journey
in `apps/journey-fixture/tests/journeys/_parity/` (`popups.yaml` on the `popup_targets` page,
`grids.yaml` on `grid_targets`, `clickable_html.yaml` on `clickable_targets`) and fails unless it
ran headless and matched. Those pages append
every event they fire, with its payload, to state `log`, which the check compares, so a stand-in
that fires a wrong event, order or payload fails its journey. A journey that checks `log` expects
the `log` the browser gives, so a new journey's expectation comes from a browser run.

The headless runner's own suites run over production builds of the fixture, no browser needed:

```bash
pnpm --filter=@lowdefy/journey-headless test           # unit tests
pnpm --filter=@lowdefy/journey-headless test:fixture   # the runner over _server/test-utils-journey-fixture
```

Its fixture suite shares `_server/test-utils-journey-fixture` with `@lowdefy/test-utils`'
fixture suite and the CLI's `headless.test.mjs`, so do not run them at once in one worktree.

## Endpoint test harness

`@lowdefy/test-utils` (`packages/utils/test-utils`, described in
[utils/test-utils.md](./utils/test-utils.md)) opens a production build of an app in the
test's own process: the access table (`app.accessMatrix`, whose one caller is `lowdefy test`'s
access step), and sessions (`app.openSession`) that
run the app's built endpoints and page requests as a named user on an in-memory MongoDB. Its
tests are in three suites, all run after `pnpm build`:

```bash
pnpm --filter=@lowdefy/test-utils test           # unit tests, a few seconds, part of `pnpm test`
pnpm --filter=@lowdefy/test-utils test:fixture   # the same harness over real builds of three apps
pnpm --filter=@lowdefy/test-utils test:mongodb   # the data stores and data sessions, part of `pnpm test:mongodb`
```

| Suite          | Files                            | Needs                                                | Covers                                                                                                                                                                                                                                                         |
| -------------- | -------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test`         | `src/**/*.test.js`               | `pnpm build`; no app build, no install, no `mongod`  | the access table's outcomes, key order, 200 pages by 20 users, `openTestApp`'s refusals; what a session is made of that needs no database: answers, the wire payload, test secrets, stubs, pause gates, the fault sink, the run store's record; and `./assert` |
| `test:fixture` | `test/fixtureApps/**/*.test.mjs` | `pnpm build`, three app builds, installs, a `mongod` | the table over real build artifacts, a `server-e2e` install; sessions over real builds (`sessions.test.mjs`); and `node --test` over three files sharing one data store, ended, killed and interrupted (`runStore.test.mjs`)                                   |
| `test:mongodb` | `src/**/*.mongodb.test.js`       | `pnpm build`, a `mongod`; no app build               | the data sessions and both data stores (see [MongoDB tests](#mongodb-tests))                                                                                                                                                                                   |

**`test`** writes its own build. `test/writeTestBuild.mjs` writes a config directory and a
server directory to a temporary folder: `routes.json`, `api/*.json`, `auth.json`, `appMeta.json`
and `refMap.json` under `build/`, the data sets under `tests/data/`, and a `node_modules` that
links to `packages/servers/server/node_modules`, so `@lowdefy/api`, `helpers` and `errors` load
from this workspace's built packages as they would from a built server's install. A test names
only the auth config, routes, endpoints and users it is about. Add a test here when a hand-written
artifact can show the behaviour: a gate outcome, a refusal, an ordering.

**`test:fixture`** is kept out of `test`, and so out of the root `pnpm test`, because its global
setup (`test/fixtureApps/globalSetup.mjs`, named in `vitest.fixture.config.js`) builds three apps
once per run, one at a time, with `node scripts/build.mjs --skip-build --no-client-build`, each
into a server copy of its own, so `_server/prod` and `_server/dev` are left alone. A build
installs and takes about 10 seconds:

| App                          | Server copy                                | What the suite reads from it                       |
| ---------------------------- | ------------------------------------------ | -------------------------------------------------- |
| `apps/journey-fixture`       | `_server/test-utils-journey-fixture`       | public pages, an endpoint gated to a role          |
| `apps/auth-reference-tenant` | `_server/test-utils-auth-reference-tenant` | pages protected by default, a page gated to a role |
| `apps/auth-reference`        | `_server/test-utils-auth-reference`        | a required second factor and its enrolment page    |

Each app has a `tests/data/roles.yaml` data set whose users the access table tests check as. A
test that needs to change a build or its config copies both to a temporary directory with
`test/fixtureApps/copyFixtureApp.mjs`, which links the built server's `node_modules` instead of
copying it. The session suite needs things `apps/journey-fixture` does not have (a role-gated
endpoint that writes, a connection type that declares no `meta.dataSet`, an agent, an
`InternalApi` and an `async` endpoint): `test/fixtureApps/writeSessionFixtures.mjs` writes them
into such a copy's build, so the app, and the journey suites that count its pages and
endpoints, stay as they are. The copy's operator map is the app's, so a hand-written artifact
can use only operators the app already uses on the server. `--no-client-build` leaves out the Vite build, as `lowdefy build --no-client-build`
does: the harness reads only `build/` and the server's `node_modules`. Add a test here only when
it needs what a real build writes or a real install holds.

`test/fixtureApps/docsSamples.test.mjs` runs every code sample of the user docs page
(`packages/docs/testing/endpoint-tests.md`) on a copy of the `apps/journey-fixture` build, with the
script the page gives. The page uses that app's ids for this reason.
Run it after any edit to the page's samples, and after a change to the fixture app's endpoints,
`handoff`, `rails` or `ticket` pages, or its `explore` data set.

Run `test` for any change to the package. Run `test:fixture` as well when the change touches what
the harness reads from a build or how it loads the server's packages (`openTestApp`, the access
table, `importServerModule`, `loadSessionRuntime`), sessions and the context a call runs in
(`createCallContext`, `createSessionConnections`), the gate it asks (`createInjectedApiContext`
and `authorizeOutcome` in `@lowdefy/api`), what `@lowdefy/api` does with a call (`callEndpoint`,
`callRequest`, `runDetachedEndpoint`, the tenant wall), the build artifacts it reads
(`routes.json`, `api/*.json`, `auth.json`, `appMeta.json`, `refMap.json`, `build/plugins/`),
`scripts/build.mjs`, or the three apps' auth config and data sets. The three suites named `test:fixture` use different server copies, so
this one can run beside the journey fixture suites. CI runs it on the complete path, before every
release (see [CI](#ci)).

The package also holds the data session code the dev server runs journeys on, under
`src/dataSets/` (export `./dataSets`; see "Data sets" in `code-docs/architecture/journeys.md`).
Its unit tests run in the default `test`, with no built app and no `mongod`. Its
`*.mongodb.test.js` suites start a real `mongod`, so the default run leaves them out and
`pnpm --filter=@lowdefy/test-utils test:mongodb` runs them, as part of `pnpm test:mongodb` (see
[MongoDB tests](#mongodb-tests)). A change under `src/dataSets/` also needs
`@lowdefy/server-dev`'s tests and the journey `test:fixture` suites (`@lowdefy/server-dev`,
`lowdefy`), since the journey runner imports the built `dist/dataSets`.

### The data store of a test run

An app runs its endpoint tests with `node --test`, one process a test file. The files of a run
share one `mongod` (`getRunDataStore`), where the dev server has one per server process
(`getDataStore`):

- **Who starts it.** The first test process to open a session creates the run's record,
  `<tmpdir>/lowdefy-test-store-<uid>/data-store-<owner pid>.json`, with the `wx` flag, so one process
  wins, and starts the keeper (`dataStoreKeeperProcess.js`), detached and with no pipe to it.
  The keeper starts `mongod` with `startDataStoreReplSet`, the same replica set and
  `--wiredTigerCacheSizeGB 0.25` cap as the dev server's store, and writes its URI to the record.
- **How the rest join.** They find the record and wait for the URI. Each has its own client and
  its own databases, named `ld_p<pid>_<hex>_<n>`, or `ld_p<pid>t<threadId>_<hex>_<n>` from a
  worker thread. `sweepOrphanDatabases({ perRun: true })` drops this thread's orphans and the
  databases of test processes that have exited, never those of a file still running.
- **Files in worker threads.** A runner that runs test files in worker threads of one process
  (vitest's `pool: 'threads'`) gives them one owner pid, so they share a store, and each thread
  has its own session registry. The sweep therefore leaves every database of another thread of
  this process: a thread cannot tell whether another still runs. Those go once the process has
  exited, with the store or at the next sweep of another process.
- **How it exits.** The owner is the `node --test` runner (the parent of a process with
  `NODE_TEST_CONTEXT` set), or the process itself outside one. The keeper polls the owner's pid
  every 250 ms and stops `mongod`, removing its directory and the record, once the owner is
  gone: finished, interrupted or killed. A killed keeper's `mongod` is stopped by
  mongodb-memory-server's own helper.
- **It also exits when nobody uses it.** Every second the keeper counts the store's clients
  other than its own (`countStoreClients`, from `$currentOp`). A test file holds its client from
  its first session until it closes its test app or exits, so a count of 0 means no test process
  uses the store. After
  30 s with none, whatever the owner pid says, the keeper removes the record, so no new process
  joins, and stops `mongod` at the next poll with no client. A process that joined in between
  keeps the store up until it leaves. The next join starts a new store through the claim. This
  is what stops a store whose owner never exits: a file adopted by a subreaper before it loaded
  the harness names the subreaper as its owner. A store whose `mongod` stops answering is
  stopped too.
- **A dead record is replaced.** The next join replaces a record whose keeper is gone, and one
  whose URI does not answer although its keeper pid lives (the pid was reused, or the keeper is
  stopping): the join that cannot connect removes the record, if it still carries the same
  token, and claims a new one. Three dead stores in a row are thrown. A keeper whose record was
  removed or replaced this way (its `mongod` may only have been slow) lets it go as after an idle
  release: it serves the clients it has and stops once they have left.
- **A test file whose runner is gone owns its store.** A killed runner leaves its test files
  running under another parent (process 1, or a process that adopts orphans), which never
  exits. A file whose parent has changed since the harness loaded, or is process 1, is
  therefore its own owner (`pickRunOwnerPid`), and the store it starts stops when it does. So a
  run whose `node --test` is itself process 1, as a container's command, has a store per file.
  A file adopted before it loaded the harness cannot tell; the idle stop covers it.

A run therefore holds one `mongod` and one keeper however many files run at once, and none
after it. After any run that starts one, `pgrep -fl 'mongod-|mongod '` shows what is left; the
binary's name carries a version suffix. A killed runner leaves its test file processes to
finish on their own, as `node --test` does; their store is already gone, and one that opens a
session after that starts a store of its own, which stops with it.

Measured on 11 Nov 2026 (10 cores, 16 GB, Node 26, 20 files of 5 tests over
`apps/journey-fixture`): a test process peaks at about 263 MB resident (235 to 268), the run's
`mongod` at about 100 MB and the keeper at about 92 MB. One file alone takes 2.1 to 2.6 s.

| `--test-concurrency` | 20 files     | Test processes at once |
| -------------------- | ------------ | ---------------------- |
| 2                    | 12.3 s       | about 0.5 GB           |
| 4                    | 8.0 to 8.8 s | about 1.1 GB           |
| 8                    | 7.1 s        | about 2.1 GB           |
| Node's default (9)   | 6.9 s        | about 2.4 GB           |

The default the docs and the agent rules give an app is `--test-concurrency=4`: going from 4 to
Node's default of one process per core saves about a fifth of the time for more than twice the
memory, on a machine that usually also runs a dev server and an agent. `node --test` takes the
flag from the app's script; the harness cannot set it, since it runs inside the test processes.
A larger app's test processes are larger than the fixture's.

## An app from another repository

To run an app that lives in another repository (a production app, a modules-mongodb demo app) on this
checkout's packages, for example to try an unreleased branch, use the same scripts as
`pnpm app:dev`, from this checkout's root, with the app's config directory and a server
directory of its own:

```bash
pnpm build   # once; or leave out --skip-build and let the script build

# dev server
node scripts/dev.mjs --skip-build --no-open --port <free port> \
  --config-directory /path/to/repo/apps/my-app --dev-directory _server/dev-my-app

# production build, then serve it
node scripts/build.mjs --skip-build \
  --config-directory /path/to/repo/apps/my-app --server-directory _server/prod-my-app
node scripts/start.mjs --server-directory _server/prod-my-app --port <free port>
```

Wrap any of them in the app's secrets command when it has one, as its own scripts do, for
example `infisical run --env=local --path=/apps/my-app -- node scripts/dev.mjs ...`.

- **No overrides or copied servers.** The scripts copy `server-dev` (or `server`) into the
  `_server/` directory you name and link every `@lowdefy/*` package to this checkout, the
  app's `@lowdefy/*` plugins included, whatever versions the app pins.
- **The app's repository must be installed** (`pnpm install` there). Plugins in
  `lowdefy.yaml` with a `workspace:` version are linked from the app's pnpm workspace as they
  are, so they need their `node_modules` and a built `dist`. Other plugins install from npm
  into the server copy, with any peer they declare that the server does not depend on (the
  copy installs with `autoInstallPeers: false`).
- **Build scripts.** pnpm 11 fails an install on a dependency build script that is neither
  allowed nor ignored. The server copy's `pnpm-workspace.yaml` carries the build approvals
  (`allowBuilds`, `onlyBuiltDependencies`, `ignoredBuiltDependencies`) of the app's own
  `pnpm-workspace.yaml`, so approve a plugin's build script there.
- **Modules** with `file:` and `github:` sources resolve from the app's config directory, as
  under `lowdefy dev`.
- **Environment.** The dev server reads the app's `.env` and the shell environment. A
  production server reads only the environment, so set what the app's deploy sets (for
  example `BETTER_AUTH_URL` for an app with auth email links).
- **Several at once.** Each app needs its own `--dev-directory` or `--server-directory` and its
  own `--port`; the dev server picks a free internal Vite port. One config directory runs one
  dev server at a time (the server records itself in `<app>/.lowdefy/instance.json` and
  refuses a second), so to run a second copy of an app, or to keep the app's own checkout
  untouched, point the scripts at a separate git worktree of the app's repository.

## Build bench

`pnpm bench:build <app-dir>` builds an app with a baseline Lowdefy and with this checkout, and
says whether the build output is identical. It is the proof for a change that should not alter
build output. It needs the network and takes minutes, so it never runs in CI.

```bash
pnpm bench:build packages/docs                    # baseline: merge-base of HEAD and origin/develop
pnpm bench:build packages/docs --self-check       # build the baseline twice; must be identical
pnpm bench:build ../my-app --baseline v7.1.0      # any commit as baseline, any app folder
pnpm bench:build packages/docs --skip-build       # this checkout is already built
pnpm bench:build packages/docs --server e2e       # @lowdefy/server-e2e instead of the server
pnpm bench:build packages/docs --expect-added keyMap.json.gz   # allowed only in current
pnpm bench:build packages/docs --keymap           # key and ref ids by what they point at
```

| Exit code | Meaning                                         |
| --------- | ----------------------------------------------- |
| 0         | Identical                                       |
| 1         | Any difference                                  |
| 2         | A build (or the harness) failed; its log prints |

- **The large app.** `apps/build-bench` is the modules-mongodb demo app with its entity
  modules repeated in sets, sized like a large production app (a key map of about 300 MB).
  It is only ever built: `pnpm bench:build apps/build-bench`. Its README says how it is
  generated.
- **Baseline.** A detached worktree at `../lowdefy-bench-<sha7>`, installed and built on first
  use and reused after. One left half-built by an interrupted run is rebuilt. Runs that need
  the same baseline at once share it: one sets it up under a lock
  (`../lowdefy-bench-<sha7>.lock`, holding its pid) while the others wait, and a lock whose
  process has died is taken over.
- **Each side** prepares its server at `_server/bench/<app-slug>/<side>/workspace/server`
  with this checkout's `scripts/lib`, linked through `<side>/lowdefy` (a symlink to that
  side's checkout), then runs its own CLI: `lowdefy build --no-client-build`. The same layout
  for both sides keeps every relative path in the output equal. Logs land in
  `_server/bench/<app-slug>/logs/`.
- **Compared**: every file in the server's `build/`, its `package.json`, and the warnings and
  errors in the CLI log, sorted. Each side's server path is replaced with `<server>`; nothing
  else is normalised. `LOWDEFY_GIT_SHA` and the buildId are pinned; the rest of the
  environment passes through, so `LOWDEFY_ENVIRONMENT=local pnpm bench:build <dir>` works.
- **A self-check difference is a bug**, in the harness or the build, to fix at its source.
  Never skip a file.
- **Expected added files.** A file `--expect-added` names may exist in the current build only.
  A `.gz` among them must gunzip to the plain file beside it, except `keyMap.json.gz`, which
  holds the key map in columns: every key of `keyMap.json` must resolve from it to the same
  path, ref, line and ignored checks, read by this checkout's `@lowdefy/errors`.
- **Parts** (`scripts/lib/bench/`): `buildSide` runs one side's CLI build on a prepared server
  and can run repeatedly; `compareBuilds` takes `comparers`, a map from a server-relative file
  (`build/keyMap.json`) to a comparer used in place of the byte comparison, and
  `defaultComparer` for every other file.

**Key and ref ids by meaning.** A change that reshapes `keyMap.json` or renumbers key or ref
ids on purpose proves itself with `pnpm bench:build <app-dir> --keymap`. Ids are compared by
what they point at, not by value, each side's maps read with that side's own
`resolveConfigLocation` (from its `packages/utils/errors/dist`):

- Every JSON artifact is compared with each `~k` replaced by its source file, line and config
  path, and each `~r` by its ref's file, line and parent chain. A file whose bytes match is
  never decoded.
- `keyMap.json` must describe the same locations, as many times each, whatever the ids:
  a report lists the locations only one side has.
- `refMap.json` must describe the same refs (file, line, original definition and parent
  chain) the same way.

So a build that numbers the same config differently (ids shifted by an earlier change, or a
new id scheme) is identical, and a node that moved line or file is a difference in both the
artifact holding it and `keyMap.json`. Every other file stays byte-identical.

`pnpm bench:keymap <old> <new>` checks two key maps by id instead, for a change that keeps the
ids and only reshapes the entries: every id must be on both sides and resolve to the same
location. It reads two build folders (each holding `keyMap.json` and `refMap.json`) or two
fixture `snapshot.json` files; `--old-errors <dist>` and `--new-errors <dist>` pick the
readers, by default the baseline worktree's and this checkout's. It exits 0 when the maps say
the same, 1 when they differ, and reports the counts and the first 20 differences. A million
keys take seconds.

### Bench report

After the comparison the harness measures both sides and prints a markdown report, ready to
paste into a pull request: the output verdict first, then sizes, timing and the top of the
profile. The report (`report.md`), `report.json`, the probe lines, logs and every
`.cpuprofile` land in `_server/bench/<app-slug>/<timestamp>/`.

```bash
pnpm bench:build packages/docs --runs 3       # timed runs per side (default 5)
pnpm bench:build packages/docs --no-compare   # measure only
pnpm bench:build packages/docs --no-time      # skip the timed runs
pnpm bench:build packages/docs --no-profile   # skip the CPU profile runs
```

- **Probe.** Every Node process of a measured build loads `scripts/lib/bench/probe.mjs`
  through `NODE_OPTIONS=--import`, beside the buildId pin, and appends one JSON line at exit:
  argv, pid, start and end time, exit code, `maxRSS` and user and system CPU time. Neither side's code changes. A
  config pass is a process running the server's `lowdefy/build.mjs`; the pass count comes
  from these lines, never from the CLI log. The total runs from the first process's start to
  the last one's end (the CLI's own span, installs included).
- **Timing.** One warm-up build per side, discarded, then `--runs` builds per side,
  alternating, so machine load falls on both sides alike. Each row is the median with its
  min and max: config pass wall time (summed when there are two), the config pass's CPU time
  (user + system, summed the same way), the whole `lowdefy build`, and the config pass's peak
  memory. Other builds on the machine add noise; when the docs medians of two unchanged sides
  differ by more than 10%, run again later. CPU time leaves out the time the config pass
  waited for a core, so on a shared machine it is the number to judge a small change by. It
  still counts slower running: on Apple silicon a pass that other load pushes onto efficiency
  cores shows more CPU time too, so compare the ranges and run again while they overlap.
- **Profile.** One more build per side with `--cpu-prof`. The config passes' main-thread
  profiles are summarised by self time: per npm package (the nearest `package.json` with a
  name, so linked `@lowdefy/*` packages are named too; node's own modules as `(node)`, V8
  built-ins as `(native)`), per `@lowdefy/build` file (top 20), and `(garbage collector)`,
  `(program)` and `(idle)`, each in seconds and as a share of the profiled passes.
- **Sizes.** `build/keyMap.json`, `build/refMap.json` and the whole `build/` folder.
- **In a pull request**, paste `report.md` for each app the change was measured on, and say
  when the run shared the machine with other builds. Never name a client app.
- **It cannot show the second config pass.** The linked `@lowdefy/build` finds every default
  plugin in the monorepo's install, so no plugin is pending and both sides run one pass,
  where a published `@lowdefy/build` runs two. The report counts passes and claims no saving
  from fewer of them.

## Ports

Port 3000 is the default for a developer's own dev server; tests and agents never bind it.

- Unit tests that need a socket listen on port `0` or use `findAvailablePort` from
  `@lowdefy/node-utils`.
- A dev app for manual or agent checks: `pnpm app:dev --no-open --port <free port>`.
- A production build of any app (per-page plugin chunks, preloads and cache headers only
  exist there): `node scripts/build.mjs --skip-build --config-directory <app>`, then
  `node scripts/start.mjs --port <free port>`. It builds into the worktree's `_server/prod`;
  `--server-directory` on both names another.
  Load pages cold (a fresh browser page per URL) as well as by navigation: a type missing
  from a page's chunk only fails on a cold load.
- Block e2e (`pnpm --filter=@lowdefy/blocks-basic e2e`) builds and starts the app from
  `e2e/app` on the package's port (3001–3015, one per package). Set `LOWDEFY_E2E_PORT` to
  run the same package from two worktrees at once. An already running server is reused only
  when `LOWDEFY_E2E_REUSE_SERVER=true`, so a run never tests another checkout's server by
  accident.
- Servers exit with their owner. `lowdefy start|dev|test`, `scripts/start.mjs` and
  `scripts/dev.mjs` hold their server's stdin, so a killed CLI or script takes its server
  with it. Playwright configs from `@lowdefy/e2e-utils` and `@lowdefy/block-dev-e2e` set
  `LOWDEFY_EXIT_WITH_PID` to the runner's pid, so a killed or timed-out run leaves nothing
  behind either. A harness that starts a server any other way uses `startServer` from
  `@lowdefy/e2e-utils/startServer`, or passes `--exit-with-pid <its pid>` to `lowdefy start`.
  `@lowdefy/e2e-utils` configs also reuse a running server only with
  `LOWDEFY_E2E_REUSE_SERVER=true`, and take `LOWDEFY_E2E_PORT`.

## Block e2e server

Each package's e2e run builds and serves its app from its own copy of the production
server, `_server/e2e/<package>` (for example `_server/e2e/blocks-basic`). The Playwright
config from `@lowdefy/block-dev-e2e` runs three commands:

1. `scripts/prepare-e2e-server.mjs` copies `packages/servers/server` there, links the
   `@lowdefy/*` packages to the monorepo and writes an isolated pnpm workspace (the same
   `scripts/lib` helpers as `pnpm app:build`).
2. `lowdefy build --server-directory _server/e2e/<package>` from `packages/cli/dist`
   installs, runs the Lowdefy build and the client build in the copy.
3. `lowdefy start` serves the copy on the package's port.

So an e2e run leaves `git status` clean (it never writes the server's `package.json` or the
root `pnpm-lock.yaml`), and different packages can run their e2e suites at the same time in
one worktree. The same package can't run twice at once in one worktree, since both runs
would share its copy. `pnpm e2e` still runs the suites one after another.

The copy keeps its `node_modules` and lockfile between runs, and the CLI installs again only
when the copy's `package.json` changes, so a repeat run spends its time on the builds.
Delete `_server/e2e/<package>` to force a fresh install. `packages/cli/dist` and the linked
packages' `dist` must be built first (`pnpm build`).

CI runs block e2e on the complete path, before every release (see [CI](#ci)), and on a pull
request with the `run-block-e2e` label; it runs each package's suite in its own job.

## Enrichment tables e2e

The enrichment tables reference app (`packages/plugins/blocks/blocks-table/e2e/enrichment/app`,
design `code-docs/plans/enrichment-tables.md`) has a suite of its own, apart from the block
suite, since it needs a MongoDB replica set (change streams), mock services and `CRON_SECRET`:

```bash
LOWDEFY_E2E_PORT=3197 pnpm --filter=@lowdefy/blocks-table e2e:enrichment
```

The Playwright config (`e2e/enrichment/playwright.config.js`, ports in `settings.js`) starts,
before the app:

- the mock services (`mocks/mockServices.mjs`) on `LOWDEFY_E2E_MOCK_PORT` (default app port
  plus one): the company and email APIs the providers call, the Anthropic Messages API and
  treg (`/treg/call/…`: routed email find with `X-Treg-Cost-Micro`, `Idempotency-Key` replays,
  a 402, a 503 with `retry_after`, an async task), with a call log, latency settings and fixed
  answers per domain (404, 500, 400, one 429);
- a fresh single-node replica set from the shared binaries (`scripts/e2e-mongodb.mjs`) on
  `LOWDEFY_E2E_MONGODB_PORT` (default 27197), unless `LOWDEFY_SECRET_ENRICHMENT_MONGODB_URI`
  points at one.

It builds into `_server/e2e/blocks-table-enrichment` and runs the specs one at a time, since
they share the database. The API specs call endpoints over `/api/endpoints/<id>` and run the
worker as a cron tick (`/api/cron/enrichment_worker`); the page spec drives the Table. The
app's `api/test/` endpoints (seed, read cells, set a cell) exist for the specs only: each starts
with `api/test/e2e_guard.yaml`, which refuses the call unless `LOWDEFY_SECRET_ENRICHMENT_E2E_SECRET`
(set by the Playwright config) is set and the payload's `e2eSecret` matches it; the specs call
them through `callTestEndpoint`. They are marked "E2E ONLY, DO NOT COPY".

On teardown Playwright stops the app first, with a SIGTERM it waits for (suites with services),
then the replica set; mongod runs in a process group of its own, so the script stops it cleanly.
CI runs the suite in the block e2e workflow (`test-block-e2e.yml`, job `enrichment`, on the
`run-block-e2e` label and on the complete path), with the mongod binaries cached and
downloaded before the run.

## CI

CI does not test pull requests or working-branch pushes by default. Whoever changes the code
(an agent or a developer) runs the tests the change needs before pushing and lists them in the
pull request (see [Before pushing](#before-pushing)). Tests run in CI on demand and before every
release, all routed from `.github/workflows/ci.yml` and `release.yaml`:

| When                                                                       | Runs                                                        |
| -------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `ci` label on a pull request, and every push after                         | fast path                                                   |
| `ci-full` label on a pull request (re-add to re-run)                       | complete path, once                                         |
| a pull request into `main` other than "Publish new release", on every push | complete path                                               |
| the publish push to `main`: `release.yaml`, first                          | complete path                                               |
| Actions tab, `CI`, "Run workflow" (`full` unticked)                        | fast path on every package                                  |
| Actions tab, `CI`, "Run workflow" (`full` ticked)                          | complete path                                               |
| `run-mongodb-tests` / `run-block-e2e` label                                | that suite alone (`test-mongodb.yml`, `test-block-e2e.yml`) |

The labels are a click in the pull request's sidebar. GitHub offers "Run workflow" only for a
workflow on the default branch (`main`); `gh workflow run ci.yml --ref <branch> -f full=true`
runs it on any branch once `ci.yml` is there.

**Fast path** (`.github/workflows/test-fast.yml`): one job on ubuntu with Node 26.

1. `scripts/ci-scope.mjs` diffs the pull request against its base branch (the first parent
   of its merge commit). A changed file outside `packages/` (the lockfile, the root
   `package.json`, `turbo.json`, `pnpm-workspace.yaml`, `.github/`, `scripts/`, shared swc or
   eslint config, `apps/`) tests every package; otherwise only the packages turbo's
   `...[<base>]` filter picks, the changed packages and their dependents. Files under
   `code-docs/`, `.changeset/`, `.claude/`, root markdown and `CHANGELOG.md` or `README.md`
   files never widen the scope. `@lowdefy/docs` always runs, since its docs-content staleness
   test hashes files from packages it does not depend on. A run from the Actions tab has no
   base and tests every package.
2. `turbo run build` builds every package except the website, restoring unchanged ones from
   the turbo cache (`.turbo/cache`, kept between runs of the pull request with
   `actions/cache`).
3. The dependency check (`pnpm test:dependencies`) always runs.
4. `turbo run test` runs the tests of the scoped packages (never `connection-mongodb`).
5. `@lowdefy/website` builds only when the change touches it or tests every package.

A new push to a pull request cancels its run in progress.

**Complete path** (`.github/workflows/test-complete.yml`): the unit tests (`pnpm build`, the
dependency check and every package's tests, not stopping at the first failing package) on
ubuntu with Node 26 (Lowdefy servers are deployed on Linux, so CI runs no Windows
jobs), split over three runners by `scripts/ci-test-shard.mjs`; `pnpm test:mongodb`
(`test-mongodb.yml`); the journey fixture suites (`test:fixture` in `@lowdefy/server-dev` and
`lowdefy`, which must pass tests, not skip them for want of Chromium) and the endpoint test
harness's fixture suite (`test:fixture` in `@lowdefy/test-utils`), each on a runner of its own
with the `@lowdefy/server-dev` suite split over three by vitest's `--shard`; and every block e2e
suite (`test-block-e2e.yml`). No coverage is collected: jest's coverage and its Codecov upload
were dropped with the move to vitest.

When `CI` is set, the block e2e suites (Playwright `retries`) and the three `test:fixture` suites (vitest
`retry`) run a failed test up to two more times, so one test timing out on a slow runner does
not fail the run. Locally a test runs once.

A release runs the complete path twice: on the Release pull request from `develop` into `main`
(every push), and on the publish push. `release.yaml` decides from the pushed commit's
`.changeset/` folder what a push to `main` does:

- **Pending changesets** (the Release merge from `develop`): the `version` job opens or updates
  the "Publish new release" pull request. No tests run; the Release pull request ran them on
  the same code. That pull request (`changeset-release/main`) skips them too, since it only
  bumps versions and changelogs.
- **No pending changesets** (normally the merge of "Publish new release"): the `test` job runs
  the complete path, and the `publish` job publishes to npm, tags and drafts the GitHub release
  only when it passes. Any other push to `main` without changesets, such as a hotfix, takes this
  path too; the idempotent publish steps find everything already released. Empty changesets
  (`changeset --empty`) do not count as pending, matching the changesets action.

[Releasing](./releasing.md) covers the version and publish jobs step by step.

## Before pushing

CI does not run on its own, so run what the change needs before you push, and list the
commands in the pull request body:

| Change touches                                  | Run                                                                                                                                 |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| any package                                     | `pnpm build` (more than one package), then each changed package's tests and its dependents' (`pnpm --filter=...<package> test`)     |
| several packages, root config, the lockfile     | `pnpm test` (the dependency check and every package)                                                                                |
| `connection-mongodb`, tenancy, auth adapters    | `pnpm test:mongodb`                                                                                                                 |
| `test-utils/src/dataSets` (data sessions)       | `pnpm test:mongodb`, `@lowdefy/server-dev`'s tests, the journey `test:fixture` suites and `@lowdefy/test-utils`'s `test:fixture`    |
| the journey runner, journey cookies or mutants  | the journey `test:fixture` suites (`@lowdefy/server-dev`, `lowdefy`)                                                                |
| `test-utils`, the gate, the build it reads      | `pnpm --filter=@lowdefy/test-utils test`, and its `test:fixture` (see [Endpoint test harness](#endpoint-test-harness))              |
| the endpoint tests docs page's code samples     | `pnpm --filter=@lowdefy/test-utils test:fixture docsSamples`, then `pnpm docs:content` and `pnpm --filter=@lowdefy/docs test`       |
| the config tests docs page's page-less journeys | `pnpm --filter=@lowdefy/journey-headless test:fixture docsSamples`, then `pnpm docs:content` and `pnpm --filter=@lowdefy/docs test` |
| blocks, `block-utils`, the engine               | that package's `e2e` (`pnpm --filter=<package> e2e`)                                                                                |
| any JavaScript file                             | `pnpm exec eslint <changed files>` and `pnpm format:check` ([Linting](./linting.md))                                                |

The developer may add the `ci` or `ci-full` label to run them again in CI.

These runs are for whoever pushes the branch. When several agents build one change in their
own worktrees and another agent merges their branches, a builder that does not push runs only
the test files for what it changed (`pnpm --filter=<package> test <file>`), once its change is
complete, not after each edit. The agent that merges runs `pnpm build` and the rows of the table above
that the merged change touches once, after the last merge, and sends each failure back to the builder whose change caused it.
Builders share one machine, so a package suite that each builder runs after every edit queues
behind the others' and multiplies the wait.

## Dev server and hub

- The dev hub (`lowdefy hub`, `lowdefy mcp`) keeps state in `~/.lowdefy`. Point
  `LOWDEFY_HOME` at a temporary directory in tests so they never touch the real hub.
- A running dev server records itself in `<app>/.lowdefy/instance.json`; tests that start
  one should stop it and remove the file.
- server-dev's watchers use chokidar 6, which watches with `fs.watch` (recursive on macOS). On
  macOS, Node restarts its one FSEvents stream whenever a watch handle is added or closed, and a
  write made during the restart is never reported. chokidar 6 shares a directory's handle
  between watchers, but a watcher of a new directory still adds one, and so does a single file
  watched in a directory nothing watched yet: chokidar 6 watches a file through its directory,
  where chokidar 4 gave each file a kqueue handle of its own that no restart touched. Watcher
  tests call `flushFsEvents()` (`test-utils/`) after a watcher is ready and before the first
  edit, or repeat the edit until it is seen; without it they miss writes, most often on a busy
  machine. A file added to a running watcher has no ready to wait for, so a test waits until it
  is listed as watched and repeats the edit.
- Hub tests pass a port range of their own (`portRange` to `createHub`, `range` to
  `allocatePorts`), away from the real hub's 4100–4999, which hubs started by agents in other
  worktrees bind.

## Block tests

Block unit tests are disabled. Cover block behaviour with e2e specs
(`src/blocks/<Block>/tests/*.e2e.spec.js`) instead.
