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

import injectTenantIntoPipeline from './injectTenantIntoPipeline.js';
import { expect, test } from 'vitest';

const tenant = { field: 'organization_id', value: 'org_a' };
const authoredTenant = { field: 'organization_id', value: 'org_a', authored: true };
const tenantMatch = { $match: { organization_id: 'org_a' } };
const equalsClause = { equals: { path: 'organization_id', value: 'org_a' } };

test('prepends the tenant $match to an empty pipeline', () => {
  expect(injectTenantIntoPipeline({ pipeline: [], tenant })).toEqual([tenantMatch]);
  expect(injectTenantIntoPipeline({ pipeline: undefined, tenant })).toEqual([tenantMatch]);
});

test('prepends the tenant $match to an authored pipeline', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [{ $match: { status: 'open' } }, { $sort: { _id: 1 } }],
      tenant,
    })
  ).toEqual([tenantMatch, { $match: { status: 'open' } }, { $sort: { _id: 1 } }]);
});

test('does not mutate the authored pipeline', () => {
  const pipeline = [{ $lookup: { from: 'other', localField: 'a', foreignField: 'b', as: 'j' } }];
  injectTenantIntoPipeline({ pipeline, tenant });
  expect(pipeline).toEqual([
    { $lookup: { from: 'other', localField: 'a', foreignField: 'b', as: 'j' } },
  ]);
});

const textMatch = { $text: { $search: 'apple' } };

test('a leading $text match gets the tenant equality merged in and nothing prepended', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [{ $match: textMatch }, { $sort: { score: { $meta: 'textScore' } } }],
      tenant,
    })
  ).toEqual([
    { $match: { $and: [textMatch, { organization_id: 'org_a' }] } },
    { $sort: { score: { $meta: 'textScore' } } },
  ]);
});

test('a leading $text match keeps its other clauses inside the authored half of the $and', () => {
  const authored = { $and: [textMatch, { $or: [{ status: 'open' }, { status: 'draft' }] }] };
  expect(injectTenantIntoPipeline({ pipeline: [{ $match: authored }], tenant })).toEqual([
    { $match: { $and: [authored, { organization_id: 'org_a' }] } },
  ]);
});

test('a $lookup sub-pipeline starting with a $text match gets the merge at its entry', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [
        { $lookup: { from: 'other', as: 'j', pipeline: [{ $match: textMatch }, { $limit: 5 }] } },
      ],
      tenant,
    })
  ).toEqual([
    tenantMatch,
    {
      $lookup: {
        from: 'other',
        as: 'j',
        pipeline: [{ $match: { $and: [textMatch, { organization_id: 'org_a' }] } }, { $limit: 5 }],
      },
    },
  ]);
});

test('a $unionWith sub-pipeline starting with a $text match gets the merge at its entry', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [{ $unionWith: { coll: 'other', pipeline: [{ $match: textMatch }] } }],
      tenant,
    })
  ).toEqual([
    tenantMatch,
    {
      $unionWith: {
        coll: 'other',
        pipeline: [{ $match: { $and: [textMatch, { organization_id: 'org_a' }] } }],
      },
    },
  ]);
});

test('the $text merge uses the custom tenant field name', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [{ $match: textMatch }],
      tenant: { field: 'workspace', value: 'w1' },
    })
  ).toEqual([{ $match: { $and: [textMatch, { workspace: 'w1' }] } }]);
});

test('the $text merge does not mutate the authored pipeline', () => {
  const pipeline = [{ $match: { $text: { $search: 'apple' }, status: 'open' } }];
  injectTenantIntoPipeline({ pipeline, tenant });
  expect(pipeline).toEqual([{ $match: { $text: { $search: 'apple' }, status: 'open' } }]);
});

test('throws when the tenant field is authored in a leading $text match', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $match: { ...textMatch, organization_id: 'org_b' } }],
      tenant,
    })
  ).toThrow('Tenant field "organization_id" can not be set in a $match stage');
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $match: { $and: [textMatch, { organization_id: 'org_b' }] } }],
      tenant,
    })
  ).toThrow('Tenant field "organization_id" can not be set in a $match stage');
});

