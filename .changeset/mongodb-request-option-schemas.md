---
'@lowdefy/connection-mongodb': minor
---

feat: MongoDB requests check their `options` against the driver's settings

The MongoDB driver ignores a setting it does not know, so a misspelt `maxTimeMs`, or `maxTimeMS: "30000"`, ran the query with no time limit and no warning. Each MongoDB request's `options` now lists the settings its driver call takes, with their types, and a request with any other key fails with an error that names it, such as `Request "MongoDBFind" property "maxTimeMs" is not allowed.`

- `maxTimeMS`, `batchSize`, `skip` and the other counts must be whole numbers; `readPreference` and `readConcern` must be one of their modes or levels; `collation` needs a `locale`; `writeConcern` takes `w`, `journal` and `wtimeoutMS`.
- `MongoDBVersionedUpdateOne` checks `options.find`, `options.insert` and `options.update` the same way, and rejects any other key under `options`.
- `session`, and the settings the driver deprecates and ignores (`timeoutMS`, `timeoutMode`, `oplogReplay`), are rejected.
- `MongoDBUpdateOne` and `MongoDBDeleteOne` take only the settings that both of their calls take (`updateOne` and `findOneAndUpdate`, `deleteOne` and `findOneAndDelete`), so the request behaves the same with or without a change log. `MongoDBDeleteOne` no longer takes `ordered`, and `MongoDBFindOne` no longer takes `limit`, `batchSize` or `noCursorTimeout`, which those calls never used.
- The connection's `options` (MongoClient settings, already passed to the driver) is now declared in the connection schema.

Check your apps for MongoDB requests whose `options` hold a key the request docs don't list: those requests now fail until the key is fixed or removed. An `options` key whose value is an operator is checked once the operator has run.
