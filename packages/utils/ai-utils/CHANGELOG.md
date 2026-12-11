# @lowdefy/ai-utils

## 8.1.1

### Patch Changes

- Updated dependencies [b59a737]
  - @lowdefy/node-utils@8.1.1
  - @lowdefy/errors@8.1.1
  - @lowdefy/helpers@8.1.1

## 8.1.0

### Patch Changes

- @lowdefy/errors@8.1.0
  - @lowdefy/helpers@8.1.0
  - @lowdefy/node-utils@8.1.0

## 8.0.0

### Patch Changes

- 5b799a4: fix(api): Agents and sub-agents evaluate their properties for each chat, not once per server

  An agent's properties are evaluated when a chat starts, so `instructions` can read the caller through `_user`, `_payload` (such as `sharedState` or `urlQuery`) or a `_nunjucks` template built from them. The evaluated properties were written back onto the agent config the server caches and shares between requests, so the first chat on a server process fixed those values for every later chat on it: a later user got an agent whose instructions held the first user's name, company or page state. An agent's MCP connections were affected the same way, so an MCP header or URL built from `_user` kept the first caller's value, and so were sub-agents' MCP connections. The values only reset when the server process restarted.

  Each chat and each `CallAgent` step now evaluates the agent's properties and MCP connections for its own caller, and the cached config stays as the build wrote it.

  Sub-agents are now loaded the same way. Before, a sub-agent's properties were never evaluated, so `instructions: { _nunjucks: … }` reached the model as an object and `model: { _secret: … }` failed, and provider settings such as `thinking`, `effort`, `reasoningEffort`, `thinkingConfig` and the AI Gateway routing options were ignored. A sub-agent now gets its properties evaluated for the same caller as the agent it serves, and its provider settings mapped into `providerOptions`. The Anthropic, OpenAI, Google and AI Gateway agent types do this mapping in a new `prepareProperties` function the API runs for every agent, and no longer write `providerOptions` onto the properties they are given.

  A sub-agent's MCP clients also stay open for the whole chat and close with the agent's own. Before, they were closed after the first call to the sub-agent, so a second call in the same chat ran with closed clients, and they were never closed when the model did not call the sub-agent. When a chat fails while its tools are being set up, for example because the caller is not authorized for a sub-agent, the MCP clients it had already opened are now closed. Before, they stayed open, so each such chat left an MCP connection or stdio process behind.

- 4b9ca6f: fix(ai-utils): Show an error when an agent's timeout stops a chat turn

  When an agent's own `timeout` (`totalMs`, `stepMs`, `chunkMs` or a number) stopped a chat turn, the reply stopped mid-sentence and looked complete: the AI SDK ends a timed-out stream cleanly, so no error reached the chat, nothing was logged, and the `onFinish` hooks got the cut-off reply with `isAborted: false` and `finishReason: 'stop'`. An app that saves answers in `onFinish` stored the fragment as a real answer.

  The chat now ends with an error saying the answer took too long (translation key `agent.runtime.timedOut`), which fires `AgentChat`'s `onError`, and the server logs the stop with the agent and conversation ids and the step count. The `onFinish` payload carries `isAborted: true`, the new `abortReason` (`timeout`, or `client` when the caller's request stopped the turn) and a `finishReason` of `error` for a timeout and `other` for a client stop. A chat turn still runs to its end when its client goes away, so it reports only `timeout`, and a client that goes away is shown no error.

- f86a795: fix(deps): Update the AI SDK to ai 7.0.169

  Updates `ai` to 7.0.169, `@ai-sdk/react` to 4.0.173, `@ai-sdk/mcp` to 2.0.96, `@ai-sdk/anthropic` to 4.0.102, `@ai-sdk/gateway` to 4.0.142, `@ai-sdk/google` to 4.0.117 and `@ai-sdk/openai` to 4.0.114. The releases fix tool approvals that could run a tool twice, chat stream resumption and cancellation when a client disconnects, streamed Google text and tool-call ordering, OpenAI refusals that came back as empty text, and keep credentials out of telemetry. They add new model ids, including Claude Sonnet 5.5, Haiku 5.5 and Fable 5.2. The AI SDK now reads an array passed as a decision's state as a list of state parts, so a `Decide` request on the evaluation backend with an array `state` now sends it as one JSON value, as before. Lowdefy moves off the AI SDK names it deprecated (`experimental_evaluate`, `evaluationModel` and `Experimental_StdioMCPTransport`).

- 886d2d4: fix(deps): Update the AI SDK to ai 7.1.1

  Updates `ai` to 7.1.1, `@ai-sdk/react` to 4.0.196, `@ai-sdk/mcp` to 2.0.110, `@ai-sdk/anthropic` to
  4.0.115, `@ai-sdk/gateway` to 4.0.163, `@ai-sdk/google` to 4.0.133 and `@ai-sdk/openai` to 4.0.130.
  The releases bound the memory used to validate chat messages sent by the client, stop CPU spikes
  when streaming long arrays, fix resumed Anthropic streams that carry server tool results and
  streamed Google function call arguments, and add new model ids. A failed tool call still shows the
  user the same error message as before.

- 059275f: fix(deps): Update glob to 14.0.4 in @lowdefy/ai-utils

  The file system tools an AI agent can use to list and search files now use glob 14 and minimatch 11. This fixes two security advisories: a glob pattern from the model can no longer slow the server down with catastrophic backtracking, and a cancelled search stops reading directories instead of carrying on after its timeout. Matching follows minimatch 11, which is closer to Bash in some edge cases.

- 886d2d4: fix(deps): Update undici to 8.14.1

  Updates `undici`, which downloads files for AI file inputs and `AwsS3PutObject` copies from a URL
  while refusing private addresses, from 8.12.4 to 8.14.1, a security release.

- 4b8ec78: fix(deps): Update undici to 8.12.4

  Updates `undici`, which downloads files for AI file inputs and `AwsS3PutObject` copies from a URL
  while refusing private addresses, from 7.30.1 to 8.12.4, which includes two security releases.
  undici 8 offers HTTP/2 by default; these downloads stay on HTTP/1.1 as before.

