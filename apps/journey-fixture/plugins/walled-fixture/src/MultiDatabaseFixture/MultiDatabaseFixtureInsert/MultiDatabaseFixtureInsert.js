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

import { MongoClient } from 'mongodb';

import selectDatabaseUri from '../selectDatabaseUri.js';

// Opens a client per request with the address it names and reads the URI's own database, as a
// type that holds one database per client does.
async function MultiDatabaseFixtureInsert({ connection, request }) {
  const client = new MongoClient(selectDatabaseUri({ connection, database: request.database }));
  try {
    await client.connect();
    const result = await client.db().collection(request.collection).insertOne(request.doc);
    return { insertedId: result.insertedId };
  } finally {
    await client.close();
  }
}

MultiDatabaseFixtureInsert.schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Lowdefy Request Schema - MultiDatabaseFixtureInsert',
  type: 'object',
  required: ['database', 'collection', 'doc'],
  properties: {
    database: { type: 'string', description: 'main, or a client key of the databases map.' },
    collection: { type: 'string', description: 'The collection.' },
    doc: { type: 'object', description: 'The document to insert.' },
  },
};
MultiDatabaseFixtureInsert.meta = { checkRead: false, checkWrite: true };

export default MultiDatabaseFixtureInsert;
