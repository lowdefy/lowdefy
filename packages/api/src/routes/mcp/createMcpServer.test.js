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

import path from 'path';

import { vi, beforeEach, expect, test } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { operatorsServer } from '@lowdefy/operators-js';

import createMcpServer, { scopeCovers } from './createMcpServer.js';
import testContext from '../../test/testContext.js';

const logger = {
  child() {
    return this;
  },
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

const mcpJson = {
  name: 'test-tools',
  version: '1.0.0',
  configured: true,
  hasPublicTool: true,
  endpoints: [
    { id: 'health', scope: 'mcp:read' },
    { id: 'get-customer', scope: 'mcp:read' },
    { id: 'update-customer', scope: 'mcp:write' },
  ],
  views: { configured: false, pages: {}, sources: [] },
};

const healthConfig = {
  endpointId: 'health',
  id: 'endpoint:health',
  type: 'Api',
  auth: { public: true },
  description: 'Health check.',
  payloadSchema: { type: 'object' },
  routine: { ':return': { ok: true } },
};

const getCustomerConfig = {
  endpointId: 'get-customer',
  id: 'endpoint:get-customer',
  type: 'Api',
  auth: { public: false, roles: ['support'] },
  description: 'Look up a customer.',
  payloadSchema: { type: 'object', properties: { customerId: { type: 'string' } } },
  routine: { ':return': { name: 'Ada' } },
};

const updateCustomerConfig = {
  endpointId: 'update-customer',
  id: 'endpoint:update-customer',
  type: 'Api',
  auth: { public: false, roles: ['support'] },
  description: 'Update a customer.',
  payloadSchema: { type: 'object', properties: { customerId: { type: 'string' } } },
  routine: { ':return': { updated: true } },
};

const anonymousMcpAuth = { orgId: 'org_1', tokenStatus: 'none', parseableJwt: true };

function memberMcpAuth(grantedScopes) {
  return { orgId: 'org_1', tokenStatus: 'valid', parseableJwt: true, grantedScopes };
}

// A driver error of the kind the wire policy exists for: its message carries a
// connection string the end user must never see.
const foreignError = new Error('connect ECONNREFUSED postgres://admin:hunter22@10.0.0.5:5432');

const mockFailingRequest = vi.fn(() => {
  throw foreignError;
});
mockFailingRequest.schema = {};
mockFailingRequest.meta = { checkRead: false, checkWrite: false };

// The afterToolCall hook's routine records the payload it was called with. The
// delay makes a hook that is not awaited visible: its call would land after
// the tool reply.
const hookCalls = [];
const mockRecordRequest = vi.fn(async ({ request }) => {
  await new Promise((resolve) => setTimeout(resolve, 20));
  hookCalls.push(request.call);
  return null;
});
mockRecordRequest.schema = {};
mockRecordRequest.meta = { checkRead: false, checkWrite: false };

const connections = {
  TestConnection: {
    schema: {},
    requests: { FailingRequest: mockFailingRequest, RecordRequest: mockRecordRequest },
  },
};

const failingRequestHealthConfig = {
  ...healthConfig,
  routine: {
    id: 'request:health:lookup',
    type: 'FailingRequest',
    stepId: 'lookup',
    connectionId: 'test',
    properties: {},
  },
};

function createContext({
  authEnforcement = null,
  configs = {},
  mcpAuth,
  mode = 'prod',
  user = null,
} = {}) {
  const operators = {
    ...operatorsServer,
    _fail: () => {
      throw new Error('Boom.');
    },
  };
  const files = {
    'mcp.json': mcpJson,
    'api/health.json': healthConfig,
    'api/get-customer.json': getCustomerConfig,
    'api/update-customer.json': updateCustomerConfig,
    'connections/test.json': {
      id: 'connection:test',
      type: 'TestConnection',
      connectionId: 'test',
    },
    ...configs,
  };
  const readConfigFile = vi.fn((path) => files[path] ?? null);
  const context = testContext({
    authEnforcement,
    connections,
    logger,
    mode,
    operators,
    readConfigFile,
    user,
  });
  context.mcpAuth = mcpAuth ?? anonymousMcpAuth;
  context.authorizeOutcome = vi.fn(context.authorizeOutcome);
  return context;
}

async function connectClient(server) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return client;
}

async function listToolNames(context) {
  const server = await createMcpServer({ context });
  const client = await connectClient(server);
  const { tools } = await client.listTools();
  return tools.map((tool) => tool.name);
}