- 87fc649: chore(deps): Security improvements for the server, build and CLI dependencies

  Updates dependencies to releases that carry security improvements:

  - `hono` 4.13.14 to 4.13.23 and `@hono/node-server` 2.1.3 to 2.1.11 in the production, dev and e2e servers.
  - `tar` 7.5.21 to 8.1.2 in the build and the CLI. Version 8 has a new API, so GitHub module tarballs (`extractTarball`) and server tarballs from npm (`fetchNpmTarball`) are now unpacked with `extract()`. The CLI still unpacks in strict mode, and both extract the same files as before.
  - `glob` 14.0.5 to 14.0.6 in `@lowdefy/ai-utils`.
  - `next` 15.5.28 to 15.5.29 for the website.

- Updated dependencies [4b9ca6f]
- Updated dependencies [3009eb0]
- Updated dependencies [492c97c]
- Updated dependencies [93b8cc6]
- Updated dependencies [e8c75a6]
- Updated dependencies [9049b80]
- Updated dependencies [4165ff3]
- Updated dependencies [dd25e5e]
- Updated dependencies [886d2d4]
- Updated dependencies [4b8ec78]
- Updated dependencies [2c3c99f]
- Updated dependencies [8a32878]
- Updated dependencies [48cfb8b]
- Updated dependencies [b2393dc]
- Updated dependencies [30be5db]
- Updated dependencies [d4149d8]
- Updated dependencies [0123e77]
- Updated dependencies [e65b7c7]
- Updated dependencies [57d06b3]
- Updated dependencies [dbe199f]
- Updated dependencies [0071735]
- Updated dependencies [4906432]
- Updated dependencies [b1281ee]
- Updated dependencies [fef2b50]
- Updated dependencies [386242c]
- Updated dependencies [e101c64]
- Updated dependencies [d897b71]
- Updated dependencies [0541574]
- Updated dependencies [a532a2a]
- Updated dependencies [c33b4d3]
- Updated dependencies [787fbde]
- Updated dependencies [c5cf510]
- Updated dependencies [2c00198]
- Updated dependencies [2788345]
- Updated dependencies [42c44d0]
  - @lowdefy/helpers@8.0.0
  - @lowdefy/node-utils@8.0.0
  - @lowdefy/errors@8.0.0

## 7.4.0

### Minor Changes

- 3c88693: feat(ai-utils): Agent titles come from the first exchange and use the agent's gateway options

  An agent with `generateTitle: true` made its title call without the agent's `providerOptions`. An agent set to zero data retention and pinned to one provider through the AI Gateway still sent the user's first message to the gateway on default routing and retention for the title. The title call now carries the agent's `providerOptions`, so AI Gateway routing and retention (zero data retention, `only`, `order`), OpenAI's `store` and Gemini's `safetySettings` apply to it. Thinking and reasoning settings are taken off and the call asks for no reasoning (`reasoning: 'none'`), with a 1,024-token cap for models that can't turn reasoning off. The title call also takes the agent's `timeout`, keeping its total and step limits, since a non-streaming call can't use a chunk limit.

  The title is also generated from the first exchange, the user's first message and the first 1,200 characters of the assistant's first reply, instead of the first message alone. When a chat offers suggested prompts, many conversations open with the same question and all got the same title; the reply is where the subject is. The title is generated once the first reply is complete, alongside any `onFinish` hooks and before the response stream closes, so the `data-chat-title` part, and the AgentChat block's `onTitleGenerated` event, now arrive after the reply instead of alongside it. A first reply that waits on a tool approval or a client tool is titled when it completes, and a failed turn is no longer titled; its retry is.

### Patch Changes

- 51fddb9: fix(deps): Update glob to 14 so agent file tools refuse patterns that exhaust the server

  An agent with `fileSystem` access passes the model's glob pattern to `glob`. glob 13 used
  minimatch 10, where a pattern of about 200 characters such as `x/**/../a/**/../a/…/b` takes
  minutes and gigabytes of memory to expand (GHSA-g3hv-75wg-m249) and can crash the server. glob 14
  uses minimatch 11, which refuses such a pattern straight away, so the tool call fails instead.

- Updated dependencies [098fcfb]
  - @lowdefy/node-utils@7.4.0
  - @lowdefy/errors@7.4.0
  - @lowdefy/helpers@7.4.0

## 7.3.0

### Patch Changes

- @lowdefy/errors@7.3.0
- @lowdefy/helpers@7.3.0
- @lowdefy/node-utils@7.3.0

## 7.2.0

### Patch Changes

- ff71016: fix(ai-utils, api): Agent and endpoint logs leave chat text out

  Agent and endpoint logs no longer write chat text, prompts, tool inputs or tool outputs. An agent error is logged as a summary: its name, code, status code and message (cut to 500 characters), the same for up to three causes, and the agent id and conversation id. The message of an AI SDK error is left out, apart from an `APICallError`'s, since errors such as `TypeValidationError` embed the conversation or a tool's input. A failed stream also logs its step count, and a debug line keeps the stack frames without the message. A mid-stream error, which the AI SDK used to write to the console whole, is logged the same way. A `CallAgent` step that fails on an AI SDK error throws a copy with only that summary's name, code and safe message, so the routine's error log cannot write the prompt. The `debug_endpoint` log names an API call by its ids and no longer writes its payload, so an agent chat's save-thread call no longer writes the whole thread there. Routine step debug logs no longer write the values they evaluate: `:set_state` logs the keys it sets, `:if`, `:switch` and `:while` log whether the condition held, `:for` and `:parallel_for` log the item count and index, and `:return`, a request step's result and a called endpoint's response are left out. A `CallAgent` prompt that is not a string is named by its type in the error, as are dynamic page contents that are not an array of blocks. A failed request step still logs its evaluated properties as the error's `received`, as every failed request does.

