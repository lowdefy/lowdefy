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

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { vi, afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { MongoClient, ObjectId } from 'mongodb';
import { parseDataSet } from '@lowdefy/node-utils';

import dataSessionRegistry from './dataSessionRegistry.js';
import getDataStore from './getDataStore.js';
import openDataSession from './openDataSession.js';
import readDataSession from './readDataSession.js';
import readDataSet from './readDataSet.js';
import applyDataSetRedirect from '../../server/applyDataSetRedirect.js';
import { journeyActorToken } from '../../server/auth/journeyActor.js';

const mockLogger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn() }));
vi.mock('../../server/log/createLogger.js', () => ({ default: () => mockLogger }));

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

// The plugin connection map readDataSet reads: which types hold their addresses where.
const connections = {
  MongoDBCollection: { meta: { dataSet: 'redirect' } },
  MultiStore: { meta: { dataSet: { redirect: ['mainMongoDBUri', 'databases.*'] } } },
};

let store;
let client;

beforeAll(async () => {
  store = await getDataStore();
  client = new MongoClient(store.uri);
  await client.connect();
});

afterAll(async () => {
  await client.close();
  await store.stop();
});

function makeDataSet(overrides) {
  return {
    name: 'sample',
    fixtures: {},
    generated: {},
    indexes: {},
    users: {},
    collections: {},
    ...overrides,
  };
}

function sessionDb(session) {
  return client.db(session.databaseName);
}

function cookieFor(id) {
  return `lowdefy_journey_data=${journeyActorToken}.${id}`;
}

async function listDatabaseNames() {
  const { databases } = await client.db('admin').admin().listDatabases({ nameOnly: true });
  return databases.map((database) => database.name);
}

test('openDataSession creates indexes before documents, so a fixture duplicating a unique key fails naming both', async () => {
  const dataSet = makeDataSet({
    collections: { tickets: 'tickets' },
    indexes: { tickets: [{ key: { number: 1 }, name: 'number_1', unique: true }] },
    fixtures: {
      tickets: [
        { _id: 'f0', number: 7 },
        { _id: 'f1', number: 7 },
      ],
    },
  });
  await expect(openDataSession({ dataSet })).rejects.toThrow(
    'Data set "sample" fixture tickets[1] breaks unique index "number_1": duplicate key {"number":7} held by document _id "f0".'
  );
  expect([...dataSessionRegistry.values()].filter((s) => s.name === 'sample')).toEqual([]);
});

test('openDataSession drops expireAfterSeconds, creates a text index and lets a later index replace one with the same key', async () => {
  const dataSet = makeDataSet({
    collections: { events: 'events', 'events-archive': 'events' },
    fixtures: {
      events: [{ _id: 'e1', title: 'hello', created: { '~d': '2000-01-01T00:00:00.000Z' } }],
    },
    indexes: {
      events: [
        { key: { created: 1 }, name: 'created_ttl', expireAfterSeconds: 60 },
        {
          key: { _fts: 'text', _ftsx: 1 },
          name: 'title_text',
          weights: { title: 1 },
          default_language: 'english',
          language_override: 'language',
          textIndexVersion: 3,
        },
        { key: { organizationId: 1 }, name: 'org_1' },
      ],
      'events-archive': [{ key: { organizationId: 1 }, name: 'org_unique', unique: true }],
    },
  });
  const { session, close } = await openDataSession({ dataSet });
  try {
    const indexes = await sessionDb(session).collection('events').indexes();
    const byName = Object.fromEntries(indexes.map((index) => [index.name, index]));
    expect(byName.created_ttl.expireAfterSeconds).toBeUndefined();
    expect(byName.title_text.weights).toEqual({ title: 1 });
    expect(byName.org_1).toBeUndefined();
    expect(byName.org_unique.unique).toBe(true);
    const found = await sessionDb(session)
      .collection('events')
      .find({ $text: { $search: 'hello' } })
      .toArray();
    expect(found.map((document) => document._id)).toEqual(['e1']);
  } finally {
    await close();
  }
});

