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

import { vi, beforeEach, describe, expect, test } from 'vitest';
import { getDevError } from '@lowdefy/engine';
import {
  AuthenticationError,
  AuthorizationError,
  TwoFactorEnrolmentRequiredError,
  UserError,
} from '@lowdefy/errors';
import { callerHash, callerStamp, type } from '@lowdefy/helpers';

import isBehindServerBuild from './isBehindServerBuild.js';
import NonJsonResponseError from './NonJsonResponseError.js';
import request from './request.js';
import createMemoryStore from './test/createMemoryStore.js';

let host;

beforeEach(() => {
  host = {
    fetch: vi.fn(),
    onBuildChanged: vi.fn(),
    onCallerChanged: vi.fn(),
    sessionStorage: createMemoryStore(),
  };
});

// The page's lowdefy object: the caller it renders, the host it reaches the
// platform through, where it keeps the last caller stamp, and the web client's
// page unload watch.
function createLowdefy(user, { leaving = false } = {}) {
  return {
    _internal: { host },
    pageUnload: { isLeaving: () => leaving, hold: () => new Promise(() => {}) },
    user,
  };
}

function mockFetchResponse({ ok, status = ok ? 200 : 500, body, headers = {} }) {
  host.fetch = vi.fn(() =>
    Promise.resolve({
      ok,
      status,
      headers: { get: (name) => headers[name] ?? null },
      json: () => Promise.resolve(body),
      text: () => Promise.resolve(type.isString(body) ? body : JSON.stringify(body)),
    })
  );
}

test('request returns the parsed body of a successful response', async () => {
  mockFetchResponse({ ok: true, body: { value: 1 } });
  await expect(request({ lowdefy: createLowdefy(null), url: '/api/test' })).resolves.toEqual({
    value: 1,
  });
});

