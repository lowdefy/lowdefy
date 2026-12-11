---
'@lowdefy/blocks-antd-x': patch
'@lowdefy/blocks-native': patch
---

fix(blocks-antd-x, blocks-native): AgentChat fires `onMessageComplete` for a reply that arrives all at once

`onMessageComplete` fired only when the chat's status went from `streaming` to `ready`. Since `@ai-sdk/react` 4.0.196 batches its status updates into React renders, a reply whose stream arrives in one network chunk goes from `submitted` straight to `ready` and the block never sees `streaming`, so the event never fired. Apps that save the conversation or set its title on `onMessageComplete` lost that save for such replies, which happens with a fast or buffered response and with an endpoint stubbed in a test. This applies to both the web AgentChat and the React Native one.

The event now fires once for each finished request that received some of its reply's content, when the status goes from `submitted` or `streaming` to `ready`. It carries the message the request wrote, with `finishReason`, `isAbort` and `isDisconnect` as before. A send stopped before any of the reply's content arrives fires nothing, as before. That includes a send stopped after the server has only opened the stream, such as the send after a tool approval while the approved tool or the model is still working. A failed reply and a conversation switch also fire nothing, and the reply stopped by a switch is never reported for the conversation switched to.
