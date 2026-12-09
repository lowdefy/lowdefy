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

import { vi, beforeEach, expect, test } from 'vitest';

// Each slot is wrapped in createAuthMiddleware; mock it to identity so the unit
// test can invoke a slot with a plain endpoint context.
const mockGetSessionFromCtx = vi.fn();
class MockAPIError extends Error {
  constructor(status, body) {
    super(body?.message);
    this.body = body;
  }
}
vi.doMock('better-auth/api', () => ({
  // The post-login hook's module graph reaches buildOauthPostLogin, which
  // imports APIError; the post-login and expired-invitation hooks read the
  // session through getSessionFromCtx; the sign-in refused hook reads
  // isAPIError.
  APIError: MockAPIError,
  createAuthMiddleware: (handler) => handler,
  getSessionFromCtx: mockGetSessionFromCtx,
  isAPIError: (error) => error instanceof MockAPIError,
}));

// beginTwoFactorChallenge is exercised against a fake endpoint context in its
// own test; here the interest is only which paths reach it.
const mockBeginTwoFactorChallenge = vi.fn(async () => 'challenged');
vi.doMock('./beginTwoFactorChallenge.js', () => ({
  default: mockBeginTwoFactorChallenge,
}));

const { default: buildRequestHooks } = await import('./buildRequestHooks.js');

const logger = { debug: vi.fn(), info: vi.fn() };

const pinnedOrg = { id: 'team-portal', slug: 'team-portal', name: 'team-portal' };
const organizations = { policy: 'pinned', org: 'team-portal', signup: 'invite-only' };

function createMockAuth({ invitations = [] } = {}) {
  const adapter = {
    findOne: vi.fn(async ({ model }) => (model === 'organization' ? pinnedOrg : null)),
    findMany: vi.fn(async () => invitations),
    create: vi.fn(async ({ model, data }) => ({ id: `${model}_new`, ...data })),
    count: vi.fn(async () => 0),
    deleteMany: vi.fn(async () => 0),
  };
  const internalAdapter = {
    findUserById: vi.fn(async () => null),
    findUserByEmail: vi.fn(async () => null),
  };
  return { $context: Promise.resolve({ adapter, internalAdapter }) };
}

test('buildRequestHooks returns a before and an after slot with no magic link configured', async () => {
  const getAuth = vi.fn();
  const hooks = buildRequestHooks({ logger, authConfig: { organizations }, getAuth });
  expect(typeof hooks.before).toBe('function');
  expect(typeof hooks.after).toBe('function');
  expect(
    await hooks.before({ path: '/sign-in/magic-link', body: { email: 'x@example.com' } })
  ).toBe(undefined);
  expect(await hooks.after({ path: '/sign-in/magic-link' })).toBeUndefined();
  expect(getAuth).not.toHaveBeenCalled();
});

test('buildRequestHooks routes /sign-in/magic-link into the send gate when magicLink is enabled', async () => {
  const auth = createMockAuth({ invitations: [] });
  const hooks = buildRequestHooks({
    logger,
    authConfig: { magicLink: { enabled: true }, organizations },
    getAuth: () => auth,
  });
  const result = await hooks.before({
    path: '/sign-in/magic-link',
    body: { email: 'stranger@example.com' },
  });
  expect(result).toEqual({ status: true });
});

// The banned branch is the only one that reads the logger, so this proves it
// reaches both gates.
test.each([
  { path: '/sign-in/magic-link', authConfig: { magicLink: { enabled: true }, organizations } },
  {
    path: '/email-otp/send-verification-otp',
    authConfig: { emailOTP: { enabled: true }, organizations },
  },
])('buildRequestHooks passes the logger to the $path send gate', async ({ path, authConfig }) => {
  const user = { id: 'user_1', email: 'member@example.com', banned: true };
  const auth = {
    $context: Promise.resolve({
      adapter: {
        findOne: vi.fn(async () => pinnedOrg),
        findMany: vi.fn(async () => [
          { id: 'member_1', userId: 'user_1', organizationId: pinnedOrg.id },
        ]),
      },
      internalAdapter: { findUserByEmail: vi.fn(async () => ({ user, accounts: [] })) },
    }),
  };
  const gateLogger = { debug: vi.fn(), info: vi.fn() };
  const hooks = buildRequestHooks({ authConfig, getAuth: () => auth, logger: gateLogger });
  await hooks.before({ path, body: { email: 'member@example.com' } });
  expect(gateLogger.debug).toHaveBeenCalledWith(
    { event: 'auth_email_send_banned', userId: 'user_1' },
    expect.any(String)
  );
});

