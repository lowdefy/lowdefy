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

import validatePagePayloadExpressions from './validatePagePayloadExpressions.js';
import testContext from '../../test-utils/testContext.js';

test('validatePagePayloadExpressions checks each request against its own schema and opt-out', () => {
  const warn = vi.fn();
  const context = testContext({ logger: { warn } });
  const page = {
    pageId: 'users',
    requests: [
      {
        requestId: 'typed',
        type: 'MongoDBAggregation',
        payloadSchema: { type: 'object', properties: { limit: { type: 'integer' } } },
        properties: { pipeline: [{ $set: { limit: { _payload: 'limit' } } }] },
      },
      {
        requestId: 'untyped',
        type: 'MongoDBAggregation',
        properties: { pipeline: [{ $set: { limit: { _payload: 'limit' } } }] },
      },
      {
        requestId: 'allowed',
        type: 'MongoDBFind',
        payloadOperators: { allow: ['messages'] },
        properties: { filter: { _payload: 'messages' } },
      },
    ],
  };
  validatePagePayloadExpressions({ page, context });
  expect(warn).toHaveBeenCalledTimes(2);
  expect(warn.mock.calls[0][0]).toMatch(/^Request "untyped" on page "users" puts _payload/);
  expect(warn.mock.calls[1][0]).toMatch(/^Request "allowed" on page "users" reads payload paths/);
});
