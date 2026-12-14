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
import { type } from '@lowdefy/helpers';

import readsPayload from '../../utils/readsPayload.js';

// A public endpoint is reached with no sign-in by pages, API, MCP and agent
// tool callers alike. An InternalApi is only called by other routines, and a
// webhook body is another service's format, checked by its verify gate.
function validateEndpointPayloadSchema({ endpoint, context }) {
  // No auth means buildAuth failed and the build already fails with its error;
  // the build goes on only to collect more errors, and an endpoint whose auth
  // was never resolved cannot be judged public.
  if (type.isNone(endpoint.auth)) return;
  if (endpoint.auth.public !== true) return;
  if (endpoint.type === 'InternalApi') return;
  if (!type.isNone(endpoint.webhook) && endpoint.webhook !== false) return;
  if (!type.isNone(endpoint.payloadSchema)) return;
  if (!readsPayload({ config: endpoint.routine })) return;

  const message =
    `Public endpoint "${endpoint.endpointId}" reads _payload but declares no payloadSchema, ` +
    `so anyone can call it with any payload. ` +
    `Declare a payloadSchema on the endpoint to describe the payload it accepts, ` +
    `or add "~ignoreBuildChecks: [payload-schema]" to the endpoint to silence this warning.`;

  context.handleWarning(
    new ConfigWarning(message, { configKey: endpoint['~k'], checkSlug: 'payload-schema' })
  );
}

export default validateEndpointPayloadSchema;
