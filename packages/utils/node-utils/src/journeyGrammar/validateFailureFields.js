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

// The fields a forced failure's error carries, as a journey stub's `fail` object and a test's
// fail() take them: `message`, `code` (a string, or a number as some drivers use) and `statusCode`
// (an HTTP status), each optional. `name` leads each error, as the caller names the failure
// ('Journey stub "fail"', 'fail'). Returns an error message or undefined.
function validateFailureFields({ failure, name }) {
  const { code, message, statusCode } = failure;
  if (!type.isUndefined(message) && !(type.isString(message) && message !== '')) {
    return `${name} "message" should be a non-empty string. Received ${JSON.stringify(message)}.`;
  }
  if (!type.isUndefined(code) && !(type.isString(code) && code !== '') && !type.isInt(code)) {
    return `${name} "code" should be a non-empty string or a whole number. Received ${JSON.stringify(
      code
    )}.`;
  }
  if (
    !type.isUndefined(statusCode) &&
    !(type.isInt(statusCode) && statusCode >= 100 && statusCode < 600)
  ) {
    return `${name} "statusCode" should be an HTTP status, a whole number from 100 to 599. Received ${JSON.stringify(
      statusCode
    )}.`;
  }
  return undefined;
}

export default validateFailureFields;
