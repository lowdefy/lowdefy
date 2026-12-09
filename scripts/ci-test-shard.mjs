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

/*
  Runs one shard of the unit tests: the `test` script of every n-th workspace package, so the
  complete path can split `pnpm -r test` over several runners. The shards together cover every
  package with a `test` script, except the workspace root (its `test` runs every package again)
  and @lowdefy/connection-mongodb (the MongoDB job runs it). A failing package does not stop
  the others.

  Usage: node scripts/ci-test-shard.mjs <shard> <shards>     (the shard counts from 1)
         node scripts/ci-test-shard.mjs <shard> <shards> --list
*/

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const excluded = ['@lowdefy/lowdefy', '@lowdefy/connection-mongodb'];

const shard = Number(process.argv[2]);
const shards = Number(process.argv[3]);
if (!Number.isInteger(shard) || !Number.isInteger(shards) || shard < 1 || shard > shards) {
  console.error('Usage: node scripts/ci-test-shard.mjs <shard> <shards> [--list]');
  process.exit(1);
}

const workspacePackages = JSON.parse(
  execFileSync('pnpm', ['ls', '-r', '--depth', '-1', '--json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
);
const names = workspacePackages
  .filter((workspacePackage) => {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(workspacePackage.path, 'package.json'), 'utf8')
    );
    return packageJson.scripts?.test !== undefined && !excluded.includes(workspacePackage.name);
  })
  .map((workspacePackage) => workspacePackage.name)
  .sort();
const selected = names.filter((name, index) => index % shards === shard - 1);

console.log(`Shard ${shard}/${shards}: ${selected.length} of ${names.length} packages.`);
console.log(selected.join('\n'));
if (process.argv.includes('--list')) {
  process.exit(0);
}
if (selected.length === 0) {
  console.error('This shard has no package to test.');
  process.exit(1);
}

const result = spawnSync(
  'pnpm',
  ['--no-bail', ...selected.map((name) => `--filter=${name}`), 'test'],
  { stdio: 'inherit' }
);
process.exit(result.status ?? 1);
