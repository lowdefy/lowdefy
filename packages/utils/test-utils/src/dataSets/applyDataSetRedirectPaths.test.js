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
import { ConfigError } from '@lowdefy/errors';

import applyDataSetRedirect from './applyDataSetRedirect.js';

// A plugin type that holds one main database address and one per client, and opens each with
// client.db() and no name, declares the properties that hold them.
const connections = {
  MultiStore: { meta: { dataSet: { redirect: ['mainMongoDBUri', 'databases.*'] } } },
  Malformed: { meta: { dataSet: { redirect: 'databases.*' } } },
};

const STORE = 'mongodb://127.0.0.1:5555/?replicaSet=testset';

function board(properties) {
  return {
    id: 'connection:board',
    connectionId: 'board',
    '~k': 'k_board',
    type: 'MultiStore',
    properties,
  };
}

const artifacts = {
  'connections/board.json': board({
    mainMongoDBUri: { _secret: 'MONGODB_URI_MAIN', '~k': 'k1' },
    databases: {
      '~k': 'k2',
      client_a: { _secret: 'MONGODB_URI_CLIENT_A' },
      client_b: { _secret: 'MONGODB_URI_CLIENT_B' },
    },
    collectionPrefix: 'board',
  }),
  'connections/board_again.json': board({
    databases: { client_a: { _secret: 'MONGODB_URI_CLIENT_A' } },
  }),
  'connections/computed_client.json': board({
    mainMongoDBUri: { _secret: 'MONGODB_URI_MAIN' },
    databases: {
      client_a: { _secret: 'MONGODB_URI_CLIENT_A' },
      client_b: { _if: { test: true, then: { _secret: 'A' }, else: { _secret: 'B' } } },
    },
  }),
  'connections/computed_map.json': board({
    mainMongoDBUri: { _secret: 'MONGODB_URI_MAIN' },
    databases: { _get: { key: 'databases', from: {} } },
  }),
  'connections/whole.json': board({ _ref: 'board.yaml' }),
  'connections/malformed.json': {
    connectionId: 'malformed',
    type: 'Malformed',
    properties: { databases: { client_a: { _secret: 'MONGODB_URI_CLIENT_A' } } },
  },
};

function createSession() {
  return {
    id: 'abc',
    name: 'board-sample',
    state: 'open',
    databaseUri: STORE,
    prefix: 'ld_000000000001',
    databaseName: 'ld_000000000001_0',
    databases: new Map([
      [JSON.stringify(['secret:MONGODB_URI_CLIENT_A', null]), 'ld_000000000001_0'],
      [JSON.stringify(['secret:MONGODB_URI_CLIENT_B', null]), 'ld_000000000001_1'],
      [JSON.stringify(['secret:MONGODB_URI_MAIN', null]), 'ld_000000000001_2'],
    ]),
    databaseCount: 3,
  };
}

function redirectedContext(session = createSession()) {
  const context = { readConfigFile: async (filePath) => artifacts[filePath] ?? null };
  applyDataSetRedirect({ context, session, connections });
  return context;
}

test('applyDataSetRedirect replaces each named address with the store URI naming its own target database', async () => {
  const artifact = await redirectedContext().readConfigFile('connections/board.json');
  expect(artifact).toEqual(
    board({
      mainMongoDBUri: 'mongodb://127.0.0.1:5555/ld_000000000001_2?replicaSet=testset',
      databases: {
        '~k': 'k2',
        client_a: 'mongodb://127.0.0.1:5555/ld_000000000001_0?replicaSet=testset',
        client_b: 'mongodb://127.0.0.1:5555/ld_000000000001_1?replicaSet=testset',
      },
      collectionPrefix: 'board',
    })
  );
});

test('applyDataSetRedirect gives two connections on one secret the same session database', async () => {
  const context = redirectedContext();
  const first = await context.readConfigFile('connections/board.json');
  const second = await context.readConfigFile('connections/board_again.json');
  expect(second.properties.databases.client_a).toEqual(first.properties.databases.client_a);
  expect(second.properties.mainMongoDBUri).toBeUndefined();
});

test('applyDataSetRedirect numbers a secret the session did not know when it opened', async () => {
  const session = createSession();
  session.databases = new Map();
  session.databaseCount = 1;
  const artifact = await redirectedContext(session).readConfigFile('connections/board.json');
  const names = [
    artifact.properties.mainMongoDBUri,
    artifact.properties.databases.client_a,
    artifact.properties.databases.client_b,
  ];
  expect(new Set(names).size).toBe(3);
  expect(session.databases.size).toBe(3);
});

test('applyDataSetRedirect never mutates the artifact it read', async () => {
  await redirectedContext().readConfigFile('connections/board.json');
  expect(artifacts['connections/board.json'].properties.mainMongoDBUri).toEqual({
    _secret: 'MONGODB_URI_MAIN',
    '~k': 'k1',
  });
  expect(artifacts['connections/board.json'].properties.databases.client_a).toEqual({
    _secret: 'MONGODB_URI_CLIENT_A',
  });
});

test('applyDataSetRedirect refuses a named address computed per request, naming its property', async () => {
  const read = redirectedContext().readConfigFile('connections/computed_client.json');
  await expect(read).rejects.toThrow(ConfigError);
  await expect(read).rejects.toThrow(
    'Connection "board" (type MultiStore) cannot run under data set "board-sample": its property "databases.client_b" is computed by an operator, so the redirect cannot be checked.'
  );
});

test('applyDataSetRedirect refuses a named map computed per request, naming the map', async () => {
  await expect(redirectedContext().readConfigFile('connections/computed_map.json')).rejects.toThrow(
    'its property "databases" is computed by an operator'
  );
});

test('applyDataSetRedirect refuses a multi-database connection whose properties are an operator', async () => {
  await expect(redirectedContext().readConfigFile('connections/whole.json')).rejects.toThrow(
    'its properties are an operator, so the redirect cannot be checked.'
  );
});

test('applyDataSetRedirect refuses a type whose { redirect } declaration lists no paths, showing it', async () => {
  await expect(redirectedContext().readConfigFile('connections/malformed.json')).rejects.toThrow(
    'Connection "malformed" (type Malformed) cannot run under data set "board-sample": its type\'s dataSet declaration {"redirect":"databases.*"} should list the properties that hold its database addresses, such as { redirect: [\'databases.*\'] }.'
  );
});

test('applyDataSetRedirect redirects a map key that starts with ~ but is not a build marker', async () => {
  const context = {
    readConfigFile: async () =>
      board({ databases: { '~k': 'k', '~legacy': { _secret: 'MONGODB_URI_CLIENT_A' } } }),
  };
  applyDataSetRedirect({ context, session: createSession(), connections });
  const artifact = await context.readConfigFile('connections/board.json');
  expect(artifact.properties.databases).toEqual({
    '~k': 'k',
    '~legacy': 'mongodb://127.0.0.1:5555/ld_000000000001_0?replicaSet=testset',
  });
});