test('a $text match that is not the first authored stage still gets the prepend', () => {
  // MongoDB refuses this pipeline with or without the wall: the wall only
  // merges into a $match that is already first.
  expect(
    injectTenantIntoPipeline({
      pipeline: [{ $sort: { _id: 1 } }, { $match: textMatch }],
      tenant,
    })
  ).toEqual([tenantMatch, { $sort: { _id: 1 } }, { $match: textMatch }]);
});

test('a leading $match without $text still gets the prepend', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [{ $match: { text: 'apple' } }],
      tenant,
    })
  ).toEqual([tenantMatch, { $match: { text: 'apple' } }]);
});

test('authored with only a leading $text match is refused: the wall scopes it mechanically', () => {
  expect(() =>
    injectTenantIntoPipeline({ pipeline: [{ $match: textMatch }], tenant: authoredTenant })
  ).toThrow(
    'Request declares "tenant: authored" but its pipeline contains no stage that requires an authored tenant clause'
  );
});

test('an authored $graphLookup after a leading $text match is audited and the match is merged', () => {
  const graphLookup = {
    $graphLookup: {
      from: 'other',
      startWith: '$parent',
      connectFromField: 'parent',
      connectToField: '_id',
      as: 'chain',
      restrictSearchWithMatch: { organization_id: 'org_a' },
    },
  };
  expect(
    injectTenantIntoPipeline({
      pipeline: [{ $match: textMatch }, graphLookup],
      tenant: authoredTenant,
    })
  ).toEqual([{ $match: { $and: [textMatch, { organization_id: 'org_a' }] } }, graphLookup]);
});

test('a leading $text match does not lift the refusals on later stages', () => {
  expect(() =>
    injectTenantIntoPipeline({ pipeline: [{ $match: textMatch }, { $out: 'copy' }], tenant })
  ).toThrow('can not contain "$out" or "$merge"');
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $match: textMatch }, { $merge: { into: 'copy' } }],
      tenant,
    })
  ).toThrow('can not contain "$out" or "$merge"');
  expect(() =>
    injectTenantIntoPipeline({ pipeline: [{ $match: textMatch }, { $collStats: {} }], tenant })
  ).toThrow('can not contain "$collStats" or "$indexStats"');
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $match: textMatch }, { $graphLookup: { from: 'other' } }],
      tenant,
    })
  ).toThrow('can not contain "$graphLookup" unless the request declares "tenant: authored"');
});

test('a first stage holding both a $text match and an authored entry stage is refused', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [
        {
          $match: textMatch,
          $geoNear: { near: { type: 'Point', coordinates: [0, 0] }, distanceField: 'd' },
        },
      ],
      tenant,
    })
  ).toThrow('can not contain "$geoNear" unless the request declares "tenant: authored"');
});

test('nested entries starting with a $text match are merged inside $facet and inside a $lookup', () => {
  const merged = { $match: { $and: [textMatch, { organization_id: 'org_a' }] } };
  expect(
    injectTenantIntoPipeline({
      pipeline: [
        {
          $facet: {
            found: [
              {
                $lookup: {
                  from: 'other',
                  as: 'j',
                  pipeline: [
                    { $match: textMatch },
                    { $lookup: { from: 'third', as: 'k', pipeline: [{ $match: textMatch }] } },
                  ],
                },
              },
            ],
          },
        },
      ],
      tenant,
    })
  ).toEqual([
    tenantMatch,
    {
      $facet: {
        found: [
          {
            $lookup: {
              from: 'other',
              as: 'j',
              pipeline: [merged, { $lookup: { from: 'third', as: 'k', pipeline: [merged] } }],
            },
          },
        ],
      },
    },
  ]);
});

