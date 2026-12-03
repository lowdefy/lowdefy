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

const mockTool = vi.fn();
const mockJsonSchema = vi.fn();

let lastAgentConfig = null;
const mockGenerate = vi.fn().mockResolvedValue({ text: 'Sub-agent result' });

class MockToolLoopAgent {
  constructor(config) {
    this.config = config;
    lastAgentConfig = config;
  }
  generate(opts) {
    return mockGenerate(opts);
  }
}

vi.doMock('ai', () => ({
  ToolLoopAgent: MockToolLoopAgent,
  tool: mockTool,
  jsonSchema: mockJsonSchema,
  isStepCount: vi.fn((n) => ({ type: 'stepCount', count: n })),
  hasToolCall: vi.fn((name) => ({ type: 'hasToolCall', toolName: name })),
}));

const mockCreateMCPClient = vi.fn();
vi.doMock('@ai-sdk/mcp', () => ({
  createMCPClient: mockCreateMCPClient,
}));

vi.doMock('@ai-sdk/mcp/mcp-stdio', () => ({
  Experimental_StdioMCPTransport: class MockStdio {
    constructor(config) {
      this.config = config;
    }
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  lastAgentConfig = null;
  mockTool.mockImplementation((def) => def);
  mockJsonSchema.mockImplementation((schema) => schema);
});

const testLogger = { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() };

test('buildAgentTools creates sub-agent tools from agent.agents references', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const subAgentConfig = {
    agentId: 'researcher',
    connectionId: 'anthropic',
    tools: [],
    mcp: [],
    properties: {
      model: 'claude-haiku-4-5-20251001',
      instructions: 'You research topics.',
      maxSteps: 10,
    },
  };

  const mockSubConnection = { provider: vi.fn().mockReturnValue('sub-model') };

  const agent = {
    tools: [],
    mcp: [],
    agents: [{ agentId: 'researcher' }],
  };

  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi
      .fn()
      .mockResolvedValue({ agentConfig: subAgentConfig, connection: mockSubConnection }),
  };

  const { tools } = await buildAgentTools({ agent, context });

  expect(context.prepareSubAgent).toHaveBeenCalledWith({ agentId: 'researcher' });
  expect(mockSubConnection.provider).toHaveBeenCalledWith('claude-haiku-4-5-20251001');
  expect(tools.researcher).toBeDefined();
  expect(tools.researcher.description).toBe('Delegate task to the researcher agent');
});

test('buildAgentTools builds the sub-agent from the properties prepareSubAgent evaluated', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  // prepareSubAgent returns the sub-agent with its properties already evaluated for the caller.
  const subAgentConfig = {
    agentId: 'researcher',
    connectionId: 'anthropic',
    tools: [],
    mcp: [],
    properties: {
      model: 'test',
      instructions: 'You research for Alex.',
      providerOptions: { anthropic: { effort: 'high' } },
    },
  };

  const agent = { tools: [], mcp: [], agents: [{ agentId: 'researcher' }] };

  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi.fn().mockResolvedValue({
      agentConfig: subAgentConfig,
      connection: { provider: vi.fn().mockReturnValue('sub-model') },
    }),
  };

  await buildAgentTools({ agent, context });

  expect(lastAgentConfig.instructions).toBe('You research for Alex.');
  expect(lastAgentConfig.providerOptions).toEqual({ anthropic: { effort: 'high' } });
});

test('buildAgentTools returns sub-agent MCP clients with its own so the run closes them', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const parentClient = { tools: vi.fn().mockResolvedValue({}), close: vi.fn() };
  const subClient = { tools: vi.fn().mockResolvedValue({}), close: vi.fn() };
  mockCreateMCPClient.mockResolvedValueOnce(parentClient).mockResolvedValueOnce(subClient);

  const subAgentConfig = {
    agentId: 'researcher',
    tools: [],
    mcp: [{ transport: 'http', url: 'https://sub.example.com' }],
    properties: { model: 'test' },
  };
  const agent = {
    tools: [],
    mcp: [{ transport: 'http', url: 'https://parent.example.com' }],
    agents: [{ agentId: 'researcher' }],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi.fn().mockResolvedValue({
      agentConfig: subAgentConfig,
      connection: { provider: vi.fn().mockReturnValue('sub-model') },
    }),
  };

  const { mcpClients } = await buildAgentTools({ agent, context });

  expect(mcpClients.map(({ client }) => client)).toEqual([parentClient, subClient]);
});

