---
'@lowdefy/api': patch
'@lowdefy/ai-utils': patch
'@lowdefy/connection-ai-gateway': patch
'@lowdefy/connection-anthropic': patch
'@lowdefy/connection-google': patch
'@lowdefy/connection-openai': patch
---

fix(api): Agents and sub-agents evaluate their properties for each chat, not once per server

An agent's properties are evaluated when a chat starts, so `instructions` can read the caller through `_user`, `_payload` (such as `sharedState` or `urlQuery`) or a `_nunjucks` template built from them. The evaluated properties were written back onto the agent config the server caches and shares between requests, so the first chat on a server process fixed those values for every later chat on it: a later user got an agent whose instructions held the first user's name, company or page state. An agent's MCP connections were affected the same way, so an MCP header or URL built from `_user` kept the first caller's value, and so were sub-agents' MCP connections. The values only reset when the server process restarted.

Each chat and each `CallAgent` step now evaluates the agent's properties and MCP connections for its own caller, and the cached config stays as the build wrote it.

Sub-agents are now loaded the same way. Before, a sub-agent's properties were never evaluated, so `instructions: { _nunjucks: … }` reached the model as an object and `model: { _secret: … }` failed, and provider settings such as `thinking`, `effort`, `reasoningEffort`, `thinkingConfig` and the AI Gateway routing options were ignored. A sub-agent now gets its properties evaluated for the same caller as the agent it serves, and its provider settings mapped into `providerOptions`. The Anthropic, OpenAI, Google and AI Gateway agent types do this mapping in a new `prepareProperties` function the API runs for every agent, and no longer write `providerOptions` onto the properties they are given.

A sub-agent's MCP clients also stay open for the whole chat and close with the agent's own. Before, they were closed after the first call to the sub-agent, so a second call in the same chat ran with closed clients, and they were never closed when the model did not call the sub-agent. When a chat fails while its tools are being set up, for example because the caller is not authorized for a sub-agent, the MCP clients it had already opened are now closed. Before, they stayed open, so each such chat left an MCP connection or stdio process behind.
