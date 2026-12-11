# @lowdefy/test-utils

## 8.1.1

### Patch Changes

- Updated dependencies [b59a737]
  - @lowdefy/node-utils@8.1.1
  - @lowdefy/errors@8.1.1
  - @lowdefy/helpers@8.1.1

## 8.1.0

### Patch Changes

- dc060c7: fix(server-dev): Agent run tools run on a data set without the write opt-in, and no longer treat HTTP and mail requests as read-only

  `lowdefy_run_endpoint` refused every call unless `cli.agentTools.allowWriteRequests` was set, even a call on a data set, which runs on its own throwaway database with outside services recorded rather than called. A run on a data set (`data`) now needs no opt-in, for `lowdefy_run_endpoint` and `lowdefy_run_request` alike.

  An agent no longer reaches its real model provider or MCP servers under a data set. Its requests were already recorded, but building the agent's model client or MCP config went straight to the service, so a routine with a `CallAgent` step made real LLM and MCP calls on a data set, in a journey or through `lowdefy_run_endpoint`. Building one from an outside-service connection now fails with an error naming the connection type and data set.

  `lowdefy_run_request` treated any request type declaring `checkWrite: false` as read-only. HTTP calls, mail sends and other requests to outside services declare that too, because their connection has no write switch to check, so an agent could send real requests without any opt-in. A request now counts as read-only only when it declares `checkRead: true` and not `checkWrite: true`, the rule the API already uses for read-only sessions. Other requests run on a data set or with the opt-in.

- @lowdefy/errors@8.1.0
  - @lowdefy/helpers@8.1.0
  - @lowdefy/node-utils@8.1.0

## 8.0.0

### Minor Changes

- 2c3c99f: Headless journeys: `lowdefy test --headless --build` runs the journeys that need no browser in Node, on the app's production build, for CI.

  - A journey's steps decide whether it needs a browser: blocks targeted by `blockId` and checks on state, visibility, calls, errors, URLs, status codes and the database run headless; `text`, `title` and `effect` checks, screenshots, emails and page-text targets need a browser. A headless run lists every other journey as `BROWSER-ONLY`, with the step that needs a browser, and neither passes nor fails it.
  - The page's own event chains run on the client engine, with the build's client plugins and no rendering, and its requests and endpoint calls run in the same process on the journey's data set and user, with the payloads the page's config builds. A missing or stale build is refused.
  - Journeys gain `call` and `request` steps that call an endpoint or a page request directly, as the journey's user or another data set user, `expect: { status }`, `expect: { db }` (what the data set's database holds), and `payload` and `response` on `expect: { calls }`. A journey of only calls needs no `pageId`, so negative endpoint tests are journeys too.
  - New package `@lowdefy/journey-headless`: the headless runner and its production build host.
  - Lint rule L8 names journeys that need a browser only because a target reads the page on a block it already names by `blockId`.
  - `lowdefy journeys harden --headless` runs each journey that needs no browser, and its mutant runs, headless on the dev server, and the rest in the browser.
  - `lowdefy journeys variants` replays a headless journey's variants headless, and writes page-less forms: a `role` variant that requests the page's requests as a refused user and expects `403`, and a `tenant` variant that sends the page's writes as another organization's user and checks the named rows are unchanged. No `role` refused variant is written when the app keeps an access table snapshot.
  - The phone shell's step runner moves to `@lowdefy/client-core`. A step no longer waits on its event, only on the capped settle, so a long debounce does not hold it, and `select` on a checkbox group ticks the option.
  - The dev server runs headless journeys too, with no build: `lowdefy test --headless`.
  - `lowdefy agent-setup` rules: logic, permissions and writes are checked with headless journeys ending in `expect: { db }`, and negative cases with page-less journeys; endpoint tests keep what YAML cannot say.

