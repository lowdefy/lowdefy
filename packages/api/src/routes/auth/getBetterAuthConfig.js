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

import { randomUUID } from 'node:crypto';

import {
  customSession,
  emailOTP,
  genericOAuth,
  jwt,
  magicLink,
  twoFactor,
} from 'better-auth/plugins';
import { cimd } from '@better-auth/cimd';
import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import { oauthProvider } from '@better-auth/oauth-provider';
import { passkey } from '@better-auth/passkey';
import { ServerParser } from '@lowdefy/operators';
import { _app, _secret } from '@lowdefy/operators-js/operators/server';
import { type } from '@lowdefy/helpers';
import { ConfigError, LowdefyInternalError } from '@lowdefy/errors';

import getCanonicalUrl from '../../context/getCanonicalUrl.js';
import buildAdminPlugin from './buildAdminPlugin.js';
import buildBearerPlugin from './mobile/buildBearerPlugin.js';
import buildCaptchaPlugin from './buildCaptchaPlugin.js';
import buildMcpTokenPlugin from './buildMcpTokenPlugin.js';
import buildOneTimeTokenPlugin from './mobile/buildOneTimeTokenPlugin.js';
import buildHooks from './hooks/buildHooks.js';
import buildOrganizationPlugin from './organizations/buildOrganizationPlugin.js';
import buildOauthPostLogin from './buildOauthPostLogin.js';
import buildPhoneNumberPlugin from './buildPhoneNumberPlugin.js';
import buildProviders from './buildProviders.js';
import buildViewSessionGatePlugin from './view/buildViewSessionGatePlugin.js';
import buildRequestHooks from './requestHooks/buildRequestHooks.js';
import createAuthLogger from './createAuthLogger.js';
import createMcpAccessTokenClaims from './createMcpAccessTokenClaims.js';
import createOnAPIError from './createOnAPIError.js';
import createSendEmail from './createSendEmail.js';
import detachFromRequest from './detachFromRequest.js';
import { CLIENT_ADDRESS_HEADER } from './handleAuthRequest.js';
import modelNames from './modelNames.js';
import renderAuthEmail from '../../email/renderAuthEmail.js';
import resolveCookiePrefix from './resolveCookiePrefix.js';
import runReportingFaults from './runReportingFaults.js';
import sanitizeSessionResponse from './sanitizeSessionResponse.js';

// Decision 4: under the "pinned" org policy, disable every mounted
// /organization/* HTTP path EXCEPT /organization/accept-invitation (the
// invitation flow depends on it and BetterAuth gates it itself). /organization/create
// is already off via allowUserToCreateOrganization:false. The audited admin steps
// bypass the router (callPluginEndpoint), so disabling these closes client HTTP
// access without breaking them. Set on the top-level `options.disabledPaths` (a
// BetterAuth CORE option, not an org-plugin option): the router's onRequest matches
// exactly via disabledPaths.includes(normalizedPath), with basePath/`/api/auth`
// stripped first, so entries must be the exact basePath-stripped `/organization/<segment>`.
// Verified against the mounted surface of better-auth@1.7.30. Team (`*-team*`) and
// dynamic-access-control role (`*-role`) endpoints are conditional on
// teams.enabled / dynamicAccessControl.enabled - neither is set by
// buildOrganizationPlugin, so they are not mounted and are not listed here.
const ORG_CLIENT_PATHS_DISABLED_WHEN_PINNED = [
  // Mutations
  '/organization/set-active',
  '/organization/update',
  '/organization/delete',
  '/organization/leave',
  '/organization/update-member-role',
  '/organization/remove-member',
  '/organization/invite-member',
  '/organization/cancel-invitation',
  // Reads
  '/organization/list-members',
  '/organization/get-active-member',
  '/organization/get-active-member-role',
  '/organization/get-full-organization',
  '/organization/get-organization',
  '/organization/list',
  '/organization/get-invitation',
  '/organization/list-invitations',
  '/organization/list-user-invitations',
  '/organization/check-slug',
  '/organization/reject-invitation',
  '/organization/has-permission',
];

