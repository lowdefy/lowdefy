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

import { vi, beforeEach, expect, test } from 'vitest';

import buildPages from '../full/buildPages.js';
import testContext from '../../test-utils/testContext.js';

const mockLogWarn = vi.fn();
const mockLog = vi.fn();

const logger = {
  warn: mockLogWarn,
  log: mockLog,
};

const auth = {
  public: true,
};

const context = testContext({ logger });

beforeEach(() => {
  mockLogWarn.mockReset();
  mockLog.mockReset();
});

test('requests not an array', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: 'requests',
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Requests is not an array at "page_1" on page "page_1".'
  );
});

test('request id missing', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ type: 'Request' }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow('Request id missing at page "page_1".');
});

test('request id not a string', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: true, type: 'Request' }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request id is not a string at page "page_1".'
  );
});

test('Throw on duplicate request ids', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [
          { id: 'request_1', type: 'Request' },
          { id: 'request_1', type: 'Request' },
        ],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Duplicate requestId "request_1" on page "page_1".'
  );
});

test('Throw on duplicate request ids', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'request_1', type: 'Request' }],
        blocks: [
          {
            id: 'one',
            type: 'Container',
            blocks: [
              {
                id: 'two',
                type: 'Input',
                requests: [{ id: 'request_1', type: 'Request' }],
              },
            ],
          },
        ],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Duplicate requestId "request_1" on page "page_1".'
  );
});

test('request id contains invalid characters', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'my.request', type: 'Request' }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request id "my.request" at page "page_1" contains invalid characters.'
  );
});

test('request id is a reserved name', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'constructor', type: 'Request' }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request id "constructor" at page "page_1" is a reserved name and cannot be used as an id.'
  );
});

test('request type is not a string', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'request' }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request type is not a string at request "request" at page "page_1".'
  );
});

test('request payload not an object', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'my_request', type: 'Request', payload: 'payload' }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request "my_request" at page "page_1" payload should be an object.'
  );
});

test('give request an id', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        type: 'Container',
        auth,
        requests: [
          {
            id: 'request_1',
            type: 'Request',
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context });
  expect(res).toEqual({
    pages: [
      {
        id: 'page:page_1',
        target: 'web',
        linkPaths: {},
        auth: { public: true },
        pageId: 'page_1',
        blockId: 'page_1',
        type: 'Container',
        subscriptions: [],
        requests: [
          {
            id: 'request:page_1:request_1',
            type: 'Request',
            auth: { public: true },
            requestId: 'request_1',
            readOnly: false,
            pageId: 'page_1',
            payload: {},
          },
        ],
      },
    ],
  });
});

test('request on a sub-block', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        type: 'Container',
        auth,
        blocks: [
          {
            id: 'box',
            type: 'Container',
            requests: [
              {
                id: 'request_1',
                type: 'Request',
              },
            ],
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context });
  expect(res).toEqual({
    pages: [
      {
        id: 'page:page_1',
        target: 'web',
        linkPaths: {},
        auth: { public: true },
        blockId: 'page_1',
        pageId: 'page_1',
        type: 'Container',
        subscriptions: [],
        requests: [
          {
            id: 'request:page_1:request_1',
            type: 'Request',
            auth: { public: true },
            requestId: 'request_1',
            readOnly: false,
            pageId: 'page_1',
            payload: {},
          },
        ],
        slots: {
          content: {
            blocks: [
              {
                id: 'block:page_1:box:0',
                blockId: 'box',
                type: 'Container',
              },
            ],
          },
        },
      },
    ],
  });
});

