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

import { AuthenticationError, ConfigError, UserError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

const otherBuildMessage =
  'This page is from an earlier version of the app. Reload the page to continue.';

// The error for a request or endpoint id this build has no config for.
//
// A missing id answers the same as a protected one for an anonymous human on an
// auth'd app: before you authenticate, the only answer is authenticate.
// Otherwise a logged-out caller enumerates ids by response difference - 500 for
// a miss (the handler special-cases only AuthenticationError) versus 401 for a
// protected one. Guarded on authEnforcement != null (auth configured) and
// system !== true (not the engine talking to itself), exactly as the page fork
// is: "no user" is not "anonymous human who should sign in" - it is also "no
// auth here" and "this is a system run", and neither should be told to
// authenticate against nothing. This is NOT a per-entity apiProtectedByDefault
// default; no such glob surface exists.
//
// A page call from a tab on an earlier build runs like any other: its request
// or endpoint must validate what it relies on, since webhooks and other callers
// send no build at all. The one call that cannot run is one whose id the
// current build no longer has, so it is refused as from another build (409,
// with the server's buildId): the client reloads once onto the current build
// rather than showing an error. callerBuildId is the x-lowdefy-build the page
// call sent; only the top-level lookup for a page call passes it, so a missing
// endpoint inside a routine stays a config error. This comes after the auth
// fork and answers only what "does not exist" already would, so a made-up build
// header lists no ids.
// An authenticated caller gets the opaque "does not exist" for both a miss and a
// role refusal, unchanged.
function missingConfigError(
  { appMeta, authEnforcement, system, user },
  { authMessage, callerBuildId, message }
) {
  if (type.isNone(user) && !type.isNone(authEnforcement) && system !== true) {
    return new AuthenticationError(authMessage);
  }
  const buildId = appMeta?.buildId;
  if (!type.isNone(callerBuildId) && !type.isNone(buildId) && callerBuildId !== buildId) {
    const error = new UserError(otherBuildMessage);
    // The server's error handler answers an error carrying buildId with 409.
    error.buildId = buildId;
    return error;
  }
  return new ConfigError(message);
}

export default missingConfigError;
