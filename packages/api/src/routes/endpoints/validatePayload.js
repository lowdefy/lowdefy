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

import { ConfigError, UserError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

import checkPayloadSchema from './checkPayloadSchema.js';

// A declared payloadSchema is enforced on every caller; the only way to not
// enforce it is to not declare one.
//
// Who built the payload decides whose mistake a refusal is. The app's own
// config (a page's CallAPI, a CallApi step, a schedule, a hook) building a
// payload its own endpoint refuses is a config fault: a ConfigError, logged as
// one, which fails a journey that hits it. An outside caller (an API client, an
// MCP client's model, an agent's model) sending the wrong shape is an expected
// outcome of its own request: a UserError, answered with the message it needs
// to correct the call and never logged at error level. The ajv error array
// survives as cause either way.
function validatePayload({ endpointConfig, payload, outsideCaller = false }) {
  if (type.isNone(endpointConfig.payloadSchema)) {
    return;
  }
  const refusal = checkPayloadSchema({
    payload,
    payloadSchema: endpointConfig.payloadSchema,
    subject: `endpoint "${endpointConfig.endpointId}"`,
  });
  if (refusal === null) {
    return;
  }
  const { message, errors } = refusal;
  if (outsideCaller) {
    throw new UserError(message, { cause: errors });
  }
  throw new ConfigError(message, { cause: errors, configKey: endpointConfig['~k'] });
}

export default validatePayload;
