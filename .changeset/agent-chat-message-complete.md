---
'@lowdefy/blocks-antd-x': patch
---

fix(blocks-antd-x): AgentChat fires `onMessageComplete` for a reply that arrives all at once

`onMessageComplete` fired only when the chat's status went from `streaming` to `ready`. Since `@ai-sdk/react` 4.0.196 batches its status updates into React renders, a reply whose stream arrives in one network chunk goes from `submitted` straight to `ready` and the block never sees `streaming`, so the event never fired. Apps that save the conversation or set its title on `onMessageComplete` lost that save for such replies, which happens with a fast or buffered response and with an endpoint stubbed in a test.

The event now fires once for each finished request that received some of its reply, when the status goes from `submitted` or `streaming` to `ready`. It carries the message the request wrote, with `finishReason`, `isAbort` and `isDisconnect` as before. A send stopped before any reply arrives (including the send after a tool approval, which continues the reply that asked for it), a failed reply and a conversation switch fire nothing, as before.
