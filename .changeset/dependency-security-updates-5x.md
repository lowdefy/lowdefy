---
'lowdefy': patch
'@lowdefy/build': patch
'@lowdefy/server': patch
'@lowdefy/server-dev': patch
'@lowdefy/ajv': patch
'@lowdefy/nunjucks': patch
'@lowdefy/block-utils': patch
'@lowdefy/actions-pdf-make': patch
'@lowdefy/blocks-basic': patch
'@lowdefy/blocks-diff': patch
'@lowdefy/blocks-echarts': patch
'@lowdefy/blocks-markdown': patch
'@lowdefy/blocks-tiptap': patch
'@lowdefy/connection-axios-http': patch
'@lowdefy/connection-knex': patch
'@lowdefy/connection-mongodb': patch
'@lowdefy/connection-stripe': patch
'@lowdefy/operators-uuid': patch
'@lowdefy/operators-yaml': patch
'@lowdefy/plugin-aws': patch
---

Dependency security updates for the 5.x line. Each pinned dependency moves to a release with published security fixes inside the major version it was already on, so apps on 5.x behave as before.

- The server and dev server: `next` 16.4.5 (from 16.1.6), `next-auth` 4.24.15 (from 4.24.10) and `@sentry/nextjs` 8.55.2.
- The CLI unpacks the server package with `tar` 8.0.2 in place of `decompress`, which has no release with its security fixes. The build unpacks GitHub modules with the same `tar` 8.0.2 (from 6.2.1). `tar` 8 needs Node 22 or later, so `lowdefy build` and `lowdefy dev` need Node 22 or later from this release.
- Across the plugins and utilities: `axios` 1.20.0, `dompurify` 3.5.0, `ajv` 8.18.0, `yaml` 2.8.3, `js-yaml` 4.3.2, `uuid` 13.0.2, `webpack` 5.104.1, `postcss` 8.5.23, `picomatch` 4.0.4, `echarts` 6.1.0, `mysql2` 3.23.1, `stripe` 14.25.0, `pdfmake` 0.2.23, `react-syntax-highlighter` 15.6.6, the `@tiptap` packages 2.27.3 and the AWS S3 packages 3.1030.0.

The 5.x line is now released from the `v5` branch under the npm dist-tag `latest-5`.
