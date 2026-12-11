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

import JOURNEY_STEP_EXAMPLES from './journeyStepExamples.js';

// The journey step grammar as a JSON schema, for agents to read. The grammar
// itself is validateJourneySteps; its tests check this schema accepts and
// refuses the same steps. Rules across steps (expect.error and expect.effect
// directly follow an interaction, expect.status follows a call, request,
// release or webhook, a release follows a hold of its request) and
// a fromEmail match being a valid regular expression are checked by the
// validator only.

const nonEmptyString = { type: 'string', minLength: 1 };
const index = { type: 'integer', minimum: 0 };
const FROM = {
  enum: ['recorded', 'shape'],
  description:
    'Where the value came from: "recorded" (observed in a trace) or "shape" (value: null, a placeholder the runner refuses until it is filled in).',
};

const TARGET_PROPERTIES = {
  blockId: { type: 'string', description: "Scopes the target to the block's wrapper." },
  text: {
    type: 'string',
    description:
      'Exact text of the interactive control to use. Without blockId it searches the whole page, which reaches confirm dialog buttons, modal footers, dropdown menu items and email links. A click, visible or hidden by text runs headless when it lands in a ClickableHtml.',
  },
  containing: {
    ...nonEmptyString,
    description:
      'Text the element shows, e.g. the email address a list row shows. A click, visible or hidden by containing runs headless when it lands in a ClickableHtml.',
  },
  row: {
    ...index,
    description:
      'Zero-based grid row, as displayed. Needs blockId. Browser only: name the row with rowKey to run headless.',
  },
  rowKey: {
    ...nonEmptyString,
    description:
      "The grid row whose key this is (the field the AgGrid rowId names, else id or _id; Table's rowKey, else _id or id), or the data-id of a ClickableHtml element (with control). Clicks the row's first cell, or the cell in column. Stays put when the grid sorts and runs headless. Needs blockId; not with row.",
  },
  column: { type: 'string', description: 'Grid column id. Needs blockId.' },
  control: {
    ...nonEmptyString,
    description:
      "The key of a control the block draws: ok or cancel on a Modal or ConfirmModal, a DropdownButton item's eventName, a DropdownMenu link's id, a Menu link's pageId (else id), the eventName of a grid cell's button, menu item or switch (with rowKey), a ClickableHtml element's data-event (with rowKey, its data-id), and ok or cancel on the confirm a ClickableHtml event asks. Opens the block's dropdown, or the ClickableHtml popover that holds it, first when it is closed. Runs headless (in an expectation, on a ClickableHtml only). Needs blockId; not with text, containing or nth.",
  },
  nth: { ...index, description: 'Zero-based pick among several matches.' },
};

// Pairs of target keys a target never holds together.
const EXCLUSIVE_TARGET_KEYS = [
  ['text', 'containing'],
  ['rowKey', 'row'],
  ['control', 'text'],
  ['control', 'containing'],
  ['control', 'nth'],
];

// `refuse` lists target keys the step does not take.
function targetObject({ properties = {}, required = [], refuse = [], requireBlockId = false }) {
  const targetProperties = Object.fromEntries(
    Object.entries(TARGET_PROPERTIES).filter(([key]) => !refuse.includes(key))
  );
  const exclusive = EXCLUSIVE_TARGET_KEYS.filter(
    (pair) => !pair.some((key) => refuse.includes(key))
  );
  const schema = {
    type: 'object',
    properties: { ...targetProperties, ...properties },
    additionalProperties: false,
    required,
    dependencies: Object.fromEntries(
      ['row', 'rowKey', 'column', 'control']
        .filter((key) => !refuse.includes(key))
        .map((key) => [key, ['blockId']])
    ),
  };
  // JSON Schema refuses an empty allOf, which a step refusing a key of every pair would write.
  if (exclusive.length > 0) {
    schema.allOf = exclusive.map((pair) => ({ not: { required: pair } }));
  }
  if (requireBlockId) {
    schema.required = ['blockId', ...required];
  } else {
    schema.anyOf = [
      { required: ['blockId'] },
      { required: ['text'] },
      { required: ['containing'] },
    ];
  }
  return schema;
}

