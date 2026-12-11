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

import { type } from '@lowdefy/helpers';

import JOURNEY_STEP_EXAMPLES from './journeyStepExamples.js';
import readSystemCaller from './readSystemCaller.js';
import validateJourneyUser from './validateJourneyUser.js';

const STEP_KEYS = [
  'click',
  'open',
  'fill',
  'select',
  'clear',
  'press',
  'back',
  'goto',
  'email',
  'as',
  'wait',
  'screenshot',
  'expect',
  'call',
  'request',
  'hold',
  'release',
  'webhook',
];
// The steps a person does to the page. An app error one causes can be
// asserted by an expect.error step straight after it.
const INTERACTION_STEP_KEYS = ['click', 'open', 'fill', 'select', 'clear', 'press', 'back'];
// The steps that call the server directly, with a payload the page would never
// send. Their answer is read by the expect.error and expect.status steps after
// them.
const CALL_STEP_KEYS = ['call', 'request'];
// The steps whose answer the expect.error and expect.status steps after them read: a call or
// request, a release, which answers with the call it let go, and a webhook.
const ANSWER_STEP_KEYS = [...CALL_STEP_KEYS, 'release', 'webhook'];
const EXPECT_KEYS = [
  'state',
  'visible',
  'hidden',
  'text',
  'url',
  'title',
  'calls',
  'error',
  'effect',
  'status',
  'db',
  'sunk',
];
const WAIT_KEYS = ['ms', 'request', 'state'];
// `from` marks where a fill, select or expect.state value came from:
// `recorded` was observed in a trace and runs normally; `shape` is a
// placeholder (value: null) the trace could not hold, which the runner refuses
// until someone fills it in.
const FROM_VALUES = ['recorded', 'shape'];

function describe(value) {
  return JSON.stringify(value);
}

// Returns the single key of a step object, or undefined when the object does
// not have exactly one key.
function getStepKey(step) {
  const keys = Object.keys(step);
  if (keys.length !== 1) {
    return undefined;
  }
  return keys[0];
}

// A step's target is a blockId string or an object that narrows the search:
// `blockId` scopes to the block's #bl- wrapper, `row` and `column` to a grid
// row (zero-based, as displayed) and cell (by col-id) inside it, `text` to the
// interactive control with exactly that text, `containing` to the element
// whose text contains the string (a list row that shows an email address),
// `nth` picks among several matches. `text` alone, with no blockId, searches
// the whole page — that is how portal-rendered controls (confirm dialog
// buttons, modal footers, dropdown menu items) are reached, since they render
// outside every block. `rowKey` names a grid row by its key and `control` a
// control the block draws by its key (a modal's ok, a menu item); both need
// the blockId, and both runners read them, where the others read the page.
const TARGET_KEYS = ['blockId', 'text', 'containing', 'row', 'rowKey', 'column', 'control', 'nth'];

// Why a step refuses a target key, naming the browser form to use instead. No
// covered block has an input in a row, and a control is clicked or seen, never
// typed into or read for its text, so only click and expect.visible and
// expect.hidden take them.
const REFUSED_TARGET_KEY_REASONS = {
  rowKey:
    'a row named by key is clicked or expected; reach an input in a grid row with "row" (the displayed row) and "column"',
  control:
    'a control named by key is clicked, or expected visible or hidden; reach it with "text" (its exact text) instead, after a click or an open that shows it',
};

function isNonEmptyString(value) {
  return type.isString(value) && value !== '';
}

function isIndex(value) {
  return type.isInt(value) && value >= 0;
}

// Names the keys outside `allowed`, so a typo (`colum`, `subjet`) fails before
// the browser opens instead of being ignored.
function findUnknownKeys({ key, params, allowed }) {
  const unknown = Object.keys(params).filter((k) => !allowed.includes(k));
  if (unknown.length === 0) {
    return undefined;
  }
  return `Step "${key}" has unknown key${unknown.length > 1 ? 's' : ''} ${unknown
    .map((k) => `"${k}"`)
    .join(', ')}. Keys are: ${allowed.join(', ')}.`;
}

