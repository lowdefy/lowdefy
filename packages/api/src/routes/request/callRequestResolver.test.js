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
import { operatorsServer } from '@lowdefy/operators-js';
import { ConfigError, RequestError, ServiceError, UserError } from '@lowdefy/errors';

import callRequestResolver from './callRequestResolver.js';
import createEvaluateOperators from '../../context/createEvaluateOperators.js';
import testContext from '../../test/testContext.js';

const operators = { ...operatorsServer };

function createMockReadConfigFile(endpointConfigs = {}) {
  return vi.fn((path) => {
    const match = path.match(/^api\/(.+)\.json$/);
    if (match) {
      const key = match[1];
      if (endpointConfigs[key]) {
        const config = endpointConfigs[key];
        if (!config.auth) config.auth = { public: true };
        return config;
      }
    }
    return null;
  });
}

function createTestContext({ endpointConfigs = {} } = {}) {
  const context = testContext({
    operators,
    logger: {
      child() {
        return this;
      },
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    },
    readConfigFile: createMockReadConfigFile(endpointConfigs),
    user: { id: 'user_1' },
  });
  context.blockId = 'blockId';
  context.pageId = 'pageId';
  context.endpointId = 'caller_endpoint';
  context.payload = { caller: true };
  context.evaluateOperators = createEvaluateOperators(context);
  return context;
}

const requestConfig = {
  '~k': 'request_key',
  requestId: 'req1',
  connectionId: 'conn1',
  type: 'TestRequest',
};

beforeEach(() => {
  vi.clearAllMocks();
});

test('resolver argument bag includes callApi function', async () => {
  const context = createTestContext();
  let received;
  const requestResolver = vi.fn((args) => {
    received = args;
    return 'ok';
  });
  const result = await callRequestResolver(context, {
    connectionProperties: { c: 1 },
    endpointDepth: 0,
    requestConfig,
    requestProperties: { r: 1 },
    requestResolver,
  });
  expect(result).toBe('ok');
  expect(received.callApi).toBeInstanceOf(Function);
  expect(received.blockId).toBe('blockId');
  expect(received.endpointId).toBe('caller_endpoint');
  expect(received.pageId).toBe('pageId');
  expect(received.payload).toEqual({ caller: true });
  expect(received.connection).toEqual({ c: 1 });
  expect(received.connectionId).toBe('conn1');
  expect(received.request).toEqual({ r: 1 });
  expect(received.requestId).toBe('req1');
});

test('callApi runs the target endpoint routine and returns the response', async () => {
  const context = createTestContext({
    endpointConfigs: {
      target: {
        endpointId: 'target',
        type: 'Api',
        routine: { ':return': { value: 'from_target' } },
      },
    },
  });
  let result;
  const requestResolver = async ({ callApi }) => {
    result = await callApi({ endpointId: 'target', payload: {} });
    return result;
  };
  const ret = await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig,
    requestProperties: {},
    requestResolver,
  });
  expect(ret).toEqual({ value: 'from_target' });
  expect(result).toEqual({ value: 'from_target' });
});

test('callApi works with module endpoint id (slash in id)', async () => {
  const context = createTestContext({
    endpointConfigs: {
      'moduleA/inner': {
        endpointId: 'moduleA/inner',
        type: 'Api',
        routine: { ':return': 'module_inner' },
      },
    },
  });
  const requestResolver = async ({ callApi }) =>
    callApi({ endpointId: 'moduleA/inner', payload: {} });
  const ret = await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig,
    requestProperties: {},
    requestResolver,
  });
  expect(ret).toBe('module_inner');
});

test('callApi throws ConfigError when endpoint is missing', async () => {
  const context = createTestContext();
  const requestResolver = async ({ callApi }) => callApi({ endpointId: 'missing', payload: {} });
  await expect(
    callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    })
  ).rejects.toBeInstanceOf(ConfigError);
});

