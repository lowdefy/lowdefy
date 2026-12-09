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

import { expect, test } from 'vitest';

import isBehindServerBuild from './isBehindServerBuild.js';
import recordServerBuild from './recordServerBuild.js';

test.each([
  ['a newer server build', 'build-1', 'build-2', true],
  ['the same build', 'build-1', 'build-1', false],
  ['no server build seen yet', 'build-1', null, false],
  ['a bundle with no build id (dev)', undefined, 'build-2', false],
])('isBehindServerBuild with %s', (_, buildId, serverBuildId, expected) => {
  const lowdefy = { buildId, _internal: { serverBuildId } };
  expect(isBehindServerBuild({ lowdefy })).toBe(expected);
});

test('isBehindServerBuild is false before _internal exists', () => {
  expect(isBehindServerBuild({ lowdefy: { buildId: 'build-1' } })).toBe(false);
});

test('recordServerBuild keeps the build a response names and ignores a response naming none', () => {
  const lowdefy = { _internal: {} };
  recordServerBuild({ lowdefy, serverBuildId: null });
  expect(lowdefy._internal).toEqual({});
  recordServerBuild({ lowdefy, serverBuildId: 'build-2' });
  expect(lowdefy._internal.serverBuildId).toBe('build-2');
  recordServerBuild({ lowdefy, serverBuildId: undefined });
  expect(lowdefy._internal.serverBuildId).toBe('build-2');
});
