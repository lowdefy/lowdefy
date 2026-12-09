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

import { serializer } from '@lowdefy/helpers';

import applySystemTrust from '../../context/applySystemTrust.js';
import buildEndpointResult from '../../response/buildEndpointResult.js';
import createEvaluateOperators from '../../context/createEvaluateOperators.js';
import findSchedule from './findSchedule.js';
import getEndpointConfig from './getEndpointConfig.js';
import getEnvironmentSchedules from './getEnvironmentSchedules.js';
import resolveCronEnvironment from './resolveCronEnvironment.js';
import runRoutine from './runRoutine.js';
import scheduleBackground from './scheduleBackground.js';
import validatePayload from './validatePayload.js';

// Runs an endpoint routine on a schedule (cron). Unlike callEndpoint this does NOT check the
// endpoint's `auth` config and does NOT block InternalApi: a cron run is authorized by the transport
// layer (CRON_SECRET) plus the endpoint declaring the firing schedule, and runs as a system context
// (no user session, so `_user` resolves to undefined). An InternalApi with schedules is therefore a
// cron-only endpoint that is never client-callable.
// `environment` (x-lowdefy-cron-environment, set on requests forwarded from the production
// deployment) selects which environment's schedules apply; see resolveCronEnvironment.
async function runScheduledEndpoint(context, { endpointId, cron, environment }) {
  const { logger } = context;

  context.endpointId = endpointId;
  context.evaluateOperators = createEvaluateOperators(context);

  const cronEnvironment = resolveCronEnvironment({ config: context.config, environment });
  logger.debug({
    event: 'debug_scheduled_endpoint',
    endpointId,
    cron,
    environment: cronEnvironment,
  });
  const endpointConfig = await getEndpointConfig(context, { endpointId });

  const schedules = getEnvironmentSchedules({ endpointConfig, environment: cronEnvironment });
  const schedule = findSchedule({ schedules, cron, endpointId, environment: cronEnvironment });

  // Cron is trusted at the transport (CRON_SECRET), so it holds a system
  // context from construction, regardless of any session cookie sent with the
  // request (Decisions 1, 2). The request context is a pre-resolved substitute
  // writer for resolveAuthentication - the engine's single-writer carve-out -
  // and applySystemTrust sets the same invariant bundle createSystemContext
  // produces for the hook path.
  applySystemTrust(context);

  // An authored schedule.payload that breaks the endpoint's own contract fails
  // the run. The payload is copied because schedule belongs to the endpoint config every request
  // on the server process shares, and validation can rewrite values in place (`transform`).
  const schedulePayload = serializer.copy(schedule.payload ?? {});
  validatePayload({ endpointConfig, payload: schedulePayload });

  const routineContext = {
    steps: {},
    payload: schedulePayload,
    arrayIndices: [],
    error: null,
    items: {},
    state: {},
    endpointDepth: 0,
  };

  // A scheduled run is nobody's request: the cron trigger timing out or hanging up must not
  // stop it part-way, whether it runs in the background or answers the trigger.
  context.signal = undefined;

  // async: true — acknowledge the cron trigger immediately and run in the
  // background; transport auth (CRON_SECRET) already passed at the route.
  if (endpointConfig.async === true) {
    scheduleBackground(context, { event: 'background_scheduled_endpoint', endpointId }, () =>
      runRoutine(context, routineContext, { routine: endpointConfig.routine })
    );
    return {
      error: null,
      response: serializer.serialize({ accepted: true }),
      status: 'accepted',
      success: true,
    };
  }

  const { error, response, status } = await runRoutine(context, routineContext, {
    routine: endpointConfig.routine,
  });

  return buildEndpointResult(context, { error, response, status });
}

export default runScheduledEndpoint;
