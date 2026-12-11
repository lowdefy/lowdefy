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

import authorizeAgent from './authorizeAgent.js';
import createAgentConnection from './createAgentConnection.js';
import getAgentConfig from './getAgentConfig.js';
import getAgentResolver from './getAgentResolver.js';
import refusePayloadOperators from '../endpoints/refusePayloadOperators.js';
import resolveMcpSources from './resolveMcpSources.js';

// Loads an agent for one caller: the agent a chat or CallAgent step runs, and each of its
// sub-agents. readConfigFile hands every request on the server process the same cached config
// object, so the evaluated properties and resolved MCP sources go on a new object: a value
// written onto the cached one would be what the next caller's agent reads.
async function loadAgent(context, { agentId, agentContext, refuseOperators = false }) {
  const agentFileConfig = await getAgentConfig(context, { agentId });
  authorizeAgent(context, { agentConfig: agentFileConfig });
  // A chat's page values came from the browser (refuseOperators), so they are held to the
  // outside-caller rule, with the agent's own payloadOperators, before any operator in its
  // properties reads them (refusePayloadOperators). The paths match what _payload reads, so
  // allow: [sharedState.filter] allows that key. A CallAgent step's values are config-built.
  if (refuseOperators) {
    refusePayloadOperators({
      payload: {
        pathParams: agentContext.pathParams,
        sharedState: agentContext.sharedState,
        urlQuery: agentContext.urlQuery,
      },
      allow: agentFileConfig.payloadOperators,
      subject: `Agent "${agentId}"`,
    });
  }
  const agentType = getAgentResolver(context, { agentConfig: agentFileConfig });

  // Operators in agent properties (e.g. _user, _secret, _payload) read the caller.
  const evaluatedProperties = context.evaluateOperators({
    input: agentFileConfig.properties ?? {},
    location: agentFileConfig.agentId,
    payload: agentContext,
    state: {},
    steps: {},
  });
  // An agent type can map its own shorthand properties (such as ClaudeAgent's thinking) into
  // providerOptions. AISDKAgent and agent types from other plugins may have none.
  const properties = type.isFunction(agentType.prepareProperties)
    ? agentType.prepareProperties({ properties: evaluatedProperties })
    : evaluatedProperties;

  const connection = await createAgentConnection(context, { agentConfig: agentFileConfig });
  const mcp = await resolveMcpSources(context, { agentConfig: agentFileConfig });

  return {
    agentConfig: { ...agentFileConfig, properties, mcp },
    agentType,
    connection,
  };
}

export default loadAgent;
