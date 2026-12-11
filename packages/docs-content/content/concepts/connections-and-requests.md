# Connections and Requests

In a Lowdefy app you can integrate with other services like API's or databases using `connections` and `requests`. Connections configure the settings to the external service, and often contain parameters like connection strings, urls and secrets like passwords or API keys. Requests are used to interact with the connection, such as inserting a data record, executing a query or calling an API end-point.

> Sensitive information like passwords or API keys are often required to use external services. The <a href = "./_secret">_secret</a> operator should be used to reference these secrets, they should never be coded directly in your app, or committed to source control.

To implement requests, the following steps are required:
- Define a connection.
- Define a request.
- Call the request using a [Request](/Request) action.
- Use returned data by making use of the [_request](/_request) operator.

## Connections

Connections are defined at the root of your Lowdefy configuration, in the `connections` array. Each connection must have an `id`, a `type`, and `properties` defining the connection. Operators in connection properties are evaluated every time a request is called.

The schema for a Lowdefy connection is:

- `id: string`: __Required__ - A unique identifier for the connection. This is used by requests to specify which connection to use.
- `type: string`: __Required__ - The connection type to be used.
- `properties: object`: The settings passed to the connection. __Operators are evaluated__.

###### Connections definition example:
```yaml
lowdefy: 8.0.0
connections:
  - id: connection1
    type: ConnectionType1
    properties:
      # ...
  - id: connection2
    type: ConnectionType2
    properties:
      # ...
pages:
  # ...
```

