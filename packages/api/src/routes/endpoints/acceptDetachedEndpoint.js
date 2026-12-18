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

import runDetachedEndpoint from './runDetachedEndpoint.js';
import scheduleBackground from './scheduleBackground.js';
import verifyDetachedCall from './verifyDetachedCall.js';

// Accept a detached call and run it AFTER the response. The /api/detached route
// answers 202 at once and the endpoint runs under this invocation's own
// waitUntil (bounded by its maxDuration, exactly the budget it had before).
//
// Before this, the route awaited the whole routine and only then replied - and
// the dispatcher's scheduleBackground keeps its OWN invocation alive until that
// reply arrives. So every parent stayed in flight for as long as its detached
// children ran (a cron tick that answers in milliseconds held its invocation
// for its slowest child) - on Vercel Fluid that keeps the instance's
// provisioned memory billing running (CPU billing pauses during I/O) - and a
// chain of detached hops was a chain of nested in-flight requests, a likely
// (undocumented) trigger of the platform's 508 INFINITE_LOOP_DETECTED a few
// hops down. "Detached" now means the dispatcher's fetch settles as soon as the
// target has accepted the call.
//
// The outcome exists only in the logs (`detached_run_done` with the routine's
// status, or `detached_run_failed`), as it already did for the dispatcher.
//
// Only a call this deployment signed is run (verifyDetachedCall): the route's CRON_SECRET says the
// request may knock, the signature says the caller in the body was built by this deployment's
// server. A refused call is logged at warn and answered 401 by the route; it never runs.
function acceptDetachedEndpoint(context, { body, endpointId }) {
  const { call, refusal } = verifyDetachedCall({
    body,
    endpointId,
    key: context.detachedSigningKey,
  });
  if (!type.isNone(refusal)) {
    context.logger.warn({ event: 'detached_unauthorized', endpointId, reason: refusal });
    return { accepted: false };
  }
  const { credentials, payload, principal } = call;
  // The run outlives the 202, so the request closing must not cancel it.
  context.signal = undefined;
  scheduleBackground(context, { event: 'detached_run', endpointId }, () =>
    runDetachedEndpoint(context, { credentials, endpointId, payload, principal })
  );
  return { accepted: true };
}

export default acceptDetachedEndpoint;
