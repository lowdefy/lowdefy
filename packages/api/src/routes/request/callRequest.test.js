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
import { operatorsServer } from '@lowdefy/operators-js';

import callRequest from './callRequest.js';
import testContext from '../../test/testContext.js';

import {
  AuthenticationError,
  AuthorizationError,
  ConfigError,
  RequestError,
  UserError,
} from '@lowdefy/errors';

const { _date, _payload, _secret, _user } = operatorsServer;

console.error = () => {};

const mockReadConfigFile = vi.fn();
const mockTestRequest = vi.fn();
const mockTestRequestCheckRead = vi.fn();
const mockTestRequestCheckWrite = vi.fn();

mockTestRequest.schema = {
  type: 'object',
  properties: {
    schemaPropString: {
      type: 'string',
    },
  },
};
mockTestRequestCheckRead.schema = {};
mockTestRequestCheckWrite.schema = {};

mockTestRequest.meta = {
  checkRead: false,
  checkWrite: false,
};
mockTestRequestCheckRead.meta = {
  checkRead: true,
  checkWrite: false,
};
mockTestRequestCheckWrite.meta = {
  checkRead: false,
  checkWrite: true,
};

const connections = {
  TestConnection: {
    schema: {
      type: 'object',
      properties: {
        schemaPropString: {
          type: 'string',
        },
      },
    },
    requests: {
      TestRequest: mockTestRequest,
      TestRequestCheckRead: mockTestRequestCheckRead,
      TestRequestCheckWrite: mockTestRequestCheckWrite,
    },
  },
  TestTenantConnection: {
    meta: { tenant: true },
    schema: {},
    requests: {
      TestRequest: mockTestRequest,
      TestRequestCheckWrite: mockTestRequestCheckWrite,
    },
  },
};

const operators = {
  _date,
  _payload,
  _secret,
  _user,
  _throw_test: () => {
    throw new Error('Test error.');
  },
};

const secrets = {
  CONNECTION: 'connectionSecret',
  REQUEST: 'requestSecret',
};

const context = testContext({
  connections,
  readConfigFile: mockReadConfigFile,
  operators,
  secrets,
});
const authenticatedContext = testContext({
  connections,
  readConfigFile: mockReadConfigFile,
  operators,
  secrets,
  user: { id: 'id' },
});

const defaultParams = {
  pageId: 'pageId',
  payload: {},
  requestId: 'requestId',
};

const defaultReadConfigImp =
  ({
    connectionConfig = {
      id: 'connection:testConnection',
      type: 'TestConnection',
      connectionId: 'testConnection',
      properties: {
        connectionProperty: 'connectionProperty',
      },
    },
    requestConfig = {
      id: 'request:pageId:requestId',
      type: 'TestRequest',
      requestId: 'requestId',
      pageId: 'pageId',
      connectionId: 'testConnection',
      auth: { public: true },
      properties: {
        requestProperty: 'requestProperty',
      },
    },
  } = {}) =>
  (path) => {
    if (path === 'connections/testConnection.json') {
      return connectionConfig;
    }
    if (path === 'pages/pageId/requests/requestId.json') {
      return requestConfig;
    }
    return null;
  };

const defaultResolverImp = ({ request, connection }) => ({
  request,
  connection,
});

beforeEach(() => {
  mockReadConfigFile.mockReset();
  mockTestRequest.mockReset();
  mockTestRequestCheckRead.mockReset();
  mockTestRequestCheckWrite.mockReset();
});

test('call request, public auth', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  mockTestRequest.mockImplementation(defaultResolverImp);
  const res = await callRequest(context, defaultParams);
  expect(res).toEqual({
    id: 'request:pageId:requestId',
    response: {
      connection: {
        connectionProperty: 'connectionProperty',
      },
      request: {
        requestProperty: 'requestProperty',
      },
    },
    success: true,
    type: 'TestRequest',
  });
});

test('callRequest sets context requestId, so an error the request raises names it', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  mockTestRequest.mockImplementation(defaultResolverImp);
  const requestContext = testContext({
    connections,
    readConfigFile: mockReadConfigFile,
    operators,
    secrets,
  });
  await callRequest(requestContext, { ...defaultParams, blockId: 'blockId' });
  expect(requestContext.requestId).toEqual('requestId');
  expect(requestContext.pageId).toEqual('pageId');
  expect(requestContext.blockId).toEqual('blockId');
});

