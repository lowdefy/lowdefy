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

// The default for where a sign-in email send runs: on its own, with nothing
// holding the response for it. Right for a long-lived server, where the process
// outlives the request. A host that can stop the process once the response ends
// (a serverless function) passes its own function instead, such as its waitUntil.
// The rejection is swallowed because the send has already reported its fault.
function detachFromRequest(promise) {
  promise.catch(() => {});
}

export default detachFromRequest;