test('openDataSession lets a later fixture replace one with the same _id and revives dates and ObjectIds', async () => {
  const oid = new ObjectId();
  const dataSet = makeDataSet({
    collections: { tickets: 'tickets', 'tickets-archive': 'tickets' },
    fixtures: {
      tickets: [
        { _id: 't1', title: 'first' },
        { _id: 't1', title: 'from fixture' },
      ],
      'tickets-archive': [
        {
          title: 'no id',
          due: { '~d': '2026-01-02T00:00:00.000Z' },
          ref: { _oid: oid.toHexString() },
        },
      ],
    },
  });
  const { session, close } = await openDataSession({ dataSet });
  try {
    const tickets = sessionDb(session).collection('tickets');
    expect(await tickets.findOne({ _id: 't1' })).toEqual({ _id: 't1', title: 'from fixture' });
    const noId = await tickets.findOne({ title: 'no id' });
    expect(noId.due).toEqual(new Date('2026-01-02T00:00:00.000Z'));
    expect(noId.ref).toEqual(oid);
    expect(await tickets.countDocuments()).toBe(2);
  } finally {
    await close();
  }
});

test('openDataSession loads fixtures and generated documents together, with generated dates as Dates', async () => {
  const configDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'lowdefy-generate-'));
  try {
    fs.mkdirSync(path.join(configDirectory, 'tests', 'data'), { recursive: true });
    fs.writeFileSync(
      path.join(configDirectory, 'tests', 'data', 'invoices.yaml'),
      [
        'fixtures:',
        '  customers_db:',
        '    - { _id: c-fixture, name: Fixture customer }',
        'generate:',
        '  seed: 7',
        '  customers_db:',
        '    count: 4',
        '    fields:',
        '      name: { company: true }',
        '  invoices_db:',
        '    count: 30',
        '    fields:',
        '      _id: { sequence: { prefix: inv-, start: 1 } }',
        '      status: { oneOf: [draft, sent, paid], weights: [1, 2, 5] }',
        '      issued: { date: { from: 2026-01-01, to: 2026-09-30 } }',
        '      customerId: { ref: customers_db }',
        '',
      ].join('\n')
    );
    const parsed = await parseDataSet({ configDirectory, name: 'invoices' });
    const dataSet = makeDataSet({
      ...parsed,
      name: 'sample',
      collections: { customers_db: 'customers', invoices_db: 'invoices' },
    });
    const { session, close } = await openDataSession({ dataSet });
    try {
      const customers = await sessionDb(session)
        .collection('customers')
        .find({})
        .sort({ _id: 1 })
        .toArray();
      expect(customers.map(({ _id }) => _id)).toEqual([
        'c-fixture',
        'customers_db-1',
        'customers_db-2',
        'customers_db-3',
        'customers_db-4',
      ]);
      const invoices = await sessionDb(session).collection('invoices').find({}).toArray();
      expect(invoices).toHaveLength(30);
      expect(invoices[0]._id).toEqual('inv-1');
      expect(invoices[0].issued).toBeInstanceOf(Date);
      const customerIds = customers.map(({ _id }) => _id);
      invoices.forEach((invoice) => expect(customerIds).toContain(invoice.customerId));
      expect(
        await sessionDb(session).collection('invoices').countDocuments({ status: 'paid' })
      ).toEqual(parsed.generated.invoices_db.filter(({ status }) => status === 'paid').length);
    } finally {
      await close();
    }
  } finally {
    fs.rmSync(configDirectory, { recursive: true, force: true });
  }
});

test('openDataSession fails naming the generated document that breaks a unique index', async () => {
  const dataSet = makeDataSet({
    collections: { tickets: 'tickets' },
    indexes: { tickets: [{ key: { status: 1 }, name: 'status_1', unique: true }] },
    generated: {
      tickets: [
        { _id: 'g1', status: 'open' },
        { _id: 'g2', status: 'closed' },
        { _id: 'g3', status: 'open' },
      ],
    },
  });
  await expect(openDataSession({ dataSet })).rejects.toThrow(
    'Data set "sample" generated tickets[2] (_id "g3") breaks unique index "status_1": duplicate key { status: "open" }.'
  );
});

test('a session database runs a transaction and opens a change stream', async () => {
  const dataSet = makeDataSet({
    collections: { tickets: 'tickets' },
    fixtures: { tickets: [{ _id: 't1' }] },
  });
  const { session, close } = await openDataSession({ dataSet });
  const sessionClient = new MongoClient(session.databaseUri);
  await sessionClient.connect();
  try {
    const tickets = sessionClient.db(session.databaseName).collection('tickets');
    const stream = tickets.watch();
    const next = stream.next();
    const mongoSession = sessionClient.startSession();
    await mongoSession.withTransaction(async () => {
      await tickets.insertOne({ _id: 't2' }, { session: mongoSession });
    });
    await mongoSession.endSession();
    const change = await next;
    expect(change.documentKey).toEqual({ _id: 't2' });
    await stream.close();
    expect(await tickets.countDocuments()).toBe(2);
  } finally {
    await sessionClient.close();
    await close();
  }
});

