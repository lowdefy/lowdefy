---
'@lowdefy/node-utils': patch
'lowdefy': patch
---

fix(cli): Install the server again when its lockfile changed

A Vercel or CI build that restored the server's `node_modules` from its cache skipped both server installs, while pnpm installed on its own before `pnpm run build:lowdefy` with the reset `package.json`: it removed the app's plugins and wrote a lockfile without them, and the next `pnpm run build:client` failed with `ERR_PNPM_OUTDATED_LOCKFILE`. Each install now records a hash of the lockfile it wrote, and no install is skipped once the lockfile has changed or gone. `lowdefy build` and `lowdefy emails` run `build:lowdefy` without pnpm's check before `pnpm run`, and their second install skips only on an exact match, so the lockfile always matches the final `package.json`. A rebuild with unchanged plugins still installs nothing. A server installed by an earlier version installs once more, since its install state has no lockfile hash.