// The admin plugin's entire mounted HTTP surface is disabled under both org
// policies. Its checks read the deployment-wide user.role, which nothing in
// Lowdefy writes, so no browser caller could pass one anyway - this is defence
// in depth against a future writer, not the load-bearing guard.
// Disabling costs the admin steps nothing: getPluginEndpoint reaches
// plugin.endpoints[key] directly, so their calls never travel through the
// router that consults disabledPaths.
// Enumerated from the endpoints better-auth@1.7.30's admin plugin mounts. Every
// path is listed literally - the router matches exactly (see the note on
// ORG_CLIENT_PATHS_DISABLED_WHEN_PINNED above), so a prefix or wildcard entry
// would disable nothing.
const ADMIN_PATHS_DISABLED = [
  '/admin/set-role',
  '/admin/get-user',
  '/admin/create-user',
  '/admin/update-user',
  '/admin/list-users',
  '/admin/list-user-sessions',
  '/admin/unban-user',
  '/admin/ban-user',
  '/admin/impersonate-user',
  '/admin/stop-impersonating',
  '/admin/revoke-user-session',
  '/admin/revoke-user-sessions',
  '/admin/remove-user',
  '/admin/set-user-password',
  '/admin/has-permission',
];

// Assembles the BetterAuthOptions object from the auth.json build artifact.
// Build has validated the config and written all defaults, so this function
// resolves the _secret operators and maps the Lowdefy surface onto
// BetterAuth's options - no fallback defaults here.
// createSystemContext builds a fresh off-request context per hook fire - the
// bridge a firing hook uses to invoke its InternalApi endpoint.
// getAuth returns the constructed BetterAuth instance - the engine-tier
// hooks resolve it lazily at fire time, after construction completes.
// The scopes the authorization server offers MCP clients, and the vocabulary
// the per-org protected-resource metadata advertises (RFC 9728
// scopes_supported) - both read this list so they can never drift apart.
const MCP_OAUTH_SCOPES = ['mcp:read', 'mcp:write', 'offline_access'];

// The verify link BetterAuth mints is single-use and is consumed atomically by
// the first GET (magicLinkVerify -> consumeVerificationValue; allowedAttempts is
// ignored upstream). Corporate mail security - Defender Safe Links, Proofpoint
// URL Defense, Mimecast - pre-fetches every link in a delivered message, so that
// first GET is a scanner and the person clicking lands on INVALID_TOKEN. When the
// app declares a landing page, the email points there instead: the page is inert
// to a fetch and only the MagicLinkVerify action on a real click walks to verify.
//
// Every query BetterAuth put on the verify URL - token, callbackURL, and the
// newUserCallbackURL / errorCallbackURL it adds when the caller supplied them -
// is written into the landing URL's fragment, as a query string, because the
// action reads its defaults back out of it. A browser never sends the fragment,
// so the token stays out of every request log, firewall log and Referer header
// on the way; MagicLinkVerify then posts it (handleAuthRequest). The origin comes from the verify URL rather than
// baseUrlOrigin: on the zero-config path (no BETTER_AUTH_URL) baseUrlOrigin is
// undefined while BetterAuth has already derived the request's origin here.
function buildMagicLinkUrl({ authConfig, config, url }) {
  const landingPage = authConfig.authPages?.magicLink;
  if (!type.isString(landingPage)) {
    return url;
  }
  const verifyUrl = new URL(url);
  const landingUrl = new URL(`${config.basePath ?? ''}${landingPage}`, verifyUrl.origin);
  landingUrl.hash = verifyUrl.searchParams.toString();
  return landingUrl.href;
}

// The emailed flows whose links BetterAuth builds from the base URL. Every one
// needs auth.email; verification mail is always wired with it, since
// /send-verification-email is public. An invitation carries a link only when
// the app has an accept page.
function getEmailLinkFlows({ authConfig }) {
  if (type.isNone(authConfig.email)) {
    return [];
  }
  const flows = ['email verification'];
  if (authConfig.emailAndPassword?.enabled === true) {
    flows.push('password reset');
  }
  if (authConfig.magicLink?.enabled === true) {
    flows.push('magic link');
  }
  if (type.isString(authConfig.authPages?.acceptInvitation)) {
    flows.push('invitation');
  }
  return flows;
}

