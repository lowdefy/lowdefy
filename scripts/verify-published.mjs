#!/usr/bin/env node

/*
  Copyright 2020-2026 Lowdefy, Inc

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/

/**
 * Idempotent release gate.
 *
 * Asserts that every publishable workspace package is live on npm at the
 * version in its local package.json. This is the source of truth for whether a
 * release succeeded — not the exit code of `changeset publish`, which exits
 * non-zero when any one package fails (after publishing the rest) and so cannot
 * say which packages are missing.
 *
 * - All packages present at their local version -> exit 0 (release complete,
 *   including a rerun, where publish skips the versions already on npm).
 * - Any package missing its version -> exit 1 (a real failure: a missing trusted
 *   publisher, a network error, etc. — rerun after fixing to recover).
 *
 * A version npm accepted can take minutes to become readable. Releases from 7.2.0 to 8.1.0
 * each had packages still unreadable five minutes after publishing, one for over seven
 * minutes, so the check waits up to twenty. A package npm refused with E404 (no trusted
 * publisher) will never appear, so when PUBLISH_LOG names the publish step's output and it
 * shows that refusal, the check fails as soon as the refused package is confirmed missing.
 *
 * The publishable set mirrors what `changeset publish` targets: every non-private
 * workspace package, minus the `ignore` list in .changeset/config.json.
 */

import { readFileSync } from 'node:fs';

import getPublishablePackages from './lib/getPublishablePackages.mjs';
import readRefusedPackages from './lib/readRefusedPackages.mjs';

// About twenty minutes. The version endpoint is not cached by npm's CDN (cf-cache-status
// DYNAMIC), so the delay is npm's own and only waiting helps.
const RETRIES = 80;
const RETRY_DELAY_MS = 15000;
const CONCURRENCY = 10;
const REGISTRY = (process.env.npm_config_registry ?? 'https://registry.npmjs.org').replace(
  /\/$/,
  ''
);

async function isPublished({ name, version }) {
  // The version manifest endpoint is a single lightweight request: 200 = live, 404 = not there.
  try {
    const response = await fetch(`${REGISTRY}/${name}/${version}`, { cache: 'no-store' });
    return response.status === 200;
  } catch {
    // Network/registry error — treat as not-yet-confirmed and let the retry loop reassess.
    return false;
  }
}

async function findMissing(packages) {
  const remaining = [...packages];
  const missing = [];
  async function worker() {
    let pkg;
    while ((pkg = remaining.pop())) {
      if (!(await isPublished(pkg))) missing.push(pkg);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return missing;
}

function formatPackages(packages) {
  return packages.map((pkg) => `  ${pkg.name}@${pkg.version}`).join('\n');
}

const packages = getPublishablePackages();
const refused = process.env.PUBLISH_LOG
  ? readRefusedPackages({ log: readFileSync(process.env.PUBLISH_LOG, 'utf8') })
  : new Set();
let missing = packages;

for (let attempt = 1; attempt <= RETRIES && missing.length > 0; attempt += 1) {
  missing = await findMissing(missing);
  if (missing.some((pkg) => refused.has(pkg.name))) break;
  if (missing.length > 0 && attempt < RETRIES) {
    // Freshly published versions can lag in the registry — wait and re-check.
    const names = missing.length <= 5 ? `: ${missing.map((pkg) => pkg.name).join(', ')}` : '';
    console.log(
      `Waiting for ${missing.length} package(s) to appear on npm (attempt ${attempt}/${RETRIES})${names}...`
    );
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
}

if (missing.length > 0) {
  const refusedMissing = missing.filter((pkg) => refused.has(pkg.name));
  const unreadable = missing.filter((pkg) => !refused.has(pkg.name));
  if (refusedMissing.length > 0) {
    console.error(
      `npm refused these packages with \`E404 Not Found - PUT\`:\n${formatPackages(refusedMissing)}\n\nTheir npm trusted publisher is missing or expired: run \`pnpm release:trusted-publishers\`, then re-run the failed jobs within 2 days. See "When a release fails with E404" in code-docs/releasing.md.`
    );
  }
  if (unreadable.length > 0) {
    console.error(
      `${refusedMissing.length > 0 ? '\n' : ''}These packages are not readable on npm at their release version yet:\n${formatPackages(unreadable)}\n\nIf the "Publish to npm" step shows no error for them, npm accepted them and is slow to show them: re-run the failed jobs once \`npm view <package>@<version>\` finds them. The publish step skips what is already on npm.`
    );
  }
  process.exit(1);
}

console.log(
  `All ${packages.length} publishable packages are live on npm at their release version.`
);
