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

import serializer from './serializer.js';
import serializeSelectorValue from './serializeSelectorValue.js';

test('serializeSelectorValue matches an option value carrying config markers to the same value without them', () => {
  const option = serializer.deserialize({ '~k': 'a2', id: 1, tags: { '~arr': ['x'], '~k': 'a3' } });
  expect(serializeSelectorValue({ value: option })).toEqual(
    serializeSelectorValue({ value: { id: 1, tags: ['x'] } })
  );
  expect(serializeSelectorValue({ value: { '~k': 'a2', id: 1 } })).toEqual(
    serializeSelectorValue({ value: { id: 1 } })
  );
});

test('serializeSelectorValue ignores key order', () => {
  expect(serializeSelectorValue({ value: { a: 1, b: 2 } })).toEqual(
    serializeSelectorValue({ value: { b: 2, a: 1 } })
  );
});

test('serializeSelectorValue keeps dates and tells different values apart', () => {
  expect(serializeSelectorValue({ value: new Date(1) })).not.toEqual(
    serializeSelectorValue({ value: new Date(2) })
  );
  expect(serializeSelectorValue({ value: 1 })).not.toEqual(serializeSelectorValue({ value: '1' }));
  expect(serializeSelectorValue({ value: { id: 1 } })).not.toEqual(
    serializeSelectorValue({ value: { id: 2 } })
  );
});

test('serializeSelectorValue matches object values by their primaryKey field', () => {
  expect(
    serializeSelectorValue({ primaryKey: '_id', value: { _id: 'a1', name: 'Alice' } })
  ).toEqual(serializeSelectorValue({ primaryKey: '_id', value: { _id: 'a1', name: 'Old name' } }));
  expect(serializeSelectorValue({ primaryKey: 'user.id', value: { user: { id: 3 } } })).toEqual(
    serializeSelectorValue({ value: 3 })
  );
});

test('serializeSelectorValue compares a primitive value whole when a primaryKey is set', () => {
  expect(serializeSelectorValue({ primaryKey: '_id', value: 'a1' })).toEqual(
    serializeSelectorValue({ value: 'a1' })
  );
});
