---
'@lowdefy/connection-mongodb': patch
'@lowdefy/build': patch
'@lowdefy/docs': patch
'@lowdefy/docs-content': patch
---

fix(connection-mongodb): A text index search in an aggregation runs on a tenant connection

On a connection scoped by the tenant wall, a `MongoDBAggregation` whose first stage is a `$match` with `$text` failed with "$match with $text is only allowed as the first pipeline stage": the wall put its organization `$match` in front of it. The wall now adds the organization clause to that `$match` (`$and` of the request's match and the `organization_id` equality) and puts nothing before it. The same applies to a `$lookup` or `$unionWith` pipeline that starts with a `$text` match.

The request needs no `tenant: authored` and does not name `organization_id`. A text index with `organization_id` first, `{ organization_id: 1, title: 'text' }`, is served by the merged match.
