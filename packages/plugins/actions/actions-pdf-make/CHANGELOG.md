# Change Log

## 8.1.1

### Patch Changes

- @lowdefy/helpers@8.1.1

## 8.1.0

### Patch Changes

- @lowdefy/helpers@8.1.0

## 8.0.0

### Major Changes

- c920596: fix(deps)!: Update pdfmake to 0.3.14

  The `PdfMake` action now builds PDFs with pdfmake 0.3. Its params are unchanged (`docDefinition`, `filename`, `fonts`, `tableLayouts`), and every 0.3 document definition feature can be used in `docDefinition`, including `section` nodes, `snakingColumns`, `verticalAlignment` on table cells, `tableAlignment`, `outline` bookmarks and styles that `extends` other styles.

  **`pageBreakBefore` keeps its arguments in Lowdefy.** pdfmake 0.3 changed the `pageBreakBefore` function from `(currentNode, followingNodesOnPage, nodesOnNextPage, previousNodesOnPage)` to `(currentNode, nodeContainer)`, where `nodeContainer` only has methods such as `getFollowingNodesOnPage()`. Operators cannot call methods, so in a `_function` the second argument would have read as an empty object. The action calls those methods and passes the three lists as before, so a `pageBreakBefore` written with `_function` and `_args: 1`, `_args: 2` or `_args: 3` keeps working. Ignore the 0.3 signature in the pdfmake docs.

  **Existing documents may lay out differently.** pdfmake 0.3 fixes many layout bugs and ships Roboto 3.016. Most text is placed exactly as before. These differences showed up when comparing documents built with 0.2.7 and 0.3.14:

  - **`pageBreakBefore` rules take effect where 0.2.7 ignored them.** pdfmake 0.2.7 reported the wrong nodes to the function in some places, so a "no orphan headline" rule could leave a headline alone at the bottom of a page. With 0.3 the headline moves to the next page, which can change the page count.
  - **An image with `cover` no longer jumps to a new page** and leaves the rest of the page blank.
  - **Tables with percentage column widths mixed with `auto` or `*` columns** have slightly different column widths.
  - **Tables stacked with a negative top margin and an empty header row**, as in the invoice example in the `PdfMake` docs, sit about 12pt lower.
  - **Reversed numbered lists that contain a nested list** start at the right number (3, 2, 1 instead of 4, 3, 1).
  - **Justified text with bold, italic or underlined fragments** has slightly different word spacing.

  The pdfmake changelog lists more fixes to tables that break across pages, unbreakable blocks, list markers and text decoration, and an invalid colour name now renders black instead of the previous valid colour.

  Other changes:

  - **The action waits for the PDF.** It finishes when the file is handed to the browser to download, so actions after it run after the download starts. An error while building the PDF, such as a font that is not defined or an image URL that fails to load, now fails the action and runs its `catch` actions. Before, the action finished straight away and the error only showed in the browser console.
  - **`Roboto` stays available when you pass `fonts`.** Fonts in `fonts` are added to the bundled Roboto font instead of replacing it. A document that uses `font: Roboto` with a `fonts` param that does not define it failed with 0.2.7 and now works. Define `Roboto` in `fonts` to replace it.
  - Image and font URLs are downloaded by the user's browser with `fetch`, as they were with `XMLHttpRequest` before, so the server that hosts them must still allow cross-origin requests from your app. The action sets no URL access policy, since the download runs with the user's own network access.

### Patch Changes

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

## 7.3.0

## 7.2.0

## 7.1.0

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

## 6.1.0

## 6.0.0

## 5.6.0

## 5.5.1

## 5.5.0

## 5.4.0

## 5.3.0

## 5.2.0

## 5.1.0

## 5.0.0

### Major Changes

- f430f02dde: Replace auto-generated `types.json` with source `types.js` files in all plugin packages.

  ### Breaking Changes
  - **Plugin type resolution**: Plugin types are now read from source `types.js` files instead of auto-generated `types.json`. Block packages derive types from their `metas.js` barrel using the `extractBlockTypes` helper.
  - **`extract-plugin-types` script removed**: The build-time extraction script in `@lowdefy/node-utils` has been deleted. Each plugin package maintains its own `types.js`.

## 4.7.3

## 4.7.2

## 4.7.1

## 4.7.0

## 4.6.0

## 4.5.2

## 4.5.1

## 4.5.0

## 4.4.0

## 4.3.2

## 4.3.1

## 4.3.0

## 4.2.2

## 4.2.1

### Patch Changes

- a1f47d97c: Fix Github actions release.

## 4.2.0

## 4.1.0

## 4.0.2

## 4.0.1

## 4.0.0

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [4.0.0-rc.15](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.14...v4.0.0-rc.15) (2023-12-05)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.14](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.12...v4.0.0-rc.14) (2023-11-17)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.13](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.12...v4.0.0-rc.13) (2023-11-17)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.12](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.11...v4.0.0-rc.12) (2023-10-19)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.11](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.10...v4.0.0-rc.11) (2023-10-06)

### Bug Fixes

- **deps:** Dependencies patch updates. ([adcd80a](https://github.com/lowdefy/lowdefy/commit/adcd80afe8c752e15c900b88eb4d9be8526c7bcd))

# [4.0.0-rc.10](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.9...v4.0.0-rc.10) (2023-07-26)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.9](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.8...v4.0.0-rc.9) (2023-05-31)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.8](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.7...v4.0.0-rc.8) (2023-05-19)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.7](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.6...v4.0.0-rc.7) (2023-03-24)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.6](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.5...v4.0.0-rc.6) (2023-03-20)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.5](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.4...v4.0.0-rc.5) (2023-02-24)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.4](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.3...v4.0.0-rc.4) (2023-02-21)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.3](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.2...v4.0.0-rc.3) (2023-02-21)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.2](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.1...v4.0.0-rc.2) (2023-02-17)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-rc.1](https://github.com/lowdefy/lowdefy/compare/v4.0.0-rc.0...v4.0.0-rc.1) (2023-02-17)

### Bug Fixes

- **deps:** Dependencies minor version updates ([e50ec30](https://github.com/lowdefy/lowdefy/commit/e50ec30a8bf7dcd38d3ca4cbf68907935939f088))

# [4.0.0-rc.0](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.37...v4.0.0-rc.0) (2023-01-05)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.37](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.36...v4.0.0-alpha.37) (2022-12-07)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.36](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.35...v4.0.0-alpha.36) (2022-10-14)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.35](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.34...v4.0.0-alpha.35) (2022-10-05)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.34](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.33...v4.0.0-alpha.34) (2022-09-30)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.33](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.32...v4.0.0-alpha.33) (2022-09-22)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.32](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.31...v4.0.0-alpha.32) (2022-09-22)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.31](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.30...v4.0.0-alpha.31) (2022-09-21)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.30](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.29...v4.0.0-alpha.30) (2022-09-17)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.29](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.28...v4.0.0-alpha.29) (2022-09-13)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.28](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.27...v4.0.0-alpha.28) (2022-09-12)

**Note:** Version bump only for package @lowdefy/actions-pdf-make

# [4.0.0-alpha.27](https://github.com/lowdefy/lowdefy/compare/v4.0.0-alpha.26...v4.0.0-alpha.27) (2022-09-08)

### Features

- **plugins:** Add actions-pdf-make. ([f9b30e4](https://github.com/lowdefy/lowdefy/commit/f9b30e45dc1672dbb0314e65dd5c7428720a4b13))
