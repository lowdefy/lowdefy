# Change Log

## 8.1.1

### Patch Changes

- @lowdefy/block-utils@8.1.1
  - @lowdefy/helpers@8.1.1

## 8.1.0

### Patch Changes

- @lowdefy/block-utils@8.1.0
  - @lowdefy/helpers@8.1.0

## 8.0.0

### Major Changes

- 001ae46: feat!: QRScanner reads codes with BarcodeDetector and takes the native QRScanner config

  The web `QRScanner` no longer uses `html5-qrcode`, which has been unmaintained since April 2023. It reads codes with the browser's `BarcodeDetector` where the browser supports the requested types (Chrome on Android, macOS and ChromeOS), and with the `barcode-detector` ponyfill (zxing-wasm) elsewhere (iPhones, Firefox, Windows and Linux). The ponyfill's WebAssembly decoder is served by the app, never a CDN, and only downloaded by browsers that need it; html5-qrcode's 108 KB (gzip) is gone for every browser.

  Its config now matches the native (mobile app) `QRScanner`:

  - `formatsToSupport` is replaced by `types`, with the native names (`qr`, `ean13`, `code128`, …; `databar`, `databar_expanded` and `maxicode` on web only). `formatsToSupport` never took effect in Lowdefy 7, so every scanner read every format.
  - The value and the `onScan` event are `{ data, type }` instead of html5-qrcode's `{ decodedText, result }`.
  - `onScan` fires once per read instead of on every frame a code is in view. A scanner stops after its first read until `reset` is called; `continuous: true` keeps scanning, firing once per code and again for the same code after 2 seconds.
  - New: `onError` (camera permission denied, no camera, camera in use, page not served over https, camera stopped while scanning; the block also shows the message), `reset` method, `deviceId`, `torch`, and the native block's `height` and `prompt`.
  - `disableFlip` is removed. `fps` defaults to 10 (was 2).

  An app that turns on `config.security.contentSecurityPolicy`, or sets a `Content-Security-Policy` header some other way, needs `'wasm-unsafe-eval'` in `script-src` for browsers that use the ponyfill: add it under `config.security.contentSecurityPolicy.directives.script-src`.

  To migrate an app, run `lowdefy upgrade`. Its Lowdefy 8 step, `qrscanner-barcode-detector`, renames `formatsToSupport` to `types`, removes `disableFlip`, adds `continuous: true` where `onScan` expects repeated reads, rewrites reads of `decodedText` and `result.format.formatName` to `data` and `type`, adds `'wasm-unsafe-eval'` to the app's `config.security.contentSecurityPolicy` when it has one, and reports what it cannot rewrite.

  `createScanFilter`, the rules that decide which camera reads fire `onScan`, moves to `@lowdefy/block-utils`, so the web and native `QRScanner` share one copy.

  The dev server now lets Vite serve files from the workspace of each linked (`link:`) package, so a linked plugin's `?url` imports (such as QRScanner's decoder) load in development.

- 7fb300c: feat(deps)!: Update React to 19

  Lowdefy apps now run on React 19.3.1 (was 18.2.0). `@lowdefy/server` and `@lowdefy/server-dev` give every app its React, and every block plugin in the app, custom and local plugins included, renders with that same copy. So custom blocks now run on React 19, whatever React version the plugin itself declares.

  The Lowdefy block plugins declare `react: ^19` and `react-dom: ^19` as peer dependencies, in place of `>=18`. They no longer support React 18. `@lowdefy/blocks-antd-x` declares `antd: ^6` in place of an exact antd version.

  **What breaks in custom blocks.** React 19 removed some long-deprecated APIs. Check your custom block plugins for:

  - **`defaultProps` on function components is silently ignored.** Nothing crashes, but the props lose their defaults, so a block can render with `undefined` where it used to get a default. Move the defaults into the props destructuring: `function MyBlock({ size = 'medium' })`. Class components still support `defaultProps`.
  - **`propTypes` is ignored.** Checks no longer run; remove them.
  - **`ReactDOM.render`, `ReactDOM.hydrate` and `unmountComponentAtNode` are removed.** Use `createRoot` from `react-dom/client` and `root.unmount()`.
  - **`ReactDOM.findDOMNode` is removed.** Use a ref on the DOM element.
  - **String refs (`ref="input"`) are removed.** Use `useRef` or a callback ref.
  - **Legacy context (`contextTypes`, `childContextTypes`, `getChildContext`) is removed.** Use `React.createContext`.
  - **`react-dom/test-utils` is removed.** Import `act` from `react`.
  - **Third-party libraries that only support React 18** may fail to render or log errors. Update them to a release that supports React 19.

  `forwardRef` still works but is deprecated: function components now receive `ref` as a normal prop, and Lowdefy's own blocks no longer use `forwardRef`. Declare `react: ^19` and `react-dom: ^19` as peer dependencies of your block plugin, not as dependencies.

