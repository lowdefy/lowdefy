---
'@lowdefy/server-dev': minor
'@lowdefy/test-utils': minor
'@lowdefy/node-utils': minor
'@lowdefy/docs-content': patch
---

feat(server-dev): Data-set journeys redirect plugin types that hold several databases

A plugin connection type that holds several database addresses, such as one main database and one per client, can now run under a data-set journey. It declares the properties that hold them:

```js
meta: { dataSet: { redirect: ['mainMongoDBUri', 'databases.*'] } }
```

Under a data set each address at those paths (a `*` segment matches every key of a map) that is a `_secret` or a literal URI is replaced with the run's URI, naming in its path the run's database for that address's own secret, so `client.db()` with no name lands in it and different secrets read different run databases. An address computed by another operator refuses with a message that names its property. The step rails treat the declaration as they treat `redirect`, in the browser and headless.

Data sets can key `fixtures`, `generate` and `indexes` by `<collection>@<SECRET_NAME>`, such as `jobs@MONGODB_URI_CLIENT_A`, to load a collection into the database a secret's URI names, for types that have no `MongoDBCollection` connection per collection. A secret no connection reads its database from is refused before the journey runs.

A journey's `expect: { db }` with no `connectionId` still reads the one database the app's `MongoDBCollection` connections write to: the databases such a type adds do not count, since `expect.db` cannot name them.
