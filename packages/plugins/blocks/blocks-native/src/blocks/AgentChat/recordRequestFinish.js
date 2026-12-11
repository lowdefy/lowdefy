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

// The web AgentChat's (blocks-antd-x), copied rather than imported, so a shell never installs a
// web block package.

// useChat's onFinish, which records what useAgentEvents reports in
// onMessageComplete once the chat goes back to ready. requestRef holds the
// request that finished: the transport sets it when the request is sent.
function recordRequestFinish({ options, finishMetaRef, requestRef }) {
  const request = requestRef.current;
  // A conversation switch stops the reply still streaming into the thread being
  // left, and that request finishes after the switch. What it wrote belongs to
  // that thread, so it records nothing, and clears nothing of this one.
  if (request.left) return;
  // A failed request is never reported: the chat goes to `error`, not `ready`.
  // Drop any record so a later request that receives nothing cannot report it.
  if (options.isError) {
    finishMetaRef.current = null;
    return;
  }
  // A request stopped before any of its reply's content arrived wrote nothing,
  // and may name a message an earlier request wrote and already reported. Keep
  // the record of the last request that did write, which is still unreported
  // only when the chat never rendered `ready` in between, such as a client-side
  // tool's follow-up send stopped before its reply.
  if (!request.replyReceived) return;
  finishMetaRef.current = {
    messageId: options.message.id,
    finishReason: options.finishReason,
    isAbort: options.isAbort,
    isDisconnect: options.isDisconnect,
  };
}

export default recordRequestFinish;
