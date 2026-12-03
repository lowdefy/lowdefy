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

import { expect, test, vi } from 'vitest';
import { ConfigError, RequestError, ServiceError, UserError } from '@lowdefy/errors';

import createReportError from './createReportError.js';

const fields = { endpointId: 'save_step', stepId: 'notify', connectionId: 'workflows' };
const requestConfig = { '~k': 'step_key', connectionId: 'workflows', type: 'WorkflowSubmit' };

function setup() {
  const handleError = vi.fn(async (error) => {
    error.handled = true;
  });
  const logger = { warn: vi.fn() };
  const reportError = createReportError({ fields, handleError, logger, requestConfig });
  return { handleError, logger, reportError };
}

test('reportError sends a raw error to handleError as a located RequestError', async () => {
  const { handleError, reportError } = setup();
  const result = await reportError(new Error('Send failed.'));
  expect(result).toBeUndefined();
  expect(handleError).toHaveBeenCalledTimes(1);
  const [reported] = handleError.mock.calls[0];
  expect(reported).toBeInstanceOf(RequestError);
  expect(reported).toMatchObject({ ...fields, configKey: 'step_key' });
  expect(reported.cause.message).toBe('Send failed.');
});

test('reportError keeps the connection error out of the logged error', async () => {
  const { handleError, reportError } = setup();
  const raw = Object.assign(new Error('Write rejected.'), {
    document: { email: 'person@example.com' },
  });
  await reportError(raw);
  const [reported] = handleError.mock.calls[0];
  expect(reported.received).toBeUndefined();
  expect(reported.cause).not.toBe(raw);
  expect(reported.cause.document).toBeUndefined();
  expect(JSON.stringify(reported)).not.toContain('person@example.com');
});

test('reportError reports the same error once when called twice', async () => {
  const { handleError, reportError } = setup();
  const error = new Error('Send failed.');
  await reportError(error);
  await reportError(error);
  expect(handleError).toHaveBeenCalledTimes(1);
  expect(error.handled).toBe(true);
});

test('reportError does not report an error already logged where it was raised', async () => {
  const { handleError, reportError } = setup();
  const error = new ConfigError('Already logged.');
  error.handled = true;
  await reportError(error);
  expect(handleError).not.toHaveBeenCalled();
});

test('reportError stamps a Lowdefy error with the step ids without wrapping it', async () => {
  const { handleError, reportError } = setup();
  const error = new ServiceError('Mail service down.', { service: 'workflows' });
  await reportError(error);
  expect(handleError).toHaveBeenCalledWith(error);
  expect(error).toMatchObject({ ...fields, configKey: 'step_key' });
});

test('reportError logs an expected outcome as a warning, not a fault', async () => {
  const { handleError, logger, reportError } = setup();
  const error = new UserError('Already submitted.');
  await reportError(error);
  expect(handleError).not.toHaveBeenCalled();
  expect(logger.warn).toHaveBeenCalledWith(
    { event: 'warn_request_reported_user_error', err: error },
    'Already submitted.'
  );
  expect(error.handled).toBe(true);
});

test('reportError reports a thrown value that is not an error', async () => {
  const { handleError, reportError } = setup();
  await reportError('a string');
  expect(handleError).toHaveBeenCalledTimes(1);
  expect(handleError.mock.calls[0][0]).toBeInstanceOf(RequestError);
});

test('reportError marks the error before handleError finishes, so an unawaited report still dedupes', async () => {
  let finish;
  const handleError = vi.fn(
    (error) =>
      new Promise((resolve) => {
        finish = () => {
          error.handled = true;
          resolve();
        };
      })
  );
  const reportError = createReportError({
    fields,
    handleError,
    logger: { warn: vi.fn() },
    requestConfig,
  });
  const error = new Error('Send failed.');
  const pending = reportError(error);
  expect(error.handled).toBe(true);
  await reportError(error);
  finish();
  await pending;
  expect(handleError).toHaveBeenCalledTimes(1);
});

test('reportError logs an error the request signal caused as a cancellation, not a fault', async () => {
  const { handleError } = setup();
  const logger = { debug: vi.fn(), warn: vi.fn() };
  const controller = new AbortController();
  controller.abort(new DOMException('The client closed the request.', 'AbortError'));
  const reportError = createReportError({
    fields,
    handleError,
    logger,
    requestConfig,
    signal: controller.signal,
  });
  const error = Object.assign(new Error('aborted'), { name: 'AbortError' });
  await reportError(error);
  expect(handleError).not.toHaveBeenCalled();
  expect(logger.debug).toHaveBeenCalledWith(
    expect.objectContaining({ event: 'debug_request_cancelled' }),
    'The client closed the request.'
  );
  expect(error.handled).toBe(true);
});
