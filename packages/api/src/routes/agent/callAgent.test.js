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
import { AuthorizationError, ConfigError, UserError } from '@lowdefy/errors';

import callAgent from './callAgent.js';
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

function createMockReadConfigFile({ agentConfig, connectionConfig, endpointConfigs }) {
  return vi.fn((path) => {
    if (path === `agents/${agentConfig?.agentId}.json`) {
      return agentConfig;
    }
    if (path === `connections/${agentConfig?.connectionId}.json`) {
      return connectionConfig;
    }
    if (endpointConfigs) {
      for (const [id, config] of Object.entries(endpointConfigs)) {
        if (path === `api/${id}.json`) {
          return config;
        }
      }
    }
    return null;
  });
}

test('callAgent loads agent config, creates connection, and calls resolver', async () => {
  const mockStream = { toUIMessageStreamResponse: vi.fn() };
  const mockResolver = vi.fn().mockResolvedValue({ response: mockStream });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet', instructions: 'Be helpful.' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: { apiKey: 'sk-test' },
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  const messages = [{ role: 'user', content: 'Hello' }];
  const result = await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'my-page',
    messages,
  });

  expect(readConfigFile).toHaveBeenCalledWith('agents/my-agent.json');
  expect(readConfigFile).toHaveBeenCalledWith('connections/my-anthropic.json');
  expect(mockCreate).toHaveBeenCalledWith({ connection: { apiKey: 'sk-test' } });
  expect(mockResolver).toHaveBeenCalledWith({
    connection: { provider: 'mock-provider' },
    properties: { agent: { ...agentConfig, mcp: [] }, messages },
    context: expect.objectContaining({
      callEndpoint: expect.any(Function),
      getEndpointConfig: expect.any(Function),
    }),
  });
  expect(result).toEqual({ response: mockStream });
});

test('callAgent throws ConfigError when agent does not exist', async () => {
  const readConfigFile = vi.fn().mockReturnValue(null);
  const context = testContext({
    logger,
    readConfigFile,
    user: { id: 'user_1' },
  });
  context.agents = {};

  await expect(
    callAgent(context, {
      agentId: 'non-existent',
      pageId: 'my-page',
      messages: [],
    })
  ).rejects.toThrow(ConfigError);
  await expect(
    callAgent(context, {
      agentId: 'non-existent',
      pageId: 'my-page',
      messages: [],
    })
  ).rejects.toThrow('Agent "non-existent" does not exist.');
});

test('callAgent throws ConfigError when agent type not found in registry', async () => {
  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'UnknownAgent',
    connectionId: 'my-conn',
    properties: {},
  };
  const connectionConfig = {
    connectionId: 'my-conn',
    id: 'connection:my-conn',
    type: 'SomeConnection',
    properties: {},
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      SomeConnection: { create: vi.fn().mockReturnValue({}), requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = {};

  await expect(
    callAgent(context, {
      agentId: 'my-agent',
      pageId: 'my-page',
      messages: [],
    })
  ).rejects.toThrow(ConfigError);
  await expect(
    callAgent(context, {
      agentId: 'my-agent',
      pageId: 'my-page',
      messages: [],
    })
  ).rejects.toThrow('Agent type "UnknownAgent" can not be found.');
});

test('callAgent throws when connection type not found in registry', async () => {
  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-conn',
    properties: {},
  };
  const connectionConfig = {
    connectionId: 'my-conn',
    id: 'connection:my-conn',
    type: 'MissingConnection',
    properties: {},
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {},
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: vi.fn(), schema: {} } };

  await expect(
    callAgent(context, {
      agentId: 'my-agent',
      pageId: 'my-page',
      messages: [],
    })
  ).rejects.toThrow(ConfigError);
  await expect(
    callAgent(context, {
      agentId: 'my-agent',
      pageId: 'my-page',
      messages: [],
    })
  ).rejects.toThrow('Connection type "MissingConnection" can not be found.');
});

