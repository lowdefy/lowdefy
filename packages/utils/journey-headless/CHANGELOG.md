# @lowdefy/journey-headless

## 8.1.1

### Patch Changes

- b59a737: feat(journeys): A journey can open a page with a URL fragment

  A journey had no way to open a page whose URL carries a fragment, such as a magic-link landing page that reads `#token=` with `_url_hash`. Writing `goto: /magic-link#token=x` failed with "The app has no page", because a string `goto` is a page id, not a URL.

  A journey, and a `goto` step's object form, now take `urlHash` beside `urlQuery`: `{ goto: { pageId: magic-link, urlHash: { token: abc } } }`. It is written into the fragment as a query string, which is how `_url_hash` reads it, in headless runs and in the browser. A string `goto`, or a journey's `pageId`, that starts with `/` or contains `?` or `#` is now refused with a message that shows the object form. The `lowdefy_run_journey` tool takes `urlHash` too, and a browser `goto` that changes only the fragment of the page on screen reloads it, so the page reads the new fragment on mount as it does headless.

- Updated dependencies [b59a737]
  - @lowdefy/node-utils@8.1.1
  - @lowdefy/test-utils@8.1.1
  - @lowdefy/engine@8.1.1
  - @lowdefy/blocks-antd@8.1.1
  - @lowdefy/client@8.1.1
  - @lowdefy/client-core@8.1.1
  - @lowdefy/block-utils@8.1.1
  - @lowdefy/errors@8.1.1
  - @lowdefy/helpers@8.1.1
  - @lowdefy/nunjucks@8.1.1

## 8.1.0

### Patch Changes

- Updated dependencies [dc060c7]
  - @lowdefy/test-utils@8.1.0
  - @lowdefy/engine@8.1.0
  - @lowdefy/client@8.1.0
  - @lowdefy/client-core@8.1.0
  - @lowdefy/blocks-antd@8.1.0
  - @lowdefy/block-utils@8.1.0
  - @lowdefy/errors@8.1.0
  - @lowdefy/helpers@8.1.0
  - @lowdefy/node-utils@8.1.0
  - @lowdefy/nunjucks@8.1.0

## 8.0.0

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

- 39af6d4: feat(journey-headless): A block's meta can declare a method a headless no-op

  A plugin block's `headlessMethods` now takes `null` beside an event name: `headlessMethods: { merge: null }` declares a method that changes only what the block draws, sets no state and calls nothing. A headless `CallMethod` on it resolves with `undefined` at once and the journey goes on, where before it made the journey browser-only. As with an event name, it runs only once the browser would render the block. An `expect: { text }` on that block still needs the browser.

  The build now checks `headlessMethods` as it writes `plugins/blockMetas.json`: a value that is neither an event name nor `null` fails the build, naming the block type and the method. `@lowdefy/block-utils` exports the check as `checkHeadlessMethods`, which the headless runner uses too.

- 995cbe1: feat(journey-headless): A plugin block's meta can declare which of its methods run headless

  A block from an app's own plugin can now say in its meta which of its methods only fire one of its own events: `headlessMethods: { run: 'onRun' }`. The build carries it into `plugins/blockMetas.json` (from a `types.js` `blockMetas` entry, `extractBlockTypes` or the `metas` module), and a headless journey runs a `CallMethod` with that method as the browser does: it fires the event, with the method's first argument as `_event`, and waits for its actions. A page that calls such a method from `onMount` now runs headless instead of being browser-only on open. A method the meta does not declare is still browser-only.