test('call request, protected auth with user', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequest',
        requestId: 'requestId',
        connectionId: 'testConnection',
        auth: { public: false },
        properties: {
          requestProperty: 'requestProperty',
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  const res = await callRequest(authenticatedContext, defaultParams);
  expect(res).toEqual({
    id: 'request:pageId:requestId',
    response: {
      connection: {
        connectionProperty: 'connectionProperty',
      },
      request: {
        requestProperty: 'requestProperty',
      },
    },
    success: true,
    type: 'TestRequest',
  });
});

test('call request, protected auth without user throws AuthenticationError', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequest',
        requestId: 'requestId',
        connectionId: 'testConnection',
        auth: { public: false },
        properties: {
          requestProperty: 'requestProperty',
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(AuthenticationError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow(
    'Authentication required for request "requestId".'
  );
});

test('call request, protected auth with user missing the required roles stays opaque', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequest',
        requestId: 'requestId',
        connectionId: 'testConnection',
        auth: { public: false, roles: ['admin'] },
        properties: {
          requestProperty: 'requestProperty',
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(authenticatedContext, defaultParams)).rejects.toThrow(
    AuthorizationError
  );
  await expect(callRequest(authenticatedContext, defaultParams)).rejects.toThrow(
    'Request "requestId" does not exist.'
  );
});

test('request does not exist', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  mockTestRequest.mockImplementation(defaultResolverImp);
  const params = {
    pageId: 'pageId',
    payload: {},
    requestId: 'doesNotExist',
  };
  await expect(callRequest(context, params)).rejects.toThrow(ConfigError);
  await expect(callRequest(context, params)).rejects.toThrow(
    'Request "doesNotExist" does not exist.'
  );
});

test('a request the current build lacks, called from another build, is refused as from another build', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  const otherBuildContext = testContext({
    appMeta: { buildId: 'build-2' },
    connections,
    headers: { 'x-lowdefy-build': 'build-1' },
    readConfigFile: mockReadConfigFile,
    operators,
    secrets,
  });
  const call = callRequest(otherBuildContext, { ...defaultParams, requestId: 'doesNotExist' });
  await expect(call).rejects.toThrow(UserError);
  await expect(call).rejects.toMatchObject({ buildId: 'build-2' });
});

test('a request the current build has runs for a call from another build', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  mockTestRequest.mockImplementation(defaultResolverImp);
  const otherBuildContext = testContext({
    appMeta: { buildId: 'build-2' },
    connections,
    headers: { 'x-lowdefy-build': 'build-1' },
    readConfigFile: mockReadConfigFile,
    operators,
    secrets,
  });
  const res = await callRequest(otherBuildContext, defaultParams);
  expect(res.success).toBe(true);
});

test('request does not have a connectionId', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequest',
        requestId: 'requestId',
        auth: { public: true },
        properties: {
          requestProperty: 'requestProperty',
        },
      },
    })
  );

  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(ConfigError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow('Connection id is missing.');
});

test('request is not a valid request type', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'InvalidType',
        requestId: 'requestId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {
          requestProperty: 'requestProperty',
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(ConfigError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow(
    'Request type "InvalidType" can not be found.'
  );
});

