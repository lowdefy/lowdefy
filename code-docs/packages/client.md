# @lowdefy/client

React client for rendering Lowdefy pages. Orchestrates block rendering, context management, and user interactions.

## Purpose

This package provides:

- The main `Client` React component that renders pages
- Page context initialization and management
- Block component mounting and lifecycle
- API communication (requests, endpoints)
- Navigation and routing integration

## Key Export

```javascript
import Client from '@lowdefy/client';

// Used by the server to render pages
<Client
  auth={authSession}
  Components={componentMap}
  config={pageConfig}
  jsMap={customJsFunctions}
  lowdefy={lowdefyContext}
  router={router}
  stage={buildStage}
  types={typeDefinitions}
  window={windowObject}
/>;
```

## Client core

The platform-free half of the client lives in `@lowdefy/client-core` (`packages/client-core`):
the request layer (`request.js`, `createCallRequest.js`, `createCallAPI.js`,
`createHandleError.js`), the build and caller stamp checks (`shouldReloadForBuild.js`,
`shouldReloadForSignedOutBuild.js`, `recordServerBuild.js`, `isBehindServerBuild.js`,
`shouldReloadForCaller.js`, `shouldReloadForAuthError.js`, `claimCallerReload.js`,
`recordCallerStamp.js`), the websocket client, the auth methods, `storage/`, the page lifecycle
manager, `getActiveLocale.js` and `getContextKey.js`. A native renderer shares it with the web one.

`createLowdefyCore({ apiBase, auth, basePath, host, lowdefy, rootConfig, types })` builds
`lowdefy._internal` and the app-level state; `updateLowdefyPage` points it at the shown page on
every render. The core reaches the platform only through `host` (`HOST_KEYS` in
`createLowdefyCore.js`): `fetch`, `globals`, `onBuildChanged`, `onCallerChanged`, `router`,
`storage` and `sessionStorage` (stores of `{ get, set, remove, keys }`), `WebSocket` and
`websocketUrl(path)`. Its source reads no bare `window` or `document`, and it depends on no web
renderer package; `src/platformFree.test.js` enforces both.

`apiBase` prefixes every API call (requests, endpoints, `/api/client-error`, the websocket). It
defaults to `basePath`; a native shell passes its server's origin while `basePath` keeps its
routing meaning.

A host may also name its auth transport (`auth/validateAuthTransport.js`). The web host names
none and is a cookie host: the browser sends the session cookie, and calls go out as they always
have. A native shell passes `authTransport: 'bearer'` and a `tokenStore` of `{ get, set, clear }`
holding its Better Auth session token. Then:

- requests, endpoint calls and the websocket upgrade send `Authorization: Bearer <token>`
  (`auth/getAuthorizationHeaders.js`);
- `createAuthFetchOptions({ host })` gives the shell's Better Auth client the same header, keeps
  the token the bearer plugin returns in `set-auth-token`, and ends the session on a 401;
- a 401 to any call that sent the token clears the store and calls `onCallerChanged`
  (`auth/endBearerSession.js`), and `Logout` clears it after sign-out;
