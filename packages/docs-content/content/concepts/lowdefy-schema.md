# Lowdefy App Schema

A Lowdefy app is written as YAML or JSON files, which are combined together using the [`_ref`](/_ref) operator when the app is built into a configuration object that describes the app. This object has different sections that describe different parts of the Lowdefy app.

> A good understanding of YAML is needed before starting with Lowdefy. If you don't have any experience using YAML, you can find a good introduction video <a href = "https://www.youtube.com/watch?v=cdLNKUoMc6c">here</a>.

The root schema for a Lowdefy app is:
- `lowdefy: string`: __Required__ - The Lowdefy version number that the app uses. This is required and cannot be a reference to another file.
- `name: string`: A name for the application.
- `version: string`: The version number of the app that you are building. This is optional and allows you indicate the version of your app.
- `slug: string`: A kebab-case identifier for the app, available via the [`_app`](/_app) operator. Must match the pattern `^[a-z][a-z0-9]*(-[a-z0-9]+)*$` (lowercase letters and digits, hyphen-separated, must start with a letter).
- `description: string`: A free-form description of the app.
- `license: string`: A [SPDX license ID](https://spdx.org/licenses/). You can use this to indicate the project's license if you are licensing your project under a specific software license. If you wish to indicate to others that you do not grant the right to use your project, you can use `UNLICENSED` for this field. How you share your Lowdefy config is up to you.
- `cli: object`: An object with configuration for the CLI.
- `config: object`: An object with app configuration like the home page pageId.
- `auth: object` An object with authentication and authorization configuration.
- `global: object`: A data object that can be accessed anywhere in the app using the [`_global`](/_global) operator.
- `events: object`: App events, `onInit` and `onInitAsync`, that run once each time the app loads in the browser. See [App events](/events-and-actions#app-events).
- `connections: object[]`: An array of [`connection`](/connections-and-requests) objects.
- `plugins: object[]`: An array of `plugin` objects to customize and add block types.
- `modules: object[]`: An array of module entries. Each module references a reusable configuration package distributed via GitHub or local file paths. See [Modules](/modules) for details.
- `menus: object[]`: An array of menu objects.
- `pages: object[]`: An array of page objects.

All of the above fields (along with the framework version and the build git SHA) are also available at runtime via the [`_app`](/_app) operator.

Pages are made up of blocks. Blocks have the following basic schema:
- `id: string`: An identifier for a block.
- `type: string`: __Required__ - This is the block type identifier and defines which block will render.
- `properties: object`: The settings passed to a block component.
- `layout`: Control how the block will be rendered in the page flow, or in other words, how the block is placed in relation to other blocks. See [layout](/layout-overview) for more details.
- `blocks: array`: An array of blocks to render within this block.

Find the more detailed block schema [here](/blocks).

> <h3> YAML file extensions </h3>
<p> Both files with the <code>.yaml</code> and <code>.yml</code> file extensions are supported as YAML files. </p>
<h3> JSON instead of YAML </h3>
<p> Since you can reference JSON files, you can build your app using JSON instead of YAML files. The <code>lowdefy.yaml</code> file needs to be a YAML file, but all other configuration can be in referenced JSON files. It also makes sense to use JSON instead of YAML if you are generating configuration using code. </p>

## Config

The config object has the following properties:

- `environments: object`: The deployment environments of the app, keyed by name (for example `prod`, `staging`, `local`). Each build is for one of them, named by the `LOWDEFY_ENVIRONMENT` environment variable, and the current environment supplies the defaults for everything environment-specific. See [Deployment environments](/deployment-environments). Each environment has:
  - `url: string`: The deployment origin, for example `https://staging.example.com`. Default for the auth canonical URL (`BETTER_AUTH_URL`) and the MCP resource URIs, notification links and logos (`RenderNotification` `serverUrl`), and where crons are forwarded to.
  - `cron.secret: string`: The **name** of the Lowdefy secret holding this environment's `CRON_SECRET` — a plain string, not a `_secret` operator (environment settings are resolved at build time, where `_secret` is not evaluated). The value is read at runtime from `LOWDEFY_SECRET_<name>` on the deployment that forwards. An environment with a `cron.secret` has its schedules forwarded to it from the environment Vercel fires crons on.
  - `cron.enabled: boolean`: Set `false` to register no cron jobs for this environment. Defaults to `true`.
  - `email.filter: object`: The delivery filter (`replaceAddress`, `allowlist`, `regex`) applied to every `SMTPMailSend` and `SendGridMailSend` request in this environment, unless the connection sets its own `filter` (`filter: false` on a connection turns filtering off).
  - `email.enabled: boolean`: Set `false` to send no email from `SMTPMailSend` and `SendGridMailSend` requests in this environment (auth emails still send). Defaults to `true`.
  - `sentry.enabled: boolean`: Set `false` to turn Sentry off, server and client, in this environment. Defaults to `true`.
  - `guards: object`: Pin secrets and environment variables to a pattern kept in config. `guards.secrets` maps a Lowdefy secret name (`LOWDEFY_SECRET_<name>`) and `guards.env` an environment variable name to a regular expression; in this environment the build fails unless each value matches (a missing value fails too), so changing a guarded value also takes a config change. See [Guards](/deployment-environments).
  - `posthog.enabled: boolean`: Set `false` to turn PostHog off in this environment: `PostHogInit` behaves as `enabled: false` (no key needed) and every PostHog action is a no-op. Defaults to `true`.
- `environment: string`: The name of the environment this build is for, used when the `LOWDEFY_ENVIRONMENT` environment variable is not set; the variable always wins. When `environments` is declared it must be one of its names. Server log lines carry it as `environment`, `_app: environment` reads it, and Sentry reports under it unless `logger.sentry.environment` is set.
- `basePath: string`: Set the base path to serve the Lowdefy application from. This will route all pages under `https://example.com/<base-path>/<page-id>` instead of the default `https://example.com/<page-id>`. The basePath value must start with "/".
- `homePageId: string`: The id of the page that will load when a visitor navigates to the home route, in other words, when the visitor navigates to `yourdomain.com` or `yourdomain.com/`. The home page cannot have placeholders in its [`path`](/page-paths).
- `dependencyTracking: boolean`: Defaults to `true`. The browser re-evaluates only the blocks whose inputs changed (the state paths, requests and globals their operators read) instead of every block on the page after each change. Set to `false` to evaluate every block on every update, as earlier versions did.
- `experimental: object`: Opt in to features that are not yet stable. An experimental feature may change, or be removed, in a minor release. The build fails on a key it does not know.
  - `mobile: boolean`: Build the `mobile` section, so the app runs as a native iOS and Android app, and allow `offline` on requests. Defaults to `false`. See [Mobile Apps](/mobile-apps).
- `requestTimeout: number`: Maximum time in milliseconds a request may run before the server returns a timeout. This protects against requests that hang on an upstream call (database, SMTP, an external API) running all the way to the host's function limit — important on serverless platforms that bill by execution duration. Defaults to `30000` (30 seconds). Set to `0` to disable. Agent streaming routes are exempt, since they are long-lived by design.
- `security: object`: Opt-in browser security settings. See [Security](#security) below.
  - `contentSecurityPolicy: boolean | object`: Send a Content-Security-Policy header with app pages. Set `true` for the default policy, or an object with:
    - `reportOnly: boolean`: Send the policy as `Content-Security-Policy-Report-Only`, so the browser reports what it would block without blocking it. Defaults to `false`.
    - `directives: object`: Sources to add to the default policy, keyed by directive name, for example `script-src: ['https://www.googletagmanager.com']`.
- `trustedProxies: string[]`: IP addresses and CIDR ranges (for example `10.0.0.0/8`) of the reverse proxies and load balancers in front of a self-hosted server. The server takes each request's client address from its connection, and reads `X-Forwarded-For` only when that connection comes from a trusted proxy, skipping trusted hops from the right. Auth rate limits, sessions and request logs use this address. Defaults to none, so a client cannot choose its own address. Not used on Vercel, where the platform supplies the client address. See [Behind a reverse proxy](/docker#behind-a-reverse-proxy).

## Security

### Content Security Policy

A [Content-Security-Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) tells the browser which scripts, styles, images and connections a page may use. It is off by default. Turn it on with `config.security.contentSecurityPolicy`:

```yaml
config:
  security:
    contentSecurityPolicy: true
```

The server then sends this policy with every page:

| Directive | Sources |
| --------- | ------- |
| `default-src` | `'self'` |
| `script-src` | `'self'` and a nonce |
| `style-src` | `'self' 'unsafe-inline'` |
| `img-src` | `'self' data: blob:` |
| `font-src` | `'self' data:` |
| `connect-src` | `'self' https://api.lowdefy.net`, and the page's own websocket origin when the app has websockets |
| `object-src` | `'none'` |
| `base-uri` | `'self'` |
| `frame-ancestors` | `'self'` |

Each page render draws a new random nonce. Lowdefy's own inline scripts, and every `<script>` and `<style>` element in [`app.html.appendHead` and `app.html.appendBody`](/custom-html), carry it, so they keep running. Inline scripts added to the page any other way, and inline event handler attributes such as `onclick` in appended HTML, are blocked. Styles allow `'unsafe-inline'`, because some antd components add style elements and style attributes that cannot carry a nonce (the scroll lock of a modal or drawer, text area auto size, watermarks). `connect-src` lists `https://api.lowdefy.net`, where the browser sends Lowdefy usage data.

#### Report only first

Turning the policy on can block something an app relies on, such as an analytics script or images from another host. Send it report-only first: the browser logs each violation to the console, and blocks nothing.

```yaml
config:
  security:
    contentSecurityPolicy:
      reportOnly: true
```

Open the app's pages, look for `Content Security Policy` messages in the browser console, add the sources they name, and remove `reportOnly` once the console is clean.

#### Adding sources

`directives` adds sources to the default policy. Each key is a directive name and each value is a list of sources; sources are added to the defaults, never replace them, and a directive the defaults do not set is added. A source is written as the browser expects it, so keywords keep their single quotes.

```yaml
config:
  security:
    contentSecurityPolicy:
      directives:
        script-src:
          - https://www.googletagmanager.com
        connect-src:
          - https://www.google-analytics.com
        img-src:
          - https://images.example.com
        frame-src:
          - https://www.youtube.com
```

Some features need an extra source:

- Templates rendered in the browser with nunjucks (the `_nunjucks` operator, and `html` templates in selector options and table cells) compile to JavaScript, and need `"'unsafe-eval'"` in `script-src`. Blocks that can render these templates load nunjucks with the page, which logs an `eval` violation even when no template is used.
- Images, fonts, frames and API calls on other hosts need those hosts in `img-src`, `font-src`, `frame-src` and `connect-src`.

Adding `'unsafe-inline'` to `script-src` leaves the nonce off that directive, since browsers ignore `'unsafe-inline'` when a nonce is present.

The policy applies to `lowdefy dev` too, so problems show while developing.

## Auth

The auth object is used to configure user authentication, and has the following properties:

- `adapter: object`: Configure a database adapter.
- `api: object`: Configure which APIs should be protected.
- `authPages: object`: Configure pages like the sign in page used by authentication flows.
- `callbacks: object[]`: Configure callback functions.
- `debug: boolean`: Can be set to false to disable auth debugging if the log level is set to debug.
- `events: object[]`: Configure event functions.
- `pages: object`: Configure which pages should be protected.
- `providers: object[]`: Configure authentication providers.
- `session: object`: Configure session.
- `theme: object`: Configure theme for default authentication pages.
- `userFields: object`: Map data from the provider to the user object.
- `advanced: object`: Set advanced authentication options.

See more about how user authentication and authorization [here](/users-introduction).

## Global

In a Lowdefy app, you can define global variables in the __global__ object, which can be accessed using the [`_global`](/_global) operator, and modified using the [`SetGlobal`](/SetGlobal) action. This is a good place to store data or configuration that is used over various pages throughout the app, for example, user preferences that can be modified using `SetGlobal` on one page and easily referenced on all others.

The app [`events`](/events-and-actions#app-events) `onInit` and `onInitAsync` run once each time the app loads, before the first page's own events, and are a good place to set global values, for example user settings fetched with a [`CallAPI`](/CallAPI) action.

## Connections

In a Lowdefy app you can integrate with other services like API's or databases using `connections` and `requests`. Use connections to configure the settings to a service, for example, settings such as urls or [`secrets`](/secrets) like passwords or API keys. Requests use connections to interact with external services, for example, inserting a data record or executing a query on a database, or simply calling an API end-point.

See more about how `connections` and `requests` are used together [here](/connections-and-requests).

## Plugins

The plugins section is used to configure which plugin packages should be used in the app. It contains an array of plugin definitions, which have the following properties:

- `name: string`: The name of the package. If published to npm, this is the name under which the package is published on npm.
- `version: string`: An npm or pnpm version specifier of the package to use.
- `typePrefix: string`: A prefix to append to all types exported by the package to prevent type name clashes.

A phone app's shell lists the plugins that add native code to it under `mobile.shells[].plugins`, each at an exact version. A package in both lists must have the same version. See [Shell plugins](/cli#shell-plugins).

## Mobile

> **Experimental.** The `mobile` section builds only when `config.experimental.mobile` is `true`.

The `mobile` section declares the pages, menus, home page, app events and shells a native iOS and Android app shows. See [Mobile Apps](/mobile-apps).

## Menus

Menu objects describe links to pages, within the app or external. Menu lists are filtered to only show pages that the user is authorized to see as a result of public, private or [role based access controlled (RBAC)](/roles) pages. Blocks such as [PageSiderMenu](/PageSiderMenu) render menu links. If no menu defined, a default menu is created, containing links to all pages defined in the app.

See more about how menu objects are used and defined [here](/menus).

## APIs

API objects define server-side endpoints that execute routines i.e. sequences of steps and control structures that run on the server with access to connections, secrets, and server-side operators.

Each API should have an `id` that is unique among all APIs in the app. Each API is called from the client using the [`CallAPI`](/CallAPI) action with the `endpointId` parameter matching the API's id.

APIs must have a `routine` that defines the execution logic. The routine executes sequentially by default and returns a response to the client through [`:return`](/:return) or [`:reject`](/:reject) control statements.

By default, APIs are public and can be accessed without authentication, just like pages. To require authentication or restrict access to specific roles, APIs must be configured in the `auth` section of your `lowdefy.yaml` file.

See the [APIs documentation](/lowdefy-api) for more information on how to use and define them.

## Pages

Pages in a Lowdefy app are actually just blocks, the building blocks of a Lowdefy app, with a few extra restrictions and features.

Each page should have an `id` that is unique among all pages in the app. Each page is served with the `pageId` as the url route. That is, if a page is created with id `page1`, it will be served at `domain.com/page1`. Module pages use the path `/{entryId}/{pageId}` — for example, a page `users-list` in a module entry `team-users` is served at `domain.com/team-users/users-list`.

A page can set `path` to be served at an address other than its id, with placeholders for values such as a record id: a page with `path: tickets/{space}/{ticket_id}` is served at `domain.com/tickets/support/1234`, and reads `support` and `1234` with the [`_path_params`](/_path_params) operator. A path that starts with a placeholder must be quoted, like `path: '{space}/tickets/{ticket_id}'`. The page's `id` stays its identity in auth config, menus and links. See [Page paths](/page-paths).

If `properties.title` is set on a page block, the title will be set as the page title (This is the title displayed on the tabs in your browser).

Let's have a look at how to define a page and it's blocks. We can start with a simple page a card block on it. We can add a title to our card, by making use of the card block's title property. We can also add a paragraph block to our card so that it won't be so empty.

###### lowdefy.yaml
```yaml
lowdefy: LOWDEFY_VERSION

pages:
  - id: page1
    type: PageHeaderMenu
    properties:
      title: Page 1
    blocks:
      - id: content_card
        type: Card
        properties:
          title: Title
        blocks:
          - id: paragraph
            type: Paragraph
            properties:
              content: This is a paragraph on Page 1.
```

Let's add another card to our page and give it some blocks which will allow us to get input from the user.

###### lowdefy.yaml
```yaml
lowdefy: LOWDEFY_VERSION

pages:
  - id: page1
    type: PageHeaderMenu
    properties:
      title: Page 1
    blocks:
      - id: content_card
        type: Card
        properties:
          title: Title
        blocks:
          - id: paragraph
            type: Paragraph
            properties:
              content: This is a paragraph on Page 1.
      - id: input_card
        type: Card
        blocks:
          - id: text_input
            type: TextInput
            properties:
              label:
                title: Please Enter Your Name
          - id: radio_selector
            type: RadioSelector
            properties:
              label:
                title: How Are You Feeling?
                colon: false
              options:
                - label: Meh
                  value: 1
                  disabled: false
                - label: Okay
                  value: 2
                  disabled: false
                - label: Good
                  value: 3
                  disabled: false
                - label: Great
                  value: 4
                  disabled: false
                - label: Amazing Now That I'm Using Lowdefy
                  value: 5
                  disabled: false
```

In order to build our page further, we will need to add more blocks. Let's leave this page as is and add another page, with it's own card block containing a title block and a paragraph block.

###### lowdefy.yaml
```yaml
lowdefy: LOWDEFY_VERSION

pages:
  - id: page1
    type: PageHeaderMenu
    properties:
      title: Page 1
    blocks:
      - id: content_card
        type: Card
        properties:
          title: Title
        blocks:
          - id: paragraph
            type: Paragraph
            properties:
              content: This is a paragraph on Page 1.
      - id: input_card
        type: Card
        blocks:
          - id: text_input
            type: TextInput
            properties:
              label:
                title: Please Enter Your Name
          - id: radio_selector
            type: RadioSelector
            properties:
              label:
                title: How Are You Feeling?
                colon: false
              options:
                - label: Meh
                  value: 1
                  disabled: false
                - label: Okay
                  value: 2
                  disabled: false
                - label: Good
                  value: 3
                  disabled: false
                - label: Great
                  value: 4
                  disabled: false
                - label: Amazing Now That I'm Using Lowdefy
                  value: 5
                  disabled: false
  - id: page2
    type: PageHeaderMenu
    properties:
      title: Page 2
    blocks:
      - id: content_card
        type: Card
        properties:
          title: Title
        blocks:
          - id: paragraph
            type: Paragraph
            properties:
              content: This is a paragraph on Page 2.
```

In order to keep files neat and generally easier to read and understand, we suggest making use of references and templating.

## References and templates

References and templates have the following use cases:

- Splitting out the config for readability and code navigation.
- Splitting out a piece of config in order to use the exact same config in multiple places.
- Using a reference with variables to make use of a shared piece of config with dynamic variables.
- Using a `.njk` file to create config files using the Nunjucks templating language.
- Using resolver and transformer functions to create Lowdefy config using Javascript functions.

References can be used anywhere in the configuration, as long as the configuration resolves to comply with the Lowdefy app schema. Templating can be taken further by referencing [Nunjucks](https://mozilla.github.io/nunjucks/) template files by simply adding .njk to the file extensions, for example, .yaml.njk. Nunjucks templates hydrate variables at build time, before the yaml is parsed, enabling Nunjucks features like for-loops and if-statements.

See more about references and templates [here](/references-and-templates).

## Suppressing Build Validation with ~ignoreBuildChecks

The `~ignoreBuildChecks` property suppresses build-time validation errors and warnings. Suppression cascades down to all descendant config objects.

### Syntax

```yaml
# Suppress all checks for this object and descendants
~ignoreBuildChecks: true

# Suppress only specific check types
~ignoreBuildChecks:
  - state-refs
  - types
```

### Available Check Slugs

Every build error or warning from a check that the build prints shows its slug after the error name, so the slug to silence is on screen:

```
[ConfigWarning · state-refs] _state references "dynamicState" but no block with id "dynamicState" exists
```

| Slug | What it suppresses |
|------|-------------------|
| `state-refs` | Undefined `_state` reference warnings |
| `payload-refs` | Undefined `_payload` reference warnings |
| `step-refs` | Undefined `_step` reference warnings |
| `link-refs` | Invalid Link action page reference warnings, and `data-page-id` links in HTML to pages that do not exist (per node: the object or array that holds the HTML string) |
| `request-refs` | Invalid Request action reference warnings |
| `connection-refs` | Nonexistent connection ID references |
| `callapi-refs` | Invalid CallAPI action endpoint reference warnings |
| `callapi-internal-refs` | CallAPI actions targeting InternalApi endpoints |
| `dynamic-endpoint-refs` | Invalid Dynamic block endpoint reference warnings |
| `websocket-refs` | Invalid websocket action reference warnings |
| `callmethod-refs` | CallMethod actions targeting blocks not defined on the page |
| `icons` | Unresolvable icon name warnings |
| `native-ignored` | Properties set on a mobile page that the native block ignores |
| `types` | All type validation (blocks, operators, actions, requests, connections) |
| `schema` | JSON schema validation errors |
| `secrets` | Environment variable names that are not set in the build environment |
| `payload-schema` | Requests on public pages and public endpoints that read `_payload` with no `payloadSchema`. See [Payload safety](/connections-and-requests#build-warnings) |
| `payload-expression` | `_payload` values in MongoDB aggregation expressions, where a string starting with `$` is read as a field, and `_payload` under a `payloadOperators` allowed path in a `filter`, `query` or `pipeline` |
| `plugin-checks` | Every plugin build check rule, and the plugin schema check |
| `plugin-schema` | Block properties, action params and operator params that break their plugin schema |

### Plugin Schema Checks

The build also checks each block's `properties`, each action's `params` and each operator's params against the schema the plugin ships for that type, after `_ref` and `_build` operators resolve. Config that breaks a schema gives a warning with the type, the field and its file and line:

```
[ConfigWarning · plugin-schema] Block "Button" property "colr" is not allowed.
[ConfigWarning · plugin-schema] Operator "_if" required param "test" is missing.
```

A value an operator gives at runtime is not checked, since the build cannot know it: `columns: { _state: columns }` passes where the schema wants an array. Keys still are, so a missing `test` or a misspelt key reports even when its neighbours are operators. Connections and requests are checked by the server on every call, not by the build.

Schema findings are warnings, unless the plugin makes them errors. List `plugin-schema` in `~ignoreBuildChecks` to silence them on a node and its descendants; `plugin-checks` and `--skip-plugin-checks` cover them too.

### Plugin Check Rules

Plugins can ship build check rules for their operators, blocks, actions, requests and connections. A plugin rule's id is its slug: list it in `~ignoreBuildChecks` to silence that one rule, or list `plugin-checks` to silence every plugin rule. `true` silences plugin rules too.

A plugin's rules run once the plugin is installed. When a build uses a plugin that is not installed yet, `lowdefy build` and `lowdefy dev` install it and build again, so its rules run on a fresh checkout too. To skip every plugin rule for one run, pass `--skip-plugin-checks` to `lowdefy build`, `lowdefy dev` or `lowdefy journeys scope`.

```yaml
# Silence one plugin rule on this block and its descendants
~ignoreBuildChecks:
  - if-test

# Silence every plugin rule on this block and its descendants
~ignoreBuildChecks:
  - plugin-checks
```

Check slugs are kebab-case: lowercase letters and digits joined by single dashes.

The `@lowdefy/operators-js` plugin ships these rules:

| Slug | Level | What it checks |
|------|-------|----------------|
| `if-test` | error | An `_if` needs its condition under `test`. `_if: { _eq: [1, 1], then: a, else: b }` fails the build; write `_if: { test: { _eq: [1, 1] }, then: a, else: b }`. Params that are one operator, such as `_if: { _state: ifParams }`, pass. |

### Example: Dynamic State

Custom blocks can register state at runtime using `methods.registerEvent`. Since this state doesn't exist during build, you can suppress the validation warning:

###### pages/custom-feature.yaml
```yaml
blocks:
  - id: custom_block
    type: CustomBlock
    properties:
      onClick:
        _state: dynamicState  # Created by block at runtime
        ~ignoreBuildChecks: true  # Suppress all build checks
```

Without `~ignoreBuildChecks`, the build would warn:
```
[ConfigWarning · state-refs] _state references "dynamicState" but no block with id "dynamicState" exists
```

### Example: Page-Level Suppression

Suppression cascades to all children, so you can set it on a page to affect all blocks:

```yaml
pages:
  - id: dynamic-page
    type: Box
    ~ignoreBuildChecks:
      - state-refs  # Only suppress state reference warnings
    blocks:
      - id: block1
        type: TextInput
        properties:
          value:
            _state: dynamicField  # No warning (inherited from page)
```

### Example: Custom Plugin Types

When using custom plugin types that aren't registered, you can suppress type validation:

```yaml
blocks:
  - id: custom_block
    type: MyCustomBlock  # Custom type not in registry
    ~ignoreBuildChecks:
      - types
    properties:
      title: Hello
```

> **Note:** `~ignoreBuildChecks` only affects build-time validation. Runtime errors still occur if references don't exist. Only use this for references you know will be valid at runtime.

## Lowdefy versions and version updates

Lowdefy is versioned using semantic versioning, with a three part version number, with the form `major.minor.patch`. Lowdefy is under active development and is widely used in enterprise projects. New features and fixes are published on a regular basis, see our [changelog](https://github.com/lowdefy/lowdefy/blob/main/CHANGELOG.md) for the latest release notes.

[TODO]: <> (# TODO: Add roadmap, for whats to expect next.)

To update the version of your app, change the `lowdefy` version field in the `lowdefy.yaml` file, and redeploy the app. You might also need to make some changes to your app configuration to be compatible with the new version.

Patch updates only contain fixes, and you should be safe to update to a patched version without any changes to your app. Since we are actively developing new features, most releases will be minor version updates, and patches won't be made to older versions.

Minor version changes include new features. At this stage, since the project is still in early development, they might also have minor breaking changes to individual blocks, actions, operators or connections. Please check the [changelog](https://github.com/lowdefy/lowdefy/blob/main/CHANGELOG.md) to see if any configuration changes are needed before updating.

Major version updates may include major breaking changes or architecture changes. You might need to make more changes to your configuration to be compatible with the new version. We don't intend to release major versions regularly, and try to minimize breaking changes.
