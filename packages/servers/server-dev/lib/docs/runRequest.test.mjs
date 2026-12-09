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

// runRequest reads build artifacts, builds a Lowdefy context and calls
// callRequest - all three only exist in a running server directory, so mock
// them and leave only runRequest's own validation and pass-through under test.
const mockCallRequest = vi.fn();
const mockReadBuildArtifact = vi.fn();
const mockIsWriteRequestsAllowed = vi.fn();
const mockCreateLowdefyContext = vi.fn();
const mockLoggerInfo = vi.fn();

vi.doMock('@lowdefy/api', () => ({
  callRequest: mockCallRequest,
}));
vi.doMock('./readBuildArtifact.js', () => ({
  default: mockReadBuildArtifact,
}));
vi.doMock('./isWriteRequestsAllowed.js', () => ({
  default: mockIsWriteRequestsAllowed,
}));
vi.doMock('../server/createLowdefyContext.js', () => ({
  default: mockCreateLowdefyContext,
}));
const mockBuildPageIfNeeded = vi.fn();
const mockSyncBuildSignals = vi.fn(() => ({
  registry: { home: { pageId: 'home', refPath: 'pages/home.yaml' } },
  eventCounter: 0,
  generation: 1,
}));
vi.doMock('../server/jitPageBuilder.js', () => ({
  default: mockBuildPageIfNeeded,
  syncBuildSignals: mockSyncBuildSignals,
}));
const mockReviewPage = vi.fn();
vi.doMock('./reviewPage.js', () => ({
  default: mockReviewPage,
}));
// A data set caller loads a data set into the dev server's memory store; both
// are mocked so the test checks which database the request runs on.
const mockReadDataSet = vi.fn();
const mockOpenDataSession = vi.fn();
// readDataSet is mocked, so the plugin connection map it would take is never read.
vi.doMock('./readConnectionPlugins.js', () => ({ default: async () => ({}) }));
vi.doMock('@lowdefy/test-utils/dataSets', async (importOriginal) => ({
  ...(await importOriginal()),
  getDataStore: async () => ({}),
  openDataSession: mockOpenDataSession,
  readDataSet: mockReadDataSet,
}));
vi.doMock('./readDevAuthMode.js', () => ({
  default: () => ({ authConfigured: true, mockUserActive: false }),
}));

function mockRequestType({ requestType, meta }) {
  mockReadBuildArtifact.mockImplementation(({ name }) => {
    if (name === 'plugins/requestSchemas.json') {
      return { [requestType]: { meta } };
    }
    return { type: requestType };
  });
}

const { ConfigError, UserError } = await import('@lowdefy/errors');
const { default: runRequest } = await import('./runRequest.js');

const honoContext = { req: { path: '/lowdefy-docs/mcp' } };

beforeEach(() => {
  vi.clearAllMocks();
  mockReadBuildArtifact.mockImplementation(({ name }) => {
    if (name === 'plugins/requestSchemas.json') {
      return { MongoDBFind: { meta: { checkRead: true, checkWrite: false } } };
    }
    if (name === 'pageRegistry.json') {
      return { home: { pageId: 'home', refPath: 'pages/home.yaml' }, other: { pageId: 'other' } };
    }
    return { type: 'MongoDBFind' };
  });
  mockIsWriteRequestsAllowed.mockResolvedValue(false);
  mockCreateLowdefyContext.mockResolvedValue({ logger: { info: mockLoggerInfo } });
  mockCallRequest.mockResolvedValue({ id: 'requests', response: [{ _id: 1 }] });
  mockBuildPageIfNeeded.mockResolvedValue(true);
  mockReviewPage.mockResolvedValue('current');
});

test('runRequest passes a user object to createLowdefyContext', async () => {
  const user = { roles: ['admin'], organization_id: 'org_1' };

  const result = await runRequest({
    pageId: 'home',
    requestId: 'get_rows',
    user,
    honoContext,
  });

  expect(mockCreateLowdefyContext).toHaveBeenCalledWith({ c: honoContext, user });
  expect(result.refused).toBe(false);
  expect(result.response).toEqual([{ _id: 1 }]);
});

test('runRequest logs the user it ran the request as', async () => {
  const user = { roles: ['admin'] };

  await runRequest({ pageId: 'home', requestId: 'get_rows', user, honoContext });

  expect(mockLoggerInfo).toHaveBeenCalledWith({
    event: 'agent_run_request',
    pageId: 'home',
    requestId: 'get_rows',
    user,
  });
});

test('runRequest throws a UserError when user is neither an object nor a data set user', async () => {
  await expect(
    runRequest({ pageId: 'home', requestId: 'get_rows', user: 'admin', honoContext })
  ).rejects.toThrow(UserError);
  await expect(
    runRequest({ pageId: 'home', requestId: 'get_rows', user: ['admin'], honoContext })
  ).rejects.toThrow(/run_request: "user" should be a user object/);
  expect(mockCreateLowdefyContext).not.toHaveBeenCalled();
});