// Validates the target keys of a step object; `extraKeys` are the step's own
// keys (`value`, `contains`) that may sit beside them. Returns an error
// message, or undefined when the target is well-formed.
// `refusedKeys` are target keys the step does not take, refused with the
// browser form to use instead.
function validateTargetObject({
  key,
  params,
  extraKeys = [],
  refusedKeys = [],
  requireBlockId = false,
}) {
  const refusedKey = refusedKeys.find((refused) => Object.hasOwn(params, refused));
  if (!type.isUndefined(refusedKey)) {
    return `Step "${key}" takes no "${refusedKey}": ${
      REFUSED_TARGET_KEY_REASONS[refusedKey]
    }. Received ${describe(params)}.`;
  }
  const allowed = [...TARGET_KEYS.filter((target) => !refusedKeys.includes(target)), ...extraKeys];
  const unknownKeys = findUnknownKeys({ key, params, allowed });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  if (!type.isUndefined(params.blockId) && !type.isString(params.blockId)) {
    return `Step "${key}" requires "blockId" to be a string. Received ${describe(params.blockId)}.`;
  }
  if (!type.isUndefined(params.text) && !type.isString(params.text)) {
    return `Step "${key}" requires "text" to be a string. Received ${describe(params.text)}.`;
  }
  if (
    !type.isUndefined(params.containing) &&
    (!type.isString(params.containing) || params.containing === '')
  ) {
    return `Step "${key}" requires "containing" to be a non-empty string. Received ${describe(
      params.containing
    )}.`;
  }
  if (!type.isUndefined(params.text) && !type.isUndefined(params.containing)) {
    return `Step "${key}" takes "text" (a control's exact text) or "containing" (text an element contains), not both. Received ${describe(
      params
    )}.`;
  }
  if (!type.isUndefined(params.rowKey) && !isNonEmptyString(params.rowKey)) {
    return `Step "${key}" requires "rowKey" to be a non-empty string, the row's key. Received ${describe(
      params.rowKey
    )}.`;
  }
  if (!type.isUndefined(params.control) && !isNonEmptyString(params.control)) {
    return `Step "${key}" requires "control" to be a non-empty string, the control's key. Received ${describe(
      params.control
    )}.`;
  }
  if (
    (!type.isUndefined(params.rowKey) || !type.isUndefined(params.control)) &&
    type.isUndefined(params.blockId)
  ) {
    return `Step "${key}" requires a "blockId" (the block that draws the row or control) when "rowKey" or "control" is given. Received ${describe(
      params
    )}.`;
  }
  if (!type.isUndefined(params.rowKey) && !type.isUndefined(params.row)) {
    return `Step "${key}" takes "rowKey" (the row's key) or "row" (the displayed row), not both. Received ${describe(
      params
    )}.`;
  }
  const controlWith = ['text', 'containing', 'nth'].find(
    (other) => !type.isUndefined(params[other])
  );
  if (!type.isUndefined(params.control) && !type.isUndefined(controlWith)) {
    return `Step "${key}" takes "control" (the control's key) or "${controlWith}", not both. Received ${describe(
      params
    )}.`;
  }
  if (requireBlockId && type.isUndefined(params.blockId)) {
    return `Step "${key}" requires a "blockId" string. Received ${describe(params)}.`;
  }
  if (
    type.isUndefined(params.blockId) &&
    type.isUndefined(params.text) &&
    type.isUndefined(params.containing)
  ) {
    return `Step "${key}" requires a "blockId", a "text" or a "containing" to target. Received ${describe(
      params
    )}.`;
  }
  if (!type.isUndefined(params.row) && !isIndex(params.row)) {
    return `Step "${key}" requires "row" to be a zero-based row index. Received ${describe(
      params.row
    )}.`;
  }
  if (!type.isUndefined(params.column) && !type.isString(params.column)) {
    return `Step "${key}" requires "column" to be a column id string. Received ${describe(
      params.column
    )}.`;
  }
  if (
    (!type.isUndefined(params.row) || !type.isUndefined(params.column)) &&
    type.isUndefined(params.blockId)
  ) {
    return `Step "${key}" requires a "blockId" (the grid block) when "row" or "column" is given. Received ${describe(
      params
    )}.`;
  }
  if (!type.isUndefined(params.nth) && !isIndex(params.nth)) {
    return `Step "${key}" requires "nth" to be a zero-based index. Received ${describe(
      params.nth
    )}.`;
  }
  return undefined;
}

// open, expect.visible and expect.hidden take a blockId string or a target
// object.
function validateTarget({ key, params, refusedKeys = [] }) {
  if (type.isString(params)) {
    return undefined;
  }
  if (!type.isObject(params)) {
    const keys = TARGET_KEYS.filter((target) => !refusedKeys.includes(target)).join(', ');
    return `Step "${key}" requires a blockId string or a target object { ${keys} }. Received ${describe(
      params
    )}.`;
  }
  return validateTargetObject({ key, params, refusedKeys });
}

// click takes a target and an optional `count` of 1 to 3: that many clicks in
// quick succession, as a person's double click, before the runner settles.
function validateClick(params) {
  if (type.isString(params)) {
    return undefined;
  }
  if (!type.isObject(params)) {
    return validateTarget({ key: 'click', params });
  }
  if (
    !type.isUndefined(params.count) &&
    !(type.isInt(params.count) && params.count >= 1 && params.count <= 3)
  ) {
    return `Step "click" requires "count" to be 1, 2 or 3. Received ${describe(params.count)}.`;
  }
  return validateTargetObject({ key: 'click', params, extraKeys: ['count'] });
}

