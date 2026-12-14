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
import { AuthenticationError, ConfigError, UserError } from '@lowdefy/errors';

import prepareChannel from './prepareChannel.js';
import testContext from '../../test/testContext.js';

const { _payload, _user } = operatorsServer;

const mockReadConfigFile = vi.fn();
const mockResolver = vi.fn();
// A change stream reads its connection, as the MongoDB source declares.
mockResolver.meta = { checkRead: true, checkWrite: false, publish: false };
const mockNoReadResolver = vi.fn();
mockNoReadResolver.meta = { checkRead: false, checkWrite: false, publish: false };
const mockNoMetaResolver = vi.fn();
const mockUndeclaredReadResolver = vi.fn();
mockUndeclaredReadResolver.meta = { publish: false };

const connections = {
  TestConnection: {
    meta: { tenant: true },
  },
  NonScopableConnection: {
    meta: { tenant: false },
  },
  PlainConnection: {},
};

const operators = {
  _payload,
  _user,
};

// The wall only engages under the tenant policy, so the default test context
// carries it - pinned-policy tests pass their own binding.
function createTestContext({ organization = { policy: 'tenant' }, user } = {}) {
  const context = testContext({
    connections,
    readConfigFile: mockReadConfigFile,
    operators,
    organization,
    user,
  });
  context.websockets = {
    TestSource: mockResolver,
    NoReadSource: mockNoReadResolver,
    NoMetaSource: mockNoMetaResolver,
    UndeclaredReadSource: mockUndeclaredReadResolver,
  };
  return context;
}

const defaultReadConfigImp =
  ({
    connectionConfig = {
      id: 'connection:testConnection',
      type: 'TestConnection',
      connectionId: 'testConnection',
      tenant: true,
      properties: {
        connectionProperty: 'connectionProperty',
      },
    },
    websocketConfig = {
      id: 'websocket:ws1',
      type: 'TestSource',
      websocketId: 'ws1',
      connectionId: 'testConnection',
      auth: { public: true },
      properties: {
        websocketProperty: 'websocketProperty',
      },
    },
  } = {}) =>
  (path) => {
    if (path === 'connections/testConnection.json') {
      return connectionConfig;
    }
    if (path === 'websockets/ws1.json') {
      return websocketConfig;
    }
    return null;
  };

beforeEach(() => {
  mockReadConfigFile.mockReset();
});

test('websocket without a connectionId returns a null tenant and null connectionProperties', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      websocketConfig: {
        id: 'websocket:ws1',
        type: 'TestSource',
        websocketId: 'ws1',
        auth: { public: true },
        properties: {},
      },
    })
  );
  const context = createTestContext({ user: { id: 'id' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: {} });
  expect(res.tenant).toBe(null);
  expect(res.connectionProperties).toBe(null);
  expect(res.websocketResolver).toBe(mockResolver);
});

test('connection on a non-scopable type returns a null tenant', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'NonScopableConnection',
        connectionId: 'testConnection',
        properties: {},
      },
    })
  );
  const context = createTestContext({ user: { id: 'id' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: {} });
  expect(res.tenant).toBe(null);
});

test('connection declaring tenant shared returns a null tenant', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        tenant: 'shared',
        properties: {},
      },
    })
  );
  const context = createTestContext({ user: { id: 'id' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: {} });
  expect(res.tenant).toBe(null);
});

test('tenant connection resolves the tenant verdict from the caller organization', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  const context = createTestContext({ user: { id: 'id', organization_id: 'org-1' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: {} });
  expect(res.tenant).toEqual({ field: 'organization_id', value: 'org-1' });
  expect(res.connectionProperties).toEqual({ connectionProperty: 'connectionProperty' });
  expect(res.properties).toEqual({ websocketProperty: 'websocketProperty' });
});

test('tenant connection resolves a null tenant under the pinned policy', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  const context = createTestContext({
    organization: { policy: 'pinned' },
    user: { id: 'id', organization_id: 'org-1' },
  });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: {} });
  expect(res.tenant).toBe(null);
});

test('tenant connection with a field object resolves the custom field', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'TestConnection',
        connectionId: 'testConnection',
        tenant: { field: 'tenant_id' },
        properties: {},
      },
    })
  );
  const context = createTestContext({ user: { id: 'id', organization_id: 'org-1' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: {} });
  expect(res.tenant).toEqual({ field: 'tenant_id', value: 'org-1' });
});

test('websocket tenant none opts out and returns a null tenant', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      websocketConfig: {
        id: 'websocket:ws1',
        type: 'TestSource',
        websocketId: 'ws1',
        connectionId: 'testConnection',
        auth: { public: true },
        tenant: 'none',
        properties: {},
      },
    })
  );
  const context = createTestContext({ user: { id: 'id' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: {} });
  expect(res.tenant).toBe(null);
});

