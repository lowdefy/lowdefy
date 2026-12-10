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

import assert from 'node:assert/strict';
import { test } from 'node:test';

import readRefusedPackages from './readRefusedPackages.mjs';

test('readRefusedPackages reads the changesets v3 E404 line', () => {
  const log = [
    'Some packages failed to publish:',
    '└ E404: Not Found - PUT https://registry.npmjs.org/@lowdefy%2ftest-utils - Not found',
    "The requested resource '@lowdefy/test-utils@8.0.0' could not be found",
  ].join('\n');
  assert.deepEqual([...readRefusedPackages({ log })], ['@lowdefy/test-utils']);
});

test('readRefusedPackages reads the changesets v2 E404 lines, once per package', () => {
  const log = [
    '🦋  error an error occurred while publishing @lowdefy/shell: E404 Not Found - PUT https://registry.npmjs.org/@lowdefy%2fshell - Not found ',
    '🦋  error npm error 404 Not Found - PUT https://registry.npmjs.org/@lowdefy%2fshell - Not found',
    '🦋  error an error occurred while publishing lowdefy: E404 Not Found - PUT https://registry.npmjs.org/lowdefy - Not found ',
  ].join('\n');
  assert.deepEqual([...readRefusedPackages({ log })], ['@lowdefy/shell', 'lowdefy']);
});

test('readRefusedPackages ignores a re-run refusing a version already on npm', () => {
  const log = [
    '🦋  error an error occurred while publishing @lowdefy/api: undefined You cannot publish over the previously published versions: 7.3.0.',
    '🦋  error npm error code E403',
    '🦋  error npm error 403 403 Forbidden - PUT https://registry.npmjs.org/@lowdefy%2fapi - You cannot publish over the previously published versions: 7.3.0.',
  ].join('\n');
  assert.deepEqual([...readRefusedPackages({ log })], []);
});
