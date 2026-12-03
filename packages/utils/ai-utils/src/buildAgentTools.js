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

import { ToolLoopAgent, tool, jsonSchema, isStepCount } from 'ai';
import { createMCPClient } from '@ai-sdk/mcp';
import { Experimental_StdioMCPTransport } from '@ai-sdk/mcp/mcp-stdio';
import { ConfigError, LowdefyInternalError } from '@lowdefy/errors';
import {
  cleanBuildArtifact,
  getKey,
  isReserved,
  serializer,
  setKey,
  translate,
} from '@lowdefy/helpers';

import listFiles from './fileSystem/listFiles.js';
import readFile from './fileSystem/readFile.js';
import searchFiles from './fileSystem/searchFiles.js';
import statFile from './fileSystem/statFile.js';
import buildToolInputSchema from './buildToolInputSchema.js';
import closeMcpClients from './closeMcpClients.js';
import RESERVED_PLATFORM_TOOL_NAMES from './reservedToolNames.js';

function assertNotPlatformToolName(name, kind, i18n) {
  if (RESERVED_PLATFORM_TOOL_NAMES.includes(name)) {
    throw new ConfigError(
      translate({
        key: 'agent.runtime.reservedToolName',
        values: { kind, name, reserved: RESERVED_PLATFORM_TOOL_NAMES.join(', ') },
        i18n,
      })
    );
  }
}

