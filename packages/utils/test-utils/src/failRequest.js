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
import { validateFailureFields } from '@lowdefy/node-utils';

import checkSessionOpen from './checkSessionOpen.js';
import { addFailGate } from './dataSets/index.js';

const KEYS = new Set(['requestId', 'endpoint', 'pageId', 'message', 'code', 'statusCode', 'times']);

function isText(value) {
  return type.isString(value) && value !== '';
}

function isTimes(value) {
  return value === 'all' || (type.isInt(value) && value > 0);
}

// Makes a request fail, for a test of a routine's error handling. The next request with this id (a
// request step in an endpoint routine, or a page request's id), on any connection, throws a
// ServiceError with `message` before it runs, as a real outage would; every other request runs for
// real. `code` and `statusCode` are carried on the error, as an outside service's refusal carries
// them, for a routine that branches on what it was refused with; with either, `message` may be left
// out, and a refusal (a 404, a duplicate key) throws a RequestError, as the real one would
// (createForcedFailure). `endpoint` and `pageId` narrow it when two routines share a request id. `times` fails the
// next n matching requests, or 'all' of them; once by default. The gate is kept on the data session
// until reset().
function failRequest({ gate, testSession }) {
  checkSessionOpen({ testSession });
  if (!type.isObject(gate)) {
    throw new Error(
      `fail takes { requestId, endpoint?, pageId?, message?, code?, statusCode?, times? }. Received ${JSON.stringify(
        gate
      )}.`
    );
  }
  const unknown = Object.keys(gate).find((key) => !KEYS.has(key));
  if (!type.isUndefined(unknown)) {
    throw new Error(
      `fail does not take "${unknown}". It takes requestId, endpoint, pageId, message, code, statusCode and times.`
    );
  }
  const { code, endpoint, message, pageId, requestId, statusCode, times } = gate;
  if (!isText(requestId)) {
    throw new Error(`fail takes a requestId. Received ${JSON.stringify(requestId)}.`);
  }
  if (!type.isUndefined(endpoint) && !isText(endpoint)) {
    throw new Error(
      `fail "endpoint" should be an endpoint id. Received ${JSON.stringify(endpoint)}.`
    );
  }
  if (!type.isUndefined(pageId) && !isText(pageId)) {
    throw new Error(`fail "pageId" should be a page id. Received ${JSON.stringify(pageId)}.`);
  }
  if (type.isUndefined(message) && type.isUndefined(code) && type.isUndefined(statusCode)) {
    throw new Error(
      'fail takes the message the request fails with, or the code or statusCode its error carries. Received none of them.'
    );
  }
  const failureError = validateFailureFields({
    failure: { code, message, statusCode },
    name: 'fail',
  });
  if (!type.isUndefined(failureError)) {
    throw new Error(failureError);
  }
  if (!type.isUndefined(times) && !isTimes(times)) {
    throw new Error(
      `fail "times" should be a whole number above 0 or "all". Received ${JSON.stringify(times)}.`
    );
  }
  addFailGate({
    code,
    endpoint,
    message,
    pageId,
    requestId,
    session: testSession.dataSession.session,
    statusCode,
    times,
  });
}

export default failRequest;
