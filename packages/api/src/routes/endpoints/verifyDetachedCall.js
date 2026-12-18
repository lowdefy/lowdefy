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

import { createHmac, timingSafeEqual } from 'node:crypto';
import { type } from '@lowdefy/helpers';

// A signed call is good for a minute: the dispatcher sends it at once, so anything older is a
// stored copy being replayed. The clock of the instance that receives it may run a little behind
// the one that sent it, so a call stamped a few seconds ahead is still taken.
const MAX_AGE_MS = 60_000;
const MAX_CLOCK_SKEW_MS = 30_000;

function signaturesMatch(candidate, expected) {
  const candidateBytes = Buffer.from(candidate, 'utf8');
  const expectedBytes = Buffer.from(expected, 'utf8');
  // timingSafeEqual throws on unequal lengths. An HMAC-SHA256 digest is fixed-length, so a
  // length mismatch tells an attacker nothing.
  if (candidateBytes.length !== expectedBytes.length) {
    return false;
  }
  return timingSafeEqual(candidateBytes, expectedBytes);
}

// Checks that a /api/detached body was signed by this deployment (signDetachedCall), for this
// endpoint, within the last minute. Returns { call } with the parsed call, or { refusal } naming
// why it is refused. Only a signed call's caller is trusted: a body whose caller was written by
// hand, edited, sent to another endpoint or replayed after it expired is refused before it runs.
function verifyDetachedCall({ body, endpointId, key, now = Date.now() }) {
  if (type.isNone(key)) {
    return { refusal: 'no_signing_key' };
  }
  if (!type.isString(body.call) || !type.isString(body.signature)) {
    return { refusal: 'unsigned' };
  }
  const expected = createHmac('sha256', key).update(body.call).digest('base64url');
  if (!signaturesMatch(body.signature, expected)) {
    return { refusal: 'bad_signature' };
  }
  const call = JSON.parse(body.call);
  if (call.endpointId !== endpointId) {
    return { refusal: 'other_endpoint' };
  }
  if (
    !type.isNumber(call.issuedAt) ||
    now - call.issuedAt > MAX_AGE_MS ||
    call.issuedAt - now > MAX_CLOCK_SKEW_MS
  ) {
    return { refusal: 'expired' };
  }
  return { call };
}

export default verifyDetachedCall;