- 7c85b4b: fix(api, errors, server): A failed request no longer logs its inputs

  A failed request, on a page or as an endpoint routine step, no longer writes the request's evaluated properties or the connection's error to the logs. The request properties were attached to the error as `received`, which the error log wrote at every log level, so a step that saved an agent chat's thread logged the whole thread when it failed. The connection's error, which can hold the document it rejected, is now carried as a summary: its name, code, status code and message cut to 500 characters, with the same for up to three causes. The error log also names the step by `endpointId`, `stepId` (a page request's id) and `connectionId`. In dev, the dev tools still show the connection's full error; the dev terminal shows the summary. A request type's `meta.credentialProperties` no longer has an effect, since no request property is kept. `errorSummaryForLog`, the error summary agent logs already used, moves to `@lowdefy/errors`.

- a461f7c: fix(deps): Update dependencies for security advisories

  - vite 8.0.16 -> 8.1.6: the dev server no longer serves files outside `server.fs.allow` when a project path matches a system path, and launch-editor's command handling is fixed.
  - @modelcontextprotocol/sdk 1.31.0 -> 1.32.2: bounds request validation memory, ties experimental tasks to their session, checks a bearer token's audience and stops forwarding headers on cross-origin redirects.
  - hono 4.13.7 -> 4.13.14: `serveStatic` no longer decodes the path a second time, which let a request bypass middleware.
  - dompurify 3.4.16 -> 3.4.17: fixes three sanitizer bypasses, one critical.
  - markdown-it 14.3.1 -> 14.3.3, nodemailer 10.0.13 -> 10.1.7 and undici 7.30.0 -> 7.30.1.

- Updated dependencies [afeec0b]
- Updated dependencies [df6fa3c]
- Updated dependencies [7e24234]
- Updated dependencies [31d7de8]
- Updated dependencies [dd5c2b1]
- Updated dependencies [61ae799]
- Updated dependencies [f0209f6]
- Updated dependencies [7c85b4b]
- Updated dependencies [3cd6d62]
- Updated dependencies [a461f7c]
- Updated dependencies [7aec569]
- Updated dependencies [b1d42ca]
  - @lowdefy/node-utils@7.2.0
  - @lowdefy/errors@7.2.0
  - @lowdefy/helpers@7.2.0

## 7.1.0

### Patch Changes

- @lowdefy/errors@7.1.0
- @lowdefy/helpers@7.1.0
- @lowdefy/node-utils@7.1.0

## 7.0.0

### Major Changes

- d216f8b: **Behaviour change:** `GenerateText` and `GenerateObject` no longer accept a `system` role message in `messages` unless the request sets `allowSystemInMessages: true`.

  A system message instructs the model as the app itself, so a message list built from user input (`_payload`, `_state`) could carry a system turn that the model would treat as the app's own instructions. Requests opt in explicitly, and one without the opt-in fails with an error naming the property.

  To migrate: put the system prompt in the `system` property. If the system message is written in your own config, add `allowSystemInMessages: true` to the request. Never set it for messages that come from a user.

### Minor Changes

- cf25c09: feat(api): `CallAgent` routine steps take `files` beside their prompt

  A `CallAgent` step can now hand the model images and documents: `files: [{ url, mediaType }]` sends the prompt and one part per file as a single user message, an image part for `image/*` and a document part otherwise. The link goes to the provider as a URL, which a provider that takes that media type as a link fetches itself; otherwise the server downloads the file first, within the agent's `fileDownload` limits. Pass a presigned link to a private file. A `files` that is not an array, or an entry without a `url` and a `mediaType`, fails the step with a `ConfigError`. Without `files` a step runs as before.

- 08d8938: feat(api): Tool endpoints read the files attached in an agent chat with `_agent: files`

  An `AgentChat` file uploaded through `uploadPolicyRequestId` now keeps its storage key on its message part, as `providerMetadata: { lowdefy: { key } }`, so saved conversations and `onFinish` hooks hold it beside the signed link. `_agent: files` gives a tool endpoint, and the endpoints it calls with `CallApi`, the files of every message the chat request carried, as `[{ key, filename, mediaType }]`; it is `[]` under a `CallAgent` step. The model gets a line naming each file before it (`Attached file: screenshot.png`), so it can pass the name to a tool, and the storage key is not sent to the model. The saved messages are unchanged. The files come from the person's own chat request, so a tool should look a file up by name in `_agent: files` and check that the key is one the caller may read before reading it.

- df62144: feat(ai-utils): Agents bound the files the server downloads with `fileDownload`

  When the model does not take a file as a link for its media type (a CSV or text file on most providers, most files on Google), the server downloads the file and sends its content. That download is now bounded: the agent property `fileDownload: { maxBytes, timeout }` caps it at 20 MB and 30 seconds by default, and a larger or slower file fails the turn. Only an `https:` link to a public address is downloaded, with the address checked after DNS resolution and on every redirect. A failed download names the file's host, never its link, so a signed link does not reach the server log.

- f7fa621: feat(agent): agent calls carry the page's path parameters

  `AgentChat` sends the page's `pathParams` with each call next to `urlQuery`, the agent route accepts them, and the page-context option adds a `pathParams` line to the agent's instructions when the page has any. A record id moved from the query into the page path is still known to the agent. Links in agent messages are resolved to their page and path values through the engine's path memory.

- 099d412: AgentChat: send `sharedState` as read-only context

  - **`sharedStateReadOnly: boolean`** (default `false`). When `true`, the block still sends `sharedState` with each turn (to `_payload`, and to the agent's context block with `pageContext: true`), but the server does not register the `update-page-state` tool, so the model is never offered a write to page state. Use it to give an agent context such as the current time or the record on screen when some of those values are also bound to inputs the agent should not change. Without it, an app that wanted context but no writes had to list every other tool in the agent's `activeTools`.

- 4cb7ad9: feat(ai-utils): GenerateText and GenerateObject bound the files the server downloads with `fileDownload`

  A file in a `GenerateText` or `GenerateObject` request's `messages` that the model does not take as a link (a CSV or text file on most providers, most files on Google) is downloaded by the server within the same limits agents have: the request property `fileDownload: { maxBytes, timeout }` caps it at 20 MB and 30 seconds by default, only an `https:` link to a public address is downloaded, with the address checked on every redirect, and a failed download names the file's host, never its link. Download errors no longer start with "Agent", since requests share them.

- 07a67b5: AI requests take `maxOutputTokens` and `timeout`, and a closed request cancels its model call.

  - `GenerateText`, `GenerateObject` and `Decide` take `timeout`: the milliseconds a model call may take, retries included, before it is cancelled. `Decide` also takes `maxOutputTokens`.
  - The `Anthropic`, `OpenAI`, `Google` and `AIGateway` connections take `maxOutputTokens` and `timeout` as defaults for every request and agent on the connection that does not set its own.
  - Request resolvers receive `signal`, which aborts when the request that started the work closes: when the server's request timeout (`config.requestTimeout`) answers first, or, on the Node server, when the client disconnects. The AI requests pass it to the model call, so a call that nobody is waiting for stops instead of running, and billing, to its end. A call stopped by the request timeout fails with a `ServiceError`. A call stopped because the client left fails with a `UserError`, which is logged as a warning.
  - Work that outlives its request is not cancelled with it: endpoints with `async: true`, detached runs, and agent chat turns, which still run to their end so `onFinish` hooks save the conversation. A `CallAgent` step is cancelled with the routine that runs it.

  A synchronous routine that kept running after its request timed out now has its AI calls cancelled at the timeout. Use `async: true` for work that takes longer than `config.requestTimeout`.

- ac9db75: feat(ai): Move the AI plugins to AI SDK 7

  `ai` 7.0.116 with `@ai-sdk/gateway` 4, `@ai-sdk/anthropic` 4, `@ai-sdk/google` 4, `@ai-sdk/openai` 4,
  `@ai-sdk/react` 4 and `@ai-sdk/mcp` 2. Lowdefy's own config is unchanged: `GenerateText` and
  `GenerateObject` still take `system` (passed to the model as the SDK's `instructions`), and
  agent hooks keep their names — `onStart`, `onStepStart`, `onToolCallStart`, `onToolCallFinish`,
  `onStepFinish` and `onFinish`.

  - Tools marked `confirm: true` ask for approval through the agent's `toolApproval` setting rather than
    a per-tool flag; approvals in `AgentChat` work as before.
  - `reasoningText` and `providerMetadata` in a `GenerateText` / `GenerateObject` response come from
    the final step, as before.
  - The event payloads of the `onToolCallStart`, `onToolCallFinish`, `onStart`, `onStepStart` and
    `onStepFinish` hooks follow AI SDK 7's event shapes.

- 1766343: feat: Typed decisions outside a request, and dev errors that know which browser caused them

  `@lowdefy/ai-utils` exports `decide({ model, backend, state, questions, options })`, the typed-decision call behind the `Decide` request, for code that holds a model but has no connection or request. It returns the answers, the token usage and the provider metadata, which on the AI Gateway carries the call's cost.

  In the development server, browser and server errors now record which browser context caused them. Errors caused by the dev server's own headless browser during a journey run stay out of the build status and the agent event stream. Tabs that the dev server's own browser opens are still counted, but the agent tools that read state from a live tab no longer pick them over your own tab.

- 460fdaa: feat(ai): New `Decide` request for typed AI decisions

  `Decide` asks typed questions about a state — pick one of these options (`choice` + `options`),
  is this true (`yesno`), where does this sit on a scale (`score` + `levels`) — and returns each
  answer in its declared shape with a confidence, so a routine can branch on
  `_step: triage.team.choice` and send a low-confidence answer to a person.

  - On the `AIGateway` connection it asks an evaluation model by default, such as TypeSafe's Jev
    (`typesafe-ai/jev`): a probability for every option in one pass, billed on input tokens only.
  - On every AI connection, `backend: structured-output` asks any language model for the same answers
    as schema-checked structured output.
  - An answer outside its question's terms (an option or level the question does not have, a yes/no
    that is not a boolean, or no answer) comes back with every field `null`, confidence and
    probability included, so a review gate on confidence catches it.
  - A `choice` option can be a name or an object with a `description` (other keys are ignored), so
    one intents file can serve as both the `IntentInput` block's `intents` and the question's options.
  - The build checks a routine against the questions it declares: a branch that compares an answer
    with a name that is not one of its options, or a `_step` reference to a question or field the
    step does not have, is a build error instead of a branch that never matches. Questions whose
    `options` or `levels` are built by an operator are not checked.

  The docs gain an AI Gateway connection page.

### Patch Changes

- 6862032: fix(ai-utils): Agent endpoint tools with a top-level `oneOf`, `anyOf` or `allOf` in their payloadSchema work on Anthropic models

  Anthropic (directly, or through the AI Gateway, Bedrock or Vertex) and OpenAI refuse a tool whose input schema has `oneOf`, `anyOf` or `allOf` at the top level, and fail the whole request, so every turn of such an agent failed. The model now gets the payloadSchema without the top-level combinator, with the constraint as a line at the head of the tool's description (`Input constraint: Provide parameters for exactly one of: (title, body) or (id).`) and with any properties defined only inside the branches. The endpoint still validates each call against its full payloadSchema, so a payload that breaks the constraint comes back to the model as an error to correct.

- b226c43: fix: Classify expected outcomes and faults consistently across the v7 runtime and build.

  A sign-in the auth server rejects - a wrong password, an expired or already-used link, a stale
  OAuth authorization query - was reported as an `ActionError`: logged in the browser, posted to
  `/api/client-error`, and logged again on the server at error level against the action's config
  location, while BetterAuth itself logged every 4xx as `ERROR [Better Auth]`. These are expected
  outcomes of user interaction, not app faults. Auth client methods now throw a `UserError` for a
  4xx (with `metaData.code` / `metaData.status` for `catch` actions to branch on), and the server
  owns BetterAuth's API-error logging so a rejected attempt is one warn line.

  The same rule was applied across the code new in v7:

  - New `AuthorizationError` (403): an authenticated caller refused by a request, endpoint, agent,
    websocket or auth-step gate is one warn line and a 403, not a `ConfigError` logged at error
    level with a 500 and a Sentry event. The agent and websocket gates now also return 401 to an
    unauthenticated caller. All three servers handle `AuthenticationError`,
    `TwoFactorEnrolmentRequiredError` and `AuthorizationError` the same way; `server` no longer
    reports each fault to Sentry twice.
  - A wrong HTTP method on an API route is a 405, not an error-level log and a 500.
  - Routine `:throw`, schema validation failures and a nested `CallApi` that ended in `:throw` are
    `UserError`s logged at warn, not error.
  - Config faults that were plain `Error`s are `ConfigError`s (unconfigured auth, mock user without
    auth, missing `auth.email`, unknown block type, ambiguous link targets, strategy secrets,
    tenant-wall refusals, storage post-policy fields, `_organization` / `_build.authConfig`
    misuse); invariant violations are `LowdefyInternalError`s (write-phase artifact checks, invalid
    routine, auth adapter contract); upstream failures are `ServiceError`s (websocket transport,
    JWKS fetch, BetterAuth 5xx, tenant preflight probes, SMTP only when the network failed).
    `ServiceError.isServiceError` also recognises AWS SDK `$metadata.httpStatusCode` and numeric
    5xx codes.
  - Build: agents, MCP endpoints, notifications, websockets, `CallAgent` / `RenderNotification`
    step references and organization client-action references collect every error instead of
    stopping at the first; `websocket-refs`, `dynamic-endpoint-refs`, `callapi-refs`,
    `callapi-internal-refs` and `icons` are valid `~ignoreBuildChecks` slugs; a plugin module that
    resolves but fails to load is reported instead of surfacing later as an unknown type (a plugin
    without an optional subpath such as `schemas` is not a failure); the deprecated
    `public/styles.less` check runs as a validation step rather than failing the write phase.
  - Errors revived from the wire keep their class for the auth gate errors, and the dev client
    revives serialized Lowdefy errors instead of flattening them to their message.

- aa6bb38: feat(api)!: A declared `payloadSchema` is now enforced on every caller.

  **Breaking:** a caller that sends a payload outside an endpoint's `payloadSchema` is now refused
  before the routine runs. Until now the schema was only advertised to MCP clients and agents, and
  nothing checked a payload against it. This is a major bump for `@lowdefy/api` and `@lowdefy/build`
  because apps whose callers relied on the schema not being checked will see those calls fail.

  Every payload is validated on every call path, and a non-conforming one is refused. Who built
  the payload decides how the refusal is reported:

  - **An outside caller's payload** is the caller's mistake, a `UserError` logged at warn level and
    never captured to Sentry. REST (`POST /api/endpoints/<endpointId>` without naming a page)
    answers `400` with `{ name: 'UserError', message }`; MCP `tools/call` answers `isError: true`
    carrying the message, and agent tool calls get it as a tool error, so the model can retry.
  - **A payload the app's own config built** (a page's `CallAPI`, a nested or detached `CallApi`
    step, a Dynamic block's endpoint, an auth or agent hook, a scheduled run's `schedule.payload`)
    breaks the endpoint's own contract, so the refusal is a `ConfigError`, logged as a server error
    with its config location. A page's `CallAPI` fails with `_error.name: ConfigError` (outside
    development with the generic server error message), a nested `CallApi` reaches the routine's
    `:catch` as a `ConfigError`, and a detached target or scheduled run fails its run.

  The message names the endpoint, the failing location and what would be accepted, e.g.

  - `Payload for endpoint "create_order" does not match its payloadSchema at /quantity: must be number.`
  - `... at /status: must be equal to one of the allowed values (draft, placed).`
  - `... at (root): must NOT have additional properties (colour).`
  - `... at /slug: must match pattern "^[a-z0-9-]+$".`

  When a location fails both its `type` and one of `enum`, `pattern`, `required` or
  `additionalProperties`, that keyword is reported.

  There is no opt-out: the way to not validate is to not declare a `payloadSchema`. The build now fails
  when an endpoint declares both `webhook` and `payloadSchema`, since a webhook routine receives the
  `{ body, query, headers }` envelope rather than the schema's shape.

  `cleanBuildArtifact` (strips `~k`/`~r`/`~l` markers and unwraps `~arr`) moves into
  `@lowdefy/helpers`, replacing the private copies in `@lowdefy/api` and `@lowdefy/ai-utils`.

