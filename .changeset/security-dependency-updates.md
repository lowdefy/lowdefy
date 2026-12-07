---
'@lowdefy/build': patch
'@lowdefy/server': patch
'@lowdefy/server-dev': patch
'@lowdefy/server-e2e': patch
'@lowdefy/ai-utils': patch
'@lowdefy/block-utils': patch
'@lowdefy/blocks-basic': patch
'@lowdefy/blocks-markdown': patch
'lowdefy': patch
---

chore(deps): Security improvements for the server, build, CLI and block dependencies

Updates dependencies to releases that carry security improvements:

- `hono` 4.13.14 to 4.13.23 and `@hono/node-server` 2.1.3 to 2.1.11 in the production, dev and e2e servers.
- `tar` 7.5.21 to 8.1.2 in the build and the CLI. Version 8 has a new API, so GitHub module tarballs (`extractTarball`) and server tarballs from npm (`fetchNpmTarball`) are now unpacked with `extract()`. The CLI still unpacks in strict mode, and both extract the same files as before.
- `glob` 14.0.5 to 14.0.6 in `@lowdefy/ai-utils`.
- `next` 15.5.28 to 15.5.29 for the website.
- `dompurify` 3.4.17 to 3.5.0 in `@lowdefy/block-utils`, `@lowdefy/blocks-basic` and `@lowdefy/blocks-markdown`, and for the website.
- Transitive `cross-spawn`, `fast-xml-parser`, `minimatch` 11, `tar` 7 and `terser` are lifted to their patched releases through workspace overrides.