test('callApi throws UserError on :throw in target routine', async () => {
  const context = createTestContext({
    endpointConfigs: {
      target: {
        endpointId: 'target',
        type: 'Api',
        routine: { ':throw': 'boom' },
      },
    },
  });
  const requestResolver = async ({ callApi }) => callApi({ endpointId: 'target', payload: {} });
  await expect(
    callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    })
  ).rejects.toBeInstanceOf(UserError);
});

test('callApi throws UserError on :reject in target routine', async () => {
  const context = createTestContext({
    endpointConfigs: {
      target: {
        endpointId: 'target',
        type: 'Api',
        routine: { ':reject': 'no' },
      },
    },
  });
  const requestResolver = async ({ callApi }) => callApi({ endpointId: 'target', payload: {} });
  await expect(
    callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    })
  ).rejects.toBeInstanceOf(UserError);
});

test('depth cap throws ConfigError at depth >= 10', async () => {
  const context = createTestContext({
    endpointConfigs: {
      target: {
        endpointId: 'target',
        type: 'Api',
        routine: { ':return': true },
      },
    },
  });
  const requestResolver = async ({ callApi }) => callApi({ endpointId: 'target', payload: {} });
  await expect(
    callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 10,
      requestConfig,
      requestProperties: {},
      requestResolver,
    })
  ).rejects.toThrow('Endpoint call depth exceeded maximum of 10');
});

test('callApi target routine without :return resolves to null', async () => {
  const context = createTestContext({
    endpointConfigs: {
      target: {
        endpointId: 'target',
        type: 'Api',
        routine: [],
      },
    },
  });
  const requestResolver = async ({ callApi }) => {
    const v = await callApi({ endpointId: 'target', payload: {} });
    return { wrapped: v };
  };
  const ret = await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig,
    requestProperties: {},
    requestResolver,
  });
  expect(ret).toEqual({ wrapped: null });
});

test('debug events emitted on success: start and end', async () => {
  const context = createTestContext({
    endpointConfigs: {
      target: {
        endpointId: 'target',
        type: 'Api',
        routine: { ':return': true },
      },
    },
  });
  const requestResolver = async ({ callApi }) => callApi({ endpointId: 'target', payload: {} });
  await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig,
    requestProperties: {},
    requestResolver,
  });
  const starts = context.logger.debug.mock.calls
    .map((c) => c[0])
    .filter((e) => e?.event === 'debug_start_call_api');
  const ends = context.logger.debug.mock.calls
    .map((c) => c[0])
    .filter((e) => e?.event === 'debug_end_call_api');
  expect(starts).toEqual([
    {
      event: 'debug_start_call_api',
      connectionId: 'conn1',
      requestId: 'req1',
      endpointId: 'target',
    },
  ]);
  expect(ends).toEqual([
    {
      event: 'debug_end_call_api',
      connectionId: 'conn1',
      requestId: 'req1',
      endpointId: 'target',
    },
  ]);
});

test('debug end event NOT emitted when callApi throws', async () => {
  const context = createTestContext({
    endpointConfigs: {
      target: {
        endpointId: 'target',
        type: 'Api',
        routine: { ':throw': 'boom' },
      },
    },
  });
  const requestResolver = async ({ callApi }) => callApi({ endpointId: 'target', payload: {} });
  await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig,
    requestProperties: {},
    requestResolver,
  }).catch(() => {});
  const ends = context.logger.debug.mock.calls
    .map((c) => c[0])
    .filter((e) => e?.event === 'debug_end_call_api');
  expect(ends).toEqual([]);
});

test('Lowdefy error from resolver passes through unchanged', async () => {
  const context = createTestContext();
  const innerError = new RequestError('inner failure', {
    typeName: 'X',
    received: {},
    location: 'a/b',
  });
  const requestResolver = async () => {
    throw innerError;
  };
  await expect(
    callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    })
  ).rejects.toBe(innerError);
});

test('UserError from resolver passes through unchanged', async () => {
  const context = createTestContext();
  const innerError = new UserError('user-failure');
  const requestResolver = async () => {
    throw innerError;
  };
  await expect(
    callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    })
  ).rejects.toBe(innerError);
});