test('callAgent resolver context callEndpoint executes endpoint routine', async () => {
  let capturedResolverContext;
  const mockResolver = vi.fn().mockImplementation(({ context: resolverCtx }) => {
    capturedResolverContext = resolverCtx;
    return { toUIMessageStreamResponse: vi.fn() };
  });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: ['search'],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };
  const endpointConfigs = {
    search: {
      endpointId: 'search',
      type: 'Api',
      auth: { public: true },
      description: 'Search endpoint',
      payloadSchema: { type: 'object' },
      routine: { ':return': 'search-results' },
    },
  };

  const readConfigFile = createMockReadConfigFile({
    agentConfig,
    connectionConfig,
    endpointConfigs,
  });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'my-page',
    messages: [],
  });

  // Call the callEndpoint on the resolver context
  const endpointResult = await capturedResolverContext.callEndpoint('search', {
    payload: { query: 'test' },
  });
  expect(endpointResult.success).toBe(true);
  expect(endpointResult.status).toBe('success');
});

test('callAgent resolver context getEndpointConfig returns endpoint config', async () => {
  let capturedResolverContext;
  const mockResolver = vi.fn().mockImplementation(({ context: resolverCtx }) => {
    capturedResolverContext = resolverCtx;
    return { toUIMessageStreamResponse: vi.fn() };
  });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: ['search'],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };
  const endpointConfigs = {
    search: {
      endpointId: 'search',
      type: 'Api',
      auth: { public: true },
      description: 'Search endpoint',
      payloadSchema: { type: 'object', properties: { query: { type: 'string' } } },
      routine: [],
    },
  };

  const readConfigFile = createMockReadConfigFile({
    agentConfig,
    connectionConfig,
    endpointConfigs,
  });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'my-page',
    messages: [],
  });

  const config = await capturedResolverContext.getEndpointConfig({ endpointId: 'search' });
  expect(config.endpointId).toBe('search');
  expect(config.description).toBe('Search endpoint');
  expect(config.payloadSchema).toEqual({
    type: 'object',
    properties: { query: { type: 'string' } },
  });
});

test('callAgent resolver context callEndpoint allows InternalApi endpoints', async () => {
  let capturedResolverContext;
  const mockResolver = vi.fn().mockImplementation(({ context: resolverCtx }) => {
    capturedResolverContext = resolverCtx;
    return { toUIMessageStreamResponse: vi.fn() };
  });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: ['internal-tool'],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };
  const endpointConfigs = {
    'internal-tool': {
      endpointId: 'internal-tool',
      type: 'InternalApi',
      auth: { public: true },
      description: 'Internal tool',
      payloadSchema: { type: 'object' },
      routine: { ':return': 'internal-result' },
    },
  };

  const readConfigFile = createMockReadConfigFile({
    agentConfig,
    connectionConfig,
    endpointConfigs,
  });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'my-page',
    messages: [],
  });

  // InternalApi endpoints should work through agent callEndpoint (not blocked)
  const endpointResult = await capturedResolverContext.callEndpoint('internal-tool', {
    payload: {},
  });
  expect(endpointResult.success).toBe(true);
  expect(endpointResult.status).toBe('success');
});

test('callAgent propagates error when connection.create throws', async () => {
  const mockCreate = vi.fn().mockImplementation(() => {
    throw new Error('Invalid API key');
  });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: { apiKey: 'sk-invalid' },
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: vi.fn(), schema: {} } };

  await expect(
    callAgent(context, {
      agentId: 'my-agent',
      pageId: 'my-page',
      messages: [],
    })
  ).rejects.toThrow('Invalid API key');
});

test('callAgent propagates error when resolver throws', async () => {
  const mockResolver = vi.fn().mockRejectedValue(new Error('Model not available'));
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await expect(
    callAgent(context, {
      agentId: 'my-agent',
      pageId: 'my-page',
      messages: [],
    })
  ).rejects.toThrow('Model not available');
});