beforeEach(() => {
  vi.clearAllMocks();
  hookCalls.length = 0;
});

test('createMcpServer advertises configured branding in serverInfo, stripping build markers', async () => {
  // As read from the build artifact: ~arr already unwrapped, ~k keys still present.
  const iconsArtifact = [
    {
      src: 'https://example.com/icon-512.png',
      mimeType: 'image/png',
      sizes: ['512x512'],
      '~k': 'm1',
    },
  ];
  const icons = [
    { src: 'https://example.com/icon-512.png', mimeType: 'image/png', sizes: ['512x512'] },
  ];
  const context = createContext({
    configs: {
      'mcp.json': {
        ...mcpJson,
        title: 'Test Tools',
        websiteUrl: 'https://example.com',
        icons: iconsArtifact,
      },
    },
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);
  expect(client.getServerVersion()).toEqual({
    name: 'test-tools',
    version: '1.0.0',
    title: 'Test Tools',
    websiteUrl: 'https://example.com',
    icons,
  });
});

test('createMcpServer omits branding keys that are not configured', async () => {
  const context = createContext();
  const server = await createMcpServer({ context });
  const client = await connectClient(server);
  expect(client.getServerVersion()).toEqual({ name: 'test-tools', version: '1.0.0' });
});

async function initializeResult(context) {
  const server = await createMcpServer({ context });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const send = vi.spyOn(serverTransport, 'send');
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  const [response] = send.mock.calls.find(([message]) => message.result?.protocolVersion);
  return response.result;
}

test('createMcpServer sends configured instructions in the initialize result', async () => {
  const context = createContext({
    configs: {
      'mcp.json': { ...mcpJson, instructions: 'Look up a customer before updating them.' },
    },
  });
  const result = await initializeResult(context);
  expect(result.instructions).toEqual('Look up a customer before updating them.');
});

test('createMcpServer sends no instructions key when instructions are not configured', async () => {
  const context = createContext();
  const result = await initializeResult(context);
  expect(Object.keys(result)).not.toContain('instructions');
});

test('createMcpServer returns null when mcp is not configured', async () => {
  const context = createContext({
    configs: { 'mcp.json': { configured: false, endpoints: [] } },
  });
  const server = await createMcpServer({ context });
  expect(server).toBe(null);
});

test('tools/list for an anonymous caller returns only public tools', async () => {
  const context = createContext({ user: null, mcpAuth: anonymousMcpAuth });
  const names = await listToolNames(context);
  expect(names).toEqual(['health']);
  expect(context.authorizeOutcome).toHaveBeenCalled();
  expect(context.authorize).toBeUndefined();
});

test('tools/list for a member with an mcp:read grant returns read tools and no write tools', async () => {
  const context = createContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
  });
  const names = await listToolNames(context);
  expect(names).toEqual(['health', 'get-customer']);
});

test('tools/list for a member with an mcp:write grant returns read and write tools', async () => {
  const context = createContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:write']),
  });
  const names = await listToolNames(context);
  expect(names).toEqual(['health', 'get-customer', 'update-customer']);
});

test('tools/list for a member whose grant is empty returns no tools', async () => {
  const context = createContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth([]),
  });
  const names = await listToolNames(context);
  expect(names).toEqual([]);
});

test('tools/list for a member with the wrong role hides the role-gated tools', async () => {
  const context = createContext({
    user: { id: 'user_1', roles: ['viewer'] },
    mcpAuth: memberMcpAuth(['mcp:write']),
  });
  const names = await listToolNames(context);
  expect(names).toEqual(['health']);
});

test('tools/list hides gated tools when the outcome is enrol_required', async () => {
  const context = createContext({
    authEnforcement: { twoFactorRequired: true, twoFactorEnrolPageId: '2fa-enrol' },
    user: { id: 'user_1', roles: ['support'], two_factor_enrolled: false },
    mcpAuth: memberMcpAuth(['mcp:write']),
  });
  const names = await listToolNames(context);
  expect(names).toEqual(['health']);
});