test('buildAgentTools keeps sub-agent MCP clients open across sub-agent calls', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const subClient = { tools: vi.fn().mockResolvedValue({}), close: vi.fn() };
  mockCreateMCPClient.mockResolvedValueOnce(subClient);

  const subAgentConfig = {
    agentId: 'researcher',
    tools: [],
    mcp: [{ transport: 'http', url: 'https://sub.example.com' }],
    properties: { model: 'test' },
  };
  const agent = { tools: [], mcp: [], agents: [{ agentId: 'researcher' }] };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi.fn().mockResolvedValue({
      agentConfig: subAgentConfig,
      connection: { provider: vi.fn().mockReturnValue('sub-model') },
    }),
  };

  const { tools } = await buildAgentTools({ agent, context });
  await tools.researcher.execute({ task: 'First' }, { abortSignal: null });
  await tools.researcher.execute({ task: 'Second' }, { abortSignal: null });

  expect(mockGenerate).toHaveBeenCalledTimes(2);
  expect(subClient.close).not.toHaveBeenCalled();
});

test('buildAgentTools closes the MCP clients it opened when a sub-agent fails to load', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const parentClient = { tools: vi.fn().mockResolvedValue({}), close: vi.fn().mockResolvedValue() };
  const subClient = { tools: vi.fn().mockResolvedValue({}), close: vi.fn().mockResolvedValue() };
  mockCreateMCPClient.mockResolvedValueOnce(parentClient).mockResolvedValueOnce(subClient);

  const researcherConfig = {
    agentId: 'researcher',
    tools: [],
    mcp: [{ transport: 'http', url: 'https://sub.example.com' }],
    properties: { model: 'test' },
  };
  const agent = {
    tools: [],
    mcp: [{ transport: 'http', url: 'https://parent.example.com' }],
    agents: [{ agentId: 'researcher' }, { agentId: 'admin-agent' }],
  };
  const refused = new Error('Not authorized for agent "admin-agent".');
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi
      .fn()
      .mockResolvedValueOnce({
        agentConfig: researcherConfig,
        connection: { provider: vi.fn().mockReturnValue('sub-model') },
      })
      .mockRejectedValueOnce(refused),
  };

  await expect(buildAgentTools({ agent, context })).rejects.toBe(refused);
  expect(parentClient.close).toHaveBeenCalledTimes(1);
  expect(subClient.close).toHaveBeenCalledTimes(1);
});

test('buildAgentTools closes the MCP clients it opened when a later MCP source fails to evaluate', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const firstClient = { tools: vi.fn().mockResolvedValue({}), close: vi.fn().mockResolvedValue() };
  mockCreateMCPClient.mockResolvedValueOnce(firstClient);

  const operatorError = new Error('Operator "_nunjucks" failed.');
  const agent = {
    tools: [],
    mcp: [
      { transport: 'http', url: 'https://first.example.com' },
      { transport: 'http', url: { _nunjucks: '{{ broken' } },
    ],
    agents: [],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi
      .fn()
      .mockImplementationOnce((x) => x)
      .mockImplementationOnce(() => {
        throw operatorError;
      }),
  };

  await expect(buildAgentTools({ agent, context })).rejects.toBe(operatorError);
  expect(firstClient.close).toHaveBeenCalledTimes(1);
});

