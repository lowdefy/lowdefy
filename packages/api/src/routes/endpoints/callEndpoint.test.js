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

import { vi, beforeEach, describe, expect, test } from 'vitest';
import { AuthenticationError, ConfigError, UserError } from '@lowdefy/errors';
import { operatorsServer } from '@lowdefy/operators-js';

import callEndpoint from './callEndpoint.js';
import testContext from '../../test/testContext.js';

const logger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
});

test('InternalApi endpoint throws ConfigError with "does not exist" message', async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/internal_ep.json') {
      return {
        endpointId: 'internal_ep',
        type: 'InternalApi',
        auth: { public: true },
        routine: { ':return': 'secret' },
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    user: { id: 'user_1' },
  });
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'internal_ep',
      pageId: 'pageId',
      payload: {},
    })
  ).rejects.toThrow(ConfigError);
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'internal_ep',
      pageId: 'pageId',
      payload: {},
    })
  ).rejects.toThrow('API Endpoint "internal_ep" does not exist.');
});

test('a POST to a link endpoint throws the missing-endpoint error', async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/files.json') {
      return {
        endpointId: 'files',
        type: 'Api',
        link: true,
        auth: { public: true },
        routine: { ':return': 'https://x.test/a.png' },
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    user: { id: 'user_1' },
  });
  const call = callEndpoint(context, {
    blockId: 'blockId',
    endpointId: 'files',
    pageId: 'pageId',
    payload: {},
  });
  await expect(call).rejects.toThrow(ConfigError);
  await expect(call).rejects.toThrow('API Endpoint "files" does not exist.');
});

test('Api endpoint proceeds normally', async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/public_ep.json') {
      return {
        endpointId: 'public_ep',
        type: 'Api',
        auth: { public: true },
        routine: { ':return': 'public_data' },
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    user: { id: 'user_1' },
  });
  const result = await callEndpoint(context, {
    blockId: 'blockId',
    endpointId: 'public_ep',
    pageId: 'pageId',
    payload: {},
  });
  expect(result.success).toBe(true);
  expect(result.status).toBe('success');
});

test('unauthenticated call to a protected endpoint throws an authentication-required error', async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/protected_ep.json') {
      return {
        endpointId: 'protected_ep',
        type: 'Api',
        auth: { public: false },
        routine: { ':return': 'secret' },
      };
    }
    return null;
  });
  const context = testContext({ logger, readConfigFile: mockReadConfigFile });
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'protected_ep',
      pageId: 'pageId',
      payload: {},
    })
  ).rejects.toThrow('Authentication required for API endpoint "protected_ep".');
});

test('authenticated call with the wrong role throws a masked does-not-exist error', async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/protected_ep.json') {
      return {
        endpointId: 'protected_ep',
        type: 'Api',
        auth: { public: false, roles: ['admin'] },
        routine: { ':return': 'secret' },
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    user: { id: 'user_1', roles: ['viewer'] },
  });
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'protected_ep',
      pageId: 'pageId',
      payload: {},
    })
  ).rejects.toThrow('API Endpoint "protected_ep" does not exist.');
});

test('callEndpoint strips stack and the internal control config cause from the error it returns', async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/failing_ep.json') {
      return {
        endpointId: 'failing_ep',
        type: 'Api',
        auth: { public: true },
        // An unrecognised control makes handleControl throw with the control
        // config as a non-Error cause - server-only config the client must not
        // receive. This endpoint result body reaches a browser at HTTP 200.
        routine: { ':unknown': { internalDetail: 'server-only-config' } },
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    user: { id: 'user_1' },
  });

  const result = await callEndpoint(context, {
    blockId: 'blockId',
    endpointId: 'failing_ep',
    pageId: 'pageId',
    payload: {},
  });

  expect(result.status).toBe('error');
  expect(result.success).toBe(false);
  expect(result.error['~e'].message).toBe('Something went wrong.');
  expect(result.error['~e'].stack).toBeUndefined();
  expect(result.error['~e'].received).toBeUndefined();
  expect(result.error['~e'].cause).toBeUndefined();
  expect(JSON.stringify(result)).not.toContain('server-only-config');
});

