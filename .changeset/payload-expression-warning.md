---
'@lowdefy/build': minor
'@lowdefy/errors': minor
---

feat: Warn on payload values MongoDB may read as field references

In an aggregation expression a string starting with `$` is a field reference and `$$` a variable, so a caller who sends `"$password_hash"` or `"$$ROOT"` where a request puts `_payload` copies those fields into the result. No `$` key is involved, so the refusal of `$` keys does not catch it.

The build now warns, under the new check slug `payload-expression`, when a MongoDB page request or endpoint step puts `_payload` directly in an expression context: the `$addFields`, `$set`, `$project`, `$group`, `$replaceRoot`, `$replaceWith`, `$bucket`, `$bucketAuto`, `$sortByCount`, `$redact`, `$setWindowFields` and `$fill` stages, `$expr` anywhere, `$lookup.let`, `$graphLookup.startWith`, an `update` given as a pipeline, and the pipelines inside `$facet`, `$lookup` and `$unionWith`. Wrap the value in `$literal`, or in `payloadSchema` type the key as a non-string, give it a `pattern` or list its values in an `enum`, to settle it. The check is a heuristic: it does not follow `_step`, `_state`, `_item` or operator wrappers around `_payload`.

The same slug warns when a request or endpoint allows `$` keys under a payload path (`payloadOperators: { allow: [...] }`) and reads that path in a `filter`, `query` or `pipeline` property. Both warnings stay warnings in production builds, one per request or step, and `~ignoreBuildChecks: [payload-expression]` silences them.
