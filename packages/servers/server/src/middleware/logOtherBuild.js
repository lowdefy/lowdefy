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

// Logs a request or endpoint call from a tab running another build. Such a call
// runs like any other (a deploy no longer throws away a form being filled in):
// the request or endpoint validates what it relies on, as it must for webhooks
// and other callers that name no build. Only a call to an id this build no
// longer has is refused, with 409 and the server's buildId, where its config is
// looked up (@lowdefy/api missingConfigError, answered in errorHandler.js); the
// client then reloads once onto the current build. The response carries the
// server's build (stampBuildId), so the tab moves onto it at its next page
// navigation (@lowdefy/client-core request.js).
function logOtherBuild({ buildId }) {
  return async function logOtherBuildMiddleware(c, next) {
    await next();
    const callerBuildId = c.req.header('x-lowdefy-build');
    if (type.isNone(callerBuildId) || callerBuildId === buildId) {
      return;
    }
    // Only the refusal's error carries buildId: a 409 an endpoint's own routine
    // answered with is a call that ran.
    const refused = !type.isNone(c.error?.buildId);
    c.get('lowdefyContext').logger.info({
      event: refused ? 'refused_other_build' : 'ran_other_build',
      path: c.req.path,
      callerBuildId,
      status: c.res.status,
    });
  };
}

export default logOtherBuild;