test('ConfigError from resolver passes through unchanged', async () => {
  const context = createTestContext();
  const innerError = new ConfigError('config-failure');
  const requestResolver = async () => {
    throw innerError;
  };
  await expect(
    callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    })
  ).rejects.toBe(innerError);
});

test('Pre-existing ServiceError from resolver is NOT re-wrapped', async () => {
  const context = createTestContext();
  const innerError = new ServiceError('service-failure', {
    service: 'X',
  });
  const requestResolver = async () => {
    throw innerError;
  };
  await expect(
    callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    })
  ).rejects.toBe(innerError);
});

test('raw Error is wrapped into RequestError', async () => {
  const context = createTestContext();
  const requestResolver = async () => {
    throw new Error('raw');
  };
  requestResolver.meta = { checkRead: false, checkWrite: false };
  let caught;
  try {
    await callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    });
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(RequestError);
  expect(caught.cause.message).toBe('raw');
});

test('raw service-shaped error is wrapped into ServiceError', async () => {
  const context = createTestContext();
  const rawServiceErr = Object.assign(new Error('timeout'), {
    code: 'ETIMEDOUT',
  });
  const requestResolver = async () => {
    throw rawServiceErr;
  };
  let caught;
  try {
    await callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    });
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(ServiceError);
  expect(caught.message).toBe(
    'conn1: Connection timed out. The service may be slow or unreachable. timeout'
  );
  expect(caught.cause).not.toBe(rawServiceErr);
  expect(caught.cause).toMatchObject({ name: 'Error', message: 'timeout', code: 'ETIMEDOUT' });
});

test('configKey attached when missing', async () => {
  const context = createTestContext();
  const requestResolver = async () => {
    throw new Error('raw');
  };
  requestResolver.meta = { checkRead: false, checkWrite: false };
  let caught;
  try {
    await callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    });
  } catch (e) {
    caught = e;
  }
  expect(caught.configKey).toBe('request_key');
});

// A resolver that runs until its signal aborts, then rejects with the abort reason,
// as fetch and the AI SDK do.
function resolverUntilAborted() {
  return ({ signal }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
}

test('the resolver receives the request signal from the context', async () => {
  const context = createTestContext();
  context.signal = new AbortController().signal;
  const requestResolver = vi.fn(() => 'ok');
  await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig,
    requestProperties: {},
    requestResolver,
  });
  expect(requestResolver.mock.calls[0][0].signal).toBe(context.signal);
});

test('a resolver stopped because the client left fails with a UserError, not a RequestError', async () => {
  const context = createTestContext();
  const controller = new AbortController();
  context.signal = controller.signal;
  const pending = callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig,
    requestProperties: {},
    requestResolver: resolverUntilAborted(),
  });
  controller.abort(
    new DOMException('The client closed the connection before the response was sent.', 'AbortError')
  );
  const error = await pending.catch((e) => e);
  expect(error).toBeInstanceOf(UserError);
  expect(error.message).toBe('The client closed the connection before the response was sent.');
  expect(error.cause.name).toBe('AbortError');
});

test('a resolver stopped by the request timeout fails with a cancellation, not a fault', async () => {
  const context = createTestContext();
  const controller = new AbortController();
  context.signal = controller.signal;
  const pending = callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig,
    requestProperties: {},
    requestResolver: resolverUntilAborted(),
  });
  controller.abort(
    new DOMException('The request timeout of 30000ms was exceeded.', 'TimeoutError')
  );
  const error = await pending.catch((e) => e);
  expect(error).toBeInstanceOf(UserError);
  expect(error.message).toBe('The request timeout of 30000ms was exceeded.');
  expect(error.cause.name).toBe('TimeoutError');
  expect(error.handled).toBe(true);
  expect(error.stepId).toBe('req1');
  expect(context.logger.debug).toHaveBeenCalledWith(
    expect.objectContaining({ event: 'debug_request_cancelled', err: error }),
    'The request timeout of 30000ms was exceeded.'
  );
});