test('buildRequestHooks leaves paths other than /sign-in/magic-link alone when magicLink is enabled', async () => {
  const getAuth = vi.fn();
  const hooks = buildRequestHooks({
    logger,
    authConfig: { magicLink: { enabled: true }, organizations },
    getAuth,
  });
  expect(
    await hooks.before({ path: '/sign-in/email', body: { email: 'stranger@example.com' } })
  ).toBeUndefined();
  expect(
    await hooks.after({ path: '/sign-in/magic-link', body: { email: 'stranger@example.com' } })
  ).toBeUndefined();
  expect(getAuth).not.toHaveBeenCalled();
});

test('buildRequestHooks routes /organization/accept-invitation into the expired invitation gate', async () => {
  const adapter = {
    findOne: vi.fn(async () => ({
      id: 'inv_1',
      status: 'pending',
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    })),
  };
  const auth = { $context: Promise.resolve({ adapter }) };
  const hooks = buildRequestHooks({ logger, authConfig: { organizations }, getAuth: () => auth });
  mockGetSessionFromCtx.mockResolvedValue({ user: { id: 'user_1' } });

  await expect(
    hooks.before({ path: '/organization/accept-invitation', body: { invitationId: 'inv_1' } })
  ).rejects.toThrow();
  expect(
    await hooks.before({ path: '/organization/reject-invitation', body: { invitationId: 'inv_1' } })
  ).toBeUndefined();
  expect(adapter.findOne).toHaveBeenCalledTimes(1);
});

test('buildRequestHooks gates the member-gated organization endpoints under tenant only', async () => {
  mockGetSessionFromCtx.mockResolvedValue({
    user: { id: 'user_1' },
    session: { token: 'token_1', activeOrganizationId: 'org_1' },
  });
  const adapter = {
    findOne: vi.fn(async () => null),
    findMany: vi.fn(async () => [{ userId: 'user_1', organizationId: 'org_2', suspended: true }]),
  };
  const internalAdapter = { updateSession: vi.fn() };
  const ctx = {
    path: '/organization/set-active',
    body: { organizationId: 'org_2' },
    context: { adapter, internalAdapter },
  };

  const pinnedHooks = buildRequestHooks({
    logger,
    authConfig: { organizations },
    getAuth: vi.fn(),
  });
  expect(await pinnedHooks.before(ctx)).toBeUndefined();
  expect(adapter.findMany).not.toHaveBeenCalled();

  const tenantHooks = buildRequestHooks({
    logger,
    authConfig: { organizations: { policy: 'tenant', signup: 'open', create: 'auto' } },
    getAuth: vi.fn(),
  });
  await expect(tenantHooks.before(ctx)).rejects.toMatchObject({
    body: { code: 'USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION' },
  });
  // Refused like the endpoint refuses a non-member: the active organization is cleared.
  expect(internalAdapter.updateSession).toHaveBeenCalledWith('token_1', {
    activeOrganizationId: null,
  });
  expect(await tenantHooks.before({ ...ctx, body: { organizationId: 'org_1' } })).toBeUndefined();
});

test('buildRequestHooks gates organization endpoints it does not list as membership-free', async () => {
  mockGetSessionFromCtx.mockResolvedValue({
    user: { id: 'user_1' },
    session: { activeOrganizationId: 'org_2' },
  });
  const adapter = {
    findOne: vi.fn(async () => null),
    findMany: vi.fn(async () => [{ userId: 'user_1', organizationId: 'org_2', suspended: true }]),
  };
  const tenantHooks = buildRequestHooks({
    logger,
    authConfig: { organizations: { policy: 'tenant', signup: 'open', create: 'auto' } },
    getAuth: vi.fn(),
  });
  await expect(
    tenantHooks.before({ path: '/organization/list-teams', query: {}, context: { adapter } })
  ).rejects.toMatchObject({ body: { code: 'USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION' } });
  expect(
    await tenantHooks.before({
      path: '/organization/get-invitation',
      query: { id: 'inv_1' },
      context: { adapter },
    })
  ).toBeUndefined();
  expect(adapter.findMany).toHaveBeenCalledTimes(1);
});