test('a leading $match that only looks like a text search is walled either way', () => {
  // A $text key that is a value, not an operator: merged, which filters as the prepend does.
  const lookAlike = { tags: { $in: [{ $text: 1 }] } };
  expect(injectTenantIntoPipeline({ pipeline: [{ $match: lookAlike }], tenant })).toEqual([
    { $match: { $and: [lookAlike, { organization_id: 'org_a' }] } },
  ]);
  // A malformed $match body: merged, for the driver to reject.
  expect(injectTenantIntoPipeline({ pipeline: [{ $match: [textMatch] }], tenant })).toEqual([
    { $match: { $and: [[textMatch], { organization_id: 'org_a' }] } },
  ]);
  expect(injectTenantIntoPipeline({ pipeline: [{ $match: null }], tenant })).toEqual([
    tenantMatch,
    { $match: null },
  ]);
});

test('throws when the tenant field is authored in a $match', () => {
  expect(() =>
    injectTenantIntoPipeline({ pipeline: [{ $match: { organization_id: 'org_b' } }], tenant })
  ).toThrow(
    'Tenant field "organization_id" can not be set in a $match stage on a tenant connection - the tenant wall stamps and filters it mechanically.'
  );
});

test('throws when the tenant field is authored nested in a later $match', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [
        { $match: { status: 'open' } },
        { $match: { $and: [{ a: 1 }, { 'organization_id.x': 1 }] } },
      ],
      tenant,
    })
  ).toThrow('Tenant field "organization_id" can not be set in a $match stage');
});

test('throws on $out', () => {
  expect(() =>
    injectTenantIntoPipeline({ pipeline: [{ $match: { a: 1 } }, { $out: 'other' }], tenant })
  ).toThrow(
    'Aggregation pipelines on a tenant connection can not contain "$out" or "$merge" - they write whole collections outside the tenant stamp path.'
  );
});

test('throws on $merge', () => {
  expect(() =>
    injectTenantIntoPipeline({ pipeline: [{ $merge: { into: 'other' } }], tenant })
  ).toThrow('Aggregation pipelines on a tenant connection can not contain "$out" or "$merge"');
});

test('throws on $out nested in a $lookup pipeline', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $lookup: { from: 'other', as: 'j', pipeline: [{ $out: 'other' }] } }],
      tenant,
    })
  ).toThrow('Aggregation pipelines on a tenant connection can not contain "$out" or "$merge"');
});

test('localField/foreignField $lookup gains a tenant pipeline', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [{ $lookup: { from: 'other', localField: 'a', foreignField: 'b', as: 'j' } }],
      tenant,
    })
  ).toEqual([
    tenantMatch,
    {
      $lookup: {
        from: 'other',
        localField: 'a',
        foreignField: 'b',
        as: 'j',
        pipeline: [tenantMatch],
      },
    },
  ]);
});

test('pipeline form $lookup gets entry injection into its pipeline', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [
        {
          $lookup: {
            from: 'other',
            let: { id: '$_id' },
            as: 'j',
            pipeline: [{ $match: { $expr: { $eq: ['$ref', '$$id'] } } }],
          },
        },
      ],
      tenant,
    })
  ).toEqual([
    tenantMatch,
    {
      $lookup: {
        from: 'other',
        let: { id: '$_id' },
        as: 'j',
        pipeline: [tenantMatch, { $match: { $expr: { $eq: ['$ref', '$$id'] } } }],
      },
    },
  ]);
});

test('a $lookup nested inside a $lookup pipeline is injected recursively', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [
        {
          $lookup: {
            from: 'other',
            as: 'j',
            pipeline: [{ $lookup: { from: 'third', as: 'k', pipeline: [{ $limit: 1 }] } }],
          },
        },
      ],
      tenant,
    })
  ).toEqual([
    tenantMatch,
    {
      $lookup: {
        from: 'other',
        as: 'j',
        pipeline: [
          tenantMatch,
          {
            $lookup: {
              from: 'third',
              as: 'k',
              pipeline: [tenantMatch, { $limit: 1 }],
            },
          },
        ],
      },
    },
  ]);
});

test('string form $unionWith is rewritten to coll and pipeline', () => {
  expect(injectTenantIntoPipeline({ pipeline: [{ $unionWith: 'other' }], tenant })).toEqual([
    tenantMatch,
    { $unionWith: { coll: 'other', pipeline: [tenantMatch] } },
  ]);
});

