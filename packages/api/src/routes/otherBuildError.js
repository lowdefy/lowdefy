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

import { UserError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

const otherBuildMessage =
  'This page is from an earlier version of the app. Reload the page to continue.';

// The refusal for a page call from a tab on another build, or null when the
// call names this build or none. callerBuildId is the x-lowdefy-build the page
// call sent. The server's error handler answers an error carrying buildId with
// 409, and the client reloads once onto the current build rather than showing
// an error.
function otherBuildError({ appMeta }, { callerBuildId }) {
  const buildId = appMeta?.buildId;
  if (type.isNone(callerBuildId) || type.isNone(buildId) || callerBuildId === buildId) {
    return null;
  }
  const error = new UserError(otherBuildMessage);
  error.buildId = buildId;
  return error;
}

export default otherBuildError;
