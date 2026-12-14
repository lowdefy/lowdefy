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

import { markForcedFailure, RequestError, ServiceError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

// A failure with a code or status is the class the request layer gives a real error carrying
// them (wrapResolverError): a ServiceError for a network code, a timeout, 5xx or 429, a
// RequestError for a refusal such as a 404 or a duplicate key. Code that branches on the class
// then takes the same path as on the real error: a webhook's verify step reads a ServiceError as
// an outage and a RequestError as a refused signature. A failure with neither is an outage.
function isOutage({ code, statusCode }) {
  if (type.isUndefined(code) && type.isUndefined(statusCode)) {
    return true;
  }
  return ServiceError.isServiceError({ code, statusCode });
}

function createRefusal({ code, message, statusCode }) {
  const error = new RequestError(message);
  if (!type.isUndefined(code)) error.code = code;
  if (!type.isUndefined(statusCode)) error.statusCode = statusCode;
  return error;
}

// The error a fail gate throws: the test's message, and the code and HTTP status the test gave,
// as a real outage or refusal would throw, so the routine's own error handling runs and a :catch
// branching on `_error: statusCode` or `_error: code` takes its branch. It is branded forced
// (markForcedFailure) as the test's doing, so a host never reports it as an app error; an app's
// own error cannot carry the brand by accident.
function createForcedFailure({ code, message, statusCode }) {
  if (isOutage({ code, statusCode })) {
    return markForcedFailure(new ServiceError(message, { code, statusCode }));
  }
  return markForcedFailure(createRefusal({ code, message, statusCode }));
}

export default createForcedFailure;
