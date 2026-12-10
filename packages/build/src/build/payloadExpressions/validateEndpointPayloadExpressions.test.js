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

import { expect, test, vi } from 'vitest';

import buildApi from '../buildApi/buildApi.js';
import testContext from '../../test-utils/testContext.js';

function build(endpoint) {
  const warn = vi.fn();
  const context = testContext({ logger: { warn } });
  context.connectionIds.add('db');
  buildApi({ components: { api: [endpoint] }, context });
  return warn.mock.calls.map(([message]) => message);
}

const lookup = {
  id: 'lookup',
  type: 'MongoDBAggregation',
  connectionId: 'db',
  properties: { pipeline: [{ $facet: { rows: [{ $project: { out: { _payload: 'field' } } }] } }] },
};

test('buildEndpoint warns on _payload in an expression in a step, inside control structures', () => {
  const messages = build({
    id: 'search',
    type: 'Api',
    routine: [{ ':if': { _payload: 'flag' }, ':then': [lookup] }],
  });
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatch(
    /^Step "lookup" in endpoint "search" puts _payload where MongoDB likely reads .*: pipeline\[0\]\.\$facet\.rows\[0\]\.\$project\.out \(_payload "field"\)\./
  );
});

test('buildEndpoint does not warn when the endpoint payloadSchema types the key', () => {
  const messages = build({
    id: 'search',
    type: 'Api',
    payloadSchema: { type: 'object', properties: { field: { type: 'number' } } },
    routine: [lookup],
  });
  expect(messages).toEqual([]);
});

test('buildEndpoint warns on an allowed payload path read in a step filter', () => {
  const messages = build({
    id: 'save',
    type: 'Api',
    payloadOperators: { allow: ['messages'] },
    routine: [
      {
        id: 'find',
        type: 'MongoDBFind',
        connectionId: 'db',
        properties: { filter: { _payload: 'messages' } },
      },
      {
        id: 'store',
        type: 'MongoDBInsertOne',
        connectionId: 'db',
        properties: { doc: { _payload: 'messages' } },
      },
    ],
  });
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatch(/^Step "find" in endpoint "save" reads payload paths/);
});
