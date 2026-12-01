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

import { beforeEach, expect, test } from 'vitest';

import { validate } from '@lowdefy/ajv';

import connectionSchema from './schema.js';
import excludeLogFields from './excludeLogFields.js';
import writeEnrichmentLog from './enrichment/writeEnrichmentLog.js';
import MongoDBAggregation from './MongoDBAggregation/MongoDBAggregation.js';
import MongoDBBulkWrite from './MongoDBBulkWrite/MongoDBBulkWrite.js';
import MongoDBDeleteMany from './MongoDBDeleteMany/MongoDBDeleteMany.js';
import MongoDBDeleteOne from './MongoDBDeleteOne/MongoDBDeleteOne.js';
import MongoDBInsertConsecutiveId from './MongoDBInsertConsecutiveId/MongoDBInsertConsecutiveId.js';
import MongoDBInsertMany from './MongoDBInsertMany/MongoDBInsertMany.js';
import MongoDBInsertManyConsecutiveIds from './MongoDBInsertManyConsecutiveIds/MongoDBInsertManyConsecutiveIds.js';
import MongoDBInsertOne from './MongoDBInsertOne/MongoDBInsertOne.js';
import MongoDBTableChanges from './MongoDBTableChanges/MongoDBTableChanges.js';
import MongoDBUpdateMany from './MongoDBUpdateMany/MongoDBUpdateMany.js';
import MongoDBUpdateOne from './MongoDBUpdateOne/MongoDBUpdateOne.js';
import MongoDBVersionedUpdateOne from './MongoDBVersionedUpdateOne/MongoDBVersionedUpdateOne.js';
import findLogCollectionRecordTestMongoDb from '../../../test/findLogCollectionRecordTestMongoDb.js';
import populateTestMongoDb from '../../../test/populateTestMongoDb.js';

const databaseUri = process.env.MONGO_URL;
const databaseName = 'test';
const collection = 'changeLogExclude';
const logCollection = 'changeLogExcludeLog';
const EXCLUDED = '[excluded]';
const BODY = 'The quote is attached, phase one.';
const SUBJECT = 'Quote for phase one';

const excluding = {
  databaseUri,
  databaseName,
  collection,
  write: true,
  changeLog: { collection: logCollection, meta: { user: 'u1' }, exclude: ['body', 'summary'] },
};
const plain = {
  databaseUri,
  databaseName,
  collection,
  write: true,
  changeLog: { collection: logCollection },
};

function row(_id) {
  return { _id, kind: 'email', summary: SUBJECT, body: BODY, data: { thread: 't1' } };
}

async function logOf({ request, requestType, connection = excluding, requestId }) {
  await requestType({ request, connection, connectionId: 'rows', requestId, payload: {} });
  return findLogCollectionRecordTestMongoDb({ logCollection, requestId });
}

function expectNoText(record) {
  const text = JSON.stringify(record);
  expect(text).not.toContain(BODY);
  expect(text).not.toContain(SUBJECT);
}

beforeEach(() => populateTestMongoDb({ collection, documents: [row('a1'), row('a2')] }));

test('the connection schema takes changeLog.exclude', () => {
  expect(validate({ schema: connectionSchema, data: excluding })).toEqual({ valid: true });
  expect(() =>
    validate({
      schema: connectionSchema,
      data: { ...excluding, changeLog: { collection: logCollection, exclude: 'body' } },
    })
  ).toThrow(
    'MongoDBCollection connection property "changeLog.exclude" should be an array of field paths.'
  );
});

test('MongoDBInsertOne logs the doc with named fields excluded', async () => {
  const record = await logOf({
    request: { doc: row('i1') },
    requestType: MongoDBInsertOne,
    requestId: 'excludeInsertOne',
  });
  expect(record.args.doc).toEqual({
    _id: 'i1',
    kind: 'email',
    summary: EXCLUDED,
    body: EXCLUDED,
    data: { thread: 't1' },
  });
  expect(record.meta).toEqual({ user: 'u1' });
});

