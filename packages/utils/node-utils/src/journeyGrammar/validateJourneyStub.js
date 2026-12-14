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

import validateFailureFields from './validateFailureFields.js';

const ANSWER_KEYS = [
  'connectionType',
  'requestType',
  'answer',
  'requestId',
  'endpoint',
  'pageId',
  'match',
];
const FAIL_KEYS = ['requestId', 'endpoint', 'pageId', 'fail', 'times'];
const FAILURE_KEYS = ['message', 'code', 'statusCode'];

const SHAPE =
  'A journey stub should be an answer, { connectionType, requestType, answer, requestId?, endpoint?, pageId?, match? }, or a forced failure, { requestId, endpoint?, pageId?, fail, times? }, where fail is a message or { message?, code?, statusCode? }.';

function describe(value) {
  return JSON.stringify(value);
}

function isText(value) {
  return type.isString(value) && value !== '';
}

function findUnknownKey({ keys, stub }) {
  return Object.keys(stub).find((key) => !keys.includes(key));
}

function checkText({ key, stub, required }) {
  if (type.isUndefined(stub[key])) {
    return required ? `A journey stub needs "${key}".` : undefined;
  }
  if (!isText(stub[key])) {
    return `Journey stub "${key}" should be a non-empty string. Received ${describe(stub[key])}.`;
  }
  return undefined;
}

// `fail` is the message the request fails with, or { message?, code?, statusCode? } for a
// failure a routine tells apart by what the outside service answered.
function checkFailure({ fail }) {
  if (type.isString(fail)) {
    return checkText({ key: 'fail', stub: { fail }, required: true });
  }
  if (!type.isObject(fail)) {
    return `Journey stub "fail" should be a message or { message?, code?, statusCode? }. Received ${describe(
      fail
    )}.`;
  }
  const unknown = findUnknownKey({ keys: FAILURE_KEYS, stub: fail });
  if (!type.isUndefined(unknown)) {
    return `Journey stub "fail" does not take "${unknown}". It takes ${FAILURE_KEYS.join(', ')}.`;
  }
  if (Object.keys(fail).length === 0) {
    return 'Journey stub "fail" needs a message, code or statusCode.';
  }
  return validateFailureFields({ failure: fail, name: 'Journey stub "fail"' });
}

function validateFail({ stub }) {
  const unknown = findUnknownKey({ keys: FAIL_KEYS, stub });
  if (!type.isUndefined(unknown)) {
    return `A forced failure stub does not take "${unknown}". It takes ${FAIL_KEYS.join(', ')}.`;
  }
  const textError = ['requestId', 'endpoint', 'pageId']
    .map((key) => checkText({ key, stub, required: key === 'requestId' }))
    .find((error) => !type.isUndefined(error));
  if (!type.isUndefined(textError)) {
    return textError;
  }
  const failError = checkFailure({ fail: stub.fail });
  if (!type.isUndefined(failError)) {
    return failError;
  }
  const { times } = stub;
  if (!type.isUndefined(times) && times !== 'all' && !(type.isInt(times) && times > 0)) {
    return `Journey stub "times" should be a whole number above 0 or "all". Received ${describe(
      times
    )}.`;
  }
  return undefined;
}

function validateAnswer({ stub }) {
  const unknown = findUnknownKey({ keys: ANSWER_KEYS, stub });
  if (!type.isUndefined(unknown)) {
    return `An answer stub does not take "${unknown}". It takes ${ANSWER_KEYS.join(', ')}.`;
  }
  const textError = ['connectionType', 'requestType', 'requestId', 'endpoint', 'pageId']
    .map((key) =>
      checkText({ key, stub, required: key === 'connectionType' || key === 'requestType' })
    )
    .find((error) => !type.isUndefined(error));
  if (!type.isUndefined(textError)) {
    return textError;
  }
  if (!Object.hasOwn(stub, 'answer')) {
    return 'An answer stub needs "answer", what the request answers.';
  }
  if (!type.isUndefined(stub.match) && !type.isObject(stub.match)) {
    return `Journey stub "match" should be an object of the request values to match. Received ${describe(
      stub.match
    )}.`;
  }
  return undefined;
}

// One entry of a journey's `stubs`: an answer for an outside request, or a forced failure of any
// request. `fail` makes it a forced failure. Returns { error } or {}.
function validateJourneyStub({ stub }) {
  if (!type.isObject(stub)) {
    return { error: `${SHAPE} Received ${describe(stub)}.` };
  }
  const error = Object.hasOwn(stub, 'fail') ? validateFail({ stub }) : validateAnswer({ stub });
  return type.isUndefined(error) ? {} : { error };
}

export default validateJourneyStub;
