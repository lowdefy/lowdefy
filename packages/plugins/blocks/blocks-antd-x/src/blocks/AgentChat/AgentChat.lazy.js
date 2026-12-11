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

import React, { useRef, useMemo, useEffect, useState, useCallback } from 'react';
import { useChat } from '@ai-sdk/react';
import {
  lastAssistantMessageIsCompleteWithApprovalResponses,
  lastAssistantMessageIsCompleteWithToolCalls,
} from 'ai';
import { FileCard, Prompts, Sender } from '@ant-design/x';
import { Button, Skeleton } from 'antd';

import { isReserved, setKey, type } from '@lowdefy/helpers';
import getLegacyObjectUrl from '@lowdefy/blocks-files/utils/getLegacyObjectUrl.js';
import getUploadPolicy from '@lowdefy/blocks-files/utils/getUploadPolicy.js';
import uploadFile from '@lowdefy/blocks-files/utils/uploadFile.js';

import { getFileCardType, getFileCardIcon } from './fileCardUtils.js';

import DrawerWrapper from './DrawerWrapper.js';
import createLowdefyChatTransport from './LowdefyChatTransport.js';
import MessageList from './MessageList.js';
import recordRequestFinish from './recordRequestFinish.js';
import replayableMessages from './replayableMessages.js';
import useAgentEvents, { collectExternalEventIds } from './useAgentEvents.js';
import WelcomeScreen from './WelcomeScreen.js';