test('a field the document does not hold stays absent', async () => {
  const record = await logOf({
    request: { doc: { _id: 'i2', kind: 'call' } },
    requestType: MongoDBInsertOne,
    requestId: 'excludeAbsent',
  });
  expect(record.args.doc).toEqual({ _id: 'i2', kind: 'call' });
});

test('MongoDBInsertMany and the consecutive-id inserts exclude the fields in every doc', async () => {
  let record = await logOf({
    request: { docs: [row('m1'), row('m2')] },
    requestType: MongoDBInsertMany,
    requestId: 'excludeInsertMany',
  });
  expect(record.args.docs.map((doc) => [doc.body, doc.summary])).toEqual([
    [EXCLUDED, EXCLUDED],
    [EXCLUDED, EXCLUDED],
  ]);
  const { _id, ...doc } = row();
  record = await logOf({
    request: { doc, prefix: 'C', length: 3 },
    requestType: MongoDBInsertConsecutiveId,
    requestId: 'excludeInsertConsecutiveId',
  });
  expect(record.args.doc.body).toBe(EXCLUDED);
  record = await logOf({
    request: { docs: [{ ...doc }, { ...doc }], prefix: 'D', length: 3 },
    requestType: MongoDBInsertManyConsecutiveIds,
    requestId: 'excludeInsertManyConsecutiveIds',
  });
  record.args.docs.forEach((logged) => expect(logged.summary).toBe(EXCLUDED));
});

test('MongoDBUpdateOne excludes the fields in before, after and every operator', async () => {
  const record = await logOf({
    request: {
      filter: { _id: 'a1' },
      update: {
        $set: { body: 'New text', summary: 'New subject', private: false },
        $setOnInsert: { created: 1 },
      },
      options: { upsert: true },
    },
    requestType: MongoDBUpdateOne,
    requestId: 'excludeUpdateOne',
  });
  expect(record.args.update).toEqual({
    $set: { body: EXCLUDED, summary: EXCLUDED, private: false },
    $setOnInsert: { created: 1 },
  });
  expect(record.before).toEqual({ ...row('a1'), body: EXCLUDED, summary: EXCLUDED });
  expect(record.after.body).toBe(EXCLUDED);
  expect(record.after.summary).toBe(EXCLUDED);
  expect(record.after.private).toBe(false);
  expectNoText(record);
});

test('MongoDBUpdateOne excludes the fields in each pipeline stage', async () => {
  const record = await logOf({
    request: {
      filter: { _id: 'a1' },
      update: [
        { $set: { body: BODY, private: false } },
        { $replaceWith: { $mergeObjects: ['$$ROOT', { summary: SUBJECT }] } },
        { $unset: ['data'] },
      ],
    },
    requestType: MongoDBUpdateOne,
    requestId: 'excludeUpdatePipeline',
  });
  expect(record.args.update).toEqual([
    { $set: { body: EXCLUDED, private: false } },
    { $replaceWith: { $mergeObjects: ['$$ROOT', { summary: EXCLUDED }] } },
    { $unset: ['data'] },
  ]);
  expectNoText(record);
});

test('MongoDBUpdateMany and MongoDBVersionedUpdateOne exclude the fields', async () => {
  let record = await logOf({
    request: { filter: {}, update: { $set: { summary: SUBJECT } } },
    requestType: MongoDBUpdateMany,
    requestId: 'excludeUpdateMany',
  });
  expect(record.args.update).toEqual({ $set: { summary: EXCLUDED } });
  record = await logOf({
    request: { filter: { _id: 'a1' }, update: { $set: { body: BODY } } },
    requestType: MongoDBVersionedUpdateOne,
    requestId: 'excludeVersionedUpdateOne',
  });
  expect(record.args.update).toEqual({ $set: { body: EXCLUDED } });
  expect(record.before.body).toBe(EXCLUDED);
  expect(record.after.body).toBe(EXCLUDED);
  expectNoText(record);
});