- Updated dependencies [14c4764]
- Updated dependencies [f7fa621]
- Updated dependencies [099d412]
- Updated dependencies [cad92af]
- Updated dependencies [4d08b55]
- Updated dependencies [6144814]
- Updated dependencies [db1a4d3]
- Updated dependencies [04077d9]
- Updated dependencies [d42f420]
- Updated dependencies [ebf95f8]
- Updated dependencies [24383b5]
- Updated dependencies [2595439]
- Updated dependencies [f9e483f]
- Updated dependencies [09717e8]
- Updated dependencies [2baefc1]
- Updated dependencies [662eaa9]
- Updated dependencies [bfc6a00]
- Updated dependencies [b226c43]
- Updated dependencies [c744e40]
- Updated dependencies [239a3a7]
- Updated dependencies [4cc0f36]
- Updated dependencies [ef64856]
- Updated dependencies [cb0acad]
- Updated dependencies [9a92898]
- Updated dependencies [0205b5a]
- Updated dependencies [316f5be]
- Updated dependencies [ba86509]
- Updated dependencies [f9d8520]
- Updated dependencies [e5b2f83]
- Updated dependencies [da76905]
- Updated dependencies [1766343]
- Updated dependencies [9ed1386]
- Updated dependencies [73c5e14]
- Updated dependencies [c3e0d79]
- Updated dependencies [959ec32]
- Updated dependencies [a34939d]
- Updated dependencies [e6302c6]
- Updated dependencies [aa6bb38]
- Updated dependencies [94fc9e0]
- Updated dependencies [81bd4f0]
- Updated dependencies [2755501]
- Updated dependencies [ae3541c]
- Updated dependencies [cac0798]
- Updated dependencies [9512788]
- Updated dependencies [99c9dac]
- Updated dependencies [7623c86]
- Updated dependencies [31911e7]
  - @lowdefy/node-utils@7.0.0
  - @lowdefy/helpers@7.0.0
  - @lowdefy/errors@7.0.0