test('object form $unionWith gets entry injection into its pipeline', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [{ $unionWith: { coll: 'other', pipeline: [{ $match: { a: 1 } }] } }],
      tenant,
    })
  ).toEqual([
    tenantMatch,
    { $unionWith: { coll: 'other', pipeline: [tenantMatch, { $match: { a: 1 } }] } },
  ]);
});

test('object form $unionWith without a pipeline gains one', () => {
  expect(
    injectTenantIntoPipeline({ pipeline: [{ $unionWith: { coll: 'other' } }], tenant })
  ).toEqual([tenantMatch, { $unionWith: { coll: 'other', pipeline: [tenantMatch] } }]);
});

test('$facet branches are recursed without entry injection', () => {
  expect(
    injectTenantIntoPipeline({
      pipeline: [
        {
          $facet: {
            counts: [{ $count: 'total' }],
            joined: [{ $lookup: { from: 'other', localField: 'a', foreignField: 'b', as: 'j' } }],
          },
        },
      ],
      tenant,
    })
  ).toEqual([
    tenantMatch,
    {
      $facet: {
        counts: [{ $count: 'total' }],
        joined: [
          {
            $lookup: {
              from: 'other',
              localField: 'a',
              foreignField: 'b',
              as: 'j',
              pipeline: [tenantMatch],
            },
          },
        ],
      },
    },
  ]);
});

test('throws on $collStats', () => {
  expect(() =>
    injectTenantIntoPipeline({ pipeline: [{ $collStats: { count: {} } }], tenant })
  ).toThrow(
    'Aggregation pipelines on a tenant connection can not contain "$collStats" or "$indexStats" - collection-level statistics can not be tenant-scoped.'
  );
});

test('throws on $indexStats', () => {
  expect(() => injectTenantIntoPipeline({ pipeline: [{ $indexStats: {} }], tenant })).toThrow(
    'Aggregation pipelines on a tenant connection can not contain "$collStats" or "$indexStats"'
  );
});

test('passes a non-object stage through for the driver to reject', () => {
  expect(injectTenantIntoPipeline({ pipeline: ['not-a-stage'], tenant })).toEqual([
    tenantMatch,
    'not-a-stage',
  ]);
});

test('passes a malformed $unionWith through for the driver to reject', () => {
  expect(injectTenantIntoPipeline({ pipeline: [{ $unionWith: 42 }], tenant })).toEqual([
    tenantMatch,
    { $unionWith: 42 },
  ]);
});

test('uses the custom tenant field name', () => {
  const customTenant = { field: 'tenantId', value: 't_1' };
  expect(
    injectTenantIntoPipeline({
      pipeline: [{ $match: { organization_id: 'kept' } }],
      tenant: customTenant,
    })
  ).toEqual([{ $match: { tenantId: 't_1' } }, { $match: { organization_id: 'kept' } }]);
  expect(() =>
    injectTenantIntoPipeline({ pipeline: [{ $match: { tenantId: 't_2' } }], tenant: customTenant })
  ).toThrow('Tenant field "tenantId" can not be set in a $match stage');
});

// ─────────────────────────────────────────────────────────────────────────────
// Refusal: stages the wall can not scope mechanically (amendment-1)
// ─────────────────────────────────────────────────────────────────────────────

test.each(['$search', '$searchMeta'])('refuses a %s entry stage without authored', (stageKey) => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ [stageKey]: { text: { query: 'q', path: 'name' } } }],
      tenant,
    })
  ).toThrow(
    `Aggregation pipelines on a tenant connection can not contain "${stageKey}" unless the request declares "tenant: authored"`
  );
});

test('refuses a $vectorSearch entry stage without authored', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $vectorSearch: { index: 'v', queryVector: [0.1], path: 'e', limit: 5 } }],
      tenant,
    })
  ).toThrow(
    'Aggregation pipelines on a tenant connection can not contain "$vectorSearch" unless the request declares "tenant: authored"'
  );
});