test('callEndpoint keeps an author-written UserError cause and metaData from a :throw control', async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/throwing_ep.json') {
      return {
        endpointId: 'throwing_ep',
        type: 'Api',
        auth: { public: true },
        routine: { ':throw': 'Order rejected.', ':cause': { reason: 'out of stock' } },
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    user: { id: 'user_1' },
  });

  const result = await callEndpoint(context, {
    blockId: 'blockId',
    endpointId: 'throwing_ep',
    pageId: 'pageId',
    payload: {},
  });

  expect(result.status).toBe('error');
  expect(result.error['~e'].name).toBe('UserError');
  expect(result.error['~e'].message).toBe('Order rejected.');
  // UserError is the one class whose non-Error cause the author wrote for the
  // client, so it survives while its stack still does not.
  expect(result.error['~e'].cause).toEqual({ reason: 'out of stock' });
  expect(result.error['~e'].stack).toBeUndefined();
});

test('InternalApi error matches missing endpoint error message', async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/internal_ep.json') {
      return {
        endpointId: 'internal_ep',
        type: 'InternalApi',
        auth: { public: true },
        routine: [],
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    user: { id: 'user_1' },
  });

  // InternalApi should throw the exact same message as a missing endpoint
  const expectedMessage = 'API Endpoint "internal_ep" does not exist.';
  expect.assertions(2);
  try {
    await callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'internal_ep',
      pageId: 'pageId',
      payload: {},
    });
  } catch (err) {
    expect(err.message).toBe(expectedMessage);
    expect(err).toBeInstanceOf(ConfigError);
  }
});

test("InternalApi endpoint throws AuthenticationError for an anonymous human on an auth'd app", async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/internal_ep.json') {
      return {
        endpointId: 'internal_ep',
        type: 'InternalApi',
        auth: { public: true },
        routine: { ':return': 'secret' },
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    authEnforcement: { public: false },
    user: null,
  });
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'internal_ep',
      pageId: 'pageId',
      payload: {},
    })
  ).rejects.toThrow(AuthenticationError);
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'internal_ep',
      pageId: 'pageId',
      payload: {},
    })
  ).rejects.toThrow('Authentication required for API endpoint "internal_ep".');
});

test("InternalApi endpoint throws ConfigError for a resolved user on an auth'd app", async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/internal_ep.json') {
      return {
        endpointId: 'internal_ep',
        type: 'InternalApi',
        auth: { public: true },
        routine: { ':return': 'secret' },
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    authEnforcement: { public: false },
    user: { id: 'user_1' },
  });
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'internal_ep',
      pageId: 'pageId',
      payload: {},
    })
  ).rejects.toThrow(ConfigError);
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'internal_ep',
      pageId: 'pageId',
      payload: {},
    })
  ).rejects.toThrow('API Endpoint "internal_ep" does not exist.');
});

// An InternalApi endpoint must be indistinguishable from a nonexistent one on
// both the unauthenticated and authenticated paths - otherwise the fork itself
// becomes the oracle.
test('InternalApi endpoint error is identical to a missing endpoint error for an anonymous human', async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/internal_ep.json') {
      return {
        endpointId: 'internal_ep',
        type: 'InternalApi',
        auth: { public: true },
        routine: { ':return': 'secret' },
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    authEnforcement: { public: false },
    user: null,
  });

  const internalErr = await callEndpoint(context, {
    blockId: 'blockId',
    endpointId: 'internal_ep',
    pageId: 'pageId',
    payload: {},
  }).catch((err) => err);
  const missingErr = await callEndpoint(context, {
    blockId: 'blockId',
    endpointId: 'internal_ep_missing',
    pageId: 'pageId',
    payload: {},
  }).catch((err) => err);

  expect(internalErr).toBeInstanceOf(AuthenticationError);
  expect(missingErr).toBeInstanceOf(AuthenticationError);
  expect(internalErr.message).toBe('Authentication required for API endpoint "internal_ep".');
  expect(missingErr.message).toBe(
    'Authentication required for API endpoint "internal_ep_missing".'
  );
});

function createOrderReadConfigFile({ async = false } = {}) {
  return vi.fn((path) => {
    if (path === 'api/create_order.json') {
      return {
        endpointId: 'create_order',
        type: 'Api',
        auth: { public: true },
        async,
        payloadSchema: {
          type: 'object',
          properties: { quantity: { type: 'number' } },
          required: ['quantity'],
        },
        routine: { ':return': 'ran' },
      };
    }
    return null;
  });
}

test('callEndpoint rejects a page CallAPI payload that violates the payloadSchema with a ConfigError before the routine runs', async () => {
  const context = testContext({
    logger,
    readConfigFile: createOrderReadConfigFile(),
    user: { id: 'user_1' },
  });
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'create_order',
      pageId: 'pageId',
      payload: { quantity: 'two' },
    })
  ).rejects.toThrow(
    'Payload for endpoint "create_order" does not match its payloadSchema at /quantity: must be number.'
  );
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'create_order',
      pageId: 'pageId',
      payload: {},
    })
  ).rejects.toThrow(ConfigError);

  const result = await callEndpoint(context, {
    blockId: 'blockId',
    endpointId: 'create_order',
    pageId: 'pageId',
    payload: { quantity: 2 },
  });
  expect(result.success).toBe(true);
  expect(result.response).toBe('ran');
});

