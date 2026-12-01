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
import { execFile } from 'child_process';
import { promisify } from 'util';

import { MongoClient } from 'mongodb';

import { afterAll, afterEach, expect, test, vi } from 'vitest';

import getClient, { closeClients } from './getClient.js';

const databaseUri = process.env.MONGO_URL;

afterAll(async () => {
  await closeClients();
});

afterEach(() => {
  vi.doUnmock('mongodb');
});

// Another copy of this package in the same process, as an app plugin that imports the request
// functions loads beside the server's own: a fresh module instance of getClient.js.
async function importCopy() {
  vi.resetModules();
  const copy = await import('./getClient.js');
  expect(copy.default).not.toBe(getClient);
  return copy;
}

// A copy on another mongodb module, whose connects resolve when the test says.
async function importCopyOnOtherDriver() {
  const connects = [];
  class OtherMongoClient {
    constructor(databaseUri, options) {
      this.databaseUri = databaseUri;
      this.options = options;
      this.close = vi.fn(async () => {});
    }
    connect() {
      return new Promise((resolve, reject) => {
        connects.push({ client: this, resolve: () => resolve(this), reject });
      });
    }
  }
  vi.resetModules();
  vi.doMock('mongodb', () => ({ MongoClient: OtherMongoClient }));
  const copy = await import('./getClient.js');
  return { copy, connects, OtherMongoClient };
}

test('getClient returns a connected MongoClient', async () => {
  const client = await getClient({ databaseUri });
  expect(client).toBeInstanceOf(MongoClient);
});

test('getClient returns the same client for the same databaseUri and options', async () => {
  const promise1 = getClient({ databaseUri, options: { maxPoolSize: 7 } });
  const promise2 = getClient({ databaseUri, options: { maxPoolSize: 7 } });
  expect(promise1).toBe(promise2);
  const client1 = await promise1;
  const client2 = await promise2;
  expect(client1).toBe(client2);
});

test('getClient shares one client across concurrent calls before the first connect resolves', async () => {
  const [client1, client2] = await Promise.all([
    getClient({ databaseUri, options: { appName: 'concurrent' } }),
    getClient({ databaseUri, options: { appName: 'concurrent' } }),
  ]);
  expect(client1).toBe(client2);
});

test('getClient returns different clients for different options', async () => {
  const client1 = await getClient({ databaseUri, options: { maxPoolSize: 3 } });
  const client2 = await getClient({ databaseUri, options: { maxPoolSize: 4 } });
  expect(client1).not.toBe(client2);
});

// Under a journey data set one connection id is given the session's URI on journey requests and the
// real URI on the developer's own, so the cache must never hand one the other's client.
test('getClient returns different clients for two URIs given the same options', async () => {
  const sessionUri = new URL(databaseUri);
  sessionUri.searchParams.set('appName', 'data-session');
  const realClient = await getClient({ databaseUri, options: { maxPoolSize: 5 } });
  const sessionClient = await getClient({
    databaseUri: sessionUri.toString(),
    options: { maxPoolSize: 5 },
  });
  expect(sessionClient).not.toBe(realClient);
});

test('getClient evicts failed connects so the next call retries', async () => {
  const unreachable = {
    databaseUri: 'mongodb://localhost:1',
    options: { serverSelectionTimeoutMS: 100 },
  };
  const promise1 = getClient(unreachable);
  await expect(promise1).rejects.toThrow();
  const promise2 = getClient(unreachable);
  expect(promise2).not.toBe(promise1);
  await expect(promise2).rejects.toThrow();
});

test('getClient creates a new client after closeClients', async () => {
  const client1 = await getClient({ databaseUri, options: { appName: 'close' } });
  await closeClients();
  const client2 = await getClient({ databaseUri, options: { appName: 'close' } });
  expect(client2).not.toBe(client1);
});

test('getClient shares one client between copies of the package on the same driver', async () => {
  const copy = await importCopy();
  const options = { appName: 'shared-copies' };
  const promise1 = getClient({ databaseUri, options });
  const promise2 = copy.default({ databaseUri, options });
  expect(promise2).toBe(promise1);
  expect(await promise2).toBe(await promise1);
});

test('closeClients from one copy of the package closes the clients another copy opened', async () => {
  const copy = await importCopy();
  const options = { appName: 'closed-by-other-copy' };
  const client = await copy.default({ databaseUri, options });
  const close = vi.spyOn(client, 'close');
  await closeClients();
  expect(close).toHaveBeenCalledTimes(1);
  const reopened = await copy.default({ databaseUri, options });
  expect(reopened).not.toBe(client);
});

test('copies on different mongodb modules keep their own clients and closeClients closes both', async () => {
  const { copy, connects, OtherMongoClient } = await importCopyOnOtherDriver();
  const options = { appName: 'other-driver' };
  const otherPromise = copy.default({ databaseUri, options });
  connects[0].resolve();
  const otherClient = await otherPromise;
  const client = await getClient({ databaseUri, options });
  expect(otherClient).toBeInstanceOf(OtherMongoClient);
  expect(client).toBeInstanceOf(MongoClient);
  const close = vi.spyOn(client, 'close');
  await closeClients();
  expect(otherClient.close).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
});

test('a connect that fails after closeClients does not evict the client opened in its place', async () => {
  const { copy, connects } = await importCopyOnOtherDriver();
  const connection = { databaseUri: 'mongodb://late-failure', options: {} };
  const failing = copy.default(connection);
  const closing = closeClients();
  const replacement = copy.default(connection);
  expect(replacement).not.toBe(failing);
  connects[0].reject(new Error('connect failed'));
  connects[1].resolve();
  await expect(failing).rejects.toThrow('connect failed');
  await closing;
  expect(copy.default(connection)).toBe(replacement);
});

const run = promisify(execFile);

const getClientUrl = new URL('./getClient.js', import.meta.url).href;

// A process that loads two copies of this package, as a server and an app plugin that resolves its
// own copy do, opens a client through the plugin's copy and closes clients from the server's. It
// ends on its own only if that close reached the plugin copy's client.
test('a process whose plugin copy of the package opened a client exits once closeClients runs from another copy', async () => {
  const script = `
    import { closeClients } from ${JSON.stringify(getClientUrl)};
    const pluginCopy = await import(${JSON.stringify(`${getClientUrl}?copy=1`)});
    const client = await pluginCopy.default({ databaseUri: process.env.MONGO_URL });
    await client.db('test').command({ ping: 1 });
    await closeClients();
    console.log('closed');
  `;
  const result = await run(process.execPath, ['--input-type=module', '--eval', script], {
    env: { ...process.env, MONGO_URL: databaseUri },
    timeout: 15000,
  }).then(
    ({ stdout }) => ({ code: 0, signal: null, stdout }),
    (error) => ({ code: error.code, signal: error.signal, stdout: error.stdout })
  );
  expect(result).toEqual({ code: 0, signal: null, stdout: 'closed\n' });
}, 30000);
