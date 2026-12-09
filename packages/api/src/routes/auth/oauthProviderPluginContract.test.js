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

import { vi, afterEach, beforeEach, expect, test } from 'vitest';
import { betterAuth } from 'better-auth';

import createAsMetadataHandler from './createAsMetadataHandler.js';
import getBetterAuthConfig from './getBetterAuthConfig.js';
import { getAsIssuer } from '../mcp/getMcpUri.js';

// mcp.json as the build writes it for an app with no MCP views.
const mcpJsonWithoutViews = {
  configured: false,
  views: { configured: false, pages: {}, sources: [] },
};

// Contract test against the installed @better-auth/oauth-provider and cimd
// releases: constructs a real BetterAuth instance from the assembled options
// (memory adapter - no database) and asserts the mounted authorization-server
// surface, so an upstream option rename or metadata change fails here instead
// of at runtime.

const ORIGIN = 'https://app.example.com';

const originalBetterAuthUrl = process.env.BETTER_AUTH_URL;

beforeEach(() => {
  process.env.BETTER_AUTH_URL = ORIGIN;
});

afterEach(() => {
  if (originalBetterAuthUrl === undefined) {
    delete process.env.BETTER_AUTH_URL;
  } else {
    process.env.BETTER_AUTH_URL = originalBetterAuthUrl;
  }
});

function createLogger() {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    isLevelEnabled: vi.fn(() => false),
  };
}

function createAuth({ clients = [], dynamicClientRegistration = false } = {}) {
  const options = getBetterAuthConfig({
    mcpJson: mcpJsonWithoutViews,
    appMeta: { name: 'Test App', slug: 'test-app' },
    authJson: {
      configured: true,
      secret: { _secret: 'BETTER_AUTH_SECRET' },
      emailAndPassword: {
        enabled: true,
        requireEmailVerification: false,
        minPasswordLength: 8,
        disableSignUp: false,
      },
      providers: [],
      session: {
        expiresIn: 604800,
        updateAge: 86400,
        cookieCache: { enabled: false, maxAge: 300 },
        crossSubDomainCookies: { enabled: false },
      },
      account: { accountLinking: { enabled: true, trustedProviders: [] } },
      rateLimit: { enabled: true, window: 60, max: 100 },
      authPages: {
        signIn: '/login',
        signUp: '/signup',
        error: '/auth/error',
        forgotPassword: '/forgot-password',
        resetPassword: '/reset-password',
        verifyEmail: '/verify-email',
      },
      api: { roles: {} },
      pages: { roles: {} },
      websockets: { roles: {} },
      organizations: { policy: 'pinned', org: 'default', signup: 'invite-only' },
      roles: [],
      oauthProvider: { clients, consentPage: '/oauth/consent', dynamicClientRegistration },
    },
    getAuth: () => ({}),
    logger: createLogger(),
    plugins: { adapters: {}, providers: {} },
    secrets: { BETTER_AUTH_SECRET: 'x'.repeat(32) },
  });
  return betterAuth(options);
}

test('serves the RFC 8414 metadata document with the mcp scope vocabulary and no client_credentials grant', async () => {
  const auth = createAuth();
  const response = await auth.handler(
    new Request(`${ORIGIN}/api/auth/.well-known/oauth-authorization-server`)
  );
  expect(response.status).toBe(200);
  const metadata = await response.json();
  expect(metadata.issuer).toBe(`${ORIGIN}/api/auth`);
  expect(metadata.authorization_endpoint).toBe(`${ORIGIN}/api/auth/oauth2/authorize`);
  expect(metadata.token_endpoint).toBe(`${ORIGIN}/api/auth/oauth2/token`);
  expect(metadata.jwks_uri).toBe(`${ORIGIN}/api/auth/jwks`);
  expect(metadata.introspection_endpoint).toBe(`${ORIGIN}/api/auth/oauth2/introspect`);
  expect(metadata.revocation_endpoint).toBe(`${ORIGIN}/api/auth/oauth2/revoke`);
  expect(metadata.scopes_supported).toEqual(['mcp:read', 'mcp:write', 'offline_access']);
  expect(metadata.code_challenge_methods_supported).toEqual(['S256']);
  expect(metadata.grant_types_supported).toEqual(['authorization_code', 'refresh_token']);
  expect(metadata.client_id_metadata_document_supported).toBe(true);
  expect(metadata.registration_endpoint).toBeUndefined();
});

test('keeps the OIDC surface dormant - no openid-configuration document is served', async () => {
  const auth = createAuth();
  const response = await auth.handler(
    new Request(`${ORIGIN}/api/auth/.well-known/openid-configuration`)
  );
  expect(response.status).toBe(404);
});

test('serves signing keys at /jwks and disables the session-JWT /token endpoint', async () => {
  const auth = createAuth();
  const jwksResponse = await auth.handler(new Request(`${ORIGIN}/api/auth/jwks`));
  expect(jwksResponse.status).toBe(200);
  const jwks = await jwksResponse.json();
  expect(jwks.keys.length).toBeGreaterThan(0);
  expect(jwks.keys[0].alg).toBeDefined();

  const tokenResponse = await auth.handler(new Request(`${ORIGIN}/api/auth/token`));
  expect(tokenResponse.status).toBe(404);
});

