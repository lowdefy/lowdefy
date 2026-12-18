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

import { acceptDetachedEndpoint, parseRequestBody } from '@lowdefy/api';

import getPathSegments from '../lib/getPathSegments.js';

// Target of a CallApi step with `detached: true`: the calling invocation
// fire-and-forgets a POST here, so the endpoint runs in its OWN function
// invocation with a fresh duration budget (chainable bounded work without a
// queue). Two gates, both failing closed: CRON_SECRET lets the request in, and
// the call must be signed with the deployment's detached signing key, which
// proves the caller in it was built by this deployment's server. CRON_SECRET
// alone proves nothing about the caller: it is sent whole on every hop and held
// by whatever fires the crons. The run carries the DISPATCHER'S identity
// (Decision 4): runDetachedEndpoint rehydrates the signed principal, so nested
// calls authorize against the dispatcher, not a forced system context. Delivery
// is at-most-once with no retry: targets must be idempotent.
//
// The route answers 202 as soon as the call is authorized and parsed; the
// endpoint runs after the response under this invocation's waitUntil
// (acceptDetachedEndpoint). The dispatcher is therefore released at once
// instead of staying alive - and billed - until the target's routine ends.
async function detachedHandler(c) {
  if (c.req.method !== 'POST') {
    // A wrong-method request is client-caused: answer 405 rather than raising a
    // fault that would be logged at error level and answered with a 500.
    return c.json({ error: 'Method not allowed.' }, 405);
  }
  const context = c.get('lowdefyContext');

  // The secret gate stays first: an external POST without the secret is
  // rejected before the body (and its principal assertion) is ever read.
  const secret = process.env.CRON_SECRET;
  if (!secret || c.req.header('authorization') !== `Bearer ${secret}`) {
    context.logger.warn({ event: 'detached_unauthorized' });
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const endpointId = getPathSegments(c, '/api/detached/').join('/');
  const body = parseRequestBody({ text: await c.req.text() });
  const { accepted } = acceptDetachedEndpoint(context, { body, endpointId });
  if (!accepted) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  // Logged only once the call is accepted, so a refused call is never counted as a call.
  context.logger.info({ event: 'call_detached_endpoint', endpointId });
  return c.json({ accepted }, 202);
}

export default detachedHandler;
