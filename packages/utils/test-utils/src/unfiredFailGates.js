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

import checkSessionOpen from './checkSessionOpen.js';
import { listUnfiredFailGates } from './dataSets/index.js';

// The fail gates session.fail set that no request has reached yet, as
// { requestId, endpoint, pageId, message, code, statusCode, times }, so a test can check its
// gate fired before it ends. reset() throws on any left, as a journey fails on one.
function unfiredFailGates({ testSession }) {
  checkSessionOpen({ testSession });
  const { session } = testSession.dataSession;
  return listUnfiredFailGates({ session }).map(
    ({ code, endpoint, message, pageId, requestId, statusCode, times }) => ({
      requestId,
      endpoint,
      pageId,
      message,
      code,
      statusCode,
      times,
    })
  );
}

export default unfiredFailGates;
