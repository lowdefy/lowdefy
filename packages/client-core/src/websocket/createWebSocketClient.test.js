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

import { vi, afterEach, beforeEach, describe, expect, test } from 'vitest';
import { getDevError } from '@lowdefy/engine';

import createWebSocketClient from './createWebSocketClient.js';

const wireError = {
  name: 'Error',
  message: 'Something went wrong.',
  requestId: 'rid-1',
  isLowdefyError: true,
};

function createHandlers() {
  return {
    onConnected: vi.fn(),
    onDisconnected: vi.fn(),
    onError: vi.fn(),
    onMessage: vi.fn(),
  };
}

function createTestClient({ apiBase, host: hostMembers = {} } = {}) {
  const sockets = [];
  class MockWebSocket {
    constructor(...args) {
      this.args = args;
      [this.url] = args;
      this.readyState = 0;
      this.send = vi.fn();
      this.close = vi.fn();
      sockets.push(this);
    }
  }
  MockWebSocket.OPEN = 1;
  MockWebSocket.CLOSED = 3;
  const lowdefy = {
    _internal: {
      host: {
        globals: {},
        WebSocket: MockWebSocket,
        websocketUrl: (path) => `ws://localhost${path}`,
        ...hostMembers,
      },
      logger: { warn: vi.fn() },
    },
    apiBase,
  };
  const client = createWebSocketClient(lowdefy);
  function currentSocket() {
    return sockets[sockets.length - 1];
  }
  function open() {
    const socket = currentSocket();
    socket.readyState = MockWebSocket.OPEN;
    socket.onopen();
    return socket;
  }
  // Like a browser, a socket whose onclose handler was removed fires nothing.
  // 1006 is the code a browser reports for a connection that dropped.
  function closeSocket(socket, { code = 1006 } = {}) {
    socket.readyState = MockWebSocket.CLOSED;
    socket.onclose?.({ code });
  }
  function close({ code } = {}) {
    closeSocket(currentSocket(), { code });
  }
  function receive(frame) {
    currentSocket().onmessage({ data: JSON.stringify(frame) });
  }
  function sentFrames(socket) {
    return socket.send.mock.calls.map(([message]) => JSON.parse(message));
  }
  return {
    client,
    close,
    closeSocket,
    currentSocket,
    lowdefy,
    open,
    receive,
    sentFrames,
    sockets,
  };
}

function track(promise) {
  const result = { state: 'pending', error: null };
  promise.then(
    () => {
      result.state = 'resolved';
    },
    (error) => {
      result.state = 'rejected';
      result.error = error;
    }
  );
  return result;
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
}

test('a failed publish rejects with the decoded wire error', async () => {
  const { client, open, receive } = createTestClient();
  const promise = client.publish({ payload: { a: 1 }, websocketId: 'chat' });
  open();
  receive({ type: 'error', websocketId: 'chat', requestId: 'p1', error: { '~e': wireError } });
  const error = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(Error);
  expect(error.message).toBe('Something went wrong.');
  expect(error.requestId).toBe('rid-1');
  expect(getDevError(error)).toBeUndefined();
});

test('a dev error frame keeps devError off the rejected error and reachable through getDevError', async () => {
  const { client, open, receive } = createTestClient();
  const promise = client.publish({ payload: { a: 1 }, websocketId: 'chat' });
  open();
  receive({
    type: 'error',
    websocketId: 'chat',
    requestId: 'p1',
    error: {
      '~e': wireError,
      devError: { '~e': { name: 'Error', message: 'Publish routine failed.' } },
    },
  });
  const error = await promise.catch((e) => e);
  expect(error.message).toBe('Something went wrong.');
  expect(Object.getOwnPropertyNames(error)).not.toContain('devError');
  expect(getDevError(error).message).toBe('Publish routine failed.');
});

test('a failed subscribe rejects with the decoded wire error', async () => {
  const { client, open, receive } = createTestClient();
  const handlers = {
    onConnected: vi.fn(),
    onDisconnected: vi.fn(),
    onError: vi.fn(),
    onMessage: vi.fn(),
  };
  const promise = client.subscribe({ handlers, payload: {}, websocketId: 'chat' });
  open();
  receive({ type: 'error', websocketId: 'chat', requestId: 's1', error: { '~e': wireError } });
  const error = await promise.catch((e) => e);
  expect(error.message).toBe('Something went wrong.');
  expect(error.requestId).toBe('rid-1');
});

test('a broadcast error frame passes its message to the subscription onError handler as a WebSocket ServiceError', async () => {
  const { client, open, receive } = createTestClient();
  const handlers = {
    onConnected: vi.fn(),
    onDisconnected: vi.fn(),
    onError: vi.fn(),
    onMessage: vi.fn(),
  };
  const promise = client.subscribe({ handlers, payload: {}, websocketId: 'chat' });
  open();
  receive({ type: 'subscribed', websocketId: 'chat' });
  await promise;
  receive({ type: 'error', websocketId: 'chat', message: 'Something went wrong.' });
  expect(handlers.onError).toHaveBeenCalledWith('WebSocket: Something went wrong.');
});

// The server sends the feed's subscribed frame again when its source is back after an
// outage, so the page's onSubscribe fires and it can fetch what it missed.
test('a subscribed frame for a feed already subscribed calls onConnected again', async () => {
  const { client, open, receive } = createTestClient();
  const handlers = createHandlers();
  const promise = client.subscribe({ handlers, payload: {}, websocketId: 'chat' });
  open();
  receive({ type: 'subscribed', websocketId: 'chat', requestId: 's1' });
  await promise;
  receive({ type: 'error', websocketId: 'chat', message: 'Something went wrong.' });
  receive({ type: 'subscribed', websocketId: 'chat', requestId: 's1' });
  expect(handlers.onConnected.mock.calls).toEqual([
    [{ resubscribed: false }],
    [{ resubscribed: true }],
  ]);
});