- 48cfb8b: feat(journey-headless): Headless Escape closes the overlay that opened last

  - `press: Escape` runs headless. It closes what a browser's Escape closes: an open dropdown, a selector's search or a `ClickableHtml` confirm when no `Modal` or `Drawer` is open or it sits in the newest one, else the newest `Modal` (`onCancel`, then the close) or `Drawer` (`onClose`, then the close). `keyboard: false` leaves a Modal or Drawer open, as does an `onCancel` or `onClose` that fails.
  - A `DropdownButton` or `DropdownMenu` fires `onOpenChange` with `{ open: false }`. A `Selector`, `TreeSelector` or `TreeMultipleSelector` clears its search with `onSearch` `{ value: '' }`; a `MultipleSelector` keeps its search. A confirm drops its event.
  - Escape goes to the browser at run time, naming why, when nothing is open, two dropdowns are open, a dropdown is open beside a popup, a block binds `Escape` as an event or item shortcut, the pointer rests on a block that can show a tooltip or popover over what Escape would close, a Modal or Drawer has `forceRender`, the newest overlay is a `ConfirmModal`, or the focus is in an input that handles Escape itself (a `TextInput` or `NumberInput` with `onEscape`, a date picker, an inline edit).
  - `classifyJourney` no longer lists `press: Escape` as needing a browser.
  - The browser journey runner waits for overlays to finish opening or closing before it presses Escape, so an Escape straight after a close no longer reaches the closing overlay a second time.

- 9b79bf3: fix(journey-headless): Headless holds content back behind a loading skeleton

  - A loading block with an object `skeleton` mounts none of its content headless, as the web client renders the skeleton in its place. Loading is the block's own `loading`, a parent's loading passed down (a `Table`'s slots keep their own), or the block's own `onMount` still running. Once loading ends the content mounts and fires `onMount` in mount order, so a panel that reads the record the page's `onMountAsync` loads sees it.
  - The headless runner checks mounts again after every block update: a block that hides or shows its skeleton unmounts its content, which fires `onMount` again when it renders again, and an open `Modal` or `Drawer` that hides shows closed again, and a hidden block that shows mounts its content, as in a browser.
  - `expect: { visible }`, `expect: { hidden }` and the wait before a click or fill count content behind a skeleton as not shown.
  - A block's declared `headlessMethods` are registered before the content around it fires `onMount`, so a panel's `onMount` can run a chain that mounts with it.

- b2393dc: feat(journey-headless): Headless `expect: { text }` reads the text blocks draw

  - An `expect: { text: { blockId, contains } }` runs headless. It reads the text a browser's check reads in the block from each block type's text model: `Html`, `ClickableHtml`, `DangerousHtml`, `Title`, `Paragraph`, the Markdown blocks, `Button`, `Tag`, `Alert`, `Card`, `Descriptions`, `Statistic`, `Divider`, `Label`, `Modal` and `Drawer`, with `Box`, `Span`, `List`, `Flex`, `Icon` and `Img` drawing none of their own. A block inside the checked one counts while it is shown, in the areas its component draws; a `Modal` or `Drawer` inside it is drawn in its own portal and does not.
  - The check passes once the text is drawn as written. While no layout could show it, it waits and fails at the timeout with the browser's message. It goes to the browser at run time, naming why, when the block holds a block with no text model (a grid, an input, a `DropdownMenu`, a plugin block), or the text may show in a way the run cannot read (across elements a layout may break, under a hiding or case class, in text an html enhancer writes, behind an ellipsis, or a `Modal`'s footer labels in an app with i18n locales).
  - A plugin block's meta can declare `headlessText`, the paths of the properties it draws as text. Any other value fails the build, naming the block type.
  - `classifyJourney` lists `expect.text` as needing a browser only with `text`, `containing`, `row`, `rowKey`, `column` or `nth` beside its `blockId`.