test('callAgent resolver context callEndpoint returns error when routine fails', async () => {
  let capturedResolverContext;
  const mockResolver = vi.fn().mockImplementation(({ context: resolverCtx }) => {
    capturedResolverContext = resolverCtx;
    return { toUIMessageStreamResponse: vi.fn() };
  });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: ['failing-tool'],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };
  const endpointConfigs = {
    'failing-tool': {
      endpointId: 'failing-tool',
      type: 'Api',
      auth: { public: true },
      description: 'Failing endpoint',
      payloadSchema: { type: 'object' },
      routine: { ':throw': 'Something went wrong' },
    },
  };

  const readConfigFile = createMockReadConfigFile({
    agentConfig,
    connectionConfig,
    endpointConfigs,
  });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'my-page',
    messages: [],
  });

  const endpointResult = await capturedResolverContext.callEndpoint('failing-tool', {
    payload: {},
  });
  expect(endpointResult.success).toBe(false);
  expect(endpointResult.status).not.toBe('success');
});

test('callAgent resolver context getEndpointConfig throws for missing endpoint', async () => {
  let capturedResolverContext;
  const mockResolver = vi.fn().mockImplementation(({ context: resolverCtx }) => {
    capturedResolverContext = resolverCtx;
    return { toUIMessageStreamResponse: vi.fn() };
  });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'my-page',
    messages: [],
  });

  await expect(
    capturedResolverContext.getEndpointConfig({ endpointId: 'non-existent' })
  ).rejects.toThrow();
});

test('callAgent passes agentContext with conversationId, pageId, pathParams, urlQuery, userId to resolver context', async () => {
  const mockResolver = vi.fn().mockResolvedValue({ response: {} });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { sub: 'user_abc', id: 'user_id_fallback' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'principle-view',
    messages: [],
    conversationId: 'conv_123',
    pathParams: { ticket_id: '1' },
    urlQuery: { principle_id: 'P3' },
  });

  const resolverContext = mockResolver.mock.calls[0][0].context;
  expect(resolverContext.agentContext).toEqual({
    conversationId: 'conv_123',
    pageId: 'principle-view',
    pathParams: { ticket_id: '1' },
    sharedState: {},
    sharedStateReadOnly: false,
    urlQuery: { principle_id: 'P3' },
    userId: 'user_abc',
  });
});

test('callAgent passes sharedState and sharedStateReadOnly to agentContext', async () => {
  const mockResolver = vi.fn().mockResolvedValue({ response: {} });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { sub: 'user_abc', id: 'user_id_fallback' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'principle-view',
    messages: [],
    conversationId: 'conv_123',
    urlQuery: { principle_id: 'P3' },
    sharedState: { space: 'PEL' },
    sharedStateReadOnly: true,
  });

  const resolverContext = mockResolver.mock.calls[0][0].context;
  expect(resolverContext.agentContext).toEqual({
    conversationId: 'conv_123',
    pageId: 'principle-view',
    pathParams: {},
    sharedState: { space: 'PEL' },
    sharedStateReadOnly: true,
    urlQuery: { principle_id: 'P3' },
    userId: 'user_abc',
  });
});

test('callAgent passes userId from context.user.id when sub is not present', async () => {
  const mockResolver = vi.fn().mockResolvedValue({ response: {} });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_456' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'page1',
    messages: [],
  });

  const resolverContext = mockResolver.mock.calls[0][0].context;
  expect(resolverContext.agentContext.userId).toBe('user_456');
});

test('callAgent passes null userId when no user session', async () => {
  const mockResolver = vi.fn().mockResolvedValue({ response: {} });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'page1',
    messages: [],
  });

  const resolverContext = mockResolver.mock.calls[0][0].context;
  expect(resolverContext.agentContext.userId).toBeNull();
});