test('buildRequestHooks filters /organization/list under tenant only', async () => {
  mockGetSessionFromCtx.mockResolvedValue({ user: { id: 'user_1' }, session: {} });
  const rows = [
    { userId: 'user_1', organizationId: 'org_1' },
    { userId: 'user_1', organizationId: 'org_2', suspended: true },
  ];
  const adapter = {
    findMany: vi.fn(async ({ where }) =>
      rows.filter((row) => where.every(({ field, value }) => row[field] === value))
    ),
  };
  const ctx = {
    path: '/organization/list',
    json: (value) => value,
    context: { adapter, returned: [{ id: 'org_1' }, { id: 'org_2' }] },
  };

  const pinnedHooks = buildRequestHooks({
    logger,
    authConfig: { organizations },
    getAuth: vi.fn(),
  });
  expect(await pinnedHooks.after(ctx)).toBeUndefined();

  const tenantHooks = buildRequestHooks({
    logger,
    authConfig: { organizations: { policy: 'tenant', signup: 'open', create: 'auto' } },
    getAuth: vi.fn(),
  });
  expect(await tenantHooks.after(ctx)).toEqual([{ id: 'org_1' }]);
});

test('buildRequestHooks does not resolve the BetterAuth instance while assembling', () => {
  const getAuth = vi.fn();
  buildRequestHooks({
    logger,
    authConfig: { magicLink: { enabled: true }, organizations },
    getAuth,
  });
  expect(getAuth).not.toHaveBeenCalled();
});

const twoFactorAuthConfig = {
  authPages: { twoFactor: '/two-factor' },
  magicLink: { enabled: true },
  organizations,
  twoFactor: { enabled: true },
};

// Enough of an endpoint context to reach the challenge; the challenge itself is
// mocked, so only the pending redirect the exit reads matters.
function createEnrolledCtx() {
  return {
    path: '/magic-link/verify',
    context: {
      newSession: { user: { id: 'user_1', twoFactorEnabled: true } },
      responseHeaders: new Headers({ location: 'https://app.example.com/invoices' }),
    },
    redirect: (url) => ({ redirectTo: url }),
    // Stands in for Hono's Response so a returning exit can be told apart from
    // a thrown redirect by shape alone.
    json: (body) => ({ jsonBody: body }),
  };
}

async function catchAfter(hooks, ctx) {
  try {
    return { returned: await hooks.after(ctx) };
  } catch (thrown) {
    return { thrown };
  }
}

beforeEach(() => {
  mockBeginTwoFactorChallenge.mockClear();
});

test('buildRequestHooks challenges an enrolled user on /magic-link/verify when twoFactor and magicLink are enabled', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: twoFactorAuthConfig,
    basePath: '/app',
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });

  const { thrown } = await catchAfter(hooks, createEnrolledCtx());

  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
  expect(thrown.redirectTo).toBe('https://app.example.com/app/two-factor?callbackUrl=%2Finvoices');
});

test('buildRequestHooks threads the 30-day trust lifetime into the challenge when trustDevice is not disabled', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: twoFactorAuthConfig,
    basePath: '/app',
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });

  await catchAfter(hooks, createEnrolledCtx());

  expect(mockBeginTwoFactorChallenge.mock.calls[0][0].trustDeviceMaxAge).toBe(2592000);
});

test('buildRequestHooks threads trustDeviceMaxAge 0 into the challenge when trustDevice is false', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: { ...twoFactorAuthConfig, twoFactor: { enabled: true, trustDevice: false } },
    basePath: '/app',
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });

  await catchAfter(hooks, createEnrolledCtx());

  expect(mockBeginTwoFactorChallenge.mock.calls[0][0].trustDeviceMaxAge).toBe(0);
});

