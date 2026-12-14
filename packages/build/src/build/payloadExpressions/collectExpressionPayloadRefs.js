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

import getLowdefyOperatorKey from './getLowdefyOperatorKey.js';
import readPayloadReference from './readPayloadReference.js';

// Where MongoDB reads a value as an aggregation expression, a string starting with "$" is a field
// reference and "$$" a variable, so a caller who sends "$password_hash" or "$$ROOT" copies data
// into the result. No "$" key is involved, so the runtime refusal of "$" keys does not catch it.
//
// A heuristic over literal config: it finds a _payload operator written directly in an
// expression context. It does not follow _step, _state, _item or operator wrappers around
// _payload (a wrapped value may or may not reach the expression), nor pipelines built by an
// operator.
const EXPRESSION_STAGES = new Set([
  '$addFields',
  '$bucket',
  '$bucketAuto',
  '$fill',
  '$group',
  '$project',
  '$redact',
  '$replaceRoot',
  '$replaceWith',
  '$set',
  '$setWindowFields',
  '$sortByCount',
]);

// Stages that hold no expression and no $expr.
const SKIPPED_STAGES = new Set(['$limit', '$skip', '$sort', '$search']);

function joinPath(path, key) {
  return path === '' ? key : `${path}.${key}`;
}

function walkExpression({ value, path, refs }) {
  if (type.isArray(value)) {
    value.forEach((item, index) =>
      walkExpression({ value: item, path: `${path}[${index}]`, refs })
    );
    return;
  }
  if (!type.isObject(value)) {
    return;
  }
  const operatorKey = getLowdefyOperatorKey(value);
  if (operatorKey === '_payload') {
    refs.push({ path, key: readPayloadReference(value._payload) });
    return;
  }
  if (!type.isNone(operatorKey)) {
    return;
  }
  Object.keys(value).forEach((key) => {
    // $literal returns its value as is, so a "$" string under it is not a field reference.
    if (key.startsWith('~') || key === '$literal') return;
    walkExpression({ value: value[key], path: joinPath(path, key), refs });
  });
}

// Query language, where only $expr switches to expressions. An update given as an array, at any
// depth (a BulkWrite updateOne or updateMany), and a pipeline are aggregation pipelines.
function walkQuery({ value, path, refs }) {
  if (type.isArray(value)) {
    value.forEach((item, index) => walkQuery({ value: item, path: `${path}[${index}]`, refs }));
    return;
  }
  if (!type.isObject(value) || !type.isNone(getLowdefyOperatorKey(value))) {
    return;
  }
  Object.keys(value).forEach((key) => {
    if (key.startsWith('~')) return;
    const childPath = joinPath(path, key);
    if (key === '$expr') {
      walkExpression({ value: value[key], path: childPath, refs });
      return;
    }
    if ((key === 'pipeline' || key === 'update') && type.isArray(value[key])) {
      walkPipeline({ pipeline: value[key], path: childPath, refs });
      return;
    }
    walkQuery({ value: value[key], path: childPath, refs });
  });
}

function walkStage({ stageKey, value, path, refs }) {
  if (EXPRESSION_STAGES.has(stageKey)) {
    walkExpression({ value, path, refs });
    return;
  }
  if (SKIPPED_STAGES.has(stageKey)) {
    return;
  }
  if (!type.isObject(value) || !type.isNone(getLowdefyOperatorKey(value))) {
    return;
  }
  if (stageKey === '$facet') {
    Object.keys(value).forEach((name) => {
      if (name.startsWith('~') || !type.isArray(value[name])) return;

      walkPipeline({ pipeline: value[name], path: joinPath(path, name), refs });
    });
    return;
  }
  if (stageKey === '$lookup' || stageKey === '$unionWith') {
    if (stageKey === '$lookup') {
      walkExpression({ value: value.let, path: joinPath(path, 'let'), refs });
    }
    if (type.isArray(value.pipeline)) {
      walkPipeline({ pipeline: value.pipeline, path: joinPath(path, 'pipeline'), refs });
    }
    return;
  }
  if (stageKey === '$graphLookup') {
    walkExpression({ value: value.startWith, path: joinPath(path, 'startWith'), refs });
    walkQuery({
      value: value.restrictSearchWithMatch,
      path: joinPath(path, 'restrictSearchWithMatch'),
      refs,
    });
    return;
  }
  // $match and every other stage: only a $expr in it is an expression.
  walkQuery({ value, path, refs });
}

function walkPipeline({ pipeline, path, refs }) {
  pipeline.forEach((stage, index) => {
    if (!type.isObject(stage) || !type.isNone(getLowdefyOperatorKey(stage))) return;
    const stagePath = `${path}[${index}]`;
    Object.keys(stage).forEach((stageKey) => {
      if (stageKey.startsWith('~')) return;
      walkStage({ stageKey, value: stage[stageKey], path: joinPath(stagePath, stageKey), refs });
    });
  });
}

// Returns [{ path, key }]: the position of each _payload in an expression context of a MongoDB
// request's properties, and the payload path it reads (null when computed).
function collectExpressionPayloadRefs({ properties }) {
  const refs = [];
  walkQuery({ value: properties, path: '', refs });
  return refs;
}

export default collectExpressionPayloadRefs;