test('buildAgentTools sub-agent tool uses custom description when provided', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const subAgentConfig = {
    agentId: 'researcher',
    connectionId: 'anthropic',
    tools: [],
    mcp: [],
    properties: { model: 'test', maxSteps: 5 },
  };

  const agent = {
    tools: [],
    mcp: [],
    agents: [{ agentId: 'researcher', description: 'Research topics thoroughly' }],
  };

  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi.fn().mockResolvedValue({
      agentConfig: subAgentConfig,
      connection: { provider: vi.fn().mockReturnValue({}) },
    }),
  };

  const { tools } = await buildAgentTools({ agent, context });

  expect(tools.researcher.description).toBe('Research topics thoroughly');
});

test('buildAgentTools sub-agent tool execute calls generate and returns text', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const subAgentConfig = {
    agentId: 'researcher',
    connectionId: 'anthropic',
    tools: [],
    mcp: [],
    properties: { model: 'test', maxSteps: 5 },
  };

  const agent = {
    tools: [],
    mcp: [],
    agents: [{ agentId: 'researcher' }],
  };

  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi.fn().mockResolvedValue({
      agentConfig: subAgentConfig,
      connection: { provider: vi.fn().mockReturnValue({}) },
    }),
  };

  const { tools } = await buildAgentTools({ agent, context });

  // Execute the sub-agent tool
  const result = await tools.researcher.execute({ task: 'Research AI' }, { abortSignal: null });
  expect(mockGenerate).toHaveBeenCalledWith({ prompt: 'Research AI', abortSignal: null });
  expect(result).toEqual({ _subAgent: true, agentId: 'researcher', text: 'Sub-agent result' });
});

test('buildAgentTools sub-agent tool uses custom inputSchema', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const subAgentConfig = {
    agentId: 'analyzer',
    connectionId: 'anthropic',
    tools: [],
    mcp: [],
    properties: { model: 'test', maxSteps: 5 },
  };

  const customSchema = {
    type: 'object',
    properties: {
      dataset: { type: 'string' },
      metrics: { type: 'array', items: { type: 'string' } },
    },
    required: ['dataset'],
  };

  const agent = {
    tools: [],
    mcp: [],
    agents: [{ agentId: 'analyzer', inputSchema: customSchema }],
  };

  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi.fn().mockResolvedValue({
      agentConfig: subAgentConfig,
      connection: { provider: vi.fn().mockReturnValue({}) },
    }),
  };

  const { tools } = await buildAgentTools({ agent, context });

  expect(mockJsonSchema).toHaveBeenCalledWith(customSchema);
});

test('buildAgentTools throws when sub-agent nesting exceeds max depth', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const subAgentConfig = {
    agentId: 'deep-agent',
    connectionId: 'anthropic',
    tools: [],
    mcp: [],
    agents: [{ agentId: 'deep-agent' }],
    properties: { model: 'test', maxSteps: 5 },
  };

  const agent = {
    tools: [],
    mcp: [],
    agents: [{ agentId: 'deep-agent' }],
  };

  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi.fn().mockResolvedValue({
      agentConfig: subAgentConfig,
      connection: { provider: vi.fn().mockReturnValue({}) },
    }),
  };

  await expect(buildAgentTools({ agent, context, depth: 5 })).rejects.toThrow(
    'Sub-agent nesting exceeds maximum depth of 5.'
  );
});

test('buildAgentTools sub-agent tool has toModelOutput that returns text type', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const subAgentConfig = {
    agentId: 'researcher',
    connectionId: 'anthropic',
    tools: [],
    mcp: [],
    properties: { model: 'test', maxSteps: 5 },
  };

  const agent = {
    tools: [],
    mcp: [],
    agents: [{ agentId: 'researcher' }],
  };

  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi.fn().mockResolvedValue({
      agentConfig: subAgentConfig,
      connection: { provider: vi.fn().mockReturnValue({}) },
    }),
  };

  const { tools } = await buildAgentTools({ agent, context });

  expect(tools.researcher.toModelOutput).toBeDefined();
  const result = tools.researcher.toModelOutput({
    output: { _subAgent: true, agentId: 'researcher', text: 'Sub-agent findings here' },
  });
  expect(result).toEqual({ type: 'text', value: 'Sub-agent findings here' });
});