- 30be5db: feat(journey-headless): Headless text and containing targets inside ClickableHtml

  - A `click`, `expect.visible` or `expect.hidden` by `text` or `containing` (with `nth`) runs headless when what it names is in a `ClickableHtml` block's html, its open popover or its open confirm. `text` matches an interactive control whose whole text is the text, as Playwright's exact match does; `containing` matches the innermost element whose text holds it, ignoring case, as the browser runner does.
  - One match, or the `nth`, fires its `data-event` with its `data-*` event object, opens its confirm, or opens or closes its popover. Several matches with no `nth` fail, naming them.
  - The step goes to the browser at run time, naming why, when no `ClickableHtml` shows the text, another block may show it too (any block with no text model counts), a block around the `ClickableHtml` may answer the click too, the match sits behind an open popup's mask, or the answer depends on layout, on text an html enhancer writes, on a link, or on the confirm's labels in an app with i18n locales.
  - `classifyJourney` no longer lists these steps as needing a browser; `fill`, `select` and `open` by text, `row`, and `nth` on its own still do.
  - Lint L8 keeps recommending the `control` (or `blockId`) target for such a step, which holds when the text changes. A headless run on the dev server records the control a text click landed on, which L8 reads.
  - While a `ClickableHtml` popover or confirm is open, a headless click on anything but it, or the element that opened it, now goes to the browser, for `control` targets too: antd draws the overlay beside its target, where it may cover what the click aims at. Before, a headless run closed the confirm as a click outside would.
  - A headless run reads the content of a closed `<details>` in a `ClickableHtml` as hidden.

- 57d06b3: feat: A `clear` journey step clears an input by its clear (x) button

  `clear: <blockId>` (or a target object with a `blockId`) clicks the clear button of a date picker, selector or text input with `allowClear`, as a person empties it. A `fill` of `''` cannot do this on a date picker: the picker reads no date from empty text and keeps the one it holds, in a browser and headless alike. The browser runner hovers the block and clicks its `.ant-picker-clear`, `.ant-select-clear` or `.ant-input-clear-icon`. The headless runner stores what the block's own clear stores and fires `onChange` and `onClear` in the component's order, on `DateSelector`, `MonthSelector`, `WeekSelector`, `DateTimeSelector`, `DateRangeSelector`, `Selector`, `MultipleSelector`, `TreeSelector`, `TreeMultipleSelector`, `TextInput`, `TextArea` and `PasswordInput`, and drops a date a `fill` left pending in a picker. Both runners fail the step with the same message, naming the block, when it shows no clear button: `allowClear` is off, it holds no value, or it is disabled. The target is a `blockId`, with `row` and `column` for an input in a grid row. The step is checked by the data-set rails as a `fill` is, `lowdefy test` lint rule L2 treats it as an input step, and the journey variant generators count it as an interaction.

- dbe199f: feat(journey): Journeys target `ClickableHtml` elements by event and `data-id`

  A journey names a `ClickableHtml` element as `{ blockId, control: <its data-event>, rowKey: <its data-id> }`, or by `control` alone when it has no `data-id`, so clicks on the rows and buttons of a `ClickableHtml` list no longer need `containing`, `text` or `nth` and run headless:

  ```yaml
  - click: { blockId: issue_cards, control: onOpenIssue, rowKey: issue-17 }
  - click: { blockId: pairs_list, control: onMerge, rowKey: pair-1 }
  - click: { blockId: pairs_list, control: ok } # the confirm dataEvents asks for
  - expect: { hidden: { blockId: pairs_list, control: onMerge, rowKey: pair-1 } }
  ```

  - `ClickableHtml` marks each element whose event its `dataEvents` lists with the journey control marks, popover content included, and marks the confirm it asks as its `ok` and `cancel` controls. The marks are left out of the event object.
  - In the browser the runner finds the one visible marked element, opening the popover that holds it first. Headless, a `ClickableHtml` stand-in reads the block's rendered `html` and fires the event with the event object the browser builds, after the confirm when one is asked.
  - `expect.visible` and `expect.hidden` take `control`, alone or with `rowKey`. A grid's cell control stays a browser check there.
  - No match, or several, fails and names what was found.
  - The recorder writes the target for a click on a marked element that no other visible element shares marks with.
  - Lint L8 suggests, for a click that reads the page, the control its newest measured browser run clicked (`exercised.controls`).