test('callAgent resolverContext.prepareSubAgent loads a sub-agent with its own connection', async () => {
  const mockResolver = vi.fn().mockResolvedValue({ response: {} });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const subAgentConfig = {
    auth: { public: true },
    agentId: 'sub-agent',
    id: 'agent:sub-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-haiku-4-5-20251001' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: { apiKey: 'sk-test' },
  };

  const readConfigFile = vi.fn((path) => {
    if (path === 'agents/my-agent.json') return agentConfig;
    if (path === 'agents/sub-agent.json') return subAgentConfig;
    if (path === 'connections/my-anthropic.json') return connectionConfig;
    return null;
  });

  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, { agentId: 'my-agent', pageId: 'page1', messages: [] });

  const resolverContext = mockResolver.mock.calls[0][0].context;
  const { agentConfig: subAgent, connection } = await resolverContext.prepareSubAgent({
    agentId: 'sub-agent',
  });
  expect(subAgent).toEqual({ ...subAgentConfig, mcp: [] });
  expect(connection).toEqual({ provider: 'mock-provider' });
  // Once for the agent the chat runs, once for the sub-agent.
  expect(mockCreate).toHaveBeenCalledTimes(2);
});

test('callAgent evaluates operators in agent properties before passing to resolver', async () => {
  const mockResolver = vi.fn().mockResolvedValue({ response: {} });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet', instructions: { _test: true } },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'page1',
    messages: [],
  });

  // The _test operator resolves to 'test', so instructions should be 'test' not { _test: true }
  const resolvedAgent = mockResolver.mock.calls[0][0].properties.agent;
  expect(resolvedAgent.properties.instructions).toBe('test');
});

test('callAgent provides agentContext as payload for operator evaluation', async () => {
  let capturedPayload;
  const mockResolver = vi.fn().mockResolvedValue({ response: {} });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });

  const agentConfig = {
    auth: { public: true },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet', instructions: { _payload: 'pageId' } },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: {},
  };

  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });

  // Use a custom _payload operator that captures and resolves the payload
  const context = testContext({
    logger,
    readConfigFile,
    connections: {
      Anthropic: { create: mockCreate, requests: {} },
    },
    operators: {
      _payload: ({ params, payload }) => {
        capturedPayload = payload;
        if (typeof params === 'string') return payload?.[params];
        return payload;
      },
    },
    user: { sub: 'user_xyz' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, {
    agentId: 'my-agent',
    pageId: 'principle-view',
    messages: [],
    conversationId: 'conv_abc',
    urlQuery: { principle_id: 'P3' },
  });

  expect(capturedPayload).toEqual({
    conversationId: 'conv_abc',
    pageId: 'principle-view',
    pathParams: {},
    sharedState: {},
    sharedStateReadOnly: false,
    urlQuery: { principle_id: 'P3' },
    userId: 'user_xyz',
  });

  const resolvedAgent = mockResolver.mock.calls[0][0].properties.agent;
  expect(resolvedAgent.properties.instructions).toBe('principle-view');
});

test('callAgent rejects a protected agent when there is no session', async () => {
  const mockResolver = vi.fn();
  const agentConfig = {
    auth: { public: false },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const readConfigFile = createMockReadConfigFile({ agentConfig });
  const context = testContext({ logger, readConfigFile });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  // No session on a protected agent is a 401, not the opaque not-found refusal.
  await expect(
    callAgent(context, { agentId: 'my-agent', pageId: 'page1', messages: [] })
  ).rejects.toThrow('Authentication required for agent "my-agent".');
  expect(mockResolver).not.toHaveBeenCalled();
});

test('callAgent runs a protected agent when a session exists', async () => {
  const mockStream = { toUIMessageStreamResponse: vi.fn() };
  const mockResolver = vi.fn().mockResolvedValue({ response: mockStream });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });
  const agentConfig = {
    auth: { public: false },
    agentId: 'my-agent',
    id: 'agent:my-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: { apiKey: 'sk-test' },
  };
  const readConfigFile = createMockReadConfigFile({ agentConfig, connectionConfig });
  const context = testContext({
    logger,
    readConfigFile,
    connections: { Anthropic: { create: mockCreate, requests: {} } },
    user: { id: 'user_1' },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, { agentId: 'my-agent', pageId: 'page1', messages: [] });
  expect(mockResolver).toHaveBeenCalled();
});