function getBetterAuthConfig({
  appMeta,
  authJson,
  config = {},
  createSystemContext,
  dev = false,
  getAuth,
  logger,
  mcpJson,
  plugins,
  runInBackground = detachFromRequest,
  secrets,
}) {
  if (type.isNone(getAuth)) {
    throw new LowdefyInternalError(
      'No getAuth accessor was provided to getBetterAuthConfig - the engine-tier membership hooks resolve the BetterAuth instance through it.'
    );
  }
  const operatorsParser = new ServerParser({
    lowdefyApp: appMeta,
    operators: { _app, _secret },
    secrets,
    user: {},
  });

  const { output: authConfig, errors: operatorErrors } = operatorsParser.parse({
    input: authJson,
    location: 'auth',
    payload: {},
  });

  if (operatorErrors.length > 0) {
    // Startup fails on the first error; log the rest so they can all be
    // fixed in one pass instead of one boot per error.
    operatorErrors.slice(1).forEach((error) => logger.error(error));
    throw operatorErrors[0];
  }

  if (!type.isString(authConfig.secret)) {
    throw new ConfigError(
      'Auth "secret" did not resolve to a string. Check the _secret operator reference and that the secret is set.',
      { received: type.typeOf(authConfig.secret), configKey: authConfig['~k'] }
    );
  }
  // Secrets are opaque at build time; strength checks are startup warnings.
  if (authConfig.secret.length < 32) {
    logger.warn(
      'Auth "secret" is shorter than 32 characters. Use a long random value, e.g. `openssl rand -base64 32`.'
    );
  }

  // A strategies-only app configures no database - BetterAuth is constructed
  // without an adapter (its stateless mode, backed by a memory adapter), so
  // getSession runs guard-free and returns null on every request.
  let database;
  if (!type.isNone(authConfig.database)) {
    const adapterPlugin = plugins.adapters[authConfig.database.type];
    if (type.isNone(adapterPlugin)) {
      throw new ConfigError(
        `Auth database adapter type "${authConfig.database.type}" not found at database "${authConfig.database.id}".`,
        { configKey: authConfig.database['~k'] }
      );
    }
    try {
      database = adapterPlugin({ properties: authConfig.database.properties ?? {} });
    } catch (error) {
      // Adapter plugins throw plain errors (missing uri, malformed
      // connection string) - attach the database block's config location.
      throw new ConfigError(
        `Auth database "${authConfig.database.id}" failed to construct: ${error.message}`,
        { cause: error, configKey: authConfig.database['~k'] }
      );
    }
  }

  const { socialProviders, genericOAuthConfigs } = buildProviders({ authConfig, plugins });

  const sendEmail = type.isNone(authConfig.email)
    ? undefined
    : createSendEmail({ authEmailConfig: authConfig.email });

  // BetterAuth builds password-reset, magic-link and email-verification links,
  // and its trusted origins (the CSRF Origin check and the allowed
  // callbackURL / redirectTo targets), from the base URL. When the deployment's
  // canonical origin is pinned - BETTER_AUTH_URL, else the url of the current
  // environment in config.environments - both are fixed and cannot be steered
  // by a spoofed Host / X-Forwarded-Host header (CWE-640 password-reset
  // poisoning). Without it, baseURL is left unset: BetterAuth then derives the
  // origin from each request, and trusts that one origin only. The dynamic
  // `{ allowedHosts: ['*'] }` form would also derive links per request, but it
  // turns the wildcard into trusted origins, so any site's callbackURL or
  // redirectTo passes the check. The unpinned path takes the link host from the
  // request, so production refuses to start when auth emails links, and warns
  // otherwise. The dev server keeps the request origin: it runs on localhost.
  const canonicalUrl = getCanonicalUrl({ config });
  let baseUrlOrigin;
  if (canonicalUrl) {
    baseUrlOrigin = canonicalUrl;
  } else if (!dev) {
    const emailLinkFlows = getEmailLinkFlows({ authConfig });
    if (emailLinkFlows.length > 0) {
      throw new ConfigError(
        `Auth base URL is not pinned, and auth emails links (${emailLinkFlows.join(
          ', '
        )}) that would take their host from the request. Set the BETTER_AUTH_URL environment variable, or the url of the current environment in config.environments, to the app's canonical origin (e.g. https://app.example.com).`,
        { configKey: authConfig.email['~k'] }
      );
    }
    logger.warn(
      "Auth base URL is not pinned. Set the url of the current environment in config.environments (or BETTER_AUTH_URL) to the app's canonical origin (e.g. https://app.example.com) so the origins auth trusts do not come from the request's Host header."
    );
  }

  const options = {
    appName: appMeta?.name ?? 'Lowdefy',
    // Undefined when unpinned - see above. Also used for logo resolution and
    // the invitation accept-URL fallback, which skip the origin when it is
    // unknown.
    baseURL: baseUrlOrigin,
    basePath: `${config.basePath ?? ''}/api/auth`,
    secret: authConfig.secret,
    telemetry: { enabled: false },
    logger: createAuthLogger({ logger }),
    user: {
      modelName: modelNames.user,
      // Internal additionalFields, deliberately not an app-facing surface:
      // attributes holds admin-set, cross-app authorization inputs;
      // profile is the opaque display-and-app-data bag written by module or
      // app logic (UpdateUserProfile) - the platform never validates,
      // indexes, or reads inside it.
      //
      // contactId is the link to the app's canonical record for the human
      // behind this login. Apps compare it in author and access checks, so it
      // is an authorization input and is set once: accepting an invitation
      // sets it only on a login with no link and refuses an invitation naming
      // a different contact (checkInvitationContactLink), and no auth step
      // writes it after that. The platform never resolves it to whatever it
      // points at - that is module work, and which record the name means is
      // the module's business. A first-class field
      // rather than a key inside profile, because a link to another entity is
      // a different kind of thing from an opaque attribute bag - it belongs
      // with the user's other structural facts.
      additionalFields: {
        attributes: { type: 'json', required: false, input: false },
        profile: { type: 'json', required: false, input: false },
        contactId: { type: 'string', required: false, input: false },
      },
    },
    verification: { modelName: modelNames.verification },
    session: {
      modelName: modelNames.session,
      expiresIn: authConfig.session.expiresIn,
      updateAge: authConfig.session.updateAge,
      cookieCache: {
        enabled: authConfig.session.cookieCache.enabled,
        maxAge: authConfig.session.cookieCache.maxAge,
      },
    },
    account: {
      modelName: modelNames.account,
      accountLinking: {
        enabled: authConfig.account.accountLinking.enabled,
        trustedProviders: authConfig.account.accountLinking.trustedProviders,
      },
    },
    rateLimit: {
      enabled: authConfig.rateLimit.enabled,
      window: authConfig.rateLimit.window,
      max: authConfig.rateLimit.max,
    },
    advanced: {
      cookiePrefix: resolveCookiePrefix({ appMeta, dev }),
      // The server resolves the client address from the connection and the
      // app's trusted proxies, and handleAuthRequest passes it in this header.
      // BetterAuth reads no other, so X-Forwarded-For sent by a client never
      // picks its rate-limit bucket.
      ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] },
      // Decision 7: function-form generateId. The vendored adapter stores a
      // function result verbatim as a plain string (no ObjectId/UUID-binary
      // coercion), so all ids are plain UUID strings that native reads match.
      database: { generateId: () => randomUUID() },
      // Where the sign-in email sends run, so the response never waits on the
      // mail server. A send is the one slow step an admitted address takes and a
      // refused one skips, so awaiting it would let response time tell the two
      // apart. BetterAuth hands its own background sends (the one-time code)
      // here, and sendMagicLink does the same. The host supplies the function: a
      // serverless platform passes its waitUntil so the send outlives the
      // response; a long-lived server needs only the detach default.
      backgroundTasks: { handler: runInBackground },
    },
    plugins: [],
  };

  if (!type.isNone(database)) {
    options.database = database;
  }

  // The marks of a view session - the bearer session an MCP App view signs in
  // with (mintViewSession): the mark itself, and the client and scopes of the
  // grant it was minted from. input: false keeps them out of every
  // client-writable body, so only minting sets them. Declared for every app,
  // with or without a view: the marks are what hold such a session to fifteen
  // minutes and to its grant, and a session minted before a deploy that
  // removed the app's views must still be read as one.
  options.session.additionalFields = {
    view: { type: 'boolean', required: false, input: false },
    viewClientId: { type: 'string', required: false, input: false },
    viewScopes: { type: 'string', required: false, input: false },
  };

  // First in the list, so it answers before any other plugin's onRequest: a
  // view session is refused on every path of BetterAuth's own handler.
  options.plugins.push(buildViewSessionGatePlugin());

  // Phone sessions are marked so they can be given their own lifetime
  // (mobile.auth.sessionExpiresIn) - see createMobileSessionCreateHook. input:
  // false keeps the mark out of every client-writable body.
  if (type.isNumber(authConfig.mobile?.sessionExpiresIn)) {
    options.session.additionalFields.mobile = { type: 'boolean', required: false, input: false };
  }

  if (authConfig.session.crossSubDomainCookies.enabled === true) {
    options.advanced.crossSubDomainCookies = {
      enabled: true,
      domain: authConfig.session.crossSubDomainCookies.domain,
    };
  }

  if (authConfig.emailAndPassword?.enabled === true) {
    options.emailAndPassword = {
      enabled: true,
      requireEmailVerification: authConfig.emailAndPassword.requireEmailVerification,
      minPasswordLength: authConfig.emailAndPassword.minPasswordLength,
      disableSignUp: authConfig.emailAndPassword.disableSignUp,
    };
    if (sendEmail) {
      options.emailAndPassword.sendResetPassword = async ({ user, url }) => {
        const context = createSystemContext({ auth: getAuth() });
        await runReportingFaults({
          context,
          run: async () => {
            const { subject, html, text } = await renderAuthEmail({
              flow: 'resetPassword',
              vars: { url },
              authEmailConfig: authConfig.email,
              baseURL: baseUrlOrigin,
              context,
            });
            await sendEmail({ to: user.email, subject, html, text, context });
          },
        });
      };
    } else {
      // Password reset is implicit in emailAndPassword, so a missing email
      // config is a startup warning, not a build failure.
      logger.warn(
        'Auth "email" is not configured - password reset emails cannot be sent, so the reset flow is unavailable.'
      );
    }
  }

  if (sendEmail) {
    options.emailVerification = {
      sendVerificationEmail: async ({ user, url }) => {
        const context = createSystemContext({ auth: getAuth() });
        await runReportingFaults({
          context,
          run: async () => {
            const { subject, html, text } = await renderAuthEmail({
              flow: 'verifyEmail',
              vars: { url },
              authEmailConfig: authConfig.email,
              baseURL: baseUrlOrigin,
              context,
            });
            await sendEmail({ to: user.email, subject, html, text, context });
          },
        });
      },
    };
  }

  if (Object.keys(socialProviders).length > 0) {
    options.socialProviders = socialProviders;
  }

  const emailOTPEnabled = authConfig.emailOTP?.enabled === true;

  if (authConfig.magicLink?.enabled === true) {
    options.plugins.push(
      magicLink({
        expiresIn: authConfig.magicLink.expiresIn,
        disableSignUp: authConfig.magicLink.disableSignUp,
        sendMagicLink: async ({ email, url }) => {
          const context = createSystemContext({ auth: getAuth() });
          // Not awaited, so an admitted address answers as fast as a refused one
          // (see backgroundTasks above). runReportingFaults has already sent a
          // fault to the error sink by the time it rejects, so the catch only
          // keeps the rejection from being unhandled.
          runInBackground(
            runReportingFaults({
              context,
              run: async () => {
                // One email serves both paths when the code is also configured: mail
                // security that pre-fetches links burns the single-use magic-link
                // token before the person clicks, and the code they type into the tab
                // they started from survives that. createVerificationOTP is the
                // plugin's server-only mint - it stores the sign-in code and returns
                // it, sending nothing - so the code rides on the link email instead of
                // arriving as a second one.
                const otpVars = emailOTPEnabled
                  ? {
                      otp: await getAuth().api.createVerificationOTP({
                        body: { email, type: 'sign-in' },
                      }),
                      expiresIn: authConfig.emailOTP.expiresIn,
                    }
                  : {};
                const { subject, html, text } = await renderAuthEmail({
                  flow: 'magicLink',
                  vars: { url: buildMagicLinkUrl({ authConfig, config, url }), ...otpVars },
                  authEmailConfig: authConfig.email,
                  baseURL: baseUrlOrigin,
                  context,
                });
                await sendEmail({ to: email, subject, html, text, context });
              },
            }).catch(() => {})
          );
        },
      })
    );
  }

  // The one-time code sign-in. Only the "sign-in" OTP type is wired: the other
  // types BetterAuth can ask for (email-verification, forget-password,
  // change-email) are reached through endpoints the engine does not mount or
  // document, so a send for one of them is a wiring fault, not a user action.
  if (emailOTPEnabled) {
    options.plugins.push(
      emailOTP({
        otpLength: authConfig.emailOTP.otpLength,
        expiresIn: authConfig.emailOTP.expiresIn,
        allowedAttempts: authConfig.emailOTP.allowedAttempts,
        disableSignUp: authConfig.emailOTP.disableSignUp,
        // With phones, a resend keeps the live code rather than replacing it, so
        // a stranger's send cannot take a known phone's code away
        // (holdEmailCode). Web-only apps keep BetterAuth's default.
        ...(type.isNone(authConfig.mobile) ? {} : { resendStrategy: 'reuse' }),
        sendVerificationOTP: async ({ email, otp, type: otpType }) => {
          const context = createSystemContext({ auth: getAuth() });
          // The type is the caller's: BetterAuth's send-verification-otp endpoint takes it from
          // the request body, so another type is a refused request, not an engine fault. BetterAuth
          // may run this send in the background, where a throw is only its own error line, so the
          // refusal is one warning and no email.
          if (otpType !== 'sign-in') {
            context.logger.warn(
              { event: 'auth_email_otp_type_refused', otpType },
              `Auth "emailOTP" only sends the sign-in code. A "${otpType}" one-time code was requested and not sent.`
            );
            return;
          }
          await runReportingFaults({
            context,
            run: async () => {
              const { subject, html, text } = await renderAuthEmail({
                flow: 'emailOTP',
                vars: { otp, expiresIn: authConfig.emailOTP.expiresIn },
                authEmailConfig: authConfig.email,
                baseURL: baseUrlOrigin,
                context,
              });
              await sendEmail({ to: email, subject, html, text, context });
            },
          });
        },
      })
    );
  }

  if (genericOAuthConfigs.length > 0) {
    options.plugins.push(genericOAuth({ config: genericOAuthConfigs }));
  }

  if (authConfig.twoFactor?.enabled === true) {
    options.plugins.push(
      twoFactor({
        allowPasswordless: true,
        issuer: appMeta?.name,
        schema: { twoFactor: { modelName: modelNames.twoFactor } },
        // trustDevice: false disables the 30-day "trust this device" skip. There
        // is no dedicated off switch upstream, but trustDeviceMaxAge: 0 mints
        // every trust record already expired and its cookie as a browser delete,
        // so no device is durably trusted and a forged trustDevice: true cannot
        // bypass. Omitted when on, so the plugin's 30-day default applies.
        ...(authConfig.twoFactor.trustDevice === false ? { trustDeviceMaxAge: 0 } : {}),
      })
    );
  }

  if (authConfig.passkey?.enabled === true) {
    options.plugins.push(
      passkey({
        rpID: authConfig.passkey.rpId,
        rpName: authConfig.passkey.rpName,
        schema: { passkey: { modelName: modelNames.passkey } },
      })
    );
  }

  // Captcha is server middleware only - the client half is the Captcha block
  // and the captchaToken action param carrying the x-captcha-response header.
  if (authConfig.captcha?.enabled === true) {
    options.plugins.push(buildCaptchaPlugin({ authConfig }));
  }

  // The app is its own OAuth 2.1 authorization server for the MCP endpoint.
  // The AS issuer and the MCP resource URI derive from the
  // canonical origin - a Host-derived issuer would let a spoofed Host header
  // steer where tokens are honoured, so an unpinned origin is a startup error.
  if (!type.isNone(authConfig.oauthProvider)) {
    if (!type.isString(baseUrlOrigin)) {
      throw new ConfigError(
        'Auth "oauthProvider" requires the BETTER_AUTH_URL environment variable to be set to the app\'s canonical origin. The authorization server issuer and the MCP resource URI derive from it.'
      );
    }
    const oauthPagesBasePath = config.basePath ?? '';
    options.plugins.push(
      // The oauth-provider delegates access-token signing to the core jwt
      // plugin and fails init without it. Only the signing keys are wanted
      // from it: /token (session-JWT minting) is disabled via disabledPaths
      // and disableSettingJwtHeader keeps the set-auth-jwt header off
      // /get-session responses; /jwks stays so access tokens are verifiable.
      // jwt.issuer is deliberately unset - the issuer then defaults to
      // BetterAuth's baseURL + basePath, `${BETTER_AUTH_URL}${basePath}/api/auth`.
      jwt({ disableSettingJwtHeader: true }),
      oauthProvider({
        loginPage: `${baseUrlOrigin}${oauthPagesBasePath}${authConfig.authPages.signIn}`,
        consentPage: `${baseUrlOrigin}${oauthPagesBasePath}${authConfig.oauthProvider.consentPage}`,
        // Which organization a grant acts in is chosen after login and before
        // consent, and travels as the consent referenceId - see
        // buildOauthPostLogin. Every access token carries it as the
        // organization_id claim the /api/mcp route resolves the member from;
        // the refresh grant re-stamps the same reference, so a refreshed
        // token keeps its organization - while the user is still a member of
        // it (createMcpAccessTokenClaims).
        postLogin: buildOauthPostLogin({
          authConfig,
          baseUrlOrigin,
          basePath: oauthPagesBasePath,
        }),
        customAccessTokenClaims: createMcpAccessTokenClaims({ getAuth }),
        // The closed MCP scope vocabulary. Without "openid" the OIDC surface
        // (id tokens, /oauth2/userinfo, /.well-known/openid-configuration)
        // stays dormant. "offline_access" is the OAuth-standard opt-in for a
        // refresh token: the oauth-provider issues one only when the grant
        // carries it, so without it every MCP client is signed out the moment
        // its access token lapses (hourly) and has to re-consent.
        scopes: MCP_OAUTH_SCOPES,
        // An MCP client running several sessions under one sign-in refreshes
        // the same token from each of them within moments. Within this window
        // a rotated refresh token presented again gets the stored response of
        // its rotation instead of being treated as stolen; at 0, the reuse
        // revokes every token the client holds for the user.
        refreshTokenReuseInterval: 120,
        // No client_credentials - every access token is user-consented.
        grantTypes: ['authorization_code', 'refresh_token'],
        // Any registered client may request any enabled resource - access is
        // decided by user consent and org membership, not client-resource links.
        enforcePerClientResources: false,
        // The one resource row is owned by the app, never administered over
        // HTTP.
        resourcePrivileges: () => false,
        ...(authConfig.oauthProvider.dynamicClientRegistration === true
          ? {
              // RFC 7591 open registration - the opt-in fallback for MCP
              // clients that cannot serve a CIMD document. Such clients carry
              // no session, so registration must be unauthenticated.
              allowDynamicClientRegistration: true,
              allowUnauthenticatedClientRegistration: true,
              // A desktop client registers a loopback http redirect URI
              // (http://127.0.0.1:<port>/callback) or a private-use scheme
              // and often leaves application_type out. The plugin default,
              // web, refuses both, so read the type from the redirect URIs.
              clientRegistrationDefaultApplicationType: 'infer',
            }
          : {}),
      }),
      // CIMD is the default registration path: an MCP client identifies by an
      // HTTPS client_id URL serving its metadata document. Registers its
      // client discovery on the oauth-provider and advertises
      // client_id_metadata_document_supported in the AS metadata.
      cimd({ fetchClientMetadataResource }),
      // Member tokens - the long-lived bearer a script sends to /api/mcp in
      // place of an OAuth access token. Only meaningful beside the AS: without
      // it the route authenticates nobody.
      buildMcpTokenPlugin()
    );
  }

  // Phones hold ordinary sessions and send them as bearers, and an MCP App view
  // sends its view session the same way. The bearer plugin is on when the app
  // has a mobile section or a view (mcp.json views.configured, written by the
  // build), and it changes nothing a browser sends or receives: the session
  // token header goes to native requests only, and to nobody in an app with no
  // mobile section - a view gets its token from the MCP tool that mints it
  // (buildBearerPlugin). Only the server mints one-time tokens
  // (buildOneTimeTokenPlugin, minted by the mobile sign-in page).
  const hasMobile = !type.isNone(authConfig.mobile);
  if (hasMobile || mcpJson.views.configured === true) {
    options.plugins.push(buildBearerPlugin({ sendTokenToNative: hasMobile }));
  }
  if (hasMobile) {
    options.plugins.push(buildOneTimeTokenPlugin());
  }

  // The admin plugin is framework-controlled - it owns the user row's ban fields
  // and the endpoints the ban, delete and revoke-sessions steps call. Its whole
  // HTTP surface is disabled (see ADMIN_PATHS_DISABLED).
  options.plugins.push(buildAdminPlugin());

  const {
    afterEmailVerification,
    databaseHooks,
    phoneVerified,
    sendPhoneOtp,
    sendPhonePasswordResetOtp,
  } = buildHooks({
    authConfig,
    createSystemContext,
    getAuth,
    logger,
  });
  if (Object.keys(databaseHooks).length > 0) {
    options.databaseHooks = databaseHooks;
  }
  if (afterEmailVerification) {
    options.emailVerification = {
      ...options.emailVerification,
      afterEmailVerification,
    };
  }

  // Every engine-tier request hook lives in requestHooks/ and is dispatched by
  // path from one assembler. BetterAuth wraps options.hooks.before/.after as a
  // single match-all function each, so this is the only assignment of the slot -
  // a second one would clobber it.
  options.hooks = buildRequestHooks({
    authConfig,
    basePath: config.basePath ?? '',
    baseUrlOrigin,
    getAuth,
    logger,
  });

  // Phone login sends SMS through the "phone.otp.send" hook binding - there
  // is no built-in SMS transport, so build validation requires the binding
  // when the plugin is enabled.
  if (authConfig.phoneNumber?.enabled === true) {
    options.plugins.push(
      buildPhoneNumberPlugin({
        authConfig,
        phoneVerified,
        sendPhoneOtp,
        sendPhonePasswordResetOtp,
      })
    );
  }

  // Organizations are always on, so the plugin always gets an invitation
  // sender. Without auth.email the sender throws at invite-send time (not at
  // build), the same stance as password reset. The accept URL is only
  // buildable when the origin is pinned AND authPages.acceptInvitation is set;
  // otherwise the stock InvitationEmail renders branded with no CTA button.
  async function sendInvitationEmail(args) {
    const context = createSystemContext({ auth: getAuth() });
    await runReportingFaults({ context, run: () => renderAndSendInvitation({ ...args, context }) });
  }

  async function renderAndSendInvitation({ email, organization, invitation, context }) {
    if (type.isNone(authConfig.email)) {
      throw new ConfigError('Cannot send the invitation email. Configure "auth.email".', {
        configKey: authConfig['~k'],
      });
    }
    const acceptPath = authConfig.authPages?.acceptInvitation;
    const canBuildAcceptUrl = type.isString(baseUrlOrigin) && type.isString(acceptPath);
    const basePath = config.basePath ?? '';
    const acceptUrl = canBuildAcceptUrl
      ? `${baseUrlOrigin}${basePath}${acceptPath}?invitationId=${invitation.id}`
      : undefined;
    const { subject, html, text } = await renderAuthEmail({
      flow: 'invitation',
      vars: {
        url: acceptUrl,
        organizationName: organization.name,
        invitationId: invitation.id,
      },
      authEmailConfig: authConfig.email,
      baseURL: baseUrlOrigin,
      context,
    });
    await sendEmail({ to: email, subject, html, text, context });
  }

  options.plugins.push(
    buildOrganizationPlugin({ authConfig, getAuth, logger, sendInvitationEmail })
  );

  // BetterAuth's default /get-session body includes the raw session token - the
  // credential half of the httpOnly session cookie. Lowdefy is cookie-based and
  // never reads it client-side, so strip it: a JS-readable token needlessly
  // undoes the point of the httpOnly cookie. customSession replaces the
  // /get-session endpoint and transforms whatever the core resolver returns, so
  // the token is dropped whether the session came from the DB or the cookie
  // cache. Registered last so the resolver has already applied the organization
  // (activeOrganizationId) and twoFactor session fields before the strip.
  options.plugins.push(
    customSession(async (sessionResponse) => sanitizeSessionResponse(sessionResponse))
  );

  // The admin surface is off under both policies. The org plugin's client HTTP
  // endpoints are policy-aware: pinned disables the full set (everything except
  // accept-invitation/create); tenant is self-serve, so they stay enabled.
  const policy = authConfig.organizations?.policy ?? 'pinned';
  options.disabledPaths = [
    ...ADMIN_PATHS_DISABLED,
    ...(policy === 'pinned' ? ORG_CLIENT_PATHS_DISABLED_WHEN_PINNED : []),
    // The jwt plugin is registered only to sign the oauth-provider's access
    // tokens - /token would mint a session-backed JWT for any logged-in
    // browser, a bearer credential Lowdefy's cookie-based clients never need.
    ...(type.isNone(authConfig.oauthProvider) ? [] : ['/token']),
  ];

  // Own the logging of auth API errors so a rejected attempt (4xx) is a warn
  // line, not an error - see createOnAPIError.
  options.onAPIError = { onError: createOnAPIError({ createSystemContext, getAuth, logger }) };

  // Decision 5: default every redirect-style auth error - chiefly an OAuth
  // failure - to the resolved authPages.error page, instead of BetterAuth's
  // bare built-in ${baseURL}/error. BetterAuth uses errorURL verbatim in the
  // redirect (it is not joined with baseURL), so make it an absolute app URL
  // when the origin is pinned; without a pinned origin fall back to the
  // app-relative path, which the browser resolves against the callback origin.
  // A per-action errorCallbackUrl on the login action still wins (BetterAuth
  // resolves errorURL ?? onAPIError.errorURL).
  if (type.isString(authConfig.authPages?.error)) {
    const errorPath = `${config.basePath ?? ''}${authConfig.authPages.error}`;
    options.onAPIError.errorURL = type.isString(baseUrlOrigin)
      ? `${baseUrlOrigin}${errorPath}`
      : errorPath;
  }

  return options;
}

export default getBetterAuthConfig;
export { MCP_OAUTH_SCOPES };