test('an axios call cancelled by the request timeout fails with a cancellation', async () => {
  const context = createTestContext();
  const controller = new AbortController();
  context.signal = controller.signal;
  controller.abort(
    new DOMException('The request timeout of 30000ms was exceeded.', 'TimeoutError')
  );
  const error = await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig,
    requestProperties: {},
    requestResolver: async () => {
      const canceled = new Error('canceled');
      canceled.name = 'CanceledError';
      canceled.code = 'ERR_CANCELED';
      throw canceled;
    },
  }).catch((e) => e);
  expect(error).toBeInstanceOf(UserError);
  expect(error.message).toBe('The request timeout of 30000ms was exceeded.');
});

test('a fault raised after the request timed out is still a fault', async () => {
  const context = createTestContext();
  const controller = new AbortController();
  context.signal = controller.signal;
  controller.abort(
    new DOMException('The request timeout of 30000ms was exceeded.', 'TimeoutError')
  );
  const error = await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig,
    requestProperties: {},
    requestResolver: async () => {
      throw new Error('Document failed validation');
    },
  }).catch((e) => e);
  expect(error).toBeInstanceOf(RequestError);
  expect(error.message).toBe('Document failed validation at conn1/req1.');
});

async function catchError(requestResolver, { context = createTestContext(), config } = {}) {
  try {
    await callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig: config ?? requestConfig,
      requestProperties: { message: 'My ID is 8001015009087' },
      requestResolver,
    });
  } catch (e) {
    return e;
  }
  throw new Error('Expected the resolver to fail.');
}

test('a failed request carries its ids, not its properties', async () => {
  const caught = await catchError(async () => {
    throw new Error('raw');
  });
  expect(caught.received).toBeUndefined();
  expect(caught.endpointId).toBe('caller_endpoint');
  expect(caught.stepId).toBe('req1');
  expect(caught.connectionId).toBe('conn1');
});

test('an endpoint step names the endpoint it belongs to', async () => {
  const caught = await catchError(
    async () => {
      throw new Error('raw');
    },
    {
      config: {
        '~k': 'step_key',
        id: 'request:save_thread_endpoint:save',
        stepId: 'save',
        endpointId: 'save_thread_endpoint',
        connectionId: 'conn1',
        type: 'TestRequest',
      },
    }
  );
  expect(caught.message).toBe('raw at conn1/save.');
  expect(caught.endpointId).toBe('save_thread_endpoint');
  expect(caught.stepId).toBe('save');
});

test("a connection's error is kept as its name, code, status and message, not its other fields", async () => {
  const caught = await catchError(async ({ request }) => {
    const error = new Error('E11000 duplicate key error', {
      cause: Object.assign(new Error('write concern'), { status: 409, op: request }),
    });
    error.name = 'MongoServerError';
    error.code = 11000;
    error.errInfo = { document: request };
    throw error;
  });
  expect(caught).toBeInstanceOf(RequestError);
  expect(caught.code).toBe(11000);
  expect(caught.cause.name).toBe('MongoServerError');
  expect(caught.cause.message).toBe('E11000 duplicate key error');
  expect(caught.cause.stack).toMatch(/^MongoServerError: E11000 duplicate key error\n\s+at /);
  expect(caught.cause.errInfo).toBeUndefined();
  expect(caught.cause.cause).toMatchObject({
    name: 'Error',
    message: 'write concern',
    statusCode: 409,
  });
  expect(caught.cause.cause.op).toBeUndefined();
});

test("a connection's error message is cut to 500 characters", async () => {
  const caught = await catchError(async () => {
    throw new Error('x'.repeat(600));
  });
  expect(caught.cause.message).toBe(`${'x'.repeat(499)}…`);
  expect(caught.message).toBe(`${'x'.repeat(499)}… at conn1/req1.`);
});

test('a value thrown that is not an error is named by its type', async () => {
  const caught = await catchError(async () => {
    throw 'My ID is 8001015009087';
  });
  expect(caught).toBeInstanceOf(RequestError);
  expect(caught.message).toBe(
    'Request resolver threw a value of type string, not an error. at conn1/req1.'
  );
});

