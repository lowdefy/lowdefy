# Connection and Request Plugins

Connections and requests are used to integrate with other services like API's or databases.

Connections configure the settings to the external service, and often contain parameters like connection strings, urls and secrets like passwords or API keys. Lowdefy does not execute any code for the connection, it is merely a convenient object to hold configuration that is shared by multiple requests.

Each connection type can include a number of request types. Requests are the functions that the Lowdefy server executes. The response returned by the request function will be serialised into JSON (with additional support for dates and Javascript errors) and used as the response value for the request by the client. If a promise is returned it wil be awaited.

Request parameters:
- `callApi: function`: Invoke another Lowdefy API endpoint in-process. See [Calling another endpoint](#calling-another-endpoint) below.
- `connection: object`: The connection `properties` defined by the user in the Lowdefy configuration. Operators are evaluated before the properties are passed to the request.
- `connectionId: string`: The connectionId used by the request and as set on the request.
- `logger: object`: The request's logger, with the step's `endpointId`, `stepId` and `connectionId` bound, so the plugin's own lines sit with the rest of the request's lines. It has `debug`, `info`, `warn` and `error` methods. See [Logging and reporting errors](#logging-and-reporting-errors) below.
- `pageId: string`: The pageId from which the request was called.
- `payload: object`: The payload data object passed to the request. Operators are evaluated on the client before the payload is passed to the server request function.
- `reportError: function`: Report a fault the request has handled, without failing the request. See [Logging and reporting errors](#logging-and-reporting-errors) below.
- `request: object`: The request `properties` defined by the user in the Lowdefy configuration. Operators are evaluated before the properties are passed to the request.
- `requestId: object`: The requestId of the request.

#### Calling another endpoint

Request resolvers can invoke a Lowdefy API endpoint from inside the resolver using the `callApi` function from the argument bag:

```js
const response = await callApi({ endpointId, payload });
```

- `endpointId: string`: __Required__ - The id of the target endpoint. Module endpoints use a `<module>/<endpoint>` id — `callApi` treats this as an opaque string and does not parse it.
- `payload: object`: Optional payload passed to the target endpoint's routine as `_payload`. Already-evaluated by the caller.

`callApi` returns the value returned by the target's `:return` step, or `null` if the target routine terminates without an explicit `:return`. The semantics match the routine [`CallApi`](/lowdefy-api#calling-other-endpoints) step:

- The caller's user identity is used to authorize the target endpoint — no auth bypass.
- The target runs in an isolated routine context: fresh `_payload`, fresh `_state`, fresh `_step` namespace.
- The target inherits the caller's parser closure — `_user`, `_secret`, `_env` resolve to the same values as the caller.
- [Internal API endpoints](/lowdefy-api#internal-api-endpoints) are reachable.
- Endpoint calls share a per-chain depth cap of 10 with routine `:call_api` steps. Exceeding the cap throws an error.

###### Errors

`callApi` throws on failure. The thrown error preserves its underlying class so resolvers can branch on it:

- `ConfigError` — unknown endpoint id, unauthorized against the target, or depth cap exceeded. Unauthorized collapses to the same "does not exist" message as a missing endpoint to avoid leaking endpoint existence.
- `UserError` — the target routine terminated with [`:throw`](/:throw) or [`:reject`](/:reject). Catch this class to distinguish a deliberately-failed routine from a system fault.
- Other Lowdefy error classes (`RequestError`, `ServiceError`) propagate unchanged from the target's failure site.

###### Example

A simplified resolver that looks up a user via another endpoint before running its own request:

```js
async function FetchOrderWithUser({ callApi, request, connection }) {
  const user = await callApi({
    endpointId: 'get_user',
    payload: { id: request.userId },
  });
  const orders = await connection.db
    .collection('orders')
    .find({ user_id: user.id })
    .toArray();
  return { user, orders };
}

FetchOrderWithUser.meta = {
  checkRead: true,
  checkWrite: false,
};

export default FetchOrderWithUser;
```

#### Logging and reporting errors

A request that fails should throw. Lowdefy catches the error, adds the request's config location and ids, logs it and sends it to error tracking, and the user sees a generic error message. A thrown `UserError` is treated as an expected outcome instead: its message reaches the user, and it is not logged as an error or sent to error tracking.

Some failures need both. A request that saved the user's work and then failed to send a notification should tell the user their changes were saved, and still report the real error. `reportError` covers this: it reports the error without failing the request, and the request then returns or throws as usual.

```js
async function SubmitStep({ request, connection, logger, reportError }) {
  const step = await saveStep({ request, connection });
  try {
    await sendNotifications({ step, connection });
  } catch (error) {
    await reportError(error);
    throw new UserError('Your changes were saved, but the notifications could not be sent.');
  }
  logger.info({ event: 'step_submitted', workflowStepId: step.id }, 'Step submitted.');
  return step;
}
```

- `reportError(error)` logs the error with the request's config location and ids, and sends it to error tracking, the same way as a thrown error. It returns a promise that resolves when the error is logged, and it never throws.
- Reporting the same error twice, or reporting it and then throwing it, logs it once.
- An error the request's `signal` caused, because the user left or the request timed out, is not a fault: it is logged at debug level, the same as when it is thrown.
- A reported `UserError` is logged as a warning and not sent to error tracking.
- A connection's own error is logged with its message cut to a summary, as a thrown error is, so the data a database or API error can carry stays out of the logs.
- Log lines written with `logger` carry the request's id and the step's `endpointId`, `stepId` and `connectionId`. Use other names for the plugin's own fields, since a field logged again under one of these names replaces Lowdefy's value in most log stores. Production logs should not hold the values a request reads or writes, so log ids and counts rather than documents or payloads.

#### Journey data sets

A connection type declares how it behaves when a journey runs on a [data set](/journey-data-sets) with `meta.dataSet` on its connection export. The dev server reads it before any request on the connection runs:

- `'redirect'`: the dev server merges the run's `databaseUri` and `databaseName` over the connection properties. Declare it only when the type takes its database from those two properties and nothing else, honours `databaseName`, and keys any client it caches between requests by the URI it is given, never by connection id alone.
- `{ redirect: ['mainMongoDBUri', 'databases.*'] }`: the type holds several database addresses at the properties listed (a `*` segment matches every key of a map), such as one main database and one per client. Each address that is a `_secret` or a literal URI is replaced with the run's URI naming the run's database for its own secret, so `client.db()` with no name lands in it. A listed address computed by another operator refuses. Declare it only when the type opens each client with the URI it is given, takes the database from the URI, and keys any client it caches by that URI.
- `'walled'`: the type holds no database URI and reaches MongoDB only through the walled client: its requests call the resolver's `walled(connectionId)` argument and pass the result to `getWalledCollection` from `@lowdefy/connection-mongodb/walled`. The connection passes unchanged, and the walled connections it names take the run's database. A type that also calls an outside service declares `'external'`.
- `'external'`: the type reaches an outside service (an HTTP API, email, an AI provider) and holds none of the app's data. It keeps its real target.
- No declaration: requests on the connection are refused under a data set. Leave a data store the dev server cannot redirect undeclared.

A data set journey clicks a block only when every connection its events reach declares `'redirect'`, `{ redirect: [...] }` or `'walled'`, or declares `'external'` and has requests to sink.

```js
export default {
  schema,
  meta: { dataSet: 'external' },
  requests: { AxiosHttp },
};
```

#### Schema Validation

A [JSON Schema](https://json-schema.org/) schema can be used to validate the connection and request properties before they are passed to the request function. The [ajv-errors](https://ajv.js.org/packages/ajv-errors.html) package is used to provide useful error messages if the schema validation fails. Attached the json-schema to the request function with property `schema`, to validate request input before the request function is called.

#### Examples

###### A simplified version of the AxiosHttp request:

```js
import axios from 'axios';
import { mergeObjects } from '@lowdefy/helpers';

import schema from '../schema.js';

async function AxiosHttp({ request, connection }) {
  const config = mergeObjects([connection, request]);
  const res = await axios(config);
  const { status, statusText, headers, method, path, data } = res;
  return { status, statusText, headers, method, path, data };
}

AxiosHttp.schema = schema; // Attached json-schema used to validate request input before the request function is called.
AxiosHttp.meta = {
  checkRead: false,
  checkWrite: false,
};

export default AxiosHttp;
```
# previous_page_title: Blocks
# previous_page_id: plugins-blocks
previous_page_title: Actions # while blocks doesn't exist
previous_page_id: plugins-actions
next_page_title: Operators
next_page_id: plugins-operators