test('connection does not exist', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'InvalidType',
        requestId: 'requestId',
        connectionId: 'doesNotExist',
        auth: { public: true },
        properties: {
          requestProperty: 'requestProperty',
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(ConfigError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow(
    'Connection "doesNotExist" does not exist.'
  );
});

test('connection does not have correct type', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'OtherConnection',
        connectionId: 'testConnection',
        properties: {
          connectionProperty: 'connectionProperty',
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(ConfigError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow(
    'Connection type "OtherConnection" can not be found.'
  );
});

test('deserialize inputs', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequest',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {
          payload: { _payload: true },
          payloadDate: { _payload: 'date' },
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await callRequest(context, {
    blockId: 'contextId',
    payload: {
      date: { '~d': 0 },
    },
    pageId: 'pageId',
    requestId: 'requestId',
  });
  expect(mockTestRequest.mock.calls).toEqual([
    [
      {
        callApi: expect.any(Function),
        walled: expect.any(Function),
        logger: context.logger,
        reportError: expect.any(Function),
        connection: {
          connectionProperty: 'connectionProperty',
        },
        connectionId: 'testConnection',
        environment: null,
        pageId: 'pageId',
        requestId: 'requestId',
        blockId: 'contextId',
        payload: { date: new Date(0) },
        request: {
          payload: { date: new Date(0) },
          payloadDate: new Date(0),
        },
        tenant: null,
        tenantGuard: null,
      },
    ],
  ]);
});

test('tenant connection passes the tenant verdict to the resolver', async () => {
  const organizationContext = testContext({
    connections,
    readConfigFile: mockReadConfigFile,
    operators,
    organization: { policy: 'tenant' },
    secrets,
    user: { id: 'id', organization_id: 'org-1' },
  });
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestTenantConnection',
        connectionId: 'testConnection',
        tenant: true,
        properties: {},
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await callRequest(organizationContext, defaultParams);
  expect(mockTestRequest.mock.calls[0][0].tenant).toEqual({
    field: 'organization_id',
    value: 'org-1',
  });
});

test('tenant connection without a caller organization throws AuthenticationError', async () => {
  const orglessTenantContext = testContext({
    connections,
    readConfigFile: mockReadConfigFile,
    operators,
    organization: { policy: 'tenant' },
    secrets,
    user: { id: 'id' },
  });
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestTenantConnection',
        connectionId: 'testConnection',
        tenant: true,
        properties: {},
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(orglessTenantContext, defaultParams)).rejects.toThrow(
    AuthenticationError
  );
  await expect(callRequest(orglessTenantContext, defaultParams)).rejects.toThrow(
    'Request "requestId" reads tenant connection "testConnection" but no caller organization resolved.'
  );
});

test('a write request with tenant none on a tenant connection is refused before the resolver runs', async () => {
  const organizationContext = testContext({
    connections,
    readConfigFile: mockReadConfigFile,
    operators,
    organization: { policy: 'tenant' },
    secrets,
    user: { id: 'id', organization_id: 'org-1' },
  });
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestTenantConnection',
        connectionId: 'testConnection',
        properties: { write: true },
      },
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequestCheckWrite',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        tenant: 'none',
        auth: { public: true },
        properties: {},
      },
    })
  );
  mockTestRequestCheckWrite.mockImplementation(defaultResolverImp);

  await expect(callRequest(organizationContext, defaultParams)).rejects.toThrow(ConfigError);
  await expect(callRequest(organizationContext, defaultParams)).rejects.toThrow(
    'Request "requestId" is a TestRequestCheckWrite request on tenant connection "testConnection" with tenant: none, but tenant: none may only read.'
  );
  expect(mockTestRequestCheckWrite).not.toHaveBeenCalled();
});

test('tenant connection resolves a null verdict under the pinned policy', async () => {
  const pinnedContext = testContext({
    connections,
    readConfigFile: mockReadConfigFile,
    operators,
    organization: { policy: 'pinned' },
    secrets,
    user: { id: 'id', organization_id: 'org-1' },
  });
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestTenantConnection',
        connectionId: 'testConnection',
        tenant: true,
        properties: {},
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await callRequest(pinnedContext, defaultParams);
  expect(mockTestRequest.mock.calls[0][0].tenant).toBe(null);
});

test('evaluate request properties operators', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequest',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {
          payload: { _payload: 'value' },
          user: { _user: 'id' },
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  const res = await callRequest(authenticatedContext, {
    blockId: 'contextId',
    payload: {
      value: 'payloadValue',
    },
    pageId: 'pageId',
    requestId: 'requestId',
  });
  expect(res).toEqual({
    id: 'request:pageId:requestId',
    response: {
      connection: {
        connectionProperty: 'connectionProperty',
      },
      request: {
        payload: 'payloadValue',
        user: 'id',
      },
    },
    success: true,
    type: 'TestRequest',
  });
});

test('evaluate connection properties operators', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        properties: {
          payload: { _payload: 'value' },
          user: { _user: 'id' },
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  const res = await callRequest(authenticatedContext, {
    blockId: 'contextId',
    payload: {
      value: 'payloadValue',
    },
    pageId: 'pageId',
    requestId: 'requestId',
  });
  expect(res).toEqual({
    id: 'request:pageId:requestId',
    response: {
      connection: {
        payload: 'payloadValue',
        user: 'id',
      },
      request: {
        requestProperty: 'requestProperty',
      },
    },
    success: true,
    type: 'TestRequest',
  });
});