test('multiple requests', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        type: 'Container',
        auth,
        requests: [
          {
            id: 'request_1',
            type: 'Request',
          },
          {
            id: 'request_2',
            type: 'Request',
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context });
  expect(res).toEqual({
    pages: [
      {
        id: 'page:page_1',
        target: 'web',
        linkPaths: {},
        auth: { public: true },
        pageId: 'page_1',
        blockId: 'page_1',
        type: 'Container',
        subscriptions: [],
        requests: [
          {
            id: 'request:page_1:request_1',
            type: 'Request',
            auth: { public: true },
            requestId: 'request_1',
            readOnly: false,
            pageId: 'page_1',
            payload: {},
          },
          {
            id: 'request:page_1:request_2',
            type: 'Request',
            auth: { public: true },
            requestId: 'request_2',
            readOnly: false,
            pageId: 'page_1',
            payload: {},
          },
        ],
      },
    ],
  });
});

test('set auth to request', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth: { public: true },
        type: 'Container',
        requests: [
          {
            id: 'request_1',
            type: 'Request',
          },
        ],
      },
      {
        id: 'page_2',
        type: 'Container',
        auth: { public: false },
        requests: [
          {
            id: 'request_2',
            type: 'Request',
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context });
  expect(res).toEqual({
    pages: [
      {
        id: 'page:page_1',
        target: 'web',
        linkPaths: {},
        auth: { public: true },
        pageId: 'page_1',
        blockId: 'page_1',
        type: 'Container',
        subscriptions: [],
        requests: [
          {
            id: 'request:page_1:request_1',
            type: 'Request',
            auth: { public: true },
            requestId: 'request_1',
            readOnly: false,
            pageId: 'page_1',
            payload: {},
          },
        ],
      },
      {
        id: 'page:page_2',
        target: 'web',
        linkPaths: {},
        auth: { public: false },
        pageId: 'page_2',
        blockId: 'page_2',
        type: 'Container',
        subscriptions: [],
        requests: [
          {
            id: 'request:page_2:request_2',
            type: 'Request',
            auth: { public: false },
            requestId: 'request_2',
            readOnly: false,
            pageId: 'page_2',
            payload: {},
          },
        ],
      },
    ],
  });
});

test('request connectionId is not a string', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'my_request', type: 'Request', connectionId: 123 }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request "my_request" at page "page_1" connectionId is not a string.'
  );
});

test('request references non-existent connection', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'my_request', type: 'Request', connectionId: 'nonExistentConnection' }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request "my_request" at page "page_1" references non-existent connection "nonExistentConnection".'
  );
});

test('request tenant none is accepted', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        type: 'Container',
        auth,
        requests: [
          {
            id: 'request_1',
            type: 'Request',
            tenant: 'none',
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context });
  expect(res.pages[0].requests[0].tenant).toBe('none');
});

test('request tenant authored is accepted', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        type: 'Container',
        auth,
        requests: [
          {
            id: 'request_1',
            type: 'Request',
            tenant: 'authored',
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context });
  expect(res.pages[0].requests[0].tenant).toBe('authored');
});

test('request tenant true throws', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'my_request', type: 'Request', tenant: true }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request "my_request" at page "page_1" "tenant" only accepts "none" or "authored" — the tenant wall is declared on the connection.'
  );
});

test('request tenant with another string throws', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'my_request', type: 'Request', tenant: 'off' }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request "my_request" at page "page_1" "tenant" only accepts "none" or "authored" — the tenant wall is declared on the connection.'
  );
});

test('request tenant shared throws naming the connection position', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'my_request', type: 'Request', tenant: 'shared' }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request "my_request" at page "page_1" "tenant" only accepts "none" or "authored" — the tenant wall is declared on the connection.'
  );
});

test('request tenant with a field object throws naming the connection position', () => {
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [{ id: 'my_request', type: 'Request', tenant: { field: 'organization_id' } }],
      },
    ],
  };
  expect(() => buildPages({ components, context })).toThrow(
    'Request "my_request" at page "page_1" "tenant" only accepts "none" or "authored" — the tenant wall is declared on the connection.'
  );
});