### Patch Changes

- Updated dependencies [4b9ca6f]
- Updated dependencies [703df9f]
- Updated dependencies [e8c75a6]
- Updated dependencies [b11f2c3]
- Updated dependencies [dd3163c]
- Updated dependencies [8a32878]
- Updated dependencies [39af6d4]
- Updated dependencies [995cbe1]
- Updated dependencies [b2393dc]
- Updated dependencies [d4149d8]
- Updated dependencies [0123e77]
- Updated dependencies [dbe199f]
- Updated dependencies [0071735]
- Updated dependencies [b1281ee]
- Updated dependencies [386242c]
- Updated dependencies [0541574]
- Updated dependencies [787fbde]
- Updated dependencies [001ae46]
- Updated dependencies [7fb300c]
- Updated dependencies [fbc931f]
  - @lowdefy/helpers@8.0.0
  - @lowdefy/block-utils@8.0.0

## 7.4.0

### Patch Changes

- @lowdefy/block-utils@7.4.0

## 7.3.0

### Patch Changes

- @lowdefy/block-utils@7.3.0

## 7.2.0

### Patch Changes

- Updated dependencies [f0209f6]
- Updated dependencies [a461f7c]
  - @lowdefy/block-utils@7.2.0

## 7.1.0

### Patch Changes

- @lowdefy/block-utils@7.1.0

## 7.0.0

### Patch Changes

- a9442cc: Production pages load only the plugin code they use.

  The production client used to ship every block, action, operator and icon the app uses anywhere in one main bundle, and every first visit downloaded all of it. Now the build writes one small module per distinct page type set, and each page loads its own. On the docs app the main bundle drops from 6,016 kB to 1,021 kB (1,778 kB to 332 kB gzipped). A simple page's first load drops from 1,720 kB to 529 kB gzipped.

  - The HTML preloads the page's chunks alongside the main bundle, so the first page does not wait an extra round trip.
  - Content-hashed assets are served with `Cache-Control: public, max-age=31536000, immutable`, on the Node server and in `lowdefy vercel-output`.
  - Lowdefy's plugin packages declare `"sideEffects": ["**/*.css"]`, so a page that uses one block no longer loads the whole package.
  - The build adds the types a page runs without naming them: the operators the `_js` accessors call, and the actions and operators a block runs for events it registers itself (such as `Request` in `Upload` or `SetLocale` in `PageHeaderMenu`), which blocks list in `meta.actions` and `meta.operators`. Plugin blocks that register their own events should list them the same way.
  - A Dynamic block whose content uses a type its `properties.types` did not declare still works: the page loads the full type set and the server logs a warning naming the type to declare.

  No config changes. The dev server is unchanged.

- Updated dependencies [99a4f35]
- Updated dependencies [1227e62]
- Updated dependencies [6144814]
- Updated dependencies [cb3551c]
- Updated dependencies [575a5ee]
- Updated dependencies [36f864c]
- Updated dependencies [239a3a7]
- Updated dependencies [49490b6]
- Updated dependencies [a79fb1d]
- Updated dependencies [08f76bb]
- Updated dependencies [a9442cc]
- Updated dependencies [3c2258c]
- Updated dependencies [3eb3691]
- Updated dependencies [537bf54]
  - @lowdefy/block-utils@7.0.0

## 6.1.0

### Patch Changes

- Updated dependencies [ea69869]
- Updated dependencies [1d3a0b8]
  - @lowdefy/block-utils@6.1.0

## 6.0.0

### Patch Changes

