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

// Calls onHidden once the document has been hidden for hiddenMs without a break,
// and onVisible as soon as it is visible again. restart gives a hidden document
// the full hiddenMs again. Hidden means a tab in the background, a minimised or
// fully covered window, or a native app that is not in front: a window that only
// lost focus is still on screen.
//
// getDocument gives the host's document (HostDocument in @lowdefy/engine
// getGlobals). A host without one, or whose document reports no changes, never
// counts as hidden.
function createHiddenWatcher({ getDocument, hiddenMs, onHidden, onVisible }) {
  let watched = null;
  let timer = null;
  let hiddenAt = null;

  function restart() {
    clearTimeout(timer);
    timer = null;
    if (watched?.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      timer = setTimeout(() => {
        timer = null;
        onHidden();
      }, hiddenMs);
    }
  }

  // A suspended phone app or a sleeping computer runs no timers, so the wait can
  // be over without its timer having run.
  function isOverdue() {
    return timer !== null && Date.now() - hiddenAt >= hiddenMs;
  }

  function handleChange() {
    if (watched.visibilityState === 'hidden') {
      restart();
      return;
    }
    const overdue = isOverdue();
    restart();
    if (overdue) {
      onHidden();
    }
    onVisible();
  }

  function start() {
    if (watched) {
      return;
    }
    const hostDocument = getDocument();
    if (!type.isFunction(hostDocument?.addEventListener)) {
      return;
    }
    watched = hostDocument;
    watched.addEventListener('visibilitychange', handleChange);
    // A page opened in a background tab is hidden from the start.
    restart();
  }

  function stop() {
    clearTimeout(timer);
    timer = null;
    watched?.removeEventListener('visibilitychange', handleChange);
    watched = null;
  }

  return { restart, start, stop };
}

export default createHiddenWatcher;