// expect.calls checks the calls the current actor has made to one request
// (scoped to a page, which defaults to the page the actor is on) or one
// endpoint since the journey started: how many (`count`), and what the last
// one sent (`payload`) and got back (`response`), each a partial match.
function validateCalls(value) {
  if (!type.isObject(value)) {
    return `Step "expect.calls" requires { request, pageId?, count } or { endpoint, count }, where "payload" and "response" may join or replace "count". Received ${describe(
      value
    )}.`;
  }
  const isRequest = !type.isUndefined(value.request);
  const isEndpoint = !type.isUndefined(value.endpoint);
  if (isRequest === isEndpoint) {
    return `Step "expect.calls" requires exactly one of "request" or "endpoint". Received ${describe(
      value
    )}.`;
  }
  const unknownKeys = findUnknownKeys({
    key: 'expect.calls',
    params: value,
    allowed: isRequest
      ? ['request', 'pageId', 'count', 'payload', 'response']
      : ['endpoint', 'count', 'payload', 'response'],
  });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  const idKey = isRequest ? 'request' : 'endpoint';
  if (!type.isString(value[idKey]) || value[idKey] === '') {
    return `Step "expect.calls" requires "${idKey}" to be a non-empty string. Received ${describe(
      value[idKey]
    )}.`;
  }
  if (!type.isUndefined(value.pageId) && (!type.isString(value.pageId) || value.pageId === '')) {
    return `Step "expect.calls" requires "pageId" to be a non-empty string. Received ${describe(
      value.pageId
    )}.`;
  }
  if (type.isUndefined(value.count)) {
    if (type.isUndefined(value.payload) && type.isUndefined(value.response)) {
      return `Step "expect.calls" requires "count" to be a whole number of calls, 0 or more, or a "payload" or "response" to match. Received ${describe(
        value
      )}.`;
    }
    return undefined;
  }
  if (!isIndex(value.count)) {
    return `Step "expect.calls" requires "count" to be a whole number of calls, 0 or more. Received ${describe(
      value.count
    )}.`;
  }
  return undefined;
}

const SYSTEM_SHAPE =
  '{ system: { organization, caller? } }: the organization the call is bound to, and the stand-in caller { id, name }, as a CallApi step\'s "organization" and "caller" bind its target';

// as: { system: { organization, caller? } } binds a system call to an organization, and to a
// stand-in caller, as a CallApi step's "organization" and "caller" do. "as: system" stays the
// call bound to no organization.
function validateSystemBinding({ user }) {
  const otherKeys = Object.keys(user).filter((k) => k !== 'system');
  if (otherKeys.length > 0) {
    return `Step "call" requires "as" with "system" to be ${SYSTEM_SHAPE}, with no other keys. Received ${describe(
      user
    )}.`;
  }
  const binding = user.system;
  if (!type.isObject(binding)) {
    return `Step "call" requires "as.system" to be ${SYSTEM_SHAPE}. Write "as: system" for a call bound to no organization. Received ${describe(
      binding
    )}.`;
  }
  const unknownKeys = Object.keys(binding).filter((k) => !['organization', 'caller'].includes(k));
  if (unknownKeys.length > 0) {
    return `Step "call" has unknown key${unknownKeys.length > 1 ? 's' : ''} ${unknownKeys
      .map((k) => `"as.system.${k}"`)
      .join(', ')}. Keys are: organization, caller.`;
  }
  if (!isNonEmptyString(binding.organization)) {
    return `Step "call" requires "as.system.organization" to be a non-empty organization id string. Received ${describe(
      binding.organization
    )}.`;
  }
  const { caller } = binding;
  if (type.isUndefined(caller)) {
    return undefined;
  }
  if (
    !type.isObject(caller) ||
    !isNonEmptyString(caller.id) ||
    !isNonEmptyString(caller.name) ||
    Object.keys(caller).some((k) => !['id', 'name'].includes(k))
  ) {
    return `Step "call" requires "as.system.caller" to be { id, name }, each a non-empty string, as a CallApi "caller" names the stand-in caller. Received ${describe(
      caller
    )}.`;
  }
  return undefined;
}

// call and request take `as`, who calls: a data set user's name, "none" for
// signed out or an inline user object, as the journey's own `user` does. One
// call has one caller, so a list is refused. A call also takes "system", which runs the endpoint
// as a cron or internal run does, or { system: { organization, caller? } }, which binds that run
// to an organization; a page request always has a caller, so a request refuses both.
function validateCallUser({ key, user }) {
  if (type.isUndefined(user)) {
    return undefined;
  }
  if (readSystemCaller(user) !== null) {
    if (key === 'request') {
      return 'Step "request" cannot run "as: system": a page request is always sent by a person on the page. Call the endpoint the request reaches with a "call" step "as: system" instead.';
    }
    return user === 'system' ? undefined : validateSystemBinding({ user });
  }
  if (type.isArray(user) || !type.isUndefined(validateJourneyUser({ user }).error)) {
    return `Step "${key}" requires "as" to be a data set user's name, "none" to call signed out, or an inline user object. Received ${describe(
      user
    )}.`;
  }
  return undefined;
}

// call: { endpoint, payload?, as? } calls an endpoint directly and request:
// { pageId, requestId, payload?, as? } a page's request, as the journey's user
// or the user named in `as`. They send what a page would never send (another
// company's ids, operator objects, wrong types); a request the page sends is
// reached through its own event instead.
function validateCall({ key, params }) {
  const idKeys = key === 'call' ? ['endpoint'] : ['pageId', 'requestId'];
  if (!type.isObject(params)) {
    return `Step "${key}" requires { ${idKeys.join(', ')}, payload?, as? }. Received ${describe(
      params
    )}.`;
  }
  const unknownKeys = findUnknownKeys({
    key,
    params,
    allowed: [...idKeys, 'payload', 'as'],
  });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  const missing = idKeys.find((idKey) => !type.isString(params[idKey]) || params[idKey] === '');
  if (!type.isUndefined(missing)) {
    return `Step "${key}" requires "${missing}" to be a non-empty string. Received ${describe(
      params[missing]
    )}.`;
  }
  if (!type.isUndefined(params.payload) && !type.isObject(params.payload)) {
    return `Step "${key}" requires "payload" to be an object. Received ${describe(
      params.payload
    )}.`;
  }
  return validateCallUser({ key, user: params.as });
}

