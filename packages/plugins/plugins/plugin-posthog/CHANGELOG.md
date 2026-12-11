# @lowdefy/plugin-posthog

## 8.1.1

### Patch Changes

- @lowdefy/helpers@8.1.1

## 8.1.0

### Patch Changes

- @lowdefy/helpers@8.1.0

## 8.0.0

### Minor Changes

- 787fbde: feat(plugin-posthog): Production clicks keep a control's block and key

  Click masking now keeps two more element attributes: `data-lf-block` and `data-lf-control`, which Lowdefy puts on a block's own controls (a modal's OK button, a menu item, a grid cell button). They hold the block id and the control's key, such as `deleteModal` and `ok`. A menu item's key is its link `id`, so build link ids from config, not from data. `data-lf-row-key` is still removed, because a row key can be a record's id. An autocaptured click on such a control also sends `lowdefy_control`, the control's key, and no `lowdefy_text`. `lowdefy journeys pull posthog` reads it, so a production click on a control compiles to the same `{ blockId, control }` step a dev recording does, and a journey that clicks it covers that production use. A cell control keeps its displayed `row`. `targetFromElementsChain`'s `marks` option is replaced by `rowKey: false`, which reads control marks and leaves out `row_key`.

### Patch Changes

- 349042c: fix(deps): Update posthog-js to 1.447.12

  posthog-js 1.447.12 adds the `defaults: 'latest'` option, support chat theming and open/close methods, and `$input_value` capture for fields marked `data-ph-capture-value`. It fixes UUID generation breaking capture when `crypto.getRandomValues` throws, stops arrow controls in carousels from producing false rage clicks, sanitises web experiment HTML, and releases removed shadow DOM hosts from session replay memory.

- Updated dependencies [4b9ca6f]
- Updated dependencies [e8c75a6]
- Updated dependencies [8a32878]
- Updated dependencies [d4149d8]
- Updated dependencies [0123e77]
- Updated dependencies [dbe199f]
- Updated dependencies [0071735]
- Updated dependencies [b1281ee]
- Updated dependencies [386242c]
- Updated dependencies [0541574]
- Updated dependencies [787fbde]
  - @lowdefy/helpers@8.0.0

## 7.4.0

### Patch Changes

- @lowdefy/helpers@7.4.0

## 7.3.0

### Patch Changes

- @lowdefy/helpers@7.3.0

## 7.2.0

### Patch Changes

- 31d7de8: fix(journeys): `row` and `column` targets work on `Table` and `TableInput` blocks

  A journey step such as `click: { blockId: orders, row: 1, column: actions }` or
  `expect: { blockId: orders, row: 0, column: name, text: Jane }` only worked on `AgGrid*` blocks.
  It now finds the displayed row (zero-based) and the column `key` of a `Table` or `TableInput`
  too, and a click on a row button in a `Table` is recorded with the same `row` and `column`.
  Header rows, header cells and summary rows are not rows or cells. A `fill` in a `TableInput`
  cell is not covered yet: the cell shows its input only once an edit starts.

- Updated dependencies [31d7de8]
- Updated dependencies [dd5c2b1]
- Updated dependencies [61ae799]
- Updated dependencies [3cd6d62]
- Updated dependencies [b1d42ca]
  - @lowdefy/helpers@7.2.0

## 7.1.0

### Patch Changes

- @lowdefy/helpers@7.1.0

## 7.0.0

### Minor Changes

