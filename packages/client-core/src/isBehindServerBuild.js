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

// True when a request or endpoint call was answered from another build than the
// one this bundle was made from (lowdefy.buildId; recordServerBuild). The web
// server template then does a full load at the next page navigation, so the
// page runs on the current build without losing what the shown page holds. Only
// the production client carries a build id, so this is never true in dev.
function isBehindServerBuild({ lowdefy }) {
  const bundleBuildId = lowdefy.buildId;
  const serverBuildId = lowdefy._internal?.serverBuildId;
  return (
    !type.isNone(bundleBuildId) && !type.isNone(serverBuildId) && serverBuildId !== bundleBuildId
  );
}

export default isBehindServerBuild;
