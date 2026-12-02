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
import { afterAll, beforeEach, expect } from 'vitest';

import { MULTI_DATABASES } from '../../../../../scripts/lib/startJourneyFixture.mjs';
import { fixtureTest, postJourney } from './fixtureClient.mjs';

// A plugin type that holds several database addresses under a data set: the fixture app's
// MultiDatabaseFixture type holds a main address and one per client, each a secret naming a
// stand-in database on the fixture's MongoDB, and declares
// meta.dataSet { redirect: ['mainMongoDBUri', 'databases.*'] }. A data-set journey writes a job
// through client_a and one through client_b: each lands in a session database of its own, next to
// the fixture the data set keyed jobs@<secret>, and none reaches a stand-in. Off the data set, the
// same click writes to the stand-ins, which shows they are where the writes would otherwise go.

async function withStandIns(callback) {
  const client = new MongoClient(process.env.LOWDEFY_JOURNEY_FIXTURE_DATABASE_URI);
  try {
    await client.connect();
    return await callback(client);
  } finally {
    await client.close();
  }
}

function countStandInJobs() {
  return withStandIns(async (client) => {
    const counts = {};
    for (const [secret, databaseName] of Object.entries(MULTI_DATABASES)) {
      counts[secret] = await client.db(databaseName).collection('jobs').countDocuments();
    }
    return counts;
  });
}

// Each test starts with empty stand-ins, so neither depends on the other's writes or order.
async function dropStandIns() {
  if (process.env.LOWDEFY_JOURNEY_FIXTURE_DATABASE_URI === undefined) return;
  await withStandIns(async (client) => {
    for (const databaseName of Object.values(MULTI_DATABASES)) {
      await client.db(databaseName).dropDatabase();
    }
  });
}

beforeEach(dropStandIns);
afterAll(dropStandIns);

const saveSteps = [
  { expect: { visible: 'multi_title' } },
  { click: 'save_multi_button' },
  { wait: { request: 'get_client_b_jobs' } },
];

fixtureTest(
  'a data-set journey writes through each address of a multi-database plugin into a session database of its own',
  async () => {
    const result = await postJourney({
      pageId: 'multi_database',
      data: 'multi_database',
      user: 'member',
      steps: [
        ...saveSteps,
        {
          expect: {
            state: {
              path: 'client_a_jobs',
              equals: [
                { _id: 'fixture-a', client: 'a' },
                { _id: 'written-a', client: 'a' },
              ],
            },
          },
        },
        {
          expect: {
            state: {
              path: 'client_b_jobs',
              equals: [
                { _id: 'fixture-b', client: 'b' },
                { _id: 'written-b', client: 'b' },
              ],
            },
          },
        },
      ],
    });
    expect(result.failure).toBeUndefined();
    expect(result.passed).toBe(true);
    expect(await countStandInJobs()).toEqual({
      FIXTURE_MULTI_MAIN_URI: 0,
      FIXTURE_MULTI_CLIENT_A_URI: 0,
      FIXTURE_MULTI_CLIENT_B_URI: 0,
    });
  }
);

fixtureTest('off a data set the same writes reach the stand-in databases', async () => {
  const result = await postJourney({ pageId: 'multi_database', steps: saveSteps });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(await countStandInJobs()).toEqual({
    FIXTURE_MULTI_MAIN_URI: 0,
    FIXTURE_MULTI_CLIENT_A_URI: 1,
    FIXTURE_MULTI_CLIENT_B_URI: 1,
  });
});
