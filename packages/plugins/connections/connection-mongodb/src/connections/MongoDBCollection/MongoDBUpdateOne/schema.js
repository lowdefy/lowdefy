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

import optionsSchema from '../optionsSchema.js';

export default {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Lowdefy Request Schema - MongoDBUpdateOne',
  type: 'object',
  required: ['filter', 'update'],
  properties: {
    filter: {
      type: 'object',
      description: 'The filter used to select the document to update.',
      errorMessage: {
        type: 'MongoDBUpdateOne request property "filter" should be an object.',
      },
    },
    update: {
      type: ['object', 'array'],
      description: 'The update operations to be applied to the document.',
      errorMessage: {
        type: 'MongoDBUpdateOne request property "update" should be an object.',
      },
    },
    options: optionsSchema({
      requestType: 'MongoDBUpdateOne',
      call: 'updateOne',
      description:
        "Settings for the driver's updateOne call (findOneAndUpdate when the connection has a change log).",
    }),
    disableNoMatchError: {
      type: 'boolean',
      description:
        'Do not throw an error when no document matches the filter. By default the request throws "No matching record to update." when nothing matched and upsert is not set.',
      errorMessage: {
        type: 'MongoDBUpdateOne request property "disableNoMatchError" should be a boolean.',
      },
    },
  },
  errorMessage: {
    type: 'MongoDBUpdateOne request properties should be an object.',
    required: {
      filter: 'MongoDBUpdateOne request should have required property "filter".',
      update: 'MongoDBUpdateOne request should have required property "update".',
    },
  },
};