test('an error frame without an error payload rejects with its message', async () => {
  const { client, open, receive } = createTestClient();
  const promise = client.publish({ payload: { a: 1 }, websocketId: 'chat' });
  open();
  receive({ type: 'error', requestId: 'p1', message: 'Invalid frame.' });
  await expect(promise).rejects.toThrow('Invalid frame.');
});

describe('subscribe ack timers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Reconnect backoff is random; zero makes the reconnect fire on the next timer tick.
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('a feed subscribed again after an unsubscribe is kept when the first subscribe would have timed out', async () => {
    const { client, close, open, receive, sentFrames, sockets } = createTestClient();
    const firstHandlers = createHandlers();
    const secondHandlers = createHandlers();
    const first = track(
      client.subscribe({ handlers: firstHandlers, payload: {}, websocketId: 'chat' })
    );
    client.unsubscribe({ websocketId: 'chat' });
    vi.advanceTimersByTime(5000);
    const second = track(
      client.subscribe({ handlers: secondHandlers, payload: {}, websocketId: 'chat' })
    );
    open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    await flushPromises();
    expect(second.state).toBe('resolved');

    // Past the first subscribe's ack deadline.
    vi.advanceTimersByTime(10000);
    await flushPromises();
    expect(secondHandlers.onError).not.toHaveBeenCalled();

    // The feed is still in the set resubscribed when the connection reopens.
    close();
    vi.advanceTimersByTime(0);
    expect(sockets).toHaveLength(2);
    const reopened = open();
    expect(sentFrames(reopened)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: {}, requestId: 's2' },
    ]);
    receive({ type: 'message', websocketId: 'chat', payload: 'hello' });
    expect(secondHandlers.onMessage).toHaveBeenCalledWith('hello');
    expect(first.state).toBe('resolved');
  });

  test('an unsubscribe settles a subscribe still waiting for its ack without an error', async () => {
    const { client } = createTestClient();
    const subscribed = track(
      client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' })
    );
    client.unsubscribe({ websocketId: 'chat' });
    await flushPromises();
    expect(subscribed.state).toBe('resolved');
    vi.advanceTimersByTime(10000);
    await flushPromises();
    expect(subscribed.state).toBe('resolved');
  });

  test('a subscribe to a feed that is still waiting for its ack settles the earlier subscribe and keeps the feed', async () => {
    const { client, open, receive } = createTestClient();
    const firstHandlers = createHandlers();
    const secondHandlers = createHandlers();
    const first = track(
      client.subscribe({ handlers: firstHandlers, payload: {}, websocketId: 'chat' })
    );
    vi.advanceTimersByTime(5000);
    const second = track(
      client.subscribe({ handlers: secondHandlers, payload: {}, websocketId: 'chat' })
    );
    await flushPromises();
    expect(first.state).toBe('resolved');
    open();
    vi.advanceTimersByTime(6000);
    await flushPromises();
    expect(second.state).toBe('pending');
    receive({ type: 'subscribed', websocketId: 'chat' });
    await flushPromises();
    expect(second.state).toBe('resolved');
    receive({ type: 'message', websocketId: 'chat', payload: 'hello' });
    expect(secondHandlers.onMessage).toHaveBeenCalledWith('hello');
    expect(firstHandlers.onMessage).not.toHaveBeenCalled();
  });

  test('a subscribe queued while the socket connects is sent once when the connection opens', () => {
    const { client, open, sentFrames } = createTestClient();
    client.subscribe({ handlers: createHandlers(), payload: { a: 1 }, websocketId: 'chat' });
    const socket = open();
    expect(sentFrames(socket)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: { a: 1 }, requestId: 's1' },
    ]);
  });

  test('a subscribe that never gets a connection rejects when its ack times out', async () => {
    const { client } = createTestClient();
    const subscribed = track(
      client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' })
    );
    vi.advanceTimersByTime(10000);
    await flushPromises();
    expect(subscribed.state).toBe('rejected');
    expect(subscribed.error.message).toBe('WebSocket: Subscribe to "chat" timed out.');
    expect(subscribed.error.subscriptionKept).toBeUndefined();
  });

  test('a subscribe sent on an open connection that times out rejects, closes the socket and is sent again on reconnect', async () => {
    const { client, closeSocket, open, receive, sentFrames, sockets } = createTestClient();
    const handlers = createHandlers();
    client.connect();
    const dying = open();
    const subscribed = track(client.subscribe({ handlers, payload: {}, websocketId: 'chat' }));
    vi.advanceTimersByTime(10000);
    await flushPromises();
    expect(subscribed.state).toBe('rejected');
    expect(subscribed.error.message).toBe('WebSocket: Subscribe to "chat" timed out.');
    expect(subscribed.error.subscriptionKept).toBe(true);
    expect(dying.close).toHaveBeenCalledTimes(1);
    expect(sentFrames(dying)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: {}, requestId: 's1' },
    ]);
    expect(handlers.onDisconnected).toHaveBeenCalledTimes(1);

    // The fake clock runs a zero-delay timer set inside another timer 1ms later.
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
    const reopened = open();
    expect(sentFrames(reopened)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: {}, requestId: 's2' },
    ]);
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's2' });
    // The caller already heard the timeout, so this ack is a resubscribe.
    expect(handlers.onConnected.mock.calls).toEqual([[{ resubscribed: true }]]);
    receive({ type: 'message', websocketId: 'chat', payload: 'hello' });
    expect(handlers.onMessage).toHaveBeenCalledWith('hello');

    // The dropped socket finishing its close does not disconnect its replacement.
    closeSocket(dying);
    expect(handlers.onDisconnected).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(2);
  });

  test('feeds subscribed together on a connection that stops answering are all sent again on reconnect', async () => {
    const { client, open, sentFrames, sockets } = createTestClient();
    client.connect();
    const dying = open();
    const chat = track(
      client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' })
    );
    const news = track(
      client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'news' })
    );
    vi.advanceTimersByTime(10000);
    await flushPromises();
    expect(chat.state).toBe('rejected');
    expect(news.state).toBe('rejected');
    expect(dying.close).toHaveBeenCalledTimes(1);

    // The fake clock runs a zero-delay timer set inside another timer 1ms later.
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
    const reopened = open();
    expect(sentFrames(reopened).map((frame) => frame.websocketId)).toEqual(['chat', 'news']);
  });

  test('a kept subscribe whose resubscribe is refused reports the error and stays subscribed like any resubscribe', async () => {
    const { client, close, open, receive, sentFrames, sockets } = createTestClient();
    const handlers = createHandlers();
    client.connect();
    open();
    const subscribed = track(client.subscribe({ handlers, payload: {}, websocketId: 'chat' }));
    vi.advanceTimersByTime(10000);
    await flushPromises();
    expect(subscribed.error.subscriptionKept).toBe(true);

    // The fake clock runs a zero-delay timer set inside another timer 1ms later.
    vi.advanceTimersByTime(1);
    open();
    receive({ type: 'error', websocketId: 'chat', requestId: 's2', error: { '~e': wireError } });
    expect(handlers.onError).toHaveBeenCalledWith('Something went wrong.');
    expect(handlers.onConnected).not.toHaveBeenCalled();

    // The engine still holds the channel active, so the client keeps the feed
    // for the page to unsubscribe, and the next connection sends it again.
    close();
    vi.advanceTimersByTime(0);
    expect(sockets).toHaveLength(3);
    const third = open();
    expect(sentFrames(third)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: {}, requestId: 's3' },
    ]);
    client.unsubscribe({ websocketId: 'chat' });
    expect(sentFrames(third)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: {}, requestId: 's3' },
      { type: 'unsubscribe', websocketId: 'chat' },
    ]);
    vi.advanceTimersByTime(5000);
    expect(third.close).toHaveBeenCalledTimes(1);
  });

  test('a subscribe sent into a connection that closes and does not reopen within its ack timeout rejects and is sent when a connection opens', async () => {
    const { client, close, open, sentFrames, sockets } = createTestClient();
    client.connect();
    open();
    const subscribed = track(
      client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' })
    );
    vi.advanceTimersByTime(6000);
    close();
    vi.advanceTimersByTime(4000);
    await flushPromises();
    expect(subscribed.state).toBe('rejected');
    expect(subscribed.error.subscriptionKept).toBe(true);

    expect(sockets).toHaveLength(2);
    const reopened = open();
    expect(sentFrames(reopened)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: {}, requestId: 's2' },
    ]);
  });

  test('a refused subscribe lets the idle socket close', async () => {
    const { client, open, receive } = createTestClient();
    const subscribed = track(
      client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' })
    );
    const socket = open();
    receive({ type: 'error', websocketId: 'chat', requestId: 's1', error: { '~e': wireError } });
    await flushPromises();
    expect(subscribed.state).toBe('rejected');
    vi.advanceTimersByTime(5000);
    expect(socket.close).toHaveBeenCalledTimes(1);
  });

  test('a subscribe sent into a connection that closes gets a fresh ack timeout when it is resent on reconnect', async () => {
    const { client, close, open, receive, sentFrames, sockets } = createTestClient();
    client.connect();
    open();
    const subscribed = track(
      client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' })
    );
    vi.advanceTimersByTime(6000);
    close();
    vi.advanceTimersByTime(2000);
    expect(sockets).toHaveLength(2);
    const reopened = open();
    expect(sentFrames(reopened)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: {}, requestId: 's2' },
    ]);

    // Past the first send's ack deadline, inside the resend's.
    vi.advanceTimersByTime(5000);
    await flushPromises();
    expect(subscribed.state).toBe('pending');
    receive({ type: 'subscribed', websocketId: 'chat' });
    await flushPromises();
    expect(subscribed.state).toBe('resolved');
  });

  test('a resubscribe on reconnect that is never acked reports a timeout to the subscription onError handler', async () => {
    const { client, close, open, receive } = createTestClient();
    const handlers = createHandlers();
    const subscribed = track(client.subscribe({ handlers, payload: {}, websocketId: 'chat' }));
    open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    await flushPromises();
    expect(subscribed.state).toBe('resolved');

    close();
    vi.advanceTimersByTime(0);
    open();
    vi.advanceTimersByTime(10000);
    expect(handlers.onError).toHaveBeenCalledWith('WebSocket: Subscribe to "chat" timed out.');

    // The feed stays subscribed, so the next reconnect resubscribes it.
    close();
    vi.advanceTimersByTime(0);
    open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    expect(handlers.onConnected).toHaveBeenCalledTimes(2);
  });

  test('a resubscribe sent into a connection that closes does not report a timeout while disconnected', async () => {
    const { client, close, open, receive } = createTestClient();
    const handlers = createHandlers();
    client.subscribe({ handlers, payload: {}, websocketId: 'chat' });
    open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    close();
    vi.advanceTimersByTime(0);
    open();
    close();
    // Keep the next connection attempt from opening.
    vi.advanceTimersByTime(10000);
    expect(handlers.onError).not.toHaveBeenCalled();
  });

  test('an acked subscribe does not time out', async () => {
    const { client, open, receive } = createTestClient();
    const handlers = createHandlers();
    const subscribed = track(client.subscribe({ handlers, payload: {}, websocketId: 'chat' }));
    open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    vi.advanceTimersByTime(20000);
    await flushPromises();
    expect(subscribed.state).toBe('resolved');
    expect(handlers.onError).not.toHaveBeenCalled();
  });

  test('the close event of a socket closed for idleness does not disconnect the socket that replaced it', async () => {
    const { client, closeSocket, open, receive, sentFrames, sockets } = createTestClient();
    const handlers = createHandlers();
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    const idle = open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    client.unsubscribe({ websocketId: 'chat' });
    vi.advanceTimersByTime(5000);

    const subscribed = track(client.subscribe({ handlers, payload: {}, websocketId: 'chat' }));
    const replacement = open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    await flushPromises();
    expect(subscribed.state).toBe('resolved');

    closeSocket(idle);
    client.publish({ payload: {}, websocketId: 'chat' });
    client.unsubscribe({ websocketId: 'chat' });
    expect(sockets).toHaveLength(2);
    expect(handlers.onDisconnected).not.toHaveBeenCalled();
    expect(sentFrames(replacement).map((frame) => frame.type)).toEqual([
      'subscribe',
      'publish',
      'unsubscribe',
    ]);
  });

  test('a socket closed for idleness that finishes closing while its replacement connects leaves one connection', () => {
    const { client, closeSocket, open, sentFrames, sockets } = createTestClient();
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    const idle = open();
    client.unsubscribe({ websocketId: 'chat' });
    vi.advanceTimersByTime(5000);

    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    closeSocket(idle);
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'news' });
    expect(sockets).toHaveLength(2);
    const replacement = open();
    expect(sentFrames(replacement)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: {}, requestId: 's2' },
      { type: 'subscribe', websocketId: 'news', payload: {}, requestId: 's3' },
    ]);
  });

  test('a publish that timed out before a connection opened is not sent when one opens', async () => {
    const { client, close, open, receive, sentFrames } = createTestClient();
    const timedOut = track(client.publish({ payload: { n: 1 }, websocketId: 'chat' }));
    close();
    vi.advanceTimersByTime(10000);
    await flushPromises();
    expect(timedOut.state).toBe('rejected');
    expect(timedOut.error.message).toBe('WebSocket: Publish to "chat" timed out.');

    const retried = track(client.publish({ payload: { n: 2 }, websocketId: 'chat' }));
    const socket = open();
    expect(sentFrames(socket)).toEqual([
      { type: 'publish', websocketId: 'chat', requestId: 'p2', payload: { n: 2 } },
    ]);
    receive({ type: 'published', websocketId: 'chat', requestId: 'p2' });
    await flushPromises();
    expect(retried.state).toBe('resolved');
  });

  test('a reply to a subscribe that a newer subscribe replaced does not answer the newer one', async () => {
    const { client, open, receive } = createTestClient();
    client.connect();
    open();
    const handlers = createHandlers();
    client.subscribe({ handlers: createHandlers(), payload: { room: 1 }, websocketId: 'chat' });
    client.unsubscribe({ websocketId: 'chat' });
    const replacement = track(
      client.subscribe({ handlers, payload: { room: 2 }, websocketId: 'chat' })
    );

    receive({ type: 'error', websocketId: 'chat', requestId: 's1', error: { '~e': wireError } });
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's1' });
    await flushPromises();
    expect(replacement.state).toBe('pending');
    expect(handlers.onConnected).not.toHaveBeenCalled();
    expect(handlers.onError).not.toHaveBeenCalled();

    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's2' });
    await flushPromises();
    expect(replacement.state).toBe('resolved');
    expect(handlers.onConnected).toHaveBeenCalledTimes(1);
  });

  test('an idle socket stays open until its pending publishes are answered', async () => {
    const { client, open, receive } = createTestClient();
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    const socket = open();
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's1' });
    const published = track(client.publish({ payload: {}, websocketId: 'chat' }));
    client.unsubscribe({ websocketId: 'chat' });
    vi.advanceTimersByTime(5000);
    expect(socket.close).not.toHaveBeenCalled();

    receive({ type: 'published', websocketId: 'chat', requestId: 'p1' });
    await flushPromises();
    expect(published.state).toBe('resolved');
    vi.advanceTimersByTime(5000);
    expect(socket.close).toHaveBeenCalledTimes(1);
  });

  test('a connection that opens after the last feed was unsubscribed closes once idle', () => {
    const { client, open } = createTestClient();
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    client.unsubscribe({ websocketId: 'chat' });
    vi.advanceTimersByTime(5000);
    const socket = open();
    expect(socket.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    expect(socket.close).toHaveBeenCalledTimes(1);
  });

  test('the reconnect backoff resets only after a connection has stayed open', () => {
    Math.random.mockReturnValue(0.99);
    const { client, close, open, receive, sockets } = createTestClient();
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    open();
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's1' });
    close();
    // First retry: up to 500 ms.
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
    open();
    close();
    // A connection dropped straight after opening does not reset the backoff: up to 1000 ms.
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(3);
    open();
    vi.advanceTimersByTime(10000);
    close();
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(4);
  });

  test('a close for a changed caller reconnects without backing off and resubscribes', () => {
    Math.random.mockReturnValue(0.99);
    const { client, close, open, receive, sentFrames, sockets } = createTestClient();
    const handlers = createHandlers();
    client.subscribe({ handlers, payload: { room: 1 }, websocketId: 'chat' });
    open();
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's1' });
    // Two dropped connections build up the backoff to 2000 ms.
    close();
    vi.advanceTimersByTime(500);
    open();
    close();
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(3);
    open();

    close({ code: 4401 });
    expect(handlers.onDisconnected).toHaveBeenCalledTimes(3);
    // Within the first retry window, not the 4000 ms the backoff had reached.
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(4);
    const reopened = open();
    expect(sentFrames(reopened)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: { room: 1 }, requestId: 's4' },
    ]);
  });

  test('a connection closed for a caller change again within 30 seconds of opening backs off as usual', () => {
    Math.random.mockReturnValue(0.99);
    const { client, close, open, sockets } = createTestClient();
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    open();

    close({ code: 4401 });
    // The first reconnect after a caller change: up to 500 ms.
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
    open();
    vi.advanceTimersByTime(5000);

    close({ code: 4401 });
    // Closed again soon after opening: up to 1000 ms.
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(3);
    open();

    close({ code: 4401 });
    // And up to 2000 ms after that.
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(3);
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(4);
  });

  test('a caller change after a connection closed for another reason reconnects without backing off', () => {
    Math.random.mockReturnValue(0.99);
    const { client, close, open, sockets } = createTestClient();
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    open();
    close({ code: 4401 });
    vi.advanceTimersByTime(500);
    open();
    // Dropped straight after opening: up to 1000 ms.
    close();
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(3);
    open();

    close({ code: 4401 });
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(4);
  });

  test('a subscription the new caller may not hold reports the refusal after a caller change', () => {
    const { client, close, open, receive } = createTestClient();
    const handlers = createHandlers();
    client.subscribe({ handlers, payload: {}, websocketId: 'chat' });
    open();
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's1' });

    close({ code: 4401 });
    vi.advanceTimersByTime(0);
    open();
    receive({
      type: 'error',
      websocketId: 'chat',
      requestId: 's2',
      error: { '~e': { ...wireError, message: 'Forbidden.' } },
    });
    expect(handlers.onError).toHaveBeenCalledWith('Forbidden.');
  });
});