- 81bd4f0: feat(plugin-posthog): new PostHog product analytics plugin

  A default plugin that wraps the `posthog-js` browser SDK, so no script tag or snippet is
  needed. `posthog-js` is loaded lazily by `PostHogInit`, so an app with `enabled: false`
  never downloads it. Run `PostHogInit` from the app's root `events.onInitAsync`, which runs
  once per app load on whichever page opens first; repeat calls with the same `apiKey` do nothing.

  Adds `PostHogInit`, `PostHogCapture`, `PostHogPageview`, `PostHogCapturePageLeave`,
  `PostHogIdentify`, `PostHogSetPersonProperties`, `PostHogAlias`, `PostHogGroup`,
  `PostHogReset`, `PostHogOptIn`, `PostHogOptOut`, `PostHogFeatureFlag` and
  `PostHogReloadFeatureFlags`, each with a params schema.

  With PostHog disabled every other action is a silent no-op, so analytics can never break an
  app, but invalid params still throw and an action that runs before `PostHogInit` logs a
  console warning. `PostHogIdentify` reads the identity `posthog-js` holds and resets before
  identifying a different person on a shared browser.

  - **Lowdefy semantics** — every event gets `lowdefy_page_id` (the page id, also on a page with a
    path pattern) and `lowdefy_path_params` (the page's path values, `{}` without a pattern).
    Autocaptured clicks, rage clicks and dead clicks also get `lowdefy_block_id`,
    `lowdefy_block_type`, `lowdefy_block_ids`, `lowdefy_option` on a dropdown option, `lowdefy_row`
    and `lowdefy_column` inside a grid, and `lowdefy_text`: the text of the control the click
    reached (a button, menu item, option or label), even when the click lands on its icon, a child
    or a wrapper.
  - **Event failures** — a `lowdefy_event_failed` event is captured when a block or app event fails,
    with ids only, never messages or values, and at most 50 per app load. Failures in the app's
    `onInit` are captured too, although `PostHogInit` runs later in `onInitAsync`. Set
    `captureEventFailures: false` on `PostHogInit` to turn it off.
  - **Click text masking** — on by default. Click text (`$el_text`, `lowdefy_text`, `text` entries in
    `$elements_chain` and `$elements`, `$selected_content` and link targets) is kept only when the
    config of the page it was clicked on, the menus, the i18n messages or the antd locale spell it
    out. Grid and table cell values, options and menu items filled by requests, labels built from
    records and `Dynamic` block output are removed; button, menu, tab, column header and literal
    option labels stay. Element attributes other than structural ones (tag, classes, `class`,
    `role`, `type`, `row-index`, `col-id`, `nth-child`, `nth-of-type`) are removed, including
    `title`, `aria-label` and `data-*`, and `id` is kept only as a block wrapper id. Classes and
    `data-ph-capture-attribute-*` values are not masked, so apps must not build them from data. URLs
    are not masked. Set `maskDataText: false` on `PostHogInit` to send full click text, or
    `options.mask_all_text: true` to send none.
  - **Deployment environments** — `PostHogInit` registers the current environment as the
    `environment` super property on every event, and `posthog.enabled: false` in an environment
    turns PostHog off there (`PostHogInit` behaves as `enabled: false`), alongside the `cron`,
    `email` and `sentry` switches.

  For plugin authors: action plugins receive a `trace` argument for observing completed events and
  the read-only app metadata as `lowdefyApp`; the engine trace gains `isConfigText({ text, pageId })`,
  and `@lowdefy/helpers` exports `filterElementsChain`.

  AutoComplete and PhoneNumberInput render their dropdowns inside the block, like Selector.

### Patch Changes

- a9442cc: Production pages load only the plugin code they use.

  The production client used to ship every block, action, operator and icon the app uses anywhere in one main bundle, and every first visit downloaded all of it. Now the build writes one small module per distinct page type set, and each page loads its own. On the docs app the main bundle drops from 6,016 kB to 1,021 kB (1,778 kB to 332 kB gzipped). A simple page's first load drops from 1,720 kB to 529 kB gzipped.

  - The HTML preloads the page's chunks alongside the main bundle, so the first page does not wait an extra round trip.
  - Content-hashed assets are served with `Cache-Control: public, max-age=31536000, immutable`, on the Node server and in `lowdefy vercel-output`.
  - Lowdefy's plugin packages declare `"sideEffects": ["**/*.css"]`, so a page that uses one block no longer loads the whole package.
  - The build adds the types a page runs without naming them: the operators the `_js` accessors call, and the actions and operators a block runs for events it registers itself (such as `Request` in `Upload` or `SetLocale` in `PageHeaderMenu`), which blocks list in `meta.actions` and `meta.operators`. Plugin blocks that register their own events should list them the same way.
  - A Dynamic block whose content uses a type its `properties.types` did not declare still works: the page loads the full type set and the server logs a warning naming the type to declare.

  No config changes. The dev server is unchanged.

- Updated dependencies [f7fa621]
- Updated dependencies [099d412]
- Updated dependencies [6144814]
- Updated dependencies [db1a4d3]
- Updated dependencies [2595439]
- Updated dependencies [f9e483f]
- Updated dependencies [bfc6a00]
- Updated dependencies [b226c43]
- Updated dependencies [239a3a7]
- Updated dependencies [1766343]
- Updated dependencies [a34939d]
- Updated dependencies [e6302c6]
- Updated dependencies [aa6bb38]
- Updated dependencies [81bd4f0]
  - @lowdefy/helpers@7.0.0
