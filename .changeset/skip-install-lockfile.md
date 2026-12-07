---
'@lowdefy/node-utils': patch
'lowdefy': patch
---

fix(cli): Install the server again when its lockfile changed since the last install

A Vercel or CI build that restored the server's `node_modules` from its cache skipped both server installs, while pnpm installed on its own before `pnpm run build:lowdefy` with the reset `package.json`: it removed the app's plugins and wrote a lockfile without them, and the next `pnpm run build:client` failed with `ERR_PNPM_OUTDATED_LOCKFILE`. Each install now records a hash of the lockfile it wrote, and an install whose lockfile has changed or gone is no longer skipped. `lowdefy build` and `lowdefy emails` also run the server's build scripts without pnpm's check before `pnpm run`, so a rebuild with unchanged plugins still installs nothing.