test('createAsMetadataHandler serves the same AS metadata document with issuer equal to getAsIssuer', async () => {
  const auth = createAuth();
  const handler = createAsMetadataHandler({ auth });
  const response = await handler(
    new Request(`${ORIGIN}/.well-known/oauth-authorization-server/api/auth`)
  );
  expect(response.status).toBe(200);
  const metadata = await response.json();
  expect(metadata.issuer).toBe(getAsIssuer({ config: {} }));
  const pluginResponse = await auth.handler(
    new Request(`${ORIGIN}/api/auth/.well-known/oauth-authorization-server`)
  );
  expect(metadata).toEqual(await pluginResponse.json());
});

test('advertises the registration endpoint only when dynamicClientRegistration is true', async () => {
  const auth = createAuth({ dynamicClientRegistration: true });
  const response = await auth.handler(
    new Request(`${ORIGIN}/api/auth/.well-known/oauth-authorization-server`)
  );
  const metadata = await response.json();
  expect(metadata.registration_endpoint).toBe(`${ORIGIN}/api/auth/oauth2/register`);
});

// A client named in auth.oauthProvider.clients, as a desktop MCP client that
// listens on a loopback port of its own choosing would be registered.
const registeredClient = {
  id: 'desktop-client',
  name: 'Desktop Client',
  redirectUris: ['http://127.0.0.1/callback'],
};

function createAuthorizeRequest({ clientId, redirectUri }) {
  const url = new URL(`${ORIGIN}/api/auth/oauth2/authorize`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', 'mcp:read offline_access');
  url.searchParams.set('state', 'state-value');
  url.searchParams.set('code_challenge', 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  url.searchParams.set('code_challenge_method', 'S256');
  return new Request(url);
}

async function getPublicClient({ auth, clientId }) {
  const response = await auth.handler(
    new Request(`${ORIGIN}/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`)
  );
  return { status: response.status, body: await response.json() };
}

test('a client named in oauthProvider.clients starts an authorization on any loopback port', async () => {
  const auth = createAuth({ clients: [registeredClient] });
  const response = await auth.handler(
    createAuthorizeRequest({
      clientId: 'desktop-client',
      redirectUri: 'http://127.0.0.1:43817/callback',
    })
  );
  // No session yet, so a client the server accepts is sent to sign in.
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get('location'));
  expect(`${location.origin}${location.pathname}`).toBe(`${ORIGIN}/login`);
  expect(location.searchParams.get('client_id')).toBe('desktop-client');
});

test('a client named in oauthProvider.clients is refused a redirect URI it did not register', async () => {
  const auth = createAuth({ clients: [registeredClient] });
  const response = await auth.handler(
    createAuthorizeRequest({
      clientId: 'desktop-client',
      redirectUri: 'http://127.0.0.1:43817/other',
    })
  );
  const location = new URL(response.headers.get('location'));
  expect(location.pathname).not.toBe('/login');
  expect(location.searchParams.get('error')).toBe('invalid_redirect');
});

test('a client id not named in oauthProvider.clients is refused', async () => {
  const auth = createAuth({ clients: [registeredClient] });
  const response = await auth.handler(
    createAuthorizeRequest({
      clientId: 'unknown-client',
      redirectUri: 'http://127.0.0.1:43817/callback',
    })
  );
  const location = new URL(response.headers.get('location'));
  expect(location.pathname).not.toBe('/login');
  expect(location.searchParams.get('error')).toBe('invalid_client');
});

test('a registered client is stored once as a public client owned by the app config', async () => {
  const auth = createAuth({ clients: [registeredClient] });
  await auth.handler(
    createAuthorizeRequest({
      clientId: 'desktop-client',
      redirectUri: 'http://127.0.0.1:43817/callback',
    })
  );
  const { adapter } = await auth.$context;
  const stored = await adapter.findOne({
    model: 'oauthClient',
    where: [{ field: 'clientId', value: 'desktop-client' }],
  });
  expect(stored.name).toBe('Desktop Client');
  expect(stored.redirectUris).toEqual(['http://127.0.0.1/callback']);
  expect(stored.tokenEndpointAuthMethod).toBe('none');
  expect(stored.clientSecret ?? null).toBeNull();
  expect(stored.clientDiscoveryId).toBe('lowdefy-registered-client');

  // An unchanged client is read, not written again, on the next lookup.
  await auth.handler(
    createAuthorizeRequest({
      clientId: 'desktop-client',
      redirectUri: 'http://127.0.0.1:50211/callback',
    })
  );
  const storedAgain = await adapter.findOne({
    model: 'oauthClient',
    where: [{ field: 'clientId', value: 'desktop-client' }],
  });
  expect(storedAgain.updatedAt).toEqual(stored.updatedAt);
});