test('tools/list cleans build-artifact markers from a payloadSchema with arrays', async () => {
  // Build artifacts wrap location-marked arrays as { '~arr': [...], '~k': '...' }
  // and stamp array items with '~k'/'~r' - as the real build output does for
  // JSON Schema keywords like `required` and `enum`. tools/list must hand the
  // MCP client plain JSON arrays, not these wrapper objects.
  const builtPayloadSchema = {
    type: 'object',
    properties: {
      query: { type: 'string' },
      status: {
        type: 'string',
        enum: {
          '~arr': ['open', 'closed'],
          '~k': 'api.health.payloadSchema.properties.status.enum',
        },
      },
    },
    required: { '~arr': ['query'], '~k': 'api.health.payloadSchema.required' },
  };

  const context = createContext({
    configs: {
      'api/health.json': { ...healthConfig, payloadSchema: builtPayloadSchema },
    },
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const { tools } = await client.listTools();
  const tool = tools.find((t) => t.name === 'health');
  expect(tool.inputSchema).toEqual({
    type: 'object',
    properties: {
      query: { type: 'string' },
      status: { type: 'string', enum: ['open', 'closed'] },
    },
    required: ['query'],
  });
  expect(JSON.stringify(tool.inputSchema)).not.toContain('~arr');
  expect(JSON.stringify(tool.inputSchema)).not.toContain('~k');
});

test('tools/list sends configured annotations and omits them when not configured', async () => {
  const context = createContext({
    configs: {
      'mcp.json': {
        ...mcpJson,
        endpoints: [
          {
            id: 'health',
            scope: 'mcp:read',
            annotations: { title: 'Health', readOnlyHint: true, '~k': 'mcp.endpoints.0' },
          },
        ],
      },
    },
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);
  const { tools } = await client.listTools();
  expect(tools.find((t) => t.name === 'health').annotations).toEqual({
    title: 'Health',
    readOnlyHint: true,
  });

  const plainClient = await connectClient(await createMcpServer({ context: createContext() }));
  const { tools: plainTools } = await plainClient.listTools();
  expect(Object.keys(plainTools.find((t) => t.name === 'health'))).not.toContain('annotations');
});

test('tools/call runs an allowed endpoint routine and returns its response', async () => {
  const context = createContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({
    name: 'get-customer',
    arguments: { customerId: 'c_1' },
  });
  expect(result.isError).toBeFalsy();
  expect(JSON.parse(result.content[0].text)).toEqual({ name: 'Ada' });
  expect(context.authorizeOutcome).toHaveBeenCalled();
});

test('tools/call returns an error result for an unknown tool', async () => {
  const context = createContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:write']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'nope', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content).toEqual([{ type: 'text', text: 'Unknown tool "nope".' }]);
});

test('tools/call answers an anonymous caller on a gated tool exactly like an unknown tool', async () => {
  const context = createContext({ user: null, mcpAuth: anonymousMcpAuth });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'get-customer', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content).toEqual([{ type: 'text', text: 'Unknown tool "get-customer".' }]);
  expect(logger.error).not.toHaveBeenCalled();
});

test('tools/call warns once instead of logging an error when the endpoint gate refuses', async () => {
  const context = createContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
  });
  // Visible to the tool listing, refused by the endpoint's own gate - the
  // shape that reaches the handler's catch as an AuthorizationError.
  context.authorizeOutcome = vi.fn().mockReturnValueOnce('allow').mockReturnValue('deny');
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'get-customer', arguments: {} });
  expect(result.isError).toBe(true);
  expect(logger.error).not.toHaveBeenCalled();
  expect(logger.warn).toHaveBeenCalledWith(
    'Refused MCP tool call: get-customer - API Endpoint "get-customer" does not exist.'
  );
});

