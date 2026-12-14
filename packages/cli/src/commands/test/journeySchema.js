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

import { STEP_KEYS } from '@lowdefy/node-utils';

import casesSchema from './casesSchema.js';

const DAY = '^\\d{4}-\\d{2}-\\d{2}$';
const WINDOW = '^\\d{4}-\\d{2}-\\d{2}/\\d{4}-\\d{2}-\\d{2}$';

function count({ key }) {
  return {
    type: 'integer',
    minimum: 0,
    errorMessage: `Journey "${key}" should be a whole number of 0 or more.`,
  };
}

const MONTH = '^\\d{4}-\\d{2}$';
const SEQUENCE = '^v\\d+-[0-9a-f]{8}$';

function sequenceSchema({ key }) {
  return {
    type: 'string',
    pattern: SEQUENCE,
    errorMessage: `Journey "${key}" should be a flow id such as v1-3f9a12c0.`,
  };
}

function pageIdSchema({ key }) {
  return {
    type: 'string',
    errorMessage: `Journey "${key}" should be a page id.`,
  };
}

function flowSchema({ key }) {
  return {
    type: 'array',
    items: { type: 'string' },
    errorMessage: `Journey "${key}" should be a list of "<page> <step>" lines.`,
  };
}

function monthsSchema({ key }) {
  return {
    type: 'array',
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['month', 'days', 'sessions', 'persons', 'orgs', 'failures'],
      properties: {
        month: {
          type: 'string',
          pattern: MONTH,
          errorMessage: `Journey "${key}[].month" should be a month as YYYY-MM.`,
        },
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 31,
          errorMessage: `Journey "${key}[].days" should be a whole number of days from 1 to 31.`,
        },
        sessions: count({ key: `${key}[].sessions` }),
        persons: count({ key: `${key}[].persons` }),
        orgs: count({ key: `${key}[].orgs` }),
        failures: count({ key: `${key}[].failures` }),
      },
      errorMessage: {
        type: `Journey "${key}" entries should be objects.`,
        additionalProperties: `Journey "${key}" entries have an unknown key. Keys are: month, days, sessions, persons, orgs, failures.`,
        required: `Journey "${key}" entries should have month, days, sessions, persons, orgs and failures.`,
      },
    },
    errorMessage: { type: `Journey "${key}" should be a list of months.` },
  };
}

// Production use counted by calendar month, for the flow the journey's steps
// walk now (`sequence`, `pageId`, `flow`) and for the flows it walked before
// (`deprecated`).
const monthlyProductionSchema = {
  additionalProperties: false,
  required: ['sequence', 'pageId', 'flow', 'months'],
  properties: {
    sequence: sequenceSchema({ key: 'evidence.production.sequence' }),
    pageId: pageIdSchema({ key: 'evidence.production.pageId' }),
    flow: flowSchema({ key: 'evidence.production.flow' }),
    months: monthsSchema({ key: 'evidence.production.months' }),
    deprecated: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['sequence', 'pageId', 'flow', 'replaced', 'months'],
        properties: {
          sequence: sequenceSchema({ key: 'evidence.production.deprecated[].sequence' }),
          pageId: pageIdSchema({ key: 'evidence.production.deprecated[].pageId' }),
          flow: flowSchema({ key: 'evidence.production.deprecated[].flow' }),
          replaced: {
            type: 'string',
            pattern: DAY,
            errorMessage:
              'Journey "evidence.production.deprecated[].replaced" should be a date as YYYY-MM-DD.',
          },
          months: monthsSchema({ key: 'evidence.production.deprecated[].months' }),
        },
        errorMessage: {
          type: 'Journey "evidence.production.deprecated" entries should be objects.',
          additionalProperties:
            'Journey "evidence.production.deprecated" entries have an unknown key. Keys are: sequence, pageId, flow, replaced, months.',
          required:
            'Journey "evidence.production.deprecated" entries should have sequence, pageId, flow, replaced and months.',
        },
      },
      errorMessage: {
        type: 'Journey "evidence.production.deprecated" should be a list of flows.',
      },
    },
  },
  errorMessage: {
    additionalProperties:
      'Journey "evidence.production" has an unknown key. Keys are: sequence, pageId, flow, months, deprecated.',
    required: 'Journey "evidence.production" should have sequence, pageId, flow and months.',
  },
};