describe('onConnected resubscribed', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('the first ack is not a resubscribe and the ack after a reconnect is', () => {
    const { client, close, open, receive } = createTestClient();
    const handlers = createHandlers();
    client.subscribe({ handlers, payload: {}, websocketId: 'chat' });
    open();
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's1' });
    expect(handlers.onConnected.mock.calls).toEqual([[{ resubscribed: false }]]);

    close();
    vi.advanceTimersByTime(0);
    open();
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's2' });
    expect(handlers.onConnected.mock.calls).toEqual([
      [{ resubscribed: false }],
      [{ resubscribed: true }],
    ]);
  });

  test('a first subscribe whose socket closed before its ack is not a resubscribe when acked after the reconnect', () => {
    const { client, close, open, receive } = createTestClient();
    const handlers = createHandlers();
    client.subscribe({ handlers, payload: {}, websocketId: 'chat' });
    open();
    close();
    vi.advanceTimersByTime(0);
    open();
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's2' });
    expect(handlers.onConnected.mock.calls).toEqual([[{ resubscribed: false }]]);
  });

  test('a subscribe with a new payload is acked as not a resubscribe', () => {
    const { client, open, receive } = createTestClient();
    const firstHandlers = createHandlers();
    const secondHandlers = createHandlers();
    client.subscribe({ handlers: firstHandlers, payload: { id: 1 }, websocketId: 'chat' });
    open();
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's1' });

    client.subscribe({ handlers: secondHandlers, payload: { id: 2 }, websocketId: 'chat' });
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's2' });
    expect(secondHandlers.onConnected.mock.calls).toEqual([[{ resubscribed: false }]]);
  });
});