test('tools/call answers a role shortfall exactly like an unknown tool', async () => {
  const context = createContext({
    user: { id: 'user_1', roles: ['viewer'] },
    mcpAuth: memberMcpAuth(['mcp:write']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'get-customer', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content).toEqual([{ type: 'text', text: 'Unknown tool "get-customer".' }]);
});

test('tools/call answers a scope shortfall exactly like an unknown tool', async () => {
  const context = createContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'update-customer', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content).toEqual([{ type: 'text', text: 'Unknown tool "update-customer".' }]);
});

test('tools/call answers an enrol_required outcome exactly like an unknown tool', async () => {
  const context = createContext({
    authEnforcement: { twoFactorRequired: true, twoFactorEnrolPageId: '2fa-enrol' },
    user: { id: 'user_1', roles: ['support'], two_factor_enrolled: false },
    mcpAuth: memberMcpAuth(['mcp:write']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'get-customer', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content).toEqual([{ type: 'text', text: 'Unknown tool "get-customer".' }]);
});

test('scopeCovers applies no filter when the caller carries no token', () => {
  expect(scopeCovers({ grantedScopes: undefined, endpointScope: 'mcp:read' })).toBe(true);
  expect(scopeCovers({ grantedScopes: undefined, endpointScope: 'mcp:write' })).toBe(true);
});

test('scopeCovers grants mcp:read endpoints to read and write grants', () => {
  expect(scopeCovers({ grantedScopes: ['mcp:read'], endpointScope: 'mcp:read' })).toBe(true);
  expect(scopeCovers({ grantedScopes: ['mcp:write'], endpointScope: 'mcp:read' })).toBe(true);
});

test('scopeCovers grants mcp:write endpoints to write grants only', () => {
  expect(scopeCovers({ grantedScopes: ['mcp:write'], endpointScope: 'mcp:write' })).toBe(true);
  expect(scopeCovers({ grantedScopes: ['mcp:read'], endpointScope: 'mcp:write' })).toBe(false);
});

test('scopeCovers covers nothing for an empty grant', () => {
  expect(scopeCovers({ grantedScopes: [], endpointScope: 'mcp:read' })).toBe(false);
  expect(scopeCovers({ grantedScopes: [], endpointScope: 'mcp:write' })).toBe(false);
});

const failingConfig = {
  endpointId: 'failing',
  id: 'endpoint:failing',
  type: 'Api',
  auth: { public: true },
  description: 'Always fails.',
  payloadSchema: { type: 'object' },
  // An operator failure is a fault, so runRoutine passes the error through
  // handleError - unlike :throw, which is a UserError.
  routine: { ':return': { _fail: true } },
};

const failingMcpJson = {
  ...mcpJson,
  endpoints: [...mcpJson.endpoints, { id: 'failing', scope: 'mcp:read' }],
};

test('tools/call returns the generic message of a failed routine in prod', async () => {
  const context = createContext({
    configs: { 'mcp.json': failingMcpJson, 'api/failing.json': failingConfig },
  });
  context.configDirectory = '/app';
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'failing', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toBe('Something went wrong.');
});

test('tools/call appends the config source of a failed routine in dev', async () => {
  const context = createContext({
    configs: { 'mcp.json': failingMcpJson, 'api/failing.json': failingConfig },
    mode: 'dev',
  });
  context.configDirectory = '/app';
  // Mirrors createHandleError in server-dev, which resolves the location onto the error.
  context.handleError = vi.fn(async (error) => {
    error.source = `${path.resolve('/app/api/failing.yaml')}:4`;
    error.handled = true;
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'failing', arguments: {} });
  expect(result.isError).toBe(true);
  expect(context.handleError).toHaveBeenCalledTimes(1);
  expect(result.content[0].text).toContain('Boom.');
  expect(result.content[0].text).toContain(` (at ${path.join('api', 'failing.yaml')}:4)`);
});

test('tools/call routes an unexpected failure through handleError and reports its source in dev', async () => {
  const context = createContext({ mode: 'dev' });
  context.configDirectory = '/app';
  context.handleError = vi.fn(async (error) => {
    error.source = 'api/get-customer.yaml:2';
    error.handled = true;
  });
  context.authorizeOutcome = vi.fn(() => {
    throw new Error('Authorization exploded.');
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'health', arguments: {} });
  expect(result.isError).toBe(true);
  expect(context.handleError).toHaveBeenCalledTimes(1);
  expect(context.handleError.mock.calls[0][0].message).toEqual('Authorization exploded.');
  expect(result.content[0].text).toEqual('Authorization exploded. (at api/get-customer.yaml:2)');
  expect(logger.warn).not.toHaveBeenCalled();
});

test('tools/call returns the generic message in prod when an endpoint step throws a foreign error', async () => {
  const context = createContext({ configs: { 'api/health.json': failingRequestHealthConfig } });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'health', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toBe('Something went wrong.');
});

test('tools/call returns the generic message in prod for an error thrown outside the endpoint result', async () => {
  const context = createContext();
  context.readConfigFile.mockImplementation((path) => {
    if (path === 'mcp.json') return mcpJson;
    throw new Error('ENOENT: no such file /srv/app/.lowdefy/server/build/api/health.json');
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'health', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toBe('Something went wrong.');
  expect(logger.error).toHaveBeenCalled();
});

test('tools/call returns the devError message, config location and hint in dev', async () => {
  const context = createContext({
    configs: { 'api/health.json': failingRequestHealthConfig },
    mode: 'dev',
  });
  // Mirrors the dev server's error sink, which resolves the config location onto the error
  // before the endpoint result is built.
  context.handleError = async (error) => {
    error.source = 'api/health.yaml:12';
    error.hint = 'Check the connection properties.';
    error.handled = true;
  };
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'health', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toContain(
    'connect ECONNREFUSED postgres://admin:hunter22@10.0.0.5:5432'
  );
  expect(result.content[0].text).toMatch(
    / \(at api\/health\.yaml:12\) Hint: Check the connection properties\.$/
  );
});

test('tools/call keeps the raw message in dev for an error thrown outside the endpoint result', async () => {
  const context = createContext({ mode: 'dev' });
  context.readConfigFile.mockImplementation((path) => {
    if (path === 'mcp.json') return mcpJson;
    throw new Error('ENOENT: no such file api/health.json');
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'health', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toBe('ENOENT: no such file api/health.json');
});

test('tools/call answers a payload that violates the payloadSchema with isError and one warning', async () => {
  const context = createContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({
    name: 'get-customer',
    arguments: { customerId: 42 },
  });
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toEqual(
    'Payload for endpoint "get-customer" does not match its payloadSchema at /customerId: must be string.'
  );
  expect(logger.error).not.toHaveBeenCalled();
  expect(logger.warn).toHaveBeenCalledWith(
    'Refused MCP tool call: get-customer - Payload for endpoint "get-customer" does not match its payloadSchema at /customerId: must be string.'
  );
});

const recordToolCallConfig = {
  endpointId: 'record-tool-call',
  id: 'endpoint:record-tool-call',
  type: 'InternalApi',
  auth: { public: true },
  routine: {
    id: 'request:record-tool-call:record',
    type: 'RecordRequest',
    stepId: 'record',
    connectionId: 'test',
    properties: { call: { _payload: true } },
  },
};

function createHookContext({ hookConfig = recordToolCallConfig, ...options } = {}) {
  return createContext({
    ...options,
    configs: {
      'mcp.json': { ...failingMcpJson, afterToolCall: 'record-tool-call' },
      'api/failing.json': failingConfig,
      'api/record-tool-call.json': hookConfig,
      ...options.configs,
    },
  });
}

test('tools/call runs the afterToolCall hook with the call and its response before returning', async () => {
  const context = createHookContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({
    name: 'get-customer',
    arguments: { customerId: 'c_1' },
  });
  expect(result.isError).toBeFalsy();
  expect(JSON.parse(result.content[0].text)).toEqual({ name: 'Ada' });
  expect(hookCalls).toEqual([
    {
      tool: 'get-customer',
      endpoint_id: 'get-customer',
      scope: 'mcp:read',
      payload: { customerId: 'c_1' },
      success: true,
      response: { name: 'Ada' },
    },
  ]);
  expect(logger.warn).not.toHaveBeenCalled();
});

test('tools/call runs the afterToolCall hook with a null response when the endpoint fails', async () => {
  const context = createHookContext();
  context.configDirectory = '/app';
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'failing', arguments: { attempt: 1 } });
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toBe('Something went wrong.');
  expect(hookCalls).toEqual([
    {
      tool: 'failing',
      endpoint_id: 'failing',
      scope: 'mcp:read',
      payload: { attempt: 1 },
      success: false,
      response: null,
    },
  ]);
});

test('tools/call does not run the afterToolCall hook for an unknown tool', async () => {
  const context = createHookContext();
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'nope', arguments: {} });
  expect(result.content).toEqual([{ type: 'text', text: 'Unknown tool "nope".' }]);
  expect(mockRecordRequest).not.toHaveBeenCalled();
});

test('tools/call does not run the afterToolCall hook for a scope shortfall', async () => {
  const context = createHookContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'update-customer', arguments: {} });
  expect(result.content).toEqual([{ type: 'text', text: 'Unknown tool "update-customer".' }]);
  expect(mockRecordRequest).not.toHaveBeenCalled();
});

test('tools/call does not run the afterToolCall hook for a payload the payloadSchema rejects', async () => {
  const context = createHookContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'get-customer', arguments: { customerId: 42 } });
  expect(result.isError).toBe(true);
  expect(mockRecordRequest).not.toHaveBeenCalled();
});

