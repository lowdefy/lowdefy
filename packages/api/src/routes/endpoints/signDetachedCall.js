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

import { createHmac } from 'node:crypto';

// Signs a detached call for the /api/detached hop. The call travels as the exact JSON string that
// was signed, so the receiver checks the signature over the bytes it received and only then
// parses them: nothing is re-serialized between signing and checking.
function signDetachedCall({ call, key }) {
  const text = JSON.stringify(call);
  const signature = createHmac('sha256', key).update(text).digest('base64url');
  return { call: text, signature };
}

export default signDetachedCall;
