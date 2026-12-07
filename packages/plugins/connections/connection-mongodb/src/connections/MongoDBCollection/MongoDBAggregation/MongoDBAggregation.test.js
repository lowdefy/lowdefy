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

import { validate } from '@lowdefy/ajv';
import MongoDBAggregation from './MongoDBAggregation.js';
import getTestCollection from '../../../../test/getTestCollection.js';
import populateTestMongoDb from '../../../../test/populateTestMongoDb.js';
import { beforeAll, expect, test } from 'vitest';

const { checkRead, checkWrite } = MongoDBAggregation.meta;
const schema = MongoDBAggregation.schema;

const pipeline = [
  {
    $group: {
      _id: 1,
      c: { $sum: 1 },
    },
  },
];

const databaseUri = process.env.MONGO_URL;
const databaseName = 'test';
const collection = 'aggregate';
const documents = [
  { _id: 1, date: new Date('2020-01-01') },
  { _id: 2, date: new Date('2020-02-01') },
  { _id: 3, date: new Date('2020-03-01') },
];

beforeAll(() => {
  return populateTestMongoDb({ collection, documents });
});

test('aggregation', async () => {
  const request = { pipeline };
  const connection = {
    databaseUri,
    databaseName,
    collection,
    read: true,
  };
  const res = await MongoDBAggregation({ request, connection });
  expect(res).toEqual([
    {
      _id: 1,
      c: 3,
    },
  ]);
});

test('aggregation connection error', async () => {
  const request = { pipeline };
  const connection = {
    databaseUri: 'bad_uri',
    databaseName,
    collection,
    read: true,
  };
  await expect(MongoDBAggregation({ request, connection })).rejects.toThrow(
    'Invalid scheme, expected connection string to start with "mongodb://" or "mongodb+srv://"'
  );
});

test('aggregation mongodb error', async () => {
  const request = { pipeline: [{ $badStage: { a: 1 } }] };
  const connection = {
    databaseUri,
    databaseName,
    collection,
    read: true,
  };
  await expect(MongoDBAggregation({ request, connection })).rejects.toThrow(
    'MongoDB rejected the MongoDBAggregation command on collection "aggregate" as malformed.'
  );
});

test('checkRead should be true', async () => {
  expect(checkRead).toBe(true);
});

test('checkWrite should be false', async () => {
  expect(checkWrite).toBe(false);
});

test('aggregation match dates', async () => {
  const request = {
    pipeline: [
      {
        $match: {
          date: { $gt: { '~d': '2020-01-15' } },
        },
      },
    ],
  };
  const connection = {
    databaseUri,
    databaseName,
    collection,
    read: true,
  };
  const res = await MongoDBAggregation({ request, connection });
  expect(res).toEqual([
    {
      _id: 2,
      date: new Date('2020-02-01'),
    },
    {
      _id: 3,
      date: new Date('2020-03-01'),
    },
  ]);
});

test('request not an object', async () => {
  const request = 'request';
  expect(() => validate({ schema, data: request })).toThrow(
    'MongoDBAggregation request properties should be an object.'
  );
});

test('aggregation no pipeline', async () => {
  const request = {};
  expect(() => validate({ schema, data: request })).toThrow(
    'MongoDBAggregation request should have required property "pipeline".'
  );
});

test('aggregation pipeline not an array', async () => {
  const request = { pipeline: 'pipeline' };
  expect(() => validate({ schema, data: request })).toThrow(
    'MongoDBAggregation request property "pipeline" should be an array.'
  );
});

test('aggregation options not an object', async () => {
  const request = { pipeline, options: 'options' };
  expect(() => validate({ schema, data: request })).toThrow(
    'MongoDBAggregation request property "options" should be an object.'
  );
});

test('$out is not allowed with write undefined', async () => {
  const request = { pipeline: [{ $out: 'outCollection' }] };
  const connection = {
    databaseUri,
    databaseName,
    collection,
  };
  await expect(MongoDBAggregation({ request, connection })).rejects.toThrow(
    'Connection does not allow writes and aggregation pipeline contains a "$merge" or "$out" stage.'
  );
});

test('$out is not allowed with write false', async () => {
  const request = { pipeline: [{ $out: 'outCollection' }] };
  const connection = {
    databaseUri,
    databaseName,
    collection,
    write: false,
  };
  await expect(MongoDBAggregation({ request, connection })).rejects.toThrow(
    'Connection does not allow writes and aggregation pipeline contains a "$merge" or "$out" stage.'
  );
});

test('$out is allowed with write true', async () => {
  const request = { pipeline: [{ $out: 'outCollection' }] };
  const connection = {
    databaseUri,
    databaseName,
    collection,
    write: true,
  };
  const res = await MongoDBAggregation({ request, connection });
  expect(res).toEqual([]);
});