- endpoint calls send no `x-lowdefy-build`, so a server build change never refuses them; page
  requests still send it, and the server refuses one only when the current build no longer has
  that request. The shell reads the build each response names and syncs onto a newer one when
  the user next moves to another screen, keeping the pages mounted screens show
  (`createShellFetch`, the session's `setCurrentPath` and `mountPage`).

On the web, `Client` takes its host as a prop and `initLowdefyContext.js` builds the browser host
when it is given none (`host/createWebHost.js`): the
window's `fetch`, `localStorage` and `sessionStorage`, the page origin for the websocket URL, and
`window.location.reload()` for a build or caller change. It then adds the web renderer's parts:
`Icon`, `ShortcutBadge`, `Link`, `setupLink` and the HTML enhancements. The server templates
import `claimCallerReload`, `isBehindServerBuild`, `recordCallerStamp`, `shouldReloadForBuild`,
`shouldReloadForCaller` and `adapters/url.js` from `@lowdefy/client`, which binds
`claimCallerReload`, `shouldReloadForBuild` and `shouldReloadForCaller` to `window.sessionStorage`.

### The view host

A page shown as an MCP App view runs the web client in a host's sandbox frame, on another origin
than its app. The production server's `client/view.jsx` entry passes `Client` the host from
`host/createViewHost.js`:

- `authTransport: 'bearer'` with a token store held in memory only (`createMemoryTokenStore.js`).
  `host.fetch` sends a call again once after a 401, with a session minted through the host
  bridge (`createViewSession.js`). The new session is for the same person, so the core never
  hears of it and the page keeps its state. A second 401 in a row, or a failed mint, shows the
  loader's fallback.
- `apiBase` is the app's absolute origin plus `basePath`; both stores are in memory.
- `globals.window` is the frame's window with `location` replaced by the view's address on the
  app's origin (`createViewWindow.js`, `createViewLocation.js`). `location.assign` and `replace`
  hand the URL to the host's open-link; `reload` tells `host.view.onReload` listeners.
- `onBuildChanged` and `onCallerChanged` reload nothing. They tell the listeners on
  `host.view.onBuildChange` and `host.view.onCallerChange`, which the view entry uses to show
  a "load the new version" button and to fetch the user, root config and page again.
- `host.view` also carries `bridge`, `fetchApi(path, init)` (a signed-in fetch of an API path),
  `end({ message })`, `onEnd(listener)` and `isEnded()`. `end` tells the end listeners (the view
  entry unmounts the app there), closes the view's websockets (`createViewSockets.js`) and shows
  the loader's fallback, so an ended view runs nothing.
- Sentry is not started in a view: the Sentry host is not among the origins a view may call
  unless the app lists it in `mcp.viewSources`, and the DSN is handed over in the page HTML.
  Errors still reach the app through `/api/client-error`.
- `host.view.openLink({ url })` opens a URL in the browser through the host. It lets only
  absolute `http` and `https` URLs through (`createViewOpenLink.js`, `getOpenLinkUrl.js`) and
  tells `host.view.onLinkRefused` listeners when the host refuses. `globals.window.open` is the
  same gated opener. `host.view.captureLinks()` (`captureViewLinks.js`) catches
  `target="_blank"` anchors, modified clicks, a block's `window.open` and any other navigation
  of the frame, and sends each through it.
- `websocketProtocols({ renew })` gives the two subprotocols a view's socket offers
  (`getViewSocketProtocols.js`): the websocket client passes them to `new host.WebSocket` in
  place of a header.

`createMcp.js` builds `lowdefy._internal.mcp` (`getDisplayMode`, `getWritable`,
`onContextChange`, `openLink`, `sendMessage`, `updateModelContext`) from `host.view`, and `null`
on a host with no `view`. The `_mcp` operator and the `McpSendMessage`, `McpUpdateModelContext`
and `McpOpenLink` actions read it. `getWritable` is the `writable` flag of the latest view session
(`createViewSession.js` keeps it), which the view mints before the page renders. `McpEffect.js`, mounted in
`Context.js`, re-evaluates the blocks that read `_mcp: displayMode` when the host context changes.

Every block gets `methods.fetchApi(path, init)` and the prop `apiBase`, so a block that calls the
app or addresses a file from its root works on both hosts.

The server side of a view, the loader and what a view session may reach are in
[mcp-server.md](../architecture/mcp-server.md).

`host/createViewBridge.js` is the only module that reads the loader's hand-over object
(`window.__LOWDEFY_VIEW__`, written by `viewLoader` in `@lowdefy/api`) and the two `_meta` keys:
the view's address (`lowdefy/view`) on the tool result and the token (`lowdefy/viewSession`) on
the session tool's result. A host that hands these over differently changes that file only.

`adapters/createViewRouter.js` has the browser router's shape (`basePath`, `getLocation`, `push`,
`replace`, `back`, `subscribe`) and keeps its location and history itself: the frame's URL names
no page.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                           Client                                 │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐  │
│  │ProgressBarCtrl  │  │ DisplayMessage  │  │    Context      │  │
│  │ (loading state) │  │ (notifications) │  │  (page state)   │  │
│  └─────────────────┘  └─────────────────┘  └────────┬────────┘  │
│                                                      │          │
│                                              ┌───────▼───────┐  │
│                                              │     Block     │  │
│                                              │ (root block,  │  │
│                                              │  renders Head)│  │
│                                              └───────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

