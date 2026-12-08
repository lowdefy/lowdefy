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

import createCancellationError from '../../context/createCancellationError.js';
import getCurrentEnvironment from '../../context/getCurrentEnvironment.js';
import createReportError from './createReportError.js';
import createWalledResolver from './createWalledResolver.js';
import invokeEndpoint from '../endpoints/invokeEndpoint.js';
import isCancelledBySignal from '../../context/isCancelledBySignal.js';
import readRequestEndpointId from './readRequestEndpointId.js';
import toResolverError from './toResolverError.js';

async function callRequestResolver(
  context,
  {
    agent = null,
    connectionProperties,
    endpointDepth,
    requestConfig,
    requestProperties,
    requestResolver,
    routineContext,
    tenant,
    tenantGuard,
  }
) {
  const { blockId, logger, pageId, payload, signal } = context;
  const endpointId = readRequestEndpointId(context, { requestConfig });
  // stepId for endpoint steps (after build), requestId for page requests
  const stepOrRequestId = requestConfig.stepId ?? requestConfig.requestId;
  // stepId, not requestId: on a log line or an error requestId is the HTTP request's id
  // (context.rid) everywhere else.
  const fields = {
    endpointId,
    stepId: stepOrRequestId,
    connectionId: requestConfig.connectionId,
  };

  const callApi = async ({ endpointId: targetEndpointId, payload: targetPayload } = {}) => {
    logger.debug({
      event: 'debug_start_call_api',
      connectionId: requestConfig.connectionId,
      requestId: stepOrRequestId,
      endpointId: targetEndpointId,
    });

    const result = await invokeEndpoint(context, {
      agent,
      endpointId: targetEndpointId,
      payload: targetPayload,
      endpointDepth,
    });

    if (result.status === 'error' || result.status === 'reject') {
      throw result.error;
    }

    const response = result.status === 'return' ? result.response : null;

    logger.debug({
      event: 'debug_end_call_api',
      connectionId: requestConfig.connectionId,
      requestId: stepOrRequestId,
      endpointId: targetEndpointId,
    });

    return response;
  };

  // The request's logger with the step's ids bound, so a plugin's own lines sit with the rest of
  // the request's lines.
  const stepLogger = logger.child(fields);
  const reportError = createReportError({
    fields,
    handleError: context.handleError,
    logger: stepLogger,
    requestConfig,
    signal,
  });

  try {
    const response = await requestResolver({
      blockId,
      callApi,
      connection: connectionProperties,
      connectionId: requestConfig.connectionId,
      endpointId,
      // The deployment's current environment ({ name, url, email, ... }) or null, so connection
      // types can apply environment settings such as the email delivery filter.
      environment: getCurrentEnvironment({ config: context.config }),
      logger: stepLogger,
      pageId,
      payload,
      // Reports a fault the plugin handled without failing the request (createReportError).
      reportError,
      request: requestProperties,
      requestId: stepOrRequestId,
      // Aborts when the request that started this work closes: the client
      // disconnected or the server's request timeout answered. Undefined for work
      // nobody waits on (background runs, agent chat). Connection types hand it to
      // their upstream calls so a closed request stops them.
      signal,
      // Names a walled MongoDB connection and returns the bound arguments of
      // getWalledCollection (@lowdefy/connection-mongodb/walled): the only way a
      // plugin reaches a walled database.
      walled: createWalledResolver(context, { requestConfig, routineContext }),
      // The tenant verdict ({ field, value } or null/undefined) computed by
      // resolveTenancy - connection types implementing the scoping contract
      // enforce it (stamp writes, merge filters, inject pipeline matches).
      tenant: tenant ?? null,
      // The unscoped guard ({ field, readOnly } or null) computed by
      // resolveTenancy: readOnly for tenant: none requests, which scoping
      // connection types refuse to write under, and the write guard for shared
      // connections over a walled collection, under which they assert every
      // row the request writes still carries a real organization id.
      tenantGuard: tenantGuard ?? null,
    });
    return response;
  } catch (error) {
    // The client left or the request timed out before the resolver finished, and the
    // resolver stopped on the signal: the cancellation is the caller's doing, not a fault
    // in the request.
    // The UserError takes its configKey from this cause.
    if (!error?.isLowdefyError && isCancelledBySignal({ error, signal })) {
      error.configKey ??= requestConfig['~k'];
      throw createCancellationError({ cause: error, fields, logger, signal });
    }

    const resolverError = toResolverError(error, { fields, requestConfig });
    logger.debug(
      { params: { id: stepOrRequestId, type: requestConfig.type }, err: resolverError },
      resolverError.message
    );
    throw resolverError;
  }
}

export default callRequestResolver;
