# @lowdefy/blocks-antd-x

## 8.1.1

### Patch Changes

- 3fd05e6: fix(blocks-antd-x, blocks-native): AgentChat fires `onMessageComplete` for a reply that arrives all at once

  `onMessageComplete` fired only when the chat's status went from `streaming` to `ready`. Since `@ai-sdk/react` 4.0.196 batches its status updates into React renders, a reply whose stream arrives in one network chunk goes from `submitted` straight to `ready` and the block never sees `streaming`, so the event never fired. Apps that save the conversation or set its title on `onMessageComplete` lost that save for such replies, which happens with a fast or buffered response and with an endpoint stubbed in a test. This applies to both the web AgentChat and the React Native one.

  The event now fires once for each finished request that received some of its reply's content, when the status goes from `submitted` or `streaming` to `ready`. It carries the message the request wrote, with `finishReason`, `isAbort` and `isDisconnect` as before. A send stopped before any of the reply's content arrives fires nothing, as before. That includes a send stopped after the server has only opened the stream, such as the send after a tool approval while the approved tool or the model is still working. A failed reply and a conversation switch also fire nothing, and the reply stopped by a switch is never reported for the conversation switched to.

- @lowdefy/blocks-files@8.1.1
  - @lowdefy/block-utils@8.1.1
  - @lowdefy/helpers@8.1.1

## 8.1.0

### Patch Changes

- @lowdefy/blocks-files@8.1.0
  - @lowdefy/block-utils@8.1.0
  - @lowdefy/helpers@8.1.0

## 8.0.0

### Major Changes

- 6e86919: fix(deps): Update antd to 6.7.0

  antd 6.7.0 brings keyboard and screen reader improvements to DatePicker, Select, Pagination, Collapse and Table row selection, and fixes Tooltip text shifting after it opens, Statistic showing exponential notation for very small or large numbers, and Dropdown and Tree scrolling unexpectedly on focus. `@rc-component/motion` 1.3.3 and `react-virtuoso` 4.18.21 in `@lowdefy/blocks-antd` are bug-fix releases. An app theme that sets the Alert component token `borderRadius` to round the alert box should set `containerBorderRadius` instead, which antd 6.7 uses for the container.

  The date and time pickers' footer markup changed: the Today/Now and OK controls are now plain buttons carrying the `ant-picker-now` and `ant-picker-ok` classes, in a `div.ant-picker-ranges` instead of `li` items in a `ul`. The DateTimeSelector e2e helper in `@lowdefy/blocks-antd/e2e` now clicks `.ant-picker-ok` directly. App styles or e2e tests that target `.ant-picker-ok button`, `.ant-picker-now-btn` or `.ant-picker-ranges li` need the same change.

- 7fb300c: feat(deps)!: Update React to 19

  Lowdefy apps now run on React 19.3.1 (was 18.2.0). `@lowdefy/server` and `@lowdefy/server-dev` give every app its React, and every block plugin in the app, custom and local plugins included, renders with that same copy. So custom blocks now run on React 19, whatever React version the plugin itself declares.

  The Lowdefy block plugins declare `react: ^19` and `react-dom: ^19` as peer dependencies, in place of `>=18`. They no longer support React 18. `@lowdefy/blocks-antd-x` declares `antd: ^6` in place of an exact antd version.

  **What breaks in custom blocks.** React 19 removed some long-deprecated APIs. Check your custom block plugins for:

  - **`defaultProps` on function components is silently ignored.** Nothing crashes, but the props lose their defaults, so a block can render with `undefined` where it used to get a default. Move the defaults into the props destructuring: `function MyBlock({ size = 'medium' })`. Class components still support `defaultProps`.
  - **`propTypes` is ignored.** Checks no longer run; remove them.
  - **`ReactDOM.render`, `ReactDOM.hydrate` and `unmountComponentAtNode` are removed.** Use `createRoot` from `react-dom/client` and `root.unmount()`.
  - **`ReactDOM.findDOMNode` is removed.** Use a ref on the DOM element.
  - **String refs (`ref="input"`) are removed.** Use `useRef` or a callback ref.
  - **Legacy context (`contextTypes`, `childContextTypes`, `getChildContext`) is removed.** Use `React.createContext`.
  - **`react-dom/test-utils` is removed.** Import `act` from `react`.
  - **Third-party libraries that only support React 18** may fail to render or log errors. Update them to a release that supports React 19.

  `forwardRef` still works but is deprecated: function components now receive `ref` as a normal prop, and Lowdefy's own blocks no longer use `forwardRef`. Declare `react: ^19` and `react-dom: ^19` as peer dependencies of your block plugin, not as dependencies.

