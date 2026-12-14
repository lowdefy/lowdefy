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
import { AuthorizationError, ConfigError, UserError } from '@lowdefy/errors';
import { operatorsServer } from '@lowdefy/operators-js';

import prepareAgent from './prepareAgent.js';
import createEvaluateOperators from '../../context/createEvaluateOperators.js';
import testContext from '../../test/testContext.js';

const logger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

const agentConfig = {
  agentId: 'my-agent',
  auth: { public: true },
  id: 'agent:my-agent',
  type: 'ClaudeAgent',
  connectionId: 'my-anthropic',
  tools: [],
  properties: { model: 'test-model' },
};
const connectionConfig = {
  connectionId: 'my-anthropic',
  id: 'connection:my-anthropic',
  type: 'Anthropic',
  properties: { apiKey: 'sk-test' },
};
const subAgentConfig = {
  agentId: 'researcher',
  auth: { public: true },
  id: 'agent:researcher',
  type: 'ClaudeAgent',
  connectionId: 'my-anthropic',
  mcp: [{ connectionId: 'docs-mcp', confirm: true }],
  properties: {
    model: 'test-model',
    effort: 'high',
    instructions: {
      '_string.concat': ['Research for ', { _user: 'name' }, ' at ', { _payload: 'pageId' }, '.'],
    },
  },
};
const adminAgentConfig = {
  agentId: 'admin-agent',
  auth: { public: false, roles: ['admin'] },
  id: 'agent:admin-agent',
  type: 'ClaudeAgent',
  connectionId: 'my-anthropic',
  properties: { model: 'test-model' },
};
const mcpConnectionConfig = {
  connectionId: 'docs-mcp',
  id: 'connection:docs-mcp',
  type: 'TestMcp',
  properties: { url: 'https://mcp.example.com', headers: { 'x-user-id': { _user: 'id' } } },
};
const endpointConfig = {
  endpointId: 'my-endpoint',
  id: 'endpoint:my-endpoint',
  type: 'Api',
  auth: { public: true },
  routine: { ':return': { ok: true } },
};

const typedEndpointConfig = {
  endpointId: 'typed-endpoint',
  id: 'endpoint:typed-endpoint',
  type: 'Api',
  auth: { public: true },
  payloadSchema: {
    type: 'object',
    properties: { status: { enum: ['open', 'closed'] } },
  },
  routine: { ':return': { ok: true } },
};

function createContext({ mode } = {}) {
  const readConfigFile = vi.fn((path) => {
    if (path === 'agents/my-agent.json') return agentConfig;
    if (path === 'agents/researcher.json') return subAgentConfig;
    if (path === 'agents/admin-agent.json') return adminAgentConfig;
    if (path === 'connections/docs-mcp.json') return mcpConnectionConfig;
    if (path === 'connections/my-anthropic.json') return connectionConfig;
    if (path === 'api/my-endpoint.json') return endpointConfig;
    if (path === 'api/typed-endpoint.json') return typedEndpointConfig;
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: vi.fn().mockReturnValue({ provider: 'mock-provider' }), requests: {} },
      TestMcp: {
        create: ({ connection }) => ({ type: 'http', ...connection }),
        requests: {},
      },
    },
    mode,
    operators: operatorsServer,
    user: { id: 'user_1', name: 'Alex' },
  });
  context.agents = {
    ClaudeAgent: {
      resolver: vi.fn(),
      schema: {},
      prepareProperties: ({ properties }) =>
        properties.effort
          ? { ...properties, providerOptions: { anthropic: { effort: properties.effort } } }
          : properties,
    },
  };
  context.evaluateOperators = createEvaluateOperators(context);
  return context;
}

const agentContext = {
  conversationId: null,
  pageId: 'reports',
  sharedState: undefined,
  urlQuery: {},
  userId: 'user_1',
};

beforeEach(() => {
  vi.clearAllMocks();
});

test('prepareAgent defaults resolver context mode to chat', async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, { agentId: 'my-agent', agentContext });
  expect(resolverContext.mode).toBe('chat');
});

test('prepareAgent sets resolver context mode to generate', async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, {
    agentId: 'my-agent',
    agentContext,
    mode: 'generate',
  });
  expect(resolverContext.mode).toBe('generate');
});

test('prepareAgent callEndpoint runs an endpoint and returns its response', async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, {
    agentId: 'my-agent',
    agentContext,
    endpointDepth: 0,
  });
  const result = await resolverContext.callEndpoint('my-endpoint', { payload: {} });
  expect(result.success).toBe(true);
  expect(result.status).toBe('success');
});

test('prepareAgent callEndpoint enforces the endpoint depth cap', async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, {
    agentId: 'my-agent',
    agentContext,
    endpointDepth: 10,
  });
  await expect(resolverContext.callEndpoint('my-endpoint', { payload: {} })).rejects.toThrow(
    'Endpoint call depth exceeded maximum of 10.'
  );
});