test("MongoDBDeleteOne excludes the deleted document's fields", async () => {
  const record = await logOf({
    request: { filter: { _id: 'a1' } },
    requestType: MongoDBDeleteOne,
    requestId: 'excludeDeleteOne',
  });
  expect(record.before).toEqual({ ...row('a1'), body: EXCLUDED, summary: EXCLUDED });
  const many = await logOf({
    request: { filter: { _id: 'a2' } },
    requestType: MongoDBDeleteMany,
    requestId: 'excludeDeleteMany',
  });
  expect(many.args.filter).toEqual({ _id: 'a2' });
});

test('MongoDBTableChanges excludes the fields in the changeset and the operations', async () => {
  const record = await logOf({
    request: {
      filter: {},
      rowKeyType: 'string',
      fields: { body: { type: 'text' }, summary: { type: 'text' }, kind: { type: 'text' } },
      changes: {
        updated: { a1: { body: 'Edited text', kind: 'email' } },
        added: [{ rowKey: 'new', summary: 'Added subject', kind: 'call' }],
      },
    },
    requestType: MongoDBTableChanges,
    requestId: 'excludeTableChanges',
  });
  expect(record.args.changes.updated).toEqual({ a1: { body: EXCLUDED, kind: 'email' } });
  expect(record.args.changes.added[0]).toEqual({ rowKey: 'new', summary: EXCLUDED, kind: 'call' });
  const text = JSON.stringify(record.args.operations);
  expect(text).not.toContain('Edited text');
  expect(text).not.toContain('Added subject');
});

test('a connection without exclude logs every value', async () => {
  const record = await logOf({
    request: { filter: { _id: 'a1' }, update: { $set: { body: 'Plain text' } } },
    requestType: MongoDBUpdateOne,
    connection: plain,
    requestId: 'excludeNone',
  });
  expect(record.args.update).toEqual({ $set: { body: 'Plain text' } });
  expect(record.before.body).toBe(BODY);
  expect(record.after.body).toBe('Plain text');
});

test('the enrichment log excludes cell values when _enrich is named', async () => {
  const records = [];
  const results = [{ rowKey: 'c1', columnKey: 'profile', status: 'ok', value: { size: 40 } }];
  for (const exclude of [['_enrich'], ['body']]) {
    await writeEnrichmentLog({
      args: { results },
      context: { connection: { changeLog: { collection: logCollection, exclude } } },
      logCollection: { insertOne: async (record) => records.push(record) },
      response: {},
      type: 'MongoDBEnrichmentComplete',
    });
  }
  expect(records[0].args.results[0]).toEqual({ ...results[0], value: EXCLUDED });
  expect(records[1].args.results[0].value).toEqual({ size: 40 });
});

test('bulk operations and replacement updates exclude the fields', () => {
  const record = excludeLogFields({
    connection: { changeLog: { collection: logCollection, exclude: ['body'] } },
    record: {
      args: {
        operations: [
          { insertOne: { document: { body: 'x', kind: 'email' } } },
          { updateOne: { filter: { _id: 1 }, update: { $set: { 'body.html': 'x' } } } },
          { replaceOne: { filter: { _id: 1 }, replacement: { body: 'x' } } },
          { deleteOne: { filter: { _id: 1 } } },
        ],
        update: { body: 'x', kind: 'email' },
      },
      after: null,
    },
  });
  expect(record).toEqual({
    args: {
      operations: [
        { insertOne: { document: { body: EXCLUDED, kind: 'email' } } },
        { updateOne: { filter: { _id: 1 }, update: { $set: { 'body.html': EXCLUDED } } } },
        { replaceOne: { filter: { _id: 1 }, replacement: { body: EXCLUDED } } },
        { deleteOne: { filter: { _id: 1 } } },
      ],
      update: { body: EXCLUDED, kind: 'email' },
    },
    after: null,
  });
});

