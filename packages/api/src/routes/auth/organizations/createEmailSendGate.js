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

import { createHash } from 'node:crypto';

import { LowdefyInternalError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

import isEmailAdmitted from './isEmailAdmitted.js';
import isUserBanned from '../isUserBanned.js';

// The engine-tier request hooks.before that gates a public, unauthenticated
// email send - the magic-link send and the one-time-code send. Both are
// unauthenticated: without this gate anyone could make an invite-only app
// deliver its branded sign-in email to any address (and, absent the create
// gate, manufacture orphan records by using it).
//
// A bare handler: the request-hook assembler matches the path and owns the
// createAuthMiddleware wrapper.
//
// When the body email is not admitted the handler returns the gated route's own
// success body - short-circuiting the endpoint (a before-hook return with no
// "context" key becomes the response), so no email is dispatched and no
// verification token or code is minted. Which body that is differs per route
// (/sign-in/magic-link answers { status: true }, /email-otp/send-verification-otp
// answers { success: true }), so the caller names it: a uniform response is what
// makes the "check your email" screen identical whether or not anything was
// sent, and a body that did not match the route's own would give the difference
// away. When admitted it falls through and the normal send proceeds.
//
// A banned user gets the same success body under every signup policy, open
// signup included (where isEmailAdmitted admits everyone): session creation
// would refuse them anyway, so the email could only fail. The ban is checked
// here rather than in isEmailAdmitted because the session-create wall must keep
// answering BANNED_USER, which is what shows the banned message. It is checked
// after admission, so a banned address does the same lookups as an unbanned one
// and the response time does not tell them apart.
function createEmailSendGate({ getAuth, logger, organizations, successBody }) {
  // Only the banned branch logs, so a missing logger would pass every other test
  // and turn a banned send into a 500 - a response that gives the ban away.
  if (type.isNone(logger)) {
    throw new LowdefyInternalError('No logger was provided to createEmailSendGate.');
  }
  return async function emailSendGate(ctx) {
    const email = ctx.body?.email;
    // No email is the route's own validation error, not an admission decision -
    // fall through and let it answer.
    if (!type.isString(email)) {
      return undefined;
    }
    const auth = getAuth();
    const { adapter, internalAdapter } = await auth.$context;
    const found = await internalAdapter.findUserByEmail(email.toLowerCase());
    // null, not undefined, for an address with no user: it tells isEmailAdmitted
    // the lookup is done, so it does not repeat it.
    const user = found?.user ?? null;
    const admitted = await isEmailAdmitted({
      email,
      user,
      organizations,
      auth,
      adapter,
      internalAdapter,
    });
    if (!admitted) {
      // The response is the same whether or not anything is sent, so this line is
      // the only trace of a refused address: without it a mistyped or
      // wrong-domain address looks like an email that was lost. The address is
      // logged as a hash that support can recompute from what the person typed,
      // plus its domain, never in the clear.
      const normalised = email.toLowerCase();
      logger.info(
        {
          event: 'auth_email_send_refused',
          emailHash: createHash('sha256').update(normalised).digest('hex').slice(0, 16),
          emailDomain: normalised.split('@').pop().slice(0, 100),
        },
        'Sign-in email not sent: the address is not a member or invited.'
      );
      return successBody;
    }
    if (!type.isNone(user) && isUserBanned({ user })) {
      logger.debug(
        { event: 'auth_email_send_banned', userId: user.id },
        `Sign-in email not sent: user "${user.id}" is banned.`
      );
      return successBody;
    }
    return undefined;
  };
}

export default createEmailSendGate;