## 6.1.0

### Patch Changes

- 6d6f8fa: Improved error handling: each reader of a server error now gets its own view of it.

  - **Users and app config see the author's message or one generic message.** A server error the app author did not write now reaches the browser as "Something went wrong.", with its `name`, `code`, `statusCode`, `configKey` and a `requestId`. Messages written with `:throw` or `:reject`, failed `ValidateSchema` steps, a plugin's `UserError`, and authentication refusals, are shown as before. This applies to the error toast, `_actions`, `_request_details`, websocket errors, MCP tool results and the AgentChat stream, the same way in development and production. An action whose error toast showed a connection's own message now shows the generic one.
    - The generic message is the built-in `server.genericError` i18n string. Override it per locale under `config.i18n.messages`, for example `server.genericError: 'Etwas ist schiefgelaufen.'`.
    - To show different text for one action, set `messages.error` on the action.
    - To show the real message, read it with the new `_error` operator in the endpoint's `:catch` and send it on, for example `:throw: { _error: message }`.
  - **The dev server shows the full error.** In `lowdefy dev`, the error bar, the browser console and the dev MCP tools show the full server error, with its config location, while app config sees the same generic error as in production. Different failures of the same action are now each shown, instead of only the first.
  - **The browser console prints the request id** under a server error, to find the matching server log line and Sentry event.
  - **Production logs and Sentry keep a fixed set of error fields.** Each logged error keeps its name, message, stack, `code`, `statusCode` and cause, plus Lowdefy's own fields (`configKey`, `source`, `received`, ...) on Lowdefy errors. Fields a library attaches, such as an HTTP client's request config and response, are no longer logged. Values of the app's secrets (`LOWDEFY_SECRET_*`, `CRON_SECRET`, `AUTH_SECRET`) are replaced with `[REDACTED]` in production log lines and Sentry events, and credential-named keys in `received` are masked. Sentry events now carry the error's fields under `extra.error` and a `requestId` tag, and no longer attach incoming request bodies.
  - **An AxiosHttp request that gets a 5xx response now fails with a `ServiceError`**, where it used to fail with a `RequestError`. AxiosHttp now sets `statusCode` on its error, and a 5xx status marks an error as a service failure, like a network error or timeout. Config that checks `name` for `RequestError` on these failures, for example `_eq: [{ _error: name }, 'RequestError']`, should also accept `ServiceError`, or check `statusCode` instead. The server log event for these failures is now `service_error`.