test('a literal $out from a shared connection into a walled collection throws at build', () => {
  const contextWithTenant = testContext({ logger });
  contextWithTenant.connectionIds.add('orders_all');
  contextWithTenant.walledTargets.set(JSON.stringify(['MongoDBCollection', ['uri'], 'totals']), {
    connectionId: 'totals',
    field: 'organization_id',
  });
  contextWithTenant.sharedTargets.set('orders_all', {
    connection: { type: 'MongoDBCollection', properties: { databaseUri: 'uri' } },
    tenantTarget: { database: ['databaseUri'], collection: 'collection' },
  });
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [
          {
            id: 'my_request',
            type: 'Request',
            connectionId: 'orders_all',
            properties: { pipeline: [{ $out: 'totals' }] },
          },
        ],
      },
    ],
  };
  expect(() => buildPages({ components, context: contextWithTenant })).toThrow(
    'Request "my_request" at page "page_1" writes into collection "totals" with "$out" on tenant: shared connection "orders_all"'
  );
});

function tenantNoneContext() {
  const contextWithTenant = testContext({ logger });
  contextWithTenant.connectionIds.add('walled');
  contextWithTenant.connectionIds.add('open');
  contextWithTenant.tenantConnectionIds.add('walled');
  contextWithTenant.typesMap = {
    requestMetas: {
      MongoDBFind: { checkRead: true, checkWrite: false },
      MongoDBInsertOne: { checkRead: false, checkWrite: true },
    },
  };
  return contextWithTenant;
}

function tenantNonePage(request) {
  return { pages: [{ id: 'page_1', auth, type: 'Container', requests: [request] }] };
}

test('a write request with tenant none on a walled connection throws at build', () => {
  const components = tenantNonePage({
    id: 'my_request',
    type: 'MongoDBInsertOne',
    connectionId: 'walled',
    tenant: 'none',
  });
  expect(() => buildPages({ components, context: tenantNoneContext() })).toThrow(
    'Request "my_request" at page "page_1" is a MongoDBInsertOne request on tenant connection "walled" with tenant: none, but tenant: none may only read. To write rows of one organization from a system run, call an endpoint with a CallApi step that names the "organization"'
  );
});

test.each([
  ['a read request with tenant none on a walled connection', 'MongoDBFind', 'walled', 'none'],
  [
    'a write request on a walled connection without tenant none',
    'MongoDBInsertOne',
    'walled',
    null,
  ],
  [
    'a write request with tenant none on an unwalled connection',
    'MongoDBInsertOne',
    'open',
    'none',
  ],
  ['a request type with no request metas with tenant none', 'CustomWrite', 'walled', 'none'],
])('%s builds', (_, requestType, connectionId, tenant) => {
  const request = { id: 'my_request', type: requestType, connectionId };
  if (tenant) request.tenant = tenant;
  const components = tenantNonePage(request);
  const res = buildPages({ components, context: tenantNoneContext() });
  expect(res.pages[0].requests[0].type).toBe(requestType);
});

test('a literal $out stage in a tenant none request on a walled connection throws at build', () => {
  const components = tenantNonePage({
    id: 'my_request',
    type: 'MongoDBAggregation',
    connectionId: 'walled',
    tenant: 'none',
    properties: { pipeline: [{ $match: {} }, { $out: 'archive' }] },
  });
  expect(() => buildPages({ components, context: tenantNoneContext() })).toThrow(
    'Request "my_request" at page "page_1" writes into collection "archive" with "$out" on tenant connection "walled" with tenant: none, but tenant: none may only read.'
  );
});

test('an operator-named $out stage in a tenant none request on a walled connection builds', () => {
  const components = tenantNonePage({
    id: 'my_request',
    type: 'MongoDBAggregation',
    connectionId: 'walled',
    tenant: 'none',
    properties: { pipeline: [{ $out: { _state: 'target' } }] },
  });
  const res = buildPages({ components, context: tenantNoneContext() });
  expect(res.pages[0].requests[0].type).toBe('MongoDBAggregation');
});

