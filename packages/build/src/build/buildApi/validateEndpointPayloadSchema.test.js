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
import validateEndpointPayloadSchema from './validateEndpointPayloadSchema.js';

function createContext() {
  const context = testContext();
  context.warnings = [];
  return context;
}

function readsPayloadEndpoint(extra = {}) {
  return {
    endpointId: 'get_invitation',
    '~k': 'endpoint_key',
    type: 'Api',
    auth: { public: true },
    routine: [{ ':return': { _payload: 'invitation_id' } }],
    ...extra,
  };
}

test('validateEndpointPayloadSchema warns for a public Api endpoint reading _payload with no schema', () => {
  const context = createContext();
  validateEndpointPayloadSchema({ endpoint: readsPayloadEndpoint(), context });
  expect(context.warnings).toHaveLength(1);
  const [warning] = context.warnings;
  expect(warning).toBeInstanceOf(ConfigWarning);
  expect(warning.message).toBe(
    'Public endpoint "get_invitation" reads _payload but declares no payloadSchema, so anyone can call it with any payload. Declare a payloadSchema on the endpoint to describe the payload it accepts, or add "~ignoreBuildChecks: [payload-schema]" to the endpoint to silence this warning.'
  );
  expect(warning.configKey).toBe('endpoint_key');
  expect(warning.checkSlug).toBe('payload-schema');
  expect(warning.prodError).toBeFalsy();
});

test('validateEndpointPayloadSchema warns for a public link endpoint reading _payload', () => {
  const context = createContext();
  validateEndpointPayloadSchema({ endpoint: readsPayloadEndpoint({ link: true }), context });
  expect(context.warnings).toHaveLength(1);
});

test('validateEndpointPayloadSchema does not warn when the endpoint declares a payloadSchema', () => {
  const context = createContext();
  validateEndpointPayloadSchema({
    endpoint: readsPayloadEndpoint({ payloadSchema: { type: 'object' } }),
    context,
  });
  expect(context.warnings).toEqual([]);
});

test('validateEndpointPayloadSchema does not warn for a protected endpoint', () => {
  const context = createContext();
  validateEndpointPayloadSchema({
    endpoint: readsPayloadEndpoint({ auth: { public: false } }),
    context,
  });
  expect(context.warnings).toEqual([]);
});

test('validateEndpointPayloadSchema does not warn for an InternalApi', () => {
  const context = createContext();
  validateEndpointPayloadSchema({
    endpoint: readsPayloadEndpoint({ type: 'InternalApi' }),
    context,
  });
  expect(context.warnings).toEqual([]);
});

test('validateEndpointPayloadSchema does not warn for a webhook', () => {
  const context = createContext();
  validateEndpointPayloadSchema({ endpoint: readsPayloadEndpoint({ webhook: true }), context });
  validateEndpointPayloadSchema({
    endpoint: readsPayloadEndpoint({ webhook: { verify: { id: 'verify', type: 'Verify' } } }),
    context,
  });
  expect(context.warnings).toEqual([]);
});

test('validateEndpointPayloadSchema does not warn for an endpoint that never reads _payload', () => {
  const context = createContext();
  validateEndpointPayloadSchema({
    endpoint: readsPayloadEndpoint({ routine: [{ ':return': { _user: 'id' } }] }),
    context,
  });
  expect(context.warnings).toEqual([]);
});

test('validateEndpointPayloadSchema warning is silenced by ~ignoreBuildChecks: [payload-schema]', () => {
  const context = createContext();
  context.keyMap = {
    endpoint_key: { key: 'api.0', '~ignoreBuildChecks': ['payload-schema'] },
  };
  context.handleWarning = createHandleWarning({ context });
  validateEndpointPayloadSchema({ endpoint: readsPayloadEndpoint(), context });
  expect(context.warnings).toEqual([]);
});

test('validateEndpointPayloadSchema does not warn for an endpoint whose auth buildAuth never resolved', () => {
  const context = createContext();
  const endpoint = readsPayloadEndpoint();
  delete endpoint.auth;
  validateEndpointPayloadSchema({ endpoint, context });
  expect(context.warnings).toEqual([]);
});
