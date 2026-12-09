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

import shouldReloadForBuild from './shouldReloadForBuild.js';

// True when a signed-out page on an earlier build gets a 401 from another
// build. On an app with auth the server answers a signed-out call to a request
// or endpoint it no longer has with the same 401 as a protected one, so ids
// can't be listed, and the 409 build refusal never reaches this page. Moving
// onto the current build once gives it the request's new id. With the same
// build, or after that one reload, a 401 is an ordinary refusal and is thrown.
// A call that named no build (dev pages, a native shell's endpoint calls) has
// none to compare. Matched by name: plugins bundle their own @lowdefy/errors
// copy.
function shouldReloadForSignedOutBuild({
  bundleBuildId,
  error,
  serverBuildId,
  sessionStorage,
  user,
}) {
  if (error.name !== 'AuthenticationError' || !type.isNone(user) || type.isNone(bundleBuildId)) {
    return false;
  }
  return shouldReloadForBuild({ bundleBuildId, serverBuildId, sessionStorage });
}

export default shouldReloadForSignedOutBuild;