// A document whose visibility the test sets, as a browser tab or a native app reports it.
function createDocument({ visibilityState = 'visible' } = {}) {
  const listeners = new Set();
  return {
    addEventListener: (name, listener) => listeners.add(listener),
    listeners,
    removeEventListener: (name, listener) => listeners.delete(listener),
    show(nextState) {
      this.visibilityState = nextState;
      listeners.forEach((listener) => listener());
    },
    visibilityState,
  };
}

describe('a hidden page', () => {
  const HIDDEN_PAUSE_MS = 3 * 60 * 1000;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function createPage({ visibilityState } = {}) {
    const document = createDocument({ visibilityState });
    const page = createTestClient({ host: { globals: { document } } });
    // Subscribes and acks, opening the socket for the first feed.
    function subscribed(websocketId, options) {
      const handlers = createHandlers();
      page.client.subscribe({ handlers, payload: {}, websocketId, ...options });
      if (page.currentSocket().readyState !== 1) {
        page.open();
      }
      page.receive({ type: 'subscribed', websocketId });
      return handlers;
    }
    return { ...page, document, subscribed };
  }

  test('gives its connection up after 3 minutes, keeps its feeds and does not reconnect', () => {
    const { closeSocket, currentSocket, document, sockets, subscribed } = createPage();
    const handlers = subscribed('chat');
    const socket = currentSocket();
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS - 1);
    expect(socket.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(handlers.onDisconnected).toHaveBeenCalledTimes(1);

    closeSocket(socket);
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(sockets).toHaveLength(1);
    expect(handlers.onDisconnected).toHaveBeenCalledTimes(1);
    expect(handlers.onError).not.toHaveBeenCalled();
  });

  test('reconnects at once when shown and every feed is acked as a resubscribe', () => {
    const { currentSocket, document, open, receive, sentFrames, sockets, subscribed } =
      createPage();
    const chat = subscribed('chat');
    const orders = subscribed('orders');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    document.show('visible');
    expect(sockets).toHaveLength(2);
    open();
    expect(sentFrames(currentSocket()).map(({ websocketId }) => websocketId)).toEqual([
      'chat',
      'orders',
    ]);
    receive({ type: 'subscribed', websocketId: 'chat' });
    receive({ type: 'subscribed', websocketId: 'orders' });
    expect(chat.onConnected).toHaveBeenLastCalledWith({ resubscribed: true });
    expect(orders.onConnected).toHaveBeenLastCalledWith({ resubscribed: true });
    receive({ type: 'message', websocketId: 'chat', payload: 'hello' });
    expect(chat.onMessage).toHaveBeenCalledWith('hello');
  });

  test('keeps its connection when it is shown again within 3 minutes', () => {
    const { currentSocket, document, sockets, subscribed } = createPage();
    subscribed('chat');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS - 1);
    document.show('visible');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    expect(currentSocket().close).not.toHaveBeenCalled();
    expect(sockets).toHaveLength(1);
  });

  test('pauses a page that was opened in a background tab', () => {
    const { currentSocket, subscribed } = createPage({ visibilityState: 'hidden' });
    subscribed('chat');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    expect(currentSocket().close).toHaveBeenCalledTimes(1);
  });

  test('stays connected while a feed has pauseWhenHidden false, and pauses once that feed is gone', () => {
    const { client, currentSocket, document, subscribed } = createPage();
    subscribed('chat');
    subscribed('alerts', { pauseWhenHidden: false });
    document.show('hidden');
    vi.advanceTimersByTime(4 * HIDDEN_PAUSE_MS);
    expect(currentSocket().close).not.toHaveBeenCalled();
    client.unsubscribe({ websocketId: 'alerts' });
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    expect(currentSocket().close).toHaveBeenCalledTimes(1);
  });

  test('waits for the answer to a publish before it pauses', async () => {
    const { client, currentSocket, document, receive, subscribed } = createPage();
    subscribed('chat');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS - 1000);
    const published = track(client.publish({ payload: { a: 1 }, websocketId: 'chat' }));
    vi.advanceTimersByTime(2000);
    expect(currentSocket().close).not.toHaveBeenCalled();
    receive({ type: 'published', websocketId: 'chat', requestId: 'p1' });
    await flushPromises();
    expect(published.state).toBe('resolved');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    expect(currentSocket().close).toHaveBeenCalledTimes(1);
  });

  test('waits for the answer to a first subscribe before it pauses', async () => {
    const { client, currentSocket, document, receive, subscribed } = createPage();
    subscribed('chat');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS - 1000);
    const orders = track(
      client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'orders' })
    );
    vi.advanceTimersByTime(2000);
    expect(currentSocket().close).not.toHaveBeenCalled();
    receive({ type: 'subscribed', websocketId: 'orders' });
    await flushPromises();
    expect(orders.state).toBe('resolved');
  });

  test('a publish while paused reconnects, is sent, and the page pauses again after 3 minutes', async () => {
    const { client, currentSocket, document, open, receive, sentFrames, sockets, subscribed } =
      createPage();
    subscribed('chat');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    const published = track(client.publish({ payload: { a: 1 }, websocketId: 'chat' }));
    expect(sockets).toHaveLength(2);
    open();
    expect(sentFrames(currentSocket()).map((frame) => frame.type)).toEqual([
      'subscribe',
      'publish',
    ]);
    receive({ type: 'subscribed', websocketId: 'chat' });
    receive({ type: 'published', websocketId: 'chat', requestId: 'p1' });
    await flushPromises();
    expect(published.state).toBe('resolved');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    expect(currentSocket().close).toHaveBeenCalledTimes(1);
  });

  test('a subscribe while paused reconnects and is acked as a first subscribe', async () => {
    const { client, document, open, receive, sockets, subscribed } = createPage();
    const chat = subscribed('chat');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    const handlers = createHandlers();
    const orders = track(client.subscribe({ handlers, payload: {}, websocketId: 'orders' }));
    expect(sockets).toHaveLength(2);
    open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    receive({ type: 'subscribed', websocketId: 'orders' });
    await flushPromises();
    expect(orders.state).toBe('resolved');
    expect(handlers.onConnected).toHaveBeenCalledWith({ resubscribed: false });
    expect(chat.onConnected).toHaveBeenLastCalledWith({ resubscribed: true });
  });

  test('stops a reconnect that is waiting out its backoff', () => {
    const { close, document, sockets, subscribed } = createPage();
    subscribed('chat');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS - 100);
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    close();
    vi.advanceTimersByTime(60 * 1000);
    expect(sockets).toHaveLength(1);
    document.show('visible');
    expect(sockets).toHaveLength(2);
  });

  test('closes a reconnect that opens after it paused, without resubscribing', () => {
    const { close, currentSocket, document, open, sentFrames, sockets, subscribed } = createPage();
    subscribed('chat');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS - 1);
    close();
    vi.advanceTimersByTime(0);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    open();
    expect(currentSocket().close).toHaveBeenCalledTimes(1);
    expect(sentFrames(currentSocket())).toEqual([]);
    document.show('visible');
    expect(sockets).toHaveLength(3);
  });

  test('does not retry a reconnect that fails after it paused', () => {
    const { close, document, sockets, subscribed } = createPage();
    subscribed('chat');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS - 1);
    close();
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
    close();
    vi.advanceTimersByTime(60 * 1000);
    expect(sockets).toHaveLength(2);
  });

  test('a page shown while its reconnect is still opening uses that connection', () => {
    const { close, currentSocket, document, open, sentFrames, sockets, subscribed } = createPage();
    subscribed('chat');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS - 1);
    close();
    vi.advanceTimersByTime(1);
    document.show('visible');
    expect(sockets).toHaveLength(2);
    open();
    expect(sentFrames(currentSocket())).toHaveLength(1);
    expect(currentSocket().close).not.toHaveBeenCalled();
  });

  test('a publish that connects during a backoff leaves no reconnect behind to end the pause', () => {
    const { client, close, document, sockets, subscribed } = createPage();
    subscribed('chat');
    // A server that keeps refusing: the backoff before the next attempt grows to 15 seconds.
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    close();
    for (let attempt = 0; attempt < 6; attempt += 1) {
      vi.advanceTimersByTime(15 * 1000);
      close();
    }
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS - 11 * 1000);
    if (sockets[sockets.length - 1].readyState !== 3) {
      close();
    }
    track(client.publish({ payload: {}, websocketId: 'chat' }));
    close();
    vi.advanceTimersByTime(11 * 1000);
    const opened = sockets.length;
    vi.advanceTimersByTime(60 * 1000);
    expect(sockets).toHaveLength(opened);
  });

  test('a page shown after its timers were suspended for longer than the wait reconnects', () => {
    const { currentSocket, document, open, receive, sockets, subscribed } = createPage();
    const chat = subscribed('chat');
    const stale = currentSocket();
    document.show('hidden');
    // The clock moves on and no timer runs, as in a suspended phone app.
    vi.setSystemTime(Date.now() + HIDDEN_PAUSE_MS);
    document.show('visible');
    expect(stale.close).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(2);
    open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    expect(chat.onConnected).toHaveBeenLastCalledWith({ resubscribed: true });
  });

  test('a host that signs the handshake is asked for a new session once after a pause', async () => {
    const document = createDocument();
    const websocketProtocols = vi.fn(async () => ['lowdefy', 'token']);
    const { client, close, open, receive, sockets } = createTestClient({
      host: { globals: { document }, websocketProtocols },
    });
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    await flushPromises();
    open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    document.show('visible');
    await flushPromises();
    expect(sockets).toHaveLength(2);
    close();
    vi.advanceTimersByTime(0);
    await flushPromises();
    expect(websocketProtocols.mock.calls).toEqual([
      [{ renew: false }],
      [{ renew: true }],
      [{ renew: false }],
    ]);
  });

  test('a page that pauses while its handshake is being signed opens no socket until shown', async () => {
    const document = createDocument();
    const signing = [];
    const websocketProtocols = vi.fn(() => new Promise((resolve) => signing.push(resolve)));
    const { client, close, open, receive, sockets } = createTestClient({
      host: { globals: { document }, websocketProtocols },
    });
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    signing[0](['lowdefy', 'token']);
    await flushPromises();
    open();
    receive({ type: 'subscribed', websocketId: 'chat' });
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS - 1);
    close();
    vi.advanceTimersByTime(1);
    expect(signing).toHaveLength(2);
    signing[1](['lowdefy', 'token']);
    await flushPromises();
    await flushPromises();
    expect(sockets).toHaveLength(1);
    document.show('visible');
    signing[2](['lowdefy', 'token']);
    await flushPromises();
    expect(sockets).toHaveLength(2);
  });

  test('a paused page whose feeds were all unsubscribed opens nothing when shown', () => {
    const { client, document, sockets, subscribed } = createPage();
    subscribed('chat');
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    client.unsubscribe({ websocketId: 'chat' });
    document.show('visible');
    expect(sockets).toHaveLength(1);
  });

  test('stops listening to the document once idle and starts again on the next subscribe', () => {
    const { client, currentSocket, document, subscribed } = createPage();
    subscribed('chat');
    expect(document.listeners.size).toBe(1);
    client.unsubscribe({ websocketId: 'chat' });
    vi.advanceTimersByTime(5000);
    expect(document.listeners.size).toBe(0);
    subscribed('chat');
    expect(document.listeners.size).toBe(1);
    document.show('hidden');
    vi.advanceTimersByTime(HIDDEN_PAUSE_MS);
    expect(currentSocket().close).toHaveBeenCalledTimes(1);
  });

  test('a host without a document, or whose document reports no changes, stays connected', () => {
    [{}, { document: { visibilityState: 'hidden' } }].forEach((globals) => {
      const { client, currentSocket, open, receive } = createTestClient({ host: { globals } });
      client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
      open();
      receive({ type: 'subscribed', websocketId: 'chat' });
      vi.advanceTimersByTime(4 * HIDDEN_PAUSE_MS);
      expect(currentSocket().close).not.toHaveBeenCalled();
    });
  });
});