// The window shape monthly evidence replaced, accepted for one minor release
// so committed journeys still validate until their next refresh rewrites them.
const legacyProductionSchema = {
  additionalProperties: false,
  required: ['sessions', 'persons', 'orgs', 'share', 'failures', 'window'],
  properties: {
    sessions: count({ key: 'evidence.production.sessions' }),
    persons: count({ key: 'evidence.production.persons' }),
    orgs: count({ key: 'evidence.production.orgs' }),
    failures: count({ key: 'evidence.production.failures' }),
    share: {
      type: 'number',
      minimum: 0,
      maximum: 1,
      errorMessage: 'Journey "evidence.production.share" should be a number from 0 to 1.',
    },
    window: {
      type: 'string',
      pattern: WINDOW,
      errorMessage:
        'Journey "evidence.production.window" should be two dates as YYYY-MM-DD/YYYY-MM-DD.',
    },
  },
  errorMessage: {
    additionalProperties:
      'Journey "evidence.production" has an unknown key. Keys are: sessions, persons, orgs, share, failures, window.',
    required:
      'Journey "evidence.production" should have sessions, persons, orgs, share, failures and window.',
  },
};

// How much real use backs a journey. Only `lowdefy journeys evidence --refresh`
// writes it, so every level is strict: a hand-edited typo fails here, before
// the browser opens. killed <= total is checked in validateJourney.
const evidenceSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    production: {
      type: 'object',
      // The legacy shape is told apart by its own keys; anything else is
      // checked as monthly evidence.
      if: {
        anyOf: [
          { required: ['months'] },
          { not: { anyOf: [{ required: ['sessions'] }, { required: ['window'] }] } },
        ],
      },
      then: monthlyProductionSchema,
      else: legacyProductionSchema,
      errorMessage: {
        type: 'Journey "evidence.production" should be an object.',
        if: 'Journey "evidence.production" should be monthly evidence or, until its next refresh, the window shape it replaced.',
      },
    },
    dev: {
      not: {},
      errorMessage:
        'Journey "evidence" has a "dev" key, which nothing reads. Delete it: dev sessions are read with lowdefy journeys session.',
    },
    mutation: {
      type: 'object',
      additionalProperties: false,
      required: ['killed', 'total'],
      properties: {
        killed: count({ key: 'evidence.mutation.killed' }),
        total: count({ key: 'evidence.mutation.total' }),
        unique: count({ key: 'evidence.mutation.unique' }),
      },
      errorMessage: {
        type: 'Journey "evidence.mutation" should be an object.',
        additionalProperties:
          'Journey "evidence.mutation" has an unknown key. Keys are: killed, total, unique.',
        required: 'Journey "evidence.mutation" should have killed and total.',
      },
    },
    refreshed: {
      type: 'string',
      pattern: DAY,
      errorMessage: 'Journey "evidence.refreshed" should be a date as YYYY-MM-DD.',
    },
  },
  errorMessage: {
    type: 'Journey "evidence" should be an object.',
    additionalProperties:
      'Journey "evidence" has an unknown key. Keys are: production, mutation, refreshed.',
  },
};