test('a nested path and a path through an array exclude only the field they name', () => {
  const record = excludeLogFields({
    connection: {
      changeLog: { collection: logCollection, exclude: ['tokens.refresh', 'sessions.token'] },
    },
    record: {
      args: {
        doc: {
          tokens: { refresh: 'r1', expires: 5 },
          sessions: [{ token: 's1', device: 'phone' }, { device: 'laptop' }],
        },
        update: {
          $set: {
            'tokens.refresh.value': 'r2',
            tokens: { refresh: 'r3', expires: 6 },
            'sessions.$.token': 's2',
            'sessions.0.token': 's3',
            'sessions.$[].token': 's4',
            'sessions.$[s].device': 'tablet',
            'tokens.expires': 7,
          },
          $push: { sessions: { $each: [{ token: 's5', device: 'watch' }] } },
        },
      },
      before: { tokens: { expires: 5 }, sessions: [] },
      after: { tokens: { refresh: 'r3', expires: 7 }, sessions: [{ token: 's2' }] },
    },
  });
  expect(record).toEqual({
    args: {
      doc: {
        tokens: { refresh: EXCLUDED, expires: 5 },
        sessions: [{ token: EXCLUDED, device: 'phone' }, { device: 'laptop' }],
      },
      update: {
        $set: {
          'tokens.refresh.value': EXCLUDED,
          tokens: { refresh: EXCLUDED, expires: 6 },
          'sessions.$.token': EXCLUDED,
          'sessions.0.token': EXCLUDED,
          'sessions.$[].token': EXCLUDED,
          'sessions.$[s].device': 'tablet',
          'tokens.expires': 7,
        },
        $push: { sessions: { $each: [{ token: EXCLUDED, device: 'watch' }] } },
      },
    },
    before: { tokens: { expires: 5 }, sessions: [] },
    after: { tokens: { refresh: EXCLUDED, expires: 7 }, sessions: [{ token: EXCLUDED }] },
  });
});

test('MongoDBUpdateOne excludes a nested field in before, after and the update', async () => {
  const SECRET = 'sealed-refresh-token';
  await populateTestMongoDb({
    collection,
    documents: [{ _id: 'c1', tokens: { refresh: SECRET, access: 'a1' }, status: 'active' }],
  });
  const record = await logOf({
    request: {
      filter: { _id: 'c1' },
      update: { $set: { 'tokens.access': 'a2', 'tokens.refresh': SECRET, status: 'active' } },
    },
    requestType: MongoDBUpdateOne,
    connection: {
      ...excluding,
      changeLog: { collection: logCollection, exclude: ['tokens.refresh', 'tokens.access'] },
    },
    requestId: 'excludeNested',
  });
  expect(JSON.stringify(record)).not.toContain(SECRET);
  expect(JSON.stringify(record)).not.toContain('a2');
  expect(record.before.tokens).toEqual({ refresh: EXCLUDED, access: EXCLUDED });
  expect(record.after.tokens).toEqual({ refresh: EXCLUDED, access: EXCLUDED });
  expect(record.after.status).toEqual('active');
});

test('MongoDBTableChanges in array mode excludes item fields in the changeset and the operations', async () => {
  await populateTestMongoDb({
    collection,
    documents: [{ _id: 'd1', items: [{ _id: 'i1', pin: 'PIN-STORED', label: 'A' }] }],
  });
  const record = await logOf({
    request: {
      filter: {},
      rowKeyType: 'string',
      array: { documentId: 'd1', path: 'items' },
      fields: { pin: { type: 'text' }, label: { type: 'text' } },
      changes: {
        updated: { i1: { pin: 'PIN-UPDATED', label: 'B' } },
        added: [{ rowKey: 'new', pin: 'PIN-ADDED', label: 'C' }],
      },
    },
    requestType: MongoDBTableChanges,
    connection: { ...excluding, changeLog: { collection: logCollection, exclude: ['items.pin'] } },
    requestId: 'excludeTableChangesArray',
  });
  expect(record.args.changes.updated).toEqual({ i1: { pin: EXCLUDED, label: 'B' } });
  expect(record.args.changes.added[0]).toEqual({ rowKey: 'new', pin: EXCLUDED, label: 'C' });
  expect(JSON.stringify(record)).not.toContain('PIN-');
});