- 53c3274: feat(journey-headless): Headless runs click grid rows and cell controls by `rowKey` and `control`

  A headless journey now answers `{ blockId, rowKey }` (with `column` and `control`) clicks and `expect.visible`/`hidden` on a `rowKey` on `AgGridAlpine`, `AgGridBalham`, `AgGridMaterial`, `AgGridLowdefy` and `Table`. A row click fires `onCellClick` then `onRowClick` on its first cell, in each grid's event shape, and `Table` follows `rowLink`; a cell's buttons, menu items and AgGrid switch fire their own events, with hidden and disabled controls resolved as the cell resolves them. A generated row key, a key no row has and a key several rows share fail the step. A grid whose shown rows can differ from its data (a sort, filter, pagination, selection, views, and for `Table` any property the stand-in does not model) marks the journey browser-only, naming the feature. A `CallMethod` with `setFilterModel` or `setQuickFilter` leaves later row steps on that AgGrid to the browser the same way, and one with `setFilter`, `setSearch` or `applyTransaction` on a `Table` marks the journey browser-only at the call, naming the method.

- 8b296e0: feat(journey-headless): Headless runs click modal buttons and dropdown and menu items by `control`

  A headless journey now answers `{ blockId, control }` clicks and `open` on antd `Modal`, `ConfirmModal`, `DropdownButton`, `DropdownMenu` and `Menu`, firing each component's events in its order with its payloads, and `Modal` and `Drawer` fire their full open and close events (`afterOpenChange`, `afterClose`). A step on a block type with no headless stand-in, a submenu item or a horizontal `Menu` item marks the journey browser-only, naming the block and its type.

- e101c64: feat(journey-headless): A journey call can run as the system bound to an organization

  A journey `call` made `as: system` ran the endpoint bound to no organization, so an `InternalApi` endpoint that runs per organization, as a scheduled run's `CallApi` with `organization` reaches it, could not run in a journey. A production app's journeys for such endpoints could only reach them nested through a public endpoint.

  - `as: { system: { organization, caller } }` binds the call to an organization and a stand-in caller. The endpoint gets exactly what a `CallApi` with `organization` and `caller` gives its target: the tenant wall filters and stamps with the organization, and `_user` is `{ id, name, organization_id, system: true }`. `caller` is optional, as on `CallApi`; without it `_user` is null. Both forms run headless only, on a build and on the dev server.
  - The call goes through the same system principal a detached call from such a `CallApi` carries, so a journey and production give the endpoint one binding.
  - When a call `as: system` bound to no organization is refused or its routine fails, the failing step (`expect.status`, `expect.error`, or the server error its routine raised) says how to name the organization.
  - Endpoint tests take the same binding: `session.system({ organization, caller }).call(endpointId, payload)`.
  - An inline user object still can not carry `system`. A journey whose `user` carries it is now refused before it runs, by `lowdefy test` and by the dev server's journey routes, where it used to fail inside the run.

### Patch Changes

- 09895fd: fix(engine): Freeze shared block config in dev and in tests

  Every container and list row of a page reads one copy of its block config, so a block or plugin that wrote into its own config would change it for every other row and container on the page. On the dev and e2e servers, in headless journeys and in the engine's tests that copy is now frozen, so such a write throws where it happens instead. Production builds don't freeze it, so they pay nothing.

- ca820be: fix(journey-headless): A fault the routine's own `:catch` handled no longer fails a headless journey

  A headless journey failed at a step whose endpoint answered 200 with its normal reply, when a routine step threw a config, operator or internal error inside a `:try` and the routine's `:catch` handled it. On a production build (`lowdefy test --headless --build`) that is every routine that catches a `CallApi` with `detached: true` or an auth step, since the build host has no `CRON_SECRET` and no auth engine.

  - A headless journey is now judged by the answer when the routine's own `:catch` handled the fault, on `call`, `request` and `webhook` steps and on a page's own requests. A fault no `:catch` handles still fails the journey at its step.
  - `runRoutine` tells `context.handleError` whether a `:catch` handles the fault it reports, as `handleError(error, { caught })`. The servers log it as before.
  - In an endpoint test, such a fault is still listed in `answer.faults`, now with `caught: true`.