test('buildRequestHooks does not challenge on a path no registration claims', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: twoFactorAuthConfig,
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });

  const ctx = createEnrolledCtx();
  ctx.path = '/get-session';

  expect(await hooks.after(ctx)).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks registers no two factor challenge when twoFactor is disabled', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: { ...twoFactorAuthConfig, twoFactor: { enabled: false } },
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });

  expect(await hooks.after(createEnrolledCtx())).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks registers no two factor challenge when magicLink is disabled', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: { ...twoFactorAuthConfig, magicLink: { enabled: false } },
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });

  expect(await hooks.after(createEnrolledCtx())).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks registers no two factor challenge when authPages.twoFactor is unset', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: { ...twoFactorAuthConfig, authPages: {} },
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });

  expect(await hooks.after(createEnrolledCtx())).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

function createOAuthHooks(mfaTrustedProviderKeys) {
  return buildRequestHooks({
    logger,
    authConfig: {
      ...twoFactorAuthConfig,
      twoFactor: { enabled: true, mfaTrustedProviderKeys },
    },
    basePath: '/app',
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });
}

// BetterAuth hands hooks the route template as ctx.path and the provider key
// as ctx.params.id.
function createOAuthCtx(providerKey) {
  const ctx = createEnrolledCtx();
  ctx.path = '/callback/:id';
  ctx.params = { id: providerKey };
  return ctx;
}

test('buildRequestHooks challenges built-in and GenericOAuth callbacks when no provider is trusted', async () => {
  const hooks = createOAuthHooks([]);

  expect((await catchAfter(hooks, createOAuthCtx('google'))).thrown.redirectTo).toBe(
    'https://app.example.com/app/two-factor?callbackUrl=%2Finvoices'
  );
  expect((await catchAfter(hooks, createOAuthCtx('my-idp'))).thrown.redirectTo).toBe(
    'https://app.example.com/app/two-factor?callbackUrl=%2Finvoices'
  );
  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(2);
});

test('buildRequestHooks skips a trusted built-in provider by its lowercase type key and still challenges a generic provider', async () => {
  const hooks = createOAuthHooks(['google']);

  expect(await hooks.after(createOAuthCtx('google'))).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();

  expect((await catchAfter(hooks, createOAuthCtx('my-idp'))).thrown.redirectTo).toBe(
    'https://app.example.com/app/two-factor?callbackUrl=%2Finvoices'
  );
  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
});

test('buildRequestHooks skips a trusted GenericOAuth provider by its id and still challenges a built-in provider', async () => {
  const hooks = createOAuthHooks(['my-idp']);

  expect(await hooks.after(createOAuthCtx('my-idp'))).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();

  expect((await catchAfter(hooks, createOAuthCtx('google'))).thrown.redirectTo).toBe(
    'https://app.example.com/app/two-factor?callbackUrl=%2Finvoices'
  );
  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
});

test('buildRequestHooks challenges the OAuth callbacks with mfaTrustedProviderKeys unset', async () => {
  const hooks = createOAuthHooks(undefined);

  expect((await catchAfter(hooks, createOAuthCtx('google'))).thrown.redirectTo).toBe(
    'https://app.example.com/app/two-factor?callbackUrl=%2Finvoices'
  );
  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
});

test('buildRequestHooks challenges an OAuth callback with magicLink disabled', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: { ...twoFactorAuthConfig, magicLink: { enabled: false } },
    basePath: '/app',
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });

  expect((await catchAfter(hooks, createOAuthCtx('google'))).thrown.redirectTo).toBe(
    'https://app.example.com/app/two-factor?callbackUrl=%2Finvoices'
  );
  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
});

test('buildRequestHooks challenges no OAuth callback when twoFactor is disabled', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: { ...twoFactorAuthConfig, twoFactor: { enabled: false } },
    basePath: '/app',
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });

  expect(await hooks.after(createOAuthCtx('google'))).toBeUndefined();
  expect(await hooks.after(createOAuthCtx('my-idp'))).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

