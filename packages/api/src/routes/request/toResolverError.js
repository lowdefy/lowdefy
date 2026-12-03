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

import stampTypedError from './stampTypedError.js';
import wrapResolverError from './wrapResolverError.js';

// The error a request step's fault leaves the interface layer as, whether the resolver threw it
// or reported it with reportError: located at the step's config, named by its ids, and with the
// connection's own error summarised.
function toResolverError(error, { fields, requestConfig }) {
  // Reported with reportError and then thrown: it leaves as the error that was logged, which is
  // marked handled and carries the config location handleError resolved.
  if (error?.reportedAs) {
    return error.reportedAs;
  }
  // A thrown string or null takes no property, and the TypeError assigning one raises would
  // quote the string.
  if (error instanceof Object && !error.configKey) {
    error.configKey = requestConfig['~k'];
  }

  // Lowdefy errors are not re-wrapped - re-wrapping every boundary would nest causes and
  // truncate the deepest (most informative) frame.
  if (error?.isLowdefyError) {
    stampTypedError(error, { fields });
    return error;
  }

  // A ServiceError for a network failure, timeout, 5xx or 429; a RequestError otherwise.
  const wrapped = wrapResolverError(error, {
    configKey: requestConfig['~k'],
    fields,
    location: `${requestConfig.connectionId}/${fields.stepId}`,
    service: requestConfig.connectionId,
    typeName: requestConfig.type,
  });
  // Logged already where it was raised, such as in a routine a nested callApi ran.
  if (error?.handled === true) {
    wrapped.handled = true;
  }
  return wrapped;
}

export default toResolverError;