- 28cb944: feat: Dev server docs and MCP endpoint for AI coding agents

  The dev server now always serves documentation for everything installed in your project — every block, operator, action, connection and request type, from core plugins and your own local plugins — plus the full Lowdefy docs as markdown.

  **Docs API and MCP endpoint (`@lowdefy/server-dev`)**

  - Plain GET routes under `/lowdefy-docs`: list all available types per kind, JSON schemas per type, block usage examples, docs pages as markdown, and search.
  - An MCP endpoint (streamable HTTP) at `/lowdefy-docs/mcp` exposing the same as tools (`lowdefy_list_types`, `lowdefy_get_schema`, `lowdefy_get_examples`, `lowdefy_get_doc`, ...) so agents like Claude Code can look up exact type contracts instead of guessing.
  - The `/lowdefy-docs` page path prefix is now reserved in dev.

  **Discovery build artifacts (`@lowdefy/build`)**

  - Dev builds now write `plugins/availableTypes.json` (every installed type, used or not) and `plugins/connectionSchemas.json` + `plugins/requestSchemas.json` (collected from connection definitions).
  - Fixed custom/local plugin schemas being silently missing from all schema maps — plugin modules now also resolve from the server directory.

  **Docs content package (`@lowdefy/docs-content`)**

  - New package shipping the Lowdefy docs extracted as markdown with a manifest, generated from the docs app build (`pnpm docs:content`).

  **Block plugins**

  - Block packages now publish their `gallery.yaml`/`examples.yaml`/`tests.yaml` files in `dist/`, so the docs API can serve real examples.
  - @lowdefy/block-utils@6.0.0

## 5.6.0

### Patch Changes

- @lowdefy/block-utils@5.6.0

## 5.5.1

### Patch Changes

- @lowdefy/block-utils@5.5.1

## 5.5.0

### Patch Changes

- @lowdefy/block-utils@5.5.0

## 5.4.0

### Patch Changes

- Updated dependencies [0108f38]
  - @lowdefy/block-utils@5.4.0

## 5.3.0

### Patch Changes

- @lowdefy/block-utils@5.3.0

## 5.2.0

### Patch Changes

- @lowdefy/block-utils@5.2.0

## 5.1.0

### Patch Changes

- @lowdefy/block-utils@5.1.0

## 5.0.0

### Major Changes

- 29eb199c7f: Restructure block metadata from component static properties to dedicated `meta.js` files.

  ### Breaking Changes
  - **`schema.js` renamed to `meta.js`**: Block definitions moved from `schema.js` to `meta.js`. The `meta.js` files export `category`, `icons`, `valueType`, `cssKeys`, `events`, and `properties` (JSON Schema).
  - **`schemas.js` barrel renamed to `metas.js`**: Block packages export `./metas` instead of `./schemas`.
  - **`.meta` removed from components**: Block components no longer have a `.meta` static property. Metadata is loaded from the `blockMetas.json` build artifact at runtime.
  - **`blockMetas.json` build artifact**: The build pipeline writes `plugins/blockMetas.json` containing category, valueType, and initValue for each block type.
  - **`buildBlockSchema(meta)`**: New function in `@lowdefy/block-utils` generates complete JSON Schema from meta objects with operator support and CSS slot key validation.

- f430f02dde: Replace auto-generated `types.json` with source `types.js` files in all plugin packages.

  ### Breaking Changes
  - **Plugin type resolution**: Plugin types are now read from source `types.js` files instead of auto-generated `types.json`. Block packages derive types from their `metas.js` barrel using the `extractBlockTypes` helper.
  - **`extract-plugin-types` script removed**: The build-time extraction script in `@lowdefy/node-utils` has been deleted. Each plugin package maintains its own `types.js`.

- f430f02dde: Migrate all blocks from `defaultProps` to `withBlockDefaults` wrapper for React 19 compatibility.

  ### Breaking Changes
  - **`defaultProps` removed**: React 19 silently ignores `defaultProps` on function components. All ~101 block components now use a `withBlockDefaults` wrapper from `@lowdefy/block-utils`.
  - **`withBlockDefaults` API**: New export from `@lowdefy/block-utils` that wraps block components with default property injection. Antd blocks use `withTheme` which absorbs defaults; non-antd blocks use the generic wrapper.