test('callAgent resolverContext.prepareSubAgent authorizes sub-agents against the session', async () => {
  const mockStream = { toUIMessageStreamResponse: vi.fn() };
  const mockResolver = vi.fn().mockResolvedValue({ response: mockStream });
  const mockCreate = vi.fn().mockReturnValue({ provider: 'mock-provider' });
  const agentConfig = {
    auth: { public: true },
    agentId: 'parent-agent',
    id: 'agent:parent-agent',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const protectedSubAgentConfig = {
    auth: { public: false },
    agentId: 'protected-sub',
    id: 'agent:protected-sub',
    type: 'ClaudeAgent',
    connectionId: 'my-anthropic',
    tools: [],
    properties: { model: 'claude-3-5-sonnet' },
  };
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: { apiKey: 'sk-test' },
  };
  const readConfigFile = vi.fn((path) => {
    if (path === 'agents/parent-agent.json') return agentConfig;
    if (path === 'agents/protected-sub.json') return protectedSubAgentConfig;
    if (path === 'connections/my-anthropic.json') return connectionConfig;
    return null;
  });
  const context = testContext({
    logger,
    readConfigFile,
    connections: { Anthropic: { create: mockCreate, requests: {} } },
  });
  context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };

  await callAgent(context, { agentId: 'parent-agent', pageId: 'page1', messages: [] });
  const resolverContext = mockResolver.mock.calls[0][0].context;

  await expect(resolverContext.prepareSubAgent({ agentId: 'protected-sub' })).rejects.toThrow(
    'Authentication required for agent "protected-sub".'
  );
  const { agentConfig: subAgent } = await resolverContext.prepareSubAgent({
    agentId: 'parent-agent',
  });
  expect(subAgent).toEqual({ ...agentConfig, mcp: [] });
});