test('in array mode a path at or above the array excludes every item field but the row key', () => {
  function changesExcluding(exclude) {
    return excludeLogFields({
      arrayPath: 'data.items',
      connection: { changeLog: { collection: logCollection, exclude } },
      record: {
        args: {
          changes: {
            updated: { i1: { pin: 'p1', label: 'B' } },
            added: [{ rowKey: 'new', pin: 'p2' }],
          },
        },
      },
    }).args.changes;
  }
  const everyField = {
    updated: { i1: { pin: EXCLUDED, label: EXCLUDED } },
    added: [{ rowKey: 'new', pin: EXCLUDED }],
  };
  expect(changesExcluding(['data'])).toEqual(everyField);
  expect(changesExcluding(['data.items'])).toEqual(everyField);
  expect(changesExcluding(['items']).updated.i1).toEqual({ pin: 'p1', label: 'B' });
});

test('pipeline expressions above an excluded field are walked or excluded whole', () => {
  const record = excludeLogFields({
    connection: { changeLog: { collection: logCollection, exclude: ['tokens.refresh'] } },
    record: {
      args: {
        update: [
          { $set: { tokens: { $mergeObjects: ['$tokens', { refresh: 'r1', expires: 5 }] } } },
          { $set: { tokens: { $literal: { refresh: 'r2', expires: 6 } } } },
          { $set: { tokens: { $cond: [true, { refresh: 'r3' }, '$tokens'] } } },
          { $set: { tokens: '$other', status: { $concat: ['a', 'b'] } } },
          { $replaceWith: { $literal: { tokens: { refresh: 'r4' }, kind: 'k' } } },
          { $replaceRoot: { newRoot: { $cond: [true, { tokens: { refresh: 'r5' } }, '$$ROOT'] } } },
          { $replaceWith: '$archived' },
        ],
      },
    },
  });
  expect(record.args.update).toEqual([
    { $set: { tokens: { $mergeObjects: ['$tokens', { refresh: EXCLUDED, expires: 5 }] } } },
    { $set: { tokens: { $literal: { refresh: EXCLUDED, expires: 6 } } } },
    { $set: { tokens: EXCLUDED } },
    { $set: { tokens: '$other', status: { $concat: ['a', 'b'] } } },
    { $replaceWith: { $literal: { tokens: { refresh: EXCLUDED }, kind: 'k' } } },
    { $replaceRoot: { newRoot: EXCLUDED } },
    { $replaceWith: '$archived' },
  ]);
});

test('a number part of a path names a field as well as an array index', () => {
  const record = excludeLogFields({
    connection: {
      changeLog: { collection: logCollection, exclude: ['scores.2024.secret', 'items.pin'] },
    },
    record: {
      args: {
        update: {
          $set: {
            'scores.2024.secret': 's1',
            'scores.2024': { secret: 's2', open: 1 },
            'scores.2025.secret': 'kept',
            'items.0.pin': 'p1',
          },
        },
      },
      before: { scores: { 2024: { secret: 's0', open: 0 } } },
    },
  });
  expect(record.args.update.$set).toEqual({
    'scores.2024.secret': EXCLUDED,
    'scores.2024': { secret: EXCLUDED, open: 1 },
    'scores.2025.secret': 'kept',
    'items.0.pin': EXCLUDED,
  });
  expect(record.before).toEqual({ scores: { 2024: { secret: EXCLUDED, open: 0 } } });
});

test('a top-level number field is never read as an array index', () => {
  const record = excludeLogFields({
    connection: { changeLog: { collection: logCollection, exclude: ['pin'] } },
    record: { args: { doc: { 0: { pin: 'kept' }, pin: 'p1' } } },
  });
  expect(record.args.doc).toEqual({ 0: { pin: 'kept' }, pin: EXCLUDED });
});

