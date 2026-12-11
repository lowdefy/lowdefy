# @lowdefy/blocks-captcha

## 8.1.1

### Patch Changes

- @lowdefy/block-utils@8.1.1

## 8.1.0

### Patch Changes

- @lowdefy/block-utils@8.1.0

## 8.0.0

### Major Changes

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

- Updated dependencies [703df9f]
- Updated dependencies [b11f2c3]
- Updated dependencies [dd3163c]
- Updated dependencies [39af6d4]
- Updated dependencies [995cbe1]
- Updated dependencies [b2393dc]
- Updated dependencies [dbe199f]
- Updated dependencies [001ae46]
- Updated dependencies [7fb300c]
- Updated dependencies [fbc931f]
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
