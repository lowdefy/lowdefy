# Journey Data Sets

A **data set** gives [config test journeys](/config-tests) a database of their own. You declare test data, and the people journeys act as, in `tests/data/<name>.yaml`. Everything a data set loads is committed, so every machine runs a journey on the same data. A journey that names the data set with `data:` runs against fresh in-memory MongoDB databases loaded with that data, one for each database your connections name. Journeys on a data set may write freely: every run starts from the same data, and the developer's own database is never touched.

```yaml
- name: member assigns an open ticket to a teammate
  pageId: tickets
  data: tickets
  user: member
  steps:
    - click: { blockId: tickets_grid, containing: t-empty-title, column: assignee }
    - select: { blockId: assignee, value: Grace Hopper }
    - as: outsider
    - goto: tickets
    - expect: { text: { blockId: tickets_grid, contains: No tickets } }
```

Without `data:`, a journey runs exactly as before, against whatever database the app's connections point at.

## Data set files

A data set is a plain YAML file in `tests/data/` under the config directory. The file name is the data set's name: lowercase letters, digits, `-` and `_`.

```yaml
# tests/data/tickets.yaml
fixtures: # committed documents, keyed by connection id
  tickets:
    - { _id: t-empty-title, organizationId: org_a, title: '', status: open }
  organizations:
    - { _id: org_a, name: Acme Test Co }
generate: # optional: seeded background documents, the same on every machine
  seed: 7
  tickets:
    count: 200
    fields:
      organizationId: org_b
      title: { text: { words: [3, 8] } }
      status: { oneOf: [open, pending, closed], weights: [3, 1, 6] }
indexes: # optional, keyed by connection id, in the listIndexes() shape
  tickets:
    - { key: { organizationId: 1, number: 1 }, unique: true }
users: # the people journeys act as
  owner: { id: u_1, roles: [admin], organizationId: org_a }
  member: { id: u_2, roles: [member], organizationId: org_a }
  outsider: { id: u_9, roles: [admin], organizationId: org_b }
```

A data set can be as small as one organization and its owner:

```yaml
# tests/data/empty-org.yaml
fixtures:
  organizations: [{ _id: org_new, name: New Co }]
users:
  owner: { id: u_new, roles: [admin], organizationId: org_new }
```