test('$merge is not allowed with write undefined', async () => {
  const request = { pipeline: [{ $merge: { into: 'mergeCollection' } }] };
  const connection = {
    databaseUri,
    databaseName,
    collection,
  };
  await expect(MongoDBAggregation({ request, connection })).rejects.toThrow(
    'Connection does not allow writes and aggregation pipeline contains a "$merge" or "$out" stage.'
  );
});

test('$merge is not allowed with write false', async () => {
  const request = { pipeline: [{ $merge: { into: 'mergeCollection' } }] };
  const connection = {
    databaseUri,
    databaseName,
    collection,
    write: false,
  };
  await expect(MongoDBAggregation({ request, connection })).rejects.toThrow(
    'Connection does not allow writes and aggregation pipeline contains a "$merge" or "$out" stage.'
  );
});

test('$merge is allowed with write true', async () => {
  const request = { pipeline: [{ $merge: { into: 'mergeCollection' } }] };
  const connection = {
    databaseUri,
    databaseName,
    collection,
    write: true,
  };
  const res = await MongoDBAggregation({ request, connection });
  expect(res).toEqual([]);
});

const logCollection = 'aggregateLog';
const changeLogConnection = {
  databaseUri,
  databaseName,
  collection,
  write: true,
  changeLog: { collection: logCollection, meta: { meta: true } },
};

async function readLog(requestId) {
  const { collection: testCollection, client } = await getTestCollection({
    collection: logCollection,
  });
  const records = await testCollection.find({ requestId }).toArray();
  await client.close();
  return records;
}

function runLogged({ pipeline: requestPipeline, requestId }) {
  return MongoDBAggregation({
    request: { pipeline: requestPipeline, options: { allowDiskUse: true } },
    connection: changeLogConnection,
    blockId: 'blockId',
    connectionId: 'connectionId',
    pageId: 'pageId',
    payload: { payload: true },
    requestId,
  });
}

test('an aggregation ending in $merge on a changeLog connection logs one record with the pipeline', async () => {
  const mergePipeline = [
    { $match: { _id: { $lte: 2 } } },
    { $set: { copied: true } },
    { $merge: { into: 'aggregateMergeLogged' } },
  ];
  const res = await runLogged({ pipeline: mergePipeline, requestId: 'aggregateMergeLogged' });
  expect(res).toEqual([]);
  const records = await readLog('aggregateMergeLogged');
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    args: { pipeline: mergePipeline, options: { allowDiskUse: true } },
    blockId: 'blockId',
    connectionId: 'connectionId',
    pageId: 'pageId',
    payload: { payload: true },
    requestId: 'aggregateMergeLogged',
    type: 'MongoDBAggregation',
    meta: { meta: true },
  });
  expect(records[0].timestamp).toBeInstanceOf(Date);
  expect(records[0]).not.toHaveProperty('response');
  const { collection: merged, client } = await getTestCollection({
    collection: 'aggregateMergeLogged',
  });
  expect(await merged.countDocuments({ copied: true })).toBe(2);
  await client.close();
});

test('an aggregation ending in $out on a changeLog connection logs one record with the pipeline', async () => {
  const outPipeline = [{ $match: { _id: 3 } }, { $out: 'aggregateOutLogged' }];
  const res = await runLogged({ pipeline: outPipeline, requestId: 'aggregateOutLogged' });
  expect(res).toEqual([]);
  const records = await readLog('aggregateOutLogged');
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    args: { pipeline: outPipeline },
    requestId: 'aggregateOutLogged',
    type: 'MongoDBAggregation',
  });
});

test('an explained aggregation with $merge on a changeLog connection writes and logs nothing', async () => {
  const res = await MongoDBAggregation({
    request: {
      pipeline: [{ $set: { copied: true } }, { $merge: { into: 'aggregateExplainNotLogged' } }],
      options: { explain: true },
    },
    connection: changeLogConnection,
    connectionId: 'connectionId',
    requestId: 'aggregateExplainNotLogged',
  });
  expect(res).toHaveLength(1);
  expect(await readLog('aggregateExplainNotLogged')).toEqual([]);
  const { collection: merged, client } = await getTestCollection({
    collection: 'aggregateExplainNotLogged',
  });
  expect(await merged.countDocuments({})).toBe(0);
  await client.close();
});

test('a read-only aggregation on a changeLog connection logs no record', async () => {
  const res = await runLogged({ pipeline, requestId: 'aggregateReadLogged' });
  expect(res).toEqual([{ _id: 1, c: 3 }]);
  expect(await readLog('aggregateReadLogged')).toEqual([]);
});