test('a plain object thrown keeps its code, not its other fields', async () => {
  const caught = await catchError(async () => {
    throw { code: 'ECONNREFUSED', message: 'My ID is 8001015009087' };
  });
  expect(caught).toBeInstanceOf(ServiceError);
  expect(caught.code).toBe('ECONNREFUSED');
  expect(JSON.stringify([caught.message, caught.cause.message])).not.toContain('8001015009087');
});

test("a throttled request's ServiceError keeps the status and Retry-After its connection sent", async () => {
  const caught = await catchError(async ({ request }) => {
    const error = new Error('Request failed with status code 429');
    error.response = { status: 429, headers: { 'retry-after': '30' }, data: request };
    throw error;
  });
  expect(caught).toBeInstanceOf(ServiceError);
  expect(caught.statusCode).toBe(429);
  expect(caught.retryAfter).toBe('30');
  expect(caught.message).toBe(
    'conn1: Rate limited by the service (429 Too Many Requests). Retry after 30. Request failed with status code 429'
  );
  expect(caught.cause.response).toBeUndefined();
  expect(caught.devCause.response.data).toEqual({ message: 'My ID is 8001015009087' });
});

test('a timed-out request carries no status in its summarised cause, so the 500 a client made up is not sent', async () => {
  const caught = await catchError(async () => {
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const error = new Error('Gateway request failed', { cause: timeout });
    error.name = 'GatewayResponseError';
    error.statusCode = 500;
    throw error;
  });
  expect(caught).toBeInstanceOf(ServiceError);
  expect(caught.statusCode).toBeUndefined();
  expect(caught.cause.name).toBe('GatewayResponseError');
  expect(caught.cause.statusCode).toBeUndefined();
  expect(caught.cause.cause.name).toBe('TimeoutError');
});

test("a typed connection error leaves with the step's ids and its cause summarised", async () => {
  const driverError = new Error('E11000 duplicate key error');
  driverError.name = 'MongoBulkWriteError';
  driverError.code = 292;
  driverError.writeErrors = [{ op: { email: 'planted@example.com' } }];
  const typed = new ServiceError('Memory limit.', { cause: driverError, service: 'MongoDB' });
  const caught = await catchError(async () => {
    throw typed;
  });
  expect(caught).toBe(typed);
  expect(caught.endpointId).toBe('caller_endpoint');
  expect(caught.stepId).toBe('req1');
  expect(caught.connectionId).toBe('conn1');
  expect(caught.cause).not.toBe(driverError);
  expect(caught.cause).toMatchObject({ name: 'MongoBulkWriteError', code: 292 });
  expect(caught.cause.writeErrors).toBeUndefined();
  expect(caught.devCause).toBe(driverError);
  expect(Object.keys(caught)).not.toContain('devCause');
});

test('a typed error keeps the ids and the summary an inner step gave it', async () => {
  const inner = new RequestError('inner failure', { cause: new Error('driver') });
  Object.assign(inner, { endpointId: 'inner_endpoint', stepId: 'inner_step' });
  const innerCause = inner.cause;
  Object.defineProperty(inner, 'devCause', { value: new Error('driver'), configurable: true });
  const caught = await catchError(async () => {
    throw inner;
  });
  expect(caught.endpointId).toBe('inner_endpoint');
  expect(caught.stepId).toBe('inner_step');
  expect(caught.connectionId).toBe('conn1');
  expect(caught.cause).toBe(innerCause);
});

test('a refused request keeps the hint its connection gave', async () => {
  const caught = await catchError(async () => {
    const error = new Error('Duplicate key on collection "orders".');
    error.code = 11000;
    error.hint = 'Insert with MongoDBUpdateOne and upsert: true.';
    throw error;
  });
  expect(caught).toBeInstanceOf(RequestError);
  expect(caught.code).toBe(11000);
  expect(caught.hint).toBe('Insert with MongoDBUpdateOne and upsert: true.');
});