test('the socket connects to the URL the host gives for the apiBase websocket path', () => {
  const { client, currentSocket } = createTestClient({ apiBase: '/app' });
  client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'feed' });
  expect(currentSocket().url).toBe('ws://localhost/app/api/websocket');
});

describe('auth transport', () => {
  function bearerHost(getToken) {
    return {
      authTransport: 'bearer',
      tokenStore: { get: getToken, set: vi.fn(), clear: vi.fn() },
    };
  }

  test('a cookie host opens the socket with the URL alone, as a browser WebSocket takes it', () => {
    const { client, currentSocket } = createTestClient({ apiBase: '/crm' });
    client.connect();
    expect(currentSocket().args).toEqual(['ws://localhost/crm/api/websocket']);
  });

  test('a bearer host sends its token as an Authorization header on the upgrade', () => {
    const { client, currentSocket } = createTestClient({
      host: bearerHost(() => 'session.sig'),
    });
    client.connect();
    expect(currentSocket().args).toEqual([
      'ws://localhost/api/websocket',
      undefined,
      { headers: { Authorization: 'Bearer session.sig' } },
    ]);
  });

  test('a bearer host holding no token opens the socket with the URL alone', () => {
    const { client, currentSocket } = createTestClient({ host: bearerHost(() => null) });
    client.connect();
    expect(currentSocket().args).toEqual(['ws://localhost/api/websocket']);
  });

  test('a bearer host reconnecting after a caller change sends the token it holds then', () => {
    vi.useFakeTimers();
    let token = 'first.sig';
    const { client, close, currentSocket, open } = createTestClient({
      host: bearerHost(() => token),
    });
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    open();
    token = 'second.sig';
    close({ code: 4401 });
    vi.advanceTimersByTime(500);
    expect(currentSocket().args[2]).toEqual({ headers: { Authorization: 'Bearer second.sig' } });
    vi.useRealTimers();
  });
});