| Key        | Description                                                                                                                                                                                                                                                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `extends`  | Data sets to load first, by name, e.g. `[base]`. See [Extending a data set](#extending-a-data-set).                                                                                                                                                                                                                                                                |
| `fixtures` | Documents to load, keyed by connection id. Dates use the serializer's `{ "~d": "2026-01-02T00:00:00.000Z" }` marker, ObjectIds use `{ _oid: '<hex>' }` and MongoDB decimals use `{ '~dec': '12.50' }` (a string, stored as a Decimal128). A fixture with an `_id` replaces any earlier document with that `_id`; one without is inserted.                          |
| `generate` | Documents made from a small spec with a fixed seed, keyed by connection id like `fixtures`. See [Generated documents](#generated-documents).                                                                                                                                                                                                                       |
| `users`    | The people journeys act as, keyed by name. Each is an inline user object, the shape a journey's inline `user:` takes. They are injected callers and carry no credentials: `password` is refused.                                                                                                                                                                   |
| `indexes`  | Indexes to create, keyed by connection id, in the shape MongoDB's `listIndexes()` returns: `key`, an optional `name`, and any other option (`unique`, `sparse`, `partialFilterExpression`, `collation`, `weights`, …), passed to `createIndexes` as given. `v` and `ns` are refused. Two connections that load one collection in one database merge their indexes. |

## Extending a data set

A data set can load other data sets first with `extends`, so a set that is "the base tenant plus a second tenant" does not copy the base tenant's rows:

```yaml
# tests/data/two-orgs.yaml
extends: [base]
fixtures:
  organizations:
    - { _id: org_b, name: Beta Test Co }
users:
  outsider: { id: u_9, roles: [admin], organizationId: org_b }
```

- **Order.** Each extended set loads first, in the order `extends` lists them, then this file. An extended set can extend others; a set reached twice loads once, at its first place. A cycle is refused.
- **Fixtures and indexes** add up per connection. The usual rules then apply across files: a later fixture with an `_id` replaces an earlier one, and a later index with the same `key` replaces an earlier one.
- **Users** with the same name: the later file's user replaces the earlier one.
- **`generate` stays per file.** Only the named data set's own `generate` runs. Its `ref` fields and `_id` checks see every fixture, including the extended sets' fixtures.
- `lowdefy data list`, the `lowdefy journeys` commands and journey runs all read the merged data set.

## Generated documents

`generate` gives a data set volume and realistic neighbours without copying a real database: a list page with 400 invoices, a search over many customers, a report over months of dates. A `seed` makes the output identical on every machine and every run; change it to get a different, equally fixed set.

```yaml
generate:
  seed: 7
  customers_db:
    count: 50
    fields:
      name: { company: true }
  invoices_db:
    count: 400
    fields:
      _id: { sequence: { prefix: inv-, start: 1 } }
      status: { oneOf: [draft, sent, paid], weights: [1, 2, 5] }
      amount: { number: { min: 10, max: 5000, decimals: 2 } }
      issued: { date: { from: 2026-01-01, to: 2026-09-30 } }
      note: { text: { words: [3, 12] } }
      contact: { name: true }
      email: { email: true }
      customerId: { ref: customers_db }
      currency: ZAR
```

Each key under `generate` other than `seed` is a connection id, with `count` (how many documents) and `fields` (how to make each field). A field's value is one of these kinds:

| Kind       | Example                                              | Makes                                                                                                                                                                             |
| ---------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a literal  | `currency: ZAR`                                      | The value as written, in every document. A string, number, boolean, `null`, list, or a `~d` date, `_oid` or `~dec` marker. Write any other object as `{ literal: { ... } }`.      |
| `oneOf`    | `{ oneOf: [draft, sent, paid], weights: [1, 2, 5] }` | One of the values. `weights` is optional, one number per value; without it each value is equally likely.                                                                          |
| `number`   | `{ number: { min: 10, max: 5000, decimals: 2 } }`    | A number from `min` to `max`, rounded to `decimals` places (default `0`, whole numbers).                                                                                          |
| `date`     | `{ date: { from: 2026-01-01, to: 2026-09-30 } }`     | A date between `from` and `to`, loaded as a date, as a fixture's `~d` marker is. Each bound is a UTC date (`2026-01-31`) or a date-time with its offset (`2026-01-31T09:00:00Z`). |
| `text`     | `{ text: { words: [3, 12] } }`                       | A sentence of that many words from a small built-in word list.                                                                                                                    |
| `name`     | `{ name: true }`                                     | A person's name, such as `Grace Okafor`, from small built-in lists.                                                                                                               |
| `email`    | `{ email: true }`                                    | An address at a reserved example domain, such as `maya.chen@example.org`, so it can never reach a real inbox.                                                                     |
| `company`  | `{ company: true }`                                  | A made-up company name, such as `Harbor Logistics Ltd`.                                                                                                                           |
| `sequence` | `{ sequence: { prefix: inv-, start: 1 } }`           | `inv-1`, `inv-2`, …, one per document. Without `prefix` it makes numbers; `sequence: true` counts from 1.                                                                         |
| `ref`      | `{ ref: customers_db }`                              | The `_id` of a document of another connection, from its fixtures or its generated documents. Connections are generated in the order their refs need; a cycle is refused.          |

- **`_id`.** A document's `_id` is `<connection id>-1`, `<connection id>-2`, … unless `fields` sets it. A generated `_id` that is also a fixture's `_id`, or that is generated twice, is refused, also across connections that name one collection.
- **Stable.** Each field has its own seeded sequence, so adding a field or a connection leaves every other field's values as they were.
- **Size advice.** A connection that loads more than 1,000 documents (fixtures and generated together) gets a warning saying it is not advised. Every journey on the data set loads that many documents, so keep the count to what a page needs. It is never refused.
- **No dependency.** The lists are small and built in; nothing is downloaded.

Rules, checked before any browser opens:

- **Plain YAML.** No `_ref` and no operators: a data set is test input, not app config. Share rows between data sets with `extends`.
- **Connections.** Every connection id in `fixtures`, `generate` and `indexes` must be a `MongoDBCollection` connection whose `collection` is a literal string, and whose `databaseName` is a literal string or not set. Two connections that name one collection in one database load into it together. A key can also name a database by its secret instead of a connection, see [Keying by database](#keying-by-database).
- **One database per target.** A run gives each database your connections name its own database: connections with the same `databaseUri` secret (or literal) and `databaseName` share one, and connections that differ in either read different ones, as they do outside the run. So an app that reads several databases can seed a collection name in each, such as `users` in its own database and in an auth database. The run compares the secret names, not their values, so two secrets that hold the same URI get separate run databases. A connection whose `databaseUri` or `databaseName` is computed per request reads the run's first database.
- **Keying by database.** A key of the form `<collection>@<SECRET_NAME>`, such as `jobs@MONGODB_URI_CLIENT_A`, loads that collection into the run database for the database the secret's URI names. See [Keying by database](#keying-by-database).
- **Indexes first.** Each collection's indexes are created before any document is loaded, so a fixture or generated document that breaks a unique index fails the load and names the document, the index and the duplicate key. A TTL index is loaded as a plain index, so old fixture dates are never deleted mid-run.

## Keying by database

A plugin connection type that holds several database addresses (see [Types with several databases](#types-with-several-databases)) has no `MongoDBCollection` connection for each collection it reads. Key its data by the collection and the secret that holds the database's URI, joined by `@`:

```yaml
# tests/data/jobs.yaml
fixtures:
  jobs@MONGODB_URI_CLIENT_A:
    - { _id: job-a1, status: open }
  jobs@MONGODB_URI_CLIENT_B:
    - { _id: job-b1, status: open }
  projects@MONGODB_URI_MAIN:
    - { _id: project-1, name: Test project }
indexes:
  jobs@MONGODB_URI_CLIENT_A:
    - { key: { status: 1 } }
users:
  manager: { id: u_1, roles: [manager] }
```

- The key works in `fixtures`, `generate` and `indexes`, and in a `generate` field's `ref`. A generated document's default `_id` is `<key>-1`, `<key>-2`, …, so give `_id` a `sequence` when that reads badly.
- The database is the one the secret's URI names with no `databaseName`, the same database a `MongoDBCollection` connection with that `databaseUri` and no `databaseName` reads. So `tickets@MONGODB_URI` and a `tickets` connection on `MONGODB_URI` load into one collection, and the usual `_id` rules apply across them.
- The secret must be one a connection reads its database from: a `MongoDBCollection` `databaseUri` with no `databaseName`, or an address a type with several databases holds. Any other secret fails before a browser opens, listing the secrets a key can name, so a misspelt secret never loads a database nothing reads.
- The run compares secret names, not their values, as it does for connections.
- Only a secret can be named. An address written as a literal URI still gets a run database of its own, but a data set cannot load it, so it starts empty.

## Named users and `as`

`user:` takes two more forms on a data set journey: the name of one of the data set's users, or a list of them.

| `user`           | The journey acts as                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| left out         | the default roleless headless user                                                                       |
| an object        | that inline user                                                                                         |
| `none`           | nobody: the journey signs in through the app (refused on a data set while auth is configured, see below) |
| any other string | that data set user, e.g. `user: member`                                                                  |
| a list of names  | each of those data set users in turn, e.g. `user: [admin, member]` (see below)                           |

`as: <name>` switches to another person with their own browser. When the name is a user of the journey's data set, that actor acts as that user. Any other name opens as the journey's `user`, as before. So a two-person journey (`owner` invites, `outsider` must not see the tenant's rows) needs no sign-in at all.

A user name with no `data:`, or a name the data set does not declare, fails before a browser opens.

## One journey, several users

When several roles are promised the same flow, list their users rather than copying the journey once per role:

```yaml
name: edits a ticket
pageId: ticket
data: tickets
user: [admin, member]
steps:
  - click: edit_button
  # ...
```

`lowdefy test` and `lowdefy_run_tests` run the journey once as each user, each on fresh databases of its own, and report each run on its own line as `<name> [<user>]`:

```
PASS  edits a ticket [admin]  (6 steps, 2310ms)
FAIL  edits a ticket [member]
```

`--filter` matches that name, so `lowdefy test --filter "[member]"` runs only the member's run, and a full-suite recording and coverage see each user's run apart. `--repeat` repeats each run. Lints read the journey once.

- A list holds data set user names only, needs `data:`, and names each user once. `none` and inline user objects stay single values.
- `as:` steps work as before: the journey's first actor, `main`, is the run's user, and any other `as:` name that is a data set user opens as that user.
- A role that must be refused (it lands on `/404`, or the feature is hidden) expects a different outcome, so it is a journey of its own, not another user in the list.

## The fixture rule

Generated documents are background: they give a page volume, realistic shapes and neighbouring records. A journey depends only on values written for it:

- Every value a journey types, selects, clicks by text, puts in `urlQuery` or `pathParams` (the values of a [page path](/page-paths)'s placeholders) or asserts comes from the data set's `fixtures` or `users`, or is UI text from the app's config (labels, titles, options). A generated value is the same on every machine, but it changes when the spec or the seed does, and nobody reading the journey can see where it came from.
- Target grid rows with `containing: <fixture value>`, never a bare `row: N`. A state path with an array index, such as `locations.0.path`, has the same problem: assert it only on a list the fixtures own outright, or assert by text.
- Keep generated documents away from the fixture tenant. Let the fixtures own one organization completely, and generate other organizations' rows around it.

Fixture records are test data written for the journey: never rows copied with credentials, tokens or external ids intact.

## What `lowdefy test` prints

`lowdefy test` prints each data set once per run, as `data tickets: 203 documents`, and the warnings its load returned (size advice). `lowdefy data list` prints each data set in `tests/data/` with the documents it loads and the users it names.

## How a journey reaches its database

A data set journey runs on the running dev server, beside your own browser tabs:

1. The dev server starts one in-memory MongoDB replica set the first time a data set journey runs, on a free port from 49152 up so it never holds a port one of your apps needs. It stops, and its files are removed, when the dev server stops; if it dies, the journey that finds it fails and the next one starts a new store. The first run downloads the MongoDB binary once (`Downloading MongoDB <version> for journey data sets (once).`). Set `MONGOMS_VERSION` to match your cluster's MongoDB version.
2. Each journey run gets databases of its own on it, one per database target (see **One database per target** above), each loaded with its connections' indexes, then generated documents, then fixtures. Runs never see each other's writes, so an agent's journey can run alongside `lowdefy test`. The databases a finished run used are kept for the next run on the same data set, which empties them and loads the data set again, as that is several times faster than creating new ones. A collection that gained an index or an option is dropped first, and so is a view and any collection the data set does not load, so each run starts from exactly its data set's collections, documents and indexes.
3. Every browser the journey opens carries a cookie that only the dev server's own headless browser can produce. Requests with it read the run's databases. Your own tabs carry no such cookie and keep using your real database on the same server.
4. When the journey ends, its browsers close, the dev server waits up to 30 seconds for background work the journey started (detached `CallApi` calls, background endpoint work), and then keeps the run's databases for the next run on its data set. They are dropped instead when background work is still running after the 30 seconds, or a request of the run is still running, and in any case when the dev server stops.

**What is redirected:** every connection read under a data set journey goes through one check, for requests, endpoint routines, background and detached endpoint calls, websocket change stream sources, and module connections alike. The check reads the connection type's `meta.dataSet` declaration:

- `redirect`: the run's database URI, and the name of the run's database for the connection's own target, are merged over the connection's `properties`, whether or not the data set lists the connection. Core `MongoDBCollection` declares it.
- `{ redirect: [...properties] }`: the type holds several database addresses, at the properties listed. Each address is replaced with the run's URI, naming in its path the run's database for that address's own target. See [Types with several databases](#types-with-several-databases). Plugin types declare it; no core type does.
- `walled`: the type holds no database address and reaches MongoDB only through the walled client, by naming walled `MongoDBCollection` connections. Its connection passes unchanged, and each walled connection it names is read through the same check, so it takes the run's database for its target as any `redirect` connection does. Plugin types declare it; no core type does.
- `external`: the type reaches an outside service, not your app's data. Under a data set journey every request of the type is sunk: it is recorded and answers `null`, and nothing is sent (see [Requests to outside services are sunk](#requests-to-outside-services-are-sunk)). Core `AxiosHttp`, `SendGridMail`, `SMTP`, `Stripe`, `AIGateway`, `Anthropic`, `OpenAI`, `Google`, `Mcp`, `TregConnection`, `AwsS3Bucket`, `AzureBlobContainer` and `GoogleCloudStorageBucket` declare it.
- No declaration: the journey fails with `Connection "<id>" (type <type>) cannot run under data set "<name>": its type does not say how to redirect it.` Core `Knex`, `Redis`, `Elasticsearch`, `GoogleSheet` and `TestConnection` refuse, and so does any plugin type that has not declared.

A `redirect` connection whose whole `properties` is an operator (a top-level key starting with `_`, such as `_if` or `_ref` evaluated at runtime) also refuses, because the check cannot see what it evaluates to. Operators inside the properties are fine: `databaseUri: { _secret: MONGODB_URI }` is replaced by the run's URI before any operator runs. A type with several databases refuses the same way when one of its listed addresses is computed, see below.

The browsers a data set journey opens stay on one host of the dev server. A request to the dev server's port on another host (`127.0.0.1` when the journey opened `localhost`, `[::1]`, a LAN address) would carry no data set cookie, so it is stopped in the browser and the step fails with `Journey left its origin <origin> for <url>; a data set journey must stay on one host of the dev server.` Requests to other ports and other sites are untouched.

**What is not redirected:**

- Connection types declared `external` (HTTP APIs, email, payments, AI providers, MCP, object storage) are never given the run's databases. Their requests are sunk, as described below. An agent cannot run: it calls its model provider and MCP servers itself, with no request to sink, so building it from an `external` connection fails the journey with `Connection type <type> cannot run under data set "<name>": an agent or MCP server built on it would call the real service, and a data set records requests but cannot answer for an agent.`
- Code that reads a database URI from anywhere but its connection's `properties`, such as a secret or environment variable read directly. A plugin type that declares `redirect` and does this breaks its declaration.
- The auth engine. Data set journeys never reach it: their requests carry injected users, and `/api/auth/*` answers 404 for them.
- Atlas Search (`$search`, `$vectorSearch`): pages whose requests use it fail on the in-memory database, which has no search engine.

### Plugin connection types

A plugin connection type runs under a data set journey only when it declares `meta.dataSet` on its connection export:

```js
export default {
  schema,
  meta: { dataSet: 'redirect' },
  requests: { MyStoreFind, MyStoreInsert },
};
```

Declare `redirect` only when the type takes its database from `properties.databaseUri` and `properties.databaseName` and nothing else. It must honour `databaseName`, as `MongoDBCollection` does, and key any client it keeps between requests by the URI it is given, never by connection id alone: a client cached by connection id keeps the database it first opened, which can be your real one.

### Types with several databases

A type that holds more than one database address, such as one main database and one per client, declares the properties that hold them:

```js
// connection export
export default {
  schema,
  meta: { dataSet: { redirect: ['mainMongoDBUri', 'databases.*'] } },
  requests: { BoardFind, BoardUpdate },
};
```

```yaml
# a connection of the type
id: board
type: Board
properties:
  mainMongoDBUri:
    _secret: MONGODB_URI_MAIN
  databases:
    client_a:
      _secret: MONGODB_URI_CLIENT_A
    client_b:
      _secret: MONGODB_URI_CLIENT_B
```

- Each entry is a property path. A `*` segment matches every key of a map, so `databases.*` names `databases.client_a` and `databases.client_b`.
- Under a data set journey each address at those paths that is a `_secret` or a literal URI is replaced with the run's URI. The URI names the run's database in its path, so `new MongoClient(uri)` and `client.db()` with no name land in it.
- Each address gets the run database of its own target, keyed by its secret name as **One database per target** above does: `MONGODB_URI_MAIN`, `MONGODB_URI_CLIENT_A` and `MONGODB_URI_CLIENT_B` read three separate run databases, and a `MongoDBCollection` connection on `MONGODB_URI_MAIN` with no `databaseName` shares the main one. Load their data with keys such as `jobs@MONGODB_URI_CLIENT_A` (see [Keying by database](#keying-by-database)).
- An address computed by any other operator, or a map computed by one, refuses with a message that names it: `Connection "board" (type Board) cannot run under data set "jobs": its property "databases.client_b" is computed by an operator, so the redirect cannot be checked.` A path that leads to nothing (a client the connection does not list) is left alone.
- The step rails treat the type as they treat `redirect`.

Declare it only when the type reaches its databases through those addresses and nothing else. It must open its client with the URI it is given and take the database from the URI (`client.db()` with no name, or the URI's own database). A client it keeps between requests must be keyed by that URI, never by client name or connection id alone: a client cached by name keeps the database it first opened, which can be your real one.

Declare `walled` when the type holds no database URI and reaches MongoDB only through the walled client: its requests call the resolver's `walled(connectionId)` argument and pass what it returns to `getWalledCollection` from `@lowdefy/connection-mongodb/walled`. The walled connections it names follow the data set on their own, so its writes land in the run's databases:

```js
// connection export
export default {
  schema,
  meta: { tenant: false, dataSet: 'walled' },
  requests: { AcceptMatch },
};

// request resolver
import { getWalledCollection } from '@lowdefy/connection-mongodb/walled';

async function AcceptMatch({ connection, request, walled }) {
  const matches = getWalledCollection(await walled(connection.mongoConnectionId));
  return matches.updateOne({ _id: request.matchId }, { $set: { accepted: true } });
}
```

A type that also calls an outside service declares `external` instead, and its requests are sunk under a data set journey. Declare `external` only for a type that reaches an outside service and holds none of your app's data. Leave it undeclared for any other data store: data set journeys that use it are refused rather than run against your real data.

A `walled` type can have some request types that reach an outside service, such as one that downloads files or calls an AI provider. Declare `meta.dataSet: 'external'` on those request resolvers. Under a data set journey only those requests are sunk; the type's other requests run for real against the run's databases:

```js
// request resolver
async function GenerateAnswers({ connection, request, walled }) {
  // calls an AI gateway
}
GenerateAnswers.meta = { checkRead: true, dataSet: 'external' };

// connection export
export default {
  schema,
  meta: { tenant: false, dataSet: 'walled' },
  requests: { AcceptMatch, GenerateAnswers },
};
```

The sunk request is recorded in `sunk` like any other, with its `connectionType` and `requestType`. A request-level `external` is honoured on any connection type that has request resolvers, not only `walled` ones.

The dev server cannot check a `walled` or `external` declaration, since a connection's properties are evaluated later and may read secrets. It is your promise as the plugin author.

## Steps a data set journey refuses

A data set journey checks every step that acts on a block and can fire its events: `click`, `open` (which fires a dropdown's `onOpenChange`), `fill` and `select` (which fire the input's `onChange`), and `press` (which fires the events of the blocks around the focused element, such as an input's `onPressEnter`, a button's `onClick` or a modal's `onCancel` on Escape, and of every shown block whose event `shortcut` the keys match). It fails two kinds of such step, so that it never reaches a real service and never fails for a reason that is not the app's. A step on a connection the data set cannot run is refused before it acts (an `open` before the dropdown opens), naming the block and why; a step that runs an auth action fails once it has run. The examples below are clicks; an `open`, `fill`, `select` or `press` names itself instead (`... so a data-set journey cannot fill it.`, `... cannot press a key that fires its events.`).

- A click on a block whose events reach a connection, through a `Request` action or a `CallAPI` into an endpoint routine, whose type declares nothing, declares `external` but has no request resolvers, or that has no connection artifact. Connections whose type declares `redirect`, `{ redirect: [...] }` or `walled` (such as `MongoDBCollection`) run against the run's databases, and connections whose type declares `external` have their requests sunk, so both can be clicked. The message names the declaration, so you know what to change:

  - No declaration: `Block "export_rows" reaches connection "warehouse" (Knex, no dataSet declaration), which a data set cannot redirect, so a data-set journey cannot click it.`
  - No artifact: `Block "sync" reaches connection "legacy" (no connection artifact), which a data set cannot redirect, so a data-set journey cannot click it.`
  - `external` with no request resolvers: `Block "connect" reaches connection "tools" (Mcp, dataSet: external), which reaches a real service, so a data-set journey cannot click it.`

  The rails read the declaration only. A `redirect` connection whose `properties` the check above refuses passes the rails, and the step fails with that check's message when the request runs.

- A click that runs an action that calls the auth engine (`Logout`, `Login`, `ChangePassword` and the other auth actions). Data set users are injected and have no auth session, so these fail every time. Unlike the connection check, this one is made while the click runs: the step fails only if the action executes, and the message names the block and the action (`Block "logout_button" ran the auth action Logout, which a data-set journey cannot run: ...`). A click whose auth action is skipped works, so you can test the paths that stop before it: a `Validate` that throws on an empty form, an endpoint that refuses a duplicate, an action with a `skip:` condition that is true.

Headless runs (`lowdefy test`) refuse the same steps before they act. A headless `press` is Enter in the input filled last, and checks the blocks the browser checks: that input, the blocks around it up to an enclosing modal or drawer, and every shown block whose `shortcut` Enter fires. A headless run stops at an auth action instead, and reports that the journey needs a browser. `UpdateSession` is the exception: headless, it sets the journey's user again and goes on (see [Headless runs](/config-tests#headless-runs)), where a browser run on a data set fails a step that runs it.

The block is the one the step acts on: the target's block, or for a `text` or `containing` target, the nearest block around the element it matched. A `select` checks the block of the option it picks, and a `press` checks every block it can fire: the blocks around the focused element (an open modal or drawer included) and each block with a matching `shortcut`. Request and endpoint ids computed by operators are not followed by the connection check. Journeys without `data:` act on anything. Cover such controls with a journey that runs off data sets, against a test database.

## Requests to outside services are sunk

Under a data set journey, every request of a connection type that declares `meta.dataSet: 'external'`, and every request type that declares `meta.dataSet: 'external'` on its own resolver, is replaced by a sink, in the dev server process that would have sent it. The request is still validated, read-checked and write-checked as for real, then recorded and answered with `null`; the service (mail, HTTP, payments, an AI provider, object storage) never sees it. Because the sink sits where the request runs, it holds for a branch of an endpoint the click does not take, a connection id an operator computes, and detached or background endpoint calls alike, which a check on the config could not promise.

A run that sank requests returns them, in the order they ran, as `sunk` beside its result:

```yaml
sunk:
  - connectionId: notifications-email
    connectionType: SMTP
    requestType: SMTPMailSend
    requestId: send
    pageId: evidence/review
    endpointId: null
    request: { to: owner@example.test, subject: ... }
```

`request` is the request's evaluated properties with the app's secrets scrubbed. The connection's own properties, which hold its credentials, are never recorded.

A routine that reads a sunk request's response gets `null`, so a step that needs the response (an order id from a payment API) reads nothing. Give the journey a [stub](/config-tests#stubs-and-forced-failures) that answers the request; a stubbed request is still recorded in `sunk`, and `expect: { sunk }` checks what was asked.

One request is not sunk: an `SMTP` request whose connection points at the dev server's mail capture (`LOWDEFY_DEV_SMTP_PORT`, on `127.0.0.1`, `localhost` or `::1`), so the `email` step keeps reading the mail a journey sends there. Nothing leaves the machine.

## Auth journeys stay on their harness

Data set users are injected callers. A journey that signs up or signs in through the app's own auth is an auth journey, and stays off data sets: run it against a test database as described under [The database](/config-tests#the-database). Two combinations are refused rather than run silently wrong:

- `user: none` on a data set journey that opens a page, while auth is configured. A signed-out actor's sign-in would write sessions to the app's real auth database while its requests read the data set. A journey with no `pageId` (calls and webhooks only) signs nobody in, so it runs signed out.
- Any data set journey while `auth.dev.mockUser` (or `LOWDEFY_DEV_USER`) is active. The mock user wins over the injected user, so the journey would act as someone outside the data set.

## Agents

The `lowdefy_run_journey` MCP tool takes `data` and the name and list forms of `user`, the same as the journey file, and returns the data set the journey ran on with its result. With a list it runs once as each user and returns `{ passed, runs: [{ user, ... }] }`, `passed` only when every run passed. `lowdefy_run_tests` and `lowdefy test --url` run data set journeys like any other, because the dev server they target does the loading.