test('tools/call keeps the reply and warns when the afterToolCall hook routine fails', async () => {
  mockRecordRequest.mockImplementationOnce(async () => {
    throw new Error('Record store is down.');
  });
  const context = createHookContext();
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'health', arguments: {} });
  expect(result.isError).toBeFalsy();
  expect(JSON.parse(result.content[0].text)).toEqual({ ok: true });
  expect(logger.warn).toHaveBeenCalledWith(
    expect.objectContaining({
      event: 'warn_mcp_after_tool_call',
      hook: 'record-tool-call',
      tool: 'health',
      status: 'error',
    }),
    expect.stringContaining('MCP afterToolCall hook "record-tool-call" failed after tool "health"')
  );
});

test('tools/call keeps the reply and warns when the afterToolCall hook throws', async () => {
  // A protected hook refuses the anonymous caller of a public tool: invokeEndpoint
  // throws before any routine runs.
  const context = createHookContext({
    hookConfig: { ...recordToolCallConfig, auth: { public: false } },
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'health', arguments: {} });
  expect(result.isError).toBeFalsy();
  expect(JSON.parse(result.content[0].text)).toEqual({ ok: true });
  expect(mockRecordRequest).not.toHaveBeenCalled();
  expect(logger.warn).toHaveBeenCalledWith(
    expect.objectContaining({
      event: 'warn_mcp_after_tool_call',
      hook: 'record-tool-call',
      tool: 'health',
    }),
    'MCP afterToolCall hook "record-tool-call" failed after tool "health": Authentication required for API endpoint "record-tool-call".'
  );
});