function target({ refuse = [] } = {}) {
  return {
    description: 'A blockId string, or a target object.',
    oneOf: [{ type: 'string' }, targetObject({ refuse })],
  };
}

// expect.visible and expect.hidden read a row by key or a control by key: a ClickableHtml
// element (its data-event and data-id) or its open confirm's ok, headless too, or any other
// block's control, which a headless run leaves to the browser at that step.
const EXPECT_TARGET = target();

// A null value is a placeholder, so it must be marked from: shape.
const VALUE_PLACEHOLDER_RULE = {
  if: { properties: { value: { type: 'null' } }, required: ['value'] },
  then: { properties: { from: { const: 'shape' } }, required: ['from'] },
};

const FROM_EMAIL = {
  type: 'object',
  description:
    'Type text read from the newest email to "to": the first match of the regular expression "match", or its first capture group.',
  properties: {
    to: nonEmptyString,
    subject: { type: 'string' },
    match: { ...nonEmptyString, description: 'A regular expression, e.g. "\\\\b\\\\d{6}\\\\b".' },
  },
  required: ['to', 'match'],
  additionalProperties: false,
};

// No covered block has an input in a row, and a control is clicked, never typed into.
const VALUE_REFUSED_KEYS = ['rowKey', 'control'];

function valueTarget() {
  return {
    ...targetObject({
      properties: { value: {}, from: FROM },
      required: ['value'],
      refuse: VALUE_REFUSED_KEYS,
      requireBlockId: true,
    }),
    ...VALUE_PLACEHOLDER_RULE,
  };
}

function singleKey(properties) {
  return Object.entries(properties).map(([key, value]) => ({
    type: 'object',
    properties: { [key]: value },
    required: [key],
    additionalProperties: false,
  }));
}

const CALL_MATCH_PROPERTIES = {
  count: index,
  payload: { description: 'Partial match on the payload the last call sent.' },
  response: { description: 'Partial match on the response the last call got.' },
};

const CALL_MATCH_REQUIRED = [
  { required: ['count'] },
  { required: ['payload'] },
  { required: ['response'] },
];

