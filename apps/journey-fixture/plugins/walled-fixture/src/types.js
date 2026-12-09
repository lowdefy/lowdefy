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
// FixtureSignature is the webhook verifier of api/payment_events.yaml.
// UndeclaredFixture declares no dataSet, so the step rails refuse a click that reaches it.
// FixtureActionChain is a block no headless stand-in models (pages/plugin_block.yaml): its meta
// declares that its run method fires onRun, so a headless run calls it, and that its redraw method
// only redraws the block (null), so a headless run calls it as a no-op; its stop method is left
// to the browser. FixtureNote and FixtureBadge draw their content as text (pages/text_checks.yaml):
// FixtureNote's meta declares it in headlessText, so a headless text check reads it, and
// FixtureBadge's declares none, so a check that may need its text runs in a browser.
export default {
  blockMetas: {
    FixtureActionChain: {
      category: 'display',
      headlessMethods: { run: 'onRun', redraw: null },
    },
    FixtureBadge: { category: 'display' },
    FixtureNote: { category: 'display', headlessText: ['content'] },
  },
  blocks: ['FixtureActionChain', 'FixtureBadge', 'FixtureNote'],
  connections: ['FixtureSignature', 'MultiDatabaseFixture', 'UndeclaredFixture', 'WalledFixture'],
  connectionMetas: {
    FixtureSignature: { tenant: false },
    MultiDatabaseFixture: { tenant: false },
    UndeclaredFixture: { tenant: false },
    WalledFixture: { tenant: false },
  },
  requests: [
    'MultiDatabaseFixtureFind',
    'MultiDatabaseFixtureInsert',
    'UndeclaredFixtureEcho',
    'VerifyFixtureSignature',
    'WalledFixtureInsert',
  ],
};