- e101c64: feat(journey-headless): A journey call can run as the system bound to an organization

  A journey `call` made `as: system` ran the endpoint bound to no organization, so an `InternalApi` endpoint that runs per organization, as a scheduled run's `CallApi` with `organization` reaches it, could not run in a journey. A production app's journeys for such endpoints could only reach them nested through a public endpoint.

  - `as: { system: { organization, caller } }` binds the call to an organization and a stand-in caller. The endpoint gets exactly what a `CallApi` with `organization` and `caller` gives its target: the tenant wall filters and stamps with the organization, and `_user` is `{ id, name, organization_id, system: true }`. `caller` is optional, as on `CallApi`; without it `_user` is null. Both forms run headless only, on a build and on the dev server.
  - The call goes through the same system principal a detached call from such a `CallApi` carries, so a journey and production give the endpoint one binding.
  - When a call `as: system` bound to no organization is refused or its routine fails, the failing step (`expect.status`, `expect.error`, or the server error its routine raised) says how to name the organization.
  - Endpoint tests take the same binding: `session.system({ organization, caller }).call(endpointId, payload)`.
  - An inline user object still can not carry `system`. A journey whose `user` carries it is now refused before it runs, by `lowdefy test` and by the dev server's journey routes, where it used to fail inside the run.

- a532a2a: feat(connection-mongodb): Read and write MongoDB Decimal128 values exactly

  The new `_decimal` operator writes a decimal in a MongoDB request: `_decimal: '19.99'`. MongoDB stores or compares a real Decimal128 anywhere in a request (a document, a filter, an update or a pipeline), so `$sum`, `$inc` and `$add` are exact: `0.1` plus `0.2` is `0.3`. A decimal read from MongoDB reaches the request response, a routine's `_step` and the page as the marker `{ '~dec': '19.99' }`, the way an ObjectId reaches them as `{ _oid: '<hex>' }`. The marker can be sent back unchanged, or passed through `_decimal`.

  The value is always a string and never passes through a JavaScript number. A number given to `_decimal` (`_decimal: 19.99` unquoted in YAML) fails with an error that says to quote it, instead of returning a rounded value. The connection's change log and the walled client that plugins use keep decimals too, and a journey data set fixture can seed one with `{ '~dec': '12.50' }`. A journey's `expect: { db }` reads a stored decimal as `{ '~dec': '0.30' }` as well, and its `match` takes the fixture markers (`{ '~dec' }`, `{ _oid }` and `{ '~d' }`), so it can find a document by an exact decimal, an ObjectId or a date.

  **Breaking:** if your app already reads Decimal128 fields, they used to arrive as `{ $numberDecimal: '19.99' }`, a form that could not be written back. They now arrive as `{ '~dec': '19.99' }`: change any `$numberDecimal` you read in config to `~dec`.

- c33b4d3: feat(server-dev): Data-set journeys redirect plugin types that hold several databases

  A plugin connection type that holds several database addresses, such as one main database and one per client, can now run under a data-set journey. It declares the properties that hold them:

  ```js
  meta: {
    dataSet: {
      redirect: ['mainMongoDBUri', 'databases.*'];
    }
  }
  ```

  Under a data set each address at those paths (a `*` segment matches every key of a map) that is a `_secret` or a literal URI is replaced with the run's URI, naming in its path the run's database for that address's own secret, so `client.db()` with no name lands in it and different secrets read different run databases. An address computed by another operator refuses with a message that names its property. The step rails treat the declaration as they treat `redirect`, in the browser and headless.

  Data sets can key `fixtures`, `generate` and `indexes` by `<collection>@<SECRET_NAME>`, such as `jobs@MONGODB_URI_CLIENT_A`, to load a collection into the database a secret's URI names, for types that have no `MongoDBCollection` connection per collection. A secret no connection reads its database from is refused before the journey runs.

  A journey's `expect: { db }` with no `connectionId` still reads the one database the app's `MongoDBCollection` connections write to: the databases such a type adds do not count, since `expect.db` cannot name them.