test('evaluate secrets', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        properties: {
          secret: { _secret: 'CONNECTION' },
        },
      },
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequest',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {
          secret: { _secret: 'REQUEST' },
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  const res = await callRequest(context, defaultParams);
  expect(res).toEqual({
    id: 'request:pageId:requestId',
    response: {
      connection: {
        secret: 'connectionSecret',
      },
      request: {
        secret: 'requestSecret',
      },
    },
    success: true,
    type: 'TestRequest',
  });
});

test('request properties default value', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequest',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  const res = await callRequest(context, defaultParams);
  expect(res).toEqual({
    id: 'request:pageId:requestId',
    response: {
      connection: {
        connectionProperty: 'connectionProperty',
      },
      request: {},
    },
    success: true,
    type: 'TestRequest',
  });
});

test('connection properties default value', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  const res = await callRequest(context, defaultParams);
  expect(res).toEqual({
    id: 'request:pageId:requestId',
    response: {
      connection: {},
      request: {
        requestProperty: 'requestProperty',
      },
    },
    success: true,
    type: 'TestRequest',
  });
});

test('request properties operator error', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequest',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {
          willError: { _throw_test: null },
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(Error);
  await expect(callRequest(context, defaultParams)).rejects.toThrow('Test error.');
});

test('connection properties operator error', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {
          willError: { _throw_test: null },
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(Error);
  await expect(callRequest(context, defaultParams)).rejects.toThrow('Test error.');
});

test('request resolver throws  error', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  mockTestRequest.mockImplementation(() => {
    throw new Error('Test error.');
  });

  await expect(callRequest(context, defaultParams)).rejects.toThrow(RequestError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow('Test error.');
});

test('connection properties schema error', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        properties: {
          schemaPropString: true,
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(ConfigError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow('must be type "string"');
});

test('request properties schema error', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequest',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {
          schemaPropString: true,
        },
      },
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(ConfigError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow('must be type "string"');
});

test('checkRead, read explicitly true', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        properties: {
          read: true,
        },
      },
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequestCheckRead',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {},
      },
    })
  );
  mockTestRequestCheckRead.mockImplementation(defaultResolverImp);

  const res = await callRequest(context, defaultParams);
  expect(res).toEqual({
    id: 'request:pageId:requestId',
    response: {
      connection: {
        read: true,
      },
      request: {},
    },
    success: true,
    type: 'TestRequestCheckRead',
  });
});

test('checkRead, read explicitly false', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        properties: {
          read: false,
        },
      },
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequestCheckRead',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {},
      },
    })
  );
  mockTestRequestCheckRead.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(ConfigError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow(
    'Connection "testConnection" does not allow reads.'
  );
});

test('checkRead, read not set', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {},
      },
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequestCheckRead',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {},
      },
    })
  );
  mockTestRequestCheckRead.mockImplementation(defaultResolverImp);

  const res = await callRequest(context, defaultParams);
  expect(res).toEqual({
    id: 'request:pageId:requestId',
    response: {
      connection: {},
      request: {},
    },
    success: true,
    type: 'TestRequestCheckRead',
  });
});

test('checkWrite, write explicitly true', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        properties: {
          write: true,
        },
      },
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequestCheckWrite',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {},
      },
    })
  );
  mockTestRequestCheckWrite.mockImplementation(defaultResolverImp);

  const res = await callRequest(context, defaultParams);
  expect(res).toEqual({
    id: 'request:pageId:requestId',
    response: {
      connection: {
        write: true,
      },
      request: {},
    },
    success: true,
    type: 'TestRequestCheckWrite',
  });
});

test('checkWrite, write explicitly false', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        properties: {
          write: false,
        },
      },
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequestCheckWrite',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {},
      },
    })
  );
  mockTestRequestCheckWrite.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(ConfigError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow(
    'Connection "testConnection" does not allow writes.'
  );
});

test('checkWrite, write not set', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        properties: {},
      },
      requestConfig: {
        id: 'request:pageId:requestId',
        type: 'TestRequestCheckWrite',
        requestId: 'requestId',
        pageId: 'pageId',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {},
      },
    })
  );
  mockTestRequestCheckWrite.mockImplementation(defaultResolverImp);

  await expect(callRequest(context, defaultParams)).rejects.toThrow(ConfigError);
  await expect(callRequest(context, defaultParams)).rejects.toThrow(
    'Connection "testConnection" does not allow writes.'
  );
});

