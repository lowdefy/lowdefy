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

import { isExpectedError } from '@lowdefy/errors';

import toResolverError from './toResolverError.js';

// Lets a request resolver report a fault it has handled - logged with its cause and config
// location, and sent to error tracking - without failing the request. A thrown error has one
// audience: a fault reaches the team and the person sees "Something went wrong", while a
// UserError reaches the person and is never reported. A resolver that saved work and then had a
// follow-up fail needs both, so it reports the fault and throws the message for the person.
function createReportError({ fields, handleError, logger, requestConfig }) {
  return async function reportError(error) {
    // Reported already, or logged where it was raised.
    if (error?.handled === true) {
      return;
    }
    const reported = toResolverError(error, { fields, requestConfig });
    // The same rule every route applies: an expected outcome is not a fault, so it is logged as
    // a warning and kept out of error tracking.
    if (isExpectedError(reported)) {
      logger.warn({ event: 'warn_request_reported_user_error', err: reported }, reported.message);
      reported.handled = true;
    } else {
      await handleError(reported);
    }
    // The wrapper is what was logged; marking the resolver's own error too lets a second report,
    // or a throw of the same error, find it handled.
    if (error instanceof Object) {
      error.handled = true;
    }
  };
}

export default createReportError;
