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
import { ConfigError } from '@lowdefy/errors';

import compilePayloadSchema from '../../compilePayloadSchema.js';
import isReadOnlyRequest from '../../isReadOnlyRequest.js';
import validateId from '../../../utils/validateId.js';
import validatePayloadOperators from '../../validatePayloadOperators.js';
import validateSharedPipelineWrite from '../../validateSharedPipelineWrite.js';
import validateTenantNoneRead from '../../validateTenantNoneRead.js';
import validateTenantPipelineEntry from '../../validateTenantPipelineEntry.js';

function buildRequest(request, pageContext) {
  const { auth, checkDuplicateRequestId, context, pageId, typeCounters } = pageContext;
  const configKey = request['~k'];
  if (type.isUndefined(request.id)) {
    throw new ConfigError(`Request id missing at page "${pageId}".`, { configKey });
  }
  if (!type.isString(request.id)) {
    throw new ConfigError(`Request id is not a string at page "${pageId}".`, {
      received: request.id,
      configKey,
    });
  }
  checkDuplicateRequestId({ id: request.id, configKey, pageId });
  validateId({ id: request.id, field: 'Request id', location: `page "${pageId}"`, configKey });

  if (!type.isString(request.type)) {
    throw new ConfigError(
      `Request type is not a string at request "${request.id}" at page "${pageId}".`,
      { received: request.type, configKey }
    );
  }
  typeCounters.requests.increment(request.type, configKey, request);

  // Validate connectionId references an existing connection
  if (!type.isNone(request.connectionId)) {
    if (!type.isString(request.connectionId)) {
      throw new ConfigError(
        `Request "${request.id}" at page "${pageId}" connectionId is not a string.`,
        { received: request.connectionId, configKey }
      );
    }
    if (!context.connectionIds.has(request.connectionId)) {
      throw new ConfigError(
        `Request "${request.id}" at page "${pageId}" references non-existent connection "${request.connectionId}".`,
        { configKey, checkSlug: 'connection-refs' }
      );
    }
  }

  // Request-level tenant values are the exception sentinels — the wall itself
  // is declared on the connection, never per request. "none" opts the request
  // out of the wall (system context); "authored" declares the request authors
  // its own tenant clause in a stage the wall can not scope mechanically,
  // audited at runtime.
  if (
    !type.isUndefined(request.tenant) &&
    request.tenant !== 'none' &&
    request.tenant !== 'authored'
  ) {
    throw new ConfigError(
      `Request "${request.id}" at page "${pageId}" "tenant" only accepts "none" or "authored" — the tenant wall is declared on the connection.`,
      { received: request.tenant, configKey }
    );
  }

  validatePayloadOperators({
    payloadOperators: request.payloadOperators,
    location: `Request "${request.id}" at page "${pageId}"`,
    configKey,
  });
  if (!type.isUndefined(request.payloadSchema) && !type.isObject(request.payloadSchema)) {
    throw new ConfigError(
      `Request "${request.id}" at page "${pageId}" payloadSchema should be an object.`,
      { received: request.payloadSchema, configKey }
    );
  }
  compilePayloadSchema({
    payloadSchema: request.payloadSchema,
    location: `Request "${request.id}" at page "${pageId}"`,
    configKey,
  });

  validateTenantNoneRead({
    config: request,
    location: `Request "${request.id}" at page "${pageId}"`,
    requestMetas: context.typesMap?.requestMetas,
    tenantConnectionIds: context.tenantConnectionIds,
    configKey,
  });
  // Best-effort (literal pipelines only): a walled pipeline the wall can not
  // scope mechanically must declare tenant: authored. Runtime re-checks.
  validateTenantPipelineEntry({
    config: request,
    location: `Request "${request.id}" at page "${pageId}"`,
    tenantConnectionIds: context.tenantConnectionIds,
    configKey,
  });
  validateSharedPipelineWrite({
    config: request,
    location: `Request "${request.id}" at page "${pageId}"`,
    sharedTargets: context.sharedTargets,
    walledTargets: context.walledTargets,
    configKey,
  });

  // offline: queue lets a mobile shell keep the call while it has no signal and send it later
  // (the shell's request queue). It stays on the client request config; the web sends as usual.
  if (!type.isUndefined(request.offline) && request.offline !== 'queue') {
    throw new ConfigError(
      `Request "${request.id}" at page "${pageId}" "offline" only accepts "queue".`,
      { received: request.offline, configKey }
    );
  }
  if (!type.isUndefined(request.offline) && context.experimental?.mobile !== true) {
    throw new ConfigError(
      `Request "${request.id}" at page "${pageId}" "offline" is part of experimental mobile apps. Set "config.experimental.mobile: true" in lowdefy.yaml to use it.`,
      { configKey }
    );
  }

  if (type.isUndefined(request.payload)) request.payload = {};

  if (!type.isObject(request.payload)) {
    throw new ConfigError(
      `Request "${request.id}" at page "${pageId}" payload should be an object.`,
      { configKey }
    );
  }

  request.auth = auth;
  request.readOnly = isReadOnlyRequest({
    request,
    requestMetas: context.typesMap?.requestMetas,
  });
  request.requestId = request.id;
  request.pageId = pageId;
  request.id = `request:${pageId}:${request.id}`;
  pageContext.requests.push(request);
}

function buildRequests(block, pageContext) {
  // Runtime-resolved dynamic content cannot define requests — request
  // artifacts are written at build time, so a runtime request would have no
  // server-side properties to execute.
  if (pageContext.forbidRequests === true && !type.isNone(block.requests)) {
    throw new ConfigError(
      `Dynamic content must not define requests — found "requests" on block "${block.blockId}" on page "${pageContext.pageId}". Reference requests defined statically on the page instead.`,
      { received: block.requests, configKey: block['~k'] }
    );
  }
  (block.requests || []).forEach((request) => {
    buildRequest(request, pageContext);
  });
  delete block.requests;
}

export default buildRequests;