test('runRequest builds a context with an undefined user when user is omitted', async () => {
  const result = await runRequest({ pageId: 'home', requestId: 'get_rows', honoContext });

  expect(mockCreateLowdefyContext).toHaveBeenCalledWith({ c: honoContext, user: undefined });
  expect(mockLoggerInfo).toHaveBeenCalledWith({
    event: 'agent_run_request',
    pageId: 'home',
    requestId: 'get_rows',
    user: undefined,
  });
  expect(result).toEqual({ refused: false, id: 'requests', response: [{ _id: 1 }] });
});

test('runRequest refuses a write request for an impersonated caller too', async () => {
  mockReadBuildArtifact.mockImplementation(({ name }) => {
    if (name === 'plugins/requestSchemas.json') {
      return { MongoDBInsertOne: { meta: { checkWrite: true } } };
    }
    return { type: 'MongoDBInsertOne' };
  });

  const result = await runRequest({
    pageId: 'home',
    requestId: 'insert_row',
    user: { roles: ['admin'] },
    honoContext,
  });

  expect(result.refused).toBe(true);
  expect(mockCreateLowdefyContext).not.toHaveBeenCalled();
});

test('runRequest refuses a request type that declares neither a read nor a write, such as an HTTP call', async () => {
  mockRequestType({ requestType: 'AxiosHttp', meta: { checkRead: false, checkWrite: false } });

  const result = await runRequest({ pageId: 'home', requestId: 'send_message', honoContext });

  expect(result).toEqual({
    refused: true,
    reason:
      'Request type "AxiosHttp" does not declare a read (checkRead: true), so it may write or reach an outside service, and agent write access is disabled.',
    howToEnable:
      'Pass "data" to run it on a data set\'s own database, which needs no opt-in, or set cli.agentTools.allowWriteRequests: true in lowdefy.yaml (dev only).',
  });
  expect(mockCallRequest).not.toHaveBeenCalled();
});

test('runRequest runs a write request on a data set without agent write access', async () => {
  mockRequestType({
    requestType: 'MongoDBInsertOne',
    meta: { checkRead: false, checkWrite: true },
  });
  const session = { id: 'session1', state: 'open' };
  const close = vi.fn(async () => {});
  mockReadDataSet.mockResolvedValue({ name: 'crm', users: { member: { id: 'u_member' } } });
  mockOpenDataSession.mockResolvedValue({ cookie: 'session1', session, close });

  const result = await runRequest({
    pageId: 'home',
    requestId: 'insert_row',
    user: 'member',
    data: 'crm',
    honoContext,
  });

  expect(result.refused).toBe(false);
  expect(mockCallRequest).toHaveBeenCalledTimes(1);
  expect(mockCreateLowdefyContext).toHaveBeenCalledWith(
    expect.objectContaining({ dataSession: session })
  );
  expect(mockIsWriteRequestsAllowed).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(1);
});

test('runRequest notes stale config when the page changed but the dev server has not rebuilt it', async () => {
  mockReviewPage.mockResolvedValue('edited');

  const result = await runRequest({ pageId: 'home', requestId: 'get_rows', honoContext });

  expect(result.response).toEqual([{ _id: 1 }]);
  expect(result.staleConfig).toContain('has not rebuilt it yet');
});

test('runRequest does not note stale config for a page that is current', async () => {
  const result = await runRequest({ pageId: 'home', requestId: 'get_rows', honoContext });

  expect(result.staleConfig).toBeUndefined();
});

test('runRequest throws a UserError when saveResponse is not a boolean', async () => {
  await expect(
    runRequest({ pageId: 'home', requestId: 'get_rows', saveResponse: 1, honoContext })
  ).rejects.toThrow(UserError);
  expect(mockBuildPageIfNeeded).not.toHaveBeenCalled();
});

test('runRequest notes stale config on a request that fails', async () => {
  mockReviewPage.mockResolvedValue('edited');
  mockCallRequest.mockRejectedValue(new Error('connect ECONNREFUSED'));

  const result = await runRequest({ pageId: 'home', requestId: 'get_rows', honoContext });

  expect(result.error.message).toBe('connect ECONNREFUSED');
  expect(result.staleConfig).toContain('ran the previous config');
});

test('runRequest reviews only the page it ran', async () => {
  await runRequest({ pageId: 'home', requestId: 'get_rows', honoContext });

  expect(mockReviewPage).toHaveBeenCalledTimes(1);
  expect(mockReviewPage).toHaveBeenCalledWith(
    expect.objectContaining({
      pageId: 'home',
      entry: { pageId: 'home', refPath: 'pages/home.yaml' },
    })
  );
});