const EXPECT_KINDS = {
  state: {
    type: 'object',
    description: 'State at "path" deep-equals "equals".',
    properties: { path: { type: 'string' }, equals: {}, from: FROM },
    required: ['path', 'equals'],
    additionalProperties: false,
  },
  visible: EXPECT_TARGET,
  hidden: {
    ...EXPECT_TARGET,
    description:
      'Nothing the target names is visible. Passes at once when nothing matches yet, so pair it with something that must be present first.',
  },
  text: targetObject({
    properties: { contains: { type: 'string' } },
    required: ['contains'],
    refuse: ['control'],
    requireBlockId: true,
  }),
  url: {
    type: 'object',
    properties: { contains: { type: 'string' } },
    required: ['contains'],
  },
  title: {
    description: 'The document title.',
    oneOf: singleKey({ equals: { type: 'string' }, contains: { type: 'string' } }),
  },
  calls: {
    description:
      'The calls this actor made to the request (on pageId, default the current page) or the endpoint since the journey started: how many ("count"), and what the last one sent ("payload") and got back ("response"). payload and response match partially: each key given must deep-equal the call\'s. Give at least one of count, payload and response.',
    oneOf: [
      {
        type: 'object',
        properties: {
          request: nonEmptyString,
          pageId: nonEmptyString,
          ...CALL_MATCH_PROPERTIES,
        },
        required: ['request'],
        anyOf: CALL_MATCH_REQUIRED,
        additionalProperties: false,
      },
      {
        type: 'object',
        properties: { endpoint: nonEmptyString, ...CALL_MATCH_PROPERTIES },
        required: ['endpoint'],
        anyOf: CALL_MATCH_REQUIRED,
        additionalProperties: false,
      },
    ],
  },
  error: {
    ...nonEmptyString,
    description:
      'Text an app error contains: one raised by the interaction step directly before this one, or the error answer of the call or request before it (only expect steps between).',
  },
  status: {
    type: 'integer',
    minimum: 100,
    maximum: 599,
    description:
      'The HTTP status of the answer to the call or request before this step (only expect steps between), e.g. 401 or 403.',
  },
  db: {
    type: 'object',
    description:
      'The documents "match" finds in "collection" of the journey\'s data set database (on connection "connectionId", default the app\'s one database): "count" of them, or exactly the list "equals" in _id order, each document holding at least the keys given. Proves a write happened, or did not.',
    properties: {
      collection: nonEmptyString,
      connectionId: nonEmptyString,
      match: { type: 'object', description: 'A MongoDB query; {} matches every document.' },
      count: index,
      equals: { type: 'array', items: { type: 'object' } },
    },
    required: ['collection', 'match'],
    oneOf: [{ required: ['count'] }, { required: ['equals'] }],
    additionalProperties: false,
  },
  sunk: {
    type: 'object',
    description:
      'What outside services the journey\'s data session was asked: the requests it recorded instead of sending, stubbed ones included, narrowed by "connectionType", "requestType" and "requestId". "count": how many there are; "match": a partial match on the request properties of the last of them. With neither, at least one must be there. Needs a data set.',
    properties: {
      connectionType: nonEmptyString,
      requestType: nonEmptyString,
      requestId: nonEmptyString,
      count: index,
      match: { type: 'object', description: "Partial match on the last request's properties." },
    },
    additionalProperties: false,
  },
  effect: {
    const: true,
    description:
      'Fails when the interaction step directly before this one did nothing: no event ran, the page did not change, no request or endpoint was called and the URL stayed the same.',
  },
};

