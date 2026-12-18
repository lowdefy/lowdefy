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

// The key a detached call is signed with is derived from the secret, never the secret itself: the
// auth secret also signs sessions and other auth tokens, and a key of its own means a detached
// signature can never be taken for one of those, or one of those for a detached signature.
const DETACHED_SIGNING_LABEL = 'lowdefy-detached-call';

function deriveDetachedSigningKey({ secret }) {
  return createHmac('sha256', secret).update(DETACHED_SIGNING_LABEL).digest();
}

export default deriveDetachedSigningKey;
