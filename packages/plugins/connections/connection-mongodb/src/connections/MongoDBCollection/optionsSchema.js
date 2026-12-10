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

// The MongoDB driver ignores an option it does not know, so a misspelt maxTimeMS runs the
// query with no time limit. These schemas list the options each driver call takes, typed as
// the driver's own types declare them, and the request schemas reject any other key.
//
// Left out on purpose:
// - session: a driver object that config cannot hold.
// - timeoutMS, timeoutMode and oplogReplay: deprecated, and the driver ignores them.
// - willRetryWrite: the driver sets it itself.
// - includeResultMetadata and returnDocument: the requests set them for their change log.

const READ_PREFERENCE_MODES = [
  'primary',
  'primaryPreferred',
  'secondary',
  'secondaryPreferred',
  'nearest',
];

const READ_CONCERN_LEVELS = ['local', 'majority', 'linearizable', 'available', 'snapshot'];

const EXPLAIN_VERBOSITIES = [
  'queryPlanner',
  'queryPlannerExtended',
  'executionStats',
  'allPlansExecution',
];

function boolean(description) {
  return { type: 'boolean', description };
}

function object(description) {
  return { type: 'object', description };
}

function string(description) {
  return { type: 'string', description };
}

function milliseconds(description) {
  return { type: 'integer', minimum: 0, description };
}