- Updated dependencies [6d6f8fa]
- Updated dependencies [6d6f8fa]
  - @lowdefy/helpers@6.1.0
  - @lowdefy/errors@6.1.0

## 6.0.0

### Minor Changes

- b496a77: feat: AI in API routines — one-shot LLM requests and CallAgent steps

  **One-shot LLM request types (`@lowdefy/connection-anthropic`, `@lowdefy/connection-openai`, `@lowdefy/connection-google`, `@lowdefy/connection-ai-gateway`)**

  All AI provider connections now provide `GenerateText` and `GenerateObject` request types — single model calls usable as API routine steps and page requests. The type names are shared across providers, so switching providers only means changing the `connectionId`.

  - `GenerateText` generates text from a prompt and returns `{ text, reasoningText, finishReason, usage }`.
  - `GenerateObject` generates structured data matching a JSON Schema and returns `{ object, finishReason, usage }` — ideal for classify, extract, and routing decisions inside routines.

  ```yaml
  routine:
    - id: classify
      type: GenerateObject
      connectionId: claude
      properties:
        model: claude-haiku-4-5
        prompt:
          _payload: ticket_text
        schema:
          type: object
          properties:
            category: { type: string }
  ```

  **CallAgent routine step (`@lowdefy/api`, `@lowdefy/build`, `@lowdefy/ai-utils`)**

  API endpoint routines can now run an agent to completion with the new `CallAgent` step. The agent runs headlessly — no chat UI, no streaming — looping through its tools until done, and stores `{ text, finishReason, usage, toolCalls, toolResults }` in `_step`.

  ```yaml
  routine:
    - id: research
      type: CallAgent
      properties:
        agentId: research_agent
        prompt: Summarize yesterday's signups and flag anomalies.
  ```

  - Tools marked `confirm: true` auto-execute in headless runs (the build emits a warning — there is no client to approve them).
  - Agent server hooks still fire; `onFinish` `dataParts` are ignored since there is no stream.
  - Agent tool and hook endpoint calls now count toward the endpoint call depth cap of 10, so recursive agent/endpoint configurations terminate with an error.
  - The build validates that a static `agentId` on a `CallAgent` step references an existing agent.

### Patch Changes

- 11662bc: fix(ai): a failed agent turn no longer poisons the conversation. The chat client pushes the assistant message on the stream's `start` chunk, so a request that failed after that left an assistant message with no parts in the history; every later send then failed UIMessage validation, and the error toast dumped the whole conversation as JSON. AgentChat now drops empty assistant shells on error, the agent handler ignores empty messages and redacts validation errors, and a validation failure is logged like any other stream fault.
- 8396857: fix(ai-utils): Give the assistant message an id so persisted transcripts render correctly.

  `handleAgentChat` passed no `generateMessageId` to the AI SDK, so the assistant message delivered to
  the stream-level `onFinish` arrived with an empty id. An `onFinish` hook that saves the conversation
  therefore stored every assistant message under the same id, and reloading that conversation collapsed
  the transcript: `AgentChat` keys its bubbles by message id and looks each bubble's parts up by that id,
  so every assistant bubble rendered the last reply. User messages were unaffected, and a live turn
  looked correct because the client generates its own id while streaming — the damage only appeared once
  the conversation was reopened. Both stream paths (with and without `prune`) now pass the SDK's
  `generateId`.

