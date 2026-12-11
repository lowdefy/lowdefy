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

import { ConfigWarning } from '@lowdefy/errors';
import { expect, test } from 'vitest';

import createHandleWarning from '../../utils/createHandleWarning.js';
import testContext from '../../test-utils/testContext.js';
import validateRequestPayloadSchemas from './validateRequestPayloadSchemas.js';

function createContext() {
  const context = testContext();
  context.warnings = [];
  return context;
}

function readsPayloadRequest(extra = {}) {
  return {
    requestId: 'get_invitation',
    '~k': 'request_key',
    payload: {},
    properties: { query: { _id: { _payload: 'invitation_id' } } },
    ...extra,
  };
}

test('validateRequestPayloadSchemas warns for a request on a public page reading _payload with no schema', () => {
  const context = createContext();
  const page = { pageId: 'accept', auth: { public: true }, requests: [readsPayloadRequest()] };
  validateRequestPayloadSchemas({ page, context });
  expect(context.warnings).toHaveLength(1);
  const [warning] = context.warnings;
  expect(warning).toBeInstanceOf(ConfigWarning);
  expect(warning.message).toBe(
    'Request "get_invitation" on public page "accept" reads _payload but declares no payloadSchema, so anyone can call it with any payload. Declare a payloadSchema on the request to describe the payload it accepts, or add "~ignoreBuildChecks: [payload-schema]" to the request to silence this warning.'
  );
  expect(warning.configKey).toBe('request_key');
  expect(warning.checkSlug).toBe('payload-schema');
  expect(warning.prodError).toBeFalsy();
});

test('validateRequestPayloadSchemas warns for a request that declares no payload', () => {
  const context = createContext();
  const request = readsPayloadRequest();
  delete request.payload;
  const page = { pageId: 'accept', auth: { public: true }, requests: [request] };
  validateRequestPayloadSchemas({ page, context });
  expect(context.warnings).toHaveLength(1);
});

test('validateRequestPayloadSchemas does not warn when the request declares a payloadSchema', () => {
  const context = createContext();
  const page = {
    pageId: 'accept',
    auth: { public: true },
    requests: [readsPayloadRequest({ payloadSchema: { type: 'object' } })],
  };
  validateRequestPayloadSchemas({ page, context });
  expect(context.warnings).toEqual([]);
});

test('validateRequestPayloadSchemas does not warn on a protected page', () => {
  const context = createContext();
  const page = {
    pageId: 'accept',
    auth: { public: false, roles: ['admin'] },
    requests: [readsPayloadRequest()],
  };
  validateRequestPayloadSchemas({ page, context });
  expect(context.warnings).toEqual([]);
});

test('validateRequestPayloadSchemas does not warn for a request that never reads _payload', () => {
  const context = createContext();
  const page = {
    pageId: 'accept',
    auth: { public: true },
    requests: [readsPayloadRequest({ properties: { query: { _id: { _state: 'id' } } } })],
  };
  validateRequestPayloadSchemas({ page, context });
  expect(context.warnings).toEqual([]);
});

test('validateRequestPayloadSchemas does not warn for a page with no requests', () => {
  const context = createContext();
  validateRequestPayloadSchemas({ page: { pageId: 'accept', auth: { public: true } }, context });
  expect(context.warnings).toEqual([]);
});

test('validateRequestPayloadSchemas warning is silenced by ~ignoreBuildChecks: [payload-schema]', () => {
  const context = createContext();
  context.keyMap = {
    request_key: { key: 'pages.0.requests.0', '~ignoreBuildChecks': ['payload-schema'] },
  };
  context.handleWarning = createHandleWarning({ context });
  const page = { pageId: 'accept', auth: { public: true }, requests: [readsPayloadRequest()] };
  validateRequestPayloadSchemas({ page, context });
  expect(context.warnings).toEqual([]);
});

test('validateRequestPayloadSchemas does not warn on a page whose auth buildAuth never resolved', () => {
  const context = createContext();
  validateRequestPayloadSchemas({
    page: { pageId: 'accept', requests: [readsPayloadRequest()] },
    context,
  });
  expect(context.warnings).toEqual([]);
});