## Key Modules

### Core Components

| Module                     | Purpose                                           |
| -------------------------- | ------------------------------------------------- |
| `Client.js`                | Main entry component, initializes lowdefy context |
| `Context.js`               | Page context provider, manages state and requests |
| `Head.js`                  | HTML head management (title, meta)                |
| `DisplayMessage.js`        | Toast notifications and messages                  |
| `ProgressBarController.js` | Loading progress indicator                        |
| `useDarkMode.js`           | Dark mode hook (config → localStorage → OS pref)  |

### Page Instances and Navigation

The server shells (prod, e2e, dev) fetch pages by path and pass `Client` the server's match of the
shown page: `matchedPath` (no basePath, no outer slashes, still encoded) and `pathParams`, next to
`pageConfig`. `Client.js` keys the page tree by the instance key (`pageInstanceKey` from
`@lowdefy/helpers`, `{instanceKey}:{build}` for a dynamic page), so a new set of path values
remounts the tree, and `Context.js` hands `pathParams` to `getContext`. `initLowdefyContext` writes
the shown page to the path memory (`rememberPath`) on every render, before the page context is
built, so the first load's entry is there before any plugin runs; the memory itself lasts the
session, across a dev config reload. The router's location (`createRouter`) is
`{ path, pathname, search }` and names no page: the page comes from the server, and is read back
from the path memory. The auth callbacks resolve their targets with `resolveTarget` (so they take
`pathParams`) and write a page target to the path memory (`rememberTarget`) before the push.

### Block Rendering (`/block/`)

| Module      | Purpose                                         |
| ----------- | ----------------------------------------------- |
| `Block.js`  | Renders individual blocks with their components |
| (in engine) | Block state, events, and lifecycle              |

### API Communication

| Module                 | Purpose                                   |
| ---------------------- | ----------------------------------------- |
| `createCallRequest.js` | Creates function to call data requests    |
| `createCallAPI.js`     | Creates function to call custom endpoints |
| `request.js`           | HTTP request utilities                    |

These live in `@lowdefy/client-core` (see Client core).

### Keyboard Shortcuts

| Module                     | Purpose                                                 |
| -------------------------- | ------------------------------------------------------- |
| `createShortcutManager.js` | Global keyboard shortcut listener lifecycle (tinykeys)  |
| `createShortcutBadge.js`   | ShortcutBadge React component for visual key indicators |

**ShortcutManager lifecycle:** Initialized on page context creation → walks block tree to collect all shortcuts → registers a single global keydown listener via tinykeys → checks block visibility lazily per handler → destroyed on context change/unmount.

**ShortcutBadge** is registered in `initLowdefyContext.js` as a component (alongside Icon and Link). Blocks receive it via props and render it next to titles/labels. It detects the platform (Mac vs Windows/Linux) and renders modifier symbols accordingly (⌘/⇧/⌥ on Mac, Ctrl/Shift/Alt elsewhere).

See [keyboard-shortcuts.md](../architecture/keyboard-shortcuts.md) for the full data flow.

### Context Initialization

| Module                   | Purpose                                                   |
| ------------------------ | --------------------------------------------------------- |
| `initLowdefyContext.js`  | Sets up the global lowdefy context                        |
| `createHandleError.js`   | Error handler with dedup, server round-trip (client-core) |
| `setupLink.js`           | Configures navigation links                               |
| `createLinkComponent.js` | Creates the Link component for navigation                 |
| `createIcon.js`          | Creates the `Icon` component that renders `IconData`      |

### Authentication (`/auth/`)

Handles auth state and session management on the client.

### Icons (`createIcon.js`)