- 8a32878: fix(journey-headless): A headless fill on a date picker reads the typed date

  A `fill` on a `DateSelector`, `MonthSelector`, `WeekSelector` or `DateTimeSelector` reads the text in the block's `format` (its default in an app with no `i18n`), as the picker reads typed text, and stores the date the block's `onChange` stores, where it stored `null` before. As in a browser, the picker holds the typed date until the focus leaves it (a `click`, an `open` that clicks, a `fill` or `select` of another block, or a Modal or Drawer taking the focus) or `press: Enter` submits it, so a step before that sees the value the block held; a second `fill` replaces the typed date, and `press: Escape` drops it. An empty `fill` changes nothing, as the picker reads no date from empty text and keeps the one it holds. Other text the picker cannot read fails the step, naming the format. Text the picker shows already changes nothing. A `Wo` week format reads and writes as `wo`, as the picker's own does. A picker with `onOpenChange` actions or `disabledDates`, a `DateTimeSelector` that waits for its time to be confirmed, a picker with no `format` in an app with `i18n`, and any other block holding a date, are listed browser-only.

- 485d522: feat(test-utils, journey-headless): The test host records a detached `CallApi` instead of failing it

  On a production build (`lowdefy test --headless --build` and endpoint tests), a `CallApi` with `detached: true` failed for want of `CRON_SECRET`, so a routine that made one outside a `:try` failed its journey or test.

  - The test host now takes a detached call itself: it records the target endpoint and the payload the step built, and never runs the target. The routine carries on as on a server.
  - An endpoint test's answer lists them as `answer.detached`, `[{ endpointId, payload }]`.
  - A headless journey records each as a call to its target endpoint, on the person whose call made it, so `expect: { calls: { endpoint, count, payload } }` checks it. The dev server's headless host records it the same way and never runs the target either. A browser journey's detached calls are still sent, so a browser run needs `CRON_SECRET` as any server does.
  - Servers are unchanged: a detached call still needs `CRON_SECRET` and still fails without it. `@lowdefy/api` reads an optional `context.sendDetached`, which only the test hosts set.
  - The tenant call variant (`lowdefy journeys variants`) does not replay a recorded detached call: the page never sent it.

- 6c6e38a: fix(journey-headless, server-dev): A headless journey on the dev server reads the `_js` of pages built after the first journey

  The dev server builds pages on demand, and each build rewrites the client `_js` map. Its headless host imported that map once per process, so a journey on a page built later failed on open with `_js function not found`. The host now sends each page's `_js` with its config as the page route sends it to the browser (`_jsEntries`), and the headless actor lays them over the loaded map, as the dev client's `Page` does. The host also reads the client map again when a config rebuild rewrites it, so app events' `_js` changed by a `lowdefy.yaml` edit resolves too. No restart is needed between journeys. `@lowdefy/journey-headless` exports `evaluateJsModule`, which evaluates a client `_js` module's text.

- 1c97334: fix(journey-headless): Headless steps that text checks used to keep in the browser

  Once `expect: { text }` ran headless, some journeys reached steps a headless run got wrong. Each now runs headless as a browser does, or goes browser-only at that step, naming why.

  - A `fill` on a `NumberInput` reads the typed text as a number, as antd's InputNumber does: `'120000'` sets `120000`, not `null`. It strips grouping characters, reads `decimalSeparator`, and changes nothing for text that is no number, a number outside `min` and `max`, or the number the input holds. `press: Enter`, or a step that moves the focus off the input, goes browser-only when a browser would clamp the number into range or round it to `precision` there. A `parser`, or an app with `i18n` and no `decimalSeparator`, sends text other than digits and signs to the browser.
  - A `fill` or `select` on a `Selector`, `MultipleSelector`, `TreeSelector` or `TreeMultipleSelector` with `onOpenChange` actions goes browser-only, since a headless run fires no `onOpenChange`. An `onOpenChange` declared with no actions doesn't count.
  - While the page shows a `Selector`, `MultipleSelector` or `DateSelector` with `autoOpen` and `onOpenChange` actions, the next `click`, `open`, `fill`, `select` or `press` goes browser-only: in a browser it closes those options or acts in them.
  - A `fill` on a block that is not an input, such as a `Table` with a search box, goes browser-only, where it was refused: a browser types into the first text input the block draws.
  - An `expect: { state }` or `wait: { state }` whose path reads a `Table`'s value goes browser-only: the table writes its view and selection there in a browser.