test('a literal $search pipeline on a walled connection without tenant authored throws at build', () => {
  const contextWithTenant = testContext({ logger });
  contextWithTenant.connectionIds.add('walled');
  contextWithTenant.tenantConnectionIds.add('walled');
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [
          {
            id: 'my_request',
            type: 'Request',
            connectionId: 'walled',
            properties: { pipeline: [{ $search: { text: { query: 'q', path: 'name' } } }] },
          },
        ],
      },
    ],
  };
  expect(() => buildPages({ components, context: contextWithTenant })).toThrow(
    'Request "my_request" at page "page_1" contains "$search" on tenant connection "walled", which the tenant wall does not scope mechanically.'
  );
});

test('a literal $graphLookup on a walled connection without tenant authored throws at build', () => {
  const contextWithTenant = testContext({ logger });
  contextWithTenant.connectionIds.add('walled');
  contextWithTenant.tenantConnectionIds.add('walled');
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [
          {
            id: 'my_request',
            type: 'Request',
            connectionId: 'walled',
            properties: {
              pipeline: [{ $match: { a: 1 } }, { $graphLookup: { from: 'walled' } }],
            },
          },
        ],
      },
    ],
  };
  expect(() => buildPages({ components, context: contextWithTenant })).toThrow(
    'Request "my_request" at page "page_1" contains "$graphLookup" on tenant connection "walled"'
  );
});

test('a pipeline starting with a $text match on a walled connection builds without tenant authored', () => {
  const contextWithTenant = testContext({ logger });
  contextWithTenant.connectionIds.add('walled');
  contextWithTenant.tenantConnectionIds.add('walled');
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [
          {
            id: 'my_request',
            type: 'Request',
            connectionId: 'walled',
            properties: {
              pipeline: [
                { $match: { $text: { $search: 'q' } } },
                { $sort: { score: { $meta: 'textScore' } } },
              ],
            },
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context: contextWithTenant });
  expect(res.pages[0].requests[0].id).toBe('request:page_1:my_request');
  expect(res.pages[0].requests[0].tenant).toBeUndefined();
});

test('a $search pipeline with tenant authored passes the build check', () => {
  const contextWithTenant = testContext({ logger });
  contextWithTenant.connectionIds.add('walled');
  contextWithTenant.tenantConnectionIds.add('walled');
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [
          {
            id: 'my_request',
            type: 'Request',
            connectionId: 'walled',
            tenant: 'authored',
            properties: { pipeline: [{ $search: { text: { query: 'q', path: 'name' } } }] },
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context: contextWithTenant });
  expect(res.pages[0].requests[0].tenant).toBe('authored');
});

test('a $search pipeline on an unwalled connection passes the build check', () => {
  const contextWithConn = testContext({ logger });
  contextWithConn.connectionIds.add('open');
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [
          {
            id: 'my_request',
            type: 'Request',
            connectionId: 'open',
            properties: { pipeline: [{ $search: { text: { query: 'q', path: 'name' } } }] },
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context: contextWithConn });
  expect(res.pages[0].requests[0].id).toBe('request:page_1:my_request');
});

test('an operator-composed pipeline on a walled connection passes the build check silently', () => {
  const contextWithTenant = testContext({ logger });
  contextWithTenant.connectionIds.add('walled');
  contextWithTenant.tenantConnectionIds.add('walled');
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [
          {
            id: 'my_request',
            type: 'Request',
            connectionId: 'walled',
            properties: { pipeline: { '_array.concat': [[], []] } },
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context: contextWithTenant });
  expect(res.pages[0].requests[0].id).toBe('request:page_1:my_request');
});

test('request with valid connectionId', () => {
  const contextWithConnection = testContext({ logger });
  contextWithConnection.connectionIds.add('validConnection');
  const components = {
    pages: [
      {
        id: 'page_1',
        type: 'Container',
        auth,
        requests: [
          {
            id: 'request_1',
            type: 'Request',
            connectionId: 'validConnection',
          },
        ],
      },
    ],
  };
  const res = buildPages({ components, context: contextWithConnection });
  expect(res.pages[0].requests[0].connectionId).toBe('validConnection');
});

