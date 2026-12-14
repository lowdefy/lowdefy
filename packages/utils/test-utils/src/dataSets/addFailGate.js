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

// A gate given only a code or status still fails with a message, which expect.error and the
// report of a gate that never fired read.
function describeFailure({ code, statusCode }) {
  const parts = [];
  if (!type.isUndefined(statusCode)) {
    parts.push(`status ${statusCode}`);
  }
  if (!type.isUndefined(code)) {
    parts.push(`code ${code}`);
  }
  return `Forced failure with ${parts.join(' and ')}.`;
}

// Sets a fail gate on a data session: the next matching request throws the forced failure
// before its resolver runs (throwAtFailGate). `code` and `statusCode` are carried on the error it
// throws. `times` is how many matching requests fail, 1 by default, or 'all' for every one for
// the rest of the session. `fired` counts the requests it failed, so a gate that never fired can
// be reported (listUnfiredFailGates).
function addFailGate({ code, endpoint, message, pageId, requestId, session, statusCode, times }) {
  session.failGates.push({
    requestId,
    endpoint,
    pageId,
    message: message ?? describeFailure({ code, statusCode }),
    code,
    statusCode,
    times: times ?? 1,
    fired: 0,
  });
}

export default addFailGate;