test('the enrichment log excludes a column value by its _enrich path', async () => {
  const records = [];
  const results = [
    { rowKey: 'c1', columnKey: 'summary', status: 'ok', value: 'Secret summary' },
    { rowKey: 'c1', columnKey: 'size', status: 'ok', value: 40 },
    { rowKey: 'c2', columnKey: 'summary', status: 'error', value: undefined },
  ];
  for (const exclude of [['_enrich.summary'], ['_enrich.summary.value'], ['_enrich']]) {
    await writeEnrichmentLog({
      args: { results },
      context: { connection: { changeLog: { collection: logCollection, exclude } } },
      logCollection: { insertOne: async (record) => records.push(record) },
      response: {},
      type: 'MongoDBEnrichmentComplete',
    });
  }
  const values = records.map((record) => record.args.results.map((result) => result.value));
  expect(values).toEqual([
    [EXCLUDED, 40, undefined],
    [EXCLUDED, 40, undefined],
    [EXCLUDED, EXCLUDED, undefined],
  ]);
});

test('MongoDBBulkWrite excludes the fields in every operation', async () => {
  const record = await logOf({
    request: {
      operations: [
        { insertOne: { document: row('b1') } },
        { updateOne: { filter: { _id: 'a1' }, update: { $set: { summary: SUBJECT } } } },
        { replaceOne: { filter: { _id: 'a2' }, replacement: row('a2') } },
      ],
    },
    requestType: MongoDBBulkWrite,
    requestId: 'excludeBulkWrite',
  });
  expect(record.args.operations).toEqual([
    { insertOne: { document: { ...row('b1'), body: EXCLUDED, summary: EXCLUDED } } },
    { updateOne: { filter: { _id: 'a1' }, update: { $set: { summary: EXCLUDED } } } },
    {
      replaceOne: {
        filter: { _id: 'a2' },
        replacement: { ...row('a2'), body: EXCLUDED, summary: EXCLUDED },
      },
    },
  ]);
  expect(record.response.insertedCount).toBe(1);
  expectNoText(record);
});

test('MongoDBAggregation with $merge excludes the fields in each pipeline stage', async () => {
  const record = await logOf({
    request: {
      pipeline: [
        { $match: { _id: 'a1' } },
        { $set: { body: BODY, copied: true } },
        {
          $merge: {
            into: 'changeLogExcludeMerged',
            whenMatched: [{ $set: { summary: SUBJECT } }],
          },
        },
      ],
    },
    requestType: MongoDBAggregation,
    requestId: 'excludeAggregationMerge',
  });
  expect(record.args.pipeline).toEqual([
    { $match: { _id: 'a1' } },
    { $set: { body: EXCLUDED, copied: true } },
    {
      $merge: {
        into: 'changeLogExcludeMerged',
        whenMatched: [{ $set: { summary: EXCLUDED } }],
      },
    },
  ]);
  expect(record.meta).toEqual({ user: 'u1' });
  expectNoText(record);
});

test('an aggregation pipeline walks $documents, $unionWith and $merge, and leaves $out as is', () => {
  const record = excludeLogFields({
    connection: { changeLog: { collection: logCollection, exclude: ['tokens.refresh'] } },
    record: {
      args: {
        pipeline: [
          { $project: { tokens: 1 } },
          {
            $unionWith: {
              coll: 'other',
              pipeline: [
                { $documents: [{ tokens: { refresh: 'r1', expires: 5 } }, { kind: 'k' }] },
                { $set: { 'tokens.refresh': 'r2' } },
              ],
            },
          },
          { $unionWith: 'plain' },
          { $merge: { into: 'target', whenMatched: 'replace' } },
          { $out: { db: 'test', coll: 'tokens' } },
        ],
        options: { allowDiskUse: true },
      },
    },
  });
  expect(record.args).toEqual({
    pipeline: [
      { $project: { tokens: 1 } },
      {
        $unionWith: {
          coll: 'other',
          pipeline: [
            { $documents: [{ tokens: { refresh: EXCLUDED, expires: 5 } }, { kind: 'k' }] },
            { $set: { 'tokens.refresh': EXCLUDED } },
          ],
        },
      },
      { $unionWith: 'plain' },
      { $merge: { into: 'target', whenMatched: 'replace' } },
      { $out: { db: 'test', coll: 'tokens' } },
    ],
    options: { allowDiskUse: true },
  });
});

