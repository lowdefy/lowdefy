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

import { vi, beforeEach, expect, test } from 'vitest';

import buildApi from './buildApi.js';
import testContext from '../../test-utils/testContext.js';

const mockLogWarn = vi.fn();
const mockLog = vi.fn();

const logger = {
  warn: mockLogWarn,
  log: mockLog,
};

const context = testContext({ logger });

beforeEach(() => {
  mockLogWarn.mockReset();
  mockLog.mockReset();
});

test('no api defined', () => {
  const components = {};
  const res = buildApi({ components, context });
  expect(res.api).toBe(undefined);
});

test('api is not an array', () => {
  const components = {
    api: 'api',
  };
  expect(() => buildApi({ components, context })).toThrow('Api is not an array.');
});

test('api endpoint does not have an id', () => {
  const components = {
    api: [
      {
        type: 'Api',
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow('Endpoint id missing at endpoint 0.');
});

test('api endpoint id is not a string', () => {
  const components = {
    api: [
      {
        id: true,
        type: 'Api',
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint id is not a string at endpoint 0.'
  );
});

test('duplicate api endpoint ids', () => {
  const components = {
    api: [
      {
        id: 'test_duplicate_id',
        type: 'Api',
        routine: [],
      },
      {
        id: 'test_duplicate_id',
        type: 'Api',
        routine: [],
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Duplicate endpointId "test_duplicate_id".'
  );
});

test('api endpoint id contains invalid characters', () => {
  const components = {
    api: [
      {
        id: 'api1.test',
        type: 1,
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint id "api1.test" contains invalid characters.'
  );
});

test('api endpoint id is a reserved name', () => {
  const components = {
    api: [
      {
        id: '__proto__',
        type: 'Api',
        routine: [],
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint id "__proto__" is a reserved name and cannot be used as an id.'
  );
});

test('api step id is a reserved name', () => {
  const components = {
    api: [
      {
        id: 'api1',
        type: 'Api',
        routine: [{ id: 'constructor' }],
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Step id "constructor" at endpoint "api1" is a reserved name and cannot be used as an id.'
  );
});

test('api type missing', () => {
  const components = {
    api: [
      {
        id: 'api1',
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint type is not defined at "api1".'
  );
});

test('api type not a string', () => {
  const components = {
    api: [
      {
        id: 'api1',
        type: 1,
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint type is not a string at "api1".'
  );
});

test('invalid endpoint type throws', () => {
  const components = {
    api: [
      {
        id: 'api1',
        type: 'InvalidType',
        routine: [],
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint type "InvalidType" is not valid at "api1". Must be one of: Api, InternalApi.'
  );
});

test('InternalApi endpoint type is valid', () => {
  const components = {
    api: [
      {
        id: 'internal_api1',
        type: 'InternalApi',
        routine: [],
      },
    ],
  };
  const res = buildApi({ components, context });
  expect(res).toEqual({
    api: [
      {
        endpointId: 'internal_api1',
        id: 'endpoint:internal_api1',
        routine: [],
        type: 'InternalApi',
      },
    ],
  });
});

test('valid api endpoint', () => {
  const components = {
    api: [
      {
        id: 'valid_api1',
        type: 'Api',
        routine: [],
      },
    ],
  };
  const res = buildApi({ components, context });
  expect(res).toEqual({
    api: [
      {
        endpointId: 'valid_api1',
        id: 'endpoint:valid_api1',
        routine: [],
        type: 'Api',
      },
    ],
  });
});

test('api endpoint schedules pass through to the artifact', () => {
  const components = {
    api: [
      {
        id: 'scheduled_api',
        type: 'Api',
        routine: [],
        schedules: [
          { cron: '0 6 * * *', payload: { mode: 'full' } },
          { cron: '*/15 * * * *', payload: { mode: 'incremental' } },
        ],
      },
    ],
  };
  const res = buildApi({ components, context });
  expect(res.api[0].schedules).toEqual([
    { cron: '0 6 * * *', payload: { mode: 'full' } },
    { cron: '*/15 * * * *', payload: { mode: 'incremental' } },
  ]);
});

test('api endpoint with invalid cron expression throws', () => {
  const components = {
    api: [
      {
        id: 'scheduled_api',
        type: 'Api',
        routine: [],
        schedules: [{ cron: '0 6 * * MON' }],
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint schedule 0 cron "0 6 * * MON" is invalid at "scheduled_api"'
  );
});

test('api endpoint with duplicate cron expressions throws', () => {
  const components = {
    api: [
      {
        id: 'scheduled_api',
        type: 'Api',
        routine: [],
        schedules: [{ cron: '0 6 * * *' }, { cron: '0 6 * * *' }],
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint schedule 1 has duplicate cron "0 6 * * *" at "scheduled_api".'
  );
});

test('api endpoint schedules is not an array throws', () => {
  const components = {
    api: [
      {
        id: 'scheduled_api',
        type: 'Api',
        routine: [],
        schedules: '0 6 * * *',
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint schedules is not an array or an object keyed by environment at "scheduled_api".'
  );
});

const environments = {
  production: { url: 'https://example.com' },
  staging: { url: 'https://staging.example.com', cron: { secret: 'STAGING_CRON_SECRET' } },
};

test('api endpoint schedules keyed by environment resolve every declared environment', () => {
  const components = {
    config: { environments },
    api: [
      {
        id: 'override_api',
        type: 'Api',
        routine: [],
        schedules: { default: [{ cron: '*/5 * * * *' }], staging: [{ cron: '0 * * * *' }] },
      },
      {
        id: 'array_api',
        type: 'Api',
        routine: [],
        schedules: [{ cron: '0 2 * * *' }],
      },
      {
        id: 'off_api',
        type: 'Api',
        routine: [],
        schedules: { default: [{ cron: '0 2 * * *' }], staging: [] },
      },
      {
        id: 'no_default_api',
        type: 'Api',
        routine: [],
        schedules: { staging: [{ cron: '0 2 * * *' }] },
      },
    ],
  };
  const res = buildApi({ components, context });
  expect(res.api[0].schedules).toEqual({
    default: [{ cron: '*/5 * * * *' }],
    production: [{ cron: '*/5 * * * *' }],
    staging: [{ cron: '0 * * * *' }],
  });
  expect(res.api[1].schedules).toEqual({
    default: [{ cron: '0 2 * * *' }],
    production: [{ cron: '0 2 * * *' }],
    staging: [{ cron: '0 2 * * *' }],
  });
  expect(res.api[2].schedules).toEqual({
    default: [{ cron: '0 2 * * *' }],
    production: [{ cron: '0 2 * * *' }],
    staging: [],
  });
  expect(res.api[3].schedules).toEqual({
    default: [],
    production: [],
    staging: [{ cron: '0 2 * * *' }],
  });
});

test('api endpoint without config.environments keeps its schedules array', () => {
  const components = {
    api: [{ id: 'scheduled_api', type: 'Api', routine: [], schedules: [{ cron: '0 2 * * *' }] }],
  };
  const res = buildApi({ components, context });
  expect(res.api[0].schedules).toEqual([{ cron: '0 2 * * *' }]);
});

test('api endpoint schedules keyed by environment throw when config.environments is not defined', () => {
  const components = {
    api: [{ id: 'scheduled_api', type: 'Api', routine: [], schedules: { staging: [] } }],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint "scheduled_api" keys schedules by environment but config.environments is not defined.'
  );
});

test('api endpoint schedules throw for an undeclared environment name', () => {
  const components = {
    config: { environments },
    api: [{ id: 'scheduled_api', type: 'Api', routine: [], schedules: { stagng: [] } }],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint schedules environment "stagng" at "scheduled_api" is not declared in config.environments. Declared environments: production, staging.'
  );
});

test('api endpoint environment schedules are validated like an array of schedules', () => {
  const components = {
    config: { environments },
    api: [
      {
        id: 'scheduled_api',
        type: 'Api',
        routine: [],
        schedules: { staging: [{ cron: '0 6 * * *' }, { cron: '0 6 * * *' }] },
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint schedule 1 for environment "staging" has duplicate cron "0 6 * * *" at "scheduled_api".'
  );
});

test('api endpoint schedules throw when an environment entry is not an array', () => {
  const components = {
    config: { environments },
    api: [
      {
        id: 'scheduled_api',
        type: 'Api',
        routine: [],
        schedules: { staging: { cron: '0 6 * * *' } },
      },
    ],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint schedules for environment "staging" is not an array at "scheduled_api".'
  );
});

test('api endpoint declaring both webhook and payloadSchema throws', () => {
  const message =
    'Endpoint "hook" declares both "webhook" and "payloadSchema". A webhook routine receives { body, query, headers }, not the payloadSchema shape. Validate the body with a ValidateSchema step instead.';
  const withFlag = {
    api: [
      { id: 'hook', type: 'Api', routine: [], webhook: true, payloadSchema: { type: 'object' } },
    ],
  };
  expect(() => buildApi({ components: withFlag, context })).toThrow(message);
  const withVerify = {
    api: [
      {
        id: 'hook',
        type: 'Api',
        routine: [],
        webhook: { verify: { type: 'StripeVerify' } },
        payloadSchema: { type: 'object' },
      },
    ],
  };
  expect(() => buildApi({ components: withVerify, context })).toThrow(message);
});

test('api link endpoint with a payloadSchema is valid', () => {
  const components = {
    api: [
      {
        id: 'files/inline',
        type: 'Api',
        link: true,
        routine: [],
        payloadSchema: { type: 'object', properties: { path: { type: 'string' } } },
      },
    ],
  };
  expect(() => buildApi({ components, context })).not.toThrow();
});

test('api link endpoint on an InternalApi endpoint throws', () => {
  const components = {
    api: [{ id: 'files', type: 'InternalApi', link: true, routine: [] }],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint "files" declares "link" but is type "InternalApi". Only an Api endpoint can be a link endpoint.'
  );
});

test('api link endpoint declaring webhook throws', () => {
  const message =
    'Endpoint "files" declares both "link" and "webhook". A link endpoint answers a signed-in GET with a redirect; a webhook answers a third-party POST.';
  expect(() =>
    buildApi({
      components: { api: [{ id: 'files', type: 'Api', link: true, webhook: true, routine: [] }] },
      context,
    })
  ).toThrow(message);
  expect(() =>
    buildApi({
      components: {
        api: [
          {
            id: 'files',
            type: 'Api',
            link: true,
            webhook: { verify: { type: 'StripeVerify' } },
            routine: [],
          },
        ],
      },
      context,
    })
  ).toThrow(message);
});

test('api link endpoint declaring async throws', () => {
  const components = {
    api: [{ id: 'files', type: 'Api', link: true, async: true, routine: [] }],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint "files" declares both "link" and "async". A link endpoint answers with the URL its routine returns, so the routine cannot run in the background.'
  );
});

test('api endpoint with webhook false and a payloadSchema is valid', () => {
  const components = {
    api: [
      { id: 'plain', type: 'Api', routine: [], webhook: false, payloadSchema: { type: 'object' } },
    ],
  };
  expect(() => buildApi({ components, context })).not.toThrow();
});

const reportSchema = {
  type: 'object',
  properties: { days: { type: 'number' } },
  required: ['days'],
};

test('api endpoint with a payloadSchema ajv cannot compile throws', () => {
  const components = {
    api: [{ id: 'report', type: 'Api', routine: [], payloadSchema: { type: 'nope' } }],
  };
  expect(() => buildApi({ components, context })).toThrow(
    /^Endpoint "report" payloadSchema is not a valid JSON Schema: schema is invalid: data\/type/
  );
});

test.each([
  [
    'a schedule payload of the wrong type',
    [{ cron: '0 6 * * *', payload: { days: 'seven' } }],
    'Endpoint schedule 0 payload does not match the payloadSchema of "report" at /days: must be number.',
  ],
  [
    'a schedule without a payload, checked as an empty object',
    [{ cron: '0 6 * * *', payload: { days: 7 } }, { cron: '0 7 * * *' }],
    'Endpoint schedule 1 payload does not match the payloadSchema of "report" at (root): must have required property \'days\'.',
  ],
  [
    'an environment schedule payload',
    { default: [{ cron: '0 6 * * *', payload: { days: 7 } }], staging: [{ cron: '0 6 * * *' }] },
    'Endpoint schedule 0 for environment "staging" payload does not match the payloadSchema of "report" at (root): must have required property \'days\'.',
  ],
])('api endpoint throws for %s that misses the payloadSchema', (_, schedules, message) => {
  const components = {
    config: { environments },
    api: [{ id: 'report', type: 'Api', routine: [], payloadSchema: reportSchema, schedules }],
  };
  expect(() => buildApi({ components, context })).toThrow(message);
});

test('api endpoint schedule payloads that match the payloadSchema are valid', () => {
  const components = {
    config: { environments },
    api: [
      {
        id: 'report',
        type: 'Api',
        routine: [],
        payloadSchema: reportSchema,
        schedules: { default: [{ cron: '0 6 * * *', payload: { days: 7 } }] },
      },
    ],
  };
  expect(() => buildApi({ components, context })).not.toThrow();
});

test.each([
  ['allow', 'allow'],
  ['an allow path list', { allow: ['messages'] }],
])('api endpoint payloadOperators %s is valid', (_, payloadOperators) => {
  const components = { api: [{ id: 'save', type: 'Api', routine: [], payloadOperators }] };
  expect(() => buildApi({ components, context })).not.toThrow();
});

test.each([
  ['true', true],
  ['an object without allow', { paths: ['messages'] }],
  ['an allow list with a number', { allow: [1] }],
])('api endpoint payloadOperators %s throws', (_, payloadOperators) => {
  const components = { api: [{ id: 'save', type: 'Api', routine: [], payloadOperators }] };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint "save" "payloadOperators" should be "allow" or an object with an "allow" array of payload paths.'
  );
});

test('api endpoint declaring both webhook and payloadOperators throws', () => {
  const components = {
    api: [{ id: 'hook', type: 'Api', routine: [], webhook: true, payloadOperators: 'allow' }],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint "hook" declares both "webhook" and "payloadOperators". A webhook body is not checked for "$" keys, so there is nothing to allow.'
  );
});

test('api endpoint payloadOperators allow path with an array index throws', () => {
  const components = {
    api: [{ id: 'save', type: 'Api', routine: [], payloadOperators: { allow: ['messages.0'] } }],
  };
  expect(() => buildApi({ components, context })).toThrow(
    'Endpoint "save" "payloadOperators" allow path "messages.0" should be dot-separated keys with no array index or empty segment.'
  );
});
