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

import { useRef, useEffect } from 'react';
import { type } from '@lowdefy/helpers';

function isBusyStatus(status) {
  return status === 'submitted' || status === 'streaming';
}

function isIdleStatus(status) {
  return status === 'ready' || status === 'idle';
}

// Collect the event-dedup ids present in a set of messages. Used to seed the
// suppression sets when messages are loaded externally (restored history):
// restored messages must not replay onToolCall / onToolResult / onUserMessage /
// onTitleGenerated side effects.
function collectExternalEventIds(msgs) {
  const ids = {
    toolCallIds: new Set(),
    toolResultIds: new Set(),
    userMessageIds: new Set(),
    titleKeys: new Set(),
  };
  for (const message of msgs ?? []) {
    if (message.role === 'user') {
      if (message.id) ids.userMessageIds.add(message.id);
      continue;
    }
    if (message.role !== 'assistant') continue;
    for (const part of message.parts ?? []) {
      if ((part.type?.startsWith?.('tool-') || part.type === 'dynamic-tool') && part.toolCallId) {
        ids.toolCallIds.add(part.toolCallId);
        if (part.state === 'output-available' || part.state === 'output-error') {
          ids.toolResultIds.add(part.toolCallId);
        }
      }
      if (part.type === 'data-chat-title' && part.data?.title) {
        ids.titleKeys.add(`${message.id}-${part.data.title}`);
      }
    }
  }
  return ids;
}

function useAgentEvents({
  messages,
  status,
  methods,
  finishMetaRef,
  conversationId,
  externalIdsRef,
}) {
  const prevStatusRef = useRef(status);
  const firedToolCallIds = useRef(new Set());
  const firedToolResultIds = useRef(new Set());
  const firedUserMessageIds = useRef(new Set());
  const firedTitleIds = useRef(new Set());
  const firedConversationStartRef = useRef(false);
  const lastMessageCountRef = useRef(0);

  // Fire onMessageComplete when a request ends. useChat batches its status
  // updates, so a reply whose body arrives in one network chunk goes from
  // `submitted` straight to `ready` without a render in `streaming`: any busy
  // status counts. onFinish (recordRequestFinish) records which message the
  // request wrote, only when some of its reply arrived; consuming that record
  // fires once per request.
  useEffect(() => {
    const wasBusy = isBusyStatus(prevStatusRef.current);
    prevStatusRef.current = status;
    if (!wasBusy || !isIdleStatus(status)) return;
    const finishMeta = finishMetaRef.current;
    finishMetaRef.current = null;
    // No record: the request was stopped before any of its reply arrived, or
    // the conversation switched, which swaps in an idle chat before the one
    // being left is stopped (and that one's request records nothing).
    if (type.isNone(finishMeta)) return;
    // The app can remove the message before its request ends (deleteMessage or
    // a messages property that replaces the list).
    const message = messages.findLast(
      (m) => m.role === 'assistant' && m.id === finishMeta.messageId
    );
    if (type.isNone(message)) return;
    const textContent = message.parts
      ?.filter((p) => p.type === 'text')
      .map((p) => p.text)
      .join('');
    methods.triggerEvent({
      name: 'onMessageComplete',
      event: {
        role: message.role,
        content: textContent,
        messageId: message.id,
        parts: message.parts,
        finishReason: finishMeta.finishReason,
        isAbort: finishMeta.isAbort ?? false,
        isDisconnect: finishMeta.isDisconnect ?? false,
        messages: messages.map((m) => ({
          id: m.id,
          role: m.role,
          parts: m.parts,
        })),
      },
    });
  }, [status, messages, methods]);

  // Fire onUserMessage when a new user message appears
  useEffect(() => {
    const lastMessage = messages[messages.length - 1];
    if (
      lastMessage &&
      lastMessage.role === 'user' &&
      !firedUserMessageIds.current.has(lastMessage.id)
    ) {
      firedUserMessageIds.current.add(lastMessage.id);
      // Externally loaded (restored) messages are history, not new input.
      if (externalIdsRef?.current?.userMessageIds?.has(lastMessage.id)) return;
      // Announce the conversation once, on its first user message, with the
      // effective (possibly auto-minted) conversationId so apps can persist or
      // track with a guaranteed id.
      if (!firedConversationStartRef.current) {
        firedConversationStartRef.current = true;
        methods.triggerEvent({
          name: 'onConversationStart',
          event: { conversationId },
        });
      }
      const textContent = lastMessage.parts
        ?.filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('');
      methods.triggerEvent({
        name: 'onUserMessage',
        event: {
          role: 'user',
          messageId: lastMessage.id,
          content: textContent,
          parts: lastMessage.parts,
          messages: messages.map((m) => ({
            id: m.id,
            role: m.role,
            parts: m.parts,
          })),
        },
      });
    }
  }, [messages, methods, conversationId]);

  // Scan for new tool calls and results
  useEffect(() => {
    for (const message of messages) {
      if (message.role !== 'assistant') continue;
      for (const part of message.parts ?? []) {
        if (part.type?.startsWith?.('tool-') || part.type === 'dynamic-tool') {
          const toolCallId = part.toolCallId;
          if (!toolCallId) continue;

          // The input JSON streams incrementally — fire onToolCall only once
          // the input is complete, or the event carries a truncated input.
          if (part.state === 'input-streaming') continue;

          const toolName = part.toolName ?? part.type?.replace('tool-', '');

          if (!firedToolCallIds.current.has(toolCallId)) {
            firedToolCallIds.current.add(toolCallId);
            if (!externalIdsRef?.current?.toolCallIds?.has(toolCallId)) {
              methods.triggerEvent({
                name: 'onToolCall',
                event: {
                  toolName,
                  toolCallId,
                  input: part.input,
                },
              });
            }
          }

          if (
            (part.state === 'output-available' || part.state === 'output-error') &&
            !firedToolResultIds.current.has(toolCallId)
          ) {
            firedToolResultIds.current.add(toolCallId);
            if (!externalIdsRef?.current?.toolResultIds?.has(toolCallId)) {
              methods.triggerEvent({
                name: 'onToolResult',
                event: {
                  toolName,
                  toolCallId,
                  output: part.output,
                  error: part.state === 'output-error',
                },
              });
            }
          }
        }
      }
    }
  }, [messages, methods]);

  // Fire onTitleGenerated when a data-chat-title part appears
  useEffect(() => {
    for (const message of messages) {
      if (message.role !== 'assistant') continue;
      for (const part of message.parts ?? []) {
        if (part.type === 'data-chat-title' && part.data?.title) {
          const titleKey = `${message.id}-${part.data.title}`;
          if (!firedTitleIds.current.has(titleKey)) {
            firedTitleIds.current.add(titleKey);
            if (!externalIdsRef?.current?.titleKeys?.has(titleKey)) {
              methods.triggerEvent({
                name: 'onTitleGenerated',
                event: { title: part.data.title },
              });
            }
          }
        }
      }
    }
  }, [messages, methods]);

  // Reset tracking when messages are cleared (conversation switch)
  useEffect(() => {
    if (messages.length < lastMessageCountRef.current) {
      firedToolCallIds.current.clear();
      firedToolResultIds.current.clear();
      firedUserMessageIds.current.clear();
      firedTitleIds.current.clear();
      firedConversationStartRef.current = false;
    }
    lastMessageCountRef.current = messages.length;
  }, [messages.length]);
}

export { collectExternalEventIds };
export default useAgentEvents;