test('refuses a $geoNear entry stage without authored', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [
        { $geoNear: { near: { type: 'Point', coordinates: [0, 0] }, distanceField: 'd' } },
      ],
      tenant,
    })
  ).toThrow(
    'Aggregation pipelines on a tenant connection can not contain "$geoNear" unless the request declares "tenant: authored"'
  );
});

test('refuses $graphLookup without authored', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [
        {
          $graphLookup: {
            from: 'other',
            startWith: '$a',
            connectFromField: 'a',
            connectToField: 'b',
            as: 'j',
          },
        },
      ],
      tenant,
    })
  ).toThrow(
    'Aggregation pipelines on a tenant connection can not contain "$graphLookup" unless the request declares "tenant: authored"'
  );
});

test('refuses a $search entry inside a $unionWith sub-pipeline without authored', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [
        {
          $unionWith: {
            coll: 'other',
            pipeline: [{ $search: { text: { query: 'q', path: 'name' } } }],
          },
        },
      ],
      tenant,
    })
  ).toThrow(
    'Aggregation pipelines on a tenant connection can not contain "$search" unless the request declares "tenant: authored"'
  );
});

test('the refusal error carries the fix snippet', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $search: { text: { query: 'q', path: 'name' } } }],
      tenant,
    })
  ).toThrow('_user: organization_id');
});

// ─────────────────────────────────────────────────────────────────────────────
// Authored: the audit accepts a correct clause and never rewrites the stage
// ─────────────────────────────────────────────────────────────────────────────

test('authored $search with the org equals in compound.filter passes untouched, no trailing $match', () => {
  const search = {
    $search: {
      returnStoredSource: true,
      compound: {
        filter: [{ compound: { must: [{ text: { query: 'q', path: 'name' } }] } }, equalsClause],
      },
    },
  };
  expect(
    injectTenantIntoPipeline({
      pipeline: [search, { $limit: 10 }],
      tenant: authoredTenant,
    })
  ).toEqual([search, { $limit: 10 }]);
});

test('authored $searchMeta with the org equals passes untouched', () => {
  const searchMeta = {
    $searchMeta: {
      compound: { filter: [equalsClause], must: [{ text: { query: 'q', path: 'n' } }] },
    },
  };
  expect(injectTenantIntoPipeline({ pipeline: [searchMeta], tenant: authoredTenant })).toEqual([
    searchMeta,
  ]);
});

test('authored $search still gets mechanical injection at later $lookup entries', () => {
  const search = { $search: { compound: { filter: [equalsClause] } } };
  expect(
    injectTenantIntoPipeline({
      pipeline: [
        search,
        { $lookup: { from: 'other', localField: 'a', foreignField: 'b', as: 'j' } },
      ],
      tenant: authoredTenant,
    })
  ).toEqual([
    search,
    {
      $lookup: {
        from: 'other',
        localField: 'a',
        foreignField: 'b',
        as: 'j',
        pipeline: [tenantMatch],
      },
    },
  ]);
});

test('authored $search audit fails when the equals clause is missing', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $search: { compound: { must: [{ text: { query: 'q', path: 'n' } }] } } }],
      tenant: authoredTenant,
    })
  ).toThrow(
    'Request declares "tenant: authored", but its "$search" stage has no "compound.filter" equals clause on tenant field "organization_id"'
  );
});

test('authored $search audit fails on a wrong value', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [
        {
          $search: {
            compound: { filter: [{ equals: { path: 'organization_id', value: 'org_b' } }] },
          },
        },
      ],
      tenant: authoredTenant,
    })
  ).toThrow('has no "compound.filter" equals clause on tenant field "organization_id"');
});

test('authored $search audit fails on a wrong path', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [
        { $search: { compound: { filter: [{ equals: { path: 'orgId', value: 'org_a' } }] } } },
      ],
      tenant: authoredTenant,
    })
  ).toThrow('has no "compound.filter" equals clause on tenant field "organization_id"');
});

test('authored $search audit fails when the clause sits outside compound.filter', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $search: { compound: { should: [equalsClause] } } }],
      tenant: authoredTenant,
    })
  ).toThrow('has no "compound.filter" equals clause');
});