function AgentChat({
  blockId,
  components: { Icon, Link },
  drawerOpenRequested,
  events,
  methods,
  pageId,
  pathParams,
  properties,
}) {
  const {
    agentId,
    urlQuery,
    sharedState,
    sharedStateReadOnly,
    welcome,
    messageDisplay,
    sender,
    conversationId,
    feedbackValues: storedFeedbackValues,
    messages: externalMessages,
    display,
    drawer: drawerConfig,
    suggestions,
    loading,
  } = properties;
  const senderRef = useRef(null);
  const finishMetaRef = useRef(null);
  // The request in flight, set by the transport as each request is sent. Until the
  // first send it holds a request that has received nothing.
  const requestRef = useRef({ replyReceived: false, left: false });
  const fileInputRef = useRef(null);
  const [attachedFiles, setAttachedFiles] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  // Controlled composer value, so a starter prompt (or the setInput method) can
  // fill the box, and a send can leave typed text in place when it is rejected.
  const [inputValue, setInputValue] = useState('');
  // Mirror the operator-evaluated sharedState object into a ref so transport.body()
  // sees the freshest value at send time without re-constructing the transport.
  const sharedStateRef = useRef(null);
  sharedStateRef.current =
    type.isObject(sharedState) && Object.keys(sharedState).length > 0 ? sharedState : null;
  const sharedStateReadOnlyRef = useRef(false);
  sharedStateReadOnlyRef.current = sharedStateReadOnly === true;
  const attachmentsConfig = sender?.attachments;
  const uploadPolicyRequestId =
    attachmentsConfig?.uploadPolicyRequestId ?? attachmentsConfig?.s3PostPolicyRequestId;
  const downloadPolicyRequestId = attachmentsConfig?.downloadPolicyRequestId;
  const switchConfigs = sender?.switches ?? [];
  const [headerOpen, setHeaderOpen] = useState(sender?.header?.open ?? true);
  const [switchState, setSwitchState] = useState(() => {
    const initial = {};
    for (const sw of switchConfigs) {
      initial[sw.key] = sw.default ?? false;
    }
    return initial;
  });

  // When no conversationId is supplied, mint a stable session id so every turn
  // (including a welcome prompt sent before the app sets the prop) posts a
  // consistent id. App-supplied ids remain authoritative.
  const mintedIdRef = useRef(null);
  if (!conversationId && !mintedIdRef.current) {
    mintedIdRef.current = crypto.randomUUID();
  }
  const effectiveConversationId = conversationId ?? mintedIdRef.current;

  const urlQueryKey = JSON.stringify(urlQuery ?? null);
  const pathParamsKey = JSON.stringify(pathParams ?? null);
  const transport = useMemo(
    () =>
      createLowdefyChatTransport({
        fetchApi: methods.fetchApi,
        pageId,
        agentId,
        conversationId: effectiveConversationId,
        urlQuery,
        pathParams,
        sharedStateRef,
        sharedStateReadOnlyRef,
        requestRef,
      }),
    [pageId, agentId, effectiveConversationId, urlQueryKey, pathParamsKey]
  );

  const bubbleListRef = useRef(null);
  // Call ids of client-side tools still running: their parts sit unanswered until
  // addToolOutput, exactly like a cut-off call, and must survive the dead-call filter.
  const pendingToolCallsRef = useRef(new Set());
  // Read by the filter from mount-time method closures, which would see a stale `status`.
  const statusRef = useRef('ready');

  const {
    messages,
    sendMessage,
    status,
    stop,
    addToolApprovalResponse,
    addToolOutput,
    setMessages,
    regenerate,
    clearError,
  } = useChat({
    // Key the Chat instance by conversation: without an id, useChat creates its
    // Chat once per mount and CAPTURES that transport — the transport rebuilt by
    // the useMemo above on a conversationId change is silently ignored, so every
    // send posts under the mount-time conversationId. Continuing a conversation
    // the app selected later then persists the whole transcript under the stale
    // id (a duplicate conversation doc). Keying by id makes useChat swap Chat
    // instances — and adopt the rebuilt transport — when the conversation
    // changes; the clear-on-id-change and external-message-sync effects below
    // compose with the swap unchanged.
    id: effectiveConversationId,
    transport,
    throttle: 50,
    sendAutomaticallyWhen: (args) =>
      lastAssistantMessageIsCompleteWithToolCalls(args) ||
      lastAssistantMessageIsCompleteWithApprovalResponses(args),
    async onToolCall({ toolCall }) {
      if (toolCall.dynamic) return;
      if (toolCall.toolName === 'update-page-state') {
        pendingToolCallsRef.current.add(toolCall.toolCallId);
        try {
          const updates = toolCall.input?.updates ?? {};
          // Allowlist writes against the keys currently exposed via sharedState —
          // the tool's description tells the agent "keys must match field names
          // visible in shared state", but we enforce it here so a hallucinated
          // key can't mutate arbitrary page state.
          const allowedKeys = new Set(Object.keys(sharedStateRef.current ?? {}));
          const writable = {};
          const ignored = [];
          for (const [key, value] of Object.entries(updates)) {
            if (!allowedKeys.has(key)) {
              ignored.push(key);
              continue;
            }
            // Same policy as a non-allowlisted key: drop it and report it back
            // so the model can self-correct on the next turn.
            if (isReserved(key)) {
              ignored.push(key);
              continue;
            }
            setKey(writable, key, value);
          }
          if (Object.keys(writable).length > 0) {
            await methods.triggerEvent({ name: '__updatePageState', event: writable });
          }
          addToolOutput({
            tool: 'update-page-state',
            toolCallId: toolCall.toolCallId,
            output: {
              ok: true,
              written: Object.keys(writable),
              ...(ignored.length > 0 ? { ignored } : {}),
            },
          });
        } catch (err) {
          addToolOutput({
            tool: 'update-page-state',
            toolCallId: toolCall.toolCallId,
            state: 'output-error',
            errorText: err.message,
          });
        } finally {
          pendingToolCallsRef.current.delete(toolCall.toolCallId);
        }
      }
    },
    onError: (error) => {
      // A request that fails after the stream's `start` chunk leaves the
      // assistant shell the SDK pushed on that chunk — id set, parts: [] — in
      // the message list. Left there, every later send fails UIMessage
      // validation ("Message must contain at least one part") and the
      // conversation is dead until a reload. Drop empty shells so the user can
      // simply try again; there is nothing in them to show or to send.
      setMessages((prev) =>
        prev.filter((m) => m.role !== 'assistant' || (m.parts?.length ?? 0) > 0)
      );
      methods.triggerEvent({
        name: 'onError',
        event: { message: error.message },
      });
    },
    onFinish: (options) => {
      recordRequestFinish({ options, finishMetaRef, requestRef });
    },
    onData: (dataPart) => {
      methods.triggerEvent({
        name: 'onDataPart',
        event: { type: dataPart.type, data: dataPart.data, id: dataPart.id },
      });
    },
  });
  statusRef.current = status;

  // The control is otherwise write-only: it reports a rating and immediately forgets it,
  // so the thumb un-highlights on the next render and the message looks unrated. This holds
  // what was clicked THIS visit; the block still persists nothing itself.
  const [feedbackValues, setFeedbackValues] = useState({});

  // Ratings the app already knows about, keyed by message id — what a reload or a
  // conversation switch would otherwise lose, since the block stores nothing. A click this
  // visit wins over the stored value, so the thumb responds immediately and a rating the
  // user has just withdrawn is not re-lit by a stale prop.
  // Not memoised: the property arrives from operators that rebuild it every render, so a
  // dependency on it would miss every time — the same reason the message sync below
  // compares by count and id rather than by reference.
  const effectiveFeedbackValues = { ...(storedFeedbackValues ?? {}), ...feedbackValues };

  // Clear messages when conversationId changes so the new conversation starts clean.
  // Developers load saved messages via the messages property if needed.
  const prevConversationIdRef = useRef(effectiveConversationId);
  useEffect(() => {
    if (effectiveConversationId !== prevConversationIdRef.current) {
      prevConversationIdRef.current = effectiveConversationId;
      setMessages([]);
      // Ratings clicked in the thread being left must not carry over: they are keyed by
      // message id, and the incoming conversation supplies its own through feedbackValues.
      setFeedbackValues({});
    }
  }, [effectiveConversationId, setMessages]);

  // Abort a reply still streaming into the conversation being left. useChat swaps its
  // Chat instance during the render that changes the id, and the `stop` it returns is
  // the NEW instance's — calling it in the effect above would stop an idle chat and
  // leave the old request running, still firing onDataPart / onToolCall / onFinish
  // into the page (and the server still generating) for a conversation no longer shown.
  // A cleanup keyed only on the id closes over the previous render's `stop`, which is
  // the old instance's. stop() on an idle chat is a no-op. The stopped request's onFinish
  // runs after the switch, so it is marked as left first and records nothing.
  useEffect(
    () => () => {
      requestRef.current.left = true;
      stop();
    },
    [effectiveConversationId]
  );

  // Sync external messages when provided — undefined means "not provided" (no sync),
  // null means "clear messages", array means "load these messages".
  // Compare by count + last ID to avoid re-syncing on every Lowdefy re-render
  // (operators like _state create new array references even when data hasn't changed).
  // The conversation id is part of the key: two conversations whose transcripts have the
  // same length and last id (every assistant message an older onFinish hook persisted
  // carries id '', so any two same-length transcripts collide) would otherwise not
  // re-sync on a switch, leaving the new conversation's transcript empty.
  // Seeded with the mount-time id so an undefined `messages` stays "no sync" on mount.
  const prevExternalRef = useRef({
    count: 0,
    lastId: null,
    conversationId: effectiveConversationId,
  });
  // Event-dedup ids of externally loaded messages. Restored history must not
  // replay onToolCall / onToolResult / onUserMessage / onTitleGenerated side
  // effects — useAgentEvents suppresses ids in this ref.
  const externalIdsRef = useRef(null);
  useEffect(() => {
    if (type.isUndefined(externalMessages)) return;
    const msgs = externalMessages ?? [];
    const count = msgs.length;
    const lastId = count > 0 ? msgs[count - 1]?.id : null;
    if (
      count !== prevExternalRef.current.count ||
      lastId !== prevExternalRef.current.lastId ||
      effectiveConversationId !== prevExternalRef.current.conversationId
    ) {
      prevExternalRef.current = { count, lastId, conversationId: effectiveConversationId };
      const replayable = withoutDeadToolCalls(msgs);
      externalIdsRef.current = collectExternalEventIds(replayable);
      setMessages(replayable);
    }
  }, [externalMessages, effectiveConversationId, setMessages]);

  // Register CallMethod methods so YAML actions can control the chat.
  useEffect(() => {
    methods.registerMethod('regenerate', (args) => {
      if (sendingRef.current) return;
      regenerateReply(args?.messageId);
    });
    methods.registerMethod('setMessages', (args) => {
      const msgs = withoutDeadToolCalls(args?.messages ?? []);
      externalIdsRef.current = collectExternalEventIds(msgs);
      setMessages(msgs);
    });
    methods.registerMethod('sendMessage', (args) => {
      if (args?.text && !sendingRef.current) {
        deliver({
          text: args.text,
          ...(args.files ? { files: args.files } : {}),
          ...(args.metadata ? { metadata: args.metadata } : {}),
        });
      }
    });
    methods.registerMethod('setInput', (args) => {
      setInputValue(typeof args?.text === 'string' ? args.text : '');
    });
    methods.registerMethod('clearMessages', () => {
      setMessages([]);
    });
    methods.registerMethod('deleteMessage', (args) => {
      if (args?.messageId) {
        setMessages((prev) => prev.filter((m) => m.id !== args.messageId));
      }
    });
    methods.registerMethod('stop', () => {
      stop();
    });
    methods.registerMethod('clearError', () => {
      clearError();
    });
    methods.registerMethod('scrollToBottom', () => {
      bubbleListRef.current?.scrollTo({ top: 'bottom' });
    });
    methods.registerEvent({
      name: '__updatePageState',
      actions: [{ id: 'setState', type: 'SetState', params: { _event: true } }],
    });
    if (uploadPolicyRequestId) {
      if (attachmentsConfig?.s3PostPolicyRequestId) {
        console.warn(
          'AgentChat attachments property "s3PostPolicyRequestId" is deprecated. Use "uploadPolicyRequestId" instead.'
        );
      }
      methods.registerEvent({
        name: '__getUploadPolicy',
        actions: [
          {
            id: '__getUploadPolicy',
            type: 'Request',
            params: [uploadPolicyRequestId],
          },
        ],
      });
      if (downloadPolicyRequestId) {
        methods.registerEvent({
          name: '__getDownloadPolicy',
          actions: [
            {
              id: '__getDownloadPolicy',
              type: 'Request',
              params: [downloadPolicyRequestId],
            },
          ],
        });
      }
    }
  }, []);

  useAgentEvents({
    messages,
    status,
    methods,
    finishMetaRef,
    conversationId: effectiveConversationId,
    externalIdsRef,
  });

  const isEmpty = messages.length === 0;
  const isBusy = status === 'streaming' || status === 'submitted';
  // The app is still fetching this conversation's transcript (the `loading` property): a
  // skeleton stands in for the message area and the composer is disabled, so nothing can
  // be sent into a conversation whose history has not synced yet.
  const isLoading = loading === true;

  // A send awaits onBeforeSend while useChat still reports `ready`, so every submit during a
  // slow quota check used to send again. The ref refuses re-entry (state is a render behind a
  // double click); the state is what the Sender shows. Every other way of sending (prompts,
  // suggestions, edit, regenerate, the sendMessage and regenerate methods) checks the ref too,
  // or it would go out first and the composer's message straight after it.
  const sendingRef = useRef(false);
  const [sending, setSending] = useState(false);

  // An unanswered tool call left by a reply cut off this session fails validation for the
  // whole history, as one in a loaded history does. A reply still streaming is not cut off,
  // and a client-side tool still running will add its output.
  function withoutDeadToolCalls(list) {
    if (statusRef.current === 'streaming' || statusRef.current === 'submitted') return list;
    return replayableMessages({ messages: list, liveToolCallIds: pendingToolCallsRef.current });
  }

  // Every send goes through here. useChat applies the setter synchronously, so sendMessage
  // reads the filtered list.
  function deliver(message) {
    setMessages((prev) => withoutDeadToolCalls(prev));
    sendMessage(message);
  }

  function regenerateReply(messageId) {
    let kept = [];
    setMessages((prev) => {
      kept = withoutDeadToolCalls(prev);
      return kept;
    });
    // The reply asked for may have held nothing but a dead call and be gone; regenerate
    // from the end instead of letting useChat throw on the missing id.
    regenerate(kept.some((m) => m.id === messageId) ? { messageId } : undefined);
  }

  function fileToContentPart(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        resolve({ type: 'file', url: reader.result, mediaType: file.type, filename: file.name });
      };
      reader.readAsDataURL(file);
    });
  }

  async function uploadFileToStorage(file) {
    const { name, type: fileType } = file;
    const descriptor = await getUploadPolicy({ methods, file });

    await uploadFile({ descriptor, file });

    // The model provider fetches this URL, so resolve it through the download
    // request when configured (stable public URL or signed URL). Otherwise
    // fall back to the legacy unsigned object URL from the descriptor.
    let objectUrl;
    if (downloadPolicyRequestId) {
      const response = await methods.triggerEvent({
        name: '__getDownloadPolicy',
        event: {
          file: { bucket: descriptor.bucket, key: descriptor.key, name, type: fileType },
        },
      });
      if (response.success !== true) {
        throw new Error('Download policy request failed.');
      }
      objectUrl = response.responses.__getDownloadPolicy.response[0];
    } else {
      objectUrl = getLegacyObjectUrl({ descriptor });
    }
    return { url: objectUrl, mediaType: fileType, filename: name, key: descriptor.key };
  }

  // One intake for every way a file arrives — the paperclip picker, a
  // clipboard paste, a drag-and-drop — so the accept list and size cap apply
  // to all of them, not just the picker's native dialog. Pasted clipboard
  // images all arrive as "image.png" (every browser), and the attached list
  // is keyed by name + size, so those get a unique name.
  function acceptsFile(file) {
    const accept = attachmentsConfig?.accept;
    if (!accept) return true;
    const name = (file.name || '').toLowerCase();
    const mime = (file.type || '').toLowerCase();
    return accept
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .some((t) => {
        if (t.startsWith('.')) return name.endsWith(t);
        if (t.endsWith('/*')) return mime.startsWith(t.slice(0, -1));
        return mime === t;
      });
  }
  function addFiles(incoming, { pasted = false } = {}) {
    const files = Array.from(incoming ?? []).filter(
      (f) => acceptsFile(f) && !(attachmentsConfig?.maxSize && f.size > attachmentsConfig.maxSize)
    );
    if (files.length === 0) return;
    const named = files.map((f) => {
      if (!pasted || !/^image\.\w+$/i.test(f.name)) return f;
      const ext = f.name.split('.').pop();
      return new File([f], `pasted-${Date.now()}.${ext}`, { type: f.type });
    });
    setAttachedFiles((prev) => [...prev, ...named]);
  }
  function dragHasFiles(e) {
    return Array.from(e.dataTransfer?.types ?? []).includes('Files');
  }

  async function handleSend(text) {
    if (sendingRef.current) return;
    if (!text.trim() && attachedFiles.length === 0) return;
    sendingRef.current = true;
    setSending(true);
    try {
      await submitMessage(text);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  async function submitMessage(text) {
    const filesMeta = attachedFiles.map((file) => ({
      name: file.name,
      size: file.size,
      type: file.type,
    }));

    // onBeforeSend — validation and cancellation only
    const response = await methods.triggerEvent({
      name: 'onBeforeSend',
      event: { text, files: filesMeta, messages, switches: switchState },
    });
    if (response.success === false) return;

    if (attachedFiles.length > 0) {
      const parts = [{ type: 'text', text }];

      if (uploadPolicyRequestId) {
        try {
          const uploadResults = await Promise.all(
            attachedFiles.map((file) => uploadFileToStorage(file))
          );
          for (const result of uploadResults) {
            // The storage key goes under providerMetadata: the AI SDK drops any other extra
            // field on a file part when the server validates the messages, and the key has to
            // reach saved conversations and the tool endpoints that read `_agent: files`.
            parts.push({
              type: 'file',
              url: result.url,
              mediaType: result.mediaType,
              filename: result.filename,
              providerMetadata: { lowdefy: { key: result.key } },
            });
          }
        } catch (error) {
          methods.triggerEvent({
            name: 'onError',
            event: { message: error.message ?? 'File upload failed.' },
          });
          return;
        }
      } else {
        for (const file of attachedFiles) {
          const part = await fileToContentPart(file);
          parts.push(part);
        }
      }

      deliver({ parts });
      setAttachedFiles([]);
    } else {
      deliver({ text });
    }
    // Empty the composer here, after the sends and downstream of both the
    // onBeforeSend cancellation return and the upload await, so a send that was
    // rejected or failed to upload leaves the user's text in the box. Resetting
    // from the Sender's onSubmit handler instead would silently lose typed input
    // on every rejected send.
    setInputValue('');
  }

  function handleStop() {
    stop();
    methods.triggerEvent({
      name: 'onStop',
      event: { messages },
    });
  }

  function handlePromptClick(prompt) {
    if (sendingRef.current) return;
    deliver({ text: prompt.label });
  }

  // A two-track welcome starter fills the composer instead of sending, so a
  // generic shipped default is an editable first draft rather than a message the
  // user never meant to send. Reuses the controlled Sender value.
  function handleWelcomePromptFill(text) {
    setInputValue(typeof text === 'string' ? text : '');
  }

  function handleSuggestionClick(suggestion) {
    if (sendingRef.current) return;
    methods.triggerEvent({
      name: 'onSuggestionClick',
      event: { suggestion },
    });
    deliver({ text: suggestion.label });
  }

  function handleSwitchChange(key, checked) {
    setSwitchState((prev) => ({ ...prev, [key]: checked }));
    methods.triggerEvent({
      name: 'onSwitchChange',
      event: { key, checked },
    });
  }

  const agentSuggestions = useMemo(() => {
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
    if (!lastAssistant?.parts) return null;
    const suggestionPart = [...lastAssistant.parts]
      .reverse()
      .find((p) => p.type === 'data-suggestions');
    return suggestionPart?.data?.items ?? null;
  }, [messages]);

  const activeSuggestions = agentSuggestions ?? suggestions;
  // Hidden while a composer send awaits onBeforeSend as well as while a reply streams.
  const showSuggestions =
    !isEmpty && !isLoading && (activeSuggestions?.length ?? 0) > 0 && !isBusy && !sending;

  // A link in an answer was a plain anchor: a full browser navigation out of the
  // conversation, with no way for an app to do anything else with it. Default is only
  // prevented when the app actually handles onLinkClick — otherwise the link keeps
  // navigating, so wiring nothing changes nothing.
  //
  // Modified and non-primary clicks are never intercepted: open-in-new-tab is a
  // reasonable thing to do with a citation, and preventing it would be a regression.
  const interceptLinks = Boolean(events?.onLinkClick);

  // Stable identity: MessageBubble memoises its markdown component map on this, and the map
  // is rebuilt on every streaming chunk otherwise — remounting every link in the answer as
  // it streams.
  const handleLinkClick = useCallback(
    ({ href, text, domEvent }) => {
      if (
        !interceptLinks ||
        domEvent.defaultPrevented ||
        domEvent.button !== 0 ||
        domEvent.metaKey ||
        domEvent.ctrlKey ||
        domEvent.shiftKey ||
        domEvent.altKey
      ) {
        return;
      }
      // Prevented synchronously: Link checks defaultPrevented immediately after calling
      // this, and an external anchor's default fires before any async work could run.
      domEvent.preventDefault();
      methods.triggerEvent({ name: 'onLinkClick', event: { href, text } });
    },
    [interceptLinks, methods]
  );

  function handleFeedback({ messageId, rating }) {
    setFeedbackValues((prev) => ({ ...prev, [messageId]: rating }));
    const message = messages.find((msg) => msg.id === messageId);
    const messageContent =
      message?.parts
        ?.filter((part) => part.type === 'text')
        .map((part) => part.text)
        .join('') ?? '';
    methods.triggerEvent({
      name: 'onFeedback',
      event: { messageId, messageContent, rating },
    });
  }

  function handleRegenerate({ messageId }) {
    if (sendingRef.current) return;
    methods.triggerEvent({
      name: 'onRegenerate',
      event: { messageId, messages },
    });
    regenerateReply(messageId);
  }

  function handleEditMessage({ messageId, originalContent, newContent }) {
    if (sendingRef.current) return;
    methods.triggerEvent({
      name: 'onEditMessage',
      event: { messageId, originalContent, newContent, messages },
    });
    const messageIndex = messages.findIndex((m) => m.id === messageId);
    if (messageIndex >= 0) {
      setMessages((prev) => prev.slice(0, messageIndex));
      deliver({ text: newContent });
    }
  }

  function handleDelete({ messageId }) {
    const message = messages.find((m) => m.id === messageId);
    const textContent =
      message?.parts
        ?.filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('') ?? '';
    methods.triggerEvent({
      name: 'onDeleteMessage',
      event: { messageId, content: textContent, messages },
    });
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  }

  const chatContent = (
    <div
      id={blockId}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: display === 'drawer' ? '100%' : (properties.height ?? 'calc(100dvh - 170px)'),
        maxWidth: properties.maxWidth ?? 800,
        margin: '0 auto',
        width: '100%',
      }}
    >
      <div style={{ flex: 1, minHeight: 0, padding: '16px 0' }}>
        {isLoading ? (
          <div
            className="agent-chat-loading"
            style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: '0 16px' }}
          >
            <Skeleton active title={false} paragraph={{ rows: 2, width: ['60%', '40%'] }} />
            <Skeleton active title={false} paragraph={{ rows: 3, width: ['90%', '75%', '50%'] }} />
          </div>
        ) : isEmpty && !welcome?.tracks ? (
          <WelcomeScreen config={welcome} onPromptClick={handlePromptClick} />
        ) : (
          <MessageList
            ref={bubbleListRef}
            Icon={Icon}
            messages={messages}
            isStreaming={isBusy}
            config={messageDisplay}
            welcome={welcome}
            onWelcomePromptFill={handleWelcomePromptFill}
            addToolApprovalResponse={addToolApprovalResponse}
            onFeedback={handleFeedback}
            onLinkClick={handleLinkClick}
            Link={Link}
            feedbackValues={effectiveFeedbackValues}
            onRegenerate={handleRegenerate}
            onDelete={handleDelete}
            onEditMessage={handleEditMessage}
            translate={methods.translate}
          />
        )}
      </div>
      {showSuggestions && (
        <div style={{ padding: '0 16px 8px' }}>
          <Prompts
            items={activeSuggestions.map((s, i) => ({
              key: s.key ?? `suggestion-${i}`,
              label: s.label,
              description: s.description,
            }))}
            onItemClick={({ data }) => handleSuggestionClick(data)}
            wrap
          />
        </div>
      )}
      <div
        style={{
          padding: '8px 16px 24px',
          borderRadius: 12,
          outline: dragOver ? '2px dashed currentColor' : 'none',
          outlineOffset: -6,
          transition: 'outline-color 120ms',
        }}
        // Drag-in lands in the same intake as the picker and paste. Only
        // react to drags carrying files, so text selections dragged across
        // the composer are left to the textarea.
        onDragOver={
          attachmentsConfig?.enabled
            ? (e) => {
                if (!dragHasFiles(e)) return;
                e.preventDefault();
                if (!dragOver) setDragOver(true);
              }
            : undefined
        }
        onDragLeave={attachmentsConfig?.enabled ? () => setDragOver(false) : undefined}
        onDrop={
          attachmentsConfig?.enabled
            ? (e) => {
                if (!dragHasFiles(e)) return;
                e.preventDefault();
                setDragOver(false);
                addFiles(e.dataTransfer.files);
              }
            : undefined
        }
      >
        {attachmentsConfig?.enabled && attachedFiles.length > 0 && (
          <FileCard.List
            style={{ marginBottom: 4 }}
            items={attachedFiles.map((file, i) => {
              const cardType = getFileCardType(file.type);
              return {
                key: `${i}`,
                name: file.name,
                byte: file.size,
                type: cardType,
                icon: getFileCardIcon(file.type, file.name),
                src: cardType === 'image' ? URL.createObjectURL(file) : undefined,
              };
            })}
            removable
            onRemove={(item) => {
              setAttachedFiles((prev) => {
                const idx = prev.findIndex((f) => f.name === item.name && f.size === item.byte);
                return idx !== -1 ? prev.filter((_, j) => j !== idx) : prev;
              });
            }}
            overflow="wrap"
            size="small"
          />
        )}
        {attachmentsConfig?.enabled && (
          <input
            ref={fileInputRef}
            type="file"
            style={{ display: 'none' }}
            accept={attachmentsConfig.accept}
            multiple
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        )}
        <Sender
          ref={senderRef}
          value={inputValue}
          onChange={setInputValue}
          placeholder={sender?.placeholder ?? methods.translate('agent.sender.placeholder')}
          submitType={sender?.submitType ?? 'enter'}
          allowSpeech={sender?.allowSpeech ?? false}
          onSubmit={handleSend}
          // Clipboard paste (a screenshot, a copied file) attaches like the
          // paperclip does.
          onPasteFile={
            attachmentsConfig?.enabled ? (files) => addFiles(files, { pasted: true }) : undefined
          }
          // Not during the onBeforeSend wait: nothing is streaming, so onStop would be false.
          onCancel={isBusy ? handleStop : undefined}
          loading={isBusy || sending}
          disabled={isLoading}
          styles={sender?.styles}
          classNames={sender?.classNames}
          prefix={
            attachmentsConfig?.enabled ? (
              <Button
                type="text"
                icon={
                  <Icon
                    blockId={`${blockId}_attach_icon`}
                    properties={{ name: 'attach', title: '' }}
                  />
                }
                onClick={() => fileInputRef.current?.click()}
              />
            ) : undefined
          }
          header={
            sender?.header ? (
              <Sender.Header
                title={sender.header.title}
                closable={sender.header.closable ?? true}
                open={headerOpen}
                onOpenChange={setHeaderOpen}
              >
                {sender.header.content}
              </Sender.Header>
            ) : undefined
          }
          footer={
            switchConfigs.length > 0
              ? switchConfigs.map((sw) => (
                  <Sender.Switch
                    key={sw.key}
                    value={switchState[sw.key] ?? false}
                    onChange={(checked) => handleSwitchChange(sw.key, checked)}
                    icon={
                      sw.icon ? (
                        <Icon
                          blockId={`${blockId}_switch_${sw.key}_icon`}
                          events={{}}
                          properties={sw.icon}
                        />
                      ) : undefined
                    }
                  >
                    {sw.label}
                  </Sender.Switch>
                ))
              : undefined
          }
        />
      </div>
    </div>
  );

  if (display === 'drawer') {
    // The launcher was clicked while this implementation was still loading.
    return (
      <DrawerWrapper
        blockId={blockId}
        config={drawerConfig}
        defaultOpen={drawerOpenRequested === true}
        Icon={Icon}
      >
        {chatContent}
      </DrawerWrapper>
    );
  }

  return chatContent;
}

export default AgentChat;
