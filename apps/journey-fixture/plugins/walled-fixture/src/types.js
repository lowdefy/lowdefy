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

// Plugin connection types for the journey fixture app.
// - WalledFixture (packages/servers/server-dev/test/journeyFixture/walled.test.mjs) holds no
//   database address: it names a walled MongoDBCollection connection and reaches MongoDB only
//   through the walled client, so it declares meta.dataSet 'walled'.
// - MultiDatabaseFixture (packages/servers/server-dev/test/journeyFixture/multiDatabase.test.mjs)
//   holds a main database address and one per client, opens a MongoClient with each and uses
//   client.db(), so it declares meta.dataSet { redirect: ['mainMongoDBUri', 'databases.*'] }.
export default {
  connections: ['MultiDatabaseFixture', 'WalledFixture'],
  connectionMetas: {
    MultiDatabaseFixture: { tenant: false },
    WalledFixture: { tenant: false },
  },
  requests: ['MultiDatabaseFixtureFind', 'MultiDatabaseFixtureInsert', 'WalledFixtureInsert'],
};