- 8a32878: fix(journey-headless): Headless pages have window.history, and a nested `urlQuery` reaches `_url_query`

  A page whose action calls `window.history.replaceState` or `pushState`, such as a plugin that keeps a list's filter in the URL, no longer fails every headless journey on it. The call changes the URL the page reads with `_url_query` and the journey's history entry, without showing the page again, as in a browser. A journey's nested `urlQuery`, such as `filter: { month: 2099-12 }`, is written into the URL as the browser writes it, so `_url_query: filter.month` reads it headless too.

- 8a32878: fix(journey-headless): A headless select of a picked option unticks it on a dropdown multi-select

  A `select` of an option a `MultipleSelector` holds already unticks it headless, as clicking it in the open dropdown does in a browser. On any other block whose value is a list (a `CheckboxSelector`, `TreeMultipleSelector`, `TagMultipleSelector` or a plugin's block), a headless `select` of a picked option leaves it picked and fires no `onChange`, as the browser's select leaves a ticked checkbox. `createStepRunner` takes an `unticksOption` hook for this; a host that passes none (the phone) sets the list again as it is and fires `onChange`, as before.

  The step runner now matches a value to its option as the selectors do, through the new `serializeSelectorValue` helper in `@lowdefy/helpers`, which `blocks-antd` now uses too: an object value matches by its contents, with config location markers and key order aside, or by the block's `primaryKey` field. A value loaded into state by a request or `SetState` matches the option written in config.

- a16e0fd: fix(journey-headless): A method on a block the headless runner does not stand in for leaves the journey to the browser

  A headless page loads no block component, so a block from the app's own plugin registered none of its methods, and a `CallMethod` on it failed the journey with "Failed to call method". The journey now stops there and is listed as browser-only, naming the block, its type and the method. When the page's open reaches one, from `onMount`, the journey is listed browser-only `on open`, and so is a browser-only action there (`SetFocus`, `Logout`), which failed the open before. A method a stand-in block (Modal, Drawer, Table, AgGrid and the rest) does not have still fails.

- 8a32878: fix(journey-headless): UpdateSession runs headless, re-applying the journey's user

  `UpdateSession` no longer makes a journey browser-only. A headless journey's user is injected and fixed by the journey, so a session refresh finds the same user: a headless `UpdateSession` sets the journey's user again and the page goes on. A journey that relies on the server changing the user mid-journey still needs the browser.

- e333484: fix(journey-headless): A page's websocket subscriptions succeed headless and get no messages

  A `Subscribe` action on a headless page waited out its 10 second timeout and failed the journey with "Subscribe to ... timed out." as an app error, and a page's subscribe-on-mount subscriptions never opened headless, so every step's settle waited out its cap. Headless, a page's subscriptions now open as they do in the browser (on mount, or with `Subscribe`) and each succeeds straight away: `onSubscribe` runs and the channel reads connected. No message ever arrives, so a journey that waits for a live message fails on that wait, and the failure names the subscriptions the page held open. A `Publish` marks the journey browser-only at that point.

  The settle after a step, headless and in the browser, no longer waits on a subscription the page declares and has not opened (`client.subscribeOnMount: false`) or has closed.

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

- 8e329e1: fix(journey-headless): Rail a DropdownMenu content click on the dropdown too, and leave unmodelled grid methods to the browser

  Data-set journeys check a click in a DropdownMenu's content against the rails on both the block the click lands on and the dropdown, whose `onOpenChange` the click fires. The browser and headless runners now check the same blocks. Headless, a `CallMethod` with a Table or AgGrid method the stand-in does not model (such as `scrollToRow`, `clearFilters` or `sizeColumnsToFit`) runs the journey in a browser and names the method, instead of failing.

- 32fa2aa: fix(journey-headless): Headless popups and dropdowns fire what the browser fires

  - A `Modal` or `Drawer` with `destroyOnHidden` mounts its content again on each open, firing its blocks' `onMount`, unless `forceRender` keeps it drawn.
  - A click on a block inside a `DropdownMenu`'s content also clicks the dropdown's trigger: a hover dropdown opens, and a click dropdown toggles. When the clicked block's `onClick` handles the click, the dropdown's `onOpenChange` does not run for it, as in the browser.
  - A click on a `DropdownMenu` lands on the first control in its content and fires its `onClick`.
  - A `ColorSelector` fill clicks the picker first, so it closes another open dropdown and opens a hover dropdown that holds the picker.
  - `open` on a dropdown that is already open fails, as the browser's does.

- b1c303c: fix(journey-headless): Headless press rails match the browser's

  On a data-set journey, a headless `press` (Enter in the input filled last) is now checked against the blocks the browser checks: the input, each block around it up to an enclosing Modal, Drawer or ConfirmModal, and each shown block whose event `shortcut` Enter fires. Before, headless checked only the input, so it ran a press the browser refused. `pressFiresShortcut` moves to `@lowdefy/journey-headless`, which both runners use.

- 4906432: fix(journey-headless): Headless data-set journeys check their steps against the rails

  A headless run of a journey with a data set now refuses a `click`, `open`, `fill`, `select` or `press` before it acts when the block it acts on reaches a connection a data set cannot run against, with the same message the browser run gives. A click on a modal's or dropdown's control is checked before the dropdown opens. Before, the headless run acted and the data-set gate refused the request, so the step failed with app errors where the browser failed with none.

  The rails (`createDataSetRails`) move from the dev server to `@lowdefy/node-utils`, so both runners share them. A headless host now gives the runner the app's connection plugin map (`connections`).

- fef2b50: fix(journey-headless): `release` names a hold as `hold` does, and a journey sent to the dev server takes `_ref` and `_case` inside values as data

  - `release` takes `release: <requestId>` or `release: { requestId, endpoint?, pageId? }`, matched on the request the parked call reached, so two holds on one request id in different routines release in either order.
  - A call parked at a hold that shares its request id with another bare hold is named by its own routine in the hint after it: `release: { requestId, endpoint }`.
  - When that release would also let go another parked call, the hint names the step of the call's hold, and suggests `release: { requestId, endpoint, pageId }` when that names only this call, or else names the calls parked before it that the release lets go first.
  - The dev server's journey route and `lowdefy_run_journey` refuse a `_ref` or `_case` only where a journey file's placeholder could have been meant: a step, a step list, a stub or the stub list, `user`, `data`, `pageId`, or `pathParams` and `urlQuery` or one of their values. Inside a payload, a stub answer, a `match` or an expected value it is sent as written. A sent journey with a `cases` table is refused, pointing to `lowdefy test`.

- a9d7dac: fix(journey-headless): A journey's answer stub that never answered fails the journey

  A journey's answer stub that no request reached used to pass silently, while a fail gate that never fired failed the journey. Now both fail it at its last step, unless something failed before. Only a stub that names its request (`requestId`, `endpoint`, `pageId` or `match`) must answer: one keyed only by `connectionType` and `requestType` is a fallback, such as a shared stub list or a case whose branch makes no outside call, and may go unused. Both checks wait for the session's background work (`context.waitUntil`) first, so a stub only that work reaches counts. The message names the stub's connection and request type and what narrows it (`requestId`, `endpoint`, `pageId`, `match`), and says that no request matched it or an earlier stub answered first. This holds on every host: `lowdefy test`, the dev server's headless runs and browser runs.

  A test's `session.stub` is unchanged: it lasts across a file's tests and is never reported.

- fbc931f: chore(deps): Dependency security updates for v8

  Updates dependencies to releases that carry security improvements:

  - `dompurify` 3.4.17 to 3.5.1 in `@lowdefy/block-utils`, `@lowdefy/blocks-markdown` and `@lowdefy/journey-headless`, and for the website.
  - `tar` 8.1.2 to 8.1.5 in the build and the CLI.
  - `@vercel/nft` 1.11.1 to 1.11.22 in the CLI, which moves its `glob` to 14.0.7 or later.
  - `ws` 8.22.2 to 8.23.1 in the production, dev and e2e servers.
  - Transitive `cross-spawn` (7.1.1), `fast-xml-parser` (5.12.1), `minimatch` 11 (11.0.10), `node-forge` (1.4.4), `tar` 7 (7.5.24), `terser` (5.51.3) and `ws` 7 (7.5.14) are lifted to these releases or later through workspace overrides.

- Updated dependencies [4b9ca6f]
- Updated dependencies [703df9f]
- Updated dependencies [3009eb0]
- Updated dependencies [492c97c]
- Updated dependencies [93b8cc6]
- Updated dependencies [60fcfa4]
- Updated dependencies [6e86919]
- Updated dependencies [e8c75a6]
- Updated dependencies [9d03495]
- Updated dependencies [b11f2c3]
- Updated dependencies [9049b80]
- Updated dependencies [4165ff3]
- Updated dependencies [dd25e5e]
- Updated dependencies [c3b368b]
- Updated dependencies [dd3163c]
- Updated dependencies [d550cd8]
- Updated dependencies [886d2d4]
- Updated dependencies [4b8ec78]
- Updated dependencies [7af27ed]
- Updated dependencies [09895fd]
- Updated dependencies [ca820be]
- Updated dependencies [485d522]
- Updated dependencies [00205de]
- Updated dependencies [26a1bcc]
- Updated dependencies [2c3c99f]
- Updated dependencies [8a32878]
- Updated dependencies [39af6d4]
- Updated dependencies [995cbe1]
- Updated dependencies [48cfb8b]
- Updated dependencies [b2393dc]
- Updated dependencies [30be5db]
- Updated dependencies [e333484]
- Updated dependencies [d4149d8]
- Updated dependencies [0123e77]
- Updated dependencies [e65b7c7]
- Updated dependencies [57d06b3]
- Updated dependencies [dbe199f]
- Updated dependencies [0071735]
- Updated dependencies [e101c64]
- Updated dependencies [4906432]
- Updated dependencies [f686a57]
- Updated dependencies [b1281ee]
- Updated dependencies [fef2b50]
- Updated dependencies [b72c393]
- Updated dependencies [386242c]
- Updated dependencies [ed5200e]
- Updated dependencies [e101c64]
- Updated dependencies [a9d7dac]
- Updated dependencies [d897b71]
- Updated dependencies [1985d0a]
- Updated dependencies [bf97c93]
- Updated dependencies [abdf6c8]
- Updated dependencies [ff2ae35]
- Updated dependencies [6c8978d]
- Updated dependencies [7fb9381]
- Updated dependencies [e6c10ca]
- Updated dependencies [800ae4e]
- Updated dependencies [0541574]
- Updated dependencies [e72534e]
- Updated dependencies [a532a2a]
- Updated dependencies [c33b4d3]
- Updated dependencies [b63da6b]
- Updated dependencies [b3534f6]
- Updated dependencies [c93eacb]
- Updated dependencies [1776271]
- Updated dependencies [787fbde]
- Updated dependencies [001ae46]
- Updated dependencies [7fb300c]
- Updated dependencies [c5cf510]
- Updated dependencies [2c00198]
- Updated dependencies [2788345]
- Updated dependencies [15b6050]
- Updated dependencies [e743c66]
- Updated dependencies [cd30edb]
- Updated dependencies [92aac37]
- Updated dependencies [9feb6d5]
- Updated dependencies [fbc931f]
- Updated dependencies [42c44d0]
  - @lowdefy/helpers@8.0.0
  - @lowdefy/block-utils@8.0.0
  - @lowdefy/node-utils@8.0.0
  - @lowdefy/errors@8.0.0
  - @lowdefy/blocks-antd@8.0.0
  - @lowdefy/client@8.0.0
  - @lowdefy/nunjucks@8.0.0
  - @lowdefy/engine@8.0.0
  - @lowdefy/test-utils@8.0.0
  - @lowdefy/client-core@8.0.0
