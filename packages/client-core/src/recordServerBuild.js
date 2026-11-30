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

// Keeps the build the server last answered a request or endpoint call from
// (x-lowdefy-build, see the server's stampBuildId) on
// lowdefy._internal.serverBuildId. A call from a tab on an earlier build runs
// rather than being refused, so this is how the tab learns it is behind: its
// next page navigation does a full load onto the current build
// (isBehindServerBuild) instead of reloading in the middle of an action. A
// response with no header names no build and leaves the last one in place.
function recordServerBuild({ lowdefy, serverBuildId }) {
  if (type.isNone(serverBuildId)) {
    return;
  }
  lowdefy._internal = lowdefy._internal ?? {};
  lowdefy._internal.serverBuildId = serverBuildId;
}

export default recordServerBuild;
