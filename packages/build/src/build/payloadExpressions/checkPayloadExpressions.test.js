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

import checkPayloadExpressions from './checkPayloadExpressions.js';
import createHandleWarning from '../../utils/createHandleWarning.js';
import createTestLogger from '../../test-utils/createTestLogger.js';

function createContext({ keyMap = {}, stage = 'dev' } = {}) {
  const { logger, lines } = createTestLogger();
  const context = {
    logger,
    keyMap,
    refMap: {},
    directories: { config: '/app' },
    stage,
    errors: [],
  };
  context.handleWarning = createHandleWarning({ context });
  return { context, lines };
}

function aggregation(stage) {
  return { '~k': 'req', type: 'MongoDBAggregation', properties: { pipeline: [stage] } };
}

function check({ config, payloadSchema, payloadOperators, context }) {
  checkPayloadExpressions({
    config,
    payloadSchema,
    payloadOperators,
    location: 'Request "get_users" on page "users"',
    context,
  });
}

test('checkPayloadExpressions warns once per request, listing every position', () => {
  const { context, lines } = createContext();
  const config = aggregation({
    $project: { name: { _payload: 'field' }, total: { $sum: { _payload: 'sum' } } },
  });
  check({ config, context });
  expect(lines).toHaveLength(1);
  expect(lines[0].err.name).toBe('ConfigWarning');
  expect(lines[0].err.configKey).toBe('req');
  expect(lines[0].err.checkSlug).toBe('payload-expression');
  expect(lines[0].err.prodError).toBe(false);
  expect(lines[0].msg).toBe(
    'Request "get_users" on page "users" puts _payload where MongoDB likely reads a "$" string as a field reference: ' +
      'pipeline[0].$project.name (_payload "field"), pipeline[0].$project.total.$sum (_payload "sum"). ' +
      'A caller who sends "$password_hash" or "$$ROOT" copies those fields into the result. ' +
      'Wrap the value in $literal, or in payloadSchema type the key as a non-string, give it a pattern or list its values in an enum. ' +
      'This check does not follow _step, _state, _item or operator wrappers.'
  );
});

test.each([
  ['number', { type: 'number' }],
  ['boolean', { type: 'boolean' }],
  [
    'a closed object of numbers',
    { type: 'object', additionalProperties: false, properties: { x: { type: 'number' } } },
  ],
  ['an array of integers', { type: 'array', items: { type: 'integer' } }],
  ['a pattern string', { type: 'string', pattern: '^[^$]' }],
])('checkPayloadExpressions is satisfied by a schema typing the key as %s', (_, schema) => {
  const { context, lines } = createContext();
  const config = aggregation({ $addFields: { out: { _payload: 'field' } } });
  check({
    config,
    payloadSchema: { type: 'object', properties: { field: schema } },
    context,
  });
  expect(lines).toHaveLength(0);
});

test('checkPayloadExpressions is not satisfied by an object whose values can be strings', () => {
  const { context, lines } = createContext();
  const config = aggregation({ $addFields: { out: { _payload: 'field' } } });
  check({
    config,
    payloadSchema: { type: 'object', properties: { field: { type: 'object' } } },
    context,
  });
  expect(lines).toHaveLength(1);
});

test('checkPayloadExpressions is not satisfied by an untyped string in the schema', () => {
  const { context, lines } = createContext();
  const config = aggregation({ $addFields: { out: { _payload: 'field' } } });
  check({
    config,
    payloadSchema: { type: 'object', properties: { field: { type: 'string' } } },
    context,
  });
  expect(lines).toHaveLength(1);
});

test('checkPayloadExpressions does not look at requests other than MongoDB', () => {
  const { context, lines } = createContext();
  const config = {
    type: 'AxiosHttp',
    properties: { pipeline: [{ $project: { out: { _payload: 'field' } } }] },
  };
  check({ config, context });
  expect(lines).toHaveLength(0);
});

test('checkPayloadExpressions warns on an allowed path read in a filter', () => {
  const { context, lines } = createContext();
  const config = {
    '~k': 'req',
    type: 'MongoDBFind',
    properties: { filter: { _payload: 'messages' } },
  };
  check({ config, payloadOperators: { allow: ['messages'] }, context });
  expect(lines).toHaveLength(1);
  expect(lines[0].err.checkSlug).toBe('payload-expression');
  expect(lines[0].err.configKey).toBe('req');
  expect(lines[0].msg).toBe(
    'Request "get_users" on page "users" reads payload paths that payloadOperators allows "$" keys under in a query: ' +
      'filter (_payload "messages"). A caller can send MongoDB operators there. ' +
      'Allow only paths the request stores, never paths it queries with.'
  );
});

test('checkPayloadExpressions does not warn on an allowed path stored as a document', () => {
  const { context, lines } = createContext();
  const config = {
    type: 'MongoDBInsertOne',
    properties: { doc: { _payload: 'messages' } },
  };
  check({ config, payloadOperators: { allow: ['messages'] }, context });
  expect(lines).toHaveLength(0);
});

test('checkPayloadExpressions does not check allowed paths when the whole payload is allowed', () => {
  const { context, lines } = createContext();
  const config = { type: 'MongoDBFind', properties: { filter: { _payload: 'messages' } } };
  check({ config, payloadOperators: 'allow', context });
  expect(lines).toHaveLength(0);
});

test('checkPayloadExpressions is silenced by ~ignoreBuildChecks with payload-expression', () => {
  const { context, lines } = createContext({
    keyMap: {
      page: { key: 'root.pages[0:users]', '~ignoreBuildChecks': ['payload-expression'] },
      req: { key: 'root.pages[0:users].requests[0:get_users]', '~k_parent': 'page' },
    },
  });
  check({ config: aggregation({ $set: { out: { _payload: 'field' } } }), context });
  check({
    config: { '~k': 'req', type: 'MongoDBFind', properties: { filter: { _payload: 'messages' } } },
    payloadOperators: { allow: ['messages'] },
    context,
  });
  expect(lines).toHaveLength(0);
});

test('checkPayloadExpressions hits still let a production build succeed', () => {
  const { context, lines } = createContext({ stage: 'prod' });
  check({ config: aggregation({ $set: { out: { _payload: 'field' } } }), context });
  expect(lines).toHaveLength(1);
  expect(context.errors).toHaveLength(0);
});