test('callEndpoint rejects a payload that violates the payloadSchema of an async endpoint before accepting it', async () => {
  const waitUntil = vi.fn();
  const context = testContext({
    logger,
    readConfigFile: createOrderReadConfigFile({ async: true }),
    user: { id: 'user_1' },
  });
  context.waitUntil = waitUntil;
  await expect(
    callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'create_order',
      pageId: 'pageId',
      payload: { quantity: 'two' },
    })
  ).rejects.toThrow(ConfigError);
  expect(waitUntil).not.toHaveBeenCalled();
});

test('callEndpoint rejects a payload from a call that names no page with a UserError: an API client sent it', async () => {
  const context = testContext({
    logger,
    readConfigFile: createOrderReadConfigFile(),
    user: { id: 'user_1' },
  });
  await expect(
    callEndpoint(context, {
      endpointId: 'create_order',
      payload: { quantity: 'two' },
    })
  ).rejects.toThrow(UserError);
});

test('callEndpoint rejects an MCP tool call payload with a UserError though it names a placeholder page', async () => {
  const context = testContext({
    logger,
    readConfigFile: createOrderReadConfigFile(),
    user: { id: 'user_1' },
  });
  await expect(
    callEndpoint(context, {
      blockId: '_mcp',
      endpointId: 'create_order',
      outsideCaller: true,
      pageId: '_mcp',
      payload: { quantity: 'two' },
    })
  ).rejects.toThrow(UserError);
});

test('callEndpoint checks a call without a payload as an empty object, as every other caller does', async () => {
  const context = testContext({
    logger,
    readConfigFile: vi.fn(() => ({
      endpointId: 'list_orders',
      type: 'Api',
      auth: { public: true },
      payloadSchema: { type: 'object', properties: { status: { type: 'string' } } },
      routine: { ':return': 'listed' },
    })),
    user: { id: 'user_1' },
  });
  const result = await callEndpoint(context, {
    blockId: 'blockId',
    endpointId: 'list_orders',
    pageId: 'pageId',
  });
  expect(result.success).toBe(true);
  expect(result.response).toBe('listed');
});

test('the endpoint debug log names the call by ids and leaves the payload out', async () => {
  const mockReadConfigFile = vi.fn((path) => {
    if (path === 'api/save_thread.json') {
      return {
        endpointId: 'save_thread',
        type: 'Api',
        auth: { public: true },
        routine: { ':return': 'saved' },
      };
    }
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile: mockReadConfigFile,
    user: { id: 'user_1' },
  });
  await callEndpoint(context, {
    blockId: 'chat',
    endpointId: 'save_thread',
    pageId: 'support',
    payload: {
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'My ID is 8001015009087' }] }],
    },
  });
  expect(logger.debug).toHaveBeenCalledWith({
    event: 'debug_endpoint',
    blockId: 'chat',
    endpointId: 'save_thread',
    pageId: 'support',
  });
  const logged = JSON.stringify(
    ['debug', 'info', 'warn', 'error'].flatMap((level) => logger[level].mock.calls)
  );
  expect(logged).not.toContain('8001015009087');
});