// hold: { requestId, endpoint?, pageId? } sets a pause gate on the next routine to reach that
// request; endpoint and pageId narrow it when two routines share a request id.
function validateHold(params) {
  if (!type.isObject(params)) {
    return `Step "hold" requires { requestId, endpoint?, pageId? }. Received ${describe(params)}.`;
  }
  const unknownKeys = findUnknownKeys({
    key: 'hold',
    params,
    allowed: ['requestId', 'endpoint', 'pageId'],
  });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  if (!type.isString(params.requestId) || params.requestId === '') {
    return `Step "hold" requires "requestId" to be a non-empty string. Received ${describe(
      params.requestId
    )}.`;
  }
  const invalid = ['endpoint', 'pageId'].find(
    (idKey) =>
      !type.isUndefined(params[idKey]) && (!type.isString(params[idKey]) || params[idKey] === '')
  );
  if (!type.isUndefined(invalid)) {
    return `Step "hold" requires "${invalid}" to be a non-empty string. Received ${describe(
      params[invalid]
    )}.`;
  }
  return undefined;
}

// release: <requestId>, or release: { requestId, endpoint?, pageId? } to name one of two holds
// on one request id, as the hold named it.
function validateRelease(params) {
  if (type.isString(params) && params !== '') {
    return undefined;
  }
  if (!type.isObject(params)) {
    return `Step "release" requires the requestId of a "hold" step before it, or { requestId, endpoint?, pageId? }. Received ${describe(
      params
    )}.`;
  }
  const unknownKeys = findUnknownKeys({
    key: 'release',
    params,
    allowed: ['requestId', 'endpoint', 'pageId'],
  });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  const invalid = ['requestId', 'endpoint', 'pageId'].find(
    (idKey) =>
      (idKey === 'requestId' || !type.isUndefined(params[idKey])) &&
      (!type.isString(params[idKey]) || params[idKey] === '')
  );
  if (!type.isUndefined(invalid)) {
    return `Step "release" requires "${invalid}" to be a non-empty string. Received ${describe(
      params[invalid]
    )}.`;
  }
  return undefined;
}

function isStringMap(value) {
  return type.isObject(value) && Object.values(value).every((entry) => type.isString(entry));
}

// webhook: { endpoint, body, query?, headers? } posts to a webhook endpoint as a third party
// does: body is sent as raw text (a string as written, anything else as JSON), and query and
// headers are strings, as they arrive over HTTP.
function validateWebhook(params) {
  if (!type.isObject(params)) {
    return `Step "webhook" requires { endpoint, body, query?, headers? }. Received ${describe(
      params
    )}.`;
  }
  const unknownKeys = findUnknownKeys({
    key: 'webhook',
    params,
    allowed: ['endpoint', 'body', 'query', 'headers'],
  });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  if (!type.isString(params.endpoint) || params.endpoint === '') {
    return `Step "webhook" requires "endpoint" to be a non-empty string. Received ${describe(
      params.endpoint
    )}.`;
  }
  if (type.isUndefined(params.body)) {
    return 'Step "webhook" requires "body": a string is sent as written, anything else as JSON.';
  }
  const invalid = ['query', 'headers'].find(
    (mapKey) => !type.isUndefined(params[mapKey]) && !isStringMap(params[mapKey])
  );
  if (!type.isUndefined(invalid)) {
    return `Step "webhook" requires "${invalid}" to be an object of strings. Received ${describe(
      params[invalid]
    )}.`;
  }
  return undefined;
}

// expect.status reads the HTTP status of the last call or request's answer.
function validateStatus(value) {
  if (!type.isInt(value) || value < 100 || value > 599) {
    return `Step "expect.status" requires an HTTP status code, a whole number from 100 to 599, e.g. 403. Received ${describe(
      value
    )}.`;
  }
  return undefined;
}

// expect.db reads the journey's data set database: the documents in
// `collection` (in the database of the connection `connectionId`, default the
// session's one database) that `match` finds number `count`, or are the list
// `equals` in _id order, each document holding at least the keys given.
function validateDb(value) {
  if (!type.isObject(value)) {
    return `Step "expect.db" requires { collection, connectionId?, match, count } or { collection, connectionId?, match, equals }. Received ${describe(
      value
    )}.`;
  }
  const unknownKeys = findUnknownKeys({
    key: 'expect.db',
    params: value,
    allowed: ['collection', 'connectionId', 'match', 'count', 'equals'],
  });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  if (!type.isString(value.collection) || value.collection === '') {
    return `Step "expect.db" requires "collection" to be a non-empty string. Received ${describe(
      value.collection
    )}.`;
  }
  if (
    !type.isUndefined(value.connectionId) &&
    (!type.isString(value.connectionId) || value.connectionId === '')
  ) {
    return `Step "expect.db" requires "connectionId" to be a non-empty string. Received ${describe(
      value.connectionId
    )}.`;
  }
  if (!type.isObject(value.match)) {
    return `Step "expect.db" requires "match" to be a query object, {} for every document. Received ${describe(
      value.match
    )}.`;
  }
  const hasCount = !type.isUndefined(value.count);
  const hasEquals = !type.isUndefined(value.equals);
  if (hasCount === hasEquals) {
    return `Step "expect.db" requires exactly one of "count" or "equals". Received ${describe(
      value
    )}.`;
  }
  if (hasCount && !isIndex(value.count)) {
    return `Step "expect.db" requires "count" to be a whole number of documents, 0 or more. Received ${describe(
      value.count
    )}.`;
  }
  if (hasEquals && (!type.isArray(value.equals) || !value.equals.every(type.isObject))) {
    return `Step "expect.db" requires "equals" to be a list of documents. Received ${describe(
      value.equals
    )}.`;
  }
  return undefined;
}

