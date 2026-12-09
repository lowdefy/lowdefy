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

import { type } from '@lowdefy/helpers';

import getConnection from '../connections/getConnection.js';
import getConnectionConfig from '../connections/getConnectionConfig.js';

// Resolves an agent's MCP connection references to inline config. Agent-level overrides (like
// confirm) may still contain operators: buildAgentTools evaluates each source before using it.
async function resolveMcpSources(context, { agentConfig }) {
  const resolvedMcp = [];
  for (const mcpSource of agentConfig.mcp ?? []) {
    if (type.isNone(mcpSource.connectionId)) {
      resolvedMcp.push(mcpSource);
      continue;
    }
    const mcpConnConfig = await getConnectionConfig(context, {
      connectionId: mcpSource.connectionId,
      configKey: agentConfig['~k'],
    });
    const mcpConnection = getConnection(context, { connectionConfig: mcpConnConfig });
    const mcpConnProps = context.evaluateOperators({
      input: mcpConnConfig.properties ?? {},
      location: mcpConnConfig.connectionId,
      payload: {},
      state: {},
      steps: {},
    });
    const mcpConfig = mcpConnection.create({ connection: mcpConnProps });
    const { connectionId: _, ...overrides } = mcpSource;
    resolvedMcp.push({ ...mcpConfig, ...overrides });
  }
  return resolvedMcp;
}

export default resolveMcpSources;