test('call request redacts an error returned inside the response value', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  // A resolver is free to return an error as data rather than throwing - a
  // per-item failure from a batch write is the realistic shape. makeReplacer
  // wraps any Error it meets anywhere in a value, so this response is an
  // error-serialization site and takes the same policy as the error field.
  mockTestRequest.mockImplementation(() => {
    const itemError = new RequestError('Item 2 rejected.', {
      received: { apiKey: 'super-secret' },
    });
    return { written: 1, failed: [itemError] };
  });

  const res = await callRequest(context, defaultParams);

  const serializedItemError = res.response.failed[0]['~e'];
  expect(serializedItemError.message).toBe('Something went wrong.');
  expect(serializedItemError.received).toBeUndefined();
  expect(serializedItemError.stack).toBeUndefined();
  expect(JSON.stringify(res)).not.toContain('super-secret');
});

test('call request sends no source on an error returned inside the response value', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  mockTestRequest.mockImplementation(() => {
    const itemError = new RequestError('Item 2 rejected.');
    itemError.source = `${process.cwd()}/pages/home.yaml:5`;
    return { failed: [itemError] };
  });
  const configDirectoryContext = testContext({
    configDirectory: process.cwd(),
    connections,
    readConfigFile: mockReadConfigFile,
    operators,
    secrets,
  });

  const res = await callRequest(configDirectoryContext, defaultParams);

  expect(res.response.failed[0]['~e'].source).toBeUndefined();
  expect(JSON.stringify(res)).not.toContain('pages/home.yaml');
});

function payloadRequestConfig(extra = {}) {
  return {
    id: 'request:pageId:requestId',
    type: 'TestRequest',
    requestId: 'requestId',
    pageId: 'pageId',
    connectionId: 'testConnection',
    auth: { public: true },
    properties: {
      query: { _id: { _payload: 'invitation_id' } },
      thrown: { _throw_test: true },
    },
    ...extra,
  };
}

test('callRequest refuses a payload with "$" keys before any operator runs', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({ requestConfig: payloadRequestConfig() })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);
  const payloads = [
    { invitation_id: { $ne: null } },
    { a: { b: { c: { $gt: '' } } } },
    { ids: ['a', { $regex: '.*' }] },
  ];
  for (const payload of payloads) {
    const call = callRequest(context, { ...defaultParams, payload });
    await expect(call).rejects.toThrow(UserError);
  }
  await expect(
    callRequest(context, { ...defaultParams, payload: { invitation_id: { $ne: null } } })
  ).rejects.toThrow(
    'Request "requestId" refuses payload keys that start with "$". Found one at "invitation_id.$ne".'
  );
  // _throw_test in the properties would throw had operators run.
  expect(mockTestRequest).not.toHaveBeenCalled();
});

test('callRequest checks auth before it refuses a payload with "$" keys', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({ requestConfig: payloadRequestConfig({ auth: { public: false } }) })
  );
  await expect(
    callRequest(context, { ...defaultParams, payload: { invitation_id: { $ne: null } } })
  ).rejects.toThrow(AuthenticationError);
});

test('callRequest passes "$" keys when the request sets payloadOperators allow', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: payloadRequestConfig({
        payloadOperators: 'allow',
        properties: { query: { _payload: 'query' } },
      }),
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);
  const res = await callRequest(context, {
    ...defaultParams,
    payload: { query: { $or: [{ a: { $gt: 1 } }] } },
  });
  expect(res.response.request).toEqual({ query: { $or: [{ a: { $gt: 1 } }] } });
});

test('callRequest passes "$" keys under allowed payload paths and refuses them elsewhere', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: payloadRequestConfig({
        payloadOperators: { allow: ['messages'] },
        properties: { messages: { _payload: 'messages' } },
      }),
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);
  const messages = [{ input: { $gt: 1 } }];
  const res = await callRequest(context, { ...defaultParams, payload: { messages } });
  expect(res.response.request).toEqual({ messages });
  await expect(
    callRequest(context, {
      ...defaultParams,
      payload: { messages, conversationId: { $ne: null } },
    })
  ).rejects.toThrow('Found one at "conversationId.$ne".');
});

test('callRequest refuses "$" keys a serialized Error marker carries', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({ requestConfig: payloadRequestConfig() })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);
  await expect(
    callRequest(context, {
      ...defaultParams,
      payload: { id: { '~e': { $ne: null } } },
    })
  ).rejects.toThrow('Found one at "id.$ne".');
  expect(mockTestRequest).not.toHaveBeenCalled();
});