test('two sessions on one data set are isolated, and close() drops the database', async () => {
  const dataSet = makeDataSet({
    collections: { tickets: 'tickets' },
    fixtures: { tickets: [{ _id: 't1' }] },
  });
  const first = await openDataSession({ dataSet });
  const second = await openDataSession({ dataSet });
  expect(first.session.databaseName).not.toEqual(second.session.databaseName);
  await sessionDb(first.session).collection('tickets').insertOne({ _id: 'written' });
  expect(await sessionDb(second.session).collection('tickets').countDocuments()).toBe(1);
  await first.close();
  await second.close();
  const names = await listDatabaseNames();
  expect(names).not.toContain(first.session.databaseName);
  expect(names).not.toContain(second.session.databaseName);
  expect(first.session.state).toEqual('closed');
});

describe('two databases that name one collection', () => {
  let configDirectory;
  let buildDirectory;

  const artifacts = {
    app_users: {
      connectionId: 'app_users',
      type: 'MongoDBCollection',
      properties: { databaseUri: { _secret: 'MONGODB_URI' }, collection: 'users' },
    },
    auth_users: {
      connectionId: 'auth_users',
      type: 'MongoDBCollection',
      properties: { databaseUri: { _secret: 'AUTH_MONGODB_URI' }, collection: 'users' },
    },
  };

  beforeEach(() => {
    configDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'lowdefy-data-targets-'));
    buildDirectory = path.join(configDirectory, '.lowdefy', 'dev', 'build');
    fs.mkdirSync(path.join(configDirectory, 'tests', 'data'), { recursive: true });
    fs.mkdirSync(path.join(buildDirectory, 'connections'), { recursive: true });
    Object.values(artifacts).forEach((artifact) => {
      fs.writeFileSync(
        path.join(buildDirectory, 'connections', `${artifact.connectionId}.json`),
        JSON.stringify(artifact)
      );
    });
    fs.writeFileSync(
      path.join(configDirectory, 'tests', 'data', 'targets.yaml'),
      `fixtures:
  app_users: [{ _id: shared, name: App member }]
  auth_users: [{ _id: shared, name: Auth user }, { _id: auth-only }]
indexes:
  app_users: [{ key: { name: 1 }, name: name_1, unique: true }]
`
    );
  });

  afterEach(() => {
    fs.rmSync(configDirectory, { recursive: true, force: true });
  });

  // The database a request on the connection reads under the session, through the gate.
  async function redirectedDb({ session, connectionId }) {
    const context = {
      readConfigFile: async (filePath) =>
        artifacts[filePath.replace(/^connections\/(.+)\.json$/, '$1')] ?? null,
    };
    applyDataSetRedirect({
      context,
      session,
      connections: { MongoDBCollection: { meta: { dataSet: 'redirect' } } },
    });
    const { properties } = await context.readConfigFile(`connections/${connectionId}.json`);
    expect(properties.databaseUri).toEqual(session.databaseUri);
    return client.db(properties.databaseName);
  }

  test('each databaseUri secret loads into and reads its own session database, and close() drops both', async () => {
    const dataSet = await readDataSet({
      configDirectory,
      buildDirectory,
      connections,
      name: 'targets',
    });
    const { session, close } = await openDataSession({ dataSet });
    let names;
    try {
      const appDb = await redirectedDb({ session, connectionId: 'app_users' });
      const authDb = await redirectedDb({ session, connectionId: 'auth_users' });
      expect(appDb.databaseName).not.toEqual(authDb.databaseName);
      names = [appDb.databaseName, authDb.databaseName];
      names.forEach((name) => expect(name.startsWith(`${session.prefix}_`)).toBe(true));
      expect(await appDb.collection('users').find().toArray()).toEqual([
        { _id: 'shared', name: 'App member' },
      ]);
      expect(await authDb.collection('users').find().sort({ _id: 1 }).toArray()).toEqual([
        { _id: 'auth-only' },
        { _id: 'shared', name: 'Auth user' },
      ]);
      // Indexes load per target too.
      const appIndexes = await appDb.collection('users').indexes();
      const authIndexes = await authDb.collection('users').indexes();
      expect(appIndexes.map((index) => index.name)).toContain('name_1');
      expect(authIndexes.map((index) => index.name)).not.toContain('name_1');
      expect(await listDatabaseNames()).toEqual(expect.arrayContaining(names));
    } finally {
      await close();
    }
    const left = await listDatabaseNames();
    names.forEach((name) => expect(left).not.toContain(name));
  });

  test('a connection whose target is computed loads into the first target database with it', async () => {
    artifacts.computed_users = {
      connectionId: 'computed_users',
      type: 'MongoDBCollection',
      properties: { databaseUri: { _env: 'URI' }, collection: 'users' },
    };
    fs.writeFileSync(
      path.join(buildDirectory, 'connections', 'computed_users.json'),
      JSON.stringify(artifacts.computed_users)
    );
    fs.writeFileSync(
      path.join(configDirectory, 'tests', 'data', 'computed.yaml'),
      'fixtures:\n  auth_users: [{ _id: auth }]\n  computed_users: [{ _id: computed }]\n'
    );
    try {
      const dataSet = await readDataSet({
        configDirectory,
        buildDirectory,
        connections,
        name: 'computed',
      });
      const { session, close } = await openDataSession({ dataSet });
      try {
        // AUTH_MONGODB_URI sorts first, so its database is the session's first.
        const authDb = await redirectedDb({ session, connectionId: 'auth_users' });
        const computedDb = await redirectedDb({ session, connectionId: 'computed_users' });
        expect(authDb.databaseName).toEqual(session.databaseName);
        expect(computedDb.databaseName).toEqual(session.databaseName);
        const ids = await authDb.collection('users').distinct('_id');
        expect(ids.sort()).toEqual(['auth', 'computed']);
      } finally {
        await close();
      }
    } finally {
      delete artifacts.computed_users;
    }
  });

  test('a session database the gate numbers after open survives a concurrent sweep and drops on close()', async () => {
    const dataSet = await readDataSet({
      configDirectory,
      buildDirectory,
      connections,
      name: 'targets',
    });
    const first = await openDataSession({ dataSet });
    // A target the build did not name, as a config mutant's would be.
    artifacts.late = {
      connectionId: 'late',
      type: 'MongoDBCollection',
      properties: { databaseUri: { _secret: 'LATE_URI' }, collection: 'users' },
    };
    let lateName;
    try {
      const db = await redirectedDb({ session: first.session, connectionId: 'late' });
      await db.collection('users').insertOne({ _id: 'late' });
      lateName = db.databaseName;
    } finally {
      delete artifacts.late;
    }
    expect(lateName).toEqual(`${first.session.prefix}_${dataSet.databaseTargets.length}`);
    const second = await openDataSession({ dataSet });
    expect(await listDatabaseNames()).toContain(lateName);
    await second.close();
    await first.close();
    expect(await listDatabaseNames()).not.toContain(lateName);
  });
});