describe('a host that signs the handshake with subprotocols', () => {
  function protocolHost(getToken) {
    return {
      websocketProtocols: vi.fn(async ({ renew }) => {
        const token = await getToken({ renew });
        return ['lowdefy.view', `lowdefy.view.bearer.${token}`];
      }),
    };
  }

  test('the socket is opened with the URL and the subprotocols the host gives, and no headers', async () => {
    const host = protocolHost(() => 'first');
    const { client, currentSocket, sockets } = createTestClient({
      apiBase: 'https://app.example.com/crm',
      host: { ...host, websocketUrl: (path) => path.replace(/^http/, 'ws') },
    });
    client.connect();
    expect(sockets).toHaveLength(0);
    await flushPromises();
    expect(currentSocket().args).toEqual([
      'wss://app.example.com/crm/api/websocket',
      ['lowdefy.view', 'lowdefy.view.bearer.first'],
    ]);
    expect(host.websocketProtocols).toHaveBeenCalledWith({ renew: false });
  });

  test('a subscribe made while the subprotocols are asked for is sent once the socket opens', async () => {
    const { client, open, sentFrames, sockets } = createTestClient({
      host: protocolHost(() => 'first'),
    });
    const subscribed = track(
      client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' })
    );
    await flushPromises();
    expect(sockets).toHaveLength(1);
    const socket = open();
    expect(sentFrames(socket)).toEqual([
      { type: 'subscribe', websocketId: 'chat', payload: {}, requestId: 's1' },
    ]);
    expect(subscribed.state).toEqual('pending');
  });

  test('a reconnect after a drop carries the token held then, without asking for a new session', async () => {
    vi.useFakeTimers();
    let token = 'first';
    const host = protocolHost(() => token);
    const { client, close, currentSocket, open, sockets } = createTestClient({ host });
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    await vi.advanceTimersByTimeAsync(0);
    open();
    token = 'second';
    close({ code: 1006 });
    await vi.advanceTimersByTimeAsync(500);
    expect(sockets).toHaveLength(2);
    expect(currentSocket().args[1]).toEqual(['lowdefy.view', 'lowdefy.view.bearer.second']);
    expect(host.websocketProtocols).toHaveBeenLastCalledWith({ renew: false });
    vi.useRealTimers();
  });

  test('a reconnect after a caller change asks the host for a new session first', async () => {
    vi.useFakeTimers();
    const host = protocolHost(({ renew }) => (renew ? 'renewed' : 'first'));
    const { client, close, currentSocket, open, sockets } = createTestClient({ host });
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    await vi.advanceTimersByTimeAsync(0);
    open();
    close({ code: 4401 });
    await vi.advanceTimersByTimeAsync(500);
    expect(sockets).toHaveLength(2);
    expect(host.websocketProtocols).toHaveBeenLastCalledWith({ renew: true });
    expect(currentSocket().args[1]).toEqual(['lowdefy.view', 'lowdefy.view.bearer.renewed']);
    // The new session is asked for once: the connect after it opens does not.
    // This is the second reconnect in a row, so its backoff is up to a second.
    open();
    close({ code: 1006 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sockets).toHaveLength(3);
    expect(host.websocketProtocols).toHaveBeenLastCalledWith({ renew: false });
    vi.useRealTimers();
  });

  test('a connection that never opened reconnects without asking for a new session, however often it fails', async () => {
    vi.useFakeTimers();
    const host = protocolHost(({ renew }) => (renew ? 'renewed' : 'held'));
    const { client, close, currentSocket, open, receive, sockets } = createTestClient({ host });
    client.subscribe({ handlers: createHandlers(), payload: {}, websocketId: 'chat' });
    await vi.advanceTimersByTimeAsync(0);
    // The feed is live, then the app's socket goes away.
    open();
    receive({ type: 'subscribed', websocketId: 'chat', requestId: 's1' });
    close({ code: 1006 });
    await vi.advanceTimersByTimeAsync(15 * 1000);
    // Every handshake now fails: the browser reports only a close.
    for (let attempt = 2; attempt <= 7; attempt += 1) {
      expect(sockets).toHaveLength(attempt);
      close({ code: 1006 });
      await vi.advanceTimersByTimeAsync(15 * 1000);
    }
    expect(sockets).toHaveLength(8);
    expect(currentSocket().args[1]).toEqual(['lowdefy.view', 'lowdefy.view.bearer.held']);
    expect(host.websocketProtocols).toHaveBeenCalledTimes(8);
    host.websocketProtocols.mock.calls.forEach(([options]) => {
      expect(options).toEqual({ renew: false });
    });
    vi.useRealTimers();
  });

  test('a host that cannot sign the handshake is a failed connect, retried with backoff', async () => {
    vi.useFakeTimers();
    let fail = true;
    const host = {
      websocketProtocols: vi.fn(async () => {
        if (fail) {
          throw new Error('No session for you.');
        }
        return ['lowdefy.view', 'lowdefy.view.bearer.first'];
      }),
    };
    const handlers = createHandlers();
    const { client, sockets } = createTestClient({ host });
    client.subscribe({ handlers, payload: {}, websocketId: 'chat' });
    await vi.advanceTimersByTimeAsync(0);
    expect(sockets).toHaveLength(0);
    expect(handlers.onDisconnected).toHaveBeenCalledTimes(1);
    fail = false;
    await vi.advanceTimersByTimeAsync(500);
    expect(sockets).toHaveLength(1);
    expect(host.websocketProtocols).toHaveBeenCalledTimes(2);
    expect(host.websocketProtocols).toHaveBeenLastCalledWith({ renew: false });
    vi.useRealTimers();
  });
});
