# @lowdefy/client-core

## 8.1.1

### Patch Changes

- @lowdefy/engine@8.1.1
  - @lowdefy/errors@8.1.1
  - @lowdefy/helpers@8.1.1
  - @lowdefy/logger@8.1.1

## 8.1.0

### Patch Changes

- @lowdefy/engine@8.1.0
  - @lowdefy/errors@8.1.0
  - @lowdefy/helpers@8.1.0
  - @lowdefy/logger@8.1.0

## 8.0.0

### Major Changes

- bf97c93: feat!: Keep the magic-link token out of URLs the server receives

  With `auth.authPages.magicLink` set, the sign-in email links to the landing page with the token and callback destinations in the URL fragment (`/magic-link#token=…&callbackURL=…`) instead of the URL query. A browser never sends the fragment, so the token no longer lands in the server's request logs, a host's firewall logs or log drains, or `Referer` headers. `MagicLinkVerify` reads its defaults from the fragment, falling back to the URL query so links emailed before the upgrade keep working. It clears the fragment from the address bar and browser history, then posts the token in a form to `POST /api/auth/magic-link/verify` rather than navigating to Better Auth's `GET` verify URL. A second click while that post is in flight sends nothing, and a landing page the browser restores on Back can post again. The server refuses that post unless its `Origin` is the request's own host, the first `X-Forwarded-Host` or the pinned base URL (`BETTER_AUTH_URL` or the environment's `url`); a null `Origin` passes only with `Sec-Fetch-Site: same-origin`, as a same-origin post sends under `Referrer-Policy: no-referrer`. A refused post is redirected to the app's `auth.authPages.error` page with `?error=INVALID_ORIGIN`. Otherwise the server hands Better Auth its own `GET` verify request, so sign-in, errors and redirects work as before. Better Auth's `GET` verify route stays for apps with no landing page.

  **Breaking:** with `auth.authPages.magicLink` set, new sign-in emails carry the token in the URL fragment, not the query, and `MagicLinkVerify` signs in by posting to `POST /api/auth/magic-link/verify`. A landing page that reads `_url_query: token` (to show its button, or to pass the token itself) no longer sees the token in new links. `MagicLinkVerify` runs only in a web browser: on the mobile app's own screens it throws, as sign-in there goes through the sign-in sheet, where the landing page runs in a browser.

  The new client operator `_url_hash` reads the URL fragment, parsed as a query string, with the same arguments as `_url_query`. A landing page that shows its button only when `_url_query: token` is set should read `_if_none: [{ _url_hash: token }, { _url_query: token }]` instead, so new links and links emailed before the upgrade both show it.

### Minor Changes

- 26a1bcc: fix(journey-headless): Headless fill and select fire the events a browser does

  - A headless `fill` on a `Selector`, `MultipleSelector`, `TreeSelector` or `TreeMultipleSelector` types into its search box, as the browser runner does: the block fires `onSearch` with `{ value }` and keeps its value, so a `select` after it picks from the options its `onSearch` loaded. The step waits for a debounced `onSearch` and its requests. A click, `open`, `select` or `fill` elsewhere then closes the dropdown and clears the search in the order a browser does. With `showSearch: false` the fill fails, as in a browser, and `press: Enter` after such a fill is listed browser-only.
  - A headless `fill` fires `onChange` with `{ value }`, so an `onChange` that reads `_event: value` runs.
  - A headless `select` picks the option whose label shows the step's text: on the selectors that draw their labels as html, `<span class="dot"></span><span>No space</span>` is picked with `value: No space`. A label whose text `data-avatar`, `data-format` or `data-time` writes is listed browser-only.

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

- ff2ae35: feat: A page shown as an MCP App view reaches its app for everything that assumed the app's origin. Usage logging posts to the app's `/api/usage` with the view's bearer session and keeps its machine id in the view host's store. Client errors post to `/api/client-error` with the bearer and no cookie. The websocket connects to the app's `wss://` address and offers two subprotocols, `lowdefy.view` and the base64url-encoded session token; a connection that never opened, or that the server closed for a caller change, mints a new session before it reconnects. The `AgentChat` block streams through a new block method, `methods.fetchApi(path, init)`, which signs the call with the view's session and sends it again after a 401. The default logos of `PageHeaderMenu`, `PageSiderMenu`, `PageSidebarLayout` and `MobileMenu` load from a new block prop, `apiBase`, which is the app's origin and `basePath` in a view and `basePath` on the web. A request or endpoint call refused because the connection is read-only (`view_write_required`) shows the server's message asking the person to reconnect with write access; it is not reported as an error and the page is not loaded again. On the web and in a native shell every call is sent as before.

### Patch Changes

- 8a32878: fix(journey-headless): A headless select of a picked option unticks it on a dropdown multi-select

  A `select` of an option a `MultipleSelector` holds already unticks it headless, as clicking it in the open dropdown does in a browser. On any other block whose value is a list (a `CheckboxSelector`, `TreeMultipleSelector`, `TagMultipleSelector` or a plugin's block), a headless `select` of a picked option leaves it picked and fires no `onChange`, as the browser's select leaves a ticked checkbox. `createStepRunner` takes an `unticksOption` hook for this; a host that passes none (the phone) sets the list again as it is and fires `onChange`, as before.

  The step runner now matches a value to its option as the selectors do, through the new `serializeSelectorValue` helper in `@lowdefy/helpers`, which `blocks-antd` now uses too: an object value matches by its contents, with config location markers and key order aside, or by the block's `primaryKey` field. A value loaded into state by a request or `SetState` matches the option written in config.

- e333484: fix(journey-headless): A page's websocket subscriptions succeed headless and get no messages

  A `Subscribe` action on a headless page waited out its 10 second timeout and failed the journey with "Subscribe to ... timed out." as an app error, and a page's subscribe-on-mount subscriptions never opened headless, so every step's settle waited out its cap. Headless, a page's subscriptions now open as they do in the browser (on mount, or with `Subscribe`) and each succeeds straight away: `onSubscribe` runs and the channel reads connected. No message ever arrives, so a journey that waits for a live message fails on that wait, and the failure names the subscriptions the page held open. A `Publish` marks the journey browser-only at that point.

  The settle after a step, headless and in the browser, no longer waits on a subscription the page declares and has not opened (`client.subscribeOnMount: false`) or has closed.

- 4906432: fix(journey-headless): Headless data-set journeys check their steps against the rails

  A headless run of a journey with a data set now refuses a `click`, `open`, `fill`, `select` or `press` before it acts when the block it acts on reaches a connection a data set cannot run against, with the same message the browser run gives. A click on a modal's or dropdown's control is checked before the dropdown opens. Before, the headless run acted and the data-set gate refused the request, so the step failed with app errors where the browser failed with none.

  The rails (`createDataSetRails`) move from the dev server to `@lowdefy/node-utils`, so both runners share them. A headless host now gives the runner the app's connection plugin map (`connections`).

- 1985d0a: fix(client-core): A sign-in made during an OAuth authorization returns to the authorization. Before, `Login` with a password or passkey navigated to its `callbackUrl` or the home page over the auth server's redirect, so an MCP client such as Claude never reached the consent page and could not connect.
- 800ae4e: fix: An endpoint call from a page shown as an MCP App view carries its bundle's build id, so the server refuses a view still running an earlier build, as it does a browser tab. The exemption was keyed on the bearer transport, which a view shares with a native shell; the shell's host now states it with `callsEndpointsAcrossBuilds`, and its endpoint calls carry no build id as before. A view's websocket no longer mints a session for every failed connect: it mints when it holds none, when the held session has reached its expiry, or after the server closed the socket for a caller change, and at most three times in fifteen minutes for a session that has not expired.
- c93eacb: fix: calls from a tab on an earlier build run, and the tab moves onto the new build at its next page navigation

  Until now a deploy refused every request and endpoint call from a page loaded
  before it, and the tab reloaded onto the new build. The reload threw away
  everything the page held: a production app lost completed phone interviews
  whenever a release went out during working hours.

  - A request or endpoint call from an earlier build now runs and returns its
    normal result. Each response names the server's build, and the tab moves onto
    it with a full page load at its next navigation to another page, not in the
    middle of an action.
  - In the mobile shell, a newer build named by a response is synced (the root
    and changed pages) when the user next moves to another screen. A page that a
    mounted screen shows keeps its version until that screen is closed, so a
    form under another screen keeps what was entered.
  - A call to a request or endpoint the new build no longer has is still refused
    (409, or 401 when signed out on an app with auth), and the tab reloads once
    onto the new build.
  - Payload checks belong to the request or endpoint. An endpoint should validate
    the payload fields it relies on, with a `payloadSchema` or a `ValidateSchema`
    step, as it already must for webhooks and other callers that send no build.
    A payload from an earlier build that the `payloadSchema` refuses gets the
    same error as any page call, and the page keeps what the user entered.
  - A breaking change to a request or endpoint that open pages call, such as a
    long form's submit, needs a planned release: stop the app, or release when
    nobody has the page open.

- 1776271: feat(client-core,engine): `onSubscribe` says whether it is a resubscribe

  A page's `onSubscribe` fires for its own subscribe, after every reconnect and when a channel's source is back after an outage, but it could not tell these apart. A page that reloads in `onSubscribe` to catch up on what it missed had to skip the first one itself, with a flag in state that every page reset in `onMount`. `onSubscribe` now gets `_event: resubscribed`: `false` for the page's own subscribe (on mount or a `Subscribe` action, including one with a new payload), and `true` after a reconnect or an outage. Skip the reload when it is `false`, since the page has just loaded its data.

- Updated dependencies [4b9ca6f]
- Updated dependencies [492c97c]
- Updated dependencies [93b8cc6]
- Updated dependencies [e8c75a6]
- Updated dependencies [7af27ed]
- Updated dependencies [09895fd]
- Updated dependencies [8a32878]
- Updated dependencies [d4149d8]
- Updated dependencies [0123e77]
- Updated dependencies [dbe199f]
- Updated dependencies [0071735]
- Updated dependencies [b1281ee]
- Updated dependencies [386242c]
- Updated dependencies [ed5200e]
- Updated dependencies [d897b71]
- Updated dependencies [bf97c93]
- Updated dependencies [abdf6c8]
- Updated dependencies [0541574]
- Updated dependencies [e72534e]
- Updated dependencies [1776271]
- Updated dependencies [6e7934c]
- Updated dependencies [a23ff21]
- Updated dependencies [787fbde]
- Updated dependencies [c5cf510]
  - @lowdefy/helpers@8.0.0
  - @lowdefy/errors@8.0.0
  - @lowdefy/engine@8.0.0
  - @lowdefy/logger@8.0.0

## 7.4.0

### Patch Changes

- @lowdefy/engine@7.4.0
- @lowdefy/errors@7.4.0
- @lowdefy/helpers@7.4.0
- @lowdefy/logger@7.4.0

## 7.3.0

### Patch Changes

- 878bb92: fix: A live feed that subscribes as its connection is closing reconnects on its own

  A live feed that started just as its websocket connection was closing went silent until the page was opened again. Serverless platforms close each connection after a set time (on Vercel, the function's maximum duration), so a page that subscribed in the last seconds of a connection got no answer, logged `Subscribe to "<id>" timed out.`, and never reconnected. The subscribe still reports the timeout, but the connection is now closed and opened again straight away and the feed is subscribed again, so its messages arrive without reopening the page.

- Updated dependencies [2972207]
- Updated dependencies [e017420]
- Updated dependencies [d1bd844]
- Updated dependencies [878bb92]
  - @lowdefy/engine@7.3.0
  - @lowdefy/errors@7.3.0
  - @lowdefy/helpers@7.3.0
  - @lowdefy/logger@7.3.0

## 7.2.0

### Minor Changes

- 4d72041: refactor(client): Move the platform-free client into @lowdefy/client-core

  The request, API call, error handling, page lifecycle, storage, websocket and auth code the web client and native shells share now lives in the new `@lowdefy/client-core`, which `@lowdefy/client` depends on. Web apps behave as before. A plugin that deep-imported one of these files from `@lowdefy/client` (such as `@lowdefy/client/request.js`, `createCallRequest.js`, `createHandleError.js`, `getContextKey.js`, `storage/*`, `websocket/*` or `auth/*`) imports it from `@lowdefy/client-core` instead.

- 29fd1a6: feat(shell): Lowdefy Dev fakes device results for agents and records what you do on the phone

  - The dev-tab client answers `inject` requests: the next scan, photo or NFC read, a location or a route of them, a permission answer, and network offline or online. While offline, every fetch the app makes fails as it does with no network. Push injection is refused until the shell carries `expo-notifications`.
  - Device actions read injections through one helper, `injected(name)`, which returns nothing in a release shell. `GeolocationCurrentPosition` answers on the phone with an injected location, or a denied permission, in the web action's shape.
  - Lowdefy Dev records clicks, changes, Enter presses and page views by block id in the web recorder's record shape, labelled with the device and shell version, so `lowdefy journeys session` lists and prints phone sessions. Password inputs are never recorded.
  - The engine trace gains `reportInteraction` and `subscribeInteractions`, and the native renderer reports block presses and changes through them. The recorder's record building moves to `@lowdefy/client-core`, shared by the web and phone recorders.
  - A release shell no longer links `expo-sensors`, `react-native-view-shot` or, unless its shell config's `capabilities` include `camera`, `expo-camera`, and asks for none of their permissions. `check:release-bundle` runs `expo prebuild` and fails a release shell that still links them or asks for the camera it does not need.

- 5b19a85: feat: The phone sign-in sheet's one-time token is bound to PKCE

  `/auth/mobile` now requires a PKCE challenge (RFC 7636, S256): `code_challenge`, the 43-character base64url SHA-256 of the shell's code verifier, and `code_challenge_method=S256`. Without them it answers 400. The challenge is stored with the one-time token, and `/api/auth/one-time-token/verify` exchanges the token only when the request also sends `code_verifier`, the verifier the challenge was made from. A missing or wrong verifier is refused and burns the token, so a token another app catches from the shell's custom scheme on Android cannot be exchanged.

  `createPkceChallenge({ verifierBytes, sha256 })` in `@lowdefy/client-core` makes the verifier and challenge from random bytes and the platform's SHA-256.

- 2ce6fa5: feat(mobile): Offline request queue for `offline: queue` requests

  A request with `offline: queue` is kept by a mobile shell while it has no signal, or when the send fails for the network, and sent in order when the signal returns or the app starts. The action resolves with `{ queued: true, id }`. The payload is evaluated once, when the action runs, and sent unchanged, so a `_uuid` in the payload is a stable idempotency key. A 2xx removes the request; any other server answer marks it failed with the server's message until `RetryRequestQueue` or `DiscardQueuedRequest`. The `onRequestQueue` app event and `GetRequestQueue` report `{ pending, failed, items }`. Sign-out clears the queue. On the web the key is ignored. The engine passes the request's `offline` to the core's `callRequest`, which sends it through a host's `requestQueue` when the host has one.

### Patch Changes

- 10903fd: fix(client-core): `_media` picks up the real window size when a hidden tab is shown

  A page that loads in a hidden or background browser tab reads a window width of 0, so blocks that use `_media` show the narrowest (`xs`) layout. They only moved to the real size when a resize event reached the page, and the page starts listening for resizes after its `onInit` finishes. A tab shown while `onInit` was still running, or a browser that did not fire resize on showing the tab, left the page on the `xs` layout until the window was resized by hand. The page now re-reads the window size when it starts listening and whenever it becomes visible.

- 7416223: fix(server, shell, client-core, build, api): Native faults reach the server log, and mobile config reports every error

  The production `/api/client-error` route now admits a phone shell's report, which carries no `Origin`, so native faults are logged instead of refused with a 403; a cross-site browser post is still refused. The log line names the surface (`mobile` with the shell version, or `web`). The shell decodes a server error the way the web client does (`decodeErrorBody`, now exported by `@lowdefy/client-core`), so it keeps its class, request id and dev error, and an auth refusal stays an expected outcome. Shell faults that were swallowed (a failed sync, page load, push token registration, background fetch, widget or tracking post, app event) are reported through the core's `handleError`, and a render fault outside a block shows a retry screen instead of closing the app. A network failure is marked where the platform's fetch rejects, so a programming fault is no longer queued as "waiting for network". Sign-in shows "Could not reach the app's server" only for a network failure, a web page that could not be opened is no longer shown as "not found", and a dev page whose plugins are still installing is never cached. Camera, microphone, calendar and location refusals are `UserError`s. The browser error handler's seen set is capped at 500 keys. A mobile sign-in refused by the organization policy is logged as BetterAuth's own refusals are. `lowdefy build` now reports every error in the `mobile` section at once instead of stopping at the first, and a shell's `shell.json` url must be absolute.

- Updated dependencies [029208c]
- Updated dependencies [9419d09]
- Updated dependencies [df6fa3c]
- Updated dependencies [31d7de8]
- Updated dependencies [29fd1a6]
- Updated dependencies [dd5c2b1]
- Updated dependencies [61ae799]
- Updated dependencies [f0209f6]
- Updated dependencies [2ce6fa5]
- Updated dependencies [bb7c249]
- Updated dependencies [7c85b4b]
- Updated dependencies [3cd6d62]
- Updated dependencies [7aec569]
- Updated dependencies [b1d42ca]
  - @lowdefy/engine@7.2.0
  - @lowdefy/errors@7.2.0
  - @lowdefy/helpers@7.2.0
  - @lowdefy/logger@7.2.0