// expect.sunk reads the requests the journey's data session recorded instead of sending to an
// outside service, stubbed ones included: those of `connectionType`, `requestType` and
// `requestId` number `count`, or the last of them holds `match`; with neither, there is one.
function validateSunk(value) {
  if (!type.isObject(value)) {
    return `Step "expect.sunk" requires { connectionType?, requestType?, requestId?, count?, match? }. Received ${describe(
      value
    )}.`;
  }
  const unknownKeys = findUnknownKeys({
    key: 'expect.sunk',
    params: value,
    allowed: ['connectionType', 'requestType', 'requestId', 'count', 'match'],
  });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  const textKey = ['connectionType', 'requestType', 'requestId'].find(
    (key) => !type.isUndefined(value[key]) && (!type.isString(value[key]) || value[key] === '')
  );
  if (!type.isUndefined(textKey)) {
    return `Step "expect.sunk" requires "${textKey}" to be a non-empty string. Received ${describe(
      value[textKey]
    )}.`;
  }
  if (!type.isUndefined(value.count) && !isIndex(value.count)) {
    return `Step "expect.sunk" requires "count" to be a whole number of requests, 0 or more. Received ${describe(
      value.count
    )}.`;
  }
  if (!type.isUndefined(value.match) && !type.isObject(value.match)) {
    return `Step "expect.sunk" requires "match" to be an object of the request values to match. Received ${describe(
      value.match
    )}.`;
  }
  return undefined;
}

function validateFrom({ key, from }) {
  if (type.isUndefined(from) || FROM_VALUES.includes(from)) {
    return undefined;
  }
  return `Step "${key}" requires "from" to be one of ${FROM_VALUES.map((v) => `"${v}"`).join(
    ', '
  )}. Received ${describe(from)}.`;
}

// fill and select take the target keys beside `value`; the block is required
// because a value is typed into a block's input, never a page-wide control. A
// null value is only a placeholder, so it needs `from: shape` to say so.
function validateBlockValue({ key, params }) {
  if (!type.isObject(params)) {
    return `Step "${key}" requires { blockId, value }. Received ${describe(params)}.`;
  }
  if (type.isUndefined(params.value)) {
    return `Step "${key}" requires a "value". Received ${describe(params)}.`;
  }
  const fromError = validateFrom({ key, from: params.from });
  if (!type.isUndefined(fromError)) {
    return fromError;
  }
  if (params.value === null && params.from !== 'shape') {
    return `Step "${key}" requires a non-null "value"; a placeholder value: null is marked from: shape. Received ${describe(
      params
    )}.`;
  }
  return validateTargetObject({
    key,
    params,
    extraKeys: ['value', 'from'],
    refusedKeys: ['rowKey', 'control'],
    requireBlockId: true,
  });
}

// wait takes { ms }, { request } or { state }; a bare number is read as { ms }.
function validateWait(params) {
  if (type.isNumber(params)) {
    return undefined;
  }
  if (!type.isObject(params)) {
    return `Step "wait" requires one of { ms }, { request }, { state }. Received ${describe(
      params
    )}.`;
  }
  const key = getStepKey(params);
  if (!WAIT_KEYS.includes(key)) {
    return `Step "wait" requires exactly one of ${WAIT_KEYS.map((k) => `"${k}"`).join(
      ', '
    )}. Received ${describe(params)}.`;
  }
  if (key === 'ms' && !type.isNumber(params.ms)) {
    return `Step "wait" requires "ms" to be a number. Received ${describe(params.ms)}.`;
  }
  if (key !== 'ms' && !type.isString(params[key])) {
    return `Step "wait" requires "${key}" to be a string. Received ${describe(params[key])}.`;
  }
  return undefined;
}