Our goal is to make connections for everything. As the Lowdefy community grows, we will continue to develop the most requested connections. If the connection you require is not supported yet, please head over to our [new connections voting board](https://github.com/lowdefy/lowdefy/discussions/309) to request and vote for new connections.

## Requests

Requests can be defined on any block, and the results of the request can be access using the `_request` operator anywhere on the same page. Requests must have an `id`, `type`, `connectionId` field specifying the connection to use, and `properties` defining the request settings. Requests can be called using the [`Request`](/Request) action.

Data that should be passed to the request from the client can be defined in the `payload` field. Operators can be used to create the payload. An example of this would be to use the `_state` operator to include the value of an input block in the payload. The data in the payload can be accessed in the request by making use of the [`_payload`](/_payload) operator in the `properties` field. The operators defined in the properties field are evaluated on the server, while those defined in the payload field are evaluated on the client. Operators in the request are evaluated every time a request is called.

> The <code>_user</code> operator should be used under <code>properties</code> and not <code>payload</code>. This is important since operators under <code>payload</code> are evaluated on the client, and are therefore vulnerable to users with malicious intent.

The schema for a Lowdefy request is:

- `id: string`: __Required__ - A identifier for the request. It must be unique within the page the request is defined in.
- `type: string`: __Required__ - The request type to be used. It must be a type supported by the connection type.
- `payload: object`: The operators to be used inside of the request. __Operators are evaluated on the client__.
- `connectionId: string`: __Required__ - The `id` of the connection that should be used.
- `properties: object`: The settings passed to the request. Make use of [`_payload`](/_payload) operator to use operators that were evaluated in `payload` mentioned above. __Operators are evaluated on the server__.
- `payloadSchema: object`: A [JSON Schema](https://json-schema.org/) the payload must match, checked on the server before any operator in `properties` runs. See [Payload safety](#payload-safety).
- `payloadOperators: 'allow' | object`: Accept payload keys that start with `$`, which are refused by default. `allow` accepts them in the whole payload, `{ allow: [paths] }` only under the named dot paths. See [Opting out with payloadOperators](#opting-out-with-payloadoperators).

###### Requests definition example:
```yaml
id: block_with_requests
type: BlockType
requests:
  - id: request1
    type: RequestType1
    connectionId: connectionId1 # Connection with id: connectionId1 must be defined
    payload:
      field:
        _state: field
    properties:
      # ...
  - id: request2
    type: RequestType2
    connectionId: connectionId2 # Connection with id: connectionId2 must be defined
    properties:
      # ...
properties:
  # ...
```

## Payload safety

A request runs on the server with whatever payload it is sent. The page builds the payload, but every request is also an HTTP endpoint that anyone who can open the page can call with a payload of their own, and on a public page that is anyone. URL query values are parsed as JSON, so a link to `?id={"$ne":null}` makes `_url_query: id` an object, and a signed-in user who opens it sends that object from their own browser. Treat every value a request reads with `_payload` as user input.

Take this request on a public page:

```yaml
# Unsafe: no payloadSchema. Do not copy.
id: get_invitation
type: MongoDBFindOne
connectionId: invitations
payload:
  invitation_id:
    _url_query: id
properties:
  query:
    _id:
      _payload: invitation_id
```

Sent `{ invitation_id: { $ne: null } }`, it would match the first invitation, and `$regex` or `$gt` would walk the collection. Lowdefy refuses that payload, and a `payloadSchema` refuses everything else the request does not expect.

### Keys that start with `$` are refused

A payload that holds an object key starting with `$`, at any depth, is refused with a `400` before any operator runs. The message names the request and the path of the key, never its value:

```
Request "get_invitation" refuses payload keys that start with "$". Found one at "invitation_id.$ne".
```

The refusal needs no config. It applies wherever a caller's own data becomes a payload: page requests, endpoint calls from a page, an API client, an MCP client or an agent tool, link endpoints, websocket subscriptions, an agent chat's `urlQuery`, `pathParams` and shared state, and a Dynamic block's `urlQuery`. Payloads the app's own config builds on the server (`CallApi` steps, schedules, agent, MCP and auth hooks) and [webhook](/api#webhook-endpoints) bodies are not checked. See [Payload Operators](/api#payload-operators) for endpoints.

The refusal stops MongoDB operators. It does not check values: a string where a number belongs, a status the user may not set, a field name sent to a sort, an extra key, and a string starting with `$` in an aggregation expression all pass it. A `payloadSchema` checks those.

### Declare a payloadSchema

`payloadSchema` is a [JSON Schema](https://json-schema.org/) the payload must match. The server checks it after the `$` refusal and before any operator in `properties` runs, with the same Ajv instance as endpoint schemas and [`ValidateSchema` steps](/api#validating-data-as-a-routine-step).

```yaml
id: get_invitation
type: MongoDBFindOne
connectionId: invitations
payload:
  invitation_id:
    _url_query: id
payloadSchema:
  type: object
  required: [invitation_id]
  additionalProperties: false
  properties:
    invitation_id:
      type: string
properties:
  query:
    _id:
      _payload: invitation_id
```

Type every key the request reads:

- An id: `type: string` (or the `_oid` object shape for an [ObjectId](/MongoDB)), so it can never be an object or an array.
- A status, a stage or a field name a sort or column picker sends: an `enum` of the values the user may send.
- A string used in an aggregation expression: a `pattern` such as `'^[^$]'`, or wrap it in `$literal` (see [Payload values in aggregation pipelines](#payload-values-in-aggregation-pipelines)).
- An object used as a filter: list the fields it may hold under `properties`, with `additionalProperties: false`. `minProperties` alone still lets a caller filter on any field, and learn a value one guess at a time from whether records come back.
- Keys the request does not read: `additionalProperties: false`.
- A value read from the URL with [`_url_query`](/_url_query): it can be an object or an array, so type it like any other.

A payload that does not match is refused with a message that names the request, the failing location and the reason, for example:

```
Payload for request "get_invitation" does not match its payloadSchema at /invitation_id: must be string.
```

A page request is called by its own page, so its page's config built the payload: the refusal is a config error at the request, as when a page's `CallAPI` breaks an endpoint's schema. A journey that hits it fails, and outside development the page sees the generic server error. A schema Ajv cannot compile fails the build. The schema stays on the server: the page config the browser receives carries neither `payloadSchema` nor `payloadOperators`. A request shared with `_ref` carries its `payloadSchema` with it, as it carries `payload`.

### Payload values in aggregation pipelines

In an aggregation expression a string that starts with `$` is a field path and one that starts with `$$` is a variable. A payload value `"$password_hash"` placed in `$addFields`, `$project`, `$group`, `$lookup.let` or `$expr` copies the hash into the result, and `"$$ROOT"` copies the whole document. No `$` key is involved, so the refusal does not catch it. Wrap the value in `$literal`, or type it in `payloadSchema` as a non-string or a string with a `pattern`:

```yaml
id: orders_with_label
type: MongoDBAggregation
connectionId: orders
payload:
  label:
    _state: label
payloadSchema:
  type: object
  properties:
    label:
      type: string
properties:
  pipeline:
    - $match:
        org_id:
          _user: organization.id
    - $addFields:
        label:
          $literal:
            _payload: label
```

In `$match` outside `$expr`, a string is compared as a value, not read as a field path, so `$match: { status: { _payload: status } }` needs only the key typed in the schema.

### Query builders

A page that lets users choose filters, operators, fields or sorts should not send MongoDB syntax. Use a [`Table`](/Table) in server mode with [`MongoDBTableQuery`](/MongoDB): the table sends its view, and the request compiles it on the server against a `fields` allow-list, refusing fields, operators and values the allow-list does not name.

### Opting out with payloadOperators

A request or endpoint that must receive `$` keys opts out on itself. There is no app or connection setting.

```yaml
# The whole payload: a query builder sending MongoDB syntax
payloadOperators: allow

# Named dot paths only: relayed data that is stored, never used as a query
payloadOperators:
  allow:
    - messages
    - context.schema
```

- `payloadOperators: allow` accepts `$` keys anywhere in the payload. The caller can then send any MongoDB syntax the request passes on: `$where` and `$function` run JavaScript on the database server, `$lookup` inside a pipeline reads other collections, and a filter can match on any field. Use it only when the request reads nothing the caller may not see.
- `payloadOperators: { allow: [paths] }` accepts `$` keys only under the named dot paths, and everything below them. A path through an array applies to every element. Next to an allowed `messages`, `conversationId: { $ne: null }` is still refused. Use it for data the request stores and never uses as a query, such as an agent chat's messages.

The build warns (`payload-expression`) when a `_payload` under an allowed path sits in a `filter`, `query` or `pipeline` property.

### Other connections

The `$` refusal answers MongoDB operators only. Raw SQL in [Knex](/Knex) requests, [Elasticsearch](/Elasticsearch) query bodies and [`AxiosHttp`](/AxiosHttp) URLs built from `_payload` are covered by `payloadSchema` alone. Type each value, give a string spliced into a URL or query a `pattern` or an `enum`, and pass Knex values as bindings rather than joining them into the SQL.

### Build warnings

Two build warnings point at payloads worth checking. Both name the request or endpoint and its config location, and neither fails the build.

- `payload-schema`: a request on a public page, or a public endpoint that is not an `InternalApi` or a webhook, reads `_payload` and declares no `payloadSchema`. On a public page there is no sign-in and no tenant wall, so any value the request does not expect reads data. Fix it by declaring a `payloadSchema`. A later release will make this an error in production builds.
- `payload-expression`: a `_payload` value sits in a MongoDB aggregation expression (an expression stage, `$expr`, `$lookup.let`, `$graphLookup.startWith`, or an update pipeline), where a string starting with `$` is likely read as a field reference, or a `_payload` under a `payloadOperators` allowed path sits in a `filter`, `query` or `pipeline`. Fix it with `$literal`, or by typing the key in `payloadSchema` as a non-string or a string with a `pattern`. An object or array counts as typed only when everything it can hold is: an array whose `items` are typed, or an object with `additionalProperties: false` whose properties are all typed. It is a heuristic: it does not follow `_step`, `_state`, `_item` or operator wrappers around `_payload`, and it never becomes an error.

Silence either on purpose on one request or endpoint with [`~ignoreBuildChecks`](/lowdefy-schema):

```yaml
id: search_public_listings
type: MongoDBAggregation
connectionId: listings
~ignoreBuildChecks:
  - payload-schema
```

## Request Action

The `Request` action calls a request, or if used during an `onInit` event, calls those requests while a page loads. Read more about the `Request` action [here](/Request).

###### Call a single request:
```yaml
- id: call_one_request
  type: Request
  params: request1
```

## _request operator

The `_request` operator returns the response value of a request. If the request has not yet been called, or is still executing, the returned value is `null`. Read more about the `_request` operator [here](/_request). For more detailed information about a request, the [_request_details](/_request_details) operator can be used.

###### Using a request response:
```yaml
_request: my_request
```

## General Example

###### lowdefy.yaml
```yaml
lowdefy: 8.0.0

connections:
  - id: connection1
    type: ConnectionType1
    properties:
      # ...

pages:
  - id: page1
    type: PageHeaderMenu
    properties:
      title: Page 1
    requests:
      - id: request1
        type: RequestType1
        connectionId: connection1
        properties:
          # ...
    events:
      onInit:
        - id: call_request
          type: Request
          params: request1
    blocks:
      - id: content_card
        type: Card
        blocks:
          - id: paragraph
            type: Paragraph
            properties:
              content:
                _request: request1
```

## Working Example

For this example, a connection to [{JSON}Placeholder](https://jsonplaceholder.typicode.com/) will be used.
To create this `connection`, define the connection as follows in the `lowdefy.yaml` file:

###### lowdefy.yaml
```yaml
lowdefy: 8.0.0

connections:
  - id: my_api
    type: AxiosHttp
    properties:
      baseURL: https://jsonplaceholder.typicode.com

pages:
  - id: home
    type: PageHeaderMenu
```

To use this connection, a `request` must be defined, which references the corresponding `connectionId`. A request to get the list of users can be added to the home page as follows:

###### lowdefy.yaml
```yaml
lowdefy: 8.0.0

connections:
  - id: my_api
    type: AxiosHttp
    properties:
      baseURL: https://jsonplaceholder.typicode.com

pages:
  - id: home
    type: PageHeaderMenu

    requests:
      - id: get_users
        type: AxiosHttp
        connectionId: my_api
        properties:
          url: /users
```

This request should be called when the page is mounted. To do this, the [`Request`](/Request) action will be used during the `onMount` event of the home page[`PageHeaderMenu`](/PageHeaderMenu) block.

###### lowdefy.yaml
```yaml
lowdefy: 8.0.0

connections:
  - id: my_api
    type: AxiosHttp
    properties:
      baseURL: https://jsonplaceholder.typicode.com

pages:
  - id: home
    type: PageHeaderMenu

    requests:
      - id: get_users
        type: AxiosHttp
        connectionId: my_api
        properties:
          url: /users

    events:
      onMount:
        - id: fetch_get_users
          type: Request
          params: get_users
```

A block can be added to the page, that can use or display the data returned by this request. The [`_request`](/_request) operator is used to get the the results of the request.
In this example, a [`Selector`](/Selector) block will be added. The [`_array.map`](/_array) operator is used to get the data in a form that can be used by the Selector.

###### lowdefy.yaml
```yaml
lowdefy: 8.0.0

connections:
  - id: my_api
    type: AxiosHttp
    properties:
      baseURL: https://jsonplaceholder.typicode.com

pages:
  - id: home
    type: PageHeaderMenu

    requests:
      - id: get_users
        type: AxiosHttp
        connectionId: my_api
        properties:
          url: /users

    events:
      onMount:
        - id: fetch_get_users
          type: Request
          params: get_users

    blocks:
      - id: user_id
        type: Selector
        properties:
          title: Select a User
          options:
            _array.map:
              - _request: get_users.data
              - _function:
                  label:
                    __args: 0.name
                  value:
                    __args: 0.id
```

To get the posts made by the selected user, a new request should be created and called once the value of the Selector changes.
To do this, create a new request that will make use of a `payload` to get the posts with the selected user id. Add an `onChange` event on the `Selector` block, during which the new request is called.

###### lowdefy.yaml
```yaml
lowdefy: 8.0.0

connections:
  - id: my_api
    type: AxiosHttp
    properties:
      baseURL: https://jsonplaceholder.typicode.com

pages:
  - id: home
    type: PageHeaderMenu

    requests:
      - id: get_users
        type: AxiosHttp
        connectionId: my_api
        properties:
          url: /users
      - id: get_posts
        type: AxiosHttp
        connectionId: my_api
        payload:
          id:
            _state: user_id
        payloadSchema:
          type: object
          required: [id]
          properties:
            id:
              type: integer
        properties:
          url:
            _string.concat:
              - /users/
              - _payload: id
              - /posts

    events:
      onMount:
        - id: fetch_get_users
          type: Request
          params: get_users

    blocks:
      - id: user_id
        type: Selector
        properties:
          title: Select a User
          options:
            _array.map:
              - _request: get_users.data
              - _function:
                  label:
                    __args: 0.name
                  value:
                    __args: 0.id
        events:
          onChange:
            - id: fetch_get_posts
              type: Request
              params: get_posts
```

Set the data from the result of this request in state by using the [`SetState`](/SetState) action. To display the posts, make use of a [`List`](/List) block. In this `List` block, display the data returned of each post in a [`Markdown`](/Markdown) block.
This is done as follows:

###### lowdefy.yaml
```yaml
lowdefy: 8.0.0

connections:
  - id: my_api
    type: AxiosHttp
    properties:
      baseURL: https://jsonplaceholder.typicode.com

pages:
  - id: home
    type: PageHeaderMenu

    requests:
      - id: get_users
        type: AxiosHttp
        connectionId: my_api
        properties:
          url: /users

      - id: get_posts
        type: AxiosHttp
        connectionId: my_api
        payload:
          id:
            _state: user_id
        payloadSchema:
          type: object
          required: [id]
          properties:
            id:
              type: integer
        properties:
          url:
            _string.concat:
              - /users/
              - _payload: id
              - /posts

    events:
      onMount:
        - id: fetch_get_users
          type: Request
          params: get_users

    blocks:
      - id: user_id
        type: Selector
        properties:
          title: Select a User
          options:
            _array.map:
              - _request: get_users.data
              - _function:
                  label:
                    __args: 0.name
                  value:
                    __args: 0.id
        events:
          onChange:
            - id: fetch_get_posts
              type: Request
              params: get_posts
            - id: set_posts
              type: SetState
              params:
                posts:
                  _request: get_posts.data

      - id: posts
        type: List
        blocks:
          - id: posts.$
            type: Markdown
            style:
              padding: 10
            properties:
              content:
                _string.concat:
                  - |
                    ```yaml
                  - _custom_yaml_stringify:
                      - _state: posts.$
                  - |
                    ```

```

### TLDR
  - `connections` define links to other services, like connecting to a database. They are defined at the root of the lowdefy configuration.
  - `requests` use connections to make a call to the connected external services.
  - Use the `payload` object on a request to pass data such as state values from the app client to the server as required.
  - Declare a `payloadSchema` that types every value the request reads with `_payload`: a caller can send any payload.
  - Use the [`_secret`](/_secret) operator to reference API keys or other secrets as required - do not code secrets into your config or commit secrets to your config source control.
