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

import readsPayload from './readsPayload.js';

test('readsPayload finds a _payload operator nested in objects and arrays', () => {
  expect(
    readsPayload({ config: { query: { $or: [{ a: 1 }, { _id: { _payload: 'id' } }] } } })
  ).toBe(true);
});

test('readsPayload finds a _payload operator that reads the whole payload', () => {
  expect(readsPayload({ config: [{ data: { _payload: true } }] })).toBe(true);
});

test('readsPayload returns false when no _payload operator is present', () => {
  expect(readsPayload({ config: { query: { _id: { _state: 'id' } }, label: '_payload' } })).toBe(
    false
  );
});

test('readsPayload returns false for undefined config', () => {
  expect(readsPayload({ config: undefined })).toBe(false);
});