- e743c66: feat(cli): `lowdefy test` runs journeys headless by default; browser journeys only when asked

  **Breaking (v8):** a plain `lowdefy test`, and `lowdefy_run_tests` with no mode, now run only the journeys that need no browser. A journey that needs a browser is listed `BROWSER-ONLY` and not run. CI that relied on a bare `lowdefy test` running browser journeys must pass `--thorough`. So it can't go green without them by accident, a run in CI (the `CI` variable set, as GitHub Actions and GitLab set it) given none of `--headless`, `--thorough` and `--browser` exits 1 when it skips a browser journey, naming the count and both ways out.

  - `--thorough` runs each journey headless when it can and in the browser when it can't, and runs a journey found to need a browser partway through in the browser too, from step 1. The mixed run without `--thorough` is gone.
  - `--browser` is unchanged. `--headless` is the default spelled out and still accepted. Two of `--browser`, `--thorough` and `--headless` are refused. `--build` no longer needs `--headless`; `--build` with `--thorough` or `--browser` is refused.
  - After the summary, a run that left journeys browser-only names each with its file and the step that needs a browser, and prints `lowdefy test --thorough <files>`, with `--config-directory` when the app is not the working directory (on `lowdefy_run_tests`, the call with `thorough: true` and `paths`). The exit code stays 0, except in CI as below.
  - A journey `.lowdefy/test/headless-run.json` records as browser-only, for the same journey and build, is listed without being run up to its browser step again (`found by an earlier run, not run again`). `--thorough` sends it straight to the browser. On the dev server the record keys on the server's build and the app's config files, so an edit to any config file runs it again; on `--build` it keys on the build's `buildId`, so each new `lowdefy build` runs it again.
  - In CI, a run given no mode flag that left a journey browser-only exits 1: pass `--thorough` to run the browser journeys, or `--headless` to say on purpose that they don't run there. `--build` with no mode flag counts as a plain run, so CI on the production build runs `lowdefy test --headless --build`, which is unchanged. `CI` set to `false` or `0` counts as unset. A journey with a hold, release or call as system step, which no run takes to the browser, doesn't count. Outside CI nothing changes, and `lowdefy_run_tests` never applies it.
  - A typed `--concurrency` (or `concurrency` on `lowdefy_run_tests`) is refused on a headless run: pass `--thorough` or `--browser` with it.
  - A plain `lowdefy test` runs nothing in a browser, so it records no `journey` traces; `--thorough` records the journeys it ran there and `--browser` the whole suite.
  - On a `--thorough` run each result line ends with where the journey ran, `[headless]` or `[browser]`, and the run prints one summary. The browser part takes the journey run slots and `--concurrency`; headless journeys go one at a time.
  - A headless run on the dev server takes its worktree's journey run slot, so two runs in one app folder no longer share a server the first one stops. It takes no machine-wide slot, so it never waits behind browser runs in other worktrees.
  - `lowdefy_run_tests` follows the same default and takes `browser` and `thorough` beside `headless`.
  - `headless-run.json` entries carry `hash` and `configHashes`, the journey and build they were taken on. A run of some journeys keeps the records of the others.
  - `openTestApp` returns the build's `buildId`.
  - The agent rules, journey skills, `lowdefy_run_tests` and `lowdefy_run_journey` tool text say to run journeys headless and to use `--thorough` or `--browser` only when a person asks, or when the change is something only a browser shows.

- cd30edb: feat(test-utils): New package with a table of who can reach which page and endpoint

  `@lowdefy/test-utils` opens a built app in a Node test, in the test's own process. This first release gives the access table: `app.accessMatrix({ data })` asks the authorization gate about every page and every endpoint of the build, as each user of a `tests/data` data set and as a signed out caller, and returns `allow`, `deny` or `enrol_required` for each. It starts no server, browser or database, and answers hundreds of pages by tens of users in milliseconds. `lowdefy test` uses it to compare the build with an app's committed `tests/access.yaml` (`lowdefy test --access`), so an app checks access in one place and reviews any change to it as a diff.

  Build first with `lowdefy build --no-client-build`, and run the tests from the app's config directory. `openTestApp({ configDirectory, serverDirectory })` names an app or a built server somewhere else; the server defaults to `<configDirectory>/.lowdefy/server`.

  - `openTestApp` refuses a missing build, a build of another Lowdefy version than its own, and a build older than a config file it read, each naming the command to run. The last check is best effort: it compares the config files the build listed and does not see a changed plugin, environment value or ref resolver input.
  - An `InternalApi` endpoint answers `deny` for every caller, since no caller can call one.
  - A data set user is asked to enrol a second factor only when it carries `two_factor_enrolled: false`.

- 92aac37: refactor(test-utils, server-dev): Journey data sessions live in `@lowdefy/test-utils/dataSets`

  The code that runs a journey on a data set moves from the dev server into a new `./dataSets` export of `@lowdefy/test-utils`: the in-memory MongoDB data store, data sessions, the `tests/data` reader and loaders, and the gate that decides what each connection does under a session (MongoDB redirected to the session database, outside services recorded and never called, undeclared types refused). The dev server imports it from there, so journeys and the coming endpoint tests load data and gate connections with one implementation.

  Nothing changes for an app or its journeys. The dev server still starts and owns the data store, in its own process, and now depends on `@lowdefy/test-utils`, which carries `mongodb-memory-server-core` in its place.

