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

import checkPayloadSchema from '../endpoints/checkPayloadSchema.js';

// A page request's declared payloadSchema is checked before any operator reads the payload,
// as an endpoint's is (validatePayload). A page request is a page caller: its page's config
// built the payload, so a refusal is a ConfigError located at the request, which fails a
// journey that hits it. The ajv error array survives as cause.
function validateRequestPayload({ requestConfig, payload }) {
  if (type.isNone(requestConfig.payloadSchema)) {
    return;
  }
  const refusal = checkPayloadSchema({
    payload,
    payloadSchema: requestConfig.payloadSchema,
    subject: `request "${requestConfig.requestId}"`,
  });
  if (refusal === null) {
    return;
  }
  throw new ConfigError(refusal.message, {
    cause: refusal.errors,
    configKey: requestConfig['~k'],
  });
}

export default validateRequestPayload;
