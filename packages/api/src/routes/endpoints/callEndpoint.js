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

import { serializer, type } from '@lowdefy/helpers';

import authorizeApiEndpoint from './authorizeApiEndpoint.js';
import authorizeViewEndpoint from './authorizeViewEndpoint.js';
import authorizeViewWrite from '../auth/view/authorizeViewWrite.js';
import buildEndpointResult from '../../response/buildEndpointResult.js';
import createEvaluateOperators from '../../context/createEvaluateOperators.js';
import endpointMissing from './endpointMissing.js';
import getEndpointConfig from './getEndpointConfig.js';
import refusePayloadOperators from './refusePayloadOperators.js';
import runRoutine from './runRoutine.js';
import scheduleBackground from './scheduleBackground.js';
import validatePayload from './validatePayload.js';

async function callEndpoint(
  context,
  { blockId, endpointId, outsideCaller = false, pageId, payload }
) {
  const { logger } = context;

  context.blockId = blockId;
  context.endpointId = endpointId;
  context.pageId = pageId;
  context.evaluateOperators = createEvaluateOperators(context);

  // Ids only: a payload can carry chat text or other personal information (an agent
  // chat's save-thread call sends the whole thread), which no log level may hold.
  logger.debug({ event: 'debug_endpoint', blockId, endpointId, pageId });
  const viewEndpoint = await authorizeViewEndpoint(context, { endpointId });
  // The build a page call names: a call from another build to an id this build
  // does not answer is refused as from another build (missingConfigError).
  const callerBuildId = context.headers['x-lowdefy-build'];
  const endpointConfig = await getEndpointConfig(context, { callerBuildId, endpointId });

  // Block HTTP access to InternalApi endpoints - same error as a missing
  // endpoint, including the guarded unauthenticated fork and the other-build
  // refusal, so an internal endpoint is indistinguishable from one that does
  // not exist on every path. A link endpoint answers only the GET route
  // (runLinkEndpoint), so a POST or MCP call to it is refused the same way.
  if (endpointConfig.type === 'InternalApi' || endpointConfig.link === true) {
    throw endpointMissing(context, { callerBuildId, endpointId });
  }

  authorizeApiEndpoint(context, { endpointConfig });
  if (viewEndpoint.writes) {
    authorizeViewWrite(context, { subject: `API endpoint "${endpointId}"` });
  }

  // Validated before the async fork, so a refused payload is answered to the
  // caller rather than failing in the background. A page CallAPI without a
  // payload sends none; it is an empty object here as on every other caller.
  // A page's CallAPI names its page, whose config built the payload. A call that
  // names no page is an API client's own, as is an MCP tool call
  // (outsideCaller), so a refusal is that caller's mistake (validatePayload).
  // A page on an earlier build gets the same answer as any page: reloading the
  // tab would throw away what the user entered, which keeping it lets them copy.
  const deserializedPayload = serializer.deserialize(payload ?? {});
  // Every caller of this route sent its payload over the wire (or as an MCP tool call), a page
  // CallAPI included, so "$" keys are refused whoever it is (refusePayloadOperators).
  refusePayloadOperators({
    payload: deserializedPayload,
    allow: endpointConfig.payloadOperators,
    subject: `Endpoint "${endpointId}"`,
  });
  validatePayload({
    endpointConfig,
    payload: deserializedPayload,
    outsideCaller: outsideCaller || type.isNone(pageId),
  });

  const routineContext = {
    steps: {},
    payload: deserializedPayload,
    arrayIndices: [],
    error: null,
    items: {},
    state: {},
    endpointDepth: 0,
  };

  // async: true — acknowledge now, run the routine in the background.
  // Auth was already checked above; the outcome lands in logs (scheduleBackground)
  // and in whatever the routine itself records.
  if (endpointConfig.async === true) {
    // The run outlives this request, so the request closing must not cancel it.
    context.signal = undefined;
    scheduleBackground(context, { event: 'background_endpoint', endpointId }, () =>
      runRoutine(context, routineContext, { routine: endpointConfig.routine })
    );
    return {
      error: null,
      response: serializer.serialize({ accepted: true }),
      status: 'accepted',
      success: true,
    };
  }

  const { error, response, status } = await runRoutine(context, routineContext, {
    routine: endpointConfig.routine,
  });

  return buildEndpointResult(context, { error, response, status });
}

export default callEndpoint;