`createIcon({ icons, loadAllIcons })` returns the `Icon` component that blocks receive as `components.Icon`, and that HTML `data-icon` renders through `registerHtmlEnhancements`. `icons` is `types.icons`: a plain map from icon names (semantic `edit`, set `Pencil`, qualified `lucide:Pencil`) to `IconData`. In dev and e2e it is the build-generated `plugins/icons.js`, every icon the app uses. The production server fills it per page (each page's types module carries its own icons) and passes `loadAllIcons` to `Client`, which loads the app-wide `plugins/icons.js` into the same map:

```javascript
{ node: [['path', { d: 'M21.174 6.812…' }], ['path', { d: 'm15 5 4 4' }]], size: 24, attrs: { … } }
```

The build resolves names and bakes set `attrs` into the data, so the client does a plain `Icons[name]` lookup on every render (never at creation, so dev can add names to the same object later).

**Rendering.** The data renders as children of lucide-react's generic `Icon`, with `icon={{ node: [], size, width, height }}` giving the viewBox. `renderNodes` walks the node tree recursively with index keys, because lucide-react's own `iconNode` renderer drops nested children. The `<svg>` sits inside `@ant-design/icons`' `Icon` through a stable `IconHost`, so the DOM stays `span.anticon > svg.lucide` and antd component CSS still spaces icons.

**Props.**

- `size`, `strokeWidth` and `nonScalingStroke` are per-icon props over the `LucideProvider` defaults. `Client.js` sets the provider from `lowdefy.theme.icons`, read at render because `createIcon` runs before the theme is set. The build writes the defaults into `theme.json`, so there are no client fallbacks.
- `nonScalingStroke` is read with `useLucideContext()` and set as `vector-effect` on each shape, because children bypass lucide-react's handling.
- `color` and `rotate` go through CSS (`color`, `transform`), so they work for stroke and fill sets alike.
- An empty title sets `aria-hidden="true"`; a non-empty one renders a `<title>` child. The Icon block generates titles from names (`ArrowLeftRight` → "Arrow left right"); HTML icons pass `title: ''`.
- `spin` swaps in the spinning `loading` icon. An unknown name renders `icon-missing` in red. Both are semantic names, so aliases and sets restyle them.
- With `loadAllIcons`, the first miss of a name renders an empty `<svg>` with the icon's props (same box, no fallback flash) and calls it; every pending icon re-renders when it settles. After one successful load a missing name is unknown and renders `icon-missing` at once. A failed load renders `icon-missing`; the loader logs it and clears itself, so a later miss retries.

**antd chrome.** `Client.js` also wraps the page in a nested `ConfigProvider` whose icon keys (`modal.closeIcon`, `alert.successIcon`, `collapse.expandIcon`, `button.loadingIcon`, …) are `<Icon>` elements with semantic names. Message, Notification and ConfirmModal render through `App.useApp()` holders above `Client`, so the message and notification helpers set `icon` and `closeIcon` on each call instead.

See [plugin-system.md](../architecture/plugin-system.md#icon-sets) for how the build resolves names.

## The Lowdefy Context

The `lowdefy` object is the central context passed through the app:

```javascript
lowdefy = {
  // User session
  user: { id, email, roles, ... },

  // Navigation
  router: router,
  Link: LinkComponent,

  // Configuration
  home: { pageId, configured },
  menus: [...],
  urlQuery: { ... },

  // Internal
  _internal: {
    blockComponents: { ... },    // Loaded block components
    displayMessage: fn,          // Show toast messages
    callRequest: fn,             // Call data requests
    callEndpoint: fn,            // Call API endpoints
    handleError: fn,             // Error handler with dedup, server round-trip, display
    logger: browserLogger,       // Shared browser logger (createBrowserLogger)
    storage: { appKey, userKey, clearUserStorage, clearUserStorageOnOwnerChange },
    ...
  }
}
```

## Browser Storage

Every key Lowdefy writes to `localStorage` is namespaced by app, because storage is shared by every app on an origin: `appStorageKey({ basePath, name, slug })` (`@lowdefy/helpers`) gives `lowdefy:<slug>:<basePath>:<name>`. The server templates use it for the pre-hydration dark mode script, `App.jsx` for the dark mode and locale preferences, and `src/storage/createStorage.js` in `@lowdefy/client-core` for `lowdefy._internal.storage`, over the host's `storage` store.

A person's data (Search recent searches, Table persisted views) goes under a user key: `lowdefy:<slug>:<basePath>:lowdefy_user:<encoded user id>:<name>`, with an empty id for an anonymous visitor. `lowdefy_` is a reserved prefix for `SetLocalStorage` keys, so no author key reads as a user key. User keys are removed:

- by `Logout`, after the sign-out succeeds and before it navigates (`clearUserStorage({ keepUserId: null })`);
- by `initLowdefyContext` on every render, when any user key belongs to someone other than the user now signed in (`clearUserStorageOnOwnerChange`). This covers a session that ended without `Logout` (the page reloads signed out) and another person signing in on the browser.

Clearing also removes the `lowdefy_scroll` session storage entry; device preferences and the build reload markers stay. Blocks reach the keys through `methods.getAppStorageKey(name)` and `methods.getUserStorageKey(name)` (also on loading skeleton methods), actions through `methods.getAppStorageKey(name)` (engine `getActionMethods`). `useDarkMode` and `useLocale`, and `GetLocalStorage`, move a value found under the old bare key to the app key on first read. The dark mode preference is published as `window.__lowdefy_darkModePreference`, which `SetDarkMode`, `_media: darkModePreference` and the header toggles read instead of storage.

## Page Context

Each page has its own context (from `@lowdefy/engine`):

```javascript
context = {
  // State containers
  state: { ... },              // Form/input values
  requests: { ... },           // Request responses

  // Internals
  _internal: {
    RootAreas: { ... },        // Block tree
    onInitDone: boolean,       // Initialization complete
    ...
  }
}
```

## Client Rendering Flow

```
1. Client receives props from server
         │
         ▼
2. initLowdefyContext()
   - Set up auth, router, components
   - Initialize display message handler
         │
         ▼
3. Render ProgressBarController
   - Shows loading state during transitions
         │
         ▼
4. Render DisplayMessage
   - Toast notification container
         │
         ▼
5. Render Context (page context provider)
   - Creates page context via @lowdefy/engine
   - Handles onInit events
   - Manages state
         │
         ▼
6. Wait for onInitDone
         │
         ▼
7. Render root Block
   - Renders Head (the page title) from the root block's properties, so the
     title follows every update of the page block
   - Recursively renders block tree
   - Each block gets its component and props
```

## Design Decisions

### Why Separate Client and Engine?

**Client** handles React-specific concerns:

- Component rendering
- DOM interactions
- Router integration
- HTTP requests

**Engine** handles framework-agnostic logic:

- State management
- Operator evaluation
- Action execution
- Event handling

This separation allows potential non-React implementations.

### Why Context Per Page?

Each page gets isolated context because:

- State doesn't leak between pages
- Clean slate on navigation
- Memory efficient (old context garbage collected)
- Predictable behavior

### Why Global Lowdefy Object?

The `lowdefy` object provides:

- Shared configuration across all blocks
- Single source for auth state
- Centralized navigation
- Common utilities

Blocks receive it as a prop, not via React context, for performance.

## Integration Points

- **@lowdefy/engine**: Provides state management and actions
- **@lowdefy/layout**: Provides layout components. Container.js, InputContainer.js, etc. pass `classNames.block`/`styles.block` to BlockLayout, and layout components accept `className`/`style` props instead of the deprecated `makeCssClass`/`blockStyle`/`areaStyle` pattern.
- **@lowdefy/block-utils**: Block helper utilities
- **Block plugins**: Actual UI components
- **`@lowdefy/client/adapters`**: History-API router, Link and Head components the server packages pass in as `router` and `Components`

## Event Flow Example

```
User clicks button
       │
       ▼
Block fires onClick event
       │
       ▼
@lowdefy/engine executes actions
       │
       ├──► SetState action
       │    Updates context.state
       │    Triggers re-render
       │
       ├──► Request action
       │    Calls createCallRequest()
       │    HTTP to /api/request
       │    Response stored in state
       │
       └──► Navigate action
            Calls lowdefy.router.push()
            Client unmounts, new page loads
```
