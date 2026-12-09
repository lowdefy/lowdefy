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

import missingConfigError from '../missingConfigError.js';

// callerBuildId is the build a page call names (x-lowdefy-build); see
// missingConfigError for how a miss is answered.
async function getRequestConfig(context, { callerBuildId, pageId, requestId }) {
  const request = await context.readConfigFile(`pages/${pageId}/requests/${requestId}.json`);
  if (!request) {
    const err = missingConfigError(context, {
      authMessage: `Authentication required for request "${requestId}".`,
      callerBuildId,
      message: `Request "${requestId}" does not exist.`,
    });
    context.logger.debug({ params: { pageId, requestId }, err }, err.message);
    throw err;
  }
  return request;
}

export default getRequestConfig;
