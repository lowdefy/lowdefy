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

import { type } from '@lowdefy/helpers';

function splitPayloadPath(key) {
  return key.split(/[.[\]]/).filter((segment) => segment !== '');
}

const SCALAR_TYPES = new Set(['boolean', 'integer', 'null', 'number']);

function readTypes(schema) {
  if (type.isString(schema.type)) {
    return [schema.type];
  }
  if (type.isArray(schema.type)) {
    return schema.type;
  }
  return [];
}

// Inside an aggregation expression every string in an object or array is an expression too, so
// an object or array is typed only when everything it can hold is: an array whose items are
// typed, an object that closes additionalProperties and types every property.
function isSchemaTyped(schema) {
  if (type.isString(schema.pattern)) {
    return true;
  }
  const types = readTypes(schema);
  if (types.length === 0) {
    return false;
  }
  return types.every((schemaType) => {
    if (SCALAR_TYPES.has(schemaType)) {
      return true;
    }
    if (schemaType === 'array') {
      return type.isObject(schema.items) && isSchemaTyped(schema.items);
    }
    if (schemaType === 'object') {
      return (
        schema.additionalProperties === false &&
        Object.values(schema.properties ?? {}).every(
          (property) => type.isObject(property) && isSchemaTyped(property)
        )
      );
    }
    return false;
  });
}

// Whether a payloadSchema keeps the value at a payload path from holding a "$" string: it types
// the value, and everything inside it, as something other than a string, or gives it a pattern.
// The schema is followed through properties and items only; a path behind $ref, oneOf, anyOf or
// allOf counts as untyped.
function isPayloadKeyTyped({ payloadSchema, key }) {
  if (!type.isObject(payloadSchema) || !type.isString(key)) {
    return false;
  }
  let schema = payloadSchema;
  for (const segment of splitPayloadPath(key)) {
    if (type.isObject(schema.properties?.[segment])) {
      schema = schema.properties[segment];
    } else if (/^\d+$/.test(segment) && type.isObject(schema.items)) {
      schema = schema.items;
    } else {
      return false;
    }
  }
  return isSchemaTyped(schema);
}

export default isPayloadKeyTyped;
