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

import checkPayloadExpressions from './checkPayloadExpressions.js';

// After buildRoutine every step carries stepId; control structures (:if, :try, ...) do not.
function collectRoutineSteps(routine, steps) {
  if (type.isArray(routine)) {
    routine.forEach((item) => collectRoutineSteps(item, steps));
    return;
  }
  if (!type.isObject(routine)) {
    return;
  }
  if (type.isString(routine.stepId)) {
    steps.push(routine);
    return;
  }
  Object.keys(routine).forEach((key) => {
    if (key.startsWith('~')) return;
    collectRoutineSteps(routine[key], steps);
  });
}

function validateEndpointPayloadExpressions({ endpoint, context }) {
  const steps = [];
  collectRoutineSteps(endpoint.routine, steps);
  steps.forEach((step) => {
    checkPayloadExpressions({
      config: step,
      payloadSchema: endpoint.payloadSchema,
      payloadOperators: endpoint.payloadOperators,
      location: `Step "${step.stepId}" in endpoint "${endpoint.endpointId}"`,
      context,
    });
  });
}

export default validateEndpointPayloadExpressions;
