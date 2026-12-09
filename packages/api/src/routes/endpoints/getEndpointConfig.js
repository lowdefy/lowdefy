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

import endpointMissing from './endpointMissing.js';

// callerBuildId is the build a page call names (x-lowdefy-build), passed only by
// callEndpoint; see missingConfigError for how a miss is answered.
async function getEndpointConfig(context, { callerBuildId, endpointId }) {
  const endpoint = await context.readConfigFile(`api/${endpointId}.json`);
  if (!endpoint) {
    throw endpointMissing(context, { callerBuildId, endpointId });
  }
  return endpoint;
}

export default getEndpointConfig;