// Confirm tools need a person's approval before they run. Since ai v7 approval
// is a call-level setting rather than a tool property, so the builder returns
// it beside the tools: `toolApproval` maps each confirm tool's name to
// 'user-approval', for the ToolLoopAgent that owns the tools. autoApprove
// leaves it empty — used by headless run-to-completion agents, where no client
// exists to resolve an approval.
async function buildAgentTools({ agent, context, depth = 0, autoApprove = false }) {
  const MAX_DEPTH = 5;
  if (depth > MAX_DEPTH) {
    throw new ConfigError(
      translate({
        key: 'agent.runtime.subAgentDepthExceeded',
        values: { max: MAX_DEPTH },
        i18n: context.i18n,
      })
    );
  }

  const tools = {};
  const toolApproval = {};
  const mcpClients = [];
  const requireApproval = (name) => setKey(toolApproval, name, 'user-approval');

  // Build endpoint tools. The model-facing tool name is toolConfig.name
  // (assigned by buildAgents — endpoint id with '/' → '__' unless overridden);
  // execution still targets the endpointId.
  for (const toolConfig of agent.tools ?? []) {
    const { endpointId, confirm } = toolConfig;
    const toolName = toolConfig.name ?? endpointId;
    assertNotPlatformToolName(toolName, 'Endpoint tool', context.i18n);
    // A second, disjoint list: RESERVED_PLATFORM_TOOL_NAMES are the tools Lowdefy itself registers,
    // isReserved are the prototype-pollution keys setKey refuses. A name can pass one gate and fail
    // the other, so both checks are needed. The build rejects reserved key names, so this can only
    // fire for a stale or hand-edited build artifact - an invariant violation, not a config fault.
    if (isReserved(toolName)) {
      throw new LowdefyInternalError(`Endpoint tool "${toolName}" uses a reserved key name.`);
    }
    const endpointConfig = await context.getEndpointConfig({ endpointId });
    const { inputSchema, description } = buildToolInputSchema({
      schema: cleanBuildArtifact(endpointConfig.payloadSchema),
      description: endpointConfig.description,
    });

    setKey(
      tools,
      toolName,
      tool({
        description,
        inputSchema: jsonSchema(inputSchema),
        execute: async (input, { abortSignal } = {}) => {
          // The model built the input, so a payload the endpoint's schema refuses
          // is the model's mistake to correct, not a config fault.
          const result = await context.callEndpoint(endpointId, {
            payload: input,
            abortSignal,
            outsideCaller: true,
          });
          if (!result.success) {
            const err = serializer.deserialize(result.error);
            // A Lowdefy error already carries its class, cause and location -
            // rewrapping it as a plain Error would lose all three.
            if (err?.isLowdefyError) {
              throw err;
            }
            throw new Error(
              err?.message ??
                translate({ key: 'agent.runtime.toolExecutionFailed', i18n: context.i18n }),
              { cause: err }
            );
          }
          return cleanBuildArtifact(result.response);
        },
      })
    );
    if (confirm && !autoApprove) requireApproval(toolName);
  }

  // Until this function returns, no caller holds these clients, so a failure past this point
  // (an MCP source or sub-agent that fails to load) closes them before it is thrown.
  try {
    // Build MCP clients and merge their tools
    for (const mcpSource of agent.mcp ?? []) {
      const evaluatedSource = context.evaluateOperators(mcpSource);

      try {
        let transport;
        if (evaluatedSource.transport === 'stdio') {
          transport = new Experimental_StdioMCPTransport({
            command: evaluatedSource.command,
            args: evaluatedSource.args,
            env: { ...process.env, ...(evaluatedSource.env ?? {}) },
          });
        } else {
          transport = {
            type: evaluatedSource.transport ?? 'http',
            url: evaluatedSource.url,
            ...(evaluatedSource.headers ? { headers: evaluatedSource.headers } : {}),
          };
        }
        const client = await createMCPClient({ transport });
        mcpClients.push({ client, source: evaluatedSource });
      } catch (err) {
        const label =
          evaluatedSource.transport === 'stdio' ? evaluatedSource.command : evaluatedSource.url;
        context.logger.warn({ err }, `MCP server "${label}" unreachable.`);
      }
    }

    // Merge MCP tools with endpoint tools.
    // MCP tool names come from external servers at runtime — on collisions with
    // reserved platform names or existing endpoint tools we warn + skip rather
    // than fail, since the names aren't under app control.
    for (const { client, source } of mcpClients) {
      try {
        const mcpTools = await client.tools();
        for (const [name, mcpTool] of Object.entries(mcpTools)) {
          if (RESERVED_PLATFORM_TOOL_NAMES.includes(name)) {
            context.logger.warn(
              `MCP tool "${name}" from ${source.url ?? source.command} ` +
                `uses a reserved platform tool name — skipped.`
            );
            continue;
          }
          // Same policy as the reserved-platform-name and collision cases above:
          // MCP tool names are not under app control, so warn and skip.
          if (isReserved(name)) {
            context.logger.warn(
              `MCP tool "${name}" from ${source.url ?? source.command} ` +
                `uses a reserved key name — skipped.`
            );
            continue;
          }
          if (getKey(tools, name)) {
            context.logger.warn(
              `MCP tool "${name}" from ${source.url ?? source.command} ` +
                `conflicts with endpoint tool — skipped.`
            );
            continue;
          }
          setKey(tools, name, mcpTool);
          if (source.confirm && !autoApprove) requireApproval(name);
        }
      } catch (err) {
        const label = source.transport === 'stdio' ? source.command : source.url;
        context.logger.warn({ err }, `MCP server "${label}" tool listing failed.`);
      }
    }

    // Build sub-agent tools — keyed by name for the same provider-rule reason
    // as endpoint tools (scoped agent ids contain '/').
    for (const subAgentRef of agent.agents ?? []) {
      const subAgentToolName = subAgentRef.name ?? subAgentRef.agentId;
      assertNotPlatformToolName(subAgentToolName, 'Sub-agent', context.i18n);
      // Same as the endpoint tool name above: unreachable from a valid build artifact.
      if (isReserved(subAgentToolName)) {
        throw new LowdefyInternalError(
          `Sub-agent tool "${subAgentToolName}" uses a reserved key name.`
        );
      }
      // The sub-agent's properties are evaluated for this caller and its MCP sources resolved,
      // the same way as the agent the chat runs.
      const { agentConfig: subAgentConfig, connection: subConnection } =
        await context.prepareSubAgent({ agentId: subAgentRef.agentId });

      // Recursively build sub-agent's tools
      const {
        tools: subTools,
        mcpClients: subMcpClients,
        toolApproval: subToolApproval,
      } = await buildAgentTools({
        agent: subAgentConfig,
        context,
        depth: depth + 1,
        autoApprove,
      });
      // The model can delegate to a sub-agent any number of times in one run, or never, so its
      // MCP clients stay open for the whole run and close with this agent's own.
      mcpClients.push(...subMcpClients);

      const subModel = subConnection.provider(subAgentConfig.properties.model);

      const subAgent = new ToolLoopAgent({
        model: subModel,
        instructions: subAgentConfig.properties.instructions,
        tools: subTools,
        toolApproval: subToolApproval,
        stopWhen: isStepCount(subAgentConfig.properties.maxSteps ?? 10),
        maxOutputTokens: subAgentConfig.properties.maxOutputTokens,
        temperature: subAgentConfig.properties.temperature,
        toolChoice: subAgentConfig.properties.toolChoice ?? 'auto',
        providerOptions: subAgentConfig.properties.providerOptions,
      });

      const description =
        subAgentRef.description ?? `Delegate task to the ${subAgentRef.agentId} agent`;

      const inputSchema = subAgentRef.inputSchema
        ? jsonSchema(subAgentRef.inputSchema)
        : jsonSchema({
            type: 'object',
            properties: { task: { type: 'string', description: 'The task to delegate' } },
            required: ['task'],
          });

      setKey(
        tools,
        subAgentToolName,
        tool({
          description,
          inputSchema,
          execute: async (input, { abortSignal }) => {
            const prompt = input.task ?? JSON.stringify(input);
            const result = await subAgent.generate({ prompt, abortSignal });
            return { _subAgent: true, agentId: subAgentRef.agentId, text: result.text };
          },
          toModelOutput: ({ output }) => ({
            type: 'text',
            value: output.text ?? String(output),
          }),
        })
      );
    }
  } catch (error) {
    await closeMcpClients({ mcpClients });
    throw error;
  }

  // Build fileSystem tools
  if (agent.properties?.fileSystem) {
    const { basePath } = agent.properties.fileSystem;

    tools['read-file'] = tool({
      description:
        'Read a file by path. Use list-files or search-files first to discover available paths.',
      inputSchema: jsonSchema({
        type: 'object',
        properties: {
          path: { type: 'string', description: 'File path relative to the base directory.' },
        },
        required: ['path'],
      }),
      execute: async ({ path }) => readFile(basePath, { path }),
    });

    tools['list-files'] = tool({
      description: 'List files and directories. Supports optional glob patterns for filtering.',
      inputSchema: jsonSchema({
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Directory path to list. Omit for root.',
          },
          glob: {
            type: 'string',
            description: 'Glob pattern to filter results, e.g. "**/*.md".',
          },
        },
      }),
      execute: async (params) => listFiles(basePath, params),
    });

    tools['search-files'] = tool({
      description:
        'Search for text across files. Returns matching files with line numbers and context.',
      inputSchema: jsonSchema({
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Text to search for.' },
          glob: {
            type: 'string',
            description: 'Glob pattern to limit which files are searched.',
          },
        },
        required: ['query'],
      }),
      execute: async (params) => searchFiles(basePath, params),
    });

    tools['stat-file'] = tool({
      description: 'Get metadata for a file or directory (size, type, modified date).',
      inputSchema: jsonSchema({
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'File or directory path relative to the base directory.',
          },
        },
        required: ['path'],
      }),
      execute: async ({ path }) => statFile(basePath, { path }),
    });
  }

  return { tools, mcpClients, toolApproval };
}

export default buildAgentTools;
