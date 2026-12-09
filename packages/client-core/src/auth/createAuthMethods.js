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

import { rememberTarget, resolveTarget, stopChain } from '@lowdefy/engine';
import { ConfigError, UserError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

import { createUrl } from '../url.js';
import setLowdefyUser from '../setLowdefyUser.js';

// Accepts only a path-absolute URL from the ?callbackUrl= query. A bare
// startsWith('/') is not enough: "//evil.com" and "/\evil.com" also start with
// "/" but are protocol-relative (browsers normalize the backslash to a slash),
// so a crafted sign-in link would navigate off-site with a fresh session. This
// value is the one target that never reaches BetterAuth on the email, phone and
// passkey paths - it goes straight into window.location.assign - so its
// server-side originCheck / trustedOrigins do not cover it.
function isAppRelativePath(value) {
  return type.isString(value) && /^\/([^/\\]|$)/.test(value);
}

// The action's callbackUrl param wins; otherwise honor the callbackUrl query
// param set by the unauthenticated page redirect, so login returns to the
// page the user asked for; otherwise the app's home page. Only app-relative
// paths are accepted from the query to avoid open redirects. The query fallback
// is exclusive to the primary callbackUrl - a new-user or error destination has
// no equivalent query source, so reading it for them would misroute.
//
// Returns resolveTarget's typed, un-prefixed union (or undefined), never a
// string: the caller navigates it via the router or serializes it for a wire
// hop, and basePath is applied only at those single boundaries.
function resolveCallbackURL({ lowdefy, callbackUrl }) {
  // An explicit refusal to navigate, above the ladder so a bounced sign-in
  // honors it too. Absence means "go home" below, so "stay put" needs its own
  // spelling - a login form in a modal or an embedded panel stays put, and
  // settleSignIn renders the new caller in place.
  if (callbackUrl === false) {
    return undefined;
  }
  // resolveTarget returns undefined for a non-object or empty target, so a bare
  // string (the spelling the schemas wrongly declared before this change, still
  // common in apps) falls through the ladder rather than failing the sign-in.
  const explicit = resolveTarget({ lowdefy, target: callbackUrl, name: 'callbackUrl' });
  if (!type.isNone(explicit)) {
    return explicit;
  }
  const win = lowdefy._internal?.globals?.window;
  const fromQuery = new URLSearchParams(win?.location?.search ?? '').get('callbackUrl');
  // The parser drops tabs and newlines the path test above cannot see, so
  // "/\t/evil.com/x" reads as another host; only a same-origin result counts.
  const parsed = isAppRelativePath(fromQuery) ? new URL(fromQuery, win.location.origin) : null;
  if (parsed !== null && parsed.origin === win.location.origin) {
    // The query value is a finished, basePath-prefixed URL string - both
    // producers bake basePath in (renderPage.js, apiPage.js). This is the one
    // boundary that parses it back to an un-prefixed page target: strip basePath
    // conditionally so router.push does not re-apply it into /app/app/reports.
    const basePath = lowdefy.basePath ?? '';
    const pathname =
      basePath && parsed.pathname.startsWith(basePath)
        ? parsed.pathname.slice(basePath.length)
        : parsed.pathname;
    return { kind: 'page', pathname, query: parsed.search.replace(/^\?/, '') };
  }
  // The bottom rung, below the query so a bounced sign-in still returns to the
  // page the user asked for.
  const home = resolveTarget({ lowdefy, target: { home: true } });
  if (!type.isNone(home)) {
    return home;
  }
  throw new ConfigError(
    'Invalid callbackUrl: no destination resolved. The app has no resolvable home page - set homePageId, give an explicit callbackUrl, or use "callbackUrl: false" to stay on the page.'
  );
}

// callbackUrl: false suppresses Lowdefy's own window.location.assign, so it is
// only honorable where that assign is the value's single consumer. The paths
// that hand callbackURL to BetterAuth make it the destination of a later hop -
// an emailed link, an OAuth return - which cannot be suppressed once the browser
// has left. Both alternatives there are worse than an error: omitting the param
// lands the user on BetterAuth's own "/" fallback, which resolves against the
// auth baseURL and so drops basePath entirely, and silently substituting the
// home default contradicts an explicit instruction.
function assertCallbackUrlNavigable({ callbackUrl, method }) {
  if (callbackUrl === false) {
    throw new ConfigError(
      `Invalid callbackUrl: "false" is not valid for ${method}, which redirects through an external hop. Give a destination.`
    );
  }
}

// Maps the captchaToken action param onto the BetterAuth client's per-call
// fetch options as the x-captcha-response header - the header the captcha
// middleware reads. One helper so no auth method implements its own header
// plumbing; the token never rides in the request body. Tokens are single-use
// and short-lived: a failed submit consumes the token, so retry chains reset
// the Captcha block for a fresh one.
function captchaFetchOptions(captchaToken) {
  if (type.isNone(captchaToken)) {
    return {};
  }
  return { fetchOptions: { headers: { 'x-captcha-response': captchaToken } } };
}

// BetterAuth client calls resolve with { data, error } instead of throwing -
// rethrow so action onError chains fire on failed sign-in attempts.
//
// A 4xx is the auth server rejecting the attempt: a wrong password, an expired
// or already-used link, an invalid code, a stale OAuth authorization query.
// That is an expected outcome of the user's interaction, not a fault in the
// page config, so it is a UserError - the chain's catch actions still run and
// the message still displays, but it logs to the browser console only instead
// of being posted to /api/client-error and logged on the server as an
// ActionError against the action's config location. Anything else (a network
// failure, a 5xx) is thrown plain so the action runner wraps it as an
// ActionError and reports it. The auth server's code and status ride along as
// metaData so page config can branch on them.
async function unwrap(promise) {
  const { data, error } = await promise;
  if (error) {
    const message = error.message ?? error.statusText ?? 'Authentication failed.';
    if (type.isInt(error.status) && error.status >= 400 && error.status < 500) {
      throw new UserError(message, { metaData: { code: error.code, status: error.status } });
    }
    const authError = new Error(message);
    authError.code = error.code;
    authError.status = error.status;
    throw authError;
  }
  return data;
}

// The BetterAuth passkey client runs the WebAuthn ceremony in the browser
// itself, so it rejects with a DOMException when the user dismisses or aborts
// the prompt, the authenticator is already enrolled, or the prompt times out.
// Those are expected outcomes of the user's interaction, not config or system
// faults, so they surface as UserError. Anything else propagates.
const WEB_AUTHN_USER_ERROR_NAMES = new Set([
  'AbortError',
  'InvalidStateError',
  'NotAllowedError',
  'TimeoutError',
]);

async function runWebAuthnCeremony(promise) {
  try {
    return await promise;
  } catch (error) {
    if (WEB_AUTHN_USER_ERROR_NAMES.has(error?.name)) {
      throw new UserError(error.message, { cause: error, metaData: { code: error.name } });
    }
    throw error;
  }
}

function createAuthMethods(lowdefy, auth) {
  const router = lowdefy._internal.router;

  // Every same-origin destination navigates through the router, which applies
  // basePath once through createUrl and hard-reloads (forceReload) so the server
  // re-runs the page auth fork - the new session's roles come from the active
  // member row the client session does not carry, so a soft push would leave it
  // half-applied. An external target leaves the app, so it cannot route through
  // the in-app router. A resolved page target is un-prefixed; the router
  // re-applies basePath, so nothing double-prefixes. A page target that names a
  // page joins the path memory before the push, as a followed link does. The
  // session provider's reloads on a session change are suppressed first: the
  // full load renders the new session anyway, and a reload racing it would
  // land back on the page being left.
  function navigateToTarget(target) {
    if (type.isNone(target)) {
      return;
    }
    auth.suppressSessionReload();
    if (target.kind === 'external') {
      lowdefy._internal.globals.window.location.assign(target.href);
      return;
    }
    rememberTarget({ lowdefy, target });
    router.push({ pathname: target.pathname, query: target.query, forceReload: true });
  }

  // Where a sign-in that minted a session leaves the page. A destination
  // navigates with a full reload, and the reloaded page carries the new caller.
  // With none (callbackUrl: false) the page stays, so nothing brings it the
  // caller - and the next action in the chain may make a stamped request, which
  // the server answers as the new caller. updateSession syncs the page before
  // the sign-in action returns, so the request is answered as the caller the
  // page shows: the session store first, since the page renders no caller for
  // a session the store does not hold yet, then the server-resolved caller.
  // The session exists once the sign-in answered, so a failed sync (a 5xx from
  // /api/user, or a session the server admits no caller for) does not fail the
  // action: the page reloads in place, as a destination would, and the server
  // renders whichever caller it resolves.
  async function settleSignIn(callbackTarget) {
    if (!type.isNone(callbackTarget)) {
      navigateToTarget(callbackTarget);
      return;
    }
    try {
      await updateSession();
    } catch {
      auth.suppressSessionReload();
      lowdefy._internal.globals.window.location.reload();
    }
  }

  // A sign-in made while the page holds a signed OAuth authorization query (an
  // MCP client connecting, say) is answered by the oauth-provider plugin with
  // { redirect: true, url } in place of the session body: the url resumes the
  // authorization, at the consent page or the client's redirect URI. The auth
  // client's built-in redirect fetch plugin is already navigating there as the
  // response lands, so the sign-in must not navigate to its own callback over
  // it - that drops the authorization and the client never connects. This
  // outranks every callbackUrl, an explicit one and false included: the person
  // came to sign in for the authorization, and the app's destination is where
  // they go after a sign-in of their own. The session reloads are suppressed
  // as for any other departure, so none lands back on the page being left.
  function resumesAuthorization(data) {
    if (data?.redirect !== true || !type.isString(data.url)) {
      return false;
    }
    auth.suppressSessionReload();
    return true;
  }

  // The wire form of a target: a string BetterAuth performs a later redirect hop
  // to (an emailed link, an OAuth return). A page target is baked to its
  // basePath-prefixed URL through the single boundary; an external target is
  // already a whole URL. Off-site safety for the resolved URL is BetterAuth's
  // server-side originCheck / trustedOrigins, not here.
  function serializeTarget(target) {
    if (type.isNone(target)) {
      return undefined;
    }
    if (target.kind === 'external') {
      return target.href;
    }
    return createUrl({
      basePath: lowdefy.basePath ?? '',
      pathname: target.pathname,
      query: target.query,
    });
  }

  // The target of an authPages role (verifyEmail, resetPassword), or undefined
  // when the app has not set it.
  function resolveAuthPageTarget(role) {
    const page = auth.authConfig?.authPages?.[role];
    if (!type.isString(page)) {
      return undefined;
    }
    return resolveTarget({ lowdefy, target: { url: page }, name: `authPages.${role}` });
  }

  // Where an emailed verification link lands once BetterAuth has verified the
  // address: the action's own callbackUrl, else the app's authPages.verifyEmail
  // page. BetterAuth appends ?error= to it when the link is invalid or has
  // expired, so that page can say so. Undefined when neither is set, leaving the
  // caller's own destination.
  function resolveVerifyEmailTarget({ callbackUrl }) {
    const explicit = resolveTarget({ lowdefy, target: callbackUrl, name: 'callbackUrl' });
    if (!type.isNone(explicit)) {
      return explicit;
    }
    return resolveAuthPageTarget('verifyEmail');
  }

  // The engine owns the two-factor challenge destination on every sign-in path,
  // so every method that can receive a challenge instead of a session navigates
  // through here. Leaving it to the login page makes correctness opt-in: a page
  // that omits the branch leaves an enrolled user unable to sign in at all and
  // with nothing to show for the click.
  //
  // The destination the user asked for rides along as ?callbackUrl= for the
  // challenge page to spend once the challenge is done - a wire value stapled
  // onto the page's own query rather than replacing it, so an authPages.twoFactor
  // carrying a query of its own keeps it. Only an app-relative (kind:'page')
  // return is stapled, and only onto an in-app (kind:'page') challenge page: the
  // value was validated at the ladder's front door so no open-redirect guard is
  // needed here, but an off-app challenge page must not carry the app's cargo.
  //
  // Returns false rather than throwing when there is no page to navigate to: the
  // build check guarantees authPages.twoFactor exists whenever two-factor is
  // enabled, and a throw here would turn that guarantee into a failed sign-in.
  // The no-window case is legitimate too (server rendering, tests). The caller
  // then falls through to returning the response without navigating.
  function navigateToTwoFactorChallenge({ callbackTarget }) {
    const twoFactorPage = auth.authConfig?.authPages?.twoFactor;
    if (!type.isString(twoFactorPage)) {
      return false;
    }
    const target = resolveTarget({
      lowdefy,
      target: { url: twoFactorPage },
      name: 'authPages.twoFactor',
    });
    const win = lowdefy._internal?.globals?.window;
    if (type.isNone(target) || !win) {
      return false;
    }
    if (target.kind === 'page') {
      const ownQuery = Object.fromEntries(new URLSearchParams(target.query));
      const query =
        callbackTarget?.kind === 'page'
          ? { ...ownQuery, callbackUrl: serializeTarget(callbackTarget) }
          : ownQuery;
      navigateToTarget({ kind: 'page', pathname: target.pathname, query });
      return true;
    }
    navigateToTarget(target);
    return true;
  }

  // login and logout are Lowdefy functions that handle action params;
  // the auth object provides the BetterAuth client methods.
  async function login({
    callbackUrl,
    captchaToken,
    email,
    errorCallbackUrl,
    magicLink,
    newUserCallbackUrl,
    password,
    phoneNumber,
    providerId,
    ...rest
  } = {}) {
    const callbackTarget = resolveCallbackURL({ lowdefy, callbackUrl });
    // The wire form for the routes that hand the destination to BetterAuth for a
    // later redirect hop; the direct-navigation routes use callbackTarget.
    const callbackURL = serializeTarget(callbackTarget);
    const captchaOptions = captchaFetchOptions(captchaToken);
    const providers = auth.authConfig?.providers ?? [];

    // The magic-link and social/OAuth routes accept these two extra callbacks;
    // resolve each as a structured target, serialize to the wire string, and
    // forward only the ones the app supplied, so BetterAuth's own
    // default-to-callbackURL stands otherwise.
    const routingCallbacks = {};
    const newUserCallbackURL = serializeTarget(
      resolveTarget({ lowdefy, target: newUserCallbackUrl, name: 'newUserCallbackUrl' })
    );
    if (!type.isNone(newUserCallbackURL)) {
      routingCallbacks.newUserCallbackURL = newUserCallbackURL;
    }
    const errorCallbackURL = serializeTarget(
      resolveTarget({ lowdefy, target: errorCallbackUrl, name: 'errorCallbackUrl' })
    );
    if (!type.isNone(errorCallbackURL)) {
      routingCallbacks.errorCallbackURL = errorCallbackURL;
    } else {
      // No caller-supplied error destination: default to the app's declared
      // auth-error page (authPages.error), serialized through the same single
      // boundary so an app-relative page gains basePath and an absolute
      // authPages.error passes through untouched. So a failed magic-link verify
      // lands there with ?error= intact instead of on the success page. Mirrors
      // the server-side onAPIError.errorURL default on the one path that default
      // cannot structurally reach. Omitted when authPages.error is unset,
      // letting BetterAuth's fallback stand.
      const errorPage = auth.authConfig?.authPages?.error;
      if (type.isString(errorPage)) {
        routingCallbacks.errorCallbackURL = serializeTarget(
          resolveTarget({ lowdefy, target: { url: errorPage }, name: 'errorCallbackUrl' })
        );
      }
    }

    if (
      type.isNone(providerId) &&
      type.isNone(email) &&
      type.isNone(phoneNumber) &&
      providers.length === 1
    ) {
      providerId = providers[0].id;
    }

    if (!type.isNone(providerId)) {
      assertCallbackUrlNavigable({ callbackUrl, method: 'Login with a provider' });
      const provider = providers.find((configured) => configured.id === providerId);
      if (type.isNone(provider)) {
        throw new ConfigError(`Login provider "${providerId}" is not a configured auth provider.`);
      }
      // BetterAuth registers a GenericOAuth provider as a social provider keyed
      // by its providerId, the Lowdefy provider id; built-in ones are keyed by
      // their lowercase type.
      const socialProvider =
        provider.type === 'GenericOAuth' ? provider.id : provider.type.toLowerCase();
      const data = await unwrap(
        auth.signInSocial({
          provider: socialProvider,
          callbackURL,
          ...routingCallbacks,
          ...rest,
          ...captchaOptions,
        })
      );
      // An idToken passed through rest signs in within this request, so a
      // 2FA-enrolled user gets the challenge here, as on the password paths.
      if (data?.twoFactorRedirect) {
        return navigateToTwoFactorChallenge({ callbackTarget }) ? stopChain(data) : data;
      }
      // The redirect branch leaves navigation to BetterAuth's redirect to the
      // IdP; a completed id token sign-in answers redirect: false with no url,
      // so navigate to the callback as the password paths do.
      const win = lowdefy._internal?.globals?.window;
      if (data?.redirect === false && win) {
        await settleSignIn(callbackTarget);
      }
      return data;
    }
    if (magicLink === true) {
      assertCallbackUrlNavigable({ callbackUrl, method: 'Login with magicLink' });
      if (!type.isString(email)) {
        throw new Error('Login with magicLink requires an "email" param.');
      }
      return unwrap(
        auth.signInMagicLink({
          email,
          callbackURL,
          ...routingCallbacks,
          ...rest,
          ...captchaOptions,
        })
      );
    }
    if (!type.isNone(phoneNumber)) {
      if (!type.isString(password)) {
        throw new Error('Login with phoneNumber requires a "password" param.');
      }
      const data = await unwrap(
        auth.signInPhoneNumber({ phoneNumber, password, ...rest, ...captchaOptions })
      );
      if (data?.twoFactorRedirect) {
        return navigateToTwoFactorChallenge({ callbackTarget }) ? stopChain(data) : data;
      }
      if (resumesAuthorization(data)) {
        return data;
      }
      const win = lowdefy._internal?.globals?.window;
      if (win) {
        await settleSignIn(callbackTarget);
      }
      return data;
    }
    if (!type.isNone(email) || !type.isNone(password)) {
      const data = await unwrap(auth.signInEmail({ email, password, ...rest, ...captchaOptions }));
      // A 2FA-enrolled user gets a challenge, not a session - navigate to
      // authPages.twoFactor instead of the callback URL, where TwoFactorVerify
      // completes the session. The response still carries twoFactorRedirect and
      // twoFactorMethods for an app that wants to read them, but the routing is
      // not the app's job.
      //
      // The chain ends here: without that, the step the app put after Login
      // races the challenge page load and re-renders the app with no session.
      // When there was nothing to navigate to the chain continues as before, so
      // a chain is never stranded by a navigation that did not happen.
      if (data?.twoFactorRedirect) {
        return navigateToTwoFactorChallenge({ callbackTarget }) ? stopChain(data) : data;
      }
      if (resumesAuthorization(data)) {
        return data;
      }
      const win = lowdefy._internal?.globals?.window;
      if (win) {
        await settleSignIn(callbackTarget);
      }
      return data;
    }
    throw new Error(
      'Login requires a "providerId", "email" and "password", "phoneNumber" and "password", or "magicLink: true" param.'
    );
  }

  // Creates an email/password account (BetterAuth's one signup endpoint).
  // Social, magic-link and passkey have no separate signup - the account is
  // created on first sign-in via login - so SignUp is email/password only.
  async function signUp({ callbackUrl, captchaToken, email, name, password, ...rest } = {}) {
    // signUp is the case where the two consumers diverge: Lowdefy navigates on
    // the session-bearing success, and BetterAuth puts the callbackURL in the
    // verification email. An explicit callbackUrl serves both, so it cannot be
    // suppressed for one of them alone. Without one, Lowdefy navigates down the
    // callback ladder and the email lands on authPages.verifyEmail.
    assertCallbackUrlNavigable({ callbackUrl, method: 'SignUp' });
    const callbackTarget = resolveCallbackURL({ lowdefy, callbackUrl });
    const verifyEmailTarget = resolveVerifyEmailTarget({ callbackUrl }) ?? callbackTarget;
    const data = await unwrap(
      auth.signUpEmail({
        email,
        password,
        name,
        callbackURL: serializeTarget(verifyEmailTarget),
        ...rest,
        ...captchaFetchOptions(captchaToken),
      })
    );
    if (resumesAuthorization(data)) {
      return data;
    }
    // With requireEmailVerification the response carries no session - do not
    // navigate; the page shows a "verify your email" message instead.
    const win = lowdefy._internal?.globals?.window;
    if (data?.token && win) {
      await settleSignIn(callbackTarget);
    }
    return data;
  }

  // Deliberately the one method outside resolveCallbackURL's ladder: it reads
  // neither the ?callbackUrl= query nor the home default. With no callback the
  // session provider's post-sign-out reload takes over and the server re-applies
  // the page auth fork, which is the right landing for a sign-out - sending a
  // signed-out user to the home page could land them on a page they may no
  // longer see.
  async function logout({ callbackUrl } = {}) {
    const callbackTarget = resolveTarget({ lowdefy, target: callbackUrl });
    const win = lowdefy._internal?.globals?.window;
    const willNavigate = Boolean(callbackTarget && win);
    if (willNavigate && auth.suppressSessionReload) {
      // The sign-out reload in the session provider would race the callback
      // navigation - suppress it for this sign-out.
      auth.suppressSessionReload();
    }
    const data = await unwrap(auth.signOut());
    // The next person on this browser must not read the signed-out person's data. Clearing
    // before the navigation or the session provider's reload keeps it from any later page.
    lowdefy._internal.storage.clearUserStorage({ keepUserId: null });
    // A bearer host holds the session token itself; the server ended the session, so the
    // token goes too, and the host's store hears of the sign-out through clear.
    const { host } = lowdefy._internal;
    if (host.authTransport === 'bearer') {
      await host.tokenStore.clear();
    }
    if (willNavigate) {
      navigateToTarget(callbackTarget);
    }
    return data;
  }

  // Switches the session's active organization - the session-scoped org
  // switch. Roles and attributes resolve from the new active member row
  // server-side; chain UpdateSession after to re-sync the client.
  async function setActiveOrganization({ organizationId, organizationSlug } = {}) {
    if (type.isNone(organizationId) && type.isNone(organizationSlug)) {
      throw new Error(
        'SetActiveOrganization requires an "organizationId" or "organizationSlug" param.'
      );
    }
    return unwrap(auth.setActiveOrganization({ organizationId, organizationSlug }));
  }

  // Refreshes the BetterAuth client session store through an awaited
  // store refetch, bypassing the cookie cache (a live re-resolve) so role,
  // attribute or session changes surface immediately instead of after
  // cookieCache.maxAge. The store holds a fresh session user before this
  // resolves. Roles and merged attributes come from the server-resolved
  // caller - the active member row read the base session does not carry.
  async function updateSession() {
    const session = await unwrap(auth.refreshSession({ disableCookieCache: true }));
    const { user } = await auth.getResolvedUser();
    if (session && type.isNone(user)) {
      // A session with no resolved caller is the admission wall rejecting a
      // real session, not a logout - surface it instead of nulling the caller.
      throw new Error('UpdateSession failed: a session is active but the server resolved no user.');
    }
    if (auth.updateResolvedUser) {
      auth.updateResolvedUser(user ?? null);
    }
    setLowdefyUser({ lowdefy, user });
  }

  // Accepts an organization invitation. BetterAuth's endpoint enforces the
  // session-email to invitation-email match - no re-check here.
  async function acceptInvitation({ invitationId } = {}) {
    if (!type.isString(invitationId)) {
      throw new Error('AcceptInvitation requires an "invitationId" param.');
    }
    return unwrap(auth.acceptInvitation({ invitationId }));
  }

  // Removes the caller's own membership from the active organization.
  // BetterAuth's leave endpoint requires an explicit organizationId, so it
  // is resolved from the session's active organization - the action can
  // only ever leave the org the caller is acting in. Authorization is
  // BetterAuth's own per-org access control, enforced server-side against
  // the caller's member role in the active organization.
  async function leaveOrganization() {
    const session = await unwrap(auth.getSession());
    const organizationId = session?.session?.activeOrganizationId;
    if (type.isNone(organizationId)) {
      throw new UserError('LeaveOrganization requires an active organization on the session.');
    }
    return unwrap(auth.leaveOrganization({ organizationId }));
  }

  // The signed-in user's own memberships from BetterAuth's org plugin -
  // keyed on the consent session alone, not the active organization, so a
  // consent page can list every workspace the caller may connect. Returns
  // the array of organization rows ({ id, name, slug, ... }). Under the
  // pinned org policy the /organization/list route is disabled server-side
  // and this rejects.
  async function listOrganizations() {
    return unwrap(auth.listOrganizations());
  }

  // Approves or denies the pending OAuth authorization request. The
  // oauth-provider plugin redirected here with the signed authorization
  // query in the page URL; none of it is posted back through params - the
  // auth client's oauth-provider fetch plugin stamps it onto the request
  // body as oauth_query from window.location.search, and the server trusts
  // it only after verifying its signature. The consenting identity rides the
  // session cookie. So the call must run while the page still holds the
  // query it arrived with. Optional scope / claims params narrow the grant
  // to a subset of what was requested; omitted, everything requested is
  // granted. Resolves with { redirect: true, url } - url is the OAuth
  // client's redirect URI, carrying an authorization code on accept and
  // error=access_denied on deny. The auth client's built-in redirect fetch
  // plugin navigates the browser there as the response lands; the url is
  // still returned so page config owns any navigation it wants to do
  // instead.
  async function oauth2Consent({ accept, ...params } = {}) {
    if (!type.isBoolean(accept)) {
      throw new Error('OAuthConsent requires a boolean "accept" param.');
    }
    return unwrap(auth.oauth2Consent({ accept, ...params }));
  }

  // Resumes the pending authorization after the post-login organization
  // choice. Same contract as oauth2Consent: the signed query rides from
  // window.location.search via the auth client's oauth-provider fetch plugin,
  // and the session cookie carries the identity - so the page must call this
  // before navigating, after SetActiveOrganization has recorded the chosen
  // organization on the session. Resolves with { redirect: true, url } - the
  // consent page, or the OAuth client's redirect URI when consent for that
  // organization already stands.
  async function oauth2Continue() {
    return unwrap(auth.oauth2Continue({ postLogin: true }));
  }

  async function changePassword({ currentPassword, newPassword, revokeOtherSessions } = {}) {
    if (!type.isString(currentPassword) || !type.isString(newPassword)) {
      throw new Error('ChangePassword requires "currentPassword" and "newPassword" params.');
    }
    return unwrap(auth.changePassword({ currentPassword, newPassword, revokeOtherSessions }));
  }

  async function passkeyDelete({ passkeyId } = {}) {
    if (!type.isString(passkeyId)) {
      throw new Error('PasskeyDelete requires a "passkeyId" param.');
    }
    return unwrap(auth.deletePasskey({ id: passkeyId }));
  }

  // Renames a passkey. The action param passkeyId maps onto BetterAuth's id,
  // matching passkeyDelete. Ownership is enforced server-side, so a caller can
  // only rename their own passkey.
  async function passkeyUpdate({ name, passkeyId } = {}) {
    if (!type.isString(passkeyId)) {
      throw new Error('PasskeyUpdate requires a "passkeyId" param.');
    }
    if (!type.isString(name)) {
      throw new Error('PasskeyUpdate requires a "name" param.');
    }
    return unwrap(auth.updatePasskey({ id: passkeyId, name }));
  }

  // The BetterAuth client method runs the whole WebAuthn browser ceremony
  // itself - it fetches the registration options, prompts the authenticator
  // and verifies the result - so the ceremony runs inside the action.
  async function passkeyRegister(params = {}) {
    return runWebAuthnCeremony(unwrap(auth.addPasskey(params)));
  }

  // Passkey sign-in: the BetterAuth client method runs the whole WebAuthn
  // assertion ceremony itself (options fetch, navigator.credentials.get(),
  // verification), so the ceremony runs inside the action. verify-authentication
  // creates the session, so on success navigate to callbackUrl like login's
  // email path. A successful assertion is terminal - passkey never returns a
  // two-factor challenge - so there is no twoFactorRedirect branch.
  async function passkeySignIn({ callbackUrl } = {}) {
    const callbackTarget = resolveCallbackURL({ lowdefy, callbackUrl });
    const data = await runWebAuthnCeremony(unwrap(auth.signInPasskey()));
    if (resumesAuthorization(data)) {
      return data;
    }
    const win = lowdefy._internal?.globals?.window;
    if (win) {
      await settleSignIn(callbackTarget);
    }
    return data;
  }

  // Dispatches by parameter, matching login: a phoneNumber param requests the
  // reset code over SMS (the "phone.passwordReset.send" hook), otherwise
  // email carries the reset link. BetterAuth sends that link to redirectTo
  // with ?token= (or ?error=INVALID_TOKEN) appended, and without one the link
  // fails, so it defaults to the app's authPages.resetPassword page.
  async function requestPasswordReset({
    captchaToken,
    email,
    phoneNumber,
    redirectTo,
    ...rest
  } = {}) {
    const captchaOptions = captchaFetchOptions(captchaToken);
    if (type.isString(phoneNumber)) {
      return unwrap(
        auth.phoneNumberRequestPasswordReset({ phoneNumber, ...rest, ...captchaOptions })
      );
    }
    if (!type.isString(email)) {
      throw new Error('RequestPasswordReset requires an "email" or "phoneNumber" param.');
    }
    return unwrap(
      auth.requestPasswordReset({
        email,
        redirectTo: redirectTo ?? serializeTarget(resolveAuthPageTarget('resetPassword')),
        ...rest,
        ...captchaOptions,
      })
    );
  }

  // Dispatches by parameter: a phoneNumber param resets with the SMS otp,
  // otherwise token carries the emailed reset link's token.
  async function resetPassword({ newPassword, otp, phoneNumber, token, ...rest } = {}) {
    if (!type.isString(newPassword)) {
      throw new Error('ResetPassword requires a "newPassword" param.');
    }
    if (type.isString(phoneNumber)) {
      if (!type.isString(otp)) {
        throw new Error('ResetPassword with phoneNumber requires an "otp" param.');
      }
      return unwrap(auth.phoneNumberResetPassword({ phoneNumber, otp, newPassword, ...rest }));
    }
    return unwrap(auth.resetPassword({ newPassword, token, ...rest }));
  }

  // Revokes every session except the current one - the only session revoke
  // exposed to config; per-session revoke would put session tokens in
  // config reach.
  async function revokeOtherSessions() {
    return unwrap(auth.revokeOtherSessions());
  }

  // Resends the verification email for an unverified account - an unverified
  // user holds no session, so this is a public call. The callbackUrl is
  // where the emailed verification link lands after verifying, matching the
  // signUp param of the same name, and authPages.verifyEmail without one.
  async function sendVerificationEmail({ callbackUrl, captchaToken, email, ...rest } = {}) {
    if (!type.isString(email)) {
      throw new Error('SendVerificationEmail requires an "email" param.');
    }
    assertCallbackUrlNavigable({ callbackUrl, method: 'SendVerificationEmail' });
    const verifyEmailTarget =
      resolveVerifyEmailTarget({ callbackUrl }) ?? resolveCallbackURL({ lowdefy, callbackUrl });
    return unwrap(
      auth.sendVerificationEmail({
        email,
        callbackURL: serializeTarget(verifyEmailTarget),
        ...rest,
        ...captchaFetchOptions(captchaToken),
      })
    );
  }

  // Sends a one-time sign-in code to the email address. The code-only entry
  // point; when magicLink is also enabled the Login action with magicLink: true
  // sends the link email that already carries the code, so an app offering both
  // needs only the one send.
  async function emailOtpSend({ captchaToken, email, ...rest } = {}) {
    if (!type.isString(email)) {
      throw new Error('EmailOtpSend requires an "email" param.');
    }
    // Only the sign-in code is wired server-side - the other OTP types
    // BetterAuth can mint have no email flow behind them - so the type is not
    // an app-facing parameter.
    return unwrap(
      auth.emailOtpSend({ email, type: 'sign-in', ...rest, ...captchaFetchOptions(captchaToken) })
    );
  }

  // The code sign-in: on success BetterAuth sets the session cookie (creating
  // the user on first sign-in unless disableSignUp), and the browser navigates
  // on the resolved callbackURL like every other method that mints a session.
  async function emailOtpVerify({ callbackUrl, email, otp, ...rest } = {}) {
    if (!type.isString(email) || !type.isString(otp)) {
      throw new Error('EmailOtpVerify requires "email" and "otp" params.');
    }
    // Resolved before the call, as login and phoneNumberVerify do, so a
    // misconfigured destination throws before the code is consumed rather than
    // after. No assertCallbackUrlNavigable: this is a JSON sign-in with no
    // redirect hop, so the resolved value's single consumer is the navigation
    // below and callbackUrl: false is honourable.
    const callbackTarget = resolveCallbackURL({ lowdefy, callbackUrl });
    const data = await unwrap(auth.emailOtpVerify({ email, otp, ...rest }));
    // An enrolled user signing in with a code gets a challenge instead of a
    // session, in the same JSON shape the password paths return, so the
    // navigation is the one Login performs. The halt keeps the app's remaining
    // steps from re-rendering with no session while the challenge page load is
    // still in flight.
    if (data?.twoFactorRedirect) {
      return navigateToTwoFactorChallenge({ callbackTarget }) ? stopChain(data) : data;
    }
    if (resumesAuthorization(data)) {
      return data;
    }
    const win = lowdefy._internal?.globals?.window;
    if (data?.token && win) {
      await settleSignIn(callbackTarget);
    }
    return data;
  }

  // Sends a sign-in/verification OTP over SMS through the app's
  // "phone.otp.send" hook binding.
  async function phoneNumberSendOtp({ captchaToken, phoneNumber, ...rest } = {}) {
    if (!type.isString(phoneNumber)) {
      throw new Error('PhoneNumberSendOtp requires a "phoneNumber" param.');
    }
    return unwrap(
      auth.phoneNumberSendOtp({ phoneNumber, ...rest, ...captchaFetchOptions(captchaToken) })
    );
  }

  // The OTP sign-in: on success BetterAuth sets the session cookie (and
  // creates the account under signUpOnVerification), and the browser navigates
  // on the resolved callbackURL like every other method that mints a session.
  async function phoneNumberVerify({ callbackUrl, code, phoneNumber, ...rest } = {}) {
    if (!type.isString(phoneNumber) || !type.isString(code)) {
      throw new Error('PhoneNumberVerify requires "phoneNumber" and "code" params.');
    }
    // Resolved before the call, as login and signUp do, so a misconfigured
    // destination throws before the OTP is consumed rather than after. No
    // assertCallbackUrlNavigable: the resolved value has one consumer, the assign
    // below, so callbackUrl: false is honorable here.
    const callbackTarget = resolveCallbackURL({ lowdefy, callbackUrl });
    const data = await unwrap(auth.phoneNumberVerify({ phoneNumber, code, ...rest }));
    // An enrolled user verifying by SMS gets a challenge instead of a session, in
    // the same JSON shape the password paths return, so the navigation is the one
    // Login performs and the destination rides along identically.
    //
    // The halt keeps the app's remaining steps from re-rendering with no session
    // while the challenge page load is still in flight.
    if (data?.twoFactorRedirect) {
      return navigateToTwoFactorChallenge({ callbackTarget }) ? stopChain(data) : data;
    }
    // The two modes that mint no usable arrival stay put: disableSession returns
    // token: null, and updatePhoneNumber is a signed-in user confirming a new
    // number - it returns their existing session token, so a token check alone
    // would yank them out of what is usually a modal. The discriminator has to
    // come from the request, and updatePhoneNumber is still in rest because
    // BetterAuth needs it.
    if (resumesAuthorization(data)) {
      return data;
    }
    const win = lowdefy._internal?.globals?.window;
    if (data?.token && rest.updatePhoneNumber !== true && win) {
      await settleSignIn(callbackTarget);
    }
    return data;
  }

  // The landing-page half of the magic-link flow. BetterAuth's verify endpoint
  // consumes the token atomically on its first GET, and corporate mail security
  // (Defender Safe Links, Proofpoint URL Defense, Mimecast) GETs every link in a
  // delivered message - so when the email points at verify directly, the scanner
  // spends the token and the person lands on INVALID_TOKEN. With
  // authPages.magicLink set, the engine points the email at a Lowdefy page
  // instead, which is inert to a fetch, and this method walks to verify on a real
  // click.
  //
  // No BetterAuth client call: verify answers with a Set-Cookie and its own
  // redirect, which only a whole-document navigation can follow. That is also why
  // the chain stops here, like every other navigating method - a step after it
  // would race the page being replaced.
  //
  // The engine wrote the verify URL's whole query into the landing URL's
  // fragment, so the token and the three destinations are already on this page.
  // A link emailed before the fragment carried them has them in the page query
  // instead, so each falls back to that. The params exist to override them, and
  // errorCallbackURL falls back once more to the app's authPages.error,
  // mirroring the default Login applies when it asks for the link.
  //
  // The token travels in a form post, never in a URL: a browser sends no
  // fragment, and the server turns the post into BetterAuth's verify request
  // (handleAuthRequest), so no request log or Referer header holds the token.
  // The token is cleared from the URL first, so it stays out of browser history.
  //
  // Clearing it means a second run cannot read it from the URL again, so the
  // first run keeps what the link carried (magicLinkParams). A second click
  // while the post is in flight sends nothing (magicLinkPosted): a second post
  // would abort the first navigation after the server may already have spent
  // the token, and the person would land on INVALID_TOKEN although signed in.
  // A page the browser restores from its back-forward cache can post again,
  // and the server answers that post as it answers any spent token.
  let magicLinkParams = null;
  let magicLinkPosted = false;

  // A URL that carries a token is a new link, so it replaces what an earlier
  // run kept; a URL without one is this page after a run cleared it.
  function readMagicLinkParams(win) {
    const fragment = new URLSearchParams(win.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(win.location.search);
    if (magicLinkParams === null || fragment.has('token') || query.has('token')) {
      magicLinkParams = { fragment, query };
    }
    return magicLinkParams;
  }

  function magicLinkVerify({ callbackUrl, errorCallbackUrl, newUserCallbackUrl, token } = {}) {
    const { globals } = lowdefy._internal;
    const win = globals.window;
    const doc = globals.document;
    // The mobile shell signs in through the web sign-in page in a system sheet,
    // where this runs in a browser. Its own screens have no history to clear
    // and no form to post.
    if (type.isNone(win.history) || type.isNone(doc?.createElement)) {
      throw new Error(
        'MagicLinkVerify runs only in a web browser. In the mobile app, sign-in goes through the sign-in sheet.'
      );
    }
    // BetterAuth's mount, which AuthConfigured gives the client as
    // `${basePath}/api/auth`.
    const url = `${lowdefy.basePath ?? ''}/api/auth/magic-link/verify`;
    if (magicLinkPosted) {
      return stopChain({ url });
    }
    const { fragment: linkFragment, query: linkQuery } = readMagicLinkParams(win);
    function readLinkParam(key) {
      return linkFragment.get(key) ?? linkQuery.get(key);
    }
    const verifyToken = type.isString(token) ? token : readLinkParam('token');
    if (!type.isString(verifyToken) || verifyToken === '') {
      throw new Error(
        'MagicLinkVerify requires a "token" param, or a "token" in the URL fragment of the landing page the sign-in email links to.'
      );
    }
    // Every destination here is spent by BetterAuth as a later redirect hop, so
    // "stay put" cannot be honored - the browser has already left.
    assertCallbackUrlNavigable({ callbackUrl, method: 'MagicLinkVerify' });

    const fields = new URLSearchParams({ token: verifyToken });
    const params = {
      callbackURL: callbackUrl,
      newUserCallbackURL: newUserCallbackUrl,
      errorCallbackURL: errorCallbackUrl,
    };
    Object.entries(params).forEach(([key, param]) => {
      const explicit = serializeTarget(resolveTarget({ lowdefy, target: param, name: key }));
      const resolved = type.isNone(explicit) ? readLinkParam(key) : explicit;
      if (!type.isNone(resolved)) {
        fields.set(key, resolved);
      }
    });
    if (!fields.has('errorCallbackURL')) {
      const errorPage = auth.authConfig?.authPages?.error;
      const errorTarget = type.isString(errorPage)
        ? serializeTarget(
            resolveTarget({ lowdefy, target: { url: errorPage }, name: 'errorCallbackUrl' })
          )
        : undefined;
      if (!type.isNone(errorTarget)) {
        fields.set('errorCallbackURL', errorTarget);
      }
    }

    // A link in the older ?token= form carries the token in the query, so it
    // is dropped there too, which also keeps it out of the post's Referer. A
    // copy is edited, so a later run still finds the token in what was kept.
    const keptQuery = new URLSearchParams(linkQuery);
    keptQuery.delete('token');
    const search = keptQuery.toString();
    win.history.replaceState(
      win.history.state,
      '',
      `${win.location.pathname}${search === '' ? '' : `?${search}`}`
    );

    const form = doc.createElement('form');
    form.method = 'POST';
    form.action = url;
    fields.forEach((value, name) => {
      const input = doc.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = value;
      form.appendChild(input);
    });
    doc.body.appendChild(form);
    magicLinkPosted = true;
    // A page restored from the back-forward cache keeps this closure, so the
    // button works again there instead of doing nothing.
    win.addEventListener(
      'pageshow',
      (event) => {
        if (event.persisted) {
          magicLinkPosted = false;
        }
      },
      { once: true }
    );
    form.submit();
    return stopChain({ url });
  }

  async function twoFactorDisable({ password, ...rest } = {}) {
    if (!type.isString(password)) {
      throw new Error('TwoFactorDisable requires a "password" param.');
    }
    return unwrap(auth.twoFactorDisable({ password, ...rest }));
  }

  // Returns the totpURI and backup codes the page must render once - the
  // action response is the only carrier (readable via _actions in the same
  // event chain); no side-channel state.
  async function twoFactorEnable({ password, ...rest } = {}) {
    if (!type.isString(password)) {
      throw new Error('TwoFactorEnable requires a "password" param.');
    }
    return unwrap(auth.twoFactorEnable({ password, ...rest }));
  }

  // Rotates recovery codes only - the TOTP secret, the verified flag and
  // user.twoFactorEnabled are untouched. Returns the new backup codes the page
  // must render once (readable via _actions in the same event chain); no
  // side-channel state.
  async function twoFactorGenerateBackupCodes({ password, ...rest } = {}) {
    if (!type.isString(password)) {
      throw new Error('TwoFactorGenerateBackupCodes requires a "password" param.');
    }
    return unwrap(auth.twoFactorGenerateBackupCodes({ password, ...rest }));
  }

  // Serves both enrolment confirmation and the sign-in challenge, dispatching
  // by parameter (matching login): a backupCode param verifies a backup code,
  // otherwise code verifies TOTP.
  //
  // The engine owns both ends of the challenge hop, not only arrival: every
  // sign-in path navigates to authPages.twoFactor carrying ?callbackUrl=, and
  // this is where that value is spent. Leaving the last hop to the challenge
  // page is the same opt-in correctness the arrival navigation exists to avoid,
  // and the rung is awkward to consume from config besides - it already carries
  // basePath, so a Link's pageId double-prefixes it under a subpath. With the
  // engine finishing the hop, no app config reads the parameter at all.
  //
  // No stopChain: this navigation is the end of the flow rather than a departure
  // mid-chain, so an app may legitimately have a step after it.
  async function twoFactorVerify({ backupCode, callbackUrl, code, trustDevice, ...rest } = {}) {
    if (!type.isString(backupCode) && !type.isString(code)) {
      throw new Error('TwoFactorVerify requires a "code" or "backupCode" param.');
    }
    const callbackTarget = resolveCallbackURL({ lowdefy, callbackUrl });
    const data = await unwrap(
      type.isString(backupCode)
        ? auth.twoFactorVerifyBackupCode({ code: backupCode, trustDevice, ...rest })
        : auth.twoFactorVerifyTotp({ code, trustDevice, ...rest })
    );
    // A token is the whole guard here, unlike phoneNumberVerify's: verify has no
    // session-less mode, so a successful challenge always mints one and a failed
    // one throws to the action's catch.
    if (resumesAuthorization(data)) {
      return data;
    }
    const win = lowdefy._internal?.globals?.window;
    if (data?.token && win) {
      await settleSignIn(callbackTarget);
    }
    return data;
  }

  return {
    acceptInvitation,
    changePassword,
    emailOtpSend,
    emailOtpVerify,
    leaveOrganization,
    listOrganizations,
    login,
    logout,
    magicLinkVerify,
    oauth2Consent,
    oauth2Continue,
    passkeyDelete,
    passkeyRegister,
    passkeySignIn,
    passkeyUpdate,
    phoneNumberSendOtp,
    phoneNumberVerify,
    requestPasswordReset,
    resetPassword,
    revokeOtherSessions,
    sendVerificationEmail,
    setActiveOrganization,
    signUp,
    twoFactorDisable,
    twoFactorEnable,
    twoFactorGenerateBackupCodes,
    twoFactorVerify,
    updateSession,
  };
}

export default createAuthMethods;