test('buildAgentTools with no agents property returns only endpoint tools', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const agent = {
    tools: [],
    mcp: [],
  };

  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
  };

  const { tools } = await buildAgentTools({ agent, context });

  expect(Object.keys(tools)).toEqual([]);
});

test('buildAgentTools keys endpoint tools by name and executes by endpointId', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const agent = {
    tools: [{ endpointId: 'reporting/query-data', name: 'query_data' }],
    mcp: [],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'Query data',
      payloadSchema: { type: 'object' },
    }),
    callEndpoint: vi.fn().mockResolvedValue({ success: true, response: { rows: [] } }),
    evaluateOperators: vi.fn((x) => x),
  };

  const { tools } = await buildAgentTools({ agent, context });

  expect(Object.keys(tools)).toEqual(['query_data']);
  await tools['query_data'].execute({ dataset: 'orders' }, {});
  expect(context.callEndpoint).toHaveBeenCalledWith('reporting/query-data', {
    payload: { dataset: 'orders' },
    abortSignal: undefined,
    outsideCaller: true,
  });
});

test('endpoint tool gives the model its payloadSchema without a top-level oneOf', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const payloadSchema = {
    type: 'object',
    oneOf: [{ required: ['title', 'body'], not: { required: ['id'] } }, { required: ['id'] }],
    properties: {
      id: { type: 'string' },
      title: { type: 'string' },
      body: { type: 'string' },
    },
  };
  const agent = { tools: [{ endpointId: 'tasks/write_task', name: 'write_task' }], mcp: [] };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'Create or update a task.',
      payloadSchema,
    }),
    callEndpoint: vi.fn().mockResolvedValue({ success: true, response: { id: 't1' } }),
    evaluateOperators: vi.fn((x) => x),
  };

  const { tools } = await buildAgentTools({ agent, context });

  expect(mockJsonSchema).toHaveBeenCalledWith({
    type: 'object',
    properties: {
      id: { type: 'string' },
      title: { type: 'string' },
      body: { type: 'string' },
    },
  });
  expect(tools.write_task.description).toBe(
    'Input constraint: Provide parameters for exactly one of: (title, body) or (id).\n\n' +
      'Create or update a task.'
  );
  // The endpoint call validates the payload against the endpoint's own payloadSchema.
  expect(payloadSchema.oneOf).toHaveLength(2);
  await tools.write_task.execute({ id: 't1' }, {});
  expect(context.callEndpoint).toHaveBeenCalledWith('tasks/write_task', {
    payload: { id: 't1' },
    abortSignal: undefined,
    outsideCaller: true,
  });
});

test('buildAgentTools keys sub-agent tools by name', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const subAgentConfig = {
    agentId: 'reporting/researcher',
    connectionId: 'anthropic',
    tools: [],
    mcp: [],
    properties: {
      model: 'claude-haiku-4-5-20251001',
      instructions: 'You research topics.',
    },
  };
  const agent = {
    tools: [],
    mcp: [],
    agents: [{ agentId: 'reporting/researcher', name: 'reporting__researcher' }],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi.fn().mockResolvedValue({
      agentConfig: subAgentConfig,
      connection: { provider: vi.fn().mockReturnValue('sub-model') },
    }),
  };

  const { tools } = await buildAgentTools({ agent, context });

  expect(Object.keys(tools)).toEqual(['reporting__researcher']);
});

test('buildAgentTools throws ConfigError when endpoint tool name collides with reserved platform tool', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const agent = {
    tools: [{ endpointId: 'update-page-state' }],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'custom',
      payloadSchema: { type: 'object' },
    }),
    callEndpoint: vi.fn(),
  };

  await expect(buildAgentTools({ agent, context })).rejects.toThrow(/reserved platform tool name/i);
});