const CALL_AS = {
  description:
    'Who calls: a data set user\'s name, "none" for signed out, an inline user object, "system" to run the endpoint as a cron or internal run does (no user, InternalApi endpoints callable; headless only), or { system: { organization, caller? } } to run it as the system bound to that organization, with the stand-in caller { id, name }, as a CallApi with "organization" and "caller" runs its target (the tenant wall filters and stamps with the organization; _user is { id, name, organization_id, system: true }, or null with no caller; headless only). Defaults to the journey\'s user.',
  anyOf: [
    nonEmptyString,
    {
      type: 'object',
      required: ['system'],
      properties: {
        system: {
          type: 'object',
          required: ['organization'],
          properties: {
            organization: {
              ...nonEmptyString,
              description: 'The organization id the call is bound to.',
            },
            caller: {
              type: 'object',
              description: 'The stand-in caller, as a CallApi "caller" names it.',
              required: ['id', 'name'],
              properties: { id: nonEmptyString, name: nonEmptyString },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    { type: 'object', not: { required: ['system'] } },
  ],
};

// A page request is always sent by a person on the page, so it takes no "system" caller.
const REQUEST_AS = {
  description:
    'Who calls: a data set user\'s name, "none" for signed out, or an inline user object. Defaults to the journey\'s user.',
  anyOf: [
    { ...nonEmptyString, not: { const: 'system' } },
    { type: 'object', not: { required: ['system'] } },
  ],
};

const STRING_MAP = { type: 'object', additionalProperties: { type: 'string' } };

const CALL_PAYLOAD = {
  type: 'object',
  description:
    'The payload, sent as given: ids, operator objects or wrong types a page would never send.',
};

const STEPS = {
  click: {
    description:
      'Click a target. "count": 2 or 3 clicks in quick succession, a double click. { blockId, rowKey } clicks a grid row by its key (with column, that cell; with control, that row\'s control) and { blockId, control } a control the block draws (a ClickableHtml element by its data-event, with rowKey its data-id), both headless too.',
    oneOf: [
      { type: 'string' },
      targetObject({ properties: { count: { type: 'integer', minimum: 1, maximum: 3 } } }),
    ],
  },
  open: {
    ...target({ refuse: VALUE_REFUSED_KEYS }),
    description:
      "Open an input's dropdown or picker popup and wait for it to show, so a following screenshot captures it.",
  },
  fill: {
    description: 'Type a value into a block, or text read from an email.',
    oneOf: [
      valueTarget(),
      targetObject({
        properties: { fromEmail: FROM_EMAIL },
        required: ['fromEmail'],
        refuse: VALUE_REFUSED_KEYS,
        requireBlockId: true,
      }),
    ],
  },
  select: {
    ...valueTarget(),
    description:
      'Pick an option by exact text: a dropdown option, a radio, button or segmented option in the block, or a checkbox option in the block, which it ticks and never unticks.',
  },
  clear: {
    description:
      "Click the clear (x) button of an input, as a person clears a date picker, selector or text input with allowClear. Takes a blockId, with row and column for an input in a grid row. Fails when the block shows no clear button: allowClear is off, it holds no value, or it is disabled. A fill of '' does not clear a date picker, which keeps its date.",
    oneOf: [
      nonEmptyString,
      targetObject({
        refuse: [...VALUE_REFUSED_KEYS, 'text', 'containing', 'nth'],
        requireBlockId: true,
      }),
    ],
  },
  press: {
    type: 'string',
    description: 'A key, e.g. "Enter" or "Mod+k" (Mod is Meta or Control per platform).',
  },
  back: { enum: [true, null], description: 'The browser Back button.' },
  goto: {
    description: 'Load an app page like a typed URL.',
    oneOf: [
      nonEmptyString,
      {
        type: 'object',
        properties: {
          pageId: nonEmptyString,
          pathParams: {
            type: 'object',
            additionalProperties: { type: 'string' },
            description: "One string per placeholder of the page's path.",
          },
          urlQuery: { type: 'object' },
          urlHash: {
            type: 'object',
            description:
              'The URL fragment, written as a query string as urlQuery is, which _url_hash reads.',
          },
        },
        required: ['pageId'],
        additionalProperties: false,
      },
    ],
  },
  email: {
    type: 'object',
    description:
      'Open the newest email to "to" that arrived during this journey, subject containing the text, waiting for it if needed.',
    properties: { to: nonEmptyString, subject: { type: 'string' } },
    required: ['to'],
    additionalProperties: false,
  },
  as: {
    ...nonEmptyString,
    description:
      'Switch to another person, with their own browser and cookies. The journey starts as "main".',
  },
  wait: {
    description:
      'Wait for a request started since the last interaction to finish, or for a state path to be defined. { ms } (or a bare number of ms) waits a fixed time, which the lowdefy test lint refuses (L3): prefer a request, a state or an expect.',
    oneOf: [
      { type: 'number' },
      ...singleKey({
        ms: { type: 'number' },
        request: { type: 'string' },
        state: { type: 'string' },
      }),
    ],
  },
  screenshot: {
    description: 'Capture the page, with an optional name.',
    anyOf: [{ type: 'string' }, { enum: [true, null] }],
  },
  expect: {
    description:
      'Assert one thing about the page, the answer of the call before it, or the database. Each waits until it holds or the step times out.',
    oneOf: singleKey(EXPECT_KINDS),
  },
  call: {
    type: 'object',
    description:
      'Call an endpoint directly, outside any page, as the journey\'s user or the user named in "as". For what a page would never send; reach a call the page sends through its own event instead. "as": "system" runs a cron or InternalApi endpoint as the system does, and "as": { "system": { "organization", "caller" } } as a CallApi bound to that organization runs it. Read the answer with expect: { status } and expect: { error }.',
    properties: { endpoint: nonEmptyString, payload: CALL_PAYLOAD, as: CALL_AS },
    required: ['endpoint'],
    additionalProperties: false,
  },
  request: {
    type: 'object',
    description:
      'Call a page\'s request directly, as the journey\'s user or the user named in "as". For what the page would never send; reach a request the page sends through its own event instead. Read the answer with expect: { status } and expect: { error }.',
    properties: {
      pageId: nonEmptyString,
      requestId: nonEmptyString,
      payload: CALL_PAYLOAD,
      as: REQUEST_AS,
    },
    required: ['pageId', 'requestId'],
    additionalProperties: false,
  },
  hold: {
    type: 'object',
    description:
      'Set a pause gate: the next routine to reach request "requestId" (a request step\'s id in an endpoint routine, or a page request\'s id) stops just before it runs, once. "endpoint" or "pageId" narrow it when two routines share the id. The next call or request step that reaches it is parked and passes, and the steps after it run; expect steps after it read nothing from it. Headless only.',
    properties: { requestId: nonEmptyString, endpoint: nonEmptyString, pageId: nonEmptyString },
    required: ['requestId'],
    additionalProperties: false,
  },
  release: {
    description:
      'Let the call parked at the gate a "hold" step set on this request id go, wait for it to answer, and make its answer the one the expect steps after it read. Give { requestId, endpoint, pageId } to name one of two holds on one request id: it lets go of the call parked at the request it names, matched as a hold matches. A gate no call reached, or a call still parked when the journey ends, fails the journey. Headless only.',
    oneOf: [
      nonEmptyString,
      {
        type: 'object',
        properties: { requestId: nonEmptyString, endpoint: nonEmptyString, pageId: nonEmptyString },
        required: ['requestId'],
        additionalProperties: false,
      },
    ],
  },
  webhook: {
    type: 'object',
    description:
      'Post to a webhook endpoint as the third party that sends it does, so its "verify" gate runs. "body" is sent as raw text: a string as written, anything else as JSON. A signature header is a literal, computed once with the test secret the app\'s verifier reads. Read the answer with expect: { status } and expect: { error }, and what it wrote with expect: { db }.',
    properties: {
      endpoint: nonEmptyString,
      body: { description: 'The request body: a string sent as written, anything else as JSON.' },
      query: { ...STRING_MAP, description: 'The query string, as strings.' },
      headers: { ...STRING_MAP, description: 'Request headers, as strings.' },
    },
    required: ['endpoint', 'body'],
    additionalProperties: false,
  },
};

function stepSchema(key) {
  return {
    type: 'object',
    properties: { [key]: { ...STEPS[key], examples: JOURNEY_STEP_EXAMPLES[key] } },
    required: [key],
    additionalProperties: false,
  };
}

const JOURNEY_STEP_SCHEMAS = Object.fromEntries(
  Object.keys(STEPS).map((key) => [key, stepSchema(key)])
);

const journeyStepSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Journey step',
  description:
    'One step of a journey: an object with exactly one key, the step name. A target is a blockId string or an object of { blockId, text, containing, row, rowKey, column, control, nth }; fill, select, clear and expect.text need a blockId, and so do rowKey and control. rowKey (a grid row by its key) and control (a control the block draws, by its key) run headless and in the browser; row and nth read the page and run in the browser only. A click, expect.visible or expect.hidden by text or containing (and nth beside them) runs headless when what it names is in the html of a ClickableHtml block, and in the browser otherwise. click, expect.visible and expect.hidden take rowKey and control, expect.text takes rowKey; fill, select, clear and open take neither. expect.error and expect.effect must directly follow an interaction step (click, open, fill, select, clear, press, back). expect.error may instead read the answer of a call, request, release or webhook step, and expect.status must; only expect steps may sit between the call and them. A release names the requestId of a hold step before it, with its endpoint or pageId when two holds share the id. A request takes no "as": "system". A journey with no pageId runs only call, request, hold, release, webhook, as, wait: { ms } and expect on error, status, calls (with a pageId for a request), db or sunk.',
  oneOf: Object.values(JOURNEY_STEP_SCHEMAS),
};

export { JOURNEY_STEP_SCHEMAS };
export default journeyStepSchema;