// The keys a journey file may have at its root.
const properties = {
  name: {
    type: 'string',
    maxLength: 100,
    errorMessage: {
      type: 'Journey "name" should be a string.',
      maxLength: 'Journey "name" should be at most 100 characters.',
    },
  },
  // What the journey proves, in at most 60 words: the pattern allows up to
  // 60 runs of non-space characters.
  description: {
    type: 'string',
    pattern: '^\\s*(?:\\S+\\s+){0,59}\\S*\\s*$',
    errorMessage: {
      type: 'Journey "description" should be a string.',
      pattern: 'Journey "description" should be at most 60 words.',
    },
  },
  // A page id, not a URL: a path, query or fragment written here would reach the page route as
  // part of the id, as a goto's string would (validateGoto refuses that too).
  pageId: {
    type: 'string',
    pattern: '^[^/?#][^?#]*$',
    description:
      'The page the journey opens. Left out, the journey opens no page and runs only call, request, as, wait: { ms } and expect on error, status, calls or db.',
    errorMessage: {
      type: 'Journey "pageId" should be a string.',
      pattern:
        'Journey "pageId" should be a page id, not a URL. Write urlQuery and urlHash beside it for a page opened with a query or a fragment, e.g. pageId: magic-link with urlHash: { token: abc }.',
    },
  },
  // Must match the data set name pattern in @lowdefy/node-utils.
  data: {
    type: 'string',
    pattern: '^[a-z0-9][a-z0-9_-]{0,63}$',
    description:
      "The data set (tests/data/<name>.yaml) the journey runs on, in a fresh database of its own. Every value the journey types, selects, clicks by text or asserts comes from the data set's fixtures or users, or is UI text. See https://docs.lowdefy.com/journey-data-sets.",
    errorMessage:
      'Journey "data" should be a data set name (tests/data/<name>.yaml): lowercase letters, digits, "-" and "_".',
  },
  // validateJourney checks a list with validateJourneyUser: names only, and
  // a data set to read them from.
  user: {
    anyOf: [
      { type: 'object' },
      { const: 'none' },
      { type: 'string' },
      { type: 'array', items: { type: 'string' } },
    ],
    description:
      'Who the journey runs as: an inline user object, "none" for signed out, the name of a user in the journey\'s data set, or a list of data set user names to run the journey once as each, reported as "<name> [<user>]".',
    errorMessage:
      'Journey "user" should be an inline user object, e.g. {roles: [admin]}, "none" to sign in through the app, the name of a user in the journey\'s data set, or a list of such names, e.g. [admin, member].',
  },
  pathParams: {
    type: 'object',
    additionalProperties: { type: 'string' },
    description:
      "Values for the placeholders of the page's path, one string per placeholder, read by _path_params.",
    errorMessage:
      'Journey "pathParams" should be an object of strings, one per placeholder of the page\'s path.',
  },
  urlQuery: {
    type: 'object',
    errorMessage: { type: 'Journey "urlQuery" should be an object.' },
  },
  urlHash: {
    type: 'object',
    description:
      "The first page's URL fragment, written as a query string as urlQuery is, read by _url_hash.",
    errorMessage: { type: 'Journey "urlHash" should be an object.' },
  },
  // The sections of the suite the journey belongs to, for `lowdefy test
  // --tag`. validateJourney checks each tag against the grammar's pattern.
  tags: {
    type: 'array',
    items: { type: 'string' },
    uniqueItems: true,
    description:
      'Sections of the suite the journey belongs to, such as smoke or review. `lowdefy test --tag <tag>` runs the journeys carrying any of the given tags.',
    errorMessage: 'Journey "tags" should be a list of distinct tag strings, e.g. [smoke, review].',
  },
  // Written by `lowdefy journeys variants` on the edge-case candidates it
  // generates: the journey it varies, the kind of edge case and its detail.
  variant: {
    type: 'object',
    required: ['of', 'kind', 'detail'],
    additionalProperties: false,
    properties: {
      of: { type: 'string', errorMessage: { type: 'Journey "variant.of" should be a string.' } },
      kind: {
        type: 'string',
        errorMessage: { type: 'Journey "variant.kind" should be a string.' },
      },
      detail: {
        type: 'string',
        errorMessage: { type: 'Journey "variant.detail" should be a string.' },
      },
    },
    errorMessage: {
      type: 'Journey "variant" should be an object { of, kind, detail }.',
      required: 'Journey "variant" should have "of", "kind" and "detail".',
      additionalProperties: 'Journey "variant" should only have "of", "kind" and "detail".',
    },
  },
  // Must match MAX_JOURNEY_TIMEOUT in @lowdefy/server-dev.
  timeout: {
    type: 'integer',
    minimum: 1,
    maximum: 60000,
    errorMessage:
      'Journey "timeout" should be a whole number of milliseconds from 1 to 60000 - how long each step may wait.',
  },
  // A flow being retired from the app, while the team watches its
  // production use drain: refresh keeps counting it.
  deprecated: {
    type: 'boolean',
    description:
      'Marks a journey whose flow is being retired from the app. `lowdefy journeys evidence --refresh` keeps counting its production use.',
    errorMessage: 'Journey "deprecated" should be true or false.',
  },
  // Read by the browser test pool: a journey marked serial runs with no
  // other journey in flight.
  serial: {
    type: 'boolean',
    description:
      'Runs the journey with no other journey in flight. Mark a data-set journey that depends on something outside its data session: the clock, a file, or an outside service that is not stubbed.',
    errorMessage: 'Journey "serial" should be true or false.',
  },
  evidence: evidenceSchema,
  // expandCases expands the table before a run is validated, so a run never carries it.
  cases: casesSchema,
  // validateJourney checks each entry with validateJourneyStub.
  stubs: {
    type: 'array',
    description:
      'Answers for outside requests and forced failures of any request, set on the data session the journey runs on. Each entry is an answer { connectionType, requestType, answer, requestId?, endpoint?, pageId?, match? } or a forced failure { requestId, endpoint?, pageId?, fail, times? }, where fail is a message or { message?, code?, statusCode? }.',
    errorMessage: 'Journey "stubs" should be a list of answer and forced failure stubs.',
  },
  steps: {
    type: 'array',
    minItems: 1,
    items: {
      type: 'object',
      minProperties: 1,
      maxProperties: 1,
      propertyNames: { enum: STEP_KEYS },
      errorMessage: {
        type: 'Journey step should be an object with exactly one key.',
        minProperties: 'Journey step should have exactly one key.',
        maxProperties: 'Journey step should have exactly one key.',
        propertyNames: `Unknown journey step key. Steps are: ${STEP_KEYS.join(', ')}.`,
      },
    },
    errorMessage: {
      type: 'Journey "steps" should be an array of steps.',
      minItems: 'Journey "steps" should have at least one step.',
    },
  },
};

const JOURNEY_KEYS = Object.keys(properties).join(', ');

// The step grammar itself lives in @lowdefy/node-utils, shared with the dev
// server's journey runner; this schema checks the file's shape and the step
// names, and validateJourney runs the grammar over the steps. pageId may be
// left out when every step runs without a page, which validateJourney checks
// against the steps.
const journeySchema = {
  type: 'object',
  required: ['name', 'steps'],
  // A misspelt key fails the journey rather than being ignored: `seriel: true`
  // would otherwise run a serial journey beside others.
  additionalProperties: false,
  properties,
  errorMessage: {
    type: 'Journey should be an object.',
    // `| safe`: the message is plain text, so a key is shown as written, not HTML-escaped.
    additionalProperties: `Journey has {% if params.errors | length > 1 %}unknown keys{% else %}an unknown key{% endif %} {% for error in params.errors %}"{{ error.params.additionalProperty | safe }}"{% if not loop.last %}, {% endif %}{% endfor %}. Keys are: ${JOURNEY_KEYS}.`,
    required: {
      name: 'Journey should have required property "name".',
      steps: 'Journey should have required property "steps".',
    },
  },
};

export default journeySchema;