describe('redact', () => {
  const connectionConfig = {
    connectionId: 'my-anthropic',
    id: 'connection:my-anthropic',
    type: 'Anthropic',
    properties: { apiKey: 'sk-test' },
  };

  function setup({ redact, operators }) {
    const mockResolver = vi.fn().mockResolvedValue({ response: {} });
    const agentConfig = {
      auth: { public: true },
      agentId: 'my-agent',
      id: 'agent:my-agent',
      type: 'ClaudeAgent',
      connectionId: 'my-anthropic',
      tools: [],
      properties: { model: 'claude-3-5-sonnet' },
      ...(redact === undefined ? {} : { redact }),
    };
    const context = testContext({
      logger,
      readConfigFile: createMockReadConfigFile({ agentConfig, connectionConfig }),
      connections: {
        Anthropic: { create: vi.fn().mockReturnValue({}), requests: {} },
      },
      operators,
      user: { id: 'user_1' },
    });
    context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };
    return { context, mockResolver };
  }

  const redact = {
    patterns: [
      { name: 'email', pattern: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}' },
      '\\d(?:[ -]?\\d){8,}',
    ],
  };

  const messages = [
    {
      id: 'm1',
      role: 'user',
      parts: [{ type: 'text', text: 'My ID is 8001015009087, mail me at jo@example.com' }],
    },
    {
      id: 'm2',
      role: 'assistant',
      parts: [
        { type: 'text', text: 'Noted jo@example.com and 8001015009087.' },
        {
          type: 'tool-lookup',
          toolCallId: 't1',
          state: 'output-available',
          input: { email: 'jo@example.com' },
          output: { id: '8001015009087' },
        },
      ],
    },
    {
      id: 'm3',
      role: 'user',
      parts: [
        { type: 'text', text: 'Also call 08255512345 or ann@example.org' },
        {
          type: 'file',
          mediaType: 'image/png',
          filename: 'jo@example.com.png',
          url: 'https://files.example.com/a.png',
        },
      ],
    },
  ];

  test('masks every user message and leaves assistant, tool and file parts alone', async () => {
    const { context, mockResolver } = setup({ redact });
    await callAgent(context, { agentId: 'my-agent', pageId: 'p', messages });

    const sent = mockResolver.mock.calls[0][0].properties.messages;
    expect(sent[0].parts[0].text).toEqual('My ID is [removed], mail me at [removed]');
    expect(sent[1]).toBe(messages[1]);
    expect(sent[2].parts[0].text).toEqual('Also call [removed] or [removed]');
    expect(sent[2].parts[0].text).not.toContain('08255512345');
    expect(sent[2].parts[1]).toBe(messages[2].parts[1]);
    // The browser's messages are not changed in place.
    expect(messages[0].parts[0].text).toEqual('My ID is 8001015009087, mail me at jo@example.com');
  });

  test('logs the count of replacements by name, never the matched text', async () => {
    const { context } = setup({ redact });
    await callAgent(context, { agentId: 'my-agent', pageId: 'p', messages });

    const call = logger.debug.mock.calls.find(([entry]) => entry.event === 'debug_agent_redact');
    expect(call[0]).toEqual({
      event: 'debug_agent_redact',
      agentId: 'my-agent',
      replacements: { email: 2, 'redact.patterns[1]': 2 },
    });
    expect(JSON.stringify(logger.debug.mock.calls)).not.toContain('8001015009087');
    expect(JSON.stringify(logger.debug.mock.calls)).not.toContain('jo@example.com');
  });

  test('uses replacement and flags', async () => {
    const { context, mockResolver } = setup({
      redact: { replacement: '***', patterns: [{ pattern: 'SECRET', flags: 'i' }] },
    });
    await callAgent(context, {
      agentId: 'my-agent',
      pageId: 'p',
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'secret and Secret' }] }],
    });
    const sent = mockResolver.mock.calls[0][0].properties.messages;
    expect(sent[0].parts[0].text).toEqual('*** and ***');
  });

  test('evaluates operators in redact', async () => {
    const { context, mockResolver } = setup({
      redact: { patterns: { _piiPatterns: true } },
      operators: { _piiPatterns: () => ['\\d{4}'] },
    });
    await callAgent(context, {
      agentId: 'my-agent',
      pageId: 'p',
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'pin 1234' }] }],
    });
    const sent = mockResolver.mock.calls[0][0].properties.messages;
    expect(sent[0].parts[0].text).toEqual('pin [removed]');
  });

  test('a sticky flag from an operator is a ConfigError', async () => {
    const { context, mockResolver } = setup({
      redact: { patterns: { _piiPatterns: true } },
      operators: { _piiPatterns: () => [{ pattern: '\\d{4}', flags: 'y' }] },
    });
    await expect(
      callAgent(context, {
        agentId: 'my-agent',
        pageId: 'p',
        messages: [{ role: 'user', parts: [{ type: 'text', text: 'pin 1234 5678' }] }],
      })
    ).rejects.toThrow('Agent "redact.patterns[0].flags" should not include "y".');
    expect(mockResolver).not.toHaveBeenCalled();
  });

  test('a pattern that matches empty text is a ConfigError', async () => {
    const { context, mockResolver } = setup({ redact: { patterns: ['\\d*'] } });
    await expect(
      callAgent(context, {
        agentId: 'my-agent',
        pageId: 'p',
        messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
      })
    ).rejects.toThrow('Agent "redact.patterns[0]" matches empty text.');
    expect(mockResolver).not.toHaveBeenCalled();
  });

  test('an invalid pattern from an operator is a ConfigError', async () => {
    const { context, mockResolver } = setup({
      redact: { patterns: { _piiPatterns: true } },
      operators: { _piiPatterns: () => ['(unclosed'] },
    });
    await expect(
      callAgent(context, {
        agentId: 'my-agent',
        pageId: 'p',
        messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
      })
    ).rejects.toThrow(ConfigError);
    expect(mockResolver).not.toHaveBeenCalled();
  });

  test('without redact the messages reach the resolver untouched', async () => {
    const { context, mockResolver } = setup({});
    await callAgent(context, { agentId: 'my-agent', pageId: 'p', messages });
    expect(mockResolver.mock.calls[0][0].properties.messages).toBe(messages);
  });
});