test('request throws the decoded wire error for an error payload, with its dev error beside it', async () => {
  mockFetchResponse({
    ok: false,
    body: {
      '~e': { name: 'Error', message: 'Something went wrong.', requestId: 'rid-1' },
      devError: { '~e': { name: 'Error', message: 'Session store unreachable.' } },
    },
  });
  let thrown;
  try {
    await request({ lowdefy: createLowdefy(null), url: '/api/test', method: 'POST', body: {} });
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(Error);
  expect(thrown.message).toBe('Something went wrong.');
  expect(thrown.requestId).toBe('rid-1');
  expect(Object.getOwnPropertyNames(thrown)).not.toContain('devError');
  expect(getDevError(thrown).message).toBe('Session store unreachable.');
});

test('request throws the body message for a non-2xx response without an error payload', async () => {
  mockFetchResponse({ ok: false, body: { message: 'Bad gateway.' } });
  await expect(request({ lowdefy: createLowdefy(null), url: '/api/test' })).rejects.toThrow(
    'Bad gateway.'
  );
});

test('request throws a NonJsonResponseError with the status and body start for a plain-text error', async () => {
  mockFetchResponse({
    ok: false,
    status: 500,
    body: 'A server error has occurred\n\nFUNCTION_INVOCATION_FAILED\n\ncpt1::abc-123\n',
  });
  let thrown;
  try {
    await request({ lowdefy: createLowdefy(null), url: '/api/test', method: 'POST', body: {} });
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(NonJsonResponseError);
  expect(thrown.message).toBe('The server could not answer (status 500). Try again.');
  expect(thrown.status).toBe(500);
  expect(thrown.responseText).toBe(
    'A server error has occurred\n\nFUNCTION_INVOCATION_FAILED\n\ncpt1::abc-123'
  );
});

test('request says a 504 with a plain-text body timed out', async () => {
  mockFetchResponse({ ok: false, status: 504, body: 'Gateway Timeout' });
  await expect(request({ lowdefy: createLowdefy(null), url: '/api/test' })).rejects.toThrow(
    'The request timed out. Try again.'
  );
});

test('request says the server request timeout 504, which has no body, timed out', async () => {
  mockFetchResponse({ ok: false, status: 504, body: '' });
  await expect(request({ lowdefy: createLowdefy(null), url: '/api/test' })).rejects.toThrow(
    'The request timed out. Try again.'
  );
});

test('request treats a JSON error body that is not an object as a NonJsonResponseError', async () => {
  mockFetchResponse({ ok: false, status: 502, body: '"Bad gateway"' });
  await expect(request({ lowdefy: createLowdefy(null), url: '/api/test' })).rejects.toBeInstanceOf(
    NonJsonResponseError
  );
});

test.each([
  [401, 'AuthenticationError', 'Authentication required for request "save".', AuthenticationError],
  [403, 'AuthorizationError', 'Request "save" does not exist.', AuthorizationError],
  [
    403,
    'TwoFactorEnrolmentRequiredError',
    'Two-factor enrolment required for request "save".',
    TwoFactorEnrolmentRequiredError,
  ],
  [400, 'UserError', 'Payload does not match the endpoint schema.', UserError],
])(
  'request keeps the class of an expected outcome the server answers itself (%i %s)',
  async (status, name, message, ErrorClass) => {
    mockFetchResponse({ ok: false, status, body: { name, message } });
    let thrown;
    try {
      await request({
        lowdefy: createLowdefy(null),
        url: '/api/request/home/save',
        method: 'POST',
        body: {},
      });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ErrorClass);
    expect(thrown.name).toBe(name);
    expect(thrown.message).toBe(message);
    expect(thrown.isLowdefyError).toBe(true);
  }
);

test('request throws a plain Error for a non-2xx body whose name is not an expected outcome', async () => {
  mockFetchResponse({ ok: false, body: { name: 'constructor', message: 'Upstream failed.' } });
  let thrown;
  try {
    await request({ lowdefy: createLowdefy(null), url: '/api/test' });
  } catch (error) {
    thrown = error;
  }
  expect(thrown.name).toBe('Error');
  expect(thrown.message).toBe('Upstream failed.');
  expect(thrown.isLowdefyError).toBeUndefined();
});

describe('build check', () => {
  const refusal = {
    name: 'UserError',
    message: 'This page is from an earlier version of the app. Reload the page to continue.',
    buildId: 'build-2',
  };

  test('request sends the bundle build id in the x-lowdefy-build header', async () => {
    mockFetchResponse({ ok: true, body: {} });
    await request({
      lowdefy: createLowdefy(null),
      buildId: 'build-1',
      url: '/api/test',
      method: 'POST',
      body: {},
    });
    expect(host.fetch.mock.calls[0][1].headers['x-lowdefy-build']).toBe('build-1');
  });

  test('request sends no x-lowdefy-build header when the bundle has no build id', async () => {
    mockFetchResponse({ ok: true, body: {} });
    await request({ lowdefy: createLowdefy(null), url: '/api/test', method: 'POST', body: {} });
    expect(host.fetch.mock.calls[0][1].headers).not.toHaveProperty('x-lowdefy-build');
  });

  test('request resolves a call answered from a newer build and records that the tab is behind', async () => {
    mockFetchResponse({ ok: true, body: { value: 1 }, headers: { 'x-lowdefy-build': 'build-2' } });
    const lowdefy = { ...createLowdefy(null), buildId: 'build-1' };
    await expect(
      request({ lowdefy, buildId: 'build-1', url: '/api/test', method: 'POST', body: {} })
    ).resolves.toEqual({ value: 1 });
    expect(host.onBuildChanged).not.toHaveBeenCalled();
    expect(lowdefy._internal.serverBuildId).toBe('build-2');
    expect(isBehindServerBuild({ lowdefy })).toBe(true);
  });

  test('request records the server build on an error response too, without reloading', async () => {
    mockFetchResponse({
      ok: false,
      status: 403,
      body: { name: 'AuthorizationError', message: 'Forbidden' },
      headers: { 'x-lowdefy-build': 'build-2' },
    });
    const lowdefy = { ...createLowdefy(null), buildId: 'build-1' };
    await expect(
      request({ lowdefy, buildId: 'build-1', url: '/api/test', method: 'POST', body: {} })
    ).rejects.toBeInstanceOf(AuthorizationError);
    expect(host.onBuildChanged).not.toHaveBeenCalled();
    expect(isBehindServerBuild({ lowdefy })).toBe(true);
  });

  test('request leaves a tab current when the server answers from the same build', async () => {
    mockFetchResponse({ ok: true, body: {}, headers: { 'x-lowdefy-build': 'build-1' } });
    const lowdefy = { ...createLowdefy(null), buildId: 'build-1' };
    await request({ lowdefy, buildId: 'build-1', url: '/api/test', method: 'POST', body: {} });
    expect(isBehindServerBuild({ lowdefy })).toBe(false);
  });

  test('request keeps the last server build when a response names none', async () => {
    mockFetchResponse({ ok: true, body: {} });
    const lowdefy = { ...createLowdefy(null), buildId: 'build-1' };
    lowdefy._internal.serverBuildId = 'build-2';
    await request({ lowdefy, buildId: 'build-1', url: '/api/test', method: 'POST', body: {} });
    expect(lowdefy._internal.serverBuildId).toBe('build-2');
  });

  test('request reloads and never settles when the server refuses a call to a request the current build lacks', async () => {
    mockFetchResponse({ ok: false, status: 409, body: refusal });
    const settled = vi.fn();
    request({
      lowdefy: createLowdefy(null),
      buildId: 'build-1',
      url: '/api/test',
      method: 'POST',
      body: {},
    }).then(settled, settled);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.onBuildChanged).toHaveBeenCalledTimes(1);
    expect(settled).not.toHaveBeenCalled();
  });

  test('request throws the refusal as a UserError once the tab has already reloaded for that build', async () => {
    host.sessionStorage.set('lowdefy.reloadedForBuild', 'build-2');
    mockFetchResponse({ ok: false, status: 409, body: refusal });
    await expect(
      request({
        lowdefy: createLowdefy(null),
        buildId: 'build-1',
        url: '/api/test',
        method: 'POST',
        body: {},
      })
    ).rejects.toBeInstanceOf(UserError);
    expect(host.onBuildChanged).not.toHaveBeenCalled();
  });

  describe('a 401 with no user rendered', () => {
    const body = { name: 'AuthenticationError', message: 'Authentication required.' };
    const call = ({ buildId = 'build-1' } = {}) =>
      request({
        lowdefy: createLowdefy(null),
        buildId,
        url: '/api/test',
        method: 'POST',
        body: {},
      });

    test('from another build reloads once and never settles, then throws', async () => {
      const response = { ok: false, status: 401, body, headers: { 'x-lowdefy-build': 'build-2' } };
      mockFetchResponse(response);
      const settled = vi.fn();
      call().then(settled, settled);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(host.onBuildChanged.mock.calls).toEqual([[{ serverBuildId: 'build-2' }]]);
      expect(settled).not.toHaveBeenCalled();
      mockFetchResponse(response);
      await expect(call()).rejects.toBeInstanceOf(AuthenticationError);
      expect(host.onBuildChanged).toHaveBeenCalledTimes(1);
    });

    test('from the same build is thrown', async () => {
      mockFetchResponse({
        ok: false,
        status: 401,
        body,
        headers: { 'x-lowdefy-build': 'build-1' },
      });
      await expect(call()).rejects.toBeInstanceOf(AuthenticationError);
      expect(host.onBuildChanged).not.toHaveBeenCalled();
    });

    test('to a call that named no build is thrown', async () => {
      mockFetchResponse({
        ok: false,
        status: 401,
        body,
        headers: { 'x-lowdefy-build': 'build-2' },
      });
      await expect(call({ buildId: null })).rejects.toBeInstanceOf(AuthenticationError);
      expect(host.onBuildChanged).not.toHaveBeenCalled();
    });
  });

  test('request does not reload for an error response other than a build refusal', async () => {
    mockFetchResponse({ ok: false, status: 403, body: { ...refusal, name: 'AuthorizationError' } });
    await expect(
      request({
        lowdefy: createLowdefy(null),
        buildId: 'build-1',
        url: '/api/test',
        method: 'POST',
        body: {},
      })
    ).rejects.toBeInstanceOf(AuthorizationError);
    expect(host.onBuildChanged).not.toHaveBeenCalled();
  });
});

describe('caller check', () => {
  const userA = { id: 'user_a', organization_id: 'org_1', roles: ['editor'] };

  async function expectReloadWithoutSettling(args) {
    const settled = vi.fn();
    request(args).then(settled, settled);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(host.onCallerChanged).toHaveBeenCalledTimes(1);
    expect(settled).not.toHaveBeenCalled();
  }

  test('request returns the response when the server answered as the rendered caller', async () => {
    mockFetchResponse({
      ok: true,
      body: { value: 1 },
      headers: { 'x-lowdefy-caller': callerHash({ user: userA }) },
    });
    await expect(
      request({ url: '/api/request/p/r', lowdefy: createLowdefy(userA) })
    ).resolves.toEqual({ value: 1 });
    expect(host.onCallerChanged).not.toHaveBeenCalled();
  });

  test('request reloads when the server answered as another person', async () => {
    mockFetchResponse({
      ok: true,
      body: { value: 1 },
      headers: {
        'x-lowdefy-caller': callerHash({ user: { id: 'user_b', organization_id: 'org_1' } }),
      },
    });
    await expectReloadWithoutSettling({ url: '/api/request/p/r', lowdefy: createLowdefy(userA) });
  });

  test('request reloads when the server answered in another organization', async () => {
    mockFetchResponse({
      ok: true,
      body: { value: 1 },
      headers: {
        'x-lowdefy-caller': callerHash({ user: { id: 'user_a', organization_id: 'org_2' } }),
      },
    });
    await expectReloadWithoutSettling({ url: '/api/request/p/r', lowdefy: createLowdefy(userA) });
  });

  test('request does not reload on an anonymous page whose caller stays anonymous', async () => {
    mockFetchResponse({ ok: true, body: { value: 1 }, headers: { 'x-lowdefy-caller': '' } });
    await expect(
      request({ url: '/api/request/p/r', lowdefy: createLowdefy(null) })
    ).resolves.toEqual({ value: 1 });
    expect(host.onCallerChanged).not.toHaveBeenCalled();
  });

  test('request throws an AuthenticationError on a second difference within the reload interval', async () => {
    host.sessionStorage.set('lowdefy.reloadedForCaller', String(Date.now()));
    mockFetchResponse({ ok: true, body: { value: 1 }, headers: { 'x-lowdefy-caller': '' } });
    await expect(
      request({ url: '/api/request/p/r', lowdefy: createLowdefy(userA) })
    ).rejects.toBeInstanceOf(AuthenticationError);
    expect(host.onCallerChanged).not.toHaveBeenCalled();
  });

  test('request reloads on a 401 while the page renders a user', async () => {
    mockFetchResponse({
      ok: false,
      status: 401,
      body: { name: 'AuthenticationError', message: 'Authentication required.' },
    });
    await expectReloadWithoutSettling({ url: '/api/endpoints/e', lowdefy: createLowdefy(userA) });
  });

  test('request throws a 401 as today when the page renders no user', async () => {
    mockFetchResponse({
      ok: false,
      status: 401,
      body: { name: 'AuthenticationError', message: 'Authentication required.' },
      headers: { 'x-lowdefy-caller': '' },
    });
    await expect(
      request({ url: '/api/request/p/r', lowdefy: createLowdefy(null) })
    ).rejects.toBeInstanceOf(AuthenticationError);
    expect(host.onCallerChanged).not.toHaveBeenCalled();
  });

  test('request reloads on a request 403 and throws an endpoint 403', async () => {
    const body = { name: 'AuthorizationError', message: 'Request "r" does not exist.' };
    const headers = { 'x-lowdefy-caller': callerHash({ user: userA }) };
    mockFetchResponse({ ok: false, status: 403, body, headers });
    await expectReloadWithoutSettling({
      url: '/api/request/p/r',
      reloadOnAuthorizationError: true,
      lowdefy: createLowdefy(userA),
    });
    host.sessionStorage = createMemoryStore();
    host.onCallerChanged.mockClear();
    mockFetchResponse({ ok: false, status: 403, body, headers });
    await expect(
      request({
        url: '/api/endpoints/e',
        reloadOnAuthorizationError: false,
        lowdefy: createLowdefy(userA),
      })
    ).rejects.toBeInstanceOf(AuthorizationError);
    expect(host.onCallerChanged).not.toHaveBeenCalled();
  });

  test('request never reloads on a two-factor enrolment refusal', async () => {
    mockFetchResponse({
      ok: false,
      status: 403,
      body: { name: 'TwoFactorEnrolmentRequiredError', message: 'Enrol a second factor.' },
      headers: { 'x-lowdefy-caller': callerHash({ user: userA }) },
    });
    await expect(
      request({
        url: '/api/request/p/r',
        reloadOnAuthorizationError: true,
        lowdefy: createLowdefy(userA),
      })
    ).rejects.toBeInstanceOf(TwoFactorEnrolmentRequiredError);
    expect(host.onCallerChanged).not.toHaveBeenCalled();
  });

  test('request keeps the stamp of a response answered as the rendered caller', async () => {
    // The fixed vector callerStamp's own tests pin, so server and client agree.
    const user = { id: 'user_1', organization_id: 'org_1', roles: ['admin', 'editor'] };
    const lowdefy = createLowdefy(user);
    mockFetchResponse({
      ok: true,
      body: { value: 1 },
      headers: {
        'x-lowdefy-caller':
          '82e92667feb5824d; session=3a1d7b6848ba4816; roles=228d50a09b1b1e2b; memberships=476954726056d64d',
      },
    });
    await expect(request({ url: '/api/request/p/r', lowdefy })).resolves.toEqual({ value: 1 });
    expect(host.onCallerChanged).not.toHaveBeenCalled();
    expect(lowdefy._internal.callerStamp).toEqual({
      caller: '82e92667feb5824d',
      session: '3a1d7b6848ba4816',
      roles: '228d50a09b1b1e2b',
      memberships: '476954726056d64d',
    });
  });

  test('request reloads when the server answered the rendered caller with other roles', async () => {
    const lowdefy = createLowdefy(userA);
    mockFetchResponse({
      ok: true,
      body: { value: 1 },
      headers: { 'x-lowdefy-caller': callerStamp({ user: { ...userA, roles: ['admin'] } }) },
    });
    await expectReloadWithoutSettling({ url: '/api/request/p/r', lowdefy });
    expect(lowdefy._internal.callerStamp).toBeUndefined();
  });

  test('request throws an AuthenticationError on a second roles difference within the reload interval', async () => {
    host.sessionStorage.set('lowdefy.reloadedForCaller', String(Date.now()));
    mockFetchResponse({
      ok: true,
      body: { value: 1 },
      headers: { 'x-lowdefy-caller': callerStamp({ user: { ...userA, roles: [] } }) },
    });
    await expect(
      request({ url: '/api/request/p/r', lowdefy: createLowdefy(userA) })
    ).rejects.toThrow('The server answered with different roles than this page shows.');
    expect(host.onCallerChanged).not.toHaveBeenCalled();
  });

  test('request does not reload when only the session or memberships changed, and keeps the new stamp', async () => {
    const lowdefy = createLowdefy(userA);
    const first = callerStamp({
      user: userA,
      authSession: { id: 'session_1', memberOrganizationIds: ['org_1'] },
    });
    const second = callerStamp({
      user: userA,
      authSession: { id: 'session_2', memberOrganizationIds: ['org_1', 'org_2'] },
    });
    mockFetchResponse({ ok: true, body: { value: 1 }, headers: { 'x-lowdefy-caller': first } });
    await request({ url: '/api/request/p/r', lowdefy });
    const firstStamp = lowdefy._internal.callerStamp;
    mockFetchResponse({ ok: true, body: { value: 2 }, headers: { 'x-lowdefy-caller': second } });
    await expect(request({ url: '/api/request/p/r', lowdefy })).resolves.toEqual({ value: 2 });
    expect(host.onCallerChanged).not.toHaveBeenCalled();
    expect(lowdefy._internal.callerStamp.caller).toBe(firstStamp.caller);
    expect(lowdefy._internal.callerStamp.roles).toBe(firstStamp.roles);
    expect(lowdefy._internal.callerStamp.session).not.toBe(firstStamp.session);
    expect(lowdefy._internal.callerStamp.memberships).not.toBe(firstStamp.memberships);
  });

  test('request keeps the last stamp when a response carries no caller header', async () => {
    const lowdefy = createLowdefy(userA);
    const stamp = { caller: 'kept', session: null, roles: null, memberships: null };
    lowdefy._internal.callerStamp = stamp;
    mockFetchResponse({ ok: true, body: { value: 1 } });
    await request({ url: '/api/request/p/r', lowdefy });
    expect(lowdefy._internal.callerStamp).toBe(stamp);
  });

  test('request keeps an anonymous stamp on an anonymous page', async () => {
    const lowdefy = createLowdefy(null);
    mockFetchResponse({ ok: true, body: { value: 1 }, headers: { 'x-lowdefy-caller': '' } });
    await request({ url: '/api/request/p/r', lowdefy });
    expect(lowdefy._internal.callerStamp).toEqual({
      caller: '',
      session: null,
      roles: null,
      memberships: null,
    });
  });
});

describe('bearer transport', () => {
  function createBearerLowdefy({ token, user = null }) {
    let held = token;
    host.authTransport = 'bearer';
    host.tokenStore = {
      get: vi.fn(() => held),
      set: vi.fn(),
      clear: vi.fn(async () => {
        held = null;
      }),
    };
    return createLowdefy(user);
  }

  test('request sends the held token as an Authorization header', async () => {
    mockFetchResponse({ ok: true, body: {} });
    await request({
      lowdefy: createBearerLowdefy({ token: 'session.sig' }),
      buildId: 'build-1',
      url: '/api/test',
      method: 'POST',
      body: {},
    });
    expect(host.fetch.mock.calls[0][1].headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer session.sig',
      'x-lowdefy-build': 'build-1',
    });
  });

  test('request sends no Authorization header while a bearer host holds no token', async () => {
    mockFetchResponse({ ok: true, body: {} });
    await request({ lowdefy: createBearerLowdefy({ token: null }), url: '/api/test', body: {} });
    expect(host.fetch.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
  });

  test('a 401 to a call that sent the token clears it, calls onCallerChanged and never settles', async () => {
    mockFetchResponse({
      ok: false,
      status: 401,
      body: { name: 'AuthenticationError', message: 'Authentication required.' },
      headers: { 'x-lowdefy-caller': '' },
    });
    const lowdefy = createBearerLowdefy({ token: 'session.sig', user: { id: 'user_a' } });
    const settled = vi.fn();
    request({ lowdefy, url: '/api/request/home/list', method: 'POST', body: {} }).then(
      settled,
      settled
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).not.toHaveBeenCalled();
    expect(host.tokenStore.clear).toHaveBeenCalledTimes(1);
    expect(host.tokenStore.get()).toBe(null);
    expect(host.onCallerChanged.mock.calls).toEqual([
      [{ caller: '', session: null, roles: null, memberships: null }],
    ]);
  });

  test('a 401 to a call that sent no token is thrown as an AuthenticationError', async () => {
    mockFetchResponse({
      ok: false,
      status: 401,
      body: { name: 'AuthenticationError', message: 'Authentication required.' },
    });
    await expect(
      request({ lowdefy: createBearerLowdefy({ token: null }), url: '/api/test', body: {} })
    ).rejects.toBeInstanceOf(AuthenticationError);
    expect(host.tokenStore.clear).not.toHaveBeenCalled();
    expect(host.onCallerChanged).not.toHaveBeenCalled();
  });

  test('a 403 to a call that sent the token keeps it', async () => {
    mockFetchResponse({
      ok: false,
      status: 403,
      body: { name: 'AuthorizationError', message: 'Endpoint "save" does not exist.' },
    });
    await expect(
      request({ lowdefy: createBearerLowdefy({ token: 'session.sig' }), url: '/api/test' })
    ).rejects.toBeInstanceOf(AuthorizationError);
    expect(host.tokenStore.clear).not.toHaveBeenCalled();
  });
});

describe('page unload', () => {
  test('request never settles when the browser cancels its fetch as the page leaves', async () => {
    host.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    const settled = vi.fn();
    request({ lowdefy: createLowdefy(null, { leaving: true }), url: '/api/test' }).then(
      settled,
      settled
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).not.toHaveBeenCalled();
  });

  test('request never settles when the browser cancels the body read as the page leaves', async () => {
    host.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: () => Promise.reject(new TypeError('Load failed')),
      })
    );
    const settled = vi.fn();
    request({ lowdefy: createLowdefy(null, { leaving: true }), url: '/api/test' }).then(
      settled,
      settled
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).not.toHaveBeenCalled();
  });

  test('request throws a network failure while the page stays open', async () => {
    host.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(request({ lowdefy: createLowdefy(null), url: '/api/test' })).rejects.toThrow(
      'Failed to fetch'
    );
  });

  test('request still throws a server error response while the page unloads', async () => {
    mockFetchResponse({ ok: false, body: { message: 'Bad gateway.' } });
    await expect(
      request({ lowdefy: createLowdefy(null, { leaving: true }), url: '/api/test' })
    ).rejects.toThrow('Bad gateway.');
  });
});

describe('read-only view', () => {
  const user = { id: 'user_a', organization_id: 'org_1', roles: ['editor'] };
  const refusal = {
    name: 'AuthorizationError',
    message: 'This connection is read-only. Reconnect with write access to make changes.',
    code: 'view_write_required',
  };

  test.each([
    { call: 'a page request', reloadOnAuthorizationError: true },
    { call: 'an endpoint call', reloadOnAuthorizationError: false },
  ])(
    'request throws the reconnect message for $call refused with view_write_required, and tells the host of no caller change',
    async ({ reloadOnAuthorizationError }) => {
      mockFetchResponse({ ok: false, status: 403, body: refusal });
      let thrown;
      try {
        await request({
          lowdefy: createLowdefy(user),
          method: 'POST',
          reloadOnAuthorizationError,
          url: '/api/request/p/save',
        });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(AuthorizationError);
      expect(thrown.message).toEqual(refusal.message);
      expect(thrown.code).toEqual('view_write_required');
      expect(host.onCallerChanged).not.toHaveBeenCalled();
      expect(host.onBuildChanged).not.toHaveBeenCalled();
      expect(host.fetch).toHaveBeenCalledTimes(1);
    }
  );
});