const optionSchemas = {
  allowDiskUse: boolean('Allow stages that run out of memory to write temporary files to disk.'),
  allowPartialResults: boolean(
    'On a sharded cluster, return what the reachable shards have instead of an error when some shards are unavailable.'
  ),
  arrayFilters: {
    type: 'array',
    items: { type: 'object' },
    description: 'Filters that choose which array elements an update operator changes.',
  },
  authdb: string('The database to authenticate against for this command.'),
  awaitData: boolean('On a tailable cursor, wait for new data instead of returning none.'),
  batchSize: { type: 'integer', minimum: 0, description: 'Documents per batch from the server.' },
  bsonRegExp: boolean('Return regular expressions as BSONRegExp values.'),
  bypassDocumentValidation: boolean("Skip the collection's document validation."),
  checkKeys: boolean('Check that document keys hold no "$" and no ".".'),
  collation: {
    type: 'object',
    required: ['locale'],
    additionalProperties: false,
    description: 'Language rules for comparing strings.',
    properties: {
      locale: string('The ICU locale, for example "en" or "simple".'),
      caseLevel: boolean('Compare case.'),
      caseFirst: { type: 'string', enum: ['upper', 'lower', 'off'] },
      strength: { type: 'integer', minimum: 1, maximum: 5 },
      numericOrdering: boolean('Compare numeric strings as numbers.'),
      alternate: { type: 'string', enum: ['non-ignorable', 'shifted'] },
      maxVariable: { type: 'string', enum: ['punct', 'space'] },
      backwards: boolean('Sort diacritics from the back of the string.'),
      normalization: boolean('Check that text is in normal form.'),
    },
  },
  comment: {
    description: 'A comment for this command, shown in the database profiler and logs.',
  },
  cursor: object('Cursor settings for the aggregate command.'),
  dbName: string('The database to run this command on.'),
  enableUtf8Validation: boolean('Validate the UTF-8 strings in returned documents.'),
  explain: {
    description:
      'Return how the server runs the command instead of its result: true, a verbosity, or { verbosity, maxTimeMS }.',
    anyOf: [
      { type: 'boolean' },
      { type: 'string', enum: EXPLAIN_VERBOSITIES },
      {
        type: 'object',
        required: ['verbosity'],
        additionalProperties: false,
        properties: {
          verbosity: { type: 'string', enum: EXPLAIN_VERBOSITIES },
          maxTimeMS: milliseconds('Time limit for the explain command.'),
        },
      },
    ],
    errorMessage: `should be true, false, one of "${EXPLAIN_VERBOSITIES.join(
      '", "'
    )}", or an object with "verbosity"`,
  },
  fieldsAsRaw: object('Fields to return as raw BSON buffers.'),
  forceServerObjectId: boolean('Let the server create _id values instead of the driver.'),
  hint: {
    description: 'The index to use, by name or by key pattern.',
    type: ['string', 'object'],
  },
  ignoreUndefined: boolean('Leave out fields whose value is undefined instead of writing null.'),
  let: object('Variables that the command can read as $$name.'),
  limit: { type: 'integer', description: 'The most documents to return.' },
  max: object('The exclusive upper bound for the index used, as { field: value }.'),
  maxAwaitTimeMS: milliseconds(
    'How long a tailable cursor or change stream waits for new data, in milliseconds.'
  ),
  maxTimeMS: milliseconds(
    'How long the server may run the command, in milliseconds, before it stops it with an error. 0 means no limit.'
  ),
  min: object('The inclusive lower bound for the index used, as { field: value }.'),
  noCursorTimeout: boolean('Keep the cursor open on the server when it is idle.'),
  ordered: boolean('Stop at the first failed write instead of running the rest.'),
  out: string('The collection to write the aggregation result to.'),
  projection: object('The fields to return, as { field: 1 } or { field: 0 }.'),
  promoteBuffers: boolean('Return binary values as Node.js Buffers.'),
  promoteLongs: boolean('Return 64-bit integers as numbers when they fit.'),
  promoteValues: boolean('Return BSON numbers as JavaScript numbers.'),
  raw: boolean('Return documents as raw BSON buffers.'),
  readConcern: {
    description: 'Which data a read sees: a level, or { level }.',
    anyOf: [
      { type: 'string', enum: READ_CONCERN_LEVELS },
      {
        type: 'object',
        required: ['level'],
        additionalProperties: false,
        properties: { level: { type: 'string', enum: READ_CONCERN_LEVELS } },
      },
    ],
    errorMessage: `should be one of "${READ_CONCERN_LEVELS.join(
      '", "'
    )}", or an object with that "level"`,
  },
  readPreference: {
    description:
      'Which replica set members a read may use: a mode, or { mode, tags, maxStalenessSeconds, hedge }. "secondaryPreferred" moves reads off the primary.',
    anyOf: [
      { type: 'string', enum: READ_PREFERENCE_MODES },
      {
        type: 'object',
        additionalProperties: false,
        anyOf: [{ required: ['mode'] }, { required: ['preference'] }],
        properties: {
          mode: { type: 'string', enum: READ_PREFERENCE_MODES },
          preference: { type: 'string', enum: READ_PREFERENCE_MODES },
          tags: { type: 'array', items: { type: 'object' } },
          maxStalenessSeconds: { type: 'integer', minimum: 0 },
          hedge: {
            type: 'object',
            additionalProperties: false,
            properties: { enabled: { type: 'boolean' } },
          },
        },
      },
    ],
    errorMessage: `should be one of "${READ_PREFERENCE_MODES.join(
      '", "'
    )}", or an object with that "mode" and optional "tags", "maxStalenessSeconds" and "hedge"`,
  },
  returnKey: boolean('Return only the index keys of the matched documents.'),
  serializeFunctions: boolean('Serialize functions in documents.'),
  showRecordId: boolean('Add each document\'s record id as "$recordId".'),
  singleBatch: boolean('Close the cursor after the first batch.'),
  skip: { type: 'integer', minimum: 0, description: 'Documents to skip before returning any.' },
  sort: {
    description:
      'The sort order, as { field: 1 | -1 }, a field name, or a list of [field, direction] pairs.',
    type: ['object', 'array', 'string'],
  },
  tailable: boolean('Keep the cursor open on a capped collection after its last document.'),
  timeout: boolean('Let the server close the cursor when it is idle.'),
  upsert: boolean('Insert a document when no document matches the filter.'),
  useBigInt64: boolean('Return 64-bit integers as BigInt values.'),
  writeConcern: {
    type: 'object',
    additionalProperties: false,
    description: 'How many replica set members must confirm a write: { w, journal, wtimeoutMS }.',
    properties: {
      w: {
        description: 'A number of members, "majority", or a tag set name.',
        anyOf: [{ type: 'integer', minimum: 0 }, { type: 'string' }],
        errorMessage: 'should be a number of members, "majority" or a tag set name',
      },
      journal: boolean('Wait for the write to reach the on-disk journal.'),
      j: boolean('Deprecated: use journal.'),
      wtimeoutMS: milliseconds('How long to wait for the members to confirm, in milliseconds.'),
      wtimeout: milliseconds('Deprecated: use wtimeoutMS.'),
      fsync: {
        description: 'Deprecated: use journal.',
        anyOf: [{ type: 'boolean' }, { const: 1 }],
      },
    },
  },
};

