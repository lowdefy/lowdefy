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

import { createLowdefyCore } from '@lowdefy/client-core';
import { createLink, getAppContext, getTrace } from '@lowdefy/engine';
import { ConfigError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

import browserOnlyActions from './browserOnlyActions.js';
import createBrowserActionStub from './createBrowserActionStub.js';
import createInertWebSocketClient from './createInertWebSocketClient.js';
import createNodeClientHost from './createNodeClientHost.js';
import createNodeGlobals from './createNodeGlobals.js';
import createPageCalls from './createPageCalls.js';
import createSinkLogger from './createSinkLogger.js';

// One page load's lowdefy object for an actor, as the web client builds it in a browser tab
// (initLowdefyContext), with no DOM and no React: client-core on a Node host, the build's client
// plugins, requests and endpoint calls run in process by the host as the actor's user, and the
// web client's hooks done here:
// - link: a page link asks the router, which the actor follows to the next page; a link out of
//   the app is recorded as leaving it.
// - displayMessage: each message is recorded.
// - handleError and the logger: errors go to the host's error sink.
// - an action only a browser can carry out is a stub that tells onBrowserOnly why the journey
//   needs the browser. UpdateSession runs: it re-applies the actor's user (readSessionUser).
// - the websocket client is inert (createInertWebSocketClient): a subscribe succeeds and no
//   message arrives, and a publish tells onBrowserOnly.
// - window.history: a URL a plugin pushes or replaces goes to onHistoryChange (createNodeHistory).
// Every completed event's trace payload goes to onTrace, as a browser journey's step observer
// reads them. Returns { globals, lowdefy, appContext }.
function createActorClient({
  actor,
  host,
  onBrowserOnly,
  onHistoryChange,
  onTrace,
  plugins,
  rootConfig,
  router,
}) {
  const globals = createNodeGlobals({ onHistoryChange, path: '', urlQuery: {} });
  const lowdefy = {};
  // The session the page's UpdateSession refreshes (client-core's updateSession, which refreshes
  // the session, then sets the caller the server resolves with setLowdefyUser). A headless
  // journey's user is injected and fixed by the journey, not signed in, so a refresh finds the
  // same user: the actor's, resolved as the page renders it (host.resolveUser), and the page goes
  // on as that user, as it does in a browser when the server has changed nothing. A journey that
  // relies on the server changing the user mid-journey (new roles) needs the browser. An app with
  // no auth stack refuses it with the web client's ConfigError (AuthNotConfigured), as a browser
  // does.
  function readSessionUser() {
    if (host.readArtifact('auth.json').configured !== true) {
      throw new ConfigError(
        'Auth is not configured. Add an "auth" section to lowdefy.yaml to use auth actions.'
      );
    }
    return host.resolveUser(actor.user);
  }
  createLowdefyCore({
    apiBase: '',
    auth: {
      authConfig: {},
      getResolvedUser: async () => ({ user: readSessionUser() }),
      refreshSession: async () => {
        const user = readSessionUser();
        return { data: type.isNone(user) ? null : { user }, error: null };
      },
    },
    basePath: '',
    host: createNodeClientHost({ globals, router }),
    lowdefy,
    rootConfig,
    types: {
      actions: Object.fromEntries(
        Object.entries(plugins.actions).map(([actionType, action]) => [
          actionType,
          browserOnlyActions.has(actionType)
            ? createBrowserActionStub({
                actionType,
                onCall: () => onBrowserOnly(`${actionType} needs the browser.`),
              })
            : action,
        ])
      ),
      blockMetas: plugins.blockMetas,
      blocks: {},
      operators: plugins.operators,
    },
  });
  const pageCalls = createPageCalls({ calls: actor.calls, host, user: actor.user });
  // A plugin that writes into its block config fails the journey here rather than leaking into the
  // other list rows and containers that share it in production (see the engine's freezeConfig).
  lowdefy._internal.freezeConfig = true;
  lowdefy._internal.callAPI = pageCalls.callAPI;
  lowdefy._internal.callRequest = pageCalls.callRequest;
  lowdefy._internal.websocketClient = createInertWebSocketClient({ onBrowserOnly });
  lowdefy._internal.handleError = async (error) => {
    host.errorSink.add({ error, source: 'client' });
  };
  lowdefy._internal.logger = createSinkLogger({ errorSink: host.errorSink });
  lowdefy._internal.displayMessage = ({ content, status }) => {
    actor.messages.push({ content, status: status ?? 'success' });
    return () => undefined;
  };
  lowdefy._internal.link = createLink({
    backLink: () => router.back(),
    disabledLink: () => undefined,
    lowdefy,
    newOriginLink: ({ href, query, url }) => {
      actor.leftApp = href ?? `${url}${query ? `?${query}` : ''}`;
    },
    noLink: () => {
      throw new ConfigError('Invalid Link: no target resolved.');
    },
    sameOriginLink: ({ pathname, query, replace, setInput }) => {
      setInput();
      const navigate = replace ? router.replace : router.push;
      return navigate({ pathname, query });
    },
  });
  getTrace(lowdefy).subscribe(onTrace);
  const appContext = getAppContext({
    events: rootConfig.events,
    jsMap: plugins.jsMap,
    lowdefy,
  });
  return { appContext, globals, lowdefy };
}

export default createActorClient;
