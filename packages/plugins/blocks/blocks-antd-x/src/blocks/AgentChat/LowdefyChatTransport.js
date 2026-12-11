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

import { DefaultChatTransport } from 'ai';

import isReplyContentChunk from './isReplyContentChunk.js';

// useChat reports a request stopped before any of its reply arrived as finished,
// and when the request continues an existing assistant message (the send after a
// tool approval or a client-side tool's output) it names that message, which an
// earlier request already wrote. requestRef holds the request in flight, and its
// replyReceived tells onFinish whether any of the reply's content arrived, so it
// can tell the two apart.
class LowdefyChatTransport extends DefaultChatTransport {
  constructor({ requestRef, ...options }) {
    super(options);
    this.requestRef = requestRef;
  }

  async sendMessages(options) {
    const request = { replyReceived: false, left: false };
    this.requestRef.current = request;
    const stream = await super.sendMessages(options);
    return stream.pipeThrough(
      new TransformStream({
        transform(chunk, controller) {
          if (isReplyContentChunk(chunk)) request.replyReceived = true;
          controller.enqueue(chunk);
        },
      })
    );
  }
}

// fetchApi is the block's methods.fetchApi: a call to one of the app's own API
// routes by its path. In a browser tab it is fetch under the app's basePath,
// and the session cookie is sent (credentials). A page that runs on another
// origin than its app, such as an MCP App view, calls the app's absolute
// address with its bearer session and never a cookie, and a session that ended
// mid-conversation is replaced and the call sent again.
function createLowdefyChatTransport({
  fetchApi,
  pageId,
  agentId,
  conversationId,
  urlQuery,
  pathParams,
  sharedStateRef,
  sharedStateReadOnlyRef,
  requestRef,
}) {
  // The server route takes the last path segment as the agentId — module-scoped
  // agent ids contain '/', so encode the agentId into a single segment.
  const base = `/api/agent/${pageId}/${encodeURIComponent(agentId)}`;
  const api = conversationId
    ? `${base}?conversationId=${encodeURIComponent(conversationId)}`
    : base;
  return new LowdefyChatTransport({
    requestRef,
    api,
    credentials: 'include',
    fetch: (path, init) => fetchApi(path, init),
    body: () => {
      const sharedState = sharedStateRef?.current;
      return {
        ...(urlQuery ? { urlQuery } : {}),
        ...(pathParams ? { pathParams } : {}),
        ...(sharedState ? { sharedState } : {}),
        ...(sharedStateReadOnlyRef?.current ? { sharedStateReadOnly: true } : {}),
      };
    },
  });
}

export default createLowdefyChatTransport;