- 9feb6d5: feat(test-utils): Endpoint test sessions

  A test can now run an app's built endpoints and page requests in its own process, as a named user, on an in-memory MongoDB, and read the database back. It needs a build and no server, browser or port.

  ```js
  import assert from 'node:assert/strict';
  import { after, before, beforeEach, test } from 'node:test';
  import { openTestApp } from '@lowdefy/test-utils';

  const app = await openTestApp();
  let session;
  before(async () => {
    session = await app.openSession({ data: 'billing' });
  });
  beforeEach(() => session.reset());
  after(() => app.close());

  test('finance approves a run', async () => {
    const answer = await session.as('finance').call('billing-run-approve', { id: 'BR-1' });
    assert.equal(answer.status, 200);
    assert.equal(answer.error, null);
    const run = await session.collection('billing-runs').findOne({ _id: 'BR-1' });
    assert.equal(run.stage, 'approved');
  });
  ```

  Run it with `lowdefy build --no-client-build && node --test --test-concurrency=4 'tests/endpoints/**/*.test.mjs'`.

  - `app.openSession({ data })` opens fresh databases, loaded with a `tests/data` data set, the files journeys use. `session.reset()` puts them back between tests.
  - `session.as(user)` takes a data set user's name, a user object or `none`, and gives `call(endpointId, payload)`, `request(pageId, requestId, payload)` and `page(path)`. `session.system().call(endpointId, payload)` runs an endpoint as a cron or detached system run does, `InternalApi` endpoints included.
  - `call` and `request` answer `{ status, success, response, error, body, faults }`: the HTTP status a server would give, the answer as the client reads it, the JSON body, and the faults a server would log, each with its message and config location. Payloads and answers pass through the serializer and JSON, as over the wire. The app runs in production mode, so a fault's message is in `faults`, not in `error`.
  - Connections follow what their type declares, as under a journey: MongoDB reads and writes the session's databases, a request to an outside service is recorded in `session.sunk` and answers `null`, and a type that declares nothing is refused. `session.stub(connectionType, requestType, fn)` answers a request type instead; on an undeclared type it lets only that request type through.
  - Real secrets are never read: `LOWDEFY_SECRET_*` and `CRON_SECRET` are removed from the test process's environment when the app opens, and every secret the build names gets the value `test-secret-<NAME>`, which `openTestApp({ secrets })` replaces by name. Agents are not loaded, so an agent call fails, and a `detached: true` `CallApi` fails for want of `CRON_SECRET`.
  - `session.collection(connectionId)` and `session.seed(connectionId, docs)` reach a connection's collection through the MongoDB driver. `session.pauseBefore(stepId)` holds a routine before a request step, for a test of two calls that race, and `session.settled()` waits for `async: true` work.
  - One `mongod` serves every test file of a run and stops when the runner does, also when it is killed, or once no test process has used it for 30 s. Test files a runner runs in worker threads of one process share that process's store, each on databases of its own.

  `@lowdefy/test-utils/assert` adds `assertEquals`, `assertMatches` and the matchers `any`, `anything`, `objectContaining`, `arrayContaining` and `stringMatching`, with no dependencies.

### Patch Changes

- ca820be: fix(journey-headless): A fault the routine's own `:catch` handled no longer fails a headless journey

  A headless journey failed at a step whose endpoint answered 200 with its normal reply, when a routine step threw a config, operator or internal error inside a `:try` and the routine's `:catch` handled it. On a production build (`lowdefy test --headless --build`) that is every routine that catches a `CallApi` with `detached: true` or an auth step, since the build host has no `CRON_SECRET` and no auth engine.

  - A headless journey is now judged by the answer when the routine's own `:catch` handled the fault, on `call`, `request` and `webhook` steps and on a page's own requests. A fault no `:catch` handles still fails the journey at its step.
  - `runRoutine` tells `context.handleError` whether a `:catch` handles the fault it reports, as `handleError(error, { caught })`. The servers log it as before.
  - In an endpoint test, such a fault is still listed in `answer.faults`, now with `caught: true`.

