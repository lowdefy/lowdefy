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

import { vi, expect, test } from 'vitest';

const mockStorageConstructor = vi.fn();

vi.doMock('@google-cloud/storage', () => ({
  Storage: vi.fn().mockImplementation(function (config) {
    mockStorageConstructor(config);
    this.config = config;
  }),
}));

const { default: getStorage } = await import('./getStorage.js');

test('getStorage reuses one client per connection config', () => {
  const config = {
    projectId: 'projectId',
    credentials: { client_email: 'client_email', private_key: 'private_key' },
  };
  const first = getStorage(config);
  const second = getStorage({
    projectId: 'projectId',
    credentials: { client_email: 'client_email', private_key: 'private_key' },
  });
  expect(second).toBe(first);
  expect(mockStorageConstructor.mock.calls).toEqual([[config]]);

  const other = getStorage({ projectId: 'other' });
  expect(other).not.toBe(first);
  expect(mockStorageConstructor.mock.calls).toEqual([[config], [{ projectId: 'other' }]]);
});
