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

import { isExpectedError } from '@lowdefy/errors';
import { parseCallerStamp, translate, type } from '@lowdefy/helpers';

import awaitUnlessUnloading from './awaitUnlessUnloading.js';
import decodeErrorBody from './decodeErrorBody.js';
import endBearerSession from './auth/endBearerSession.js';
import getAuthorizationHeaders from './auth/getAuthorizationHeaders.js';
import NonJsonResponseError from './NonJsonResponseError.js';
import parseJsonObject from './parseJsonObject.js';
import recordCallerStamp from './recordCallerStamp.js';
import recordServerBuild from './recordServerBuild.js';
import shouldReloadForAuthError from './shouldReloadForAuthError.js';
import shouldReloadForBuild from './shouldReloadForBuild.js';
import shouldReloadForCaller from './shouldReloadForCaller.js';
import shouldReloadForSignedOutBuild from './shouldReloadForSignedOutBuild.js';

// buildId is the build this bundle was made from, sent as x-lowdefy-build.
// The production server runs a call from a tab on an earlier build like any
// other: the request or endpoint validates what it relies on, as it must for
// callers that send no build. Each answer names the server's build, which is
// recorded (recordServerBuild), so the tab moves onto the current build at its
// next page navigation rather than in the middle of an action, and nothing the
// page holds is lost. Only a call to a request or endpoint the current build no
// longer has is refused; the host then moves once onto the current build
// (host.onBuildChanged; a reload on the web). The refusal is a 409, or a 401
// for a signed-out caller on an app with auth, whom the server does not tell
// which ids exist: a 401 from another build with no user rendered counts as the
// refusal too (shouldReloadForSignedOutBuild). The promise never settles:
// the page is being replaced, and a rejection would run the action's catch
// actions and report the refusal as an error. Only the production client
// carries a build id; the server treats a call naming none as before (dev and
// e2e pages, third-party webhooks). A fetch the browser cancels as the page
// unloads is held instead of thrown (awaitUnlessUnloading).
//
// lowdefy.user is the caller the page renders. The host also moves onto the
// server's caller (host.onCallerChanged; a reload on the web) when the server
// answered as another caller or with other roles, or refused the rendered
// caller in a way that means the page itself is no longer theirs
// (shouldReloadForCaller, shouldReloadForAuthError), so it never shows one
// caller's data to another. Otherwise the response's caller stamp is kept as
// the last one seen (recordCallerStamp).
// reloadOnAuthorizationError is set for page requests, which share the page's
// auth, and not for endpoints, which carry their own.
//
// A bearer host (a native shell) sends its session token as Authorization. A
// 401 to a call that carried one means the session is gone, so the token is
// cleared and the host moves onto the signed-out caller (endBearerSession),
// with no reload guard: once the token is cleared the next call cannot be
// refused for it again.
async function request({
  buildId,
  url,
  method = 'GET',
  body,
  reloadOnAuthorizationError = false,
  lowdefy,
}) {
  // Read per call: the rendered caller changes with the session.
  const { user } = lowdefy;
  const { host } = lowdefy._internal;
  const authorizationHeaders = getAuthorizationHeaders({ host });
  const headers = { 'Content-Type': 'application/json', ...authorizationHeaders };
  if (!type.isNone(buildId)) {
    headers['x-lowdefy-build'] = buildId;
  }
  const res = await awaitUnlessUnloading({
    lowdefy,
    promise: host.fetch(url, {
      method,
      headers,
      body: JSON.stringify(body),
    }),
  });
  const serverCaller = res.headers.get('x-lowdefy-caller');
  if (res.status === 401 && !type.isNone(authorizationHeaders.Authorization)) {
    await endBearerSession({ host, serverCaller });
    return new Promise(() => {});
  }
  if (shouldReloadForCaller({ serverCaller, sessionStorage: host.sessionStorage, user })) {
    host.onCallerChanged(parseCallerStamp(serverCaller));
    return new Promise(() => {});
  }
  recordCallerStamp({ lowdefy, serverCaller });
  const serverBuildId = res.headers.get('x-lowdefy-build');
  recordServerBuild({ lowdefy, serverBuildId });
  if (!res.ok) {
    const text = await awaitUnlessUnloading({ lowdefy, promise: res.text() });
    const body = parseJsonObject(text);
    if (body === null) {
      throw new NonJsonResponseError({ status: res.status, text });
    }
    if (
      res.status === 409 &&
      shouldReloadForBuild({
        bundleBuildId: buildId,
        serverBuildId: body?.buildId,
        sessionStorage: host.sessionStorage,
      })
    ) {
      host.onBuildChanged({ serverBuildId: body.buildId });
      return new Promise(() => {});
    }
    const error = decodeErrorBody(body);
    if (error === null) {
      throw new Error(body.message || translate({ key: 'client.requestError' }));
    }
    if (
      isExpectedError(error) &&
      shouldReloadForAuthError({
        error,
        reloadOnAuthorizationError,
        sessionStorage: host.sessionStorage,
        user,
      })
    ) {
      host.onCallerChanged(parseCallerStamp(serverCaller));
      return new Promise(() => {});
    }
    if (
      shouldReloadForSignedOutBuild({
        bundleBuildId: buildId,
        error,
        serverBuildId,
        sessionStorage: host.sessionStorage,
        user,
      })
    ) {
      host.onBuildChanged({ serverBuildId });
      return new Promise(() => {});
    }
    throw error;
  }
  return awaitUnlessUnloading({ lowdefy, promise: res.json() });
}

export default request;
