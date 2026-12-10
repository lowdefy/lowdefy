Lowdefy APIs allow you to create custom server-side API endpoints within your Lowdefy application. These endpoints can execute complex server-side logic, orchestrate multiple database or external API calls, perform data transformations, and implement business workflows that require server-side processing.

APIs are particularly useful when you need to:

- Coordinate multiple requests in a specific sequence.
- Implement complex business logic that should run on the server.
- Transform or aggregate data from multiple sources.
- Create reusable endpoints that can be called from multiple pages.
- Build webhook endpoints for external services.
- Serve private files at stable links, such as inline images.
- Keep sensitive operations and data on the server.

## How Lowdefy APIs Work

Lowdefy APIs are defined at the root level of your configuration, similar to connections and pages. Each API endpoint consists of a `routine` i.e. a sequence of steps and control structures that define the execution flow. When an API endpoint is called from the client using the [`CallAPI`](/CallAPI) action, the routine executes on the server with access to connections, secrets, and server-side operators.

The API execution flow:

1. Client calls the API endpoint using the [`CallAPI`](/CallAPI) action with an optional payload.
2. Server checks authorization based on the auth configuration in `lowdefy.yaml`.
3. Server refuses a payload with keys that start with `$` (see [Payload Operators](#payload-operators)) and checks it against the endpoint's [`payloadSchema`](#payload-schema), if it declares one.
4. The endpoint routine executes sequentially (or in parallel where specified).
5. Each step can make requests to connections, transform data, or control flow.
6. The endpoint returns a response to the client.

## API Endpoint Definition

API endpoints are defined in the `api` array at the root of your Lowdefy configuration. Each endpoint should have an `id` that is unique among all API endpoints in the app. The `endpointId` is used by the [`CallAPI`](/CallAPI) action to specify which endpoint to execute.

The schema for a Lowdefy API is:

- `id: string`: **Required** - A unique identifier for the API endpoint.
- `type: string`: **Required** - Either `Api` (callable from client pages and other endpoints) or `InternalApi` (callable only from other endpoints, not from client pages).
- `routine: array/object`: **Required** - The routine to execute. **Operators are evaluated**.
- `async: boolean`: **Optional** - Respond with `{ accepted: true }` immediately and run the routine in the background. See [Async Endpoints](#async-endpoints).
- `payloadSchema: object`: **Optional** - A JSON Schema every payload sent to this endpoint must match. Declaring it turns validation on for every caller, and it is required before an endpoint can be exposed as an MCP or agent tool. See [Payload Schema](#payload-schema).
- `payloadOperators: 'allow' | object`: **Optional** - Accept payload keys that start with `$` from outside callers, which are refused by default. `allow` accepts them in the whole payload, `{ allow: [paths] }` only under the named dot paths. Not allowed on a webhook endpoint. See [Payload Operators](#payload-operators).
- `webhook: boolean`: **Optional** - Make this endpoint a third-party webhook receiver — it takes the HTTP request raw instead of the CallAPI envelope. See [Webhook Endpoints](#webhook-endpoints).
- `link: boolean`: **Optional** - Serve this endpoint at a stable link: a `GET` on `/api/endpoints/<endpointId>/<path>` runs the routine as the signed-in caller and redirects to the URL it returns. See [Link Endpoints](#link-endpoints).
- `schedules: array | object`: **Optional** - Cron schedules that run the routine on a timer. See [Scheduled Endpoints](#scheduled-endpoints-cron). Each item is an object with a `cron` expression and an optional `payload` object. With `config.environments` declared, `schedules` can instead be an object keyed by environment name (plus an optional `default`), see [Schedules per environment](#schedules-per-environment).

###### API definition example:

```yaml
lowdefy: '{{ version }}'

connections:
  - id: users
    type: MongoDBCollection
    properties:
      collection: users
      databaseUri:
        _secret: MONGODB_URI

api:
  - id: get_user_data
    type: Api
    payloadSchema:
      type: object
      required: [user_id]
      properties:
        user_id:
          type: string
    routine:
      - id: fetch_user
        type: MongoDBFindOne
        connectionId: users
        properties:
          query:
            user_id:
              _payload: user_id
      - :return:
          _step: fetch_user

pages:
  # ... your pages
```

## Authentication and Authorization

Lowdefy APIs use the same [authorization configuration](/protected-pages-apis) as pages. By default, API endpoints are public (accessible without authentication), just like pages. Authorization is configured in the `auth.api` section of the `lowdefy.yaml` file.

Unlike requests which are defined on a specific page and inherit the authorization of the page they are defined on, API endpoints can be called from any page in the app. Thus they do not inherit the authorization of the page they are called from, and authorization should be configured separately.

```yaml
lowdefy: '{{ version }}'

auth:
  # Configure which APIs require authentication
  api:
    protected: true
    public:
      - health_check
    roles:
      admin:
        - admin_api
        - manage_users
      manager:
        - manager_reports
        - team_data

api:
  # Your API definitions
  # ...
```

## Scheduled Endpoints (Cron)

An endpoint can declare `schedules` to run its routine on a timer instead of (or in addition to) being called from the client. This is currently supported on [Vercel deployments](/vercel), where each schedule becomes a native Vercel cron job.

```yaml
api:
  - id: purge_stale_conversations
    type: Api
    schedules:
      - cron: '0 6 * * *'
        payload: { mode: full }
      - cron: '*/15 * * * *'
        payload: { mode: incremental }
    payloadSchema:
      type: object
      required: [mode]
      properties:
        mode:
          enum: [full, incremental]
    routine:
      - id: purge
        type: MongoDBDeleteMany
        connectionId: conversations
        properties:
          filter:
            stale: true
            purge_mode:
              _payload: mode
```

Each schedule item has:

- `cron: string`: **Required** - A 5-field cron expression (`minute hour day-of-month month day-of-week`), evaluated in **UTC**. Named values like `MON`/`JAN` are not supported, and day-of-month and day-of-week are mutually exclusive (one must be `*`). Cron expressions must be unique within an endpoint.
- `payload: object`: **Optional** - The payload passed to the routine for this schedule, available via the `_payload` operator. Different schedules can pass different payloads to the same routine.

When a schedule fires, the routine runs as a **system context**: there is no authenticated user, so `_user` is `undefined`. The routine still has full access to connections, requests, operators and secrets — write scheduled routines so they do not depend on a logged-in user. Because cron delivery is best-effort and not retried, design scheduled routines to be idempotent.

To test a scheduled routine locally, run it as a system context with the dev server's `lowdefy_run_endpoint` MCP tool with `system: true` — see [Docs for AI Agents](/ai-agent-docs#running-endpoints).

See [Deploy with Vercel](/vercel) for how schedules become cron jobs, how to secure them with `CRON_SECRET`, and the applicable plan limits.

### Schedules per environment

Vercel fires cron jobs only on the **production** deployment, so a staging or develop deployment never runs its schedules on its own. Declare your deployment environments once under [`config.environments`](/deployment-environments) and set `LOWDEFY_ENVIRONMENT` on each deployment. Every environment with a `cron.secret` has its schedules registered on production too; when one fires, production pings that environment's own `/api/cron/<endpointId>` at its `url` (fire-and-forget) so the environment runs its own code. `cron.secret` is the **name** of a Lowdefy secret, a plain string — not a `_secret` operator.

```yaml
config:
  environments:
    prod:
      url: https://example.com # Vercel fires crons here
    staging:
      url: https://staging.example.com
      cron:
        secret: STAGING_CRON_SECRET # Lowdefy secret holding staging's CRON_SECRET
    develop:
      url: https://develop.example.com
      cron:
        secret: DEVELOP_CRON_SECRET
        enabled: false # register no crons for develop
```

With environments declared, `schedules` can be keyed by environment name. A `default` list applies to every environment that has no entry of its own, and an empty list turns the crons off for that environment:

```yaml
api:
  - id: purge_stale_conversations
    type: Api
    schedules:
      default:
        - cron: '*/15 * * * *'
      staging:
        - cron: '0 * * * *' # hourly on staging
      develop: [] # off on develop
    routine: []
```

A plain array still works and applies to every environment. Environment names in `schedules` must be declared in `config.environments` (`default` is reserved). A build with no current environment runs the `default` schedules. This shape also works through module vars: a module endpoint with `schedules: { _module.var: tick_schedule }` needs no change — the app sets `tick_schedule: { default: [...], staging: [...] }` in its module vars (a module var that pins `type: array` for its schedule var must drop the pin to accept the keyed form).

The production deployment needs one secret per forwarded environment: the environment variable `LOWDEFY_SECRET_<secret name>` (for example `LOWDEFY_SECRET_STAGING_CRON_SECRET`) set to that environment's `CRON_SECRET`. Forwarded requests carry the firing cron in `x-vercel-cron-schedule` and the environment name in `x-lowdefy-cron-environment`; the target resolves its own schedules from those. See [Deployment environments](/deployment-environments) for the other environment settings and [Deploy with Vercel](/vercel) for the routes involved.

## Payload Schema

An endpoint can declare a `payloadSchema` — a [JSON Schema](https://json-schema.org/) describing the payload it accepts. A declared schema is a contract, not documentation: **every** payload is validated against it before the routine starts, whatever the caller is — the [`CallAPI`](/CallAPI) action from a page, an MCP `tools/call`, an [agent tool call](/ai-agent-docs), a nested `CallApi` from another endpoint (including a [detached](#detached-endpoint-calls) one), or a scheduled run's `schedule.payload`. Every `_payload` read in the routine can then rely on the shape.

```yaml
api:
  - id: create_order
    type: Api
    payloadSchema:
      type: object
      required: [sku, quantity]
      properties:
        sku: { type: string }
        quantity: { type: number, minimum: 1 }
    routine:
      - id: insert
        type: MongoDBInsertOne
        connectionId: orders
        properties:
          doc:
            sku:
              _payload: sku
            quantity:
              _payload: quantity
```

The schema runs on the same Ajv instance as [`ValidateSchema` steps](#validating-data-as-a-routine-step), with the same formats and keywords. A page request can declare one too; [Payload safety](/connections-and-requests#payload-safety) says what to type: an `enum` for a status or field name, a `pattern` such as `'^[^$]'` for a string used in an aggregation expression, and `additionalProperties: false` for an object used as a filter.

A payload that does not match is refused before the routine runs, with a message naming the endpoint, the failing location and the reason, for example:

```
Payload for endpoint "create_order" does not match its payloadSchema at /quantity: must be number.
```

The reason says what would be accepted where the schema says it: an `enum` miss lists the allowed values, an `additionalProperties: false` miss names the unexpected properties, and a `pattern` miss quotes the pattern. When a location fails both its `type` and one of `enum`, `pattern`, `required` or `additionalProperties`, that keyword is reported. Further failures are counted at the end, e.g. `(and 2 more)`.

```
Payload for endpoint "create_order" does not match its payloadSchema at /status: must be equal to one of the allowed values (draft, placed).
Payload for endpoint "create_order" does not match its payloadSchema at (root): must NOT have additional properties (colour).
```

Who built the payload decides what kind of error the refusal is.

- **An outside caller** sent it: an API client calling `POST /api/endpoints/<endpointId>` without naming a page, an MCP tool call, or an agent tool call (the model wrote the arguments). The refusal is the caller's mistake, not a fault: a `UserError`, logged at warn level only and never reported as a server error.
  - The REST call answers `400` with `{ name: 'UserError', message }`.
  - The MCP tool call answers `isError: true` carrying the same message, so the model can correct the arguments and retry.
  - The agent tool call surfaces the message to the model as a tool error.
- **The app's own config** built it: a page's [`CallAPI`](/CallAPI) action, a nested `CallApi` step (including a [detached](#detached-endpoint-calls) one), a Dynamic block's endpoint, an auth or agent hook, or a scheduled run's `schedule.payload`. The config breaks its own endpoint's contract, so the refusal is a `ConfigError`: logged as a server error with its config location, and a journey that triggers it fails.
  - A page's `CallAPI` fails with the `ConfigError`; its `catch` actions see `_error.name` as `ConfigError`, and outside development the message is the generic server error message.
  - A nested `CallApi` step fails its routine, a detached target fails its run, and a scheduled run fails, each with the message in the logs.

There is **no opt-out** — no `validate: false`, no strict mode, no per-caller exemption. If you do not want a payload validated, do not declare a `payloadSchema`. The schema cannot be combined with `webhook`: a webhook routine receives the raw `{ body, query, headers }` transport envelope, never the `payloadSchema` shape, so declaring both is a build error. Validate a webhook body with a [`ValidateSchema` step](#validating-data-as-a-routine-step) instead.

A public endpoint that reads `_payload` with no `payloadSchema` gets the `payload-schema` build warning, unless it is an `InternalApi` or a webhook. See [Build warnings](/connections-and-requests#build-warnings).

## Payload Operators

A payload that comes in from outside is refused when it holds an object key that starts with `$`, at any depth, before the routine runs. Such a key turns a value read with `_payload` into a MongoDB operator: sent `{ order_id: { $ne: null } }`, a `MongoDBFindOne` on `_id: { _payload: order_id }` would match the first order. The refusal needs no config, and it runs before the `payloadSchema` check.

It applies to every caller that sent its payload from outside the app's own server config: a page's [`CallAPI`](/CallAPI), an API client, an MCP tool call, an agent tool call, a [link endpoint](#link-endpoints)'s `{ path, query }`, and a websocket's check endpoint. The refusal is always a `UserError`, since the server cannot tell a payload its page built from a crafted one:

- A `CallAPI` or REST call answers `400` with the message, logged as one warning line and never reported as a server error.
- An MCP tool call answers `isError: true` with the message, and an agent tool call returns it to the model.
- A link endpoint answers `400` with no body.

The message names the endpoint and the path of the first refused key, never its value:

```
Endpoint "get_order" refuses payload keys that start with "$". Found one at "order_id.$ne".
```

Payloads the app's own config builds on the server are not checked for `$` keys: a `CallApi` step (detached or not), a scheduled run's `schedule.payload`, agent and MCP hooks, auth hooks and `CallAgent` steps. Their declared `payloadSchema` is still enforced. Webhook bodies are not checked either (see [Webhook Endpoints](#webhook-endpoints)).

An endpoint that must receive `$` keys opts out on itself with `payloadOperators`:

```yaml
api:
  # The whole payload: a query builder that sends MongoDB syntax
  - id: run_saved_report
    type: Api
    payloadOperators: allow
    routine:
      # ...

  # Named dot paths only: relayed data that is stored, never used as a query
  - id: save_thread
    type: Api
    payloadOperators:
      allow:
        - messages
    routine:
      # ...
```

- `payloadOperators: allow` accepts `$` keys anywhere in the payload. The caller can then send any MongoDB syntax the routine passes on: `$where` and `$function` run JavaScript on the database server, `$lookup` inside a pipeline reads other collections, and a filter can match on any field. Use it only when the routine reads nothing the caller may not see.
- `payloadOperators: { allow: [paths] }` accepts `$` keys only under the named dot paths and everything below them. A path through an array applies to every element. With `allow: [messages]`, `conversationId: { $ne: null }` is still refused.

A `payloadOperators` value of any other shape fails the build, and so does `payloadOperators` on a webhook endpoint. The build warns (`payload-expression`) when a `_payload` under an allowed path sits in a `filter`, `query` or `pipeline` property. For query builders, prefer a [`Table`](/Table) with [`MongoDBTableQuery`](/MongoDB), which compiles the view on the server against a `fields` allow-list. See [Payload safety](/connections-and-requests#payload-safety) for `$literal` in pipelines and what the refusal does not cover.

## Async Endpoints

An endpoint with `async: true` responds with `{ accepted: true }` immediately and runs its routine in the background. The caller does not wait for the routine to finish — the same way `async: true` [actions](/events-and-actions) do not block the rest of an action chain.

```yaml
api:
  - id: rebuild_search_index
    type: Api
    async: true
    routine:
      # long-running work ...
```

- Authorization is checked **before** the call is accepted — an unauthorized caller gets an error, not `{ accepted: true }`.
- The routine's result never reaches the caller. Completion or failure is written to the server logs; anything else the caller needs to see must be written by the routine itself (for example a status document in a database).
- `async: true` also applies to scheduled runs — the cron trigger is acknowledged immediately and the routine runs in the background.
- On serverless deployments the background work still runs inside the same function invocation, so it remains bounded by the function's `maxDuration` — see [Deploy with Vercel](/vercel). To run work in a separate invocation with a fresh time budget, use a [detached endpoint call](#detached-endpoint-calls).

## Link Endpoints

An endpoint with `link: true` serves a file at a URL that does not expire, so a page can save `<img src="/api/endpoints/<endpointId>/<path>">` in rich text or a record and the browser loads it later with the signed-in session. This lets a bucket stay private: the link endpoint checks the caller and redirects to a fresh presigned URL on every load.

- A `GET` on `/api/endpoints/<endpointId>/<path>` runs the routine as the session caller. The endpoint's `auth` config applies as on any other endpoint.
- The payload is `{ path, query }`: `path` is the rest of the URL after the endpoint id, decoded and joined with `/` (it may be empty), and `query` is the URL's query parameters. A [`payloadSchema`](#payload-schema) validates it.
- Endpoint ids can hold slashes, so the longest link endpoint id the URL starts with wins: with `files` and `files/inline` both declared, `/api/endpoints/files/inline/a.png` runs `files/inline` with path `a.png`.
- Only an endpoint with `link: true` answers a `GET`, and a `CallAPI` (a `POST`) to a link endpoint is refused as if it did not exist.
- `link` is allowed on `type: Api` only, and cannot be combined with `webhook` or `async`.

```yaml
id: files/inline
type: Api
link: true
routine:
  - :if:
      _not:
        _regex:
          pattern: '^log-events/'
          on:
            _payload: path
    :then:
      :reject: Not an inline image.
      :status: 404
  - id: presign
    type: AwsS3PresignedGetObject
    connectionId: files
    properties:
      key:
        _payload: path
      expires: 300
  - :return:
      _step: presign
```

The endpoint answers:

| Outcome                                                                                         | Status                  | Body                                                  |
| ----------------------------------------------------------------------------------------------- | ----------------------- | ----------------------------------------------------- |
| The routine returned a URL                                                                      | `302` to that URL       | None                                                  |
| No link endpoint matches the URL                                                                | `404`                   | `{ "error": "Not found." }`                           |
| The caller is not signed in and the endpoint is protected                                       | `401`                   | None                                                  |
| The caller's roles do not allow the endpoint                                                    | `403`                   | None                                                  |
| A [`:reject`](/:reject), also one raised in an endpoint the routine calls                       | Its `:status`, or `400` | None                                                  |
| A failed [`ValidateSchema` step](#validating-data-as-a-routine-step) (with `throwOnInvalid` on) | `400`                   | None                                                  |
| The payload holds a key that starts with `$` (see [Payload Operators](#payload-operators))      | `400`                   | None                                                  |
| The payload does not match the endpoint's `payloadSchema`                                       | `400`                   | None                                                  |
| The routine returned anything but a URL, or any other error                                     | `500`                   | `{ "error": "Link failed." }`, nothing from the error |

The `:return` must be a non-empty string: an absolute `http` or `https` URL, or a path on the app starting with `/`. Any other value answers `500` and logs a config error naming the endpoint. Every answer carries `Cache-Control: private, no-store`, so a redirect to a short-lived URL is never cached. On an app with auth, a signed-out caller gets `401` for an unknown link id too, so link ids cannot be found by trying them.

A link endpoint **must have no side effects**. Any page, email or document that embeds the URL can make the browser send the `GET`, with no click and no confirmation, so the routine should only read and sign. Session cookies are `SameSite=Lax`, so the browser does not send them on an image load from another site: a link embedded in another site's page loads as signed out. Use a `public` link endpoint for a file other sites may embed. Never build the redirect host from the payload: a link that redirects to a host its `path` or `query` names is an open redirect.

To save these links from the editor, set `imageSrc` on [`TiptapInput`](/TiptapInput) or [`TiptapMentionInput`](/TiptapMentionInput) to a `_function` that returns the link for the uploaded key:

```yaml
imageSrc:
  _function:
    __string.concat:
      - /api/endpoints/files/inline/
      - __uri.encode:
          __args: 0.key
```

Encode the key, so a file name with `#`, `?` or `%` stays one path. The endpoint receives it decoded.

## Webhook Endpoints

An endpoint with `webhook: true` is a receiver for third-party webhooks (AWS SNS, Azure Event Grid, Stripe, GitHub, ...). It is served on the same `POST /api/endpoints/<endpointId>` URL as every other endpoint, but the request is handled raw:

- The routine's `payload` is `{ body, query, headers }` — the caller's own body format (parsed as JSON when possible, the raw string otherwise; content-type is ignored since services like SNS post JSON as `text/plain`), plus the URL query parameters and request headers.
- The routine's `:return` value is sent back **verbatim** as the response body — webhook handshakes like Event Grid's `{ validationResponse }` require exact response shapes, so no `{ error, response, status }` envelope is applied.
- The routine has no user session (`_user` resolves to undefined), and the endpoint's `auth` config is not applied. It runs untrusted, so it can only `CallApi` public endpoints, until a [`webhook.verify`](#verifying-the-sender) request passes. Without a verifier, **authenticating the caller is the routine's own first step**, typically a shared-secret query parameter (`?t=<token>`) compared against a stored value, or a signature header. Because the session check never applies, a webhook endpoint must resolve to public under `auth.api` — the build fails if it is protected by `auth.api.protected` or roles; list it in `auth.api.public` (or remove the flag) to make the intent explicit.

```yaml
id: stripe-webhook
type: Api
webhook: true
routine:
  - :if:
      _ne:
        - _payload: query.t
        - _secret: STRIPE_WEBHOOK_TOKEN
    :then:
      - :return:
          error: unauthorized
  - id: handle_event
    type: MongoDBInsertOne
    connectionId: stripe_events
    properties:
      doc:
        _payload: body
  - :return:
      received: true
```

:::warning
A `webhook: true` endpoint is publicly reachable by design — never declare it on an endpoint that does not authenticate its caller inside the routine.
:::

A webhook body is another service's format, so it is not checked for keys that start with `$`, and a webhook endpoint cannot declare `payloadOperators`. Data a `CallApi` step forwards from the body reaches the endpoint it calls unchecked too, since a `CallApi` payload is built by the app's own config. Validate the body with a [`ValidateSchema` step](#validating-data-as-a-routine-step) before any request reads it, and never pass a body value into a MongoDB filter or pipeline unchecked.

### Verifying the sender

Set `webhook` to `{ verify: <request> }` to check the sender before the routine runs. The verifier is a request (`connectionId`, `type`, `properties`) run against the incoming request. When it returns `true` or `{ verified: true }`, the routine runs as a trusted system context, so it can `CallApi` protected endpoints. When it returns anything else or throws, the endpoint answers `401` and the routine never runs. A verifier whose own service can not be reached (it throws a `ServiceError`) fails the request with an error instead, so an outage is never reported as a forged webhook. A `webhook: true` endpoint with no verifier runs untrusted throughout.

The verifier's `_payload` is `{ body, rawBody, query, headers }`:

- `body`: the parsed body, as the routine sees it.
- `rawBody`: the request body exactly as received, as a string. Senders such as GitHub (`X-Hub-Signature-256`), Stripe (`Stripe-Signature`) and Slack (`X-Slack-Signature`) sign the exact bytes they post, and serialising the parsed `body` again does not reproduce them (key order, whitespace and unicode escapes differ), so a signature check must use `rawBody`. A body that is not JSON arrives as `rawBody` too, so the verifier can refuse it.
- `query` and `headers`: the URL query parameters and the request headers (lower-case names).

`rawBody` is given only to the verifier. The routine's payload stays `{ body, query, headers }`.

A signature check is usually a small request in a project plugin. This one checks GitHub's `X-Hub-Signature-256`, an HMAC-SHA256 of the body with the webhook secret:

```js
import crypto from 'crypto';

function GitHubSignature({ request }) {
  const expected = `sha256=${crypto
    .createHmac('sha256', request.secret)
    .update(request.rawBody, 'utf8')
    .digest('hex')}`;
  const received = request.signature ?? '';
  if (expected.length !== received.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}

GitHubSignature.schema = {};
GitHubSignature.meta = { checkRead: false, checkWrite: false };

export default GitHubSignature;
```

```yaml
id: github-webhook
type: Api
webhook:
  verify:
    connectionId: github_signature
    type: GitHubSignature
    properties:
      rawBody:
        _payload: rawBody
      signature:
        _payload: headers.x-hub-signature-256
      secret:
        _secret: GITHUB_WEBHOOK_SECRET
routine:
  - id: save_event
    type: MongoDBInsertOne
    connectionId: github_events
    properties:
      doc:
        event:
          _payload: headers.x-github-event
        body:
          _payload: body
  - :return:
      received: true
```

### Answering with a status

A webhook endpoint answers with an HTTP status that says how the run ended, so the sender can tell its own mistake from an outage:

| Outcome                                                                                         | Status                   | Body                                                                                                          |
| ----------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| The routine finished                                                                            | `200`                    | Its `:return` value, or `{ "ok": true }` when it returned nothing                                             |
| A [`:return`](/:return) with `:content_type: text/plain`                                        | `200`                    | The returned string as plain text (see [Answering with plain text](#answering-with-plain-text))               |
| A [`:reject`](/:reject) with `:status`                                                          | That status (400 to 499) | `:body` as given, or the error body below                                                                     |
| A [`:reject`](/:reject) without `:status`                                                       | `400`                    | `{ "error": { "code": "rejected", "message": <the reject message> } }`, or `:body` when given                 |
| A failed [`ValidateSchema` step](#validating-data-as-a-routine-step) (with `throwOnInvalid` on) | `400`                    | `{ "error": { "code": "invalid_request", "message": <names the failing path> } }`                             |
| The `verify` request did not pass                                                               | `401`                    | `{ "error": { "code": "unauthorized", "message": "Webhook verification failed." } }`                          |
| Any other uncaught error                                                                        | `500`                    | `{ "error": { "code": "internal_error", "message": "Webhook failed." } }`, with nothing from the error itself |

A `:reject` or a failed `ValidateSchema` step in an endpoint the routine calls with `CallApi` sets the answer the same way, so the work can live in an `InternalApi` endpoint the webhook calls. `:status` and `:body` are accepted only on a `:reject` in a webhook endpoint or an `InternalApi` endpoint (and `:status` alone in a [link endpoint](#link-endpoints)); on any other endpoint they are a build error. An error a `:catch` handles does not change the answer. A `:reject` is never caught, so it always sets it.

```yaml
id: support-tickets
type: Api
webhook:
  verify:
    _ref: support/verify_signature.yaml
routine:
  - id: check_body
    type: ValidateSchema
    properties:
      schema:
        _ref: support/ticket_schema.json
      data:
        _payload: body
  - id: find_ticket
    type: MongoDBFindOne
    connectionId: tickets
    properties:
      query:
        _id:
          _payload: body.ticket_id
  - :if:
      _eq:
        - _step: find_ticket
        - null
    :then:
      :reject: Ticket not found.
      :status: 404
      :body:
        error:
          code: not_found
          ticket_id:
            _payload: body.ticket_id
  - :return:
      ticket:
        _step: find_ticket
```

### Answering with plain text

Some senders check a new subscription with a handshake that wants a plain-text reply. Microsoft Graph, for one, posts to the notification URL with `?validationToken=<token>` and expects a `200` whose body is exactly the token, with `Content-Type: text/plain`, within 10 seconds. Set `:content_type: text/plain` on the [`:return`](/:return) that answers it: the endpoint answers `200` with the returned string as the body, `Content-Type: text/plain; charset=UTF-8` and `X-Content-Type-Options: nosniff`.

```yaml
id: graph-notifications
type: Api
webhook: true
routine:
  - :if:
      _ne:
        - _payload: query.validationToken
        - null
    :then:
      :return:
        _payload: query.validationToken
      :content_type: text/plain
  # A change notification: check its clientState, then handle body.value.
  - :return:
      received: true
```

`text/plain` is the only content type, and the returned value must be a string; any other value fails the run with the `500` answer above. `:content_type` is accepted only on a `:return` in a webhook endpoint, since the `:return` of an endpoint the webhook calls with `CallApi` is a step result, not the answer. Anywhere else it is a build error. A `:return` without `:content_type` answers JSON as before.

Endpoints without the flag are completely unaffected — the standard CallAPI envelope, auth config, and response shape apply exactly as before.

## Routines

Routines define the execution logic of your API endpoint. Routines are defined as a nested combination of routines (subroutines). A routine can be one of:

- **Request**: A Lowdefy request definition.
- **Control**: A control structure, which often contain nested subroutines.
- **Array of Subroutines**: An array of subroutines to execute sequentially.

### Requests

[Requests and connections](/connections-and-requests) can be used in API endpoints. Requests use the same connections defined in the `connections` section of the `lowdefy.yaml` file.

The `payload` property should not be defined for requests used in an API endpoint, the payload is specified by the [CallAPI](/CallAPI) action.

A single request definition is a valid routine definition.

```yaml
id: log_message
type: Api
routine:
  id: insert_log_message
  type: MongoDBInsertOne
  connectionId: logs
  properties:
    message:
      _payload: message
    doc:
      timestamp:
        _date: now
```

### Arrays of Subroutines

Subroutines in an array execute one after another:

```yaml
id: my_endpoint
type: Api
payloadSchema:
  type: object
  required: [user_id]
  properties:
    user_id:
      type: string
routine:
  - id: step_1
    type: MongoDBFindOne
    connectionId: users
    properties:
      query:
        _id:
          _payload: user_id

  - id: step_2
    type: MongoDBInsertOne
    connectionId: audit-log
    properties:
      doc:
        user_id:
          _step: step_1._id
        action: 'user_viewed'
        timestamp:
          _date: now

  - :return:
      user:
        _step: step_1
      logged: true
```

Arrays can also be nested. This is useful when referencing shared subroutines that might be an array

```yaml
# my_endpoint.yaml
id: my_endpoint
type: Api
payloadSchema:
  type: object
  required: [user_id]
  properties:
    user_id:
      type: string
routine:
  - _ref: shared_routine.yaml
  - :return:
      user:
        _step: step_1
      logged: true
```

```yaml
# shared_routine.yaml
- id: step_1
  type: MongoDBFindOne
  connectionId: users
  properties:
    query:
      _id:
        _payload: user_id

- id: step_2
  type: MongoDBInsertOne
  connectionId: audit-log
  properties:
    doc:
      user_id:
        _step: step_1._id
      action: 'user_viewed'
      timestamp:
        _date: now
```

### Control Structures

Control structures allow you to implement complex logic flows within your API routines. The following controls can be used in API routines:

- [`:for`](/for) - Iterate over an array sequentially.
- [`:if`](/if) - Execute different routines based on a condition.
- [`:log`](/log) - Output messages to the server console.
- [`:parallel`](/parallel) - Execute multiple routines simultaneously.
- [`:parallel_for`](/parallel_for) - Iterate over an array with concurrent processing.
- [`:reject`](/reject) - Return a user-facing error response. Not caught by [`:try`](/try)/`:catch` — it flows past every enclosing `:catch`, though `:finally` still runs.
- [`:return`](/return) - Return a successful response with data.
- [`:set_state`](/set_state) - Set values in server-side state.
- [`:switch`](/switch) - Handle multiple conditions with different outcomes.
- [`:throw`](/throw) - Throw a system error that can be caught.
- [`:try`](/try) - Handle errors with catch and finally blocks.

## Calling Other Endpoints

API endpoints can call other endpoints server-side using `CallApi` steps. This enables you to compose complex workflows from smaller, reusable endpoints without HTTP overhead.

A `CallApi` step has:

- `id: string`: **Required** - A unique step id within the routine.
- `type: CallApi`: **Required** - Identifies this as an endpoint call step.
- `properties.endpointId: string`: **Required** - The id of the target endpoint. **Operators are evaluated**.
- `properties.payload: object`: Optional payload to pass to the target endpoint. **Operators are evaluated**.
- `properties.detached: boolean`: Optional - Fire-and-forget: dispatch the call and continue immediately, running the target in a separate server invocation. See [Detached Endpoint Calls](#detached-endpoint-calls).
- `properties.organization: string`: Optional - Run the target bound to this organization id, so the [tenant wall](/organizations#the-tenant-wall) filters and stamps its requests with it. Accepted only in a trusted system run. See [Running in One Organization](#running-in-one-organization). **Operators are evaluated**.
- `properties.caller: { id: string, name: string }`: Optional, only with `organization` - A named stand-in caller the target sees as `_user`. **Operators are evaluated**.

The called endpoint runs in an isolated context — it has its own `_step` results and `_payload`. Its internal step results do not appear in the calling endpoint's `_step` namespace. Only the value returned by the called endpoint's `:return` is stored as the step result.

```yaml
api:
  - id: process_order
    type: Api
    payloadSchema:
      type: object
      required: [order_id]
      properties:
        order_id:
          type: string
    routine:
      - id: validate
        type: MongoDBFindOne
        connectionId: orders
        properties:
          query:
            _id:
              _payload: order_id

      - id: send_notification
        type: CallApi
        properties:
          endpointId: send_email
          payload:
            to:
              _step: validate.customer_email
            subject: 'Order received'

      - :return:
          order:
            _step: validate
          email_sent:
            _step: send_notification # Contains the :return value from send_email

  - id: send_email
    type: Api
    routine:
      - id: send
        type: SendGridMail
        connectionId: email
        properties:
          to:
            _payload: to
          subject:
            _payload: subject
      - :return:
          success: true
```

Endpoint calls can be nested up to 10 levels deep. Exceeding this limit throws an error — this prevents accidental infinite recursion.

Connection plugin resolvers can also invoke endpoints from inside their JS code using the `callApi` function on the resolver argument bag. The semantics — depth cap, isolated routine context, caller's user identity, `InternalApi` reachable — match the `CallApi` step. See [Connection and Request Plugins](/plugins-connections) for the resolver-side API.

### Running in One Organization

Under the `tenant` organizations policy every walled request needs a caller organization. A scheduled run, an auth hook or a verified webhook has no caller, so a walled request in it fails closed. To do work for one organization from such a run, call the endpoint that does it with `organization`:

```yaml
- id: process_installation
  type: CallApi
  properties:
    endpointId: process_github_event
    organization:
      _step: installation.organization_id
    caller:
      id: github
      name: GitHub
    payload:
      event:
        _payload: body
```

- The target runs as a system run bound to that organization. Every walled request inside it, and inside endpoints it calls in turn, is filtered and stamped with the organization, as for a signed-in member.
- `_user` inside the target is the stand-in caller when `caller` is named: `{ id, name, organization_id, system: true }`, with the bound organization and no roles. `system: true` is how config tells it from a signed-in member; no other caller carries it (a JWT strategy can not map a claim to `system`, and a dev mock user can not set it). Change logs whose `meta` reads `_user` record it as the user. Without `caller`, `_user` is null.
- `organization` and `caller` are accepted only in a trusted system run: a scheduled run, an auth hook, a webhook whose `verify` request passed (see [Webhook Endpoints](#webhook-endpoints)), or a detached run dispatched from one. The same step in a signed-in caller's routine, a strategy (API key) caller's, or a webhook with no passing verifier is refused, because the bound run is trusted as the system.
- A run that is already bound may restate its organization (and caller), but not name another.
- A `caller` without `organization`, or a static value of the wrong shape, is a build error.
- `detached: true` carries the binding: the detached run is bound to the same organization and caller.

Read the organization id from a row the routine already trusts (an installation record found by the verified webhook's payload, a schedule's list of organizations), never straight from an unverified request.

### Detached Endpoint Calls

A `CallApi` step with `detached: true` does not wait for — or ever see — the target's result. The step dispatches the call and immediately continues, storing `{ detached: true, endpointId }` as its step result. The target runs as a new HTTP request to the deployment itself, which matters on serverless hosts: it executes in its **own** function invocation with a fresh `maxDuration` budget, so chained detached calls can process work that outlives any single invocation, without needing a queue.

```yaml
- id: spawn_worker
  type: CallApi
  properties:
    endpointId: process_batch
    detached: true
    payload:
      batch_id:
        _step: create_batch._id
```

Detached calls differ from normal `CallApi` steps in important ways:

- **Same identity**: the target runs as whoever dispatched it — the user who called the parent endpoint, or a system context when the parent was a scheduled run, hook or verified webhook (bound to the same organization and stand-in caller when the call names [`organization`](#running-in-one-organization)). The target and its nested calls are authorized against that identity exactly as a synchronous `CallApi` would be, so a detached call reaches nothing the caller could not call directly. `InternalApi` endpoints are callable.
- **At-most-once, no retry**: if the dispatch or the target fails, nothing retries it. Design targets to be idempotent. The target's outcome exists only in the server logs and whatever its routine writes.
- **Accepted, then run**: the `/api/detached` route answers `202` as soon as the `CRON_SECRET` check passes, and runs the target after the response under the platform's `waitUntil` (bounded by the target's own `maxDuration`). The dispatching invocation's request settles at once instead of staying in flight (and holding its instance's memory) while the target runs, so a chain of detached calls is a chain of separate invocations, not nested in-flight requests. The outcome is logged as `detached_run_done` (with the routine's status) or `detached_run_failed`, which includes a target whose `auth` refuses the caller.
- **Requires `CRON_SECRET`**: the dispatch authenticates against the deployment's own `/api/detached` route with the `CRON_SECRET` environment variable (the same secret that secures cron, fail closed). The step fails with a config error if it is not set.
- **No depth cap across detached calls**: each detached target starts at call depth 0, so the 10-level nesting limit does not protect against detached recursion. An endpoint that (directly or indirectly) detaches back into itself will loop forever — spawning a new invocation each time.

## Running Agents As A Routine Step

Routines can run an [agent](/agents-introduction) to completion using `CallAgent` steps. The agent runs headlessly — no chat UI, no streaming — looping through its tools until it finishes, and the result is stored as the step result. This lets endpoints delegate open-ended, multi-step work to an agent, while the surrounding routine stays explicit. For a single model call without tools, prefer the one-shot `GenerateText` / `GenerateObject` [request types](/Anthropic) — they are cheaper and more predictable.

A `CallAgent` step has:

- `id: string`: **Required** - A unique step id within the routine.
- `type: CallAgent`: **Required** - Identifies this as an agent call step.
- `properties.agentId: string`: **Required** - The id of the agent to run. **Operators are evaluated**.
- `properties.prompt: string`: **Required** - The task prompt for the agent run. **Operators are evaluated**.
- `properties.files: object[]`: Images and documents the model reads beside the prompt. Each entry is `{ url, mediaType }`: `url` is a link the model provider can fetch (a presigned link to a private file), and `mediaType` its type, like `image/png` or `application/pdf`. An `image/*` file is sent as an image, anything else as a document. The prompt and the files go to the model as one user message. A provider that takes that media type as a link fetches it itself (the main providers do for images and PDFs); for any other media type the server downloads the file first and sends its content. The server downloads only an `https:` link to a public address, checked on every redirect, within the agent's `fileDownload` limits (20 MB and 30 seconds by default). Either way the link must still be valid when the step runs. Which media types a model reads depends on the provider. **Operators are evaluated**.

The step result contains:

- `text: string`: The agent's final text output.
- `finishReason: string`: Why the run ended (`stop`, `length`, `tool-calls`, ...).
- `usage: object`: Accumulated token usage across all steps (`{ inputTokens, outputTokens, totalTokens, reasoningTokens, cacheReadTokens, cacheWriteTokens }`).
- `toolCalls: object[]`: The tool calls the agent made (`{ toolCallId, toolName, input }`).
- `toolResults: object[]`: The corresponding tool results (`{ toolCallId, toolName, output }`).

```yaml
agents:
  - id: research_agent
    type: ClaudeAgent
    connectionId: claude
    properties:
      model: claude-haiku-4-5
      instructions: You research signup data and summarize findings.
      maxSteps: 5
    tools:
      - lookup-signups

api:
  - id: daily-research
    type: Api
    routine:
      - id: research
        type: CallAgent
        properties:
          agentId: research_agent
          prompt: Summarize yesterday's signups and flag anomalies.

      - id: send_report
        type: SendGridMail
        connectionId: email
        properties:
          to: team@example.com
          subject: Daily signup report
          text:
            _step: research.text
```

To let the agent see files, pass them with `files`. Here an endpoint reads a ticket, signs a link to its screenshot with an S3 request and hands it to the agent. The storage key comes from the ticket, not from the payload, so a caller names a ticket and cannot have any file in the bucket signed:

```yaml
api:
  - id: scope-ticket
    type: Api
    payloadSchema:
      type: object
      required: [ticket_id]
      properties:
        ticket_id:
          type: string
    routine:
      - id: get_ticket
        type: MongoDBFindOne
        connectionId: tickets
        properties:
          query:
            _id:
              _payload: ticket_id
      - id: screenshot_link
        type: AwsS3PresignedGetObject
        connectionId: files
        properties:
          key:
            _step: get_ticket.screenshot_key
          expires: 600
      - id: scope
        type: CallAgent
        properties:
          agentId: scope_agent
          prompt:
            _string.concat:
              - 'Scope this ticket: '
              - _step: get_ticket.description
          files:
            - url:
                _step: screenshot_link
              mediaType: image/png
```

Headless agent runs differ from interactive chat in a few ways:

- **Tool approval is not supported.** Tools configured with `confirm: true` auto-execute — there is no client to approve them. The build emits a warning when a `CallAgent` step references an agent with confirm tools.
- **No page context.** The `update-page-state` tool is not available, and no conversation title is generated.
- **Hooks still fire.** Agent [server hooks](/agent-server-hooks) (`onStart`, `onStepFinish`, `onFinish`, etc.) run as endpoint calls — useful for logging and persistence. `dataParts` returned by `onFinish` endpoints are ignored (there is no stream to write to), and the `messages` in the `onFinish` payload are model messages rather than UI messages.
- **Authorization is per tool endpoint.** Each tool call authorizes against that endpoint's `auth` config with the caller's identity. In a system context with no user, tools calling protected endpoints will fail.

Agent tool and hook endpoint calls share the same depth cap of 10 as `CallApi`, so mutually recursive agent and endpoint configurations terminate with an error instead of looping forever.

## Validating Data As A Routine Step

API routines can validate any value against a JSON Schema using `ValidateSchema` steps. This is useful for guarding endpoint inputs that need stricter checks than the endpoint's request schema enforces, or for asserting the shape of data returned by a prior step before it flows downstream.

`ValidateSchema` is a built-in step. It requires no `connectionId` and no plugin install. It runs against the shared Ajv instance used by the rest of Lowdefy, so all standard JSON Schema features are available:

- All formats from [ajv-formats](https://ajv.js.org/packages/ajv-formats.html) (`email`, `uri`, `uuid`, `date`, `date-time`, `ipv4`, `ipv6`, …). `date-time` and `time` require a timezone, as RFC 3339 does: `2026-05-13T10:00:00Z` and `2026-05-13T10:00:00+02:00` are valid, `2026-05-13T10:00:00` is not. Use `iso-date-time` or `iso-time` to also accept a value without a timezone.
- The `instanceof`, `transform`, and `regexp` keywords from [ajv-keywords](https://ajv.js.org/packages/ajv-keywords.html).
- The `errorMessage` keyword from [ajv-errors](https://ajv.js.org/packages/ajv-errors.html) for custom error messages.

See [ajv.js.org](https://ajv.js.org/json-schema.html) for the full keyword reference.

A `ValidateSchema` step has:

- `id: string`: **Required** - A unique step id within the routine.
- `type: ValidateSchema`: **Required** - Identifies this as a validation step.
- `properties.schema: object`: **Required** - The JSON Schema to validate against. **Operators are evaluated**, so `_ref` and `_var` work for sourcing schemas from files or app state.
- `properties.data: any`: **Required** - The value to validate. **Operators are evaluated**.
- `properties.throwOnInvalid: boolean`: Optional, default `true`. When `true`, invalid data short-circuits the routine with an error response and the AJV errors attached as `error.cause`. When `false`, the routine continues and the validation result is exposed as the step result for downstream branching.

The step always records `{ valid, errors }` as its result, available downstream as `_step.<stepId>.valid` and `_step.<stepId>.errors`.

###### Guard endpoint input (default throw)

```yaml
api:
  - id: create_user
    type: Api
    routine:
      - id: validate_input
        type: ValidateSchema
        properties:
          schema:
            type: object
            required: [email, name]
            additionalProperties: false
            properties:
              email: { type: string, format: email }
              name: { type: string, minLength: 1, maxLength: 80 }
              age: { type: integer, minimum: 0 }
          data:
            _payload: true

      - id: insert_user
        type: MongoDBInsertOne
        connectionId: app_db
        properties:
          collection: users
          doc:
            _payload: true

      - :return:
          userId:
            _step: insert_user.insertedId
```

If the request payload is missing `email`, the routine errors out with the AJV failure details and `insert_user` never runs.

###### Inspect-and-branch (`throwOnInvalid: false`)

Set `throwOnInvalid: false` to keep going on failure — then use `:if` to react to `_step.<stepId>.valid`:

```yaml
routine:
  - id: check_input
    type: ValidateSchema
    properties:
      schema:
        type: object
        required: [email]
        properties:
          email: { type: string, format: email }
      data:
        _payload: true
      throwOnInvalid: false

  - :if:
      _eq:
        - _step: check_input.valid
        - false
    :then:
      - :reject:
          message: 'Invalid input'
          errors:
            _step: check_input.errors

  - id: send_welcome
    type: SendgridMailSend
    connectionId: mailer
    properties:
      to:
        _payload: email
      template: welcome
```

###### Validate a prior step's output

`schema` and `data` are both operator-evaluated, so any value reachable in the routine context can be checked — payload, prior step results, items in a loop, etc.

```yaml
payloadSchema:
  type: object
  required: [userId]
  properties:
    userId:
      type: string
routine:
  - id: load_profile
    type: MongoDBFindOne
    connectionId: app_db
    properties:
      collection: profiles
      query:
        _id:
          _payload: userId

  - id: assert_profile_shape
    type: ValidateSchema
    properties:
      schema:
        type: object
        required: [_id, tier]
        properties:
          _id: { type: string }
          tier: { type: string, enum: [free, pro, enterprise] }
      data:
        _step: load_profile
```

## Validating Dynamic Content As A Routine Step

`ValidateDynamic` checks block config against a [dynamic blocks policy](/dynamic-page-content#dynamic-blocks-policies) with the same function a Dynamic block runs at page get, so content that passes here renders there. `DescribeDynamicPolicy` returns what a policy allows. Both are built-in steps: no `connectionId`, no plugin install.

A `ValidateDynamic` step has:

- `id: string`: **Required** - A unique step id within the routine.
- `type: ValidateDynamic`: **Required**
- `properties.policy: string`: **Required** - The policy id, as a literal string.
- `properties.blocks: object[]`: **Required** - The content to check. **Operators are evaluated**, so read it with `_step` or `_payload`.
- `properties.throwOnInvalid: boolean`: Optional, default `true`. When `true`, invalid content ends the routine with an error. When `false`, the routine continues.

The step result is `{ valid, errors, blocks }`. Each error has `path` (a dot path into the content, such as `blocks.2.properties.title`), `rule` (such as `policy.blocks`, `policy.urls`, `limits.depth` or `schema`) and `message`. In the endpoint a Dynamic block calls, `_step: <stepId>.blocks` of a passing step with the block's policy is returned as config.

A `DescribeDynamicPolicy` step has `id`, `type: DescribeDynamicPolicy` and `properties.policy`. Its result lists the policy's `blocks` (each with its properties schema), `actions` and `operators` (each with its params schema), `endpoints`, `requests`, `links`, `state`, `html` and `limits`.

###### Generate, check and store a form

```yaml
api:
  - id: generate_form
    type: Api
    routine:
      - id: vocabulary
        type: DescribeDynamicPolicy
        properties:
          policy: generated_form
      - id: attempt
        type: GenerateObject
        connectionId: model
        properties:
          # prompt built from _payload.description and _step.vocabulary
      - id: check
        type: ValidateDynamic
        properties:
          policy: generated_form
          blocks:
            _step: attempt.blocks
          throwOnInvalid: false
      - :if:
          _step: check.valid
        :then:
          - id: store
            type: MongoDBInsertOne
            connectionId: forms
            properties:
              doc:
                blocks:
                  _step: check.blocks
          - :return:
              valid: true
        :else:
          - :return:
              valid: false
              errors:
                _step: check.errors
```

## Rendering Notifications As A Routine Step

API routines render a [notification](/notifications) to an email with `RenderNotification` steps. The step renders one notification item against a template defined in the app's `notifications:` section and returns the rendered content — it does **not** store or send anything. Storing a record, sending the email, and tracking delivery are ordinary routine steps you compose around it (or that the [`modules-mongodb` notifications module](https://github.com/lowdefy/modules-mongodb) composes for you).

`RenderNotification` is a built-in step. It requires no `connectionId` and no plugin install.

A `RenderNotification` step has:

- `id: string`: **Required** - A unique step id within the routine.
- `type: RenderNotification`: **Required** - Identifies this as a render step.
- `properties.notificationId: string`: **Required** - The id of the notification in the `notifications:` section to render. **Operators are evaluated**.
- `properties.data: object`: **Required** - The data for **one** notification (the recipient and template data). Must be a single object — to render a batch, iterate with a [`:for`](/for) control and render one item per step. **Operators are evaluated**.
- `properties.serverUrl: string`: The absolute origin used to build link URLs (for example `https://myapp.com`). Defaults to the `url` of the current environment in [`config.environments`](/lowdefy-schema), and on the dev server (`lowdefy dev`) to the request origin. Required when the item carries page links and neither is available.
- `properties.landingPage: string | object`: The page to route email links through, by page id (for example `notifications-link`) or `{ pageId, pathParams }` when its path has parameters. Its URL path is built from the page's path like any other link, so a landing page with a `path` works. It lets a landing page mark the notification read before redirecting. A value that names no page, such as a URL path (`/notifications/link`), fails the step: v7 changed this property from a path to a page id (see [Version 6 to Version 7](/v6-to-v7)). When unset, links go directly to their target pages.
- `properties.recordId: string`: The record id embedded in landing-page link URLs. Required when `landingPage` is set and the item has links — usually a `_uuid` minted earlier in the routine.

The step result contains:

- `subject: string`: The interpolated subject line.
- `title: string`: The interpolated title (falls back to `subject`).
- `preview: string`: A short preview string for inbox listings (the template's `preview`, else a markdown-stripped excerpt of the message).
- `html: string`: The rendered email as HTML.
- `text: string`: The rendered email as plain text.
- `data: object`: The item with its links resolved to URLs.

```yaml
api:
  - id: notify-task-assigned
    type: Api
    routine:
      - id: render
        type: RenderNotification
        # Render one item; see /notifications for the notifications: section.
        properties:
          notificationId: task-assigned
          data:
            _payload: item
          serverUrl: https://myapp.com

      - id: send
        type: SMTPMailSend
        connectionId: smtp
        properties:
          to:
            _payload: item.contact.email
          subject:
            _step: render.subject
          html:
            _step: render.html
          text:
            _step: render.text
```

See [Notifications](/notifications) for the `notifications:` section, the built-in templates, and how link URLs are composed.

## Internal API Endpoints

Endpoints with `type: InternalApi` are only callable from other endpoints via `CallApi` steps. They cannot be called from client pages using the `CallAPI` action, and HTTP requests to them return a "does not exist" error.

Use `InternalApi` for endpoints that contain sensitive server-side logic that should never be triggered directly from the client — for example, sending emails, processing payments, or auditing events.

```yaml
api:
  - id: charge_payment
    type: InternalApi
    routine:
      - id: charge
        type: AxiosHttp
        connectionId: payment-gateway
        properties:
          data:
            amount:
              _payload: amount
            token:
              _payload: payment_token
      - :return:
          _step: charge

  - id: checkout
    type: Api # Callable from the client
    routine:
      - id: process_payment
        type: CallApi
        properties:
          endpointId: charge_payment # Can call InternalApi endpoints
          payload:
            amount:
              _payload: total
            payment_token:
              _payload: token
      - :return:
          payment:
            _step: process_payment
```

If a client-side `CallAPI` action targets an `InternalApi` endpoint, the build produces a warning in dev mode and an error in production builds.

## Operators

The following operators are specific to API endpoints:

- [`_item`](/_item) - Access current item in :for and :parallel_for loops.
- [`_state`](/_state) - Access server-side state set with :set_state.
- [`_step`](/_step) - Access results from requests in previous steps.

API endpoints also have access to all operators available on the server, including:

- [`_payload`](/_payload) - Access the payload sent from the client.
- [`_secret`](/_secret) - Access secrets from environment variables or secrets configuration.
- [`_user`](/_user) - Access authenticated user information.

### Accessing Step Results

Use the [`_step`](/_step) operator to access results from previously executed steps:

```yaml
payloadSchema:
  type: object
  required: [email]
  properties:
    email:
      type: string
routine:
  - id: get_user
    type: MongoDBFindOne
    connectionId: users
    properties:
      query:
        email:
          _payload: email

  - id: get_orders
    type: MongoDBAggregation
    connectionId: orders
    properties:
      pipeline:
        - $match:
            user_id:
              _step: get_user._id # Access the _id from the get_user request
```

## CallAPI Action

Use the `CallAPI` action to call your API endpoints from pages. Read more about the `CallAPI` action [here](/CallAPI).

###### Basic example:

```yaml
blocks:
  - id: user_id_input
    type: TextInput
    properties:
      title: User ID

  - id: fetch_user_btn
    type: Button
    properties:
      title: Fetch User Data
    events:
      onClick:
        - id: call_user_api
          type: CallAPI
          params:
            endpoint_id: get_user_data
            payload:
              user_id:
                _state: user_id_input

        - id: set_user_data
          type: SetState
          params:
            user_data:
              _actions: call_user_api.response.user

  - id: user_display
    type: Descriptions
    properties:
      items:
        _state: user_data
```

###### Error handling example:

```yaml
events:
  onClick:
    try:
      - id: call_process_data_api
        type: CallAPI
        params:
          endpoint_id: process_data
          payload:
            data:
              _state: form_data

      - id: show_success
        type: DisplayMessage
        params:
          content: 'Data processed successfully!'
          status: success

      - id: update_state
        type: SetState
        params:
          result:
            _actions: call_process_data_api.response

    catch:
      - id: update_state
        type: SetState
        params:
          error_message:
            _actions: call_process_data_api.error.message
```

### \_api Operator

The [`_api`](/_api) operator returns the response value of an API call. If the API has not yet been called, or is still executing, the returned value is `null`.

###### Using an API response:

```yaml
blocks:
  - id: loading_text
    type: Html
    visible:
      _api: fetch_data.loading
    properties:
      html: '<div class="secondary">Loading...</div>'

  - id: error_alert
    type: Alert
    visible:
      _not:
        _api: fetch_data.success
    properties:
      type: error
      message:
        _api: fetch_data.error.message

  - id: data_display
    type: Descriptions
    properties:
      items:
        _api: fetch_data.response
```

## Complex Example: Order Processing API

Here's a comprehensive example showing various features:

```yaml
lowdefy: '{{ version }}'
auth:
  api:
    protected: true
    roles:
      user:
        - process_order

api:
  - id: process_order
    type: Api
    payloadSchema:
      type: object
      required: [order_id, payment_token]
      additionalProperties: false
      properties:
        order_id:
          type: string
        payment_token:
          type: string
    routine:
      # Validate order
      - id: validate_order
        type: MongoDBFindOne
        connectionId: orders
        properties:
          query:
            _id:
              _payload: order_id
            status: 'pending'
            user_id:
              _user: id # Ensure user owns this order

      - :if:
          _not:
            _step: validate_order
        :then:
          :reject: 'Order not found or already processed'

      # Process items in parallel
      - :parallel_for: item
        :in:
          _step: validate_order.items
        :do:
          - id: check_inventory
            type: MongoDBFindOne
            connectionId: products
            properties:
              query:
                _id:
                  _item: item.product_id
                inventory:
                  $gte:
                    _item: item.quantity

          - :if:
              _not:
                _step: check_inventory
            :then:
              :throw: 'Insufficient inventory'

      # Try payment processing
      - :try:
          - id: process_payment
            type: AxiosHttp
            connectionId: payment-gateway
            properties:
              data:
                amount:
                  _step: validate_order.total
                currency: 'USD'
                source:
                  _payload: payment_token

        :catch:
          - id: mark_payment_failed
            type: MongoDBUpdateOne
            connectionId: orders
            properties:
              filter:
                _id:
                  _payload: order_id
              update:
                $set:
                  status: 'payment_failed'
                  failed_at:
                    _date: now

          - :reject: 'Payment processing failed'

      # Update order status
      - id: complete_order
        type: MongoDBUpdateOne
        connectionId: orders
        properties:
          filter:
            _id:
              _payload: order_id
          update:
            $set:
              status: 'completed'
              payment_id:
                _step: process_payment.data.id
              completed_at:
                _date: now

      # Update inventory
      - :for: item
        :in:
          _step: validate_order.items
        :do:
          - id: reduce_inventory
            type: MongoDBUpdateOne
            connectionId: products
            properties:
              filter:
                _id:
                  _item: item.product_id
              update:
                $inc:
                  inventory: -1

      # Send confirmation email
      - id: send_confirmation
        type: SendGridMail
        connectionId: email-service
        properties:
          to:
            _step: validate_order.customer_email
          template_id: 'order_confirmation'
          dynamic_template_data:
            order_id:
              _payload: order_id
            total:
              _step: validate_order.total

      # Return success
      - :return:
          success: true
          order_id:
            _payload: order_id
          payment_id:
            _step: process_payment.data.id
          message: 'Order processed successfully'
```

### TLDR

- Lowdefy APIs create custom server-side endpoints that execute complex logic.
- Routines define the execution flow using arrays, requests and control structures.
- Control structures like [`:if`](/:if), [`:for`](/:for), [`:parallel`](/:parallel), and [`:try`](/:try) enable sophisticated flows.
- Requests make requests to connections and can access results using [`_step`](/_step).
- `CallApi` steps call other endpoints server-side with isolated `_step` and `_payload` namespaces.
- A `payloadSchema` types every value the routine reads with `_payload`; payload keys that start with `$` are refused unless `payloadOperators` allows them.
- `InternalApi` endpoints are server-only — callable from other endpoints but not from client pages.
- The [`CallAPI`](/CallAPI) action is used to invoke APIs from the client with payloads.
- Server-side execution provides access to secrets, connections, and server operators.
- Responses are controlled with [`:return`](/:return) (success) and [`:reject`](/:reject) (user errors).
- A [`:reject`](/:reject) is a reply, not an exception, and is never caught by [`:try`](/:try)/`:catch`; [`:throw`](/:throw) is.