test('an aggregation pipeline walks a $lookup pipeline from inside its as field and logs filter stages as they are', () => {
  const lookup = (as) => ({
    $lookup: {
      from: 'sessions',
      as,
      pipeline: [{ $match: { refresh: 'kept' } }, { $documents: [{ refresh: 'r1', kind: 'k' }] }],
    },
  });
  const record = excludeLogFields({
    connection: { changeLog: { collection: logCollection, exclude: ['tokens.refresh'] } },
    record: {
      args: {
        pipeline: [
          { $match: { 'tokens.refresh': { $exists: true } } },
          { $sort: { 'tokens.refresh': 1 } },
          { $limit: 5 },
          lookup('tokens'),
          lookup('tokens.refresh'),
          lookup('other'),
        ],
      },
    },
  });
  expect(record.args.pipeline).toEqual([
    { $match: { 'tokens.refresh': { $exists: true } } },
    { $sort: { 'tokens.refresh': 1 } },
    { $limit: 5 },
    {
      $lookup: {
        from: 'sessions',
        as: 'tokens',
        pipeline: [
          { $match: { refresh: 'kept' } },
          { $documents: [{ refresh: EXCLUDED, kind: 'k' }] },
        ],
      },
    },
    { $lookup: { from: 'sessions', as: 'tokens.refresh', pipeline: EXCLUDED } },
    lookup('other'),
  ]);
});

function excludePipeline({ exclude, pipeline }) {
  return excludeLogFields({
    connection: { changeLog: { collection: logCollection, exclude } },
    record: { args: { pipeline } },
  }).args.pipeline;
}

test('an aggregation pipeline walks a $facet branch from inside its branch field', () => {
  const branch = [{ $set: { pin: 'p1', kind: 'k' } }, { $documents: [{ pin: 'p2' }] }];
  expect(
    excludePipeline({
      exclude: ['pin', 'a.pin', 'b'],
      pipeline: [
        { $facet: { a: branch, b: branch, c: branch } },
        { $unwind: '$a' },
        { $replaceWith: '$a' },
        { $merge: { into: 'x' } },
      ],
    })
  ).toEqual([
    {
      $facet: {
        a: [{ $set: { pin: EXCLUDED, kind: 'k' } }, { $documents: [{ pin: EXCLUDED }] }],
        b: EXCLUDED,
        c: branch,
      },
    },
    { $unwind: '$a' },
    { $replaceWith: '$a' },
    { $merge: { into: 'x' } },
  ]);
});

test('an aggregation pipeline excludes the output fields of $fill, $setWindowFields, $bucket and $bucketAuto', () => {
  expect(
    excludePipeline({
      exclude: ['pin'],
      pipeline: [
        { $fill: { sortBy: { at: 1 }, output: { pin: { value: 'p1' }, n: { value: 0 } } } },
        {
          $setWindowFields: {
            partitionBy: '$pin',
            output: { pin: { $first: { $literal: 'p2' } }, rank: { $rank: {} } },
          },
        },
        {
          $bucket: {
            groupBy: '$a',
            boundaries: [0, 10],
            default: 'other',
            output: { pin: { $max: 'p3' }, count: { $sum: 1 } },
          },
        },
        { $bucketAuto: { groupBy: '$a', buckets: 2, output: { pin: { $max: 'p4' } } } },
        { $out: 'x' },
      ],
    })
  ).toEqual([
    { $fill: { sortBy: { at: 1 }, output: { pin: EXCLUDED, n: { value: 0 } } } },
    { $setWindowFields: { partitionBy: '$pin', output: { pin: EXCLUDED, rank: { $rank: {} } } } },
    {
      $bucket: {
        groupBy: '$a',
        boundaries: [0, 10],
        default: 'other',
        output: { pin: EXCLUDED, count: { $sum: 1 } },
      },
    },
    { $bucketAuto: { groupBy: '$a', buckets: 2, output: { pin: EXCLUDED } } },
    { $out: 'x' },
  ]);
});

