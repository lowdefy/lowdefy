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
 * Asserts that every publishable workspace package is on npm at the version in
 * its local package.json. This is the source of truth for whether a release
 * succeeded — not the exit code of `changeset publish`, which exits non-zero
 * when any one package fails and stops before the packages that depend on it, so
 * cannot say which packages are missing.
 *
 * A package counts as published when either:
 * - `changeset publish` left its `<name>@<version>` git tag. It tags a package
 *   only when npm accepted it in this run, or when npm already showed that
 *   version. The job checks out without tags and never pushes these, so a tag
 *   here was made by this run. npm can take several minutes to show a version it
 *   accepted, so the tag is the only evidence that does not have to wait for it.
 * - npm shows the version now. This covers a re-run, where publish skips (and
 *   does not tag) versions an earlier attempt published.
 *
 * - Every package published -> exit 0.
 * - Any package with neither -> exit 1 (a real failure: a missing trusted
 *   publisher, a publish step that stopped part-way, etc. — rerun after fixing).
 *
 * The publishable set mirrors what `changeset publish` targets: every non-private
 * workspace package, minus the `ignore` list in .changeset/config.json. Working it
 * out here, not from the publish output, also catches a package publish never tried.
 */

import { execFileSync } from 'node:child_process';

import getPublishablePackages from './lib/getPublishablePackages.mjs';

// About five minutes, for a re-run soon after the attempt that published a version
// npm does not show yet. A package the publish step tagged never waits.
const RETRIES = 20;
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

function readGitTags() {
  return new Set(execFileSync('git', ['tag', '--list'], { encoding: 'utf8' }).split('\n'));
}

const packages = getPublishablePackages();
const tags = readGitTags();
let missing = packages.filter((pkg) => !tags.has(`${pkg.name}@${pkg.version}`));
if (missing.length < packages.length) {
  console.log(
    `${packages.length - missing.length} package(s) tagged by the publish step. Checking npm for ${missing.length}.`
  );
}

for (let attempt = 1; attempt <= RETRIES && missing.length > 0; attempt += 1) {
  missing = await findMissing(missing);
  if (missing.length > 0 && attempt < RETRIES) {
    // Freshly published versions can lag in the registry — wait and re-check.
    console.log(
      `Waiting for ${missing.length} package(s) to appear on npm (attempt ${attempt}/${RETRIES})...`
    );
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
}

if (missing.length > 0) {
  console.error(
    'The publish step did not publish these packages, and npm does not show them at their release version:'
  );
  missing.forEach((pkg) => console.error(`  ${pkg.name}@${pkg.version}`));
  console.error(
    '\nRelease is incomplete. The "Publish to npm" step stops at the first packages that fail, listed under "Some packages failed to publish" in its last attempt, and never tries the packages that depend on them, so most of this list may have no error of its own.' +
      '\n- `E404 Not Found - PUT`: their npm trusted publisher is missing or expired. Run `pnpm release:trusted-publishers`, then re-run the failed jobs within 2 days. See "When a release fails with E404" in code-docs/releasing.md.' +
      '\n- Any other error, such as a 502 from the provenance signing service (`TLOG_CREATE_ENTRY_ERROR`): re-run the failed jobs once the service recovers.' +
      '\n- No failures in that step: an earlier attempt published them and npm does not show them yet. Re-run the failed jobs once `npm view <package>@<version>` finds them.'
  );
  process.exit(1);
}

console.log(`All ${packages.length} publishable packages are published at their release version.`);
