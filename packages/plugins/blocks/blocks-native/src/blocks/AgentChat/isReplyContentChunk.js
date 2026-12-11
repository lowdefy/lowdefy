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

// Chunks that frame a reply or carry only its metadata. The server sends `start` as soon as the
// stream opens, before the model has written anything, and for the send after a tool approval it
// names the reply being continued, which an earlier request wrote.
const framingChunkTypes = new Set([
  'start',
  'start-step',
  'finish-step',
  'reset-step',
  'finish',
  'message-metadata',
  'error',
  'abort',
]);

function isReplyContentChunk(chunk) {
  if (framingChunkTypes.has(chunk.type)) return false;
  // A transient data part goes to onData and is never written into the message.
  if (chunk.type.startsWith('data-') && chunk.transient === true) return false;
  return true;
}

export default isReplyContentChunk;
