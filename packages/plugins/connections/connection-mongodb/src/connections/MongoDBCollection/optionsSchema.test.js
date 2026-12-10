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

import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';

import { formatSchemaError, validate } from '@lowdefy/ajv';
import { expect, test } from 'vitest';

import aggregationSchema from './MongoDBAggregation/schema.js';
import deleteManySchema from './MongoDBDeleteMany/schema.js';
import deleteOneSchema from './MongoDBDeleteOne/schema.js';
import findOneSchema from './MongoDBFindOne/schema.js';
import findSchema from './MongoDBFind/schema.js';
import tableQuerySchema from './MongoDBTableQuery/schema.js';
import updateOneSchema from './MongoDBUpdateOne/schema.js';
import versionedUpdateOneSchema from './MongoDBVersionedUpdateOne/schema.js';
import { keysByCall, optionSchemas } from './optionsSchema.js';

function errorsFor(schema, data) {
  const result = validate({ schema, data, returnErrors: true });
  if (result.valid) return [];
  return result.errors.map((ajvError) =>
    formatSchemaError({ ajvError, pluginLabel: 'Request', typeName: 'X', fieldLabel: 'property' })
  );
}

test('every option key has a schema', () => {
  for (const keys of Object.values(keysByCall)) {
    for (const key of keys) {
      expect([key, optionSchemas[key]]).toEqual([key, expect.any(Object)]);
    }
  }
});

// A driver upgrade that drops an option fails here, so the schema never accepts a key the
// driver would ignore.
test('every option key is an option in the driver types', () => {
  const require = createRequire(import.meta.url);
  const driverPackage = require.resolve('mongodb/package.json');
  // The BSON (de)serialize options are declared in the bson package the driver depends on.
  const bsonDirectory = path.dirname(path.dirname(createRequire(driverPackage).resolve('bson')));
  const types = [
    path.join(path.dirname(driverPackage), 'mongodb.d.ts'),
    path.join(bsonDirectory, 'bson.d.ts'),
  ]
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\n');
  for (const key of Object.keys(optionSchemas)) {
    expect([key, new RegExp(`\\n {4}${key}\\?:`).test(types)]).toEqual([key, true]);
  }
});

test('a misspelt option is rejected by name', () => {
  expect(errorsFor(findSchema, { query: {}, options: { maxTimeMs: 5000 } })).toEqual([
    'Request "X" property "maxTimeMs" is not allowed.',
  ]);
  expect(errorsFor(aggregationSchema, { pipeline: [], options: { allowDiskuse: true } })).toEqual([
    'Request "X" property "allowDiskuse" is not allowed.',
  ]);
});

test('maxTimeMS must be a whole number of milliseconds', () => {
  expect(errorsFor(findSchema, { query: {}, options: { maxTimeMS: 5000 } })).toEqual([]);
  expect(errorsFor(findSchema, { query: {}, options: { maxTimeMS: 0 } })).toEqual([]);
  expect(errorsFor(findSchema, { query: {}, options: { maxTimeMS: 'abc' } })).toEqual([
    'Request "X" property "options.maxTimeMS" must be type "integer".',
  ]);
  expect(errorsFor(findSchema, { query: {}, options: { maxTimeMS: -1 } })).toEqual([
    'Request "X" property "options.maxTimeMS" must be >= 0.',
  ]);
});

test('readPreference takes a mode or an object with a mode', () => {
  for (const readPreference of [
    'secondaryPreferred',
    { mode: 'secondary', maxStalenessSeconds: 90 },
    { mode: 'nearest', tags: [{ region: 'east' }], hedge: { enabled: true } },
  ]) {
    expect(errorsFor(aggregationSchema, { pipeline: [], options: { readPreference } })).toEqual([]);
  }
  for (const readPreference of ['secondaryPrefered', { tags: [] }, { mode: 'secondary', x: 1 }]) {
    expect(errorsFor(aggregationSchema, { pipeline: [], options: { readPreference } })).toEqual([
      'Request "X" property "options.readPreference" should be one of "primary", "primaryPreferred", "secondary", "secondaryPreferred", "nearest", or an object with that "mode" and optional "tags", "maxStalenessSeconds" and "hedge".',
    ]);
  }
});

test('readConcern, writeConcern, collation and explain take the driver shapes', () => {
  const valid = {
    readConcern: { level: 'majority' },
    writeConcern: { w: 'majority', journal: true, wtimeoutMS: 1000 },
    collation: { locale: 'en', strength: 2 },
    explain: 'executionStats',
  };
  expect(errorsFor(aggregationSchema, { pipeline: [], options: valid })).toEqual([]);
  expect(
    errorsFor(aggregationSchema, { pipeline: [], options: { readConcern: 'strong' } })
  ).toHaveLength(1);
  expect(
    errorsFor(aggregationSchema, {
      pipeline: [],
      options: { writeConcern: { w: 'majority', x: 1 } },
    })
  ).toEqual(['Request "X" property "x" is not allowed.']);
  expect(
    errorsFor(aggregationSchema, { pipeline: [], options: { collation: { strength: 2 } } })
  ).toEqual(['Request "X" required property "locale" is missing.']);
  expect(
    errorsFor(aggregationSchema, { pipeline: [], options: { explain: { maxTimeMS: 5 } } })
  ).toHaveLength(1);
});

test('options the driver ignores or Lowdefy sets are rejected', () => {
  for (const options of [
    { session: {} },
    { timeoutMS: 1000 },
    { includeResultMetadata: true },
    { returnDocument: 'after' },
  ]) {
    expect(errorsFor(updateOneSchema, { filter: {}, update: {}, options })).toHaveLength(1);
  }
});

test('each request takes the options of its own driver call', () => {
  expect(errorsFor(findSchema, { query: {}, options: { limit: 10, sort: { a: 1 } } })).toEqual([]);
  // findOne sets its own limit and batch size.
  expect(errorsFor(findOneSchema, { query: {}, options: { limit: 10 } })).toEqual([
    'Request "X" property "limit" is not allowed.',
  ]);
  expect(errorsFor(deleteManySchema, { filter: {}, options: { ordered: false } })).toEqual([]);
  // With a change log, MongoDBDeleteOne runs findOneAndDelete, which takes no ordered.
  expect(errorsFor(deleteOneSchema, { filter: {}, options: { ordered: false } })).toEqual([
    'Request "X" property "ordered" is not allowed.',
  ]);
  expect(
    errorsFor(updateOneSchema, {
      filter: {},
      update: {},
      options: { upsert: true, sort: { a: 1 }, arrayFilters: [{ 'x.a': 1 }] },
    })
  ).toEqual([]);
  expect(
    errorsFor(tableQuerySchema, {
      fields: { name: { type: 'text' } },
      options: { maxTimeMS: 20000, allowDiskUse: true },
    })
  ).toEqual([]);
});

test('MongoDBVersionedUpdateOne takes find, insert and update settings', () => {
  expect(
    errorsFor(versionedUpdateOneSchema, {
      filter: {},
      update: {},
      options: {
        find: { projection: { a: 1 }, maxTimeMS: 1000 },
        insert: { bypassDocumentValidation: true },
        update: { upsert: true },
      },
    })
  ).toEqual([]);
  expect(
    errorsFor(versionedUpdateOneSchema, { filter: {}, update: {}, options: { upsert: true } })
  ).toEqual(['Request "X" property "upsert" is not allowed.']);
  expect(
    errorsFor(versionedUpdateOneSchema, {
      filter: {},
      update: {},
      options: { update: { maxTimeMs: 1 } },
    })
  ).toEqual(['Request "X" property "maxTimeMs" is not allowed.']);
});
