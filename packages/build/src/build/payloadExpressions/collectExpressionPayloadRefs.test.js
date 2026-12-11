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

import { expect, test } from 'vitest';

import collectExpressionPayloadRefs from './collectExpressionPayloadRefs.js';

const value = { _payload: 'field' };

test.each([
  ['$addFields', { $addFields: { out: value } }, 'pipeline[0].$addFields.out'],
  ['$set', { $set: { out: value } }, 'pipeline[0].$set.out'],
  ['$project', { $project: { out: value } }, 'pipeline[0].$project.out'],
  ['$group', { $group: { _id: value } }, 'pipeline[0].$group._id'],
  ['$replaceRoot', { $replaceRoot: { newRoot: value } }, 'pipeline[0].$replaceRoot.newRoot'],
  ['$replaceWith', { $replaceWith: value }, 'pipeline[0].$replaceWith'],
  ['$bucket', { $bucket: { groupBy: value } }, 'pipeline[0].$bucket.groupBy'],
  ['$bucketAuto', { $bucketAuto: { groupBy: value } }, 'pipeline[0].$bucketAuto.groupBy'],
  ['$sortByCount', { $sortByCount: value }, 'pipeline[0].$sortByCount'],
  ['$redact', { $redact: { $cond: [value, '$$KEEP', '$$PRUNE'] } }, 'pipeline[0].$redact.$cond[0]'],
  [
    '$setWindowFields',
    { $setWindowFields: { output: { total: { $sum: value } } } },
    'pipeline[0].$setWindowFields.output.total.$sum',
  ],
  ['$fill', { $fill: { output: { score: { value } } } }, 'pipeline[0].$fill.output.score.value'],
  [
    '$expr in $match',
    { $match: { $expr: { $eq: ['$a', value] } } },
    'pipeline[0].$match.$expr.$eq[1]',
  ],
  ['$lookup.let', { $lookup: { from: 'b', let: { id: value } } }, 'pipeline[0].$lookup.let.id'],
  [
    '$graphLookup.startWith',
    { $graphLookup: { from: 'b', startWith: value } },
    'pipeline[0].$graphLookup.startWith',
  ],
  [
    '$facet',
    { $facet: { counts: [{ $project: { out: value } }] } },
    'pipeline[0].$facet.counts[0].$project.out',
  ],
  [
    '$lookup.pipeline',
    { $lookup: { from: 'b', pipeline: [{ $addFields: { out: value } }] } },
    'pipeline[0].$lookup.pipeline[0].$addFields.out',
  ],
  [
    '$unionWith.pipeline',
    { $unionWith: { coll: 'b', pipeline: [{ $set: { out: value } }] } },
    'pipeline[0].$unionWith.pipeline[0].$set.out',
  ],
])('collectExpressionPayloadRefs finds _payload in %s', (_, stage, path) => {
  expect(collectExpressionPayloadRefs({ properties: { pipeline: [stage] } })).toEqual([
    { path, key: 'field' },
  ]);
});

test('collectExpressionPayloadRefs finds $expr in a find filter', () => {
  const properties = { filter: { $expr: { $gt: ['$total', { _payload: 'min' }] } } };
  expect(collectExpressionPayloadRefs({ properties })).toEqual([
    { path: 'filter.$expr.$gt[1]', key: 'min' },
  ]);
});

test('collectExpressionPayloadRefs finds an update given as a pipeline', () => {
  const properties = {
    filter: { _id: { _payload: 'id' } },
    update: [{ $set: { name: { _payload: 'name' } } }],
  };
  expect(collectExpressionPayloadRefs({ properties })).toEqual([
    { path: 'update[0].$set.name', key: 'name' },
  ]);
});

test('collectExpressionPayloadRefs finds a BulkWrite update given as a pipeline', () => {
  const properties = {
    operations: [{ updateOne: { filter: {}, update: [{ $set: { name: { _payload: 'name' } } }] } }],
  };
  expect(collectExpressionPayloadRefs({ properties })).toEqual([
    { path: 'operations[0].updateOne.update[0].$set.name', key: 'name' },
  ]);
});

test('collectExpressionPayloadRefs ignores an update document', () => {
  const properties = {
    filter: { _id: { _payload: 'id' } },
    update: { $set: { name: { _payload: 'name' } } },
  };
  expect(collectExpressionPayloadRefs({ properties })).toEqual([]);
});

test.each([
  ['$match without $expr', { $match: { status: { _payload: 'status' } } }],
  ['$limit', { $limit: { _payload: 'limit' } }],
  ['$skip', { $skip: { _payload: 'skip' } }],
  ['$sort', { $sort: { _payload: 'sort' } }],
  ['$search', { $search: { text: { query: { _payload: 'q' } } } }],
  ['$literal', { $project: { out: { $literal: { _payload: 'field' } } } }],
  ['an operator wrapper', { $project: { out: { _if: { then: { _payload: 'field' } } } } }],
])('collectExpressionPayloadRefs ignores _payload in %s', (_, stage) => {
  expect(collectExpressionPayloadRefs({ properties: { pipeline: [stage] } })).toEqual([]);
});

test('collectExpressionPayloadRefs does not follow a pipeline built by an operator', () => {
  const properties = {
    pipeline: { _array: { concat: [[{ $project: { a: { _payload: 'a' } } }]] } },
  };
  expect(collectExpressionPayloadRefs({ properties })).toEqual([]);
});

test('collectExpressionPayloadRefs reports the whole payload and computed keys', () => {
  const properties = {
    pipeline: [
      { $project: { all: { _payload: true }, computed: { _payload: { key: { _state: 'k' } } } } },
    ],
  };
  expect(collectExpressionPayloadRefs({ properties })).toEqual([
    { path: 'pipeline[0].$project.all', key: '' },
    { path: 'pipeline[0].$project.computed', key: null },
  ]);
});

test('collectExpressionPayloadRefs skips build markers', () => {
  const properties = {
    '~k': 'k1',
    pipeline: [{ '~k': 'k2', $project: { '~k': 'k3', out: { '~k': 'k4', _payload: 'field' } } }],
  };
  expect(collectExpressionPayloadRefs({ properties })).toEqual([
    { path: 'pipeline[0].$project.out', key: 'field' },
  ]);
});