test('buildAgentTools throws ConfigError when sub-agent id collides with reserved name', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const agent = {
    agents: [{ agentId: 'read-file' }],
  };
  const context = {
    logger: testLogger,
    prepareSubAgent: vi.fn(),
  };

  await expect(buildAgentTools({ agent, context })).rejects.toThrow(/reserved platform tool name/i);
});

test('endpoint tool returns top-level marker-wrapped array as a plain array', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  // Build artifacts wrap location-marked arrays as { '~arr': [...], '~k': '...' }.
  // The serializer's skipMarkers mode must un-wrap this back into a plain array
  // before the array reaches the AI SDK as a tool result.
  const wrappedResponse = {
    '~arr': [
      { title: 'Annual leave', body: '25 days' },
      { title: 'Carry-over', body: 'Max 5 days' },
    ],
    '~k': 'api.search-policies.routine.0.:return',
  };

  const agent = {
    tools: [{ endpointId: 'search-policies' }],
    mcp: [],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'Search HR policies.',
      payloadSchema: { type: 'object' },
    }),
    callEndpoint: vi.fn().mockResolvedValue({ success: true, response: wrappedResponse }),
    evaluateOperators: vi.fn((x) => x),
  };

  const { tools } = await buildAgentTools({ agent, context });
  const result = await tools['search-policies'].execute({ query: 'leave' }, { abortSignal: null });

  expect(Array.isArray(result)).toBe(true);
  expect(result).toEqual([
    { title: 'Annual leave', body: '25 days' },
    { title: 'Carry-over', body: 'Max 5 days' },
  ]);
});

test('endpoint tool fallback error message translates per i18n.active locale', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const agent = {
    tools: [{ endpointId: 'broken' }],
    mcp: [],
  };
  const context = {
    logger: testLogger,
    i18n: {
      active: 'de-DE',
      defaultLocale: 'en-US',
      messages: {
        'de-DE': { 'agent.runtime.toolExecutionFailed': 'Endpunktausführung fehlgeschlagen' },
      },
    },
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'broken endpoint',
      payloadSchema: { type: 'object' },
    }),
    // success: false with no error message forces the translated fallback path
    callEndpoint: vi.fn().mockResolvedValue({ success: false, error: undefined }),
    evaluateOperators: vi.fn((x) => x),
  };

  const { tools } = await buildAgentTools({ agent, context });

  await expect(tools.broken.execute({}, { abortSignal: null })).rejects.toThrow(
    'Endpunktausführung fehlgeschlagen'
  );
});

// A failed tool's error goes back to the model, whose reply reaches the end user, so the model
// reads the wire error in both modes. The payload is shaped as the endpoint route's error
// payload is: the wire error under '~e', and in dev the full error as devError beside it.
test.each(['dev', 'prod'])(
  'endpoint tool throws the wire error without devError when the server runs in %s',
  async (mode) => {
    const { default: buildAgentTools } = await import('./buildAgentTools.js');

    const error = {
      '~e': { name: 'Error', message: 'Something went wrong.', isLowdefyError: true },
    };
    if (mode === 'dev') {
      error.devError = {
        '~e': {
          name: 'Error',
          message: 'connect ECONNREFUSED postgres://admin:hunter22@10.0.0.5:5432',
          source: 'api/query.yaml:12',
        },
      };
    }
    const agent = { tools: [{ endpointId: 'query' }], mcp: [] };
    const context = {
      getEndpointConfig: vi.fn().mockResolvedValue({
        description: 'Query',
        payloadSchema: { type: 'object' },
      }),
      callEndpoint: vi.fn().mockResolvedValue({ success: false, error }),
      evaluateOperators: vi.fn((x) => x),
    };

    const { tools } = await buildAgentTools({ agent, context });

    const thrown = await tools.query.execute({}, {}).catch((e) => e);
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown.message).toBe('Something went wrong.');
    expect(thrown.devError).toBeUndefined();
  }
);

