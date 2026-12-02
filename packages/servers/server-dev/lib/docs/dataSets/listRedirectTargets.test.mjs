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

import listRedirectTargets from './listRedirectTargets.js';
import readRedirectPaths from './readRedirectPaths.js';

const paths = ['mainMongoDBUri', 'databases.*'];

function secret(name) {
  return JSON.stringify([`secret:${name}`, null]);
}

test('listRedirectTargets lists the main address and each address of the map, keyed by secret', () => {
  expect(
    listRedirectTargets({
      paths,
      properties: {
        mainMongoDBUri: { _secret: 'MAIN', '~k': 'k1' },
        databases: {
          '~k': 'k2',
          client_a: { _secret: 'CLIENT_A' },
          client_b: 'mongodb://literal:27017/b',
        },
        other: { _secret: 'NOT_NAMED' },
      },
    })
  ).toEqual([
    { path: ['mainMongoDBUri'], label: 'mainMongoDBUri', target: secret('MAIN') },
    { path: ['databases', 'client_a'], label: 'databases.client_a', target: secret('CLIENT_A') },
    {
      path: ['databases', 'client_b'],
      label: 'databases.client_b',
      target: JSON.stringify(['literal:mongodb://literal:27017/b', null]),
    },
  ]);
});

test('listRedirectTargets leaves out a path that leads to nothing', () => {
  expect(listRedirectTargets({ paths, properties: {} })).toEqual([]);
  expect(listRedirectTargets({ paths, properties: { databases: {} } })).toEqual([]);
});

test('listRedirectTargets marks an address computed by an operator, naming its property', () => {
  expect(
    listRedirectTargets({
      paths,
      properties: {
        mainMongoDBUri: { _secret: 'MAIN' },
        databases: { client_a: { _env: 'CLIENT_A_URI' } },
      },
    })[1]
  ).toEqual({
    path: ['databases', 'client_a'],
    label: 'databases.client_a',
    target: null,
    reason: 'is computed by an operator',
  });
});

test('listRedirectTargets marks a map computed by an operator, naming the map', () => {
  expect(
    listRedirectTargets({
      paths: ['databases.*'],
      properties: { databases: { _if: { test: true, then: {}, else: {} } } },
    })
  ).toEqual([
    { path: ['databases'], label: 'databases', target: null, reason: 'is computed by an operator' },
  ]);
});

test('listRedirectTargets marks a value that is neither a map nor an address', () => {
  expect(
    listRedirectTargets({ paths: ['databases.*'], properties: { databases: 'mongodb://x/' } })
  ).toEqual([
    {
      path: ['databases'],
      label: 'databases',
      target: null,
      reason: 'is not a map of database addresses',
    },
  ]);
  expect(listRedirectTargets({ paths: ['uri'], properties: { uri: 5 } })[0].reason).toEqual(
    'is not a database address'
  );
});

test('readRedirectPaths reads a { redirect: [...paths] } declaration and nothing else', () => {
  expect(readRedirectPaths({ redirect: paths })).toEqual(paths);
  expect(readRedirectPaths('redirect')).toBeNull();
  expect(readRedirectPaths(undefined)).toBeNull();
  expect(readRedirectPaths({ redirect: [] })).toBeNull();
  expect(readRedirectPaths({ redirect: 'databases.*' })).toBeNull();
  expect(readRedirectPaths({ redirect: ['databases..x'] })).toBeNull();
  expect(readRedirectPaths({ redirect: [3] })).toBeNull();
});