test('authored $vectorSearch with the org equality in filter passes untouched, no trailing $match', () => {
  const vectorSearch = {
    $vectorSearch: {
      index: 'v',
      queryVector: [0.1],
      path: 'e',
      limit: 5,
      filter: { $and: [{ status: 'open' }, { organization_id: { $eq: 'org_a' } }] },
    },
  };
  expect(injectTenantIntoPipeline({ pipeline: [vectorSearch], tenant: authoredTenant })).toEqual([
    vectorSearch,
  ]);
});

test('authored $vectorSearch audit fails without the equality', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $vectorSearch: { index: 'v', queryVector: [0.1], path: 'e', limit: 5 } }],
      tenant: authoredTenant,
    })
  ).toThrow(
    'Request declares "tenant: authored", but its "$vectorSearch" stage has no "filter" equality on tenant field "organization_id"'
  );
});

test('an equality inside $or does not satisfy the audit', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [
        {
          $vectorSearch: {
            index: 'v',
            queryVector: [0.1],
            path: 'e',
            limit: 5,
            filter: { $or: [{ organization_id: 'org_a' }, { status: 'open' }] },
          },
        },
      ],
      tenant: authoredTenant,
    })
  ).toThrow('has no "filter" equality on tenant field "organization_id"');
});

test('authored $geoNear with the org equality in query passes untouched', () => {
  const geoNear = {
    $geoNear: {
      near: { type: 'Point', coordinates: [0, 0] },
      distanceField: 'd',
      query: { organization_id: 'org_a' },
    },
  };
  expect(injectTenantIntoPipeline({ pipeline: [geoNear], tenant: authoredTenant })).toEqual([
    geoNear,
  ]);
});

test('authored $geoNear audit fails without the equality', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [
        { $geoNear: { near: { type: 'Point', coordinates: [0, 0] }, distanceField: 'd' } },
      ],
      tenant: authoredTenant,
    })
  ).toThrow(
    'Request declares "tenant: authored", but its "$geoNear" stage has no "query" equality on tenant field "organization_id"'
  );
});

test('authored $graphLookup with the org equality in restrictSearchWithMatch passes untouched', () => {
  const graphLookup = {
    $graphLookup: {
      from: 'other',
      startWith: '$a',
      connectFromField: 'a',
      connectToField: 'b',
      as: 'j',
      restrictSearchWithMatch: { organization_id: 'org_a' },
    },
  };
  expect(injectTenantIntoPipeline({ pipeline: [graphLookup], tenant: authoredTenant })).toEqual([
    tenantMatch,
    graphLookup,
  ]);
});

test('authored $graphLookup audit fails without the equality', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [
        {
          $graphLookup: {
            from: 'other',
            startWith: '$a',
            connectFromField: 'a',
            connectToField: 'b',
            as: 'j',
            restrictSearchWithMatch: { status: 'open' },
          },
        },
      ],
      tenant: authoredTenant,
    })
  ).toThrow(
    'Request declares "tenant: authored", but its "$graphLookup" stage has no "restrictSearchWithMatch" equality on tenant field "organization_id"'
  );
});

test('authored with nothing to author is refused', () => {
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $match: { status: 'open' } }],
      tenant: authoredTenant,
    })
  ).toThrow(
    'Request declares "tenant: authored" but its pipeline contains no stage that requires an authored tenant clause'
  );
});

test('authored audit uses the custom tenant field name', () => {
  const customAuthored = { field: 'tenantId', value: 't_1', authored: true };
  const search = {
    $search: { compound: { filter: [{ equals: { path: 'tenantId', value: 't_1' } }] } },
  };
  expect(injectTenantIntoPipeline({ pipeline: [search], tenant: customAuthored })).toEqual([
    search,
  ]);
  expect(() =>
    injectTenantIntoPipeline({
      pipeline: [{ $search: { compound: { filter: [equalsClause] } } }],
      tenant: customAuthored,
    })
  ).toThrow('has no "compound.filter" equals clause on tenant field "tenantId"');
});