// The keys each driver call takes, from the driver's types. A request that runs one of two
// calls, depending on whether its connection has a change log, takes only the keys both share.
const BSON_KEYS = [
  'bsonRegExp',
  'checkKeys',
  'enableUtf8Validation',
  'fieldsAsRaw',
  'ignoreUndefined',
  'promoteBuffers',
  'promoteLongs',
  'promoteValues',
  'raw',
  'serializeFunctions',
  'useBigInt64',
];

const COMMAND_KEYS = [
  ...BSON_KEYS,
  'authdb',
  'collation',
  'comment',
  'dbName',
  'explain',
  'maxTimeMS',
  'readConcern',
  'readPreference',
];

const keysByCall = {
  // collection.aggregate
  aggregate: [
    ...COMMAND_KEYS,
    'allowDiskUse',
    'batchSize',
    'bypassDocumentValidation',
    'cursor',
    'hint',
    'let',
    'maxAwaitTimeMS',
    'out',
    'writeConcern',
  ],
  // collection.find
  find: [
    ...COMMAND_KEYS,
    'allowDiskUse',
    'allowPartialResults',
    'awaitData',
    'batchSize',
    'hint',
    'let',
    'limit',
    'max',
    'maxAwaitTimeMS',
    'min',
    'noCursorTimeout',
    'projection',
    'returnKey',
    'showRecordId',
    'singleBatch',
    'skip',
    'sort',
    'tailable',
    'timeout',
  ],
  // collection.findOne
  findOne: [
    ...COMMAND_KEYS,
    'allowDiskUse',
    'allowPartialResults',
    'awaitData',
    'hint',
    'let',
    'max',
    'maxAwaitTimeMS',
    'min',
    'projection',
    'returnKey',
    'showRecordId',
    'singleBatch',
    'skip',
    'sort',
    'tailable',
    'timeout',
  ],
  // collection.deleteMany
  deleteMany: [...COMMAND_KEYS, 'hint', 'let', 'ordered', 'writeConcern'],
  // collection.deleteOne, or findOneAndDelete with a change log
  deleteOne: [...COMMAND_KEYS, 'hint', 'let', 'writeConcern'],
  // collection.insertOne
  insertOne: [...COMMAND_KEYS, 'bypassDocumentValidation', 'forceServerObjectId', 'writeConcern'],
  // collection.insertMany and collection.bulkWrite
  bulkWrite: [
    ...COMMAND_KEYS,
    'bypassDocumentValidation',
    'forceServerObjectId',
    'let',
    'ordered',
    'writeConcern',
  ],
  // collection.updateMany
  updateMany: [
    ...COMMAND_KEYS,
    'arrayFilters',
    'bypassDocumentValidation',
    'hint',
    'let',
    'upsert',
    'writeConcern',
  ],
  // collection.updateOne, or findOneAndUpdate with a change log
  updateOne: [
    ...COMMAND_KEYS,
    'arrayFilters',
    'bypassDocumentValidation',
    'hint',
    'let',
    'sort',
    'upsert',
    'writeConcern',
  ],
};

function optionsSchema({ requestType, call, path = 'options', description }) {
  const keys = keysByCall[call];
  return {
    type: 'object',
    description: `${description} Unknown keys are rejected, since the driver would ignore them. Allowed: ${[
      ...keys,
    ]
      .sort()
      .join(', ')}.`,
    additionalProperties: false,
    properties: Object.fromEntries(keys.map((key) => [key, optionSchemas[key]])),
    errorMessage: {
      type: `${requestType} request property "${path}" should be an object.`,
    },
  };
}

export { keysByCall, optionSchemas };
export default optionsSchema;
