# Dynamic Page Content

Dynamic page content lets parts of a page — or a whole page — be resolved on the server at page load. You place a `Dynamic` block on a page and point it at an [API endpoint](/lowdefy-api). When the page is requested, the server calls the endpoint's routine in-process, the routine returns block config, and the server validates that config and splices it into the page before responding. The client renders the result like any other page.

Dynamic page content is useful when the structure of a page depends on runtime data:

- A dashboard whose sections depend on the user's role, plan, or feature flags.
- A form generated from a workflow definition stored in a database.
- A product page whose layout comes from a CMS record.
- Table views, kanban columns, or navigation derived from tenant configuration.

For content where only the _data_ changes, use [requests](/connections-and-requests) — they are cached, re-fetchable, and don't reset page state. Reach for dynamic page content when the _blocks themselves_ need to change per request.

## How It Works

1. A user requests a page containing a `Dynamic` block.
2. The server checks page authorization as usual, then calls the endpoint configured on each `Dynamic` block — in-process, no HTTP. The endpoint's own auth is also checked against the user's session.
3. The routine executes with a payload containing the block's `params`, the `pageId`, the `blockId`, and the page request's `urlQuery` and `pathParams`.
4. The routine returns `{ blocks: [...] }` — ordinary Lowdefy block config.
5. The server builds and validates the returned blocks: block, action and operator types must be in the app's client bundle, block properties are validated against each block type's schema, and `Request` actions must reference requests defined statically on the page.
6. The validated blocks become the `Dynamic` block's content, and the page is sent to the client.

If resolution fails, the `Dynamic` block renders its `fallback` slot (or nothing) and the error is logged on the server — the page still loads. Set `required: true` to fail the whole page request instead.

## The Dynamic Block

```yaml
- id: insights
  type: Dynamic
  properties:
    endpointId: resolve_insights # Required. The endpoint that resolves this content.
    params: # Optional. Static values passed to the endpoint.
      area: insights
    required: false # Optional. true fails the page load on resolution failure.
    types: # Optional. Extra types the endpoint may return.
      blocks:
        - Statistic
  slots:
    fallback: # Optional. Rendered when resolution fails.
      blocks:
        - id: insights_unavailable
          type: Html
          properties:
            html: Insights are unavailable right now.
```

`params` must not contain operators — the page config is static. Runtime values belong in the endpoint routine, which reads the payload with `_payload` and the session with `_user`.

A page that should be entirely dynamic is just a page whose body is a single `Dynamic` block.

## The Resolver Endpoint

The endpoint is a normal API endpoint. Use `type: InternalApi` so it has no HTTP route — it is then only callable by the server itself.

The endpoint receives this payload:

- `params: object` - The `Dynamic` block's `params`, verbatim.
- `pageId: string` - The page being resolved.
- `blockId: string` - The `Dynamic` block's id.
- `urlQuery: object` - The query parameters of the page request.
- `pathParams: object` - The values of the placeholders in the page's [`path`](/page-paths), as strings. `{}` for a page without placeholders.

The routine must return an object with a `blocks` array:

```yaml
api:
  - id: resolve_insights
    type: InternalApi
    auth:
      public: false
    payloadSchema:
      type: object
      properties:
        params:
          type: object
          properties:
            area:
              type: string
    routine:
      - id: get_sections
        type: MongoDBFind
        connectionId: mongodb
        properties:
          query:
            roles:
              $in:
                _user: roles
            area:
              _payload: params.area
      - :return:
          blocks:
            _array.map:
              on:
                _step: get_sections
              callback:
                _function:
                  __object.assign:
                    - id:
                        __args: 0.section_id
                      type: Statistic
                      properties:
                        title:
                          __args: 0.title
                        value:
                          __args: 0.value
```