test('close() waits for background work added to the session', async () => {
  const { session, close } = await openDataSession({ dataSet: makeDataSet({}) });
  let release;
  const work = new Promise((resolve) => {
    release = resolve;
  });
  session.work.add(work);
  work.then(() => session.work.delete(work));
  let closed = false;
  const closing = close().then(() => {
    closed = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(closed).toBe(false);
  expect(session.state).toEqual('closing');
  release();
  await closing;
  expect(closed).toBe(true);
});

test('close() drops after 30 s with a warning when background work never settles', async () => {
  const { session, close } = await openDataSession({ dataSet: makeDataSet({}) });
  await sessionDb(session).collection('kept').insertOne({ _id: 1 });
  const warn = mockLogger.warn;
  warn.mockClear();
  session.work.add(new Promise(() => {}));
  vi.useFakeTimers({
    toFake: [
      'Date',
      'hrtime',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });
  let warnings;
  try {
    const closing = close();
    vi.advanceTimersByTime(30000);
    vi.useRealTimers();
    await closing;
    warnings = warn.mock.calls.map(([message]) => message);
  } finally {
    vi.useRealTimers();
    warn.mockRestore();
  }
  expect(warnings).toEqual([expect.stringContaining('Data set "sample"')]);
  expect(session.state).toEqual('closed');
  expect(await listDatabaseNames()).not.toContain(session.databaseName);
});

test('openDataSession sweeps an ld_ database no open session owns', async () => {
  await client.db('ld_orphan00000').collection('left').insertOne({ _id: 1 });
  await client.db('not_a_session').collection('kept').insertOne({ _id: 1 });
  const { close } = await openDataSession({ dataSet: makeDataSet({}) });
  const names = await listDatabaseNames();
  expect(names).not.toContain('ld_orphan00000');
  expect(names).toContain('not_a_session');
  await close();
  await client.db('not_a_session').dropDatabase();
});

test('readDataSession returns the open session, and { ended } once it closes', async () => {
  const { id, cookie, session, close } = await openDataSession({ dataSet: makeDataSet({}) });
  expect(cookie).toEqual(id);
  expect(readDataSession(cookieFor(id))).toBe(session);
  await close();
  expect(readDataSession(cookieFor(id))).toEqual({ ended: id });
});

describe('a type that holds several database addresses', () => {
  let configDirectory;
  let buildDirectory;

  const board = {
    connectionId: 'board',
    type: 'MultiStore',
    properties: {
      mainMongoDBUri: { _secret: 'MONGODB_URI_MAIN' },
      databases: {
        client_a: { _secret: 'MONGODB_URI_CLIENT_A' },
        client_b: { _secret: 'MONGODB_URI_CLIENT_B' },
      },
    },
  };

  beforeEach(() => {
    configDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'lowdefy-data-multi-'));
    buildDirectory = path.join(configDirectory, '.lowdefy', 'dev', 'build');
    fs.mkdirSync(path.join(configDirectory, 'tests', 'data'), { recursive: true });
    fs.mkdirSync(path.join(buildDirectory, 'connections'), { recursive: true });
    fs.writeFileSync(path.join(buildDirectory, 'connections', 'board.json'), JSON.stringify(board));
    fs.writeFileSync(
      path.join(configDirectory, 'tests', 'data', 'board.yaml'),
      `fixtures:
  jobs@MONGODB_URI_CLIENT_A: [{ _id: job-1, client: a }]
  jobs@MONGODB_URI_CLIENT_B: [{ _id: job-1, client: b }]
  projects@MONGODB_URI_MAIN: [{ _id: project-1 }]
`
    );
  });

  afterEach(() => {
    fs.rmSync(configDirectory, { recursive: true, force: true });
  });

  // The address the type is given under the session, through the gate.
  async function redirectedProperties({ session }) {
    const context = {
      readConfigFile: async (filePath) =>
        filePath === 'connections/board.json' ? structuredClone(board) : null,
    };
    applyDataSetRedirect({ context, session, connections });
    const { properties } = await context.readConfigFile('connections/board.json');
    return properties;
  }

  // As the type does: a client per address, and client.db() with no name.
  async function withDefaultDb(uri, callback) {
    const typeClient = new MongoClient(uri);
    try {
      await typeClient.connect();
      return await callback(typeClient.db());
    } finally {
      await typeClient.close();
    }
  }

  test('each address reads its own fixtures, and writes land in separate session databases that close() drops', async () => {
    const dataSet = await readDataSet({
      configDirectory,
      buildDirectory,
      connections,
      name: 'board',
    });
    const { session, close } = await openDataSession({ dataSet });
    let names;
    try {
      const properties = await redirectedProperties({ session });
      const clientA = await withDefaultDb(properties.databases.client_a, async (db) => {
        await db.collection('jobs').insertOne({ _id: 'written-a' });
        return { name: db.databaseName, jobs: await db.collection('jobs').find().toArray() };
      });
      const clientB = await withDefaultDb(properties.databases.client_b, async (db) => {
        await db.collection('jobs').insertOne({ _id: 'written-b' });
        return { name: db.databaseName, jobs: await db.collection('jobs').find().toArray() };
      });
      const main = await withDefaultDb(properties.mainMongoDBUri, async (db) => ({
        name: db.databaseName,
        projects: await db.collection('projects').find().toArray(),
      }));
      names = [clientA.name, clientB.name, main.name];
      expect(new Set(names).size).toBe(3);
      names.forEach((name) => expect(name.startsWith(`${session.prefix}_`)).toBe(true));
      expect(clientA.jobs).toEqual([{ _id: 'job-1', client: 'a' }, { _id: 'written-a' }]);
      expect(clientB.jobs).toEqual([{ _id: 'job-1', client: 'b' }, { _id: 'written-b' }]);
      expect(main.projects).toEqual([{ _id: 'project-1' }]);
    } finally {
      await close();
    }
    const left = await listDatabaseNames();
    names.forEach((name) => expect(left).not.toContain(name));
  });
});
