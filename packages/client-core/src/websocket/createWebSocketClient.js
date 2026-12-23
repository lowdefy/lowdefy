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

import { decodeServerError } from '@lowdefy/engine';
import { ServiceError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

import getAuthorizationHeaders from '../auth/getAuthorizationHeaders.js';
import createHiddenWatcher from './createHiddenWatcher.js';

const ACK_TIMEOUT_MS = 10 * 1000;
const IDLE_CLOSE_GRACE_MS = 5 * 1000;
// An open connection keeps a serverless function running, and billed, for as
// long as it lasts, so a tab nobody is looking at gives its connection up. Long
// enough that switching between tabs does not cost a reconnect each time.
const HIDDEN_PAUSE_MS = 3 * 60 * 1000;
const RECONNECT_BASE_MS = 500;
const RECONNECT_CAP_MS = 15 * 1000;
// A connection that stays open this long resets the reconnect backoff. A
// server that accepts connections and drops them straight away keeps backing
// off instead of being retried every half second.
const STABLE_CONNECTION_MS = 10 * 1000;
// The server closes with this code when the socket's caller signed out or
// changed (user, organization or roles). The client reconnects straight away,
// which authenticates afresh, and resubscribes as the new caller.
const CALLER_CHANGED_CODE = 4401;
// A connection closed for a caller change again within this long of opening
// reconnects with the normal backoff, so a server that keeps closing for that
// reason does not get a tight reconnect loop.
const CALLER_CHANGE_REPEAT_MS = 30 * 1000;

// One websocket per browser tab, shared by all channels, created lazily on
// the first subscribe or publish. Connections are ephemeral in production
// (serverless platforms close them at function max duration), so reconnect
// with backoff and resubscribe is the steady state, not an edge case. The
// connection is also closed while the page has been hidden for a while (pause),
// and opened again when it is shown.
// The host gives the WebSocket constructor and turns the API path into the
// socket's URL.
function createWebSocketClient(lowdefy) {
  const { host } = lowdefy._internal;

  // websocketId → { websocketId, payload, handlers, pauseWhenHidden, requestId, ackTimer, pending }
  // requestId names the last subscribe frame sent, which the server echoes in
  // its reply. ackTimer runs while that frame waits for its ack. pending holds
  // the subscribe promise's { resolve, reject } until the first ack, then is
  // null. pauseWhenHidden false keeps the connection open on a hidden page.
  const subscriptions = new Map();
  // requestId → { frame, sent, resolve, reject, timer } for publishes waiting
  // for their ack. A publish made while disconnected is sent when the
  // connection opens, unless it timed out first.
  const pendingPublishes = new Map();

  let socket = null;
  let openPromise = null;
  let reconnectAttempt = 0;
  let reconnectTimer = null;
  let idleTimer = null;
  let stableTimer = null;
  // When the current connection opened, and whether it was opened by the
  // reconnect that follows a caller change.
  let openedAt = null;
  let reconnectingAfterCallerChange = false;
  // Whether the next handshake of a host that signs it with subprotocols asks
  // for a new session first: set by a close for a caller change, and after a
  // pause, which such a close can not reach (createSocketWithProtocols).
  let renewBeforeConnect = false;
  // Whether the connection is given up because the page is hidden. The
  // subscriptions stay in the map, and connect() ends the pause.
  let paused = false;
  let publishCounter = 0;
  let subscribeCounter = 0;

  const hiddenWatcher = createHiddenWatcher({
    getDocument: () => host.globals.document,
    hiddenMs: HIDDEN_PAUSE_MS,
    onHidden: pause,
    onVisible: resume,
  });

  function url() {
    return host.websocketUrl(`${lowdefy.apiBase ?? ''}/api/websocket`);
  }

  // A browser sends the session cookie on the upgrade itself. A bearer host
  // sends its token as a header, which React Native's WebSocket takes as a
  // third argument; it is read on every connect, so a reconnect after a caller
  // change authenticates with the token held then.
  function createSocket() {
    const headers = getAuthorizationHeaders({ host });
    if (type.isNone(headers.Authorization)) {
      return new host.WebSocket(url());
    }
    return new host.WebSocket(url(), undefined, { headers });
  }

  // A browser's WebSocket takes no headers, so a browser host that holds a
  // bearer session and no cookie (a page shown as a view) signs the handshake
  // with the subprotocols it gives. They are asked for on every connect, so a
  // reconnect carries the session held then.
  //
  // The host keeps the session current itself: it gives a new one when the one
  // it holds has reached its expiry. renew asks for a new session whatever the
  // expiry. It is set after the server closed the connection for a caller
  // change, which is how it ends a socket whose session is gone, and once after
  // a pause, since the session may have ended with no socket to say so. A
  // connection that never opened says nothing about the session (a browser
  // does not say why a handshake failed), so it asks for none: an app whose
  // socket cannot open would otherwise have a new session minted for every
  // retry, for as long as the page is shown.
  async function createSocketWithProtocols() {
    const renew = renewBeforeConnect;
    renewBeforeConnect = false;
    const protocols = await host.websocketProtocols({ renew });
    if (paused) {
      throw new ServiceError('Page is hidden.', { service: 'WebSocket' });
    }
    return new host.WebSocket(url(), protocols);
  }

  function clearIdleTimer() {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function isIdle() {
    return subscriptions.size === 0 && pendingPublishes.size === 0;
  }

  // The close event arrives after the closing handshake, when a new socket may
  // already be connecting or open. A socket the client closes is finished
  // with, so its events must not reach the client state that now belongs to
  // the new socket.
  function closeFinishedSocket() {
    socket.onclose = null;
    socket.onmessage = null;
    socket.close();
  }

  // Closes the open connection for good: no reconnect follows.
  function closeConnection() {
    clearTimeout(stableTimer);
    reconnectingAfterCallerChange = false;
    closeFinishedSocket();
    socket = null;
    openPromise = null;
  }

  function scheduleIdleClose() {
    clearIdleTimer();
    if (!isIdle()) {
      return;
    }
    // Grace period so rapid page navigation doesn't thrash connections.
    idleTimer = setTimeout(() => {
      if (!isIdle()) {
        return;
      }
      if (socket) {
        closeConnection();
      }
      // A connection still opening schedules this again once it is open.
      if (!openPromise) {
        hiddenWatcher.stop();
        paused = false;
      }
    }, IDLE_CLOSE_GRACE_MS);
  }

  function isSocketOpen() {
    return socket !== null && socket.readyState === host.WebSocket.OPEN;
  }

  function sendPublish(pending) {
    pending.sent = true;
    socket.send(JSON.stringify(pending.frame));
  }

  function hasUnsentPublishes() {
    return [...pendingPublishes.values()].some((pending) => !pending.sent);
  }

  function sendUnsentPublishes() {
    pendingPublishes.forEach((pending) => {
      if (!pending.sent) {
        sendPublish(pending);
      }
    });
  }

  function clearAckTimer(subscription) {
    clearTimeout(subscription.ackTimer);
    subscription.ackTimer = null;
  }

  // A subscribe that gets no ack on an open socket means the socket is dead:
  // the platform ended the connection and the browser has not seen the close
  // yet. Waiting for that close would leave every feed silent for as long as
  // it takes, so the socket is dropped now and handleClose reconnects with
  // backoff, which resubscribes every feed.
  function dropUnresponsiveSocket() {
    closeFinishedSocket();
    handleClose({ code: null });
  }

  function handleAckTimeout(subscription) {
    subscription.ackTimer = null;
    const error = new ServiceError(`Subscribe to "${subscription.websocketId}" timed out.`, {
      service: 'WebSocket',
    });
    if (!subscription.pending) {
      subscription.handlers.onError(error.message);
      return;
    }
    const { reject } = subscription.pending;
    // A subscribe whose frame was never sent had no connection open within
    // the timeout, so the feed is dropped.
    if (type.isNone(subscription.requestId)) {
      subscriptions.delete(subscription.websocketId);
      scheduleIdleClose();
      reject(error);
      return;
    }
    // The frame was sent on a connection that has died or is dying. The feed
    // is kept, so the reconnect sends it again and its ack calls onConnected;
    // the caller still hears that this subscribe timed out.
    subscription.pending = null;
    error.subscriptionKept = true;
    if (isSocketOpen()) {
      dropUnresponsiveSocket();
    }
    reject(error);
  }

  // Every path that removes a subscription from the map or answers its
  // subscribe clears this timer, so a timer that fires always belongs to the
  // subscription currently in the map.
  function startAckTimer(subscription) {
    clearAckTimer(subscription);
    subscription.ackTimer = setTimeout(() => handleAckTimeout(subscription), ACK_TIMEOUT_MS);
  }

  function sendSubscribe(subscription) {
    const { payload, websocketId } = subscription;
    subscribeCounter += 1;
    subscription.requestId = `s${subscribeCounter}`;
    startAckTimer(subscription);
    socket.send(
      JSON.stringify({ type: 'subscribe', websocketId, payload, requestId: subscription.requestId })
    );
  }

  // A reply to an earlier subscribe frame for the same feed, one that a newer
  // subscribe or a resubscribe replaced, does not answer this subscription. A
  // server that does not echo requestId answers by websocketId alone.
  function answersSubscription(subscription, requestId) {
    return type.isNone(requestId) || requestId === subscription.requestId;
  }

  function settlePublish(requestId) {
    const pending = pendingPublishes.get(requestId);
    clearTimeout(pending.timer);
    pendingPublishes.delete(requestId);
    scheduleIdleClose();
    return pending;
  }

  // A caller that unsubscribed, or whose subscribe was replaced by a newer one
  // to the same feed, no longer wants this subscription, so its subscribe
  // promise settles without an error.
  function releaseSubscription(subscription) {
    clearAckTimer(subscription);
    if (subscription.pending) {
      subscription.pending.resolve();
      subscription.pending = null;
    }
  }

  function resubscribeAll() {
    subscriptions.forEach(sendSubscribe);
  }

  function handleFrame(frame) {
    const { error: errorPayload, message, payload, requestId, websocketId } = frame;
    const subscription = subscriptions.get(websocketId);
    switch (frame.type) {
      case 'message':
        subscription?.handlers.onMessage(payload);
        return;
      case 'subscribed': {
        if (!subscription || !answersSubscription(subscription, requestId)) {
          return;
        }
        clearAckTimer(subscription);
        // A resubscribe is an ack that no subscribe() call is still waiting
        // on: the feed was subscribed before a reconnect or a source restart
        // and missed what changed in the gap. A first subscribe resent after
        // a reconnect, its caller still waiting, is the page's own subscribe.
        const resubscribed = !subscription.pending;
        if (subscription.pending) {
          subscription.pending.resolve();
          subscription.pending = null;
        }
        subscription.handlers.onConnected({ resubscribed });
        return;
      }
      case 'unsubscribed':
        return;
      case 'published':
        if (pendingPublishes.has(requestId)) {
          settlePublish(requestId).resolve();
        }
        return;
      case 'error': {
        // Reply frames carry the error payload; broadcasts and frame-format
        // errors carry only a message string.
        const error = errorPayload
          ? decodeServerError(errorPayload)
          : new ServiceError(message ?? 'WebSocket error.', { service: 'WebSocket' });
        if (!type.isNone(requestId) && pendingPublishes.has(requestId)) {
          settlePublish(requestId).reject(error);
          return;
        }
        if (!subscription) {
          lowdefy._internal.logger.warn(error);
          return;
        }
        // A broadcast from the feed's source carries no requestId.
        if (type.isNone(requestId)) {
          subscription.handlers.onError(error.message);
          return;
        }
        if (requestId !== subscription.requestId) {
          return;
        }
        clearAckTimer(subscription);
        if (subscription.pending) {
          subscriptions.delete(websocketId);
          scheduleIdleClose();
          subscription.pending.reject(error);
          return;
        }
        subscription.handlers.onError(error.message);
        return;
      }
      default:
      // Unknown frame types are ignored for forward compatibility.
    }
  }

  function markDisconnected() {
    subscriptions.forEach((subscription) => {
      // A resubscribe lost with the connection is sent again, with a new ack
      // timer, when the connection reopens. A subscribe whose caller still
      // waits keeps its timer, so it fails if no connection opens in time.
      if (!subscription.pending) {
        clearAckTimer(subscription);
      }
      subscription.handlers.onDisconnected();
    });
  }

  // A caller waiting for an ack is answered before the connection is given up,
  // so a pause never drops a publish or fails a subscribe.
  function canPause() {
    return (
      pendingPublishes.size === 0 &&
      [...subscriptions.values()].every(
        (subscription) => subscription.pauseWhenHidden && !subscription.pending
      )
    );
  }

  function pause() {
    if (!canPause()) {
      hiddenWatcher.restart();
      return;
    }
    paused = true;
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
    if (socket) {
      closeConnection();
      markDisconnected();
    }
  }

  function resume() {
    if (!paused) {
      return;
    }
    if (subscriptions.size === 0) {
      paused = false;
      return;
    }
    connect();
  }

  function handleClose(event) {
    socket = null;
    openPromise = null;
    clearTimeout(stableTimer);
    markDisconnected();
    if (paused || (subscriptions.size === 0 && !hasUnsentPublishes())) {
      return;
    }
    // A caller change is not a failing server, so the first reconnect after
    // one does not back off.
    if (event.code === CALLER_CHANGED_CODE) {
      renewBeforeConnect = true;
      const repeated =
        reconnectingAfterCallerChange && Date.now() - openedAt < CALLER_CHANGE_REPEAT_MS;
      if (!repeated) {
        reconnectAttempt = 0;
      }
      reconnectingAfterCallerChange = true;
    } else {
      reconnectingAfterCallerChange = false;
    }
    // Capped exponential backoff with full jitter.
    const base = Math.min(RECONNECT_BASE_MS * 2 ** reconnectAttempt, RECONNECT_CAP_MS);
    const delay = Math.random() * base;
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  function connect() {
    hiddenWatcher.start();
    // The page was shown, or a hidden page subscribed or published: it gets a
    // connection now, and a hidden page is paused again after another wait.
    if (paused) {
      paused = false;
      reconnectAttempt = 0;
      renewBeforeConnect = true;
      hiddenWatcher.restart();
    }
    if (openPromise) {
      return openPromise;
    }
    clearIdleTimer();
    // This connection takes the place of a reconnect still waiting its turn.
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
    openPromise = new Promise((resolve, reject) => {
      function failConnect() {
        openPromise = null;
        reject(new ServiceError('Connection failed.', { service: 'WebSocket' }));
      }
      function attach(ws) {
        ws.onopen = () => {
          socket = ws;
          // Paused while the connection was opening.
          if (paused) {
            closeConnection();
            resolve();
            return;
          }
          openedAt = Date.now();
          stableTimer = setTimeout(() => {
            reconnectAttempt = 0;
          }, STABLE_CONNECTION_MS);
          resubscribeAll();
          sendUnsentPublishes();
          // Everything that asked for this connection may have finished while
          // it was opening.
          scheduleIdleClose();
          resolve();
        };
        ws.onmessage = (event) => {
          let frame;
          try {
            frame = JSON.parse(event.data);
          } catch (_) {
            return;
          }
          handleFrame(frame);
        };
        ws.onclose = (event) => {
          if (socket !== ws) {
            // Never opened — treat as a failed connect and retry.
            failConnect();
          }
          handleClose(event);
        };
        ws.onerror = () => {
          // onclose always follows onerror — reconnect is handled there.
        };
      }
      if (type.isNone(host.websocketProtocols)) {
        attach(createSocket());
        return;
      }
      createSocketWithProtocols().then(attach, () => {
        // The host could not sign the handshake (no session could be had):
        // a failed connect, retried with backoff like any other.
        failConnect();
        handleClose({ code: null });
      });
    });
    // Connection errors surface through subscribe/publish ack timeouts.
    openPromise.catch(() => {});
    return openPromise;
  }

  function subscribe({ handlers, pauseWhenHidden = true, payload, websocketId }) {
    clearIdleTimer();
    const previous = subscriptions.get(websocketId);
    if (previous) {
      releaseSubscription(previous);
    }
    return new Promise((resolve, reject) => {
      const subscription = {
        websocketId,
        payload,
        handlers,
        pauseWhenHidden,
        ackTimer: null,
        pending: { resolve, reject },
      };
      subscriptions.set(websocketId, subscription);
      if (isSocketOpen()) {
        sendSubscribe(subscription);
        return;
      }
      // The frame is sent by resubscribeAll when the connection opens, which
      // restarts the ack timer. Until then the timer bounds the wait for a
      // connection.
      startAckTimer(subscription);
      connect();
    });
  }

  function unsubscribe({ websocketId }) {
    const subscription = subscriptions.get(websocketId);
    if (!subscription) {
      return;
    }
    releaseSubscription(subscription);
    subscriptions.delete(websocketId);
    if (isSocketOpen()) {
      socket.send(JSON.stringify({ type: 'unsubscribe', websocketId }));
    }
    scheduleIdleClose();
  }

  function publish({ payload, websocketId }) {
    clearIdleTimer();
    publishCounter += 1;
    const requestId = `p${publishCounter}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        settlePublish(requestId).reject(
          new ServiceError(`Publish to "${websocketId}" timed out.`, { service: 'WebSocket' })
        );
      }, ACK_TIMEOUT_MS);
      const pending = {
        frame: { type: 'publish', websocketId, requestId, payload },
        sent: false,
        resolve,
        reject,
        timer,
      };
      pendingPublishes.set(requestId, pending);
      if (isSocketOpen()) {
        sendPublish(pending);
        return;
      }
      connect();
    });
  }

  return { connect, publish, subscribe, unsubscribe };
}

export default createWebSocketClient;