### Minor Changes

- ff2ae35: feat: A page shown as an MCP App view reaches its app for everything that assumed the app's origin. Usage logging posts to the app's `/api/usage` with the view's bearer session and keeps its machine id in the view host's store. Client errors post to `/api/client-error` with the bearer and no cookie. The websocket connects to the app's `wss://` address and offers two subprotocols, `lowdefy.view` and the base64url-encoded session token; a connection that never opened, or that the server closed for a caller change, mints a new session before it reconnects. The `AgentChat` block streams through a new block method, `methods.fetchApi(path, init)`, which signs the call with the view's session and sends it again after a 401. The default logos of `PageHeaderMenu`, `PageSiderMenu`, `PageSidebarLayout` and `MobileMenu` load from a new block prop, `apiBase`, which is the app's origin and `basePath` in a view and `basePath` on the web. A request or endpoint call refused because the connection is read-only (`view_write_required`) shows the server's message asking the person to reconnect with write access; it is not reported as an error and the page is not loaded again. On the web and in a native shell every call is sent as before.

### Patch Changes

- f86a795: fix(deps): Update the AI SDK to ai 7.0.169

  Updates `ai` to 7.0.169, `@ai-sdk/react` to 4.0.173, `@ai-sdk/mcp` to 2.0.96, `@ai-sdk/anthropic` to 4.0.102, `@ai-sdk/gateway` to 4.0.142, `@ai-sdk/google` to 4.0.117 and `@ai-sdk/openai` to 4.0.114. The releases fix tool approvals that could run a tool twice, chat stream resumption and cancellation when a client disconnects, streamed Google text and tool-call ordering, OpenAI refusals that came back as empty text, and keep credentials out of telemetry. They add new model ids, including Claude Sonnet 5.5, Haiku 5.5 and Fable 5.2. The AI SDK now reads an array passed as a decision's state as a list of state parts, so a `Decide` request on the evaluation backend with an array `state` now sends it as one JSON value, as before. Lowdefy moves off the AI SDK names it deprecated (`experimental_evaluate`, `evaluationModel` and `Experimental_StdioMCPTransport`).

- 886d2d4: fix(deps): Update the AI SDK to ai 7.1.1

  Updates `ai` to 7.1.1, `@ai-sdk/react` to 4.0.196, `@ai-sdk/mcp` to 2.0.110, `@ai-sdk/anthropic` to
  4.0.115, `@ai-sdk/gateway` to 4.0.163, `@ai-sdk/google` to 4.0.133 and `@ai-sdk/openai` to 4.0.130.
  The releases bound the memory used to validate chat messages sent by the client, stop CPU spikes
  when streaming long arrays, fix resumed Anthropic streams that carry server tool results and
  streamed Google function call arguments, and add new model ids. A failed tool call still shows the
  user the same error message as before.

- 50501fe: fix(deps): Update @ant-design/x and @ant-design/x-markdown to 2.10.0

  The AgentChat and AgentConversations blocks get keyboard access to clickable prompts (Tab to focus, Enter or Space to choose) and less re-highlighting of unchanged code blocks while a reply streams. With `renderLatex` on, amounts such as `$5 and $10` in a message no longer render as a formula: single-dollar math now follows Pandoc's rules, so `$x$` still renders and `$ x $` does not. Markdown rendering moves to marked 16.

- Updated dependencies [4b9ca6f]
- Updated dependencies [703df9f]
- Updated dependencies [e8c75a6]
- Updated dependencies [b11f2c3]
- Updated dependencies [dd3163c]
- Updated dependencies [8a32878]
- Updated dependencies [39af6d4]
- Updated dependencies [995cbe1]
- Updated dependencies [b2393dc]
- Updated dependencies [d4149d8]
- Updated dependencies [0123e77]
- Updated dependencies [dbe199f]
- Updated dependencies [0071735]
- Updated dependencies [b1281ee]
- Updated dependencies [386242c]
- Updated dependencies [0541574]
- Updated dependencies [787fbde]
- Updated dependencies [001ae46]
- Updated dependencies [7fb300c]
- Updated dependencies [fbc931f]
  - @lowdefy/helpers@8.0.0
  - @lowdefy/block-utils@8.0.0
  - @lowdefy/blocks-files@8.0.0

