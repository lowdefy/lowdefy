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

import uriWithDatabase from './uriWithDatabase.js';

test('uriWithDatabase names the database in the path and keeps the options', () => {
  expect(
    uriWithDatabase({
      uri: 'mongodb://127.0.0.1:5555/?replicaSet=testset',
      databaseName: 'ld_1_2',
    })
  ).toEqual('mongodb://127.0.0.1:5555/ld_1_2?replicaSet=testset');
});

test('uriWithDatabase replaces a database already in the path', () => {
  expect(
    uriWithDatabase({ uri: 'mongodb://127.0.0.1:5555/other', databaseName: 'ld_1_0' })
  ).toEqual('mongodb://127.0.0.1:5555/ld_1_0');
  expect(uriWithDatabase({ uri: 'mongodb://127.0.0.1:5555', databaseName: 'ld_1_0' })).toEqual(
    'mongodb://127.0.0.1:5555/ld_1_0'
  );
});

test('uriWithDatabase throws on a URI that is not a MongoDB URI', () => {
  expect(() => uriWithDatabase({ uri: 'http://x/', databaseName: 'a' })).toThrow(
    'The journey data store URI "http://x/" is not a MongoDB URI.'
  );
});
