/*
  Copyright 2020-2026 Lowdefy, Inc

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/

import { ConfigError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

import excludeLogFields from '../excludeLogFields.js';
import getCollection from '../getCollection.js';
import mapMongoError from '../mapMongoError.js';
import getCollectionWriteStage from '../tenant/getCollectionWriteStage.js';
import injectTenantIntoPipeline from '../tenant/injectTenantIntoPipeline.js';
import stampTenantOnLogRecord from '../tenant/stampTenantOnLogRecord.js';
import { assertUnscopedPipeline } from '../tenant/guardUnscopedWrite.js';
import { serialize, deserialize } from '../serialize.js';
import requestMetas from '../requestMetas.js';
import schema from './schema.js';

function checkOutAndMerge({ pipeline, connection }) {
  if (connection.write !== true) {
    pipeline.forEach((stage) => {
      if (getCollectionWriteStage({ stage })) {
        throw new ConfigError(
          'Connection does not allow writes and aggregation pipeline contains a "$merge" or "$out" stage.'
        );
      }
    });
  }
}

async function MongodbAggregation({
  blockId,
  connection,
  connectionId,
  pageId,
  payload,
  request,
  requestId,
  signal,
  tenant,
  tenantGuard,
}) {
  const deserializedRequest = deserialize(request);
  const { options } = deserializedRequest;
  let { pipeline } = deserializedRequest;
  checkOutAndMerge({ pipeline, connection });
  if (tenant) {
    // Recursive $match prepend over the whole pipeline tree - $lookup,
    // $unionWith, and $facet branches. An entry $match holding $text gets
    // the tenant equality merged in instead. First-stage-only entry stages and
    // $graphLookup are refused unless the verdict carries authored: true
    // (tenant: authored on the request), in which case the developer-authored
    // tenant clause is audited against the verdict instead. Also rejects
    // $out/$merge outright on tenant connections (they write whole
    // collections outside the stamp path, even when write is allowed).
    pipeline = injectTenantIntoPipeline({ pipeline, tenant });
  }
  if (tenantGuard) {
    assertUnscopedPipeline({ pipeline, field: tenantGuard.field, readOnly: tenantGuard.readOnly });
  }
  const { collection, logCollection } = await getCollection({ connection });
  let res;
  try {
    // The request's signal stops the aggregation when nobody waits for it any more.
    const cursor = await collection.aggregate(pipeline, { ...options, signal });
    res = await cursor.toArray();
    // A read-only pipeline changes nothing, so only a pipeline that writes is logged. Its
    // $merge or $out stage is the last one and returns no documents, so the record holds the
    // pipeline and no response. With `explain` set, even to false, the driver only asks the
    // server to plan the pipeline, so nothing is written and nothing is logged.
    if (
      logCollection &&
      type.isNone(options?.explain) &&
      pipeline.some((stage) => getCollectionWriteStage({ stage }))
    ) {
      await logCollection.insertOne(
        stampTenantOnLogRecord({
          record: excludeLogFields({
            connection,
            record: {
              args: { pipeline, options },
              blockId,
              connectionId,
              pageId,
              payload,
              requestId,
              timestamp: new Date(),
              type: 'MongoDBAggregation',
              meta: connection.changeLog?.meta,
            },
          }),
          tenant,
        })
      );
    }
  } catch (error) {
    throw mapMongoError(error, { connection, requestType: 'MongoDBAggregation', signal });
  }
  return serialize(res);
}

MongodbAggregation.schema = schema;
MongodbAggregation.meta = requestMetas.MongoDBAggregation;

export default MongodbAggregation;