test('tools/call keeps the reply and reports a hook fault the routine never reached', async () => {
  // A hook whose payloadSchema the call does not match is the app's own config fault.
  const context = createHookContext({
    hookConfig: {
      ...recordToolCallConfig,
      payloadSchema: { type: 'object', properties: { tool: { type: 'number' } } },
    },
  });
  const handleError = vi.spyOn(context, 'handleError');
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'health', arguments: {} });
  expect(result.isError).toBeFalsy();
  expect(mockRecordRequest).not.toHaveBeenCalled();
  expect(logger.warn).toHaveBeenCalledWith(
    expect.objectContaining({ event: 'warn_mcp_after_tool_call', hook: 'record-tool-call' }),
    expect.stringContaining('does not match its payloadSchema')
  );
  expect(handleError).toHaveBeenCalledWith(expect.objectContaining({ name: 'ConfigError' }));
});

test('tools/call does not report a refused afterToolCall hook as a fault', async () => {
  const context = createHookContext({
    hookConfig: { ...recordToolCallConfig, auth: { public: false } },
  });
  const handleError = vi.spyOn(context, 'handleError');
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  await client.callTool({ name: 'health', arguments: {} });
  expect(handleError).not.toHaveBeenCalled();
});

test('tools/call answers arguments with "$" keys with isError and one warning, before the hook', async () => {
  const context = createHookContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({
    name: 'get-customer',
    arguments: { customerId: { $ne: null } },
  });
  const message =
    'Endpoint "get-customer" refuses payload keys that start with "$". Found one at "customerId.$ne".';
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toEqual(message);
  expect(logger.error).not.toHaveBeenCalled();
  expect(logger.warn).toHaveBeenCalledWith(`Refused MCP tool call: get-customer - ${message}`);
  expect(mockRecordRequest).not.toHaveBeenCalled();
});

test('tools/call passes a response with "$" keys to the afterToolCall hook unchecked', async () => {
  const context = createHookContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
    configs: {
      'api/get-customer.json': {
        ...getCustomerConfig,
        routine: { ':return': { filter: { $in: ['a'] } } },
      },
    },
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const result = await client.callTool({ name: 'get-customer', arguments: { customerId: 'c_1' } });
  expect(result.isError).toBeFalsy();
  expect(hookCalls[0].response).toEqual({ filter: { $in: ['a'] } });
});

test('tools/call answers "$" keys nested deep or inside an array element with isError', async () => {
  const context = createHookContext({
    user: { id: 'user_1', roles: ['support'] },
    mcpAuth: memberMcpAuth(['mcp:read']),
  });
  const server = await createMcpServer({ context });
  const client = await connectClient(server);

  const nested = await client.callTool({
    name: 'get-customer',
    arguments: { customerId: 'c_1', filter: { a: { b: { $gt: '' } } } },
  });
  expect(nested.isError).toBe(true);
  expect(nested.content[0].text).toContain('Found one at "filter.a.b.$gt".');

  const inArray = await client.callTool({
    name: 'get-customer',
    arguments: { customerId: 'c_1', ids: ['a', { $regex: '.*' }] },
  });
  expect(inArray.isError).toBe(true);
  expect(inArray.content[0].text).toContain('Found one at "ids[1].$regex".');
  expect(logger.error).not.toHaveBeenCalled();
  expect(mockRecordRequest).not.toHaveBeenCalled();
});
