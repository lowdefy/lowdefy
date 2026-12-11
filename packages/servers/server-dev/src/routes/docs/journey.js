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
import { validateJourneyStubs, validateJourneySteps } from '@lowdefy/node-utils';

import describePageNeed from '../../../lib/docs/describePageNeed.js';
import findSentPlaceholder from '../../../lib/docs/findSentPlaceholder.js';
import getBuildId from '../../../lib/docs/getBuildId.js';
import lowdefyConfig from '../../../lib/build/config.js';
import { openMutantRun } from '../../../lib/server/mutants/mutantRuns.js';
import parseUserParam from './parseUserParam.js';
import runJourney from '../../../lib/docs/runJourney.js';
import runJourneyHeadless from '../../../lib/docs/runJourneyHeadless.js';
import validateJourneyTimeout from '../../../lib/docs/validateJourneyTimeout.js';
import validateMutantParam from '../../../lib/server/mutants/validateMutantParam.js';
import validateRecordingParam from '../../../lib/docs/validateRecordingParam.js';
import validateStateSelection from '../../../lib/docs/validateStateSelection.js';

// A failed journey is a 200 with passed: false — it is the result the caller
// asked for. Malformed input (pageId, pathParams, steps, user, data) is a 400 before any browser
// opens; only a render that could not run at all is a 502, so it is not
// mistaken for a journey that failed on an assertion. pageId may be left out
// when every step runs without a page (call, request and checks on them).
async function docsJourneyHandler(c) {
  const body = await c.req.json().catch(() => ({}));
  const { pathParams, steps, urlHash, urlQuery, state, timeout } = body;
  const pageId = body.pageId ?? undefined;
  const placeholderError = findSentPlaceholder({
    cases: body.cases,
    data: body.data,
    pageId,
    pathParams,
    steps,
    stubs: body.stubs,
    urlHash,
    urlQuery,
    user: body.user,
  });
  if (placeholderError) {
    return c.json({ error: placeholderError }, 400);
  }
  if (!type.isUndefined(pageId) && !type.isString(pageId)) {
    return c.json(
      {
        error: `POST /lowdefy-docs/journey requires "pageId" to be a string in the JSON body, e.g. {"pageId": "home", "steps": [{"click": "submit"}]}. Received ${JSON.stringify(
          pageId
        )}.`,
      },
      400
    );
  }
  const { error: stepsError } = validateJourneySteps({ steps });
  if (stepsError) {
    return c.json({ error: stepsError }, 400);
  }
  const pageError = type.isUndefined(pageId) ? describePageNeed({ steps }) : undefined;
  if (!type.isUndefined(pageError)) {
    return c.json(
      {
        error: `POST /lowdefy-docs/journey ${pageError} E.g. {"pageId": "home", "steps": [{"click": "submit"}]}.`,
      },
      400
    );
  }
  if (
    !type.isNone(pathParams) &&
    (!type.isObject(pathParams) || !Object.values(pathParams).every(type.isString))
  ) {
    return c.json(
      {
        error: `The "pathParams" param must be an object of strings, one per path placeholder. Received ${JSON.stringify(
          pathParams
        )}.`,
      },
      400
    );
  }
  if (!type.isNone(urlQuery) && !type.isObject(urlQuery)) {
    return c.json(
      { error: `The "urlQuery" param must be an object. Received ${JSON.stringify(urlQuery)}.` },
      400
    );
  }
  if (!type.isNone(urlHash) && !type.isObject(urlHash)) {
    return c.json(
      { error: `The "urlHash" param must be an object. Received ${JSON.stringify(urlHash)}.` },
      400
    );
  }
  const stateSelectionError = validateStateSelection({ state });
  if (stateSelectionError) {
    return c.json({ error: stateSelectionError }, 400);
  }
  const timeoutError = validateJourneyTimeout({ timeout });
  if (timeoutError) {
    return c.json({ error: timeoutError }, 400);
  }
  if (!type.isNone(body.data) && !type.isString(body.data)) {
    return c.json(
      {
        error: `The "data" param must be a data set name string. Received ${JSON.stringify(
          body.data
        )}.`,
      },
      400
    );
  }
  const { error: stubsError } = validateJourneyStubs({ stubs: body.stubs });
  if (stubsError) {
    return c.json({ error: stubsError }, 400);
  }
  // One POST is one run. A journey with a list of users runs once per user:
  // lowdefy test and lowdefy_run_journey expand the list, posting or running
  // each user on its own.
  if (type.isArray(body.user)) {
    return c.json(
      {
        error: `POST /lowdefy-docs/journey runs one user. For a list of data set users, post once per user, or use lowdefy test or lowdefy_run_journey, which run the journey once as each. Received ${JSON.stringify(
          body.user
        )}.`,
      },
      400
    );
  }
  // A string is a journey's own: `none` injects no caller, so the app's auth
  // decides who the journey is, and any other string names a user of the
  // journey's data set (runJourney looks it up). An object is a headless caller.
  const { user, error: userError } = type.isString(body.user)
    ? { user: body.user }
    : parseUserParam({ value: body.user });
  if (userError) {
    return c.json({ error: userError }, 400);
  }
  if (!type.isNone(body.headless) && !type.isBoolean(body.headless)) {
    return c.json(
      {
        error: `The "headless" param must be true or false. Received ${JSON.stringify(
          body.headless
        )}.`,
      },
      400
    );
  }
  // Test values for the app's secrets, by name, which a headless journey reads over the stand-ins
  // (`lowdefy test` sends its LOWDEFY_TEST_SECRET_*). A browser journey reads the app's own secrets,
  // so they would not apply there.
  if (!type.isNone(body.secrets)) {
    if (!type.isObject(body.secrets) || !Object.values(body.secrets).every(type.isString)) {
      return c.json(
        {
          error: `The "secrets" param must be an object of strings, a test value per secret name. Received ${JSON.stringify(
            body.secrets
          )}.`,
        },
        400
      );
    }
    if (body.headless !== true) {
      return c.json(
        {
          error:
            'The "secrets" param sets test values for a headless journey ("headless": true). A browser journey reads the app\'s own secrets.',
        },
        400
      );
    }
  }
  const recordingError = validateRecordingParam(body.recording);
  if (recordingError) {
    return c.json({ error: recordingError }, 400);
  }
  if (!type.isNone(body.mutant)) {
    const mutantError = validateMutantParam(body.mutant);
    if (mutantError) {
      return c.json({ error: mutantError }, 400);
    }
    // A mutant's key names a node only within the build it was listed
    // against; against any other build it would mutate the wrong node.
    if (body.mutant.buildId !== getBuildId()) {
      return c.json(
        {
          error:
            'The mutant was listed against another build. List the mutants again (POST /lowdefy-docs/mutants) and run the new one.',
          stale: true,
        },
        409
      );
    }
  }
  // Derived from the incoming request rather than a config value — this is
  // the origin an agent can actually reach the dev server on (host/port it
  // just connected to), regardless of how the server is bound.
  const origin = new URL(c.req.url).origin;

  const mutantRun = type.isNone(body.mutant)
    ? null
    : openMutantRun({
        mutant: {
          buildId: body.mutant.buildId,
          artifact: body.mutant.artifact,
          key: body.mutant.key,
          ...(type.isNone(body.mutant.pointer)
            ? {}
            : { pointer: body.mutant.pointer, nodeHash: body.mutant.nodeHash ?? null }),
          arg: body.mutant.arg ?? null,
          operator: body.mutant.operator,
        },
      });
  let result;
  try {
    // headless: true runs the journey with no browser, on the client engine in this process.
    const run = body.headless === true ? runJourneyHeadless : runJourney;
    result = await run({
      origin,
      pageId,
      pathParams,
      steps,
      user,
      urlHash,
      urlQuery,
      state,
      stepTimeout: timeout,
      basePath: lowdefyConfig.basePath ?? '',
      mutantCookie: mutantRun?.cookiePayload,
      data: body.data,
      stubs: body.stubs,
      secrets: body.secrets ?? undefined,
      by: 'test',
      // Journeys posted here come from `lowdefy test` and lowdefy_run_tests.
      recording: type.isNone(body.recording)
        ? undefined
        : {
            source: 'journey',
            run: { id: body.recording.run, by: 'test', journey: body.recording.journey ?? null },
          },
    });
  } finally {
    // runJourney has closed every actor by now, so no request still carries
    // the run's cookie.
    mutantRun?.close();
  }
  // A journey refused before any browser opened (its data set, or who it acts
  // as on one) is the caller's to fix: a 400, like the checks above.
  if (result.refused === true) {
    return c.json({ error: result.error }, 400);
  }
  if (result.error) {
    return c.json({ error: result.error }, 502);
  }
  if (mutantRun !== null) {
    const { id, applied, misses } = mutantRun.run;
    return c.json({ ...result, mutant: { id, applied, misses } });
  }
  return c.json(result);
}

export default docsJourneyHandler;
