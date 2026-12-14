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

import buildEndpointResult from '../../response/buildEndpointResult.js';
import createWireProjection from '../../response/createWireProjection.js';
import getEndpointConfig from '../endpoints/getEndpointConfig.js';
import invokeEndpoint from '../endpoints/invokeEndpoint.js';
import loadAgent from './loadAgent.js';

// Shared agent invocation construction for the streaming chat route (callAgent)
// and the headless CallAgent routine step (handleAgentCall): loads the agent for
// this caller (see loadAgent) and builds the resolver context. mode ('chat' |
// 'generate') selects the resolver's execution path; endpointDepth threads the
// endpoint call depth cap through agent tool and hook endpoint calls; files are
// the chat's attached files `_agent: files` reads; refuseOperators holds the chat's page values
// to the outside-caller rule (see loadAgent). A sub-agent reads the same values the agent it
// serves accepted, so they are not checked again against its own payloadOperators.
async function prepareAgent(
  context,
  { agentId, agentContext, endpointDepth = 0, files, mode = 'chat', refuseOperators = false }
) {
  const {
    agentConfig,
    agentType,
    connection: connectionInstance,
  } = await loadAgent(context, { agentId, agentContext, refuseOperators });

  // What `_agent` reads in the tool and hook endpoints this agent calls. Built here from the
  // agent being run, its conversation and the files of the chat request, so no tool input can
  // set or change it.
  // sharedState is the chat's shared state the browser sent with the request, the same value
  // the agent's own context reads.
  const agent = {
    id: agentId,
    conversationId: agentContext.conversationId ?? null,
    files,
    sharedState: agentContext.sharedState ?? null,
  };

  // Build resolver context with callEndpoint that allows InternalApi endpoints
  const resolverContext = {
    agentContext,
    i18n: context.i18n,
    logger: context.logger,
    mode,
    // Cancels a headless (CallAgent) run when the request that started it closes;
    // undefined for chat runs and background routines (see callAgent).
    signal: context.signal,
    // The agent stream's error text reaches the end user and AgentChat config, so it takes
    // the wire policy. Built here because the agent plugins cannot import @lowdefy/api.
    // The AI SDK types onError's argument as unknown: a tool can reject with null or a
    // string, which takes the generic message like any other non-author error.
    wireErrorMessage: (error) =>
      createWireProjection(context)(type.isError(error) ? error : new Error(String(error))).message,
    evaluateOperators: (input) =>
      context.evaluateOperators({
        input,
        location: agentConfig.agentId,
        payload: agentContext,
        state: {},
        steps: {},
      }),
    // outsideCaller marks a tool call, whose input the model built; a hook's
    // payload is built by Lowdefy for the hook endpoint the config names.
    callEndpoint: async (endpointId, { payload, outsideCaller = false }) => {
      const { error, response, status } = await invokeEndpoint(context, {
        agent,
        endpointId,
        payload,
        endpointDepth,
        outsideCaller,
      });
      return buildEndpointResult(context, { error, response, status });
    },
    getEndpointConfig: async ({ endpointId }) => {
      return getEndpointConfig(context, { endpointId });
    },
    // A sub-agent is loaded the same way as the agent it serves, for the same caller, so its
    // properties read the same _user and _payload.
    prepareSubAgent: async ({ agentId: subAgentId }) => {
      const { agentConfig: subAgentConfig, connection } = await loadAgent(context, {
        agentId: subAgentId,
        agentContext,
      });
      return { agentConfig: subAgentConfig, connection };
    },
  };

  return { agentConfig, connectionInstance, agentType, resolverContext };
}

export default prepareAgent;