test('buildAgentTools translates sub-agent depth error per i18n.active locale', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const context = {
    logger: testLogger,
    i18n: {
      active: 'de-DE',
      defaultLocale: 'en-US',
      messages: {
        'de-DE': {
          'agent.runtime.subAgentDepthExceeded':
            'Sub-Agent-Verschachtelung überschreitet maximale Tiefe von {max}.',
        },
      },
    },
  };

  await expect(buildAgentTools({ agent: {}, context, depth: 6 })).rejects.toThrow(
    'Sub-Agent-Verschachtelung überschreitet maximale Tiefe von 5.'
  );
});

test('buildAgentTools translates reserved-tool-name error per i18n.active locale', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const agent = {
    tools: [{ endpointId: 'update-page-state' }],
  };
  const context = {
    logger: testLogger,
    i18n: {
      active: 'de-DE',
      defaultLocale: 'en-US',
      messages: {
        'de-DE': {
          'agent.runtime.reservedToolName':
            '{kind} "{name}" verwendet einen reservierten Plattform-Tool-Namen.',
        },
      },
    },
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'custom',
      payloadSchema: { type: 'object' },
    }),
    callEndpoint: vi.fn(),
  };

  await expect(buildAgentTools({ agent, context })).rejects.toThrow(
    'Endpoint tool "update-page-state" verwendet einen reservierten Plattform-Tool-Namen.'
  );
});

test('endpoint tool unwraps a marker-wrapped array nested under an object key', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  // Same wrapper convention applies to nested arrays — e.g. payloadSchema's
  // `enum: [...]` or `required: [...]` would survive build with markers
  // attached. The same path cleans both tool results and payloadSchemas.
  const wrappedResponse = {
    items: {
      '~arr': ['phone', 'tablet', 'laptop'],
      '~k': 'api.search.routine.0.:return.items',
    },
    total: 3,
  };

  const agent = {
    tools: [{ endpointId: 'search' }],
    mcp: [],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'Search products.',
      payloadSchema: { type: 'object' },
    }),
    callEndpoint: vi.fn().mockResolvedValue({ success: true, response: wrappedResponse }),
    evaluateOperators: vi.fn((x) => x),
  };

  const { tools } = await buildAgentTools({ agent, context });
  const result = await tools.search.execute({ q: 'phones' }, { abortSignal: null });

  expect(result).toEqual({ items: ['phone', 'tablet', 'laptop'], total: 3 });
  expect(Array.isArray(result.items)).toBe(true);
});

test('buildAgentTools asks for user approval of confirm endpoint tools by default', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const agent = {
    tools: [{ endpointId: 'create-ticket', confirm: true }],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'Create a ticket',
      payloadSchema: { type: 'object' },
    }),
    callEndpoint: vi.fn(),
  };

  const { toolApproval } = await buildAgentTools({ agent, context });

  // ai v7: approval is a call-level setting, not a tool property.
  expect(toolApproval).toEqual({ 'create-ticket': 'user-approval' });
  expect(mockTool.mock.calls[0][0].needsApproval).toBeUndefined();
});

test('buildAgentTools autoApprove asks no approval for confirm endpoint tools', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const agent = {
    tools: [{ endpointId: 'create-ticket', confirm: true }],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'Create a ticket',
      payloadSchema: { type: 'object' },
    }),
    callEndpoint: vi.fn(),
  };

  const { toolApproval } = await buildAgentTools({ agent, context, autoApprove: true });

  expect(toolApproval).toEqual({});
});

test('buildAgentTools asks approval for confirm MCP tools unless autoApprove', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const mcpTool = { description: 'External tool', execute: vi.fn() };
  mockCreateMCPClient.mockResolvedValue({
    tools: vi.fn().mockResolvedValue({ 'ext-tool': mcpTool }),
    close: vi.fn(),
  });

  const agent = {
    mcp: [{ url: 'https://mcp.example.com', confirm: true }],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
  };

  const withApproval = await buildAgentTools({ agent, context });
  expect(withApproval.tools['ext-tool']).toBe(mcpTool);
  expect(withApproval.toolApproval).toEqual({ 'ext-tool': 'user-approval' });

  const autoApproved = await buildAgentTools({ agent, context, autoApprove: true });
  expect(autoApproved.toolApproval).toEqual({});
});