describe('a page call from another build', () => {
  const readConfigFile = vi.fn((path) => {
    if (path === 'api/public_ep.json') {
      return {
        endpointId: 'public_ep',
        type: 'Api',
        auth: { public: true },
        routine: { ':return': 'public_data' },
      };
    }
    if (path === 'api/schema_ep.json') {
      return {
        endpointId: 'schema_ep',
        type: 'Api',
        auth: { public: true },
        payloadSchema: { type: 'object', required: ['quantity'] },
        routine: { ':return': 'ran' },
      };
    }
    if (path === 'api/internal_ep.json') {
      return {
        endpointId: 'internal_ep',
        type: 'InternalApi',
        auth: { public: true },
        routine: { ':return': 'secret' },
      };
    }
    return null;
  });
  function otherBuildContext({ authEnforcement = null, user = { id: 'user_1' } } = {}) {
    return testContext({
      appMeta: { buildId: 'build-2' },
      authEnforcement,
      headers: { 'x-lowdefy-build': 'build-1' },
      logger,
      readConfigFile,
      user,
    });
  }
  const params = (endpointId) => ({ blockId: 'b', endpointId, pageId: 'p', payload: {} });

  test('runs an endpoint the current build has', async () => {
    const result = await callEndpoint(otherBuildContext(), params('public_ep'));
    expect(result.success).toBe(true);
  });

  test.each(['missing_ep', 'internal_ep'])(
    'refuses %s as from another build, with the server build',
    async (endpointId) => {
      const call = callEndpoint(otherBuildContext(), params(endpointId));
      await expect(call).rejects.toThrow(UserError);
      await expect(call).rejects.toMatchObject({ buildId: 'build-2' });
    }
  );

  test('answers a payload the current payloadSchema rejects as a config error, with no reload', async () => {
    // A 409 would reload the tab and throw away what the user entered.
    const call = callEndpoint(otherBuildContext(), params('schema_ep'));
    await expect(call).rejects.toThrow(ConfigError);
    await expect(call).rejects.not.toHaveProperty('buildId');
  });

  test('runs a payload the current payloadSchema accepts', async () => {
    const result = await callEndpoint(otherBuildContext(), {
      ...params('schema_ep'),
      payload: { quantity: 2 },
    });
    expect(result.success).toBe(true);
    expect(result.response).toBe('ran');
  });

  test.each(['missing_ep', 'internal_ep'])(
    "tells an anonymous human on an auth'd app to authenticate for %s",
    async (endpointId) => {
      const call = callEndpoint(
        otherBuildContext({ authEnforcement: { public: false }, user: null }),
        params(endpointId)
      );
      await expect(call).rejects.toThrow(AuthenticationError);
    }
  );
});

function lookupReadConfigFile({ payloadOperators, async = false } = {}) {
  return vi.fn((path) => {
    if (path === 'api/lookup.json') {
      return {
        endpointId: 'lookup',
        type: 'Api',
        auth: { public: true },
        async,
        payloadOperators,
        routine: { ':return': { _payload: true } },
      };
    }
    return null;
  });
}

describe('callEndpoint refuses "$" keys in the payload', () => {
  const payloads = [
    { id: { $ne: null } },
    { a: { b: { c: { $gt: '' } } } },
    { ids: ['a', { $regex: '.*' }] },
  ];

  test.each([
    ['a page CallAPI', { blockId: 'blockId', pageId: 'pageId' }],
    ['an API client', {}],
    ['an MCP tool call', { blockId: '_mcp', pageId: '_mcp', outsideCaller: true }],
  ])('from %s with a UserError before the routine runs', async (_, caller) => {
    const waitUntil = vi.fn();
    const context = testContext({
      logger,
      operators: operatorsServer,
      readConfigFile: lookupReadConfigFile({ async: true }),
      user: { id: 'user_1' },
    });
    context.waitUntil = waitUntil;
    for (const payload of payloads) {
      await expect(
        callEndpoint(context, { ...caller, endpointId: 'lookup', payload })
      ).rejects.toThrow(UserError);
    }
    await expect(
      callEndpoint(context, { ...caller, endpointId: 'lookup', payload: payloads[0] })
    ).rejects.toThrow(
      'Endpoint "lookup" refuses payload keys that start with "$". Found one at "id.$ne".'
    );
    expect(waitUntil).not.toHaveBeenCalled();
  });

  test('passes them when the endpoint sets payloadOperators allow', async () => {
    const context = testContext({
      logger,
      operators: operatorsServer,
      readConfigFile: lookupReadConfigFile({ payloadOperators: 'allow' }),
      user: { id: 'user_1' },
    });
    const result = await callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'lookup',
      pageId: 'pageId',
      payload: { query: { $or: [{ a: { $gt: 1 } }] } },
    });
    expect(result.success).toBe(true);
    expect(result.response).toEqual({ query: { $or: [{ a: { $gt: 1 } }] } });
  });

  test('passes them under allowed paths and refuses them elsewhere', async () => {
    const context = testContext({
      logger,
      operators: operatorsServer,
      readConfigFile: lookupReadConfigFile({ payloadOperators: { allow: ['messages'] } }),
      user: { id: 'user_1' },
    });
    const messages = [{ input: { $gt: 1 } }];
    const result = await callEndpoint(context, {
      blockId: 'blockId',
      endpointId: 'lookup',
      pageId: 'pageId',
      payload: { messages },
    });
    expect(result.response).toEqual({ messages });
    await expect(
      callEndpoint(context, {
        blockId: 'blockId',
        endpointId: 'lookup',
        pageId: 'pageId',
        payload: { messages, conversationId: { $ne: null } },
      })
    ).rejects.toThrow('Found one at "conversationId.$ne".');
  });
});
