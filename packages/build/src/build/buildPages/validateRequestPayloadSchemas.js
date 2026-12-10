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

// Every page request is an HTTP endpoint, callable with a crafted body whether
// or not it declares a payload, so the check reads properties alone. On a
// public page there is no sign-in and no tenant wall to narrow what a wrong
// value reaches.
function validateRequestPayloadSchemas({ page, context }) {
  // No auth means buildAuth failed and the build already fails with its error;
  // the build goes on only to collect more errors, and a page whose auth was
  // never resolved cannot be judged public.
  if (type.isNone(page.auth)) return;
  if (page.auth.public !== true) return;

  (page.requests ?? []).forEach((request) => {
    if (!type.isNone(request.payloadSchema)) return;
    if (!readsPayload({ config: request.properties })) return;

    const message =
      `Request "${request.requestId}" on public page "${page.pageId}" reads _payload ` +
      `but declares no payloadSchema, so anyone can call it with any payload. ` +
      `Declare a payloadSchema on the request to describe the payload it accepts, ` +
      `or add "~ignoreBuildChecks: [payload-schema]" to the request to silence this warning.`;

    context.handleWarning(
      new ConfigWarning(message, { configKey: request['~k'], checkSlug: 'payload-schema' })
    );
  });
}

export default validateRequestPayloadSchemas;