- f430f02dde: Replace the Less/Emotion styling system with unified `style` and `class` properties using `.` prefixed CSS slot keys.

  ### Breaking Changes
  - **Less removed**: `.less` files are no longer supported. All styling uses CSS, CSS Modules, or Tailwind utilities.
  - **`makeCssClass` removed**: Blocks no longer call `methods.makeCssClass()`. They receive `classNames` and `styles` objects as props, keyed by CSS slot names (`element`, `icon`, `header`, `body`, etc.).
  - **`mediaToCssObject` removed** from `@lowdefy/block-utils`.
  - **`style` replaces `styles`**: The `style` (singular) property handles all styling. Using `styles` (plural) throws a `ConfigError`.
  - **`class` property added**: New `class` property for CSS classes (Tailwind utilities, custom classes). Supports string, array, or object with `.` slot keys.
  - **`properties.style` moved**: Block-specific `properties.style` maps to `style: { .element }` at build time.
  - **Inline style props removed**: `headerStyle`, `bodyStyle`, `maskStyle`, `contentWrapperStyle`, `contentStyle`, `labelStyle`, `valueStyle`, `tabBarStyle`, `overlayStyle` are replaced by CSS slot keys (e.g., `style: { .header }`, `style: { .body }`).

  ### CSS Slot Keys

  `.` prefixed keys target specific parts of a block:

  | Key                                | Target                                                  |
  | ---------------------------------- | ------------------------------------------------------- |
  | `.block`                           | Layout wrapper (grid column)                            |
  | `.element`                         | Component root element                                  |
  | `.header`, `.body`, `.cover`, etc. | Antd semantic sub-elements (declared in `meta.cssKeys`) |

  Flat shorthand (no `.` keys) maps to `.block`:

  ```yaml
  # These are equivalent:
  style: { marginTop: 20 }
  style:
    .block: { marginTop: 20 }
  ```

### Patch Changes

- Updated dependencies [29eb199c7f]
- Updated dependencies [130a569d36]
- Updated dependencies [f430f02dde]
- Updated dependencies [f430f02dde]
  - @lowdefy/block-utils@5.0.0

## 4.7.3

### Patch Changes

- @lowdefy/block-utils@4.7.3

## 4.7.2

### Patch Changes

- @lowdefy/block-utils@4.7.2

## 4.7.1

### Patch Changes

- @lowdefy/block-utils@4.7.1

## 4.7.0

### Patch Changes

- @lowdefy/block-utils@4.7.0

## 4.6.0

### Patch Changes

- Updated dependencies [aa0d6d363e]
  - @lowdefy/block-utils@4.6.0

## 4.5.2

### Patch Changes

- @lowdefy/block-utils@4.5.2

## 4.5.1

### Patch Changes

- @lowdefy/block-utils@4.5.1

## 4.5.0

### Patch Changes

- @lowdefy/block-utils@4.5.0

## 4.4.0

### Patch Changes

- @lowdefy/block-utils@4.4.0

## 4.3.2

### Patch Changes

- @lowdefy/block-utils@4.3.2

## 4.3.1

### Patch Changes

- @lowdefy/block-utils@4.3.1

## 4.3.0

### Patch Changes

- @lowdefy/block-utils@4.3.0

## 4.2.2

### Patch Changes

- @lowdefy/block-utils@4.2.2

## 4.2.1

### Patch Changes

- a1f47d97c: Fix Github actions release.
- Updated dependencies [a1f47d97c]
  - @lowdefy/block-utils@4.2.1

## 4.2.0

### Patch Changes

- @lowdefy/block-utils@4.2.0

## 4.1.0

### Patch Changes

- @lowdefy/block-utils@4.1.0

## 4.0.2

### Patch Changes

- @lowdefy/block-utils@4.0.2

## 4.0.1

### Patch Changes

- @lowdefy/block-utils@4.0.1

## 4.0.0

### Patch Changes

- @lowdefy/block-utils@4.0.0

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [4.0.0-rc.15](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.14...v4.0.0-rc.15) (2023-12-05)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.14](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.12...v4.0.0-rc.14) (2023-11-17)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.13](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.12...v4.0.0-rc.13) (2023-11-17)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.12](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.11...v4.0.0-rc.12) (2023-10-19)