test('tenant connection without a caller organization throws AuthenticationError', async () => {
  mockReadConfigFile.mockImplementation(defaultReadConfigImp());
  const context = createTestContext({ user: { id: 'id' } });

  await expect(prepareChannel(context, { websocketId: 'ws1', payload: {} })).rejects.toThrow(
    AuthenticationError
  );
  await expect(prepareChannel(context, { websocketId: 'ws1', payload: {} })).rejects.toThrow(
    'Request "ws1" reads tenant connection "testConnection" but no caller organization resolved.'
  );
});

test('tenant declared on a connection type without the contract throws ConfigError', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'PlainConnection',
        connectionId: 'testConnection',
        tenant: { field: 'organization_id' },
        properties: {},
      },
    })
  );
  const context = createTestContext({ user: { id: 'id', organization_id: 'org-1' } });

  await expect(prepareChannel(context, { websocketId: 'ws1', payload: {} })).rejects.toThrow(
    ConfigError
  );
  await expect(prepareChannel(context, { websocketId: 'ws1', payload: {} })).rejects.toThrow(
    'Connection type "PlainConnection" does not implement the tenant scoping contract, so "tenant" can not be declared at connection "testConnection".'
  );
});

test('properties are evaluated with the subscriber payload and user', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      websocketConfig: {
        id: 'websocket:ws1',
        type: 'TestSource',
        websocketId: 'ws1',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {
          room: { _payload: 'room' },
          user: { _user: 'id' },
        },
      },
    })
  );
  const context = createTestContext({ user: { id: 'id', organization_id: 'org-1' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: { room: 7 } });
  expect(res.properties).toEqual({ room: 7, user: 'id' });
});

function moduleWebsocketReadConfigImp(path) {
  if (path === 'connections/help/messages.json') {
    return {
      id: 'connection:help/messages',
      type: 'NonScopableConnection',
      connectionId: 'help/messages',
      properties: { collection: 'support_messages' },
    };
  }
  if (path === 'websockets/help/thread-messages.json') {
    return {
      id: 'websocket:help/thread-messages',
      type: 'TestSource',
      websocketId: 'help/thread-messages',
      connectionId: 'help/messages',
      auth: { public: false, roles: ['agent'] },
      properties: { ticket_id: { _payload: 'ticket_id' } },
    };
  }
  return null;
}

test('module websocket loads its scoped config and module connection', async () => {
  mockReadConfigFile.mockImplementation(moduleWebsocketReadConfigImp);
  const context = createTestContext({ user: { id: 'id', roles: ['agent'] } });

  const res = await prepareChannel(context, {
    websocketId: 'help/thread-messages',
    payload: { ticket_id: 't-1' },
  });
  expect(res.websocketConfig.websocketId).toBe('help/thread-messages');
  expect(res.connectionProperties).toEqual({ collection: 'support_messages' });
  expect(res.properties).toEqual({ ticket_id: 't-1' });
  expect(res.websocketResolver).toBe(mockResolver);
});

test('module websocket refuses a caller without the role its scoped id requires', async () => {
  mockReadConfigFile.mockImplementation(moduleWebsocketReadConfigImp);
  const context = createTestContext({ user: { id: 'id', roles: ['customer'] } });

  await expect(
    prepareChannel(context, { websocketId: 'help/thread-messages', payload: {} })
  ).rejects.toThrow('Websocket "help/thread-messages" does not exist.');
});

test('a connection with read false refuses a subscription that reads it', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'NonScopableConnection',
        connectionId: 'testConnection',
        properties: { read: false },
      },
    })
  );
  const context = createTestContext({ user: { id: 'id' } });

  await expect(prepareChannel(context, { websocketId: 'ws1', payload: {} })).rejects.toThrow(
    new ConfigError('Connection "testConnection" does not allow reads.')
  );
});

test.each([
  ['has no meta', 'NoMetaSource'],
  ['has meta without checkRead', 'UndeclaredReadSource'],
])(
  'a connection with read false refuses a subscription from a websocket type that %s',
  async (_, websocketType) => {
    mockReadConfigFile.mockImplementation(
      defaultReadConfigImp({
        connectionConfig: {
          id: 'connection:testConnection',
          type: 'NonScopableConnection',
          connectionId: 'testConnection',
          properties: { read: false },
        },
        websocketConfig: {
          id: 'websocket:ws1',
          type: websocketType,
          websocketId: 'ws1',
          connectionId: 'testConnection',
          auth: { public: true },
          properties: {},
        },
      })
    );
    const context = createTestContext({ user: { id: 'id' } });

    await expect(prepareChannel(context, { websocketId: 'ws1', payload: {} })).rejects.toThrow(
      new ConfigError('Connection "testConnection" does not allow reads.')
    );
  }
);

