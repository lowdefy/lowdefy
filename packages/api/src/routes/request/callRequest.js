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

import { serializer } from '@lowdefy/helpers';

import authorizeRequest from './authorizeRequest.js';
import authorizeViewRequest from './authorizeViewRequest.js';
import authorizeViewRequestProperties from '../auth/view/authorizeViewRequestProperties.js';
import authorizeViewRequestResolver from '../auth/view/authorizeViewRequestResolver.js';
import callRequestResolver from './callRequestResolver.js';
import checkConnectionRead from './checkConnectionRead.js';
import checkConnectionWrite from './checkConnectionWrite.js';
import evaluateOperators from './evaluateOperators.js';
import getConnection from '../connections/getConnection.js';
import getConnectionConfig from '../connections/getConnectionConfig.js';
import getRequestConfig from './getRequestConfig.js';
import getRequestResolver from './getRequestResolver.js';
import refusePayloadOperators from '../endpoints/refusePayloadOperators.js';
import resolveTenancy from './resolveTenancy.js';
import validateRequestPayload from './validateRequestPayload.js';
import validateSchemas from './validateSchemas.js';

import createEvaluateOperators from '../../context/createEvaluateOperators.js';
import redactResponse from '../../response/redactResponse.js';

async function callRequest(context, { blockId, pageId, payload, requestId }) {
  const { logger } = context;

  context.blockId = blockId;
  context.pageId = pageId;
  context.requestId = requestId;
  // A page always sends its request's payload (the build defaults it to {}); a direct call may
  // send none, which is an empty object here as it is for an endpoint (callEndpoint).
  const requestPayload = serializer.deserialize(payload ?? {});
  context.payload = requestPayload;
  context.evaluateOperators = createEvaluateOperators(context);

  logger.debug({ event: 'debug_request', blockId, pageId, payload, requestId });
  await authorizeViewRequest(context, { pageId, requestId });
  const requestConfig = await getRequestConfig(context, {
    // The build a page call names (missingConfigError).
    callerBuildId: context.headers['x-lowdefy-build'],
    pageId,
    requestId,
  });
  const connectionConfig = await getConnectionConfig(context, {
    connectionId: requestConfig.connectionId,
    configKey: requestConfig['~k'],
  });
  authorizeRequest(context, { requestConfig });
  // The browser sent the payload, so it is held to the outside-caller rule before any
  // operator reads it (refusePayloadOperators).
  refusePayloadOperators({
    payload: requestPayload,
    allow: requestConfig.payloadOperators,
    subject: `Request "${requestId}"`,
  });
  validateRequestPayload({ requestConfig, payload: requestPayload });

  const connection = getConnection(context, { connectionConfig });
  const requestResolver = getRequestResolver(context, { connection, requestConfig });
  authorizeViewRequestResolver(context, { requestId, requestResolver });
  const { tenant, tenantGuard } = resolveTenancy(context, {
    connection,
    connectionConfig,
    requestConfig,
    writes: requestResolver.meta.checkWrite === true,
  });

  // A page request runs outside any routine, so it evaluates against an empty frame.
  const routineContext = {
    arrayIndices: [],
    error: null,
    items: {},
    payload: requestPayload,
    state: {},
    steps: {},
  };
  const { connectionProperties, requestProperties } = evaluateOperators(context, {
    connectionConfig,
    requestConfig,
    routineContext,
  });

  authorizeViewRequestProperties(context, {
    requestId: requestId,
    requestProperties,
  });
  checkConnectionRead(context, {
    connectionConfig,
    connectionProperties,
    requestConfig,
    requestResolver,
  });
  checkConnectionWrite(context, {
    connectionConfig,
    connectionProperties,
    requestConfig,
    requestResolver,
  });
  validateSchemas(context, {
    connection,
    connectionProperties,
    requestConfig,
    requestResolver,
    requestProperties,
  });
  const response = await callRequestResolver(context, {
    connectionProperties,
    endpointDepth: 0,
    requestConfig,
    requestProperties,
    requestResolver,
    routineContext,
    tenant,
    tenantGuard,
  });
  return {
    id: requestConfig.id,
    success: true,
    type: requestConfig.type,
    response: redactResponse(context, response),
  };
}

export default callRequest;