### Bug Fixes

- Deepsource style fixes. ([e0804b8](https://github.com/lowdefy/lowdefy/commit/e0804b87999e6d812f2d2378770ed214d4264142))

# [4.0.0-rc.11](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.10...v4.0.0-rc.11) (2023-10-06)

### Bug Fixes

- **deps:** Dependencies patch updates. ([adcd80a](https://github.com/lowdefy/lowdefy/commit/adcd80afe8c752e15c900b88eb4d9be8526c7bcd))
- **deps:** Update dependency html5-qrcode to v2.3.8 ([534e02a](https://github.com/lowdefy/lowdefy/commit/534e02aab27b4c6aa24e14cba5c7076050a26c52))

# [4.0.0-rc.10](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.9...v4.0.0-rc.10) (2023-07-26)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.9](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.8...v4.0.0-rc.9) (2023-05-31)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.8](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.7...v4.0.0-rc.8) (2023-05-19)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.7](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.6...v4.0.0-rc.7) (2023-03-24)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.6](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.5...v4.0.0-rc.6) (2023-03-20)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.5](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.4...v4.0.0-rc.5) (2023-02-24)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.4](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.3...v4.0.0-rc.4) (2023-02-21)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.3](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.2...v4.0.0-rc.3) (2023-02-21)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.2](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.1...v4.0.0-rc.2) (2023-02-17)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-rc.1](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.0...v4.0.0-rc.1) (2023-02-17)

### Bug Fixes

- **deps:** Update emotion css dependencies. ([7cc5588](https://github.com/lowdefy/lowdefy/commit/7cc5588d5936e7514f2e2a3400ce18f98d92586d))
- **tests:** Fix jest mocks for es modules in connections. ([e3fadb2](https://github.com/lowdefy/lowdefy/commit/e3fadb2e4fe3bb4948b5f12a752f9356f20e8eb7))

# [4.0.0-rc.0](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.37...v4.0.0-rc.0) (2023-01-05)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-alpha.37](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.36...v4.0.0-alpha.37) (2022-12-07)

### Bug Fixes

- **blocks-qr:** Don't call start and stop if scanner is not running. ([2e6c1fe](https://github.com/lowdefy/lowdefy/commit/2e6c1fe3017a4e36ea50922c2ff569ad275e261c))

# [4.0.0-alpha.36](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.35...v4.0.0-alpha.36) (2022-10-14)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-alpha.35](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.34...v4.0.0-alpha.35) (2022-10-05)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-alpha.34](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.33...v4.0.0-alpha.34) (2022-09-30)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-alpha.33](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.32...v4.0.0-alpha.33) (2022-09-22)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-alpha.32](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.31...v4.0.0-alpha.32) (2022-09-22)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-alpha.31](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.30...v4.0.0-alpha.31) (2022-09-21)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-alpha.30](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.29...v4.0.0-alpha.30) (2022-09-17)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-alpha.29](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.28...v4.0.0-alpha.29) (2022-09-13)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-alpha.28](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.27...v4.0.0-alpha.28) (2022-09-12)

**Note:** Version bump only for package @lowdefy/blocks-qr

# [4.0.0-alpha.27](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.26...v4.0.0-alpha.27) (2022-09-08)

### Bug Fixes

- **blocks-qr:** Change formatsToSupport enum to handle strings. ([7794dee](https://github.com/lowdefy/lowdefy/commit/7794deed9e63bcd281a7fa61ce101f31f3a7f1bb))

### Features

- **blocks-qr:** Add inactiveByDefault property to README and schema. ([cb4b780](https://github.com/lowdefy/lowdefy/commit/cb4b780187346c167ced524eea1d1d149549ee79))
- **blocks-qr:** Add QRScanner block. ([5778234](https://github.com/lowdefy/lowdefy/commit/5778234f366a030d055f0e1a604cfa27f47617ac))
- **blocks-qr:** Update README and schema for QRScanner. ([53f216d](https://github.com/lowdefy/lowdefy/commit/53f216d0b8631ba322a75d096e487276cdac0e8e))
