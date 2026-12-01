---
'@lowdefy/connection-mongodb': patch
---

fix(connection-mongodb): The change log records bulk writes and aggregations that write

A MongoDB connection with `changeLog` logged nothing for a `MongoDBBulkWrite` or for a `MongoDBAggregation` whose pipeline writes with `$merge` or `$out`, so those changes left no trace in the log collection. Both now log a record like the other write requests, with the request context, `timestamp`, `type` and `changeLog.meta`. A `MongoDBBulkWrite` logs one record per call, with the operations and the driver response. A `MongoDBAggregation` logs one record when the pipeline has a top-level `$merge` or `$out` stage, with the pipeline and options and no response, since such a stage returns no documents; a read-only aggregation still logs nothing. `changeLog.exclude` applies to both: each bulk operation, and each pipeline stage that sets fields, including `$documents`, a `$unionWith` or `$lookup` pipeline and `$merge`'s `whenMatched` pipeline. Filter stages (`$match`, `$sort`, `$limit`, `$skip`, `$sample`) and `let` variables are logged as they are, as an update's filter is. A bulk write on a tenant connection stamps its record with the organization, as the other writes do, and so does the walled client's `bulkWrite`, which runs the `MongoDBBulkWrite` request.