test('buildAgentTools propagates autoApprove into recursive sub-agent tool builds', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const subAgentConfig = {
    agentId: 'worker',
    connectionId: 'anthropic',
    tools: [{ endpointId: 'sub-confirm-tool', confirm: true }],
    mcp: [],
    properties: { model: 'test-model' },
  };

  const agent = {
    tools: [],
    agents: [{ agentId: 'worker' }],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'Sub tool',
      payloadSchema: { type: 'object' },
    }),
    callEndpoint: vi.fn(),
    prepareSubAgent: vi
      .fn()
      .mockResolvedValue({ agentConfig: subAgentConfig, connection: { provider: vi.fn() } }),
  };

  await buildAgentTools({ agent, context, autoApprove: true });

  // The sub-agent's ToolLoopAgent carries its own (empty) approval map.
  expect(lastAgentConfig.toolApproval).toEqual({});
});

test('buildAgentTools throws a LowdefyInternalError for an endpoint tool named with a reserved key', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const agent = {
    tools: [{ endpointId: 'constructor' }, { endpointId: 'safe' }],
    mcp: [],
    agents: [],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn().mockResolvedValue({
      description: 'an endpoint',
      payloadSchema: { type: 'object' },
    }),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
  };

  await expect(buildAgentTools({ agent, context })).rejects.toThrow(
    'Endpoint tool "constructor" uses a reserved key name.'
  );
});

test('buildAgentTools throws a LowdefyInternalError for a sub-agent tool named with a reserved key', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const subAgentConfig = {
    agentId: 'researcher',
    connectionId: 'anthropic',
    tools: [],
    mcp: [],
    properties: { model: 'claude-haiku-4-5-20251001', instructions: 'You research topics.' },
  };

  const agent = {
    tools: [],
    mcp: [],
    agents: [{ agentId: 'constructor' }, { agentId: 'researcher' }],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
    prepareSubAgent: vi
      .fn()
      .mockResolvedValue({ agentConfig: subAgentConfig, connection: { provider: vi.fn() } }),
  };

  await expect(buildAgentTools({ agent, context })).rejects.toThrow(
    'Sub-agent tool "constructor" uses a reserved key name.'
  );
  expect(context.prepareSubAgent).not.toHaveBeenCalledWith({ agentId: 'constructor' });
});

test('buildAgentTools warns and skips an MCP tool whose name is a reserved key', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  mockCreateMCPClient.mockResolvedValue({
    tools: vi.fn().mockResolvedValue({ constructor: { description: 'polluting' } }),
  });

  const agent = {
    tools: [],
    mcp: [{ transport: 'http', url: 'https://mcp.example.com' }],
    agents: [],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
  };

  const { tools } = await buildAgentTools({ agent, context });

  expect(Object.hasOwn(tools, 'constructor')).toBe(false);
  expect(testLogger.warn).toHaveBeenCalledWith(expect.stringContaining('uses a reserved key name'));
});

test('buildAgentTools registers an MCP tool named after an inherited Object prototype member', async () => {
  const { default: buildAgentTools } = await import('./buildAgentTools.js');

  const mcpTool = { description: 'stringify things' };
  mockCreateMCPClient.mockResolvedValue({
    tools: vi.fn().mockResolvedValue({ toString: mcpTool }),
  });

  const agent = {
    tools: [],
    mcp: [{ transport: 'http', url: 'https://mcp.example.com' }],
    agents: [],
  };
  const context = {
    logger: testLogger,
    getEndpointConfig: vi.fn(),
    callEndpoint: vi.fn(),
    evaluateOperators: vi.fn((x) => x),
  };

  const { tools } = await buildAgentTools({ agent, context });

  expect(tools.toString).toBe(mcpTool);
});