test('a request whose type its plugin says never writes is marked readOnly', () => {
  const readContext = testContext({ logger });
  readContext.typesMap = {
    requestMetas: {
      MongoDBFind: { checkRead: true, checkWrite: false },
      MongoDBUpdateOne: { checkRead: false, checkWrite: true },
    },
  };
  const components = {
    pages: [
      {
        id: 'page_1',
        auth,
        type: 'Container',
        requests: [
          { id: 'find', type: 'MongoDBFind' },
          { id: 'update', type: 'MongoDBUpdateOne' },
        ],
      },
    ],
  };
  const res = buildPages({ components, context: readContext });
  const readOnly = Object.fromEntries(
    res.pages[0].requests.map((request) => [request.requestId, request.readOnly])
  );
  expect(readOnly).toEqual({ find: true, update: false });
});

function pageWithRequest(request) {
  return {
    pages: [
      {
        id: 'page_1',
        type: 'Container',
        auth,
        requests: [{ id: 'my_request', type: 'Request', ...request }],
      },
    ],
  };
}

test.each([
  ['allow', 'allow'],
  ['an allow path list', { allow: ['messages', 'context.schema'] }],
  ['an allow path list with build markers', { allow: ['messages'], '~k': 'pages.0.requests.0' }],
])('request payloadOperators %s is accepted', (_, payloadOperators) => {
  const res = buildPages({ components: pageWithRequest({ payloadOperators }), context });
  expect(res.pages[0].requests[0].payloadOperators).toEqual(payloadOperators);
});

test.each([
  ['true', true],
  ['another string', 'all'],
  ['an array', ['messages']],
  ['an object without allow', { paths: ['messages'] }],
  ['an allow list with a number', { allow: ['messages', 1] }],
  ['an allow string', { allow: 'messages' }],
  ['an extra key', { allow: ['messages'], deny: ['x'] }],
])('request payloadOperators %s throws', (_, payloadOperators) => {
  expect(() => buildPages({ components: pageWithRequest({ payloadOperators }), context })).toThrow(
    'Request "my_request" at page "page_1" "payloadOperators" should be "allow" or an object with an "allow" array of payload paths.'
  );
});

test('request payloadSchema that ajv can compile is kept on the request', () => {
  const payloadSchema = {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id'],
    additionalProperties: false,
  };
  const res = buildPages({ components: pageWithRequest({ payloadSchema }), context });
  expect(res.pages[0].requests[0].payloadSchema).toEqual(payloadSchema);
});

test('request payloadSchema that ajv cannot compile throws at the request location', () => {
  const components = pageWithRequest({
    payloadSchema: { type: 'banana' },
    '~k': 'pages.0.requests.0',
  });
  let error;
  try {
    buildPages({ components, context });
  } catch (caught) {
    error = caught;
  }
  expect(error.name).toBe('ConfigError');
  expect(error.message).toMatch(
    /^Request "my_request" at page "page_1" payloadSchema is not a valid JSON Schema: schema is invalid: data\/type/
  );
  expect(error.configKey).toBe('pages.0.requests.0');
});

test('request payloadSchema that is not an object throws', () => {
  expect(() =>
    buildPages({ components: pageWithRequest({ payloadSchema: 'string' }), context })
  ).toThrow('Request "my_request" at page "page_1" payloadSchema should be an object.');
});

test.each([
  ['an array index', 'messages.0'],
  ['a bracket index', 'messages[0].input'],
  ['an empty path', ''],
  ['a leading dot', '.messages'],
  ['an empty segment', 'context..schema'],
])('request payloadOperators allow path with %s throws', (_, path) => {
  expect(() =>
    buildPages({
      components: pageWithRequest({ payloadOperators: { allow: ['messages', path] } }),
      context,
    })
  ).toThrow(
    `Request "my_request" at page "page_1" "payloadOperators" allow path "${path}" should be dot-separated keys with no array index or empty segment.`
  );
});