// goto takes a pageId string, or { pageId, pathParams, urlQuery, urlHash } for a
// page whose path has placeholders or that reads _url_query or _url_hash. Path
// values are the strings the URL carries. A string that reads as a URL is
// refused with the object that says it, since a page id never holds one.
function validateGoto(params) {
  if (type.isString(params) && /^\/|[?#]/.test(params)) {
    return `Step "goto" takes a pageId, not a URL. Write { pageId, urlQuery, urlHash } for a page opened with a query or a fragment, e.g. { goto: { pageId: magic-link, urlHash: { token: abc } } }. Received ${describe(
      params
    )}.`;
  }
  if (type.isString(params) && params !== '') {
    return undefined;
  }
  if (!type.isObject(params)) {
    return `Step "goto" requires a pageId string or { pageId, pathParams, urlQuery, urlHash }. Received ${describe(
      params
    )}.`;
  }
  const unknownKeys = findUnknownKeys({
    key: 'goto',
    params,
    allowed: ['pageId', 'pathParams', 'urlQuery', 'urlHash'],
  });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  if (!type.isString(params.pageId) || params.pageId === '') {
    return `Step "goto" requires a "pageId" string. Received ${describe(params.pageId)}.`;
  }
  if (
    !type.isUndefined(params.pathParams) &&
    (!type.isObject(params.pathParams) || !Object.values(params.pathParams).every(type.isString))
  ) {
    return `Step "goto" requires "pathParams" to be an object of strings, one per path placeholder. Received ${describe(
      params.pathParams
    )}.`;
  }
  if (!type.isUndefined(params.urlQuery) && !type.isObject(params.urlQuery)) {
    return `Step "goto" requires "urlQuery" to be an object. Received ${describe(
      params.urlQuery
    )}.`;
  }
  if (!type.isUndefined(params.urlHash) && !type.isObject(params.urlHash)) {
    return `Step "goto" requires "urlHash" to be an object. Received ${describe(params.urlHash)}.`;
  }
  return undefined;
}

// The target keys a clear refuses beside rowKey and control: they name an element by what the
// page shows, and a clear clicks the clear button of the input its block draws.
const CLEAR_REFUSED_KEYS = ['text', 'containing', 'nth'];

// clear takes a blockId string or a target object with a blockId, and row and column for an
// input in a grid row: it clicks the clear (x) button of the block's input.
function validateClear(params) {
  if (type.isString(params) && params !== '') {
    return undefined;
  }
  if (!type.isObject(params)) {
    return `Step "clear" requires a blockId string or { blockId }. Received ${describe(params)}.`;
  }
  const refusedKey = CLEAR_REFUSED_KEYS.find((key) => Object.hasOwn(params, key));
  if (!type.isUndefined(refusedKey)) {
    return `Step "clear" takes no "${refusedKey}": a clear clicks the clear button of the input a block draws, so name the block by blockId, with row and column for an input in a grid row. Received ${describe(
      params
    )}.`;
  }
  return validateTargetObject({
    key: 'clear',
    params,
    refusedKeys: ['rowKey', 'control', ...CLEAR_REFUSED_KEYS],
    requireBlockId: true,
  });
}

// fill takes { blockId, value }, or { blockId, fromEmail } to type text read
// from an email - a one-time code - instead of a literal value.
function validateFill(params) {
  if (!type.isObject(params) || type.isUndefined(params.fromEmail)) {
    return validateBlockValue({ key: 'fill', params });
  }
  if (!type.isUndefined(params.value)) {
    return `Step "fill" takes a "value" or a "fromEmail", not both. Received ${describe(params)}.`;
  }
  const fromEmailError = validateFromEmail(params.fromEmail);
  if (!type.isUndefined(fromEmailError)) {
    return fromEmailError;
  }
  return validateTargetObject({
    key: 'fill',
    params,
    extraKeys: ['fromEmail'],
    refusedKeys: ['rowKey', 'control'],
    requireBlockId: true,
  });
}

// fill.fromEmail reads the newest message to `to` (optionally narrowed by
// subject) and takes the first match of the regular expression `match`.
function validateFromEmail(params) {
  if (!type.isObject(params)) {
    return `Step "fill" requires "fromEmail" to be { to, subject, match }. Received ${describe(
      params
    )}.`;
  }
  const unknownKeys = findUnknownKeys({
    key: 'fill.fromEmail',
    params,
    allowed: ['to', 'subject', 'match'],
  });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  if (!type.isString(params.to) || params.to === '') {
    return `Step "fill.fromEmail" requires a "to" address string. Received ${describe(params.to)}.`;
  }
  if (!type.isUndefined(params.subject) && !type.isString(params.subject)) {
    return `Step "fill.fromEmail" requires "subject" to be a string. Received ${describe(
      params.subject
    )}.`;
  }
  if (!type.isString(params.match) || params.match === '') {
    return `Step "fill.fromEmail" requires a "match" regular expression string, e.g. "\\b\\d{6}\\b" for a six-digit code. Received ${describe(
      params.match
    )}.`;
  }
  try {
    new RegExp(params.match);
  } catch (error) {
    return `Step "fill.fromEmail" requires "match" to be a valid regular expression: ${error.message}.`;
  }
  return undefined;
}

// email opens the newest message to `to`, optionally narrowed by subject.
function validateEmail(params) {
  if (!type.isObject(params)) {
    return `Step "email" requires { to, subject }. Received ${describe(params)}.`;
  }
  const unknownKeys = findUnknownKeys({ key: 'email', params, allowed: ['to', 'subject'] });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  if (!type.isString(params.to) || params.to === '') {
    return `Step "email" requires a "to" address string. Received ${describe(params.to)}.`;
  }
  if (!type.isUndefined(params.subject) && !type.isString(params.subject)) {
    return `Step "email" requires "subject" to be a string. Received ${describe(params.subject)}.`;
  }
  return undefined;
}

// expect.state checks its own keys because a mistyped `from` (`form: shape`)
// would otherwise pass silently, and the runner would never refuse the
// placeholder it was meant to mark.
function validateExpectState(value) {
  if (!type.isObject(value) || !type.isString(value.path) || !('equals' in value)) {
    return `Step "expect.state" requires { path, equals }. Received ${describe(value)}.`;
  }
  const unknownKeys = findUnknownKeys({
    key: 'expect.state',
    params: value,
    allowed: ['path', 'equals', 'from'],
  });
  if (!type.isUndefined(unknownKeys)) {
    return unknownKeys;
  }
  return validateFrom({ key: 'expect.state', from: value.from });
}

function validateExpect(params) {
  if (!type.isObject(params)) {
    return `Step "expect" requires one of { state }, { visible }, { hidden }, { text }, { url }, { title }, { calls }, { error }, { effect }, { status }, { db }, { sunk }. Received ${describe(
      params
    )}.`;
  }
  const key = getStepKey(params);
  if (!EXPECT_KEYS.includes(key)) {
    return `Step "expect" requires exactly one of ${EXPECT_KEYS.map((k) => `"${k}"`).join(
      ', '
    )}. Received ${describe(params)}.`;
  }
  const value = params[key];
  switch (key) {
    case 'state':
      return validateExpectState(value);
    case 'visible':
      return validateTarget({ key: 'expect.visible', params: value });
    case 'hidden':
      return validateTarget({ key: 'expect.hidden', params: value });
    case 'calls':
      return validateCalls(value);
    case 'text':
      if (!type.isObject(value) || !type.isString(value.contains)) {
        return `Step "expect.text" requires { blockId, contains }. Received ${describe(value)}.`;
      }
      return validateTargetObject({
        key: 'expect.text',
        params: value,
        extraKeys: ['contains'],
        refusedKeys: ['control'],
        requireBlockId: true,
      });
    case 'url':
      if (!type.isObject(value) || !type.isString(value.contains)) {
        return `Step "expect.url" requires { contains }. Received ${describe(value)}.`;
      }
      return undefined;
    case 'title': {
      const titleKey = type.isObject(value) ? getStepKey(value) : undefined;
      if (!['equals', 'contains'].includes(titleKey) || !type.isString(value[titleKey])) {
        return `Step "expect.title" requires { equals } or { contains } with a string. Received ${describe(
          value
        )}.`;
      }
      return undefined;
    }
    case 'error':
      if (!type.isString(value) || value.length === 0) {
        return `Step "expect.error" requires a non-empty string, text the app error's message contains. Received ${describe(
          value
        )}.`;
      }
      return undefined;
    case 'effect':
      if (value !== true) {
        return `Step "expect.effect" takes only true: write { "expect": { "effect": true } }. Received ${describe(
          value
        )}.`;
      }
      return undefined;
    case 'status':
      return validateStatus(value);
    case 'db':
      return validateDb(value);
    case 'sunk':
      return validateSunk(value);
    default:
      return undefined;
  }
}

// What an expectation that reads the interaction just before it does with
// that interaction, for the placement message.
const FOLLOWS_INTERACTION = {
  error: 'whose app errors it claims',
  effect: 'whose effect it checks',
};

// The call or request whose answer an expect.error or expect.status at `index`
// reads: the last step before it that is not an expect, when that is a call or
// request. Several expects may read one answer, since it does not change.
function findAnsweredCall({ steps, index }) {
  for (let before = index - 1; before >= 0; before -= 1) {
    const key = getStepKey(steps[before]);
    if (key !== 'expect') {
      return ANSWER_STEP_KEYS.includes(key) ? key : undefined;
    }
  }
  return undefined;
}

// A release is `release: <requestId>` or `release: { requestId, endpoint?, pageId? }`.
function readReleaseKey(release) {
  return type.isString(release) ? { requestId: release } : release;
}

// Whether a release could let go of the call a hold parked: the same request id, and no endpoint
// or pageId that the two both give and give differently.
function releaseFitsHold({ hold, key }) {
  return ['requestId', 'endpoint', 'pageId'].every(
    (field) => type.isNone(hold[field]) || type.isNone(key[field]) || hold[field] === key[field]
  );
}

// A release lets go of a call a hold step before it parked, so a hold before it fits it, and the
// holds before it on its request id outnumber the releases of that id before it. Which parked
// call it lets go is matched when it runs (createJourneyRaces).
function validateReleasePlacement({ steps, index }) {
  const key = readReleaseKey(steps[index].release);
  const { requestId } = key;
  const before = steps.slice(0, index);
  const holds = before.filter((step) => step.hold?.requestId === requestId);
  const releases = before.filter(
    (step) => readReleaseKey(step.release)?.requestId === requestId
  ).length;
  if (!holds.some((step) => releaseFitsHold({ hold: step.hold, key }))) {
    return holds.length === 0
      ? `Step "release" names request "${requestId}", which no "hold" step before it holds. A release lets go of the call a hold parked.`
      : `Step "release" names request "${requestId}" with an endpoint or pageId that no "hold" of that request before it has. A release lets go of the call a hold parked.`;
  }
  if (holds.length > releases) {
    return undefined;
  }
  return `Step "release" names request "${requestId}", whose every "hold" before it an earlier release already let go. Each release needs a hold of its own.`;
}

function describePrevious(previousKey) {
  return type.isUndefined(previousKey) ? 'the start of the journey' : `a "${previousKey}" step`;
}

// expect.error claims the app errors of the interaction just before it, and
// expect.effect checks that interaction did something, so each must follow
// one. expect.error may read a call or request's answer instead, and
// expect.status only reads one.
function validatePlacement({ steps, index }) {
  const step = steps[index];
  if (getStepKey(step) === 'release') {
    return validateReleasePlacement({ steps, index });
  }
  if (getStepKey(step) !== 'expect') {
    return undefined;
  }
  const expectKey = getStepKey(step.expect);
  const previous = steps[index - 1];
  const previousKey = type.isUndefined(previous) ? undefined : getStepKey(previous);
  if (expectKey === 'status' && type.isUndefined(findAnsweredCall({ steps, index }))) {
    return `Step "expect.status" must follow a "call", "request", "release" or "webhook" step, whose answer it reads; only expect steps may sit between them. Received it after ${describePrevious(
      previousKey
    )}.`;
  }
  if (type.isUndefined(FOLLOWS_INTERACTION[expectKey])) {
    return undefined;
  }
  if (expectKey === 'error' && !type.isUndefined(findAnsweredCall({ steps, index }))) {
    return undefined;
  }
  if (!INTERACTION_STEP_KEYS.includes(previousKey)) {
    return `Step "expect.${expectKey}" must directly follow an interaction step (${INTERACTION_STEP_KEYS.join(
      ', '
    )}), ${FOLLOWS_INTERACTION[expectKey]}. Received it after ${describePrevious(previousKey)}.`;
  }
  return undefined;
}

// The examples an error about this step ends with: the expect kind's own when
// the step names a known one.
function getExamplesKey(step) {
  const key = getStepKey(step);
  if (key === 'expect' && type.isObject(step.expect)) {
    const expectKey = getStepKey(step.expect);
    if (EXPECT_KEYS.includes(expectKey)) {
      return `expect.${expectKey}`;
    }
  }
  return key;
}

function withExamples({ message, step }) {
  const examples = JOURNEY_STEP_EXAMPLES[getExamplesKey(step)];
  return `${message} Example: ${examples.map(describe).join(' or ')}.`;
}

// Validates one step's shape. Returns an error message, or undefined when the
// step is well-formed.
function validateStep(step) {
  if (!type.isObject(step)) {
    return `Journey steps must be objects with one key. Received ${describe(step)}.`;
  }
  const key = getStepKey(step);
  if (type.isUndefined(key) || !STEP_KEYS.includes(key)) {
    const received = type.isUndefined(key) ? Object.keys(step).join(', ') : key;
    return `Unknown journey step "${received}". Steps are: ${STEP_KEYS.join(', ')}.`;
  }
  const message = validateStepParams({ key, params: step[key] });
  if (type.isUndefined(message)) {
    return undefined;
  }
  return withExamples({ message, step });
}

function validateStepParams({ key, params }) {
  switch (key) {
    case 'click':
      return validateClick(params);
    case 'open':
      return validateTarget({ key: 'open', params, refusedKeys: ['rowKey', 'control'] });
    case 'fill':
      return validateFill(params);
    case 'select':
      return validateBlockValue({ key, params });
    case 'clear':
      return validateClear(params);
    case 'press':
      if (!type.isString(params)) {
        return `Step "press" requires a key string such as "Enter" or "Mod+k". Received ${describe(
          params
        )}.`;
      }
      return undefined;
    case 'back':
      if (!type.isNone(params) && params !== true) {
        return `Step "back" takes no value: write { "back": true }. Received ${describe(params)}.`;
      }
      return undefined;
    case 'goto':
      return validateGoto(params);
    case 'email':
      return validateEmail(params);
    case 'as':
      if (!type.isString(params) || params === '') {
        return `Step "as" requires an actor name string, e.g. "invitee". Received ${describe(
          params
        )}.`;
      }
      return undefined;
    case 'wait':
      return validateWait(params);
    case 'screenshot':
      if (!type.isNone(params) && !type.isString(params) && params !== true) {
        return `Step "screenshot" takes an optional name string. Received ${describe(params)}.`;
      }
      return undefined;
    case 'expect':
      return validateExpect(params);
    case 'call':
    case 'request':
      return validateCall({ key, params });
    case 'hold':
      return validateHold(params);
    case 'release':
      return validateRelease(params);
    case 'webhook':
      return validateWebhook(params);
    default:
      return undefined;
  }
}

// Checks the whole journey before a browser is opened, so an agent gets a
// grammar mistake back in milliseconds instead of after a page load. Returns
// { error } naming the offending step, or {} when every step is well-formed.
function validateJourneySteps({ steps }) {
  if (!type.isArray(steps)) {
    return { error: `runJourney requires "steps" to be an array. Received ${describe(steps)}.` };
  }
  for (let index = 0; index < steps.length; index += 1) {
    const message = validateStep(steps[index]) ?? validatePlacement({ steps, index });
    if (!type.isUndefined(message)) {
      return { error: `Step ${index}: ${message}` };
    }
  }
  return {};
}

export {
  ANSWER_STEP_KEYS,
  CALL_STEP_KEYS,
  INTERACTION_STEP_KEYS,
  STEP_KEYS,
  TARGET_KEYS,
  getStepKey,
};
export default validateJourneySteps;