- 485d522: feat(test-utils, journey-headless): The test host records a detached `CallApi` instead of failing it

  On a production build (`lowdefy test --headless --build` and endpoint tests), a `CallApi` with `detached: true` failed for want of `CRON_SECRET`, so a routine that made one outside a `:try` failed its journey or test.

  - The test host now takes a detached call itself: it records the target endpoint and the payload the step built, and never runs the target. The routine carries on as on a server.
  - An endpoint test's answer lists them as `answer.detached`, `[{ endpointId, payload }]`.
  - A headless journey records each as a call to its target endpoint, on the person whose call made it, so `expect: { calls: { endpoint, count, payload } }` checks it. The dev server's headless host records it the same way and never runs the target either. A browser journey's detached calls are still sent, so a browser run needs `CRON_SECRET` as any server does.
  - Servers are unchanged: a detached call still needs `CRON_SECRET` and still fails without it. `@lowdefy/api` reads an optional `context.sendDetached`, which only the test hosts set.
  - The tenant call variant (`lowdefy journeys variants`) does not replay a recorded detached call: the page never sent it.

- 00205de: fix(server-dev, cli): A headless journey on the dev server reads test secrets, as on a build

  A headless journey on the dev server read the `LOWDEFY_SECRET_*` the server held, while `lowdefy test --headless --build` reads stand-ins, so the same journey could pass on the build and fail locally: a webhook signed with a stand-in answered 401, and a real secret equal to a data-set id redacted sunk records.

  - A headless journey on the dev server now reads `test-secret-<NAME>` for every secret the dev build names, with `LOWDEFY_TEST_SECRET_<NAME>` over them, as on a build. The dev server's own routes and browser journeys keep the app's secrets, such as the auth secret.
  - `lowdefy test` sends its `LOWDEFY_TEST_SECRET_*` with each headless journey, so they apply on a dev server it started and on one already running. `POST /lowdefy-docs/journey` takes them as `secrets`, for a headless journey only.
  - This holds for a headless journey with no data set too: a connection that needs a real secret, such as the app's database URI, reads the stand-in and fails, as it does on a build. Give the journey a data set.
  - A `CallApi` with `detached: true` is recorded and its endpoint never runs, as on a build. The dev server used to send it, so its target ran on the app's secrets and added writes and outside calls (an enrichment worker's lookups) that a build run never makes. A browser journey's detached calls are still sent.
  - The headless scrub also redacts the `CRON_SECRET` and `BETTER_AUTH_SECRET` the dev server holds.
  - `@lowdefy/test-utils/secrets` exports `createTestSecrets` and `readBuildSecretNames`, which takes an optional `cache` for a build that changes while it is read.

- e65b7c7: perf(journey-headless): Headless journeys read each build artifact once per run

  - `createArtifactReader` in `@lowdefy/node-utils` keeps each build artifact's parsed value while its file is unchanged (same inode, size and modified and changed times). A file read within 2 s of its last change (the later of its modified and changed times, so a copy that kept an old modified time counts) also keeps its text, so a rewrite of the same size inside one timestamp tick is still seen. Values are shared and frozen.
  - `lowdefy test --headless --build` keeps one reader for the whole run, so the data-set rails and step checks stop re-reading and re-parsing the same page and endpoint files on every step and journey. The dev server's `readBuildArtifact` reads through the same reader, and a page built on demand is read again once it changes. The dev server keeps at most 2,000 artifacts per form (raw and deserialized), dropping the least recently read, so a long-running server stays bounded.
  - The data-set rails read each endpoint's steps once per page, not once per `CallAPI` action.
  - A test app reads each data set once and shares it between its sessions.
  - The access table parses each endpoint's routine as plain JSON and drops it, so it no longer deserializes every endpoint whole.
  - The build's secret names are kept in `.lowdefy/test/secretNames.json` by build id, so a second run on the same build skips the scan.

- e101c64: fix(journey-headless): `_credential` works in headless journeys

  A routine step that used `_credential` failed in `lowdefy test --headless --build` with "A credential can only be marked while the server handles a request.", so no headless journey could reach an endpoint that marks a credential, such as one that signs a webhook with a derived secret. The server runs each request in a credential scope; the headless runner called endpoints without one.

  - Every call, system call and webhook a headless journey makes now runs in a credential scope of its own, as the server runs each request, on a build and on the dev server.
  - The values a routine marks are scrubbed, as the server scrubs its logs, from the requests the data session records and from the journey's result: its failure messages, the server errors it names and the calls it recorded.

