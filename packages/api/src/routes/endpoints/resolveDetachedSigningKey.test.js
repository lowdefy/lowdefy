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

import deriveDetachedSigningKey from './deriveDetachedSigningKey.js';
import resolveDetachedSigningKey from './resolveDetachedSigningKey.js';

const authSecret = 'a'.repeat(32);
const authJson = { configured: true, secret: { _secret: 'BETTER_AUTH_SECRET' } };

test('resolveDetachedSigningKey derives the key from the auth secret when auth is configured', () => {
  const key = resolveDetachedSigningKey({
    appMeta: {},
    authJson,
    env: { LOWDEFY_DETACHED_SECRET: 'ignored', CRON_SECRET: 'cron' },
    secrets: { BETTER_AUTH_SECRET: authSecret },
  });
  expect(key).toEqual(deriveDetachedSigningKey({ secret: authSecret }));
});

test('resolveDetachedSigningKey never uses the auth secret itself as the key', () => {
  const key = resolveDetachedSigningKey({
    appMeta: {},
    authJson,
    env: {},
    secrets: { BETTER_AUTH_SECRET: authSecret },
  });
  expect(key.equals(Buffer.from(authSecret))).toBe(false);
});

test('resolveDetachedSigningKey returns null when the auth secret does not resolve', () => {
  expect(resolveDetachedSigningKey({ appMeta: {}, authJson, env: {}, secrets: {} })).toBeNull();
});

test('resolveDetachedSigningKey derives the key from LOWDEFY_DETACHED_SECRET when auth is not configured', () => {
  const key = resolveDetachedSigningKey({
    appMeta: {},
    authJson: { configured: false },
    env: { LOWDEFY_DETACHED_SECRET: 'detached-secret' },
    secrets: {},
  });
  expect(key).toEqual(deriveDetachedSigningKey({ secret: 'detached-secret' }));
});

test('resolveDetachedSigningKey returns null with neither auth nor LOWDEFY_DETACHED_SECRET, whatever CRON_SECRET holds', () => {
  expect(
    resolveDetachedSigningKey({
      appMeta: {},
      authJson: { configured: false },
      env: { CRON_SECRET: 'cron', LOWDEFY_DETACHED_SECRET: '' },
      secrets: {},
    })
  ).toBeNull();
});

test('resolveDetachedSigningKey throws when LOWDEFY_DETACHED_SECRET equals CRON_SECRET', () => {
  expect(() =>
    resolveDetachedSigningKey({
      appMeta: {},
      authJson: { configured: false },
      env: { CRON_SECRET: 'shared-secret', LOWDEFY_DETACHED_SECRET: 'shared-secret' },
      secrets: {},
    })
  ).toThrow('LOWDEFY_DETACHED_SECRET must not equal CRON_SECRET.');
});