// /callback/:id also serves account linking, which attaches an account to an
// already signed-in user and redirects without minting a session, so a null
// newSession there is the ordinary linking case and must pass through untouched.
test('buildRequestHooks leaves an account linking callback with no new session untouched', async () => {
  const hooks = createOAuthHooks([]);
  const ctx = createOAuthCtx('google');
  ctx.context.newSession = null;

  const { returned, thrown } = await catchAfter(hooks, ctx);

  expect(thrown).toBeUndefined();
  expect(returned).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

const phoneNumberAuthConfig = {
  ...twoFactorAuthConfig,
  phoneNumber: { enabled: true },
};

function createPhoneHooks(authConfig) {
  return buildRequestHooks({
    logger,
    authConfig,
    basePath: '/app',
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });
}

// An id token posted straight to /sign-in/social, which mints the session in
// the request itself.
function createIdTokenCtx(provider) {
  const ctx = createEnrolledCtx();
  ctx.path = '/sign-in/social';
  ctx.body = { provider, idToken: { token: 'id-token' } };
  return ctx;
}

test('buildRequestHooks challenges an id token sign-in with a JSON response', async () => {
  const hooks = createOAuthHooks([]);

  expect(await hooks.after(createIdTokenCtx('my-idp'))).toEqual({
    jsonBody: { twoFactorRedirect: true, twoFactorMethods: ['totp'] },
  });
  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
});

test('buildRequestHooks skips an id token sign-in for a provider trusted for two-factor', async () => {
  const hooks = createOAuthHooks(['my-idp']);

  expect(await hooks.after(createIdTokenCtx('my-idp'))).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks skips an id token sign-in for a trusted built-in provider by its lowercase type key and still challenges a generic provider', async () => {
  const hooks = createOAuthHooks(['google']);

  expect(await hooks.after(createIdTokenCtx('google'))).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();

  expect(await hooks.after(createIdTokenCtx('my-idp'))).toEqual({
    jsonBody: { twoFactorRedirect: true, twoFactorMethods: ['totp'] },
  });
  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
});

test('buildRequestHooks does not challenge an id token sign-in when twoFactor is disabled', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: { ...twoFactorAuthConfig, twoFactor: { enabled: false } },
    basePath: '/app',
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });

  expect(await hooks.after(createIdTokenCtx('google'))).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks leaves the redirect branch of /sign-in/social untouched', async () => {
  const hooks = createOAuthHooks([]);
  const ctx = createIdTokenCtx('my-idp');
  ctx.body = { provider: 'my-idp', callbackURL: '/home' };
  ctx.context.newSession = null;

  expect(await hooks.after(ctx)).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

function createPhoneVerifyCtx(path = '/phone-number/verify') {
  const ctx = createEnrolledCtx();
  ctx.path = path;
  return ctx;
}

test('buildRequestHooks challenges an enrolled user on /phone-number/verify with a JSON response rather than a redirect', async () => {
  const hooks = createPhoneHooks(phoneNumberAuthConfig);

  const { returned, thrown } = await catchAfter(hooks, createPhoneVerifyCtx());

  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
  expect(thrown).toBeUndefined();
  expect(returned).toEqual({
    jsonBody: { twoFactorRedirect: true, twoFactorMethods: ['totp'] },
  });
});

test('buildRequestHooks claims no phone path other than /phone-number/verify', async () => {
  const hooks = createPhoneHooks(phoneNumberAuthConfig);

  expect(await hooks.after(createPhoneVerifyCtx('/phone-number/send-otp'))).toBeUndefined();
  expect(await hooks.after(createPhoneVerifyCtx('/phone-number/verify-otp'))).toBeUndefined();
  // The plugin's own matcher covers /sign-in/phone-number, so claiming it here
  // would double-fire the challenge rather than close a gap.
  expect(await hooks.after(createPhoneVerifyCtx('/sign-in/phone-number'))).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks registers no phone number challenge when phoneNumber is disabled', async () => {
  const hooks = createPhoneHooks({ ...phoneNumberAuthConfig, phoneNumber: { enabled: false } });

  expect(await hooks.after(createPhoneVerifyCtx())).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks registers no phone number challenge when twoFactor is disabled', async () => {
  const hooks = createPhoneHooks({ ...phoneNumberAuthConfig, twoFactor: { enabled: false } });

  expect(await hooks.after(createPhoneVerifyCtx())).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

// Sign-up and phone-change confirmation reach /phone-number/verify too, and
// neither can be answered by a user holding no two-factor row.
test('buildRequestHooks leaves an unenrolled user on /phone-number/verify untouched', async () => {
  const hooks = createPhoneHooks(phoneNumberAuthConfig);
  const ctx = createPhoneVerifyCtx();
  ctx.context.newSession = { user: { id: 'user_1', twoFactorEnabled: false } };

  const { returned, thrown } = await catchAfter(hooks, ctx);

  expect(thrown).toBeUndefined();
  expect(returned).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
  expect(ctx.context.newSession).toEqual({ user: { id: 'user_1', twoFactorEnabled: false } });
});

// A trusted device already stepped up, so the endpoint's own session-bearing
// response must stand and PhoneNumberVerify must see no flag to navigate on.
test('buildRequestHooks returns no challenge flag on /phone-number/verify when the device is trusted', async () => {
  const hooks = createPhoneHooks(phoneNumberAuthConfig);
  mockBeginTwoFactorChallenge.mockResolvedValueOnce('trusted');

  const { returned, thrown } = await catchAfter(hooks, createPhoneVerifyCtx());

  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
  expect(thrown).toBeUndefined();
  expect(returned).toBeUndefined();
});

// This exit hands the destination to the client, so the registration must not
// pick up the redirect paths' twoFactorPageUrl guard in a later refactor.
test('buildRequestHooks challenges /phone-number/verify with authPages.twoFactor unset', async () => {
  const hooks = createPhoneHooks({ ...phoneNumberAuthConfig, authPages: {} });

  const { returned } = await catchAfter(hooks, createPhoneVerifyCtx());

  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
  expect(returned).toEqual({
    jsonBody: { twoFactorRedirect: true, twoFactorMethods: ['totp'] },
  });
});

const emailOTPAuthConfig = {
  ...twoFactorAuthConfig,
  emailOTP: { enabled: true },
};

function createEmailOtpHooks(authConfig) {
  return buildRequestHooks({
    logger,
    authConfig,
    basePath: '/app',
    baseUrlOrigin: 'https://app.example.com',
    getAuth: vi.fn(),
  });
}

function createEmailOtpVerifyCtx(path = '/sign-in/email-otp') {
  const ctx = createEnrolledCtx();
  ctx.path = path;
  return ctx;
}

test('buildRequestHooks routes /email-otp/send-verification-otp into the send gate when emailOTP is enabled', async () => {
  const auth = createMockAuth({ invitations: [] });
  const hooks = buildRequestHooks({
    logger,
    authConfig: { emailOTP: { enabled: true }, organizations },
    getAuth: () => auth,
  });
  // The OTP route's own success body, not the magic-link route's { status: true }.
  expect(
    await hooks.before({
      path: '/email-otp/send-verification-otp',
      body: { email: 'stranger@example.com' },
    })
  ).toEqual({ success: true });
});

test('buildRequestHooks lets an admitted email through the OTP send gate', async () => {
  const future = new Date(Date.now() + 3600 * 1000).toISOString();
  const auth = createMockAuth({
    invitations: [{ id: 'inv_1', status: 'pending', expiresAt: future }],
  });
  const hooks = buildRequestHooks({
    logger,
    authConfig: { emailOTP: { enabled: true }, organizations },
    getAuth: () => auth,
  });
  expect(
    await hooks.before({
      path: '/email-otp/send-verification-otp',
      body: { email: 'invited@example.com' },
    })
  ).toBeUndefined();
});

test('buildRequestHooks registers no OTP send gate when emailOTP is disabled', async () => {
  const getAuth = vi.fn();
  const hooks = buildRequestHooks({ logger, authConfig: { organizations }, getAuth });
  expect(
    await hooks.before({
      path: '/email-otp/send-verification-otp',
      body: { email: 'stranger@example.com' },
    })
  ).toBeUndefined();
  expect(getAuth).not.toHaveBeenCalled();
});

test('buildRequestHooks challenges an enrolled user on /sign-in/email-otp with a JSON response rather than a redirect', async () => {
  const hooks = createEmailOtpHooks(emailOTPAuthConfig);

  const { returned, thrown } = await catchAfter(hooks, createEmailOtpVerifyCtx());

  expect(mockBeginTwoFactorChallenge).toHaveBeenCalledTimes(1);
  expect(thrown).toBeUndefined();
  expect(returned).toEqual({
    jsonBody: { twoFactorRedirect: true, twoFactorMethods: ['totp'] },
  });
});

test('buildRequestHooks claims no email-otp path other than /sign-in/email-otp', async () => {
  const hooks = createEmailOtpHooks(emailOTPAuthConfig);

  expect(
    await hooks.after(createEmailOtpVerifyCtx('/email-otp/send-verification-otp'))
  ).toBeUndefined();
  expect(await hooks.after(createEmailOtpVerifyCtx('/email-otp/verify-email'))).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks registers no email otp challenge when emailOTP is disabled', async () => {
  const hooks = createEmailOtpHooks({ ...emailOTPAuthConfig, emailOTP: { enabled: false } });

  expect(await hooks.after(createEmailOtpVerifyCtx())).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks registers no email otp challenge when twoFactor is disabled', async () => {
  const hooks = createEmailOtpHooks({ ...emailOTPAuthConfig, twoFactor: { enabled: false } });

  expect(await hooks.after(createEmailOtpVerifyCtx())).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks leaves an unenrolled user on /sign-in/email-otp untouched', async () => {
  const hooks = createEmailOtpHooks(emailOTPAuthConfig);
  const ctx = createEmailOtpVerifyCtx();
  ctx.context.newSession = { user: { id: 'user_1', twoFactorEnabled: false } };

  const { returned, thrown } = await catchAfter(hooks, ctx);

  expect(thrown).toBeUndefined();
  expect(returned).toBeUndefined();
  expect(mockBeginTwoFactorChallenge).not.toHaveBeenCalled();
});

test('buildRequestHooks redirects a ban on /magic-link/verify when magicLink is enabled', async () => {
  const hooks = buildRequestHooks({
    logger,
    authConfig: { magicLink: { enabled: true }, organizations },
    getAuth: vi.fn(),
  });
  const response = await hooks.after({
    path: '/magic-link/verify',
    query: { callbackURL: '/', errorCallbackURL: '/login' },
    request: new Request('https://app.example.com/api/auth/magic-link/verify'),
    context: {
      baseURL: 'https://app.example.com/api/auth',
      isTrustedOrigin: () => true,
      returned: new MockAPIError('FORBIDDEN', { message: 'Banned.', code: 'BANNED_USER' }),
    },
  });
  expect(response.status).toBe(302);
  expect(new URL(response.headers.get('location')).searchParams.get('error')).toBe('BANNED_USER');
});

test('buildRequestHooks does not register the sign-in refused redirect without magicLink', async () => {
  const hooks = buildRequestHooks({ logger, authConfig: { organizations }, getAuth: vi.fn() });
  const response = await hooks.after({
    path: '/magic-link/verify',
    query: { callbackURL: '/', errorCallbackURL: '/login' },
    request: new Request('https://app.example.com/api/auth/magic-link/verify'),
    context: {
      baseURL: 'https://app.example.com/api/auth',
      isTrustedOrigin: () => true,
      returned: new MockAPIError('FORBIDDEN', { message: 'Banned.', code: 'BANNED_USER' }),
    },
  });
  expect(response).toBeUndefined();
});

test('buildRequestHooks caps code sends per address only for apps with a mobile section', async () => {
  const web = createMockAuth();
  const webHooks = buildRequestHooks({
    logger,
    authConfig: { emailOTP: { enabled: true }, organizations },
    getAuth: () => web,
  });
  await webHooks.before({
    path: '/email-otp/send-verification-otp',
    body: { email: 'stranger@example.com' },
  });
  const webAdapter = (await web.$context).adapter;
  expect(webAdapter.count).not.toHaveBeenCalled();

  const phone = createMockAuth();
  const phoneHooks = buildRequestHooks({
    logger,
    authConfig: { emailOTP: { enabled: true }, organizations, mobile: { shells: [] } },
    getAuth: () => phone,
  });
  // Counted ahead of the send gate, which then answers for the unknown address.
  expect(
    await phoneHooks.before({
      path: '/email-otp/send-verification-otp',
      body: { email: 'stranger@example.com' },
    })
  ).toEqual({ success: true });
  const phoneAdapter = (await phone.$context).adapter;
  expect(phoneAdapter.count).toHaveBeenCalledTimes(1);
  expect(phoneAdapter.create).toHaveBeenCalledWith(
    expect.objectContaining({ model: 'verification' })
  );
});