- fef2b50: fix(journey-headless): `release` names a hold as `hold` does, and a journey sent to the dev server takes `_ref` and `_case` inside values as data

  - `release` takes `release: <requestId>` or `release: { requestId, endpoint?, pageId? }`, matched on the request the parked call reached, so two holds on one request id in different routines release in either order.
  - A call parked at a hold that shares its request id with another bare hold is named by its own routine in the hint after it: `release: { requestId, endpoint }`.
  - When that release would also let go another parked call, the hint names the step of the call's hold, and suggests `release: { requestId, endpoint, pageId }` when that names only this call, or else names the calls parked before it that the release lets go first.
  - The dev server's journey route and `lowdefy_run_journey` refuse a `_ref` or `_case` only where a journey file's placeholder could have been meant: a step, a step list, a stub or the stub list, `user`, `data`, `pageId`, or `pathParams` and `urlQuery` or one of their values. Inside a payload, a stub answer, a `match` or an expected value it is sent as written. A sent journey with a `cases` table is refused, pointing to `lowdefy test`.

- b72c393: perf(test-utils): Reuse data set databases between journeys

  A data set journey created its databases when it started and dropped them when it ended, which took about 0.6 s a journey on macOS. A finished journey's databases are now kept for the next journey on the same data set, which empties them and writes the data set again. Each data set collection is also written in one bulk write instead of one write per fixture.

  Each journey still starts from exactly its data set: a collection whose indexes or options changed, a view, and a collection the last journey made with an index of its own are dropped and loaded again. Journeys open at the same time never share databases, and each gets a new data cookie. A journey that ends while one of its requests is still running, or whose background work outlived the 30 s wait, drops its databases as before, so a late write never reaches the next journey.

- a9d7dac: fix(journey-headless): A journey's answer stub that never answered fails the journey

  A journey's answer stub that no request reached used to pass silently, while a fail gate that never fired failed the journey. Now both fail it at its last step, unless something failed before. Only a stub that names its request (`requestId`, `endpoint`, `pageId` or `match`) must answer: one keyed only by `connectionType` and `requestType` is a fallback, such as a shared stub list or a case whose branch makes no outside call, and may go unused. Both checks wait for the session's background work (`context.waitUntil`) first, so a stub only that work reaches counts. The message names the stub's connection and request type and what narrows it (`requestId`, `endpoint`, `pageId`, `match`), and says that no request matched it or an earlier stub answered first. This holds on every host: `lowdefy test`, the dev server's headless runs and browser runs.

  A test's `session.stub` is unchanged: it lasts across a file's tests and is never reported.

- Updated dependencies [4b9ca6f]
- Updated dependencies [3009eb0]
- Updated dependencies [492c97c]
- Updated dependencies [93b8cc6]
- Updated dependencies [e8c75a6]
- Updated dependencies [9049b80]
- Updated dependencies [4165ff3]
- Updated dependencies [dd25e5e]
- Updated dependencies [886d2d4]
- Updated dependencies [4b8ec78]
- Updated dependencies [2c3c99f]
- Updated dependencies [8a32878]
- Updated dependencies [48cfb8b]
- Updated dependencies [b2393dc]
- Updated dependencies [30be5db]
- Updated dependencies [d4149d8]
- Updated dependencies [0123e77]
- Updated dependencies [e65b7c7]
- Updated dependencies [57d06b3]
- Updated dependencies [dbe199f]
- Updated dependencies [0071735]
- Updated dependencies [4906432]
- Updated dependencies [b1281ee]
- Updated dependencies [fef2b50]
- Updated dependencies [386242c]
- Updated dependencies [e101c64]
- Updated dependencies [d897b71]
- Updated dependencies [0541574]
- Updated dependencies [a532a2a]
- Updated dependencies [c33b4d3]
- Updated dependencies [787fbde]
- Updated dependencies [c5cf510]
- Updated dependencies [2c00198]
- Updated dependencies [2788345]
- Updated dependencies [42c44d0]
  - @lowdefy/helpers@8.0.0
  - @lowdefy/node-utils@8.0.0
  - @lowdefy/errors@8.0.0
