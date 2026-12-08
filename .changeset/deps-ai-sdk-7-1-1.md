---
'@lowdefy/ai-utils': patch
'@lowdefy/blocks-antd-x': patch
'@lowdefy/blocks-native': patch
'@lowdefy/connection-ai-gateway': patch
'@lowdefy/connection-anthropic': patch
'@lowdefy/connection-google': patch
'@lowdefy/connection-openai': patch
---

fix(deps): Update the AI SDK to ai 7.1.1

Updates `ai` to 7.1.1, `@ai-sdk/react` to 4.0.196, `@ai-sdk/mcp` to 2.0.110, `@ai-sdk/anthropic` to
4.0.115, `@ai-sdk/gateway` to 4.0.163, `@ai-sdk/google` to 4.0.133 and `@ai-sdk/openai` to 4.0.130.
The releases bound the memory used to validate chat messages sent by the client, stop CPU spikes
when streaming long arrays, fix resumed Anthropic streams that carry server tool results and
streamed Google function call arguments, and add new model ids. A failed tool call still shows the
user the same error message as before.