test('an aggregation pipeline excludes the fields $group and $replaceRoot set', () => {
  expect(
    excludePipeline({
      exclude: ['pin'],
      pipeline: [
        { $group: { _id: null, pin: { $max: 'p1' }, count: { $sum: 1 } } },
        { $replaceRoot: { newRoot: { pin: 'p2', n: 1 } } },
        { $out: 'x' },
      ],
    })
  ).toEqual([
    { $group: { _id: null, pin: EXCLUDED, count: { $sum: 1 } } },
    { $replaceRoot: { newRoot: { pin: EXCLUDED, n: 1 } } },
    { $out: 'x' },
  ]);
});

test('an aggregation pipeline logs stages that set no field as they are, whatever their option keys', () => {
  const pipeline = [
    { $unwind: { path: '$items', includeArrayIndex: 'as' } },
    {
      $graphLookup: {
        from: 'c',
        startWith: '$a',
        connectFromField: 'a',
        connectToField: 'b',
        as: 'kids',
      },
    },
    { $densify: { field: 'path', range: { step: 1, bounds: 'full' } } },
    { $count: 'path' },
    { $sortByCount: '$path' },
    { $unset: ['path', 'as'] },
    { $redact: { $cond: [true, '$$KEEP', '$$PRUNE'] } },
    { $out: 'x' },
  ];
  expect(excludePipeline({ exclude: ['path', 'as', 'field'], pipeline })).toEqual(pipeline);
  expect(
    excludePipeline({
      exclude: ['near', 'query'],
      pipeline: [
        { $geoNear: { near: { type: 'Point', coordinates: [0, 0] }, distanceField: 'd' } },
        { $out: 'x' },
      ],
    })
  ).toEqual([
    { $geoNear: { near: { type: 'Point', coordinates: [0, 0] }, distanceField: 'd' } },
    { $out: 'x' },
  ]);
});

test('an aggregation pipeline excludes a stage it does not know as a whole', () => {
  expect(
    excludePipeline({
      exclude: ['pin'],
      pipeline: [
        { $newStage: { pin: 'p1' } },
        { $match: { a: 1 }, $set: { pin: 'p2' } },
        { $out: 'x' },
      ],
    })
  ).toEqual([EXCLUDED, EXCLUDED, { $out: 'x' }]);
});

test('an aggregation pipeline is logged as it is when no exclude field applies to it', () => {
  const pipeline = [{ $newStage: { pin: 'p1' } }, { $out: 'x' }];
  expect(
    excludeLogFields({
      connection: { changeLog: { collection: logCollection } },
      record: { args: { pipeline } },
    }).args.pipeline
  ).toEqual(pipeline);
  const lookup = {
    $lookup: { from: 'c', as: 'other', pipeline: [{ $newStage: { pin: 'p1' } }] },
  };
  expect(excludePipeline({ exclude: ['pin'], pipeline: [lookup] })).toEqual([lookup]);
});

test('an aggregation pipeline logs $merge let variables as they are', () => {
  expect(
    excludePipeline({
      exclude: ['pin'],
      pipeline: [
        {
          $merge: { into: 'x', let: { p: 'p1' }, whenMatched: [{ $set: { pin: '$$p' } }] },
        },
      ],
    })
  ).toEqual([
    { $merge: { into: 'x', let: { p: 'p1' }, whenMatched: [{ $set: { pin: EXCLUDED } }] } },
  ]);
});
