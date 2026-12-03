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
import { AuthenticationError, ConfigError, UserError } from '@lowdefy/errors';

import missingConfigError from './missingConfigError.js';

const messages = {
  authMessage: 'Authentication required.',
  message: 'Request "r" does not exist.',
};
const appMeta = { buildId: 'build-2' };

test('a page call from another build is refused as from another build, with the server build', () => {
  const error = missingConfigError(
    { appMeta, authEnforcement: { public: false }, user: { id: 'user_1' } },
    { ...messages, callerBuildId: 'build-1' }
  );
  expect(error).toBeInstanceOf(UserError);
  expect(error.message).toBe(
    'This page is from an earlier version of the app. Reload the page to continue.'
  );
  expect(error.buildId).toBe('build-2');
});

test('a page call from another build on a no-auth app is refused as from another build', () => {
  const error = missingConfigError(
    { appMeta, authEnforcement: null, user: null },
    { ...messages, callerBuildId: 'build-1' }
  );
  expect(error).toBeInstanceOf(UserError);
  expect(error.buildId).toBe('build-2');
});

test("an anonymous human on an auth'd app is told to authenticate whatever build it names", () => {
  // Before auth, a made-up build header must not tell a missing id from a protected one.
  const error = missingConfigError(
    { appMeta, authEnforcement: { public: false }, user: null },
    { ...messages, callerBuildId: 'build-1' }
  );
  expect(error).toBeInstanceOf(AuthenticationError);
  expect(error.message).toBe('Authentication required.');
});

test.each([
  ['names no build', undefined, appMeta],
  ['names the server build', 'build-2', appMeta],
  ['reaches a server with no build id', 'build-1', {}],
])('a caller that %s gets "does not exist"', (_, callerBuildId, meta) => {
  const error = missingConfigError(
    { appMeta: meta, authEnforcement: { public: false }, user: { id: 'user_1' } },
    { ...messages, callerBuildId }
  );
  expect(error).toBeInstanceOf(ConfigError);
  expect(error.message).toBe('Request "r" does not exist.');
  expect(error.buildId).toBeUndefined();
});