test('callRequest passes a serialized Error with no "$" keys', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: payloadRequestConfig({ properties: { error: { _payload: 'error' } } }),
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);
  await callRequest(context, {
    ...defaultParams,
    payload: { error: { '~e': { name: 'Error', message: 'boom', received: { a: 1 } } } },
  });
  expect(mockTestRequest).toHaveBeenCalledTimes(1);
});

test('callRequest refuses a serialized Error whose received holds a "$" key unless the path is allowed', async () => {
  const payload = {
    error: { '~e': { name: 'Error', message: 'boom', received: { $gt: 1 } } },
  };
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: payloadRequestConfig({ properties: { error: { _payload: 'error' } } }),
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);
  await expect(callRequest(context, { ...defaultParams, payload })).rejects.toThrow(
    'Found one at "error.received.$gt".'
  );

  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: payloadRequestConfig({
        payloadOperators: { allow: ['error.received'] },
        properties: { error: { _payload: 'error' } },
      }),
    })
  );
  await callRequest(context, { ...defaultParams, payload });
  expect(mockTestRequest).toHaveBeenCalledTimes(1);
});

test('callRequest passes a serialized Date in the payload', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: payloadRequestConfig({ properties: { at: { _payload: 'at' } } }),
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);
  await callRequest(context, {
    ...defaultParams,
    payload: { at: { '~d': 1767225600000 } },
  });
  expect(mockTestRequest.mock.calls[0][0].request.at).toEqual(new Date(1767225600000));
});

const idSchema = {
  type: 'object',
  properties: { id: { type: 'string' } },
  required: ['id'],
  additionalProperties: false,
};

test('callRequest checks the payload against the request payloadSchema before any operator runs', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: payloadRequestConfig({
        '~k': 'pages.0.requests.0',
        payloadSchema: idSchema,
        properties: { id: { _payload: 'id' } },
      }),
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);
  const res = await callRequest(context, { ...defaultParams, payload: { id: 'a' } });
  expect(res.response.request).toEqual({ id: 'a' });

  const refusals = [
    [{}, "at (root): must have required property 'id'."],
    [{ id: 1 }, 'at /id: must be string.'],
    [{ id: 'a', x: 1 }, 'at (root): must NOT have additional properties (x).'],
  ];
  for (const [payload, detail] of refusals) {
    let error;
    try {
      await callRequest(context, { ...defaultParams, payload });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.message).toBe(
      `Payload for request "requestId" does not match its payloadSchema ${detail}`
    );
    expect(error.configKey).toBe('pages.0.requests.0');
  }
  expect(mockTestRequest).toHaveBeenCalledTimes(1);
});

test('callRequest refuses a payload outside the request payloadSchema enum and pattern', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: payloadRequestConfig({
        payloadSchema: {
          type: 'object',
          properties: {
            status: { enum: ['open', 'closed'] },
            field: { type: 'string', pattern: '^[^$]' },
          },
        },
        properties: {},
      }),
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);
  await expect(
    callRequest(context, { ...defaultParams, payload: { status: 'pending' } })
  ).rejects.toThrow(
    'Payload for request "requestId" does not match its payloadSchema at /status: must be equal to one of the allowed values (open, closed).'
  );
  await expect(
    callRequest(context, { ...defaultParams, payload: { field: '$password_hash' } })
  ).rejects.toThrow(
    'Payload for request "requestId" does not match its payloadSchema at /field: must match pattern "^[^$]".'
  );
  await callRequest(context, { ...defaultParams, payload: { status: 'open', field: 'name' } });
  expect(mockTestRequest).toHaveBeenCalledTimes(1);
});

test('callRequest refuses "$" keys before it checks the payloadSchema', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({ requestConfig: payloadRequestConfig({ payloadSchema: idSchema }) })
  );
  await expect(
    callRequest(context, { ...defaultParams, payload: { id: { $ne: null } } })
  ).rejects.toThrow(UserError);
});

test('callRequest checks a call that sends no payload as an empty object', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      requestConfig: payloadRequestConfig({
        payloadSchema: { type: 'object', properties: { id: { type: 'string' } } },
        properties: {},
      }),
    })
  );
  mockTestRequest.mockImplementation(defaultResolverImp);
  const { payload, ...params } = defaultParams;
  await callRequest(context, params);
  expect(mockTestRequest).toHaveBeenCalledTimes(1);
});