All operators registered on the server — including shared operators like `_state`, `_if` and `_string` — are evaluated during `:return` (`_state` reads the routine's own `:set_state` state). To defer an operator to the client instead, prefix it with one extra underscore, the same convention `_function` bodies use for `__args`:

```yaml
- :return:
    blocks:
      - id: greeting
        type: Html
        properties:
          html:
            __state: name_input # unescaped to `_state` — evaluates on the client
```

The server strips one leading underscore from `__`-prefixed keys in the returned config, so `__state` reaches the client as `_state` and binds to page state like any static block. Client-only operators (`_request`, `_global`, ...) have no server implementation and need no escaping, but the `__` form works for them too and is the consistent style.

> **Never place `_secret` in returned block config.** It evaluates during `:return` and the resulting value ships to the browser.

### Data in the returned config is literal

While a Dynamic block's endpoint evaluates its `:return`, data read at runtime stays data. That covers step results, the payload, routine state, `:for` items, and values built from data, such as `_json.parse` of a stored string. Three rules apply:

- **Data cannot carry operators.** No operator may return a value that contains operators. A record holding `{ _request: ... }` or `{ __state: ... }` fails resolution, and the block renders its fallback. The error names the operator and where in its result the operator was found.
- **Data cannot be a block or an action.** Without a [dynamic blocks policy](#dynamic-blocks-policies), every block and action in the returned content must be written in the `:return` config. Data may fill values inside those blocks (an id, a title, a type, a list of options), but a block or action that is itself data an operator returned, or a copy of it, fails resolution. To render stored block config, check it with a `ValidateDynamic` step under a policy.
- **Data cannot become an operator by merging.** An object from data that `_object.assign` merges with other config must not be left with an operator key alone, for example next to a key whose value is a function or evaluates to undefined on the client.

Data may nest at most 200 levels deep; deeper data fails resolution with an error saying so. Only keys that name one of the app's operators count as operators. Data such as a search hit's `{ _score: 0.5 }` or `{ _source: { ... } }` stays data.

Write client operators in the `:return` config itself. Only operators that pass their own already-checked params through — `_if`, `_switch`, `_if_none`, `_get`, `_args`, `_function`, `_log`, `_array` and `_object` (except `_object.fromEntries` and `_object.defineProperty`) — may return them, so mapping data rows into blocks with `_array.map` and `_function` works as shown above.

These patterns return config through data and fail resolution:

- **Blocks built up in routine state** (`:set_state` in a loop, then `_state` in `:return`). Build the list inside `:return` with `_array.map` or `_array.concat`.
- **Blocks returned by a nested endpoint** and read with `_step`. Share block config with `_ref` instead.
- **A `:for` over a literal list of block configs**, read with `_item`. Map the list inside `:return`.
- **Blocks built by `_js`.** Return the data from them and map it into blocks inside `:return`.
- **Stored block config returned as it is**, whether read directly, picked out with `_get`, or copied or extended by an `_array.map` callback (`__args: 0`, `__object.assign`). Put the Dynamic block under a policy and return the content through `ValidateDynamic` (see [Rendering stored content under a policy](#rendering-stored-content-under-a-policy)).

## Using urlQuery in the Routine

The page request's query string is forwarded to the resolver as `urlQuery` in the payload. A page loaded as `/products?category=shoes&sort=price` resolves with `urlQuery: { category: 'shoes', sort: 'price' }`:

```yaml
api:
  - id: resolve_products
    type: InternalApi
    payloadSchema:
      type: object
      properties:
        urlQuery:
          type: object
          properties:
            category:
              type: string
            sort:
              enum: [price, name, created_at] # a field name: list the ones the user may sort by
    routine:
      - id: get_products
        type: MongoDBFind
        connectionId: mongodb
        properties:
          query:
            category:
              _payload: urlQuery.category
          options:
            sort:
              - - _payload: urlQuery.sort
                - 1
      - :return:
          blocks:
            - id: product_count
              type: Html
              properties:
                html:
                  _string.concat:
                    - 'Found '
                    - _array.length:
                        _step: get_products
                    - ' products in "'
                    - _payload: urlQuery.category
                    - '"'
```

The URL query is the one part of this payload the visitor writes, so type each value the routine reads in the endpoint's `payloadSchema`, with an `enum` for a value used as a field name, such as `sort` above. A URL query key that starts with `$` is refused before the routine runs: the block renders its fallback and the server logs a warning, or the page request answers `400` when the block is `required`. An endpoint that must accept such keys declares `payloadOperators: { allow: [urlQuery] }`.

The resolver executes on every navigation to the page — a menu link, a `Link` action (including to the same page), or the browser back and forward buttons all re-resolve the content on the server. Dynamic page config is never served from a client cache.

## Using pathParams in the Routine

On a page with a [`path`](/page-paths), the values of its placeholders are forwarded as `pathParams`, next to `urlQuery`. A page with `path: forms/{form_id}`, loaded as `/forms/F-17`, resolves with `pathParams: { form_id: 'F-17' }`, read with `_payload: pathParams.form_id`. Each set of values gets its own page instance, but a page with a `Dynamic` block still starts fresh on every visit.

## Client Bundle Types

The client bundle is fixed at build time — resolved content can only use block, action and operator types the build included. Types used on static pages are always available. To use a type that appears _only_ in dynamic content, declare it on the `Dynamic` block:

```yaml
- id: insights
  type: Dynamic
  properties:
    endpointId: resolve_insights
    types:
      blocks:
        - Statistic
        - EChart
      actions:
        - CopyToClipboard
      operators:
        - _number
```

The build bundles declared types into the client. If a routine returns a type that is not in the bundle, resolution fails with a clear error instead of a silently broken page.

## Dynamic Blocks Policies

A dynamic blocks policy, declared under `policies.dynamicBlocks` in `lowdefy.yaml`, lets a Dynamic block render block config that is stored as data — a form built by a form builder, or config a model generated — within limits the app declares. The policy lists what the content may use. Anything unlisted fails, and the policy is checked twice with the same function: by a `ValidateDynamic` step before the content is stored, and on every page get before the content renders.

```yaml
policies:
  dynamicBlocks:
    - id: generated_form
      blocks:
        - Title
        - Paragraph
        - TextInput
        - Selector
      actions:
        - SetState
        - CallAPI
      operators:
        - _state
        - _eq
        - _if
      endpoints:
        - submit_form_response
      links:
        pages:
          - form_submitted
        origins:
          - https://example.com
      state: form
```

| Key             | Default   | Meaning                                                                                                              |
| --------------- | --------- | -------------------------------------------------------------------------------------------------------------------- |
| `id`            | required  | Policy id, referenced by Dynamic blocks and steps.                                                                   |
| `blocks`        | required  | Block types the content may use. `Dynamic` cannot be listed.                                                         |
| `actions`       | `[]`      | Action types the content may use.                                                                                    |
| `operators`     | `[]`      | Client operator names. `_string` allows every `_string` method. `_operator` cannot be listed.                        |
| `endpoints`     | `[]`      | Endpoints a `CallAPI` action in the content may call.                                                                |
| `requests`      | `[]`      | Page requests a `Request` action may call. The build checks every page that hosts the policy defines them.           |
| `links.pages`   | `[]`      | Page ids the content may link to. A link by app path, like `/form_submitted`, is matched to its page.                |
| `links.origins` | `[]`      | Exact origins (`https://example.com`) the content may link to or load from.                                          |
| `state`         | none      | When set, input block ids, `SetState` keys and `_state` reads must sit under this state path.                        |
| `html`          | `false`   | When `false`, no string may contain HTML tag syntax, except text a block draws as escaped text and data (see below). |
| `limits`        | see below | `depth` (10), `blocks` (500), `bytes` (262144) and `actionsPerEvent` (20). They can be raised, not removed.          |

Besides the lists, a policy requires literal values wherever the content names a target: `properties`, `style`, events and action lists; the params of `Link`, `CallAPI`, `Request` and `SetState`; every `_state` key; and every `pageId` and URL.

The policy checks a value as a URL where it is used as a link or a source: `href`, `src`, `url`, `Link` params, markdown links and CSS `url()`. There it must be an app path or use a listed origin, so `javascript:`, `data:` and off-site links and images are refused. A block's properties schema marks which properties hold a URL (see [Plugins](/plugins-introduction)), so a URL property is checked whatever it is called, such as `Search` `indexUrl` or `QRCode` `icon`; every value no schema marks, including action params and the properties of blocks that mark none, is checked by its key (`url`, `href`, `src`, ...). URLs are read as the browser reads them, so surrounding spaces and embedded tabs or newlines do not hide one.

Everywhere else a URL is plain text:

- **Text a block draws.** A block's properties schema marks how it draws a string (`textKind`). In a property it draws as HTML, such as a `Descriptions` item value, a `Paragraph` content, an input `title` or a `Selector` option label, a whole URL, a markdown link, a word starting with `//` and (unless the policy allows HTML) a CSS `url()` are words, since nothing there reads them as a link. The `html` rule still applies there, so text a block draws as HTML shows as written only when it is HTML-escaped (`&lt;` for `<`, `&amp;` for `&`). In a property it draws as escaped text, such as a `ControlledList` title, tag syntax is words too. When the policy allows HTML, a link or source attribute (`href`, `src`, `srcset`) in any string not drawn as escaped text is judged as a link or source, as a `url` or `src` property is.
- **Object keys and slot names.** A block can draw a key as well as a value: the keys of a `Descriptions` `items` object are its labels, and `Tabs` and `Collapse` draw slot names as titles. No schema marks how a key is drawn, so every object key and every slot or area name keeps every check a string no schema marks gets: the `html` rule and every URL check. Keys in data are not checked, since data is never drawn.
- **State.** When the policy sets a `state` path, `SetState` values, such as a form's prefill, are data: no block property can read state (properties are literal). A URL or tag syntax in them is text, and only the operator rules apply. Without a `state` path the content may write any page state, so its `SetState` values keep every check. A value bound to an input in the content whose value is an object, such as a rich text editor, an upload or a table input, keeps every check, since those inputs draw parts of their value as markup, links or images. The content may read data state (`SetState` values, and the state of an input whose option values or rows are data) only in a `CallAPI`'s params, an action's `skip`, a `SetState` value, or an `:if` or `:case` condition. A `_state` read of it anywhere else, such as a `DisplayMessage`'s content, fails with `policy.state`. The page around the Dynamic block owns the state under the policy's `state` path: anything there that draws it as HTML or follows it as a link must treat it as untrusted input, whatever the policy's `html` setting.
- **Option values.** A `Selector` or `MultipleSelector` option `value` beside a `label` is data (`textKind: data`); the `label` is drawn as HTML. An option without a `label` draws its `value` as HTML in its place, so that value keeps every check.
- **Table cells.** When every column of a `Table` or `TableLight` draws its cell as text (`text`, `email`, `phone`, `number`, `currency`, `percent`, `progress`, `rating`, `date`, `datetime`, `boolean`, `tag`, `tags`, `status` or `json`, or no type), its `data` rows are data. A `url`, `link`, `relation`, `image`, `avatar`, `people`, `html`, `buttons` or `menu` column draws or follows row values, a `cell.colorFrom` reads a row field into a colour, and an `expandable.template` draws row fields as HTML, so their table's rows keep every check.

A value no schema marks, such as a `Markdown` content, may be drawn as markdown, a style or a link, so it keeps every check: a whole value counts as a URL when it starts with a scheme the browser loads or runs (`http:`, `https:`, `data:`, `javascript:`, ...) or with two slashes (`//`, or `\\` and the mixed forms, which the browser reads the same way). A reference such as `INC:42` or a format such as `HH:mm` is text.

> With `html: false`, an operator that builds strings (`_string`, `_uri`, `_base64`, `_json`) can still assemble HTML at render time from content that passed the check. The build warns when a policy lists one. Leave them out of policies for generated content.

### Rendering stored content under a policy

Put the policy on the Dynamic block, and return the content through a `ValidateDynamic` step with the same policy. Data stays literal in a Dynamic endpoint (see [Data in the returned config is literal](#data-in-the-returned-config-is-literal)); the blocks of a `ValidateDynamic` step that passed with the block's policy are the one exception.

```yaml
pages:
  - id: form
    type: PageHeaderMenu
    blocks:
      - id: generated
        type: Dynamic
        properties:
          endpointId: get_form_blocks
          policy: generated_form
      - id: submit
        type: Button
        properties:
          title: Submit
        events:
          onClick:
            - id: save
              type: CallAPI
              params:
                endpointId: submit_form_response
                payload:
                  answers:
                    _state: form

api:
  - id: get_form_blocks
    type: InternalApi
    payloadSchema:
      type: object
      required: [urlQuery]
      properties:
        urlQuery:
          type: object
          required: [formId]
          properties:
            formId:
              type: string
    routine:
      - id: get_form
        type: MongoDBFindOne
        connectionId: forms
        properties:
          query:
            _id:
              _payload: urlQuery.formId
      - id: check
        type: ValidateDynamic
        properties:
          policy: generated_form
          blocks:
            _step: get_form.blocks
      - :return:
          blocks:
            _step: check.blocks
```

The policy's types are bundled into the page, so a Dynamic block with `policy` does not declare `properties.types`. Content that breaks the policy at page get renders the fallback, and the log lists each violation.

### Checking generated content

A generator calls `ValidateDynamic` with `throwOnInvalid: false` and feeds the errors back to the model. Each error has a `path` into the submitted content, a `rule` and a `message`. `DescribeDynamicPolicy` returns what the policy allows, with the properties schema of each block and the params schema of each action and operator, to build the prompt from. See [Validating Dynamic Content As A Routine Step](/lowdefy-api#validating-dynamic-content-as-a-routine-step).

## Rules and Limitations

- **No `requests` in resolved content.** Request artifacts are written at build time. Resolved blocks reference requests defined statically on the page via `Request` actions, or call endpoints with `CallAPI`.
- **Nesting is allowed** — resolved content may contain further `Dynamic` blocks, up to 5 levels deep.
- **Page state resets per visit.** Dynamic pages build a fresh context on every navigation, since the server may resolve different content each time. Keep cross-navigation state in `_global` or `_url_query`.
- **Endpoint auth always applies.** A public page pointing at a role-protected endpoint renders the fallback for users without the role — useful for role-gated sections.
- **Data cannot carry operators or be blocks.** Operators in step results, payload or state returned into `:return` fail resolution, and so do blocks and actions that are data, except the blocks of a `ValidateDynamic` step under the block's policy. See [Data in the returned config is literal](#data-in-the-returned-config-is-literal) and [Dynamic Blocks Policies](#dynamic-blocks-policies).
- **`blockId` namespace is shared.** Resolved blocks share the page's state namespace, so `_state` binds across static and dynamic blocks. Keep blockIds unique, as on any page.