- Updated dependencies [37c8c14]
- Updated dependencies [6446ae6]
- Updated dependencies [c9bea1c]
  - @lowdefy/errors@6.0.0
  - @lowdefy/helpers@6.0.0

## 5.6.0

### Patch Changes

- 3ead269: feat(helpers): Reject prototype-pollution key names in dot paths and key maps.

  `__proto__`, `constructor`, `prototype`, `__defineGetter__`, `__defineSetter__`,
  `__lookupGetter__` and `__lookupSetter__` are no longer accepted as path segments or as keys
  in maps built from user-supplied values.

  Previously these names were silently _filtered_ on write, which was worse than rejecting
  them: `SetState: { 'a.__proto__.b': 1 }` quietly wrote to `a.b` instead — a different
  location than the one you asked for. Reads could also walk up the prototype chain.

  What you will see now:

  - `:set_state` and the `SetState` action raise a config error naming the offending key and
    pointing at the line in your YAML.
  - Data-reading operators (`_state`, `_get`, `_user`, `_payload`, ...) return their default
    instead of a value.
  - A module entry id, an agent or endpoint id, or a `LOWDEFY_SECRET_*` environment variable
    using one of these names now fails at build or boot with a message naming it, instead of
    silently vanishing.

  Apps that do not use these names are unaffected. If you have a form field, state key, or API
  response property named `constructor`, rename it.

  Deep merges of configuration are hardened the same way, but skip reserved keys rather than
  raising — a reserved name arriving inside a merged _value_ is dropped so a single poisoned
  field can't abort an otherwise valid merge.

  `@lowdefy/helpers` also now exports `isReserved(key)`, so plugin and connection authors can
  test a key against this policy directly instead of catching a `ReservedKeyError`.

- Updated dependencies [3ead269]
- Updated dependencies [79bbd84]
- Updated dependencies [824f4be]
- Updated dependencies [824f4be]
- Updated dependencies [3ead269]
- Updated dependencies [1a6223f]
- Updated dependencies [3ead269]
  - @lowdefy/helpers@5.6.0
  - @lowdefy/errors@5.6.0

## 5.5.1

### Patch Changes

- @lowdefy/errors@5.5.1
- @lowdefy/helpers@5.5.1

## 5.5.0

### Patch Changes

- @lowdefy/errors@5.5.0
- @lowdefy/helpers@5.5.0

## 5.4.0

### Minor Changes

- ff7ed66: feat(agents): persist full conversations, auto-mint conversation ids, and generate titles.

  - **onFinish messages (fix):** the agent `onFinish` hook payload `messages` previously contained only the request input, so a `save-conversation` hook persisted the user's turns but never the assistant reply. `handleAgentChat` now captures the final UI message list (input plus the generated assistant message, including tool parts) from the stream's `onFinish` on both the default and prune paths, falling back to the input only when the stream errors or aborts. This repairs server-side conversation persistence.
  - **generateTitle:** new AISDKAgent `generateTitle` boolean option. When `true`, the first turn generates a short title from the first user message with a one-shot `generateText` call that runs concurrently with the response and emits a `data-chat-title` data part, firing the `AgentChat` block's `onTitleGenerated` event. Off by default; failures are non-fatal.
  - **conversationId minting:** when no `conversationId` property is set, `AgentChat` now mints a stable session id at mount and uses it for every request, so a turn sent before the app assigns an id (e.g. clicking a welcome prompt) no longer posts with an undefined id. The effective id is surfaced once per conversation, on its first user message, via a new `onConversationStart` event. App-supplied `conversationId` values remain authoritative.

- f11addd: feat: Extend i18n coverage to Lowdefy agents.

  Builds on the i18n / locale support from
  `feat-i18n-locale-support.md`. End-user-visible strings in the agent
  runtime and the `AgentChat` block now localize automatically when
  `config.i18n` is configured.

  **Agent runtime errors.** HTTP 4xx/5xx responses from the agent
  endpoint (`Only POST requests are supported.`, `Invalid agent path`,
  `Agent "X" does not exist.`, `Agent type "Y" can not be found.`,
  `Endpoint execution failed`, etc.) translate per request via the
  `Accept-Language` header against `agent.runtime.*` builtin keys.

  **AgentChat block UI.** Framework-rendered strings in the chat UI go
  through `methods.translate` against new `agent.*` builtin keys:

  - `agent.sender.placeholder` — `'Type a message...'`
  - `agent.toolApproval.{approve,reject}` — `'Approve'` / `'Reject'`
  - `agent.message.{copy,feedback,regenerate,delete}` — message actions
  - `agent.toolResult.{completed,completedNoData,empty,emptyList,showMore,showLess}` — tool result captions

  Override per locale via `config.i18n.messages.{locale}` — same
  mechanism as any other built-in message.

  **antd X locale wiring.** The app shell now uses
  `@ant-design/x@2.7.x`'s `XProvider` at the root (drop-in superset of
  antd's `ConfigProvider`) with a merged antd + antd-X locale pack.
  antd X ships only `en_US` and `zh_CN` packs; other locales fall back
  to `en_US` for X-native strings (`'New chat'`, `'Stop loading'`,
  `'Like'`/`'Dislike'`, bubble edit `'OK'`/`'Cancel'`). Apps can
  override these in unsupported locales via the new `agent.antdx.*`
  reference keys.

  **Plugin-author surface.** Agent hook endpoints (`onStart`,
  `onStepStart`, `onToolCallStart`, `onToolCallFinish`, `onStepFinish`,
  `onFinish`) now receive `locale: <activeCode>` in their payload, so
  hook routines can branch on the user's locale.

  **System prompt translation.** `agent.properties.instructions` passes
  through the operator parser at request time — `_t:` works there for
  locale-aware system prompts.

  ```yaml
  agents:
    - id: assistant
      type: AISDKAgent
      connectionId: anthropic
      properties:
        agent:
          model: claude-sonnet-4
          instructions:
            _t: agent.systemPrompt
  ```

  **What stays English** (explicit choices):

  - Built-in tool descriptions used in the model prompt (English-trained
    models perform best with English tool descriptions).
  - Build-time agent validation errors (developer diagnostics).
  - Console warnings (ops diagnostics).
  - The `[File truncated — showing first NKB...]` notice in the
    `read-file` built-in tool (model-facing).
  - Model-streamed natural-language output (owned by the model).

