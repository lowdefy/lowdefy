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

import MultiDatabaseFixtureFind from './MultiDatabaseFixtureFind/MultiDatabaseFixtureFind.js';
import MultiDatabaseFixtureInsert from './MultiDatabaseFixtureInsert/MultiDatabaseFixtureInsert.js';

export default {
  schema: {
    $schema: 'http://json-schema.org/draft-07/schema#',
    title: 'Lowdefy Connection Schema - MultiDatabaseFixture',
    type: 'object',
    required: ['mainMongoDBUri', 'databases'],
    properties: {
      mainMongoDBUri: {
        type: 'string',
        description: 'The main database, named in the URI path.',
      },
      databases: {
        type: 'object',
        description: 'One database per client, keyed by client, each named in its URI path.',
        additionalProperties: { type: 'string' },
      },
      write: {
        type: 'boolean',
        description: 'Allow the write requests.',
      },
    },
    additionalProperties: false,
  },
  // Holds several database addresses and opens each with client.db() and no name, so a data
  // session replaces each with its own target's session database.
  meta: { tenant: false, dataSet: { redirect: ['mainMongoDBUri', 'databases.*'] } },
  requests: { MultiDatabaseFixtureFind, MultiDatabaseFixtureInsert },
};
