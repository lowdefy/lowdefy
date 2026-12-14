---
'@lowdefy/blocks-markdown': patch
'@lowdefy/blocks-antd': patch
'@lowdefy/docs': patch
---

feat(blocks-markdown): Readable Markdown typography and code blocks that follow the app theme

The `Markdown`, `DangerousMarkdown` and `MarkdownWithCode` blocks now style their content for reading:

- Headings are bold and have space above them. The Tailwind preflight had reset them to normal weight, so a heading looked like large body text. The underline under `h1` and `h2` is gone.
- Text follows the font size and line height of the block's container. Before, the line height was fixed to Ant Design's, so a page could not set a larger reading size. Inline code and code blocks are set at 0.875em of the text around them.
- Inline code has a visible background and border. Its background used to be `colorBgLayout`, the same colour as a page's layout, so it often disappeared.
- Links are underlined, so they read as links without relying on colour.
- Blockquotes, list markers and table headers are styled.

`MarkdownWithCode` code blocks drop the `github` and `a11yDark` highlight themes. The code block now takes its background, border, radius and text colour from the app's Ant Design tokens. Its syntax colours keep at least 4.5:1 contrast in both light and dark mode, and strings are no longer red. Code blocks in `Markdown` and `DangerousMarkdown` get the same frame.

fix(blocks-antd): The `PageSiderMenu` logo no longer slides under the header controls on a phone

The logo could shrink to nothing at phone widths, and its 30px right margin then ran under the search box. It keeps its size now. Its phone margins match its other margins, and wider screens are unchanged. `PageHeaderMenu`'s logo no longer shrinks either.

docs: Readability pass on the docs site

- Prose is 16px in a narrower column.
- Wide screens get an "On this page" list that follows the scroll.
- Links and breadcrumbs have AA contrast in light and dark mode.
- Block gallery examples show their config open.
- Previous and next are link cards.
- Pages no longer get cut off on a phone.