## 7.4.0

### Patch Changes

- @lowdefy/blocks-files@7.4.0
- @lowdefy/block-utils@7.4.0
- @lowdefy/helpers@7.4.0

## 7.3.0

### Patch Changes

- @lowdefy/blocks-files@7.3.0
- @lowdefy/block-utils@7.3.0
- @lowdefy/helpers@7.3.0

## 7.2.0

### Patch Changes

- Updated dependencies [31d7de8]
- Updated dependencies [dd5c2b1]
- Updated dependencies [61ae799]
- Updated dependencies [f0209f6]
- Updated dependencies [3cd6d62]
- Updated dependencies [a461f7c]
- Updated dependencies [b1d42ca]
  - @lowdefy/helpers@7.2.0
  - @lowdefy/block-utils@7.2.0
  - @lowdefy/blocks-files@7.2.0

## 7.1.0

### Patch Changes

- @lowdefy/blocks-files@7.1.0
- @lowdefy/block-utils@7.1.0
- @lowdefy/helpers@7.1.0

## 7.0.0

### Major Changes

- 36f864c: feat!: Lucide icons replace react-icons, with icon settings and icon-set plugins.

  Lowdefy icons are now [Lucide](https://lucide.dev) icons rendered by `lucide-react`. react-icons names such as `AiOutlineUser` no longer resolve. Run `lowdefy upgrade` to rewrite them, or follow the migration guide at `/v6-to-v7` in the docs.

  Breaking changes:

  - **Icon names.** Use a semantic name (`edit`, `delete`, `chevron-down`, …), a Lucide name in PascalCase (`Pencil`, `Trash`), or a set-qualified name (`lucide:Pencil`). An unknown name at an icon property fails the build with a suggestion; old react-icons and Ant Design names get a migration message.
  - **Block and Ant Design icons are Lucide.** Every icon a block chooses (validation marks, date picker calendar, menu and sidebar toggles, dark-mode switch, upload lists, pagination arrows, …) and Ant Design's own close, status, expand and loading icons now render through semantic names, so they follow the app's icon set and `theme.icons.aliases`.
  - **`theme.icons.aliases` targets lose the `Lu` prefix** (`LuPencil` → `Pencil`), and several semantic names now point at Lucide 1.x names (`delete` → `Trash`, `filter` → `Funnel`, `help` → `CircleQuestionMark`, `history` → `RotateCcwClock`).
  - **Icon hover titles** are generated from the new names ("Pencil", "Arrow left right").

  New:

  - **Icon settings.** `theme.icons.size` (default `1em`), `theme.icons.strokeWidth` (default `2`) and `theme.icons.nonScalingStroke` set app-wide defaults; every icon accepts `strokeWidth` and `nonScalingStroke`.
  - **Icon-set plugins.** A plugin declares `iconSets` in `types.js` and exports icon data from `./iconSets`. Sets are layered in plugin order - the last plugin wins per icon name, and a partial set falls through - so a plugin can add a single icon to `lucide` or replace one. `theme.icons.set` picks the default set for PascalCase names and can re-skin semantic names.
  - **`@lowdefy/icons-react-icons`** holds every react-icons 5.6.0 icon under its old name. Install it and set `theme.icons.set: react-icons` to keep old names, for example icon names stored in a database.
  - **`lowdefy upgrade`** gains a `7.0.0` phase that rewrites react-icons names to semantic or Lucide names from a table covering every Ant Design, Lucide and commonly used react-icons name.

  Fixes: the header locale selector and the AgGrid row menu icons now bundle in production builds, and the dev server reports unknown icon names on pages written inline in `lowdefy.yaml`.

### Minor Changes

- 08d8938: feat(api): Tool endpoints read the files attached in an agent chat with `_agent: files`

  An `AgentChat` file uploaded through `uploadPolicyRequestId` now keeps its storage key on its message part, as `providerMetadata: { lowdefy: { key } }`, so saved conversations and `onFinish` hooks hold it beside the signed link. `_agent: files` gives a tool endpoint, and the endpoints it calls with `CallApi`, the files of every message the chat request carried, as `[{ key, filename, mediaType }]`; it is `[]` under a `CallAgent` step. The model gets a line naming each file before it (`Attached file: screenshot.png`), so it can pass the name to a tool, and the storage key is not sent to the model. The saved messages are unchanged. The files come from the person's own chat request, so a tool should look a file up by name in `_agent: files` and check that the key is one the caller may read before reading it.

- d3e1ee1: AgentConversations: mark a conversation row as loading

  - **`loadingKey: string`.** Mirrors `activeKey`: the row with that key shows a spinner in place of its icon and is marked `aria-busy`. Set it on `onSelect` while the app reads the conversation's transcript and clear it when the read completes, so the list shows that the selected conversation is still loading rather than only the chat column.
  - **`items[].loading: boolean`.** The same indicator per item, for rows loading on their own (for example while a title is being generated).

  Closes #2397.

- f7fa621: feat(agent): agent calls carry the page's path parameters

  `AgentChat` sends the page's `pathParams` with each call next to `urlQuery`, the agent route accepts them, and the page-context option adds a `pathParams` line to the agent's instructions when the page has any. A record id moved from the query into the page path is still known to the agent. Links in agent messages are resolved to their page and path values through the engine's path memory.

- 099d412: AgentChat: send `sharedState` as read-only context

  - **`sharedStateReadOnly: boolean`** (default `false`). When `true`, the block still sends `sharedState` with each turn (to `_payload`, and to the agent's context block with `pageContext: true`), but the server does not register the `update-page-state` tool, so the model is never offered a write to page state. Use it to give an agent context such as the current time or the record on screen when some of those values are also bound to inputs the agent should not change. Without it, an app that wanted context but no writes had to list every other tool in the agent's `activeTools`.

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

- 2dab826: chore: Update antd to 6.6.5 and Ant Design X to 2.9.0.

  antd moves from 6.3.1 to 6.6.5, `@ant-design/x` and `@ant-design/x-markdown` from 2.7.0 to 2.9.0,
  and `@ant-design/icons` from 6.1.0 to 6.3.4. Custom block plugins that import from `antd`
  directly should pin `antd@6.6.5` so the app keeps a single copy of antd.

- 4fa189f: feat(blocks-antd-x): Add the `IntentInput` block, a text input that becomes what the user means

  The user types in their own words, a classifier picks the intent, and the box grows to show that intent's slot: a faded preview while unsure, a "Did you mean" choice between the two leading intents when they are close, and the slot solid when sure. Each intent's slot holds ordinary blocks, such as a pre-filled form and the button that saves it.

  The block does no classifying itself. It fires `onClassify` shortly after the text changes, and takes the answer back through `answer` in the shape of a `Decide` choice answer, so `answer: { _request: classify.intent }` wires it to an evaluation model such as TypeSafe's Jev on the AI Gateway, which answers in well under a second. Options that are not intents, such as a `none` option for unfinished text, are ignored, and the last answer is kept while the next one loads. The shown intent only changes when another intent leads two answers in a row, keeps the lead while the user pauses, or reaches `confidence.switch`, so the box does not flicker as the user types. The value is `{ text, intent, mode }`, where `mode` is `idle`, `preview`, `choose` or `committed`.

- 08f76bb: Heavy blocks load their code when they first mount.

  - `createLazyBlock` in `@lowdefy/block-utils` lets any plugin block load its implementation on first mount. A hidden block, or one in a closed panel, unopened tab or modal, never downloads it. The block's methods (declared in `meta.methods`) can be called from mount: calls made before the code arrives run in order once it loads, or fail with the usual error. Implementation modules are named `*.lazy.js`, and the production server prefetches them at low priority.
  - `AgentChat` is lazy. Its drawer launcher paints immediately, and a click before load opens the drawer when the chat arrives. Mermaid diagrams, code highlighting and LaTeX load only when a message uses them. `setInput` is now listed in the block's methods, and `renderLatex` works in the browser build.
  - `EChart` loads the charting library inside its own sized box, so pages paint without it and the layout does not move.
  - `HtmlComponent` no longer re-sanitizes and re-renders HTML that has not changed.

  No config changes.

### Patch Changes

- 9cd5a44: AgentChat: send requests under the app's basePath

  The chat transport posted to `/api/agent/...` without the app's `basePath`, so an app served under a subpath got 404s. It now prefixes the block's `basePath`, like every other client request.

- 6144814: Allow only safe link schemes in block hrefs

  An `href` is used only when its scheme is one DOMPurify allows by default (`http`, `https`, `ftp`, `ftps`, `mailto`, `tel`, `callto`, `sms`, `cid`, `xmpp`, `matrix`), or it is a relative path, a query or a fragment. Any other value, including one with leading whitespace or control characters, renders no link. This applies to `Button`, `Tag` and `FloatButton`, the url cell of table, AgentChat message and tool result links, `TiptapMentionInput` mention links, and every `href` given to the Lowdefy `Link` component, which covers table and ag-grid link, avatar and relation cells. A `Link` whose `href` is refused renders a span without navigating, and does not fall back to its `pageId` or `url`; the `Link` action with such an `href` throws "Invalid Link: no target resolved." as it does for a `url` it cannot resolve.

  `@lowdefy/helpers` exports the check as `getSafeHref(href)`, which returns the href or `undefined`; `@lowdefy/block-utils` re-exports it.

- f30e559: fix: Track the current workspace version for the `@lowdefy/block-dev-e2e` and `@lowdefy/e2e-utils` dev dependencies (were pinned at `5.4.0`).
- a9442cc: Production pages load only the plugin code they use.

  The production client used to ship every block, action, operator and icon the app uses anywhere in one main bundle, and every first visit downloaded all of it. Now the build writes one small module per distinct page type set, and each page loads its own. On the docs app the main bundle drops from 6,016 kB to 1,021 kB (1,778 kB to 332 kB gzipped). A simple page's first load drops from 1,720 kB to 529 kB gzipped.

  - The HTML preloads the page's chunks alongside the main bundle, so the first page does not wait an extra round trip.
  - Content-hashed assets are served with `Cache-Control: public, max-age=31536000, immutable`, on the Node server and in `lowdefy vercel-output`.
  - Lowdefy's plugin packages declare `"sideEffects": ["**/*.css"]`, so a page that uses one block no longer loads the whole package.
  - The build adds the types a page runs without naming them: the operators the `_js` accessors call, and the actions and operators a block runs for events it registers itself (such as `Request` in `Upload` or `SetLocale` in `PageHeaderMenu`), which blocks list in `meta.actions` and `meta.operators`. Plugin blocks that register their own events should list them the same way.
  - A Dynamic block whose content uses a type its `properties.types` did not declare still works: the page loads the full type set and the server logs a warning naming the type to declare.

  No config changes. The dev server is unchanged.

- Updated dependencies [f7fa621]
- Updated dependencies [099d412]
- Updated dependencies [7c4879b]
- Updated dependencies [7836aa2]
- Updated dependencies [99a4f35]
- Updated dependencies [1227e62]
- Updated dependencies [6144814]
- Updated dependencies [cb3551c]
- Updated dependencies [db1a4d3]
- Updated dependencies [575a5ee]
- Updated dependencies [2595439]
- Updated dependencies [f9e483f]
- Updated dependencies [36f864c]
- Updated dependencies [bfc6a00]
- Updated dependencies [b226c43]
- Updated dependencies [239a3a7]
- Updated dependencies [49490b6]
- Updated dependencies [a79fb1d]
- Updated dependencies [1766343]
- Updated dependencies [08f76bb]
- Updated dependencies [a34939d]
- Updated dependencies [e6302c6]
- Updated dependencies [aa6bb38]
- Updated dependencies [a9442cc]
- Updated dependencies [3c2258c]
- Updated dependencies [81bd4f0]
- Updated dependencies [3eb3691]
- Updated dependencies [537bf54]
  - @lowdefy/helpers@7.0.0
  - @lowdefy/blocks-files@7.0.0
  - @lowdefy/block-utils@7.0.0

## 6.1.0

### Minor Changes

- f92aa11: AgentChat: stop the stream on a conversation switch, re-sync same-shaped transcripts, and add a `loading` property

  - **A `conversationId` change aborts an in-flight reply.** The block cleared its messages on a switch but left the request running: its `onDataPart`, tool-call and `onFinish` events kept firing into the page for a conversation no longer shown, and the server kept generating. The Chat instance being left is now stopped on the switch.
  - **External messages re-sync when the conversation changes.** The `messages` sync skipped `setMessages` when the array had the same length and last id as before, and that memo did not reset on a switch. Every assistant message an older onFinish hook persisted carries id `''`, so any two same-length transcripts collided and the switch showed an empty chat. The conversation id is now part of the comparison.
  - **`loading: boolean`.** While true, a skeleton replaces the message area, suggestions are hidden and the composer is disabled — for apps that read a conversation's transcript from their own store on select, so nothing can be sent into a conversation whose history has not synced yet.

- 9592255: feat(blocks-antd-x): AgentChat passes `styles` and `classNames` through to the bubbles and the composer.

  The filled user bubble, the outlined assistant border and the composer border take their colour from the theme's `colorPrimary`, which antd-x applies with a precedence no page stylesheet beats, so an app whose primary is a neutral had to reach them with `!important` on every property. `messageDisplay.roles.user`, `messageDisplay.roles.assistant` and `sender` now accept antd-x's own `styles` and `classNames`, keyed by semantic part.

### Patch Changes

- 5ad2b62: fix(blocks-antd-x): AgentChat drops an unanswered tool call before it can poison the conversation.

  A reply cut off mid-stream, by a closed tab, a dropped connection or a serverless duration limit, leaves its tool call at `input-available` with no result. UIMessage validation rejects the whole history for one such part, so every later send failed before it reached the model, a history persisted in that state failed on every load, and nothing said so. The block now filters those parts, and any message left with nothing but a step marker, wherever messages enter its list: the `messages` property, the `setMessages` method, and immediately before every send or regenerate. Approval states are kept, since a pending approval is still answerable on resume, and so is a call a client-side tool is still answering, or a call in a reply that is still streaming.

- 08cbf21: fix(blocks-antd-x): AgentChat refuses a second send while the first is still in `onBeforeSend`.

  The composer was only locked while `useChat` reported streaming, and a send begins with an await on `onBeforeSend`, the seam apps use for a quota or entitlement request. For as long as that took, every further submit ran the send again: one slow check, N identical messages, N agent requests the moment the checks resolved. The block now holds a pending-send flag from the start of `handleSend` to its end and shows the Sender's loading state for the whole of it. While it is held, a second submit, a welcome prompt, a suggestion (hidden meanwhile), an edit, a regenerate and the `sendMessage` and `regenerate` methods are all refused, so nothing overtakes the message still being checked.

- Updated dependencies [ea69869]
- Updated dependencies [6d6f8fa]
- Updated dependencies [1d3a0b8]
- Updated dependencies [6d6f8fa]
  - @lowdefy/block-utils@6.1.0
  - @lowdefy/helpers@6.1.0
  - @lowdefy/blocks-files@6.1.0

## 6.0.0

### Minor Changes

- 2da4907: feat: AgentChat welcome supports in-flow teaching tracks and a setInput method

  AgentChat's `welcome` config gains a `tracks` shape: labelled cards, each a column of starter prompts. Unlike the flat `prompts` welcome — which sends on click and is swapped out on the first message — a tracks welcome renders in-flow as the leading item of the message list, so it scrolls up with the conversation and stays reachable by scrolling back. A track starter fills the composer instead of sending, so a shipped default becomes an editable first draft rather than a message the user never meant to send.

  The composer is now controlled, and a new `setInput` CallMethod method sets its text — so app config can seed or clear the input. Clearing after a send moved to the tail of the send handler (downstream of the `onBeforeSend` cancellation and the upload await), so a rejected or failed send leaves the user's typed text in place instead of discarding it.

- 6730996: feat: Provider-neutral file storage — upload and download files to S3-compatible providers, Google Cloud Storage, and Azure Blob Storage.

  **Generic file blocks (`@lowdefy/blocks-files`, new)**

  - New `Upload`, `UploadPhoto`, `UploadDragger`, and `Download` blocks that work with any storage provider. Upload blocks call an upload-policy request by id (`uploadPolicyRequestId`) and support both POST form uploads (S3, R2, MinIO, GCS) and PUT body uploads (Azure SAS), with upload progress on both.
  - `emitFileContent: true` reads the file in the browser and emits `{ name, size, type, content }` (base64) as the block value and `onChange` event, for storing files through an API endpoint routine with a server-side write request.

  **S3-compatible providers (`@lowdefy/plugin-aws`)**

  - `AwsS3Bucket` connections accept `endpoint` and `forcePathStyle`, unlocking Cloudflare R2, MinIO, DigitalOcean Spaces, Backblaze B2, and Wasabi with a one-line config change.
  - `AwsS3PresignedGetObject` returns a stable, non-expiring public URL when the request sets `public: true`; the connection-level `publicUrlBase` overrides the constructed URL for CDN domains.
  - New `AwsS3PutObject` write and `AwsS3GetObject` read requests store and read base64 object content from endpoint routines or page requests, so routines can process file content in steps.
  - The `S3UploadButton`, `S3UploadPhoto`, `S3UploadDragger`, and `S3Download` blocks are now deprecated aliases of the generic blocks — existing apps keep working unchanged.

  **Google Cloud Storage (`@lowdefy/plugin-gcp`, new)**

  - `GoogleCloudStorageBucket` connection with `GcsSignedPostPolicy`, `GcsSignedGetUrl`, `GcsGetObject`, and `GcsPutObject` requests.

  **Azure Blob Storage (`@lowdefy/plugin-azure`, new)**

  - `AzureBlobContainer` connection with `AzureBlobUploadSas`, `AzureBlobDownloadSas`, `AzureBlobGet`, and `AzureBlobPut` requests.

  **Editor and chat uploads (`@lowdefy/blocks-tiptap`, `@lowdefy/blocks-antd-x`)**

  - Tiptap editors and AgentChat attachments now upload through the shared provider-neutral flow. New `uploadPolicyRequestId` and `downloadPolicyRequestId` properties replace `s3PostPolicyRequestId` (kept as a deprecated alias). Inline image and attachment URLs resolve through the download request when configured.

  **Servers (`@lowdefy/server`, `@lowdefy/server-dev`)**

  - `/api/endpoints/*` request bodies are capped at 10 MiB (matching the agent route), bounding base64 file payloads sent via `CallAPI`.

  **Codemod (`@lowdefy/codemods`)**

  - Optional `s3-blocks-to-file-blocks` codemod renames the deprecated S3\* blocks and `s3PostPolicyRequestId`/`s3GetPolicyRequestId` properties to the provider-neutral names via `lowdefy upgrade`.

### Patch Changes

- 11662bc: fix(ai): a failed agent turn no longer poisons the conversation. The chat client pushes the assistant message on the stream's `start` chunk, so a request that failed after that left an assistant message with no parts in the history; every later send then failed UIMessage validation, and the error toast dumped the whole conversation as JSON. AgentChat now drops empty assistant shells on error, the agent handler ignores empty messages and redacts validation errors, and a validation failure is logged like any other stream fault.
- 0201358: chore(blocks-antd-x): Drop the last LESS file and the vestigial `meta.styles` field.

  `AgentConversations/style.less` was empty and unused, and `meta.styles` (the old block-meta format,
  superseded in v6 by `cssKeys` and direct CSS imports) is not read by the build. Removed the file
  and the `styles` key from the `AgentChat` and `AgentConversations` metas. No behaviour change.

- 28cb944: feat: Dev server docs and MCP endpoint for AI coding agents

  The dev server now always serves documentation for everything installed in your project — every block, operator, action, connection and request type, from core plugins and your own local plugins — plus the full Lowdefy docs as markdown.

  **Docs API and MCP endpoint (`@lowdefy/server-dev`)**

  - Plain GET routes under `/lowdefy-docs`: list all available types per kind, JSON schemas per type, block usage examples, docs pages as markdown, and search.
  - An MCP endpoint (streamable HTTP) at `/lowdefy-docs/mcp` exposing the same as tools (`lowdefy_list_types`, `lowdefy_get_schema`, `lowdefy_get_examples`, `lowdefy_get_doc`, ...) so agents like Claude Code can look up exact type contracts instead of guessing.
  - The `/lowdefy-docs` page path prefix is now reserved in dev.

  **Discovery build artifacts (`@lowdefy/build`)**

  - Dev builds now write `plugins/availableTypes.json` (every installed type, used or not) and `plugins/connectionSchemas.json` + `plugins/requestSchemas.json` (collected from connection definitions).
  - Fixed custom/local plugin schemas being silently missing from all schema maps — plugin modules now also resolve from the server directory.

  **Docs content package (`@lowdefy/docs-content`)**

  - New package shipping the Lowdefy docs extracted as markdown with a manifest, generated from the docs app build (`pnpm docs:content`).

  **Block plugins**

  - Block packages now publish their `gallery.yaml`/`examples.yaml`/`tests.yaml` files in `dist/`, so the docs API can serve real examples.

- Updated dependencies [28cb944]
- Updated dependencies [6730996]
- Updated dependencies [6446ae6]
  - @lowdefy/blocks-files@6.0.0
  - @lowdefy/helpers@6.0.0
  - @lowdefy/block-utils@6.0.0

## 5.6.0

### Minor Changes

- 3d59f5f: feat: AgentChat keeps a message's thumbs rating selected

  The feedback control was write-only: it reported a rating and immediately forgot it, so the thumb un-highlighted on the next render and a rated message looked unrated. On a streaming chat that is the very next chunk.

  `Actions.Feedback` is now given a `value`, held per message id for the life of the chat. Being controlled, it takes on that component's selected behaviour: the chosen thumb stays highlighted and the opposite one is hidden, and clicking the selected thumb again clears the rating and brings both back. A rating can therefore be changed, but not submitted twice by accident.

  Note for apps already handling `onFeedback`: clearing a rating fires it with `rating: 'default'`. That value was unreachable before, because the control was never given one — so a handler that treats anything other than `like` as a dislike will now record a rejection for a rating the user has just withdrawn. Branch on the three values explicitly.

  The block still persists nothing itself — storing a rating belongs to whatever stores the conversation — but it can now be told what was stored. The new `feedbackValues` property takes a map of message id to `like` or `dislike`, so a restored conversation comes back with its ratings showing instead of looking untouched. Without it, a reload or a conversation switch shows every message unrated even where the app recorded the rating, which reads as a lost write rather than a display gap.

  A rating clicked during the visit takes precedence over the supplied one, so the thumb still responds immediately, and a rating the user has just withdrawn is not re-lit by a value fetched before the withdrawal. Ratings clicked in a conversation are dropped when `conversationId` changes: they are keyed by message id, and the incoming conversation supplies its own.

- 3d59f5f: feat: AgentChat reports link clicks and routes in-app links client-side

  Links in an agent's answer were rendered as plain anchors, so following a citation was a full browser navigation: the conversation was left behind, and an app had no way to do anything else with the click.

  Markdown links now render through the app's `Link` component when the href is an in-app path, making them client-side routes rather than reloads. Links with a scheme open in a new tab, so the conversation stays on screen.

  A new `onLinkClick` event reports the click with `href` and `text`. Wiring it suppresses the default navigation for plain left clicks, so an app can show the target in place — a guide in a modal, a record in a drawer — instead of navigating. Apps that do not wire it are unaffected. Modified and non-primary clicks (new tab, middle click) are never intercepted.

### Patch Changes

- 5b590c7: feat(blocks-antd-x): AgentChat attachments accept clipboard paste and drag-and-drop.

  With `sender.attachments.enabled`, files could only be attached through the paperclip's
  native picker — a pasted screenshot or a file dragged onto the composer went nowhere.
  The composer now takes files from all three routes through one intake: the `accept` list
  and `maxSize` cap apply to each, and pasted clipboard images (which every browser names
  `image.png`) get a unique `pasted-<timestamp>` name so two pastes don't collide in the
  attached list. A dashed outline marks the composer while a file drag is over it.

- 7d97d03: fix: AgentChat sends under the current conversationId after a conversation switch

  `useChat` was called without an `id`, so the AI SDK created its Chat instance once per mount and captured that transport — the transport rebuilt when the `conversationId` property changed was silently ignored. Every send in a page session therefore posted under the mount-time conversationId: selecting a saved conversation and continuing it persisted the whole restored transcript under the stale id, creating a duplicate conversation document (without the original's data parts).

  `useChat` is now keyed by `id: effectiveConversationId`, so changing the conversation swaps the Chat instance and adopts the rebuilt transport. The existing clear-on-id-change and external-message-sync behaviour is unchanged.

- Updated dependencies [3ead269]
- Updated dependencies [79bbd84]
- Updated dependencies [824f4be]
- Updated dependencies [824f4be]
- Updated dependencies [3ead269]
- Updated dependencies [1a6223f]
- Updated dependencies [3ead269]
  - @lowdefy/helpers@5.6.0
  - @lowdefy/block-utils@5.6.0

## 5.5.1

### Patch Changes

- @lowdefy/block-utils@5.5.1
- @lowdefy/helpers@5.5.1

## 5.5.0

### Patch Changes

- b368e15: fix: AgentChat no longer replays events for restored conversation history

  Loading a saved conversation into `AgentChat` (via `properties.messages` or the `setMessages` method) fired `onToolCall`, `onToolResult`, `onUserMessage`, and `onTitleGenerated` for every historical message — re-running side effects like state updates or requests that had already happened. Restored history is now recognized and those events are suppressed; only genuinely new activity triggers them.

  Also, `onToolCall` now waits for the tool input to finish streaming before firing, so the event never carries a truncated input object.

  - @lowdefy/block-utils@5.5.0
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
  - @lowdefy/helpers@5.4.0
  - @lowdefy/block-utils@5.4.0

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

- @lowdefy/block-utils@5.3.0
- @lowdefy/helpers@5.3.0
