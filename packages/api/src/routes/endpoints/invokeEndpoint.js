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

import { ConfigError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';
import { createLiteralData } from '@lowdefy/operators';

import authorizeApiEndpoint from './authorizeApiEndpoint.js';
import getEndpointConfig from './getEndpointConfig.js';
import refusePayloadOperators from './refusePayloadOperators.js';
import runRoutine from './runRoutine.js';
import validatePayload from './validatePayload.js';

async function invokeEndpoint(
  context,
  {
    agent = null,
    endpointId,
    payload,
    endpointDepth,
    literalData = null,
    caughtFaults = null,
    outsideCaller = false,
    refuseOperators = outsideCaller,
    outsideKeys = null,
  }
) {
  if (endpointDepth >= 10) {
    throw new ConfigError(
      'Endpoint call depth exceeded maximum of 10. Check for recursive endpoint calls.'
    );
  }

  const endpointConfig = await getEndpointConfig(context, { endpointId });
  authorizeApiEndpoint(context, { endpointConfig });

  const childPayload = payload ?? {};
  // A payload the app's own config built (a CallApi step, a hook, a websocket check's
  // check.payload) may hold "$" keys; one an outside caller sent (an agent's tool call) may not
  // (refusePayloadOperators). refuseOperators is false where the caller's own part of the payload
  // was refused before the call. outsideKeys names the top-level keys an outside caller wrote
  // into a payload the app's config otherwise built (a Dynamic block's urlQuery): only those are
  // refused, here after the endpoint is authorized, so a caller who may not call it gets the
  // authorization refusal.
  if (refuseOperators) {
    refusePayloadOperators({
      payload: childPayload,
      allow: endpointConfig.payloadOperators,
      subject: `Endpoint "${endpointId}"`,
    });
  } else if (!type.isNone(outsideKeys)) {
    refusePayloadOperators({
      payload: Object.fromEntries(outsideKeys.map((key) => [key, childPayload[key]])),
      allow: endpointConfig.payloadOperators,
      subject: `Endpoint "${endpointId}"`,
    });
  }
  // The calling config built the payload, except an agent's tool call, whose
  // model did (outsideCaller): see validatePayload.
  validatePayload({ endpointConfig, payload: childPayload, outsideCaller });

  const childRoutineContext = {
    steps: {},
    payload: childPayload,
    arrayIndices: [],
    error: null,
    items: {},
    state: {},
    endpointDepth: endpointDepth + 1,
    // Called from inside a :try with a :catch (caughtFaults is that try's list): an expected error
    // the called endpoint does not catch itself is handled by the caller's :catch, so it is
    // logged at debug, and a fault is left to the caller's try to report (runRoutine).
    caught: caughtFaults !== null,
    caughtFaults,
    // The agent ({ id, conversationId, files }) whose tool call started this chain of endpoint
    // calls, or null. Set by the engine from the running agent, never from the payload, so
    // `_agent` can mark agent work.
    agent,
    // Set only for the endpoint a Dynamic block calls: its :return becomes page
    // config, so data read into it must not carry operators. Nested CallApi
    // endpoints get a fresh context without it; their result arrives through
    // _step, which the outer :return checks. The control spreads share the one
    // object, so a :return nested in a control sees the same state.
    literalData: literalData === null ? null : createLiteralData(literalData),
  };

  return runRoutine(context, childRoutineContext, {
    routine: endpointConfig.routine,
  });
}

export default invokeEndpoint;