test('resolver gets the request logger with the step ids bound', async () => {
  const context = createTestContext();
  const stepLogger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  context.logger.child = vi.fn(() => stepLogger);
  const requestResolver = async ({ logger }) => {
    logger.info({ event: 'plugin_line' }, 'From the plugin.');
    return 'ok';
  };
  const result = await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig: { ...requestConfig, stepId: 'step1' },
    requestProperties: {},
    requestResolver,
  });
  expect(result).toBe('ok');
  expect(context.logger.child).toHaveBeenCalledWith({
    endpointId: 'caller_endpoint',
    stepId: 'step1',
    connectionId: 'conn1',
  });
  expect(stepLogger.info).toHaveBeenCalledWith({ event: 'plugin_line' }, 'From the plugin.');
});

test('reportError reports a handled fault and the request still returns', async () => {
  const context = createTestContext();
  context.handleError = vi.fn(async (error) => {
    error.handled = true;
  });
  const requestResolver = async ({ reportError }) => {
    await reportError(new Error('Notifications failed.'));
    return { saved: true };
  };
  const result = await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 0,
    requestConfig: { ...requestConfig, stepId: 'step1' },
    requestProperties: {},
    requestResolver,
  });
  expect(result).toEqual({ saved: true });
  expect(context.handleError).toHaveBeenCalledTimes(1);
  const [reported] = context.handleError.mock.calls[0];
  expect(reported).toBeInstanceOf(RequestError);
  expect(reported.configKey).toBe('request_key');
  expect(reported).toMatchObject({
    endpointId: 'caller_endpoint',
    stepId: 'step1',
    connectionId: 'conn1',
  });
  expect(reported.cause.message).toBe('Notifications failed.');
});

test('a reported error that the resolver then throws is not logged again', async () => {
  const context = createTestContext();
  context.handleError = vi.fn(async (error) => {
    error.handled = true;
  });
  const fault = new Error('Post-hook failed.');
  const requestResolver = async ({ reportError }) => {
    await reportError(fault);
    throw fault;
  };
  await expect(
    callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    })
  ).rejects.toMatchObject({ name: 'RequestError', handled: true });
  expect(context.handleError).toHaveBeenCalledTimes(1);
});

test('a reported fault followed by a thrown UserError reaches the person and the team', async () => {
  const context = createTestContext();
  context.handleError = vi.fn(async (error) => {
    error.handled = true;
  });
  const requestResolver = async ({ reportError }) => {
    await reportError(new Error('Event write failed.'));
    throw new UserError('Your changes were saved, but a follow-up step failed.');
  };
  await expect(
    callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    })
  ).rejects.toBeInstanceOf(UserError);
  expect(context.handleError).toHaveBeenCalledTimes(1);
  expect(context.handleError.mock.calls[0][0].cause.message).toBe('Event write failed.');
});

test('a reported error that the resolver then throws leaves as the error that was logged', async () => {
  const context = createTestContext();
  context.handleError = vi.fn(async (error) => {
    error.handled = true;
    error.source = 'pages/home.yaml:12';
  });
  const fault = new Error('Post-hook failed.');
  const requestResolver = async ({ reportError }) => {
    await reportError(fault);
    throw fault;
  };
  let caught;
  try {
    await callRequestResolver(context, {
      connectionProperties: {},
      endpointDepth: 0,
      requestConfig,
      requestProperties: {},
      requestResolver,
    });
  } catch (e) {
    caught = e;
  }
  expect(caught).toBe(context.handleError.mock.calls[0][0]);
  expect(caught.source).toBe('pages/home.yaml:12');
});

test('a request in a nested endpoint reaches its resolver keyed by its own endpoint', async () => {
  const context = createTestContext();
  let received;
  const requestResolver = vi.fn((args) => {
    received = args;
    return 'ok';
  });
  await callRequestResolver(context, {
    connectionProperties: {},
    endpointDepth: 1,
    requestConfig: { ...requestConfig, stepId: 'inner_step', endpointId: 'inner_endpoint' },
    requestProperties: {},
    requestResolver,
  });
  expect(received.endpointId).toBe('inner_endpoint');
  expect(received.requestId).toBe('inner_step');
});