test('prepareAgent callEndpoint refuses a tool payload that violates the payloadSchema as a UserError the model can correct', async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, {
    agentId: 'my-agent',
    agentContext,
    endpointDepth: 0,
  });
  await expect(
    resolverContext.callEndpoint('typed-endpoint', {
      payload: { status: 'pending' },
      outsideCaller: true,
    })
  ).rejects.toThrow(UserError);
  await expect(
    resolverContext.callEndpoint('typed-endpoint', {
      payload: { status: 'pending' },
      outsideCaller: true,
    })
  ).rejects.toThrow(
    'Payload for endpoint "typed-endpoint" does not match its payloadSchema at /status: must be equal to one of the allowed values (open, closed).'
  );
  const result = await resolverContext.callEndpoint('typed-endpoint', {
    payload: { status: 'open' },
    outsideCaller: true,
  });
  expect(result.success).toBe(true);
});

test('prepareAgent callEndpoint refuses a hook payload that violates the payloadSchema as a ConfigError', async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, {
    agentId: 'my-agent',
    agentContext,
    endpointDepth: 0,
  });
  await expect(
    resolverContext.callEndpoint('typed-endpoint', { payload: { status: 'pending' } })
  ).rejects.toThrow(ConfigError);
});

// The agent stream's error text reaches the end user and AgentChat config, which see the
// same thing in dev and prod.
test.each(['dev', 'prod'])(
  'prepareAgent wireErrorMessage returns the generic message for a foreign error in %s',
  async (mode) => {
    const context = createContext({ mode });
    const { resolverContext } = await prepareAgent(context, { agentId: 'my-agent', agentContext });
    expect(resolverContext.wireErrorMessage(new Error('connect ECONNREFUSED 10.0.0.5:5432'))).toBe(
      'Something went wrong.'
    );
  }
);

test.each([null, undefined, 'tool failed'])(
  'prepareAgent wireErrorMessage returns the generic message when a tool rejects with %p',
  async (rejection) => {
    const context = createContext({ mode: 'prod' });
    const { resolverContext } = await prepareAgent(context, { agentId: 'my-agent', agentContext });
    expect(resolverContext.wireErrorMessage(rejection)).toBe('Something went wrong.');
  }
);

test.each(['dev', 'prod'])(
  "prepareAgent wireErrorMessage returns the author's message for a UserError in %s",
  async (mode) => {
    const context = createContext({ mode });
    const { resolverContext } = await prepareAgent(context, { agentId: 'my-agent', agentContext });
    expect(resolverContext.wireErrorMessage(new UserError('Order is already closed.'))).toBe(
      'Order is already closed.'
    );
  }
);

test('prepareAgent prepareSubAgent evaluates the sub-agent properties for the caller', async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, { agentId: 'my-agent', agentContext });

  const { agentConfig: subAgent, connection } = await resolverContext.prepareSubAgent({
    agentId: 'researcher',
  });

  expect(subAgent.properties.instructions).toBe('Research for Alex at reports.');
  expect(connection).toEqual({ provider: 'mock-provider' });
});

test("prepareAgent prepareSubAgent runs the sub-agent type's prepareProperties", async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, { agentId: 'my-agent', agentContext });

  const { agentConfig: subAgent } = await resolverContext.prepareSubAgent({
    agentId: 'researcher',
  });

  expect(subAgent.properties.providerOptions).toEqual({ anthropic: { effort: 'high' } });
});

test('prepareAgent prepareSubAgent resolves the sub-agent MCP connections for the caller', async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, { agentId: 'my-agent', agentContext });

  const { agentConfig: subAgent } = await resolverContext.prepareSubAgent({
    agentId: 'researcher',
  });

  expect(subAgent.mcp).toEqual([
    {
      type: 'http',
      url: 'https://mcp.example.com',
      headers: { 'x-user-id': 'user_1' },
      confirm: true,
    },
  ]);
});

test('prepareAgent prepareSubAgent leaves the cached sub-agent config unchanged', async () => {
  const context = createContext();
  const original = structuredClone(subAgentConfig);
  const { resolverContext } = await prepareAgent(context, { agentId: 'my-agent', agentContext });

  await resolverContext.prepareSubAgent({ agentId: 'researcher' });

  expect(subAgentConfig).toEqual(original);
});

test('prepareAgent prepareSubAgent refuses a sub-agent the caller is not authorized for', async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, { agentId: 'my-agent', agentContext });

  await expect(resolverContext.prepareSubAgent({ agentId: 'admin-agent' })).rejects.toThrow(
    AuthorizationError
  );
});

test('prepareAgent callEndpoint refuses "$" keys in a tool call and passes them in a hook payload', async () => {
  const context = createContext();
  const { resolverContext } = await prepareAgent(context, {
    agentId: 'my-agent',
    agentContext,
    endpointDepth: 0,
  });
  const payload = { query: { status: { $ne: null } } };
  await expect(
    resolverContext.callEndpoint('my-endpoint', { payload, outsideCaller: true })
  ).rejects.toThrow(UserError);
  await expect(
    resolverContext.callEndpoint('my-endpoint', { payload, outsideCaller: true })
  ).rejects.toThrow(
    'Endpoint "my-endpoint" refuses payload keys that start with "$". Found one at "query.status.$ne".'
  );
  const result = await resolverContext.callEndpoint('my-endpoint', { payload });
  expect(result.success).toBe(true);
});