### Patch Changes

- Updated dependencies [25225ab]
- Updated dependencies [f11addd]
- Updated dependencies [0108f38]
- Updated dependencies [302e330]
  - @lowdefy/helpers@5.4.0
  - @lowdefy/errors@5.4.0

## 5.3.0

### Minor Changes

- 6955341: feat: Add AI agent support with multi-provider chat and tool use

  **Agent Runtime (`@lowdefy/ai-utils`)**

  - `handleAgentChat` orchestrates the full agent lifecycle: tool merging, MCP client lifecycle, hook callbacks, and stream composition
  - `ToolLoopAgent` handles multi-turn tool calling, streaming responses, and artifact cleaning
  - `createAgentUIStreamResponse` converts agent output to a streaming HTTP response for the client
  - `buildAgentTools` merges endpoint tools, MCP tools, and sub-agent tools into AI SDK tool objects
  - `buildPrepareStep` enables dynamic tool phasing per step
  - `buildUpdatePageStateTool` provides a built-in tool for the agent to write to page state via the AgentChat block
  - File system agent tools: `listFiles`, `readFile`, `searchFiles`, `statFile`, `resolvePath` for sandboxed access to agent-scoped file directories
  - `pruneMessages` for context compaction
  - `experimental_repairToolCall` integration
  - Sub-agent support — agents can be exposed as tools to other agents
  - Reserved tool name collision detection (e.g. `update-page-state`)
  - Server-side hooks (`instructions`, `onStart`, `onStepStart`, `onToolCallStart`, `onToolCallFinish`, `onStepFinish`, `onFinish`) callable as Lowdefy endpoints
  - Provider-agnostic design using the Vercel AI SDK — supports reasoning/thinking display, `providerOptions` passthrough, and source citation streaming via `sendSources`
  - Strip `data:` URL prefix from file attachments before AI SDK processing

  **AgentChat Block (`@lowdefy/blocks-antd-x`)**

  - New `AgentChat` composite block built on Ant Design X with real-time streaming display
  - Sequential message part rendering with configurable reasoning/thinking display
  - Tool approval UI for endpoint and MCP tools marked `confirm: true`
  - File attachment support (configurable accept types and max size) with S3 upload integration
  - Drawer display mode with a `FloatButton` trigger for embedding chat on any page
  - Source citation rendering for `source-url` and `source-document` parts
  - Mermaid diagrams, LaTeX, and syntax-highlighted code blocks (with copy + language label) — toggled via `renderMermaid` and `codeHighlighter`
  - Copy, feedback, regenerate, and delete message actions
  - Suggestions and `Sender.Header` / `Sender.Switch` UI affordances
  - Configurable roles, avatars, and names per message role
  - Event bridging for agent lifecycle events (`onSuccess`, `onError`, `onFinish`, `onFeedback`)
  - `sharedState` two-way binding lets the agent read and write page state via the `update-page-state` tool

  **`AgentConversations` Block (`@lowdefy/blocks-antd-x`)**

  - New standalone conversations sidebar block, extracted from AgentChat for independent placement

  **Connection Plugins**

  - `@lowdefy/connection-anthropic`: Anthropic connection with `AnthropicAgent` resolver supporting Claude models
  - `@lowdefy/connection-openai`: OpenAI connection with `OpenAIAgent` resolver supporting GPT models
  - `@lowdefy/connection-google`: Google AI connection with `GeminiAgent` resolver, including `thinkingConfig` and `safetySettings` sugar props
  - `@lowdefy/connection-ai-gateway`: Vercel AI Gateway connection with `AIGatewayAgent` resolver for routing to multiple providers through a single endpoint

  **MCP Integration (`@lowdefy/connection-mcp`, `@lowdefy/ai-utils`, `@lowdefy/build`)**

  - New `Mcp` connection type for HTTP, SSE, and stdio transport config
  - Agents can reference MCP connections via `connectionId` or inline config with build-time validation
  - Runtime MCP client creation with automatic tool discovery, merging, and cleanup
  - Tool approval support via `confirm: true` on both endpoint tools and MCP sources

  **Build Pipeline (`@lowdefy/build`)**

  - `buildAgents` validates agent config (model, tools, sub-agents, MCP) and normalizes tool definitions
  - `writeAgents` writes agent artifacts for server consumption
  - Sub-agent circular reference detection
  - Tool object format with `confirm` support
  - MCP `connectionId` normalization (inline config vs reference)
  - Lazy module variable resolution for agent properties referenced from modules
  - Agent schema validation integrated into the build pipeline
  - `copyAgentFileSystems` emits an `agentFileSystems.json` manifest so the production server can include each agent's `fileSystem.basePath` directory in Next.js file tracing — agents that read files now work on Vercel and standalone (`output: 'standalone'`) deployments without manual `next.config.js` configuration

  **API (`@lowdefy/api`)**

  - Agent route handler (`callAgent`) for streaming agent responses
  - Endpoint tool execution context with operator evaluation
  - Sub-agent resolver methods for agents-as-tools
  - MCP `connectionId` resolution at request time
  - `getAgentConfig` and `getAgentResolver` helpers for runtime agent resolution

  **Servers (`@lowdefy/server`, `@lowdefy/server-dev`)**

  - Agent API route (`/api/agent/[...path]`) added to both production and development servers
  - `urlQuery` validation
  - 10 MB request body limit for file attachments
  - Server-side hooks for agent lifecycle callbacks (`instructions`, `onFinish`)

### Patch Changes

- @lowdefy/errors@5.3.0
- @lowdefy/helpers@5.3.0
