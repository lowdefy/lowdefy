---
'@lowdefy/block-utils': patch
'@lowdefy/blocks-markdown': patch
'@lowdefy/journey-headless': patch
'@lowdefy/build': patch
'@lowdefy/server': patch
'@lowdefy/server-dev': patch
'@lowdefy/server-e2e': patch
'lowdefy': patch
---

chore(deps): Dependency security updates for v8

Updates dependencies to releases that carry security improvements:

- `dompurify` 3.4.17 to 3.5.1 in `@lowdefy/block-utils`, `@lowdefy/blocks-markdown` and `@lowdefy/journey-headless`, and for the website.
- `tar` 8.1.2 to 8.1.5 in the build and the CLI.
- `@vercel/nft` 1.11.1 to 1.11.22 in the CLI, which moves its `glob` to 14.0.7 or later.
- `ws` 8.22.2 to 8.23.1 in the production, dev and e2e servers.
- Transitive `cross-spawn` (7.1.1), `fast-xml-parser` (5.12.1), `minimatch` 11 (11.0.10), `node-forge` (1.4.4), `tar` 7 (7.5.24), `terser` (5.51.3) and `ws` 7 (7.5.14) are lifted to these releases or later through workspace overrides.
