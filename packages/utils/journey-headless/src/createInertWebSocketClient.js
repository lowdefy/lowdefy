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

// Stands in for client-core's websocket client (createWebSocketClient) on a headless page, which
// has no server socket. A subscribe succeeds on the next tick, as the server's ack answers it a
// round trip later: the subscribe resolves and the engine's onConnected runs (the channel reads
// connected, its onSubscribe event fires), after what the page started at once, such as its
// blocks' onMount. No message ever arrives. A page that only holds a live feed runs headless; a
// journey that waits for a live message fails on that wait. An unsubscribe, or a subscribe that
// replaces one not yet answered, settles the earlier subscribe without onConnected, as the real
// client releases it. A publish needs the server's channel, so it tells onBrowserOnly, which marks
// the journey browser-only, and throws as a browser-only action's stub does.
function createInertWebSocketClient({ onBrowserOnly }) {
  // websocketId → { resolve, timer } for a subscribe not yet answered.
  const pending = new Map();

  function release(websocketId) {
    const waiting = pending.get(websocketId);
    if (waiting) {
      clearTimeout(waiting.timer);
      pending.delete(websocketId);
      waiting.resolve();
    }
  }

  return {
    publish: async ({ websocketId }) => {
      const reason = `Publish to "${websocketId}" needs the browser.`;
      onBrowserOnly(reason);
      throw new Error(reason);
    },
    subscribe: ({ handlers, websocketId }) => {
      release(websocketId);
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          pending.delete(websocketId);
          resolve();
          // A headless subscribe always answers a subscribe() call, never a reconnect.
          handlers.onConnected({ resubscribed: false });
        }, 0);
        pending.set(websocketId, { resolve, timer });
      });
    },
    unsubscribe: ({ websocketId }) => {
      release(websocketId);
    },
  };
}

export default createInertWebSocketClient;