test('a connection with read false accepts a websocket type whose meta sets checkRead false', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'NonScopableConnection',
        connectionId: 'testConnection',
        properties: { read: false },
      },
      websocketConfig: {
        id: 'websocket:ws1',
        type: 'NoReadSource',
        websocketId: 'ws1',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {},
      },
    })
  );
  const context = createTestContext({ user: { id: 'id' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: {} });
  expect(res.connectionProperties).toEqual({ read: false });
});

test('a connection with read true accepts a subscription from a websocket type with no meta', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'NonScopableConnection',
        connectionId: 'testConnection',
        properties: { read: true },
      },
      websocketConfig: {
        id: 'websocket:ws1',
        type: 'NoMetaSource',
        websocketId: 'ws1',
        connectionId: 'testConnection',
        auth: { public: true },
        properties: {},
      },
    })
  );
  const context = createTestContext({ user: { id: 'id' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: {} });
  expect(res.websocketResolver).toBe(mockNoMetaResolver);
});

test('a connection with read true accepts a subscription that reads it', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      connectionConfig: {
        id: 'connection:testConnection',
        type: 'NonScopableConnection',
        connectionId: 'testConnection',
        properties: { read: true },
      },
    })
  );
  const context = createTestContext({ user: { id: 'id' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: {} });
  expect(res.connectionProperties).toEqual({ read: true });
});

function checkedReadConfigImp({ allowed }) {
  const base = defaultReadConfigImp({
    websocketConfig: {
      id: 'websocket:ws1',
      type: 'TestSource',
      websocketId: 'ws1',
      connectionId: 'testConnection',
      auth: { public: true },
      check: { endpointId: 'can-view' },
      properties: { room: { _payload: 'room' } },
    },
  });
  return (path) => {
    if (path === 'api/can-view.json') {
      return {
        endpointId: 'can-view',
        type: 'InternalApi',
        auth: { public: true },
        routine: { ':return': allowed },
      };
    }
    return base(path);
  };
}

test('a subscribe runs the websocket check and continues when it answers true', async () => {
  mockReadConfigFile.mockImplementation(checkedReadConfigImp({ allowed: true }));
  const context = createTestContext({ user: { id: 'id', organization_id: 'org-1' } });

  const res = await prepareChannel(context, { websocketId: 'ws1', payload: { room: 7 } });
  expect(res.properties).toEqual({ room: 7 });
  expect(mockReadConfigFile).toHaveBeenCalledWith('api/can-view.json');
});

test('a subscribe the check refuses stops before the connection and properties are evaluated', async () => {
  mockReadConfigFile.mockImplementation(checkedReadConfigImp({ allowed: false }));
  const context = createTestContext({ user: { id: 'id', organization_id: 'org-1' } });

  await expect(
    prepareChannel(context, { websocketId: 'ws1', payload: { room: 7 } })
  ).rejects.toThrow('Websocket "ws1" does not exist.');
  expect(mockReadConfigFile).not.toHaveBeenCalledWith('connections/testConnection.json');
});

test('a publish runs the websocket check and is refused when it does not answer true', async () => {
  mockReadConfigFile.mockImplementation(checkedReadConfigImp({ allowed: false }));
  const context = createTestContext({ user: { id: 'id', organization_id: 'org-1' } });

  await expect(prepareChannel(context, { websocketId: 'ws1', payload: {} })).rejects.toThrow(
    'Websocket "ws1" does not exist.'
  );
  expect(mockReadConfigFile).toHaveBeenCalledWith('api/can-view.json');
});

test('prepareChannel refuses a subscriber payload with "$" keys, with no check endpoint', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      websocketConfig: {
        id: 'websocket:ws1',
        type: 'TestSource',
        websocketId: 'ws1',
        auth: { public: true },
        properties: { filter: { _payload: 'filter' } },
      },
    })
  );
  const context = createTestContext({ user: { id: 'id' } });
  const payloads = [
    { filter: { $ne: null } },
    { a: { b: { c: { $gt: '' } } } },
    { ids: ['a', { $regex: '.*' }] },
  ];
  for (const payload of payloads) {
    await expect(prepareChannel(context, { websocketId: 'ws1', payload })).rejects.toThrow(
      UserError
    );
  }
  await expect(
    prepareChannel(context, { websocketId: 'ws1', payload: payloads[0] })
  ).rejects.toThrow(
    'Websocket "ws1" refuses payload keys that start with "$". Found one at "filter.$ne".'
  );
});

test('prepareChannel checks roles before it refuses a payload with "$" keys', async () => {
  mockReadConfigFile.mockImplementation(
    defaultReadConfigImp({
      websocketConfig: {
        id: 'websocket:ws1',
        type: 'TestSource',
        websocketId: 'ws1',
        auth: { public: false },
        properties: {},
      },
    })
  );
  const context = createTestContext();
  await expect(
    prepareChannel(context, { websocketId: 'ws1', payload: { filter: { $ne: null } } })
  ).rejects.toThrow(AuthenticationError);
});