describe('callAgent refuses "$" keys in the page values the browser sent', () => {
  function createAgentContext({ auth = { public: true }, payloadOperators, user } = {}) {
    const mockResolver = vi.fn().mockResolvedValue({ response: {} });
    const agentConfig = {
      auth,
      agentId: 'my-agent',
      id: 'agent:my-agent',
      type: 'ClaudeAgent',
      connectionId: 'my-anthropic',
      payloadOperators,
      tools: [],
      properties: {},
    };
    const connectionConfig = {
      connectionId: 'my-anthropic',
      id: 'connection:my-anthropic',
      type: 'Anthropic',
      properties: {},
    };
    const context = testContext({
      logger,
      readConfigFile: createMockReadConfigFile({ agentConfig, connectionConfig }),
      connections: {
        Anthropic: { create: vi.fn().mockReturnValue({}), requests: {} },
      },
      user: user ?? { id: 'user_1' },
    });
    context.agents = { ClaudeAgent: { resolver: mockResolver, schema: {} } };
    return { context, mockResolver };
  }

  test.each([
    ['urlQuery', { urlQuery: { id: { $ne: null } } }, 'urlQuery.id.$ne'],
    ['pathParams', { pathParams: { a: { b: { c: { $gt: '' } } } } }, 'pathParams.a.b.c.$gt'],
    ['sharedState', { sharedState: { ids: ['a', { $regex: '.*' }] } }, 'sharedState.ids[1].$regex'],
  ])('in %s, before the agent connects or runs', async (_, values, path) => {
    const { context, mockResolver } = createAgentContext();
    const call = callAgent(context, {
      agentId: 'my-agent',
      pageId: 'my-page',
      messages: [],
      ...values,
    });
    await expect(call).rejects.toThrow(UserError);
    await expect(call).rejects.toThrow(
      `Agent "my-agent" refuses payload keys that start with "$". Found one at "${path}".`
    );
    expect(context.connections.Anthropic.create).not.toHaveBeenCalled();
    expect(mockResolver).not.toHaveBeenCalled();
  });

  test('but not in messages, which are chat data', async () => {
    const { context, mockResolver } = createAgentContext();
    const messages = [{ role: 'assistant', parts: [{ type: 'tool', input: { $gt: 1 } }] }];
    await callAgent(context, { agentId: 'my-agent', pageId: 'my-page', messages });
    expect(mockResolver).toHaveBeenCalledWith(
      expect.objectContaining({ properties: expect.objectContaining({ messages }) })
    );
  });

  test('passes them under the agent payloadOperators allow paths and refuses them elsewhere', async () => {
    const { context, mockResolver } = createAgentContext({
      payloadOperators: { allow: ['sharedState.filter'] },
    });
    const sharedState = { filter: { status: { $in: ['open'] } } };
    await callAgent(context, { agentId: 'my-agent', pageId: 'my-page', messages: [], sharedState });
    expect(mockResolver).toHaveBeenCalledTimes(1);
    await expect(
      callAgent(context, {
        agentId: 'my-agent',
        pageId: 'my-page',
        messages: [],
        sharedState,
        urlQuery: { id: { $ne: null } },
      })
    ).rejects.toThrow('Found one at "urlQuery.id.$ne".');
  });

  test('gives a caller without the agent role the role refusal, not the "$" refusal', async () => {
    const { context, mockResolver } = createAgentContext({
      auth: { public: false, roles: ['admin'] },
      user: { id: 'user_1', roles: ['viewer'] },
    });
    const call = callAgent(context, {
      agentId: 'my-agent',
      pageId: 'my-page',
      messages: [],
      urlQuery: { id: { $ne: null } },
    });
    await expect(call).rejects.toThrow(AuthorizationError);
    expect(mockResolver).not.toHaveBeenCalled();
  });
});
