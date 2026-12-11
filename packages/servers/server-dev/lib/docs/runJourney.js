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

import path from 'node:path';
import { type } from '@lowdefy/helpers';
import { getState } from '@lowdefy/e2e-utils/runtime';
import {
  classifyJourney,
  createDataSetRails,
  findPlaceholderStep,
  normaliseJourneySteps,
  validateJourneyDataSession,
  validateJourneySteps,
} from '@lowdefy/node-utils';
import {
  addJourneyStubs,
  checkJourneyStubTargets,
  getDataStore,
  openDataSession,
} from '@lowdefy/test-utils/dataSets';

import collectExercised from './collectExercised.js';
import createJourneyAppErrors from './observe/createJourneyAppErrors.js';
import describeDataSetResult from './dataSets/describeDataSetResult.js';
import JourneyStepError from './JourneyStepError.js';
import journeyRunRecording from './journeyRunRecording.js';
import { getBrowser, buildPageUrl } from './getBrowser.js';
import noBrowserError from './noBrowserError.js';
import openJourney from './openJourney.js';
import readBuildArtifact from './readBuildArtifact.js';
import readDevAuthMode from './readDevAuthMode.js';
import readConnectionPlugins from './readConnectionPlugins.js';
import readPagePath from './readPagePath.js';
import reportDevToolFault from './reportDevToolFault.js';
import { registerRunBuffer, releaseRunBuffer } from './runErrorBuffers.js';
import resolveJourneyDataSet from './dataSets/resolveJourneyDataSet.js';
import runJourneySteps from './runJourneySteps.js';
import selectFinalState from './selectFinalState.js';
import unsettledPageNote from './unsettledPageNote.js';
import describePageNeed from './describePageNeed.js';
import validateBrowserCallChecks from './validateBrowserCallChecks.js';
import validateJourneyMail from './validateJourneyMail.js';
import validateJourneyTimeout from './validateJourneyTimeout.js';
import validateStateSelection from './validateStateSelection.js';
import withBrowserSlot from './withBrowserSlot.js';
import createLogger from '../server/log/createLogger.js';

const logger = createLogger();

// Not SyntaxError: JSON.parse of the app's own artifacts or data set input throws one.
const PROGRAMMING_ERRORS = new Set(['RangeError', 'ReferenceError', 'TypeError']);

// The final state is read even after a failure — it is what an agent needs to
// write the next assertion. A page that has navigated away or crashed may not
// expose one; that is reported rather than thrown.
async function readFinalState({ page }) {
  try {
    return await getState(page);
  } catch (error) {
    return { error: `Could not read final state: ${error.message}` };
  }
}

// The built artifacts a journey's exercised path is read from. The pages it
// visited were built by the visit, so their request artifacts are on disk.
function defaultReadConfigFile(name) {
  return readBuildArtifact({ name, deserialize: true });
}

// runJourney drives a page of the running dev server through a declarative
// list of steps — click, fill, select, press, back, goto, email, as, wait,
// screenshot, expect — so an agent can verify behaviour (a form submits, a
// modal opens, state changes, a sign-up email arrives) and not only layout.
// `stepTimeout` (the journey's `timeout`) bounds each step's wait for
// something to happen, matching Playwright's per-action timeout; `timeout`
// bounds each page open, raised to `stepTimeout` when that is longer, so one
// journey setting raises every such wait. The settle after an interaction is
// the exception: it stays capped (see settlePage), since it never fails a
// step. `state` picks what the result carries of the final page state (see
// selectFinalState). `user: 'none'` injects no caller, so the app's own auth
// decides who each actor is. `data` names a data set: the journey runs on a
// fresh database of its own, loaded with it, and a string `user` (or an `as`
// name) names one of its users. Its problems come back as { error, refused }
// before any browser opens. `pathParams` fill the placeholders of the page's
// path; one left without a value is an error before any browser opens. A
// journey with no pageId opens no page: its steps only call the server (call,
// request, expect on their answers, the calls made and the database). `stubs`,
// the journey's answer stubs and fail gates (validated by the caller), are set
// on its data session: the browser's requests resolve on it in this process.
async function runJourney({
  origin,
  pageId,
  pathParams,
  steps: inputSteps,
  user,
  urlHash,
  urlQuery,
  state: stateSelection,
  width = 1280,
  height = 800,
  timeout = 15000,
  stepTimeout = 5000,
  basePath = '',
  readConfigFile = defaultReadConfigFile,
  mutantCookie,
  data,
  stubs,
  recording,
  by,
}) {
  if (type.isNone(origin) || !type.isString(origin)) {
    return {
      error: `runJourney requires an "origin" string. Received ${JSON.stringify(origin)}.`,
    };
  }
  if (!type.isUndefined(pageId) && !type.isString(pageId)) {
    return {
      error: `runJourney requires a "pageId" string. Received ${JSON.stringify(pageId)}.`,
    };
  }
  if (
    !type.isNone(pathParams) &&
    (!type.isObject(pathParams) || !Object.values(pathParams).every(type.isString))
  ) {
    return {
      error: `runJourney requires "pathParams" to be an object of strings, one per path placeholder. Received ${JSON.stringify(
        pathParams
      )}.`,
    };
  }
  if (!type.isNone(urlQuery) && !type.isObject(urlQuery)) {
    return {
      error: `runJourney requires "urlQuery" to be an object. Received ${JSON.stringify(
        urlQuery
      )}.`,
    };
  }
  if (!type.isNone(urlHash) && !type.isObject(urlHash)) {
    return {
      error: `runJourney requires "urlHash" to be an object. Received ${JSON.stringify(urlHash)}.`,
    };
  }
  const { error: stepsError } = validateJourneySteps({ steps: inputSteps });
  if (!type.isUndefined(stepsError)) {
    return { error: stepsError };
  }
  if (type.isUndefined(pageId)) {
    const pageError = describePageNeed({ steps: inputSteps });
    if (!type.isUndefined(pageError)) {
      return { error: `runJourney ${pageError}`, refused: true };
    }
  }
  const steps = normaliseJourneySteps({ steps: inputSteps });
  // A placeholder step or a mail step with no sink is the caller's to fix, like
  // a data set problem: refused, so the route answers 400 and lowdefy test does
  // not repeat it.
  const { error: placeholderError } = findPlaceholderStep({ steps });
  if (!type.isUndefined(placeholderError)) {
    return { error: placeholderError, refused: true };
  }
  const stateSelectionError = validateStateSelection({ state: stateSelection });
  if (!type.isUndefined(stateSelectionError)) {
    return { error: stateSelectionError };
  }
  const timeoutError = validateJourneyTimeout({ timeout: stepTimeout });
  if (!type.isUndefined(timeoutError)) {
    return { error: timeoutError };
  }
  const mailError = validateJourneyMail({ steps });
  if (!type.isUndefined(mailError)) {
    return { error: mailError, refused: true };
  }
  const callChecksError = validateBrowserCallChecks({ steps });
  if (!type.isUndefined(callChecksError)) {
    return { error: callChecksError, refused: true };
  }
  // hold and release park a call in the runner's own process, and a call as system runs its
  // endpoint as the system there (over HTTP that is the detached route, which needs CRON_SECRET).
  // A browser posting to the server can do neither, so they are refused before any browser opens
  // rather than run unchecked.
  const { inProcess } = classifyJourney({ journey: { steps: inputSteps } });
  if (!type.isUndefined(inProcess)) {
    return {
      error: `Step ${inProcess.index}: ${inProcess.reason}. A browser run cannot take it: run the journey headless (lowdefy test --headless, or lowdefy_run_journey with headless: true).`,
      refused: true,
    };
  }
  // Stubs and expect.sunk live on the data session: refused without a data set, as lowdefy test
  // and the headless run refuse them.
  const { error: dataSessionError } = validateJourneyDataSession({
    data,
    steps: inputSteps,
    stubs,
  });
  if (!type.isUndefined(dataSessionError)) {
    return { error: dataSessionError, refused: true };
  }
  // A page-less journey's messages name the app it calls.
  let pagePath;
  let url = `${origin}${basePath}`;
  if (!type.isUndefined(pageId)) {
    pagePath = readPagePath({ pageId });
    try {
      url = buildPageUrl({ origin, pageId, path: pagePath, pathParams, urlHash, urlQuery });
    } catch (error) {
      return { error: error.message, refused: true };
    }
  }
  const resolved = await resolveJourneyDataSet({
    data,
    user,
    configDirectory: process.env.LOWDEFY_DIRECTORY_CONFIG ?? process.cwd(),
    buildDirectory: path.join(process.cwd(), 'build'),
    ...readDevAuthMode(),
    opensPage: !type.isUndefined(pageId),
  });
  if (!type.isUndefined(resolved.error)) {
    return { error: resolved.error, refused: true };
  }
  const { dataSet } = resolved;

  // The journey's own time starts once it holds a browser slot: `durationMs` from then, and
  // `waitedMs` for the slot, so a caller running journeys side by side can tell the two apart.
  const requestedAt = Date.now();
  return withBrowserSlot({
    task: async () => {
      const startedAt = Date.now();
      const result = await runJourneyInBrowser({
        origin,
        basePath,
        pageId,
        pagePath,
        pathParams,
        url,
        user: resolved.user,
        dataSet,
        stubs,
        urlHash,
        urlQuery,
        width,
        height,
        timeout,
        stepTimeout,
        mutantCookie,
        recording,
        by,
        steps,
        stateSelection,
        readConfigFile,
      });
      // A run that could not run is answered by its error alone.
      if (!type.isUndefined(result.error)) {
        return result;
      }
      return { ...result, durationMs: Date.now() - startedAt, waitedMs: startedAt - requestedAt };
    },
  });
}

// The part of runJourney that runs in the browser, inside a browser slot.
async function runJourneyInBrowser({
  origin,
  basePath,
  pageId,
  pagePath,
  pathParams,
  url,
  user,
  dataSet,
  stubs,
  urlHash,
  urlQuery,
  width,
  height,
  timeout,
  stepTimeout,
  mutantCookie,
  recording,
  by,
  steps,
  stateSelection,
  readConfigFile,
}) {
  // The data session opens before the browser is fetched: a data set that fails
  // to load is refused without launching a browser for nothing.
  let session = null;
  let store = null;
  let loadMs;
  if (!type.isUndefined(dataSet)) {
    // An answer stub on a type the app does not have would never answer: refused before the data
    // set loads.
    const stubsError = checkJourneyStubTargets({
      connections: await readConnectionPlugins(),
      stubs,
    });
    if (!type.isUndefined(stubsError)) {
      return { error: stubsError, refused: true };
    }
    try {
      store = await getDataStore({ logger });
    } catch (error) {
      return { error: `Could not start the journey data store: ${error.message}` };
    }
    const loadStart = Date.now();
    try {
      session = await openDataSession({ dataSet, logger });
    } catch (error) {
      return { error: error.message, refused: true };
    }
    loadMs = Date.now() - loadStart;
    addJourneyStubs({ session: session.session, stubs });
  }

  let browser;
  try {
    browser = await getBrowser({ origin });
  } catch (error) {
    if (session !== null) {
      await session.close();
    }
    return { error: noBrowserError(error) };
  }

  // Every run carries an identity, recorded or not, so the errors it causes
  // collect in its own buffer from its first request (see runErrorBuffers).
  const runRecording = journeyRunRecording({ recording, by });
  const runBuffer = { run: runRecording.run.id, journey: runRecording.run.journey };
  registerRunBuffer(runBuffer);
  const appErrors = createJourneyAppErrors({
    origin,
    basePath,
    recording: runRecording,
    configDirectory: process.env.LOWDEFY_DIRECTORY_CONFIG ?? process.cwd(),
  });
  let journey;
  try {
    const opened = await openJourney({
      browser,
      origin,
      basePath,
      pageId,
      path: pagePath,
      pathParams,
      user,
      urlHash,
      urlQuery,
      width,
      height,
      timeout,
      stepTimeout,
      dataCookie: session?.cookie,
      mutantCookie,
      users: dataSet?.users,
      recording: runRecording,
      onContext: appErrors.onContext,
    });
    journey = opened.journey;
    journey.recording = runRecording;
    journey.appErrors = appErrors;
    // What expect.db reads: the data session's databases on the data store.
    journey.buildDirectory = path.join(process.cwd(), 'build');
    journey.dataSession = session;
    journey.dataStore = store;
    if (!type.isUndefined(dataSet)) {
      journey.dataSetRails = createDataSetRails({
        readArtifact: (name) => readBuildArtifact({ name, deserialize: true }),
        connections: await readConnectionPlugins(),
      });
    }
    const { results, screenshots, failure } = await runJourneySteps({ journey, steps });
    const state = type.isUndefined(pageId)
      ? null
      : await readFinalState({ page: journey.actors.current().page });
    const exercised = await collectExercised({
      snapshots: journey.actors.networkSnapshots(),
      observed: journey.actors.observed(),
      readConfigFile,
      requestSchemas: await readConfigFile('plugins/requestSchemas.json'),
      steps: results,
    });
    const result = {
      pageId: pageId ?? null,
      passed: type.isUndefined(failure),
      steps: results,
      screenshots,
      // A page-less journey shows no page, so it has no state to report.
      ...(type.isUndefined(pageId) ? {} : selectFinalState({ state, selection: stateSelection })),
      exercised,
    };
    if (!type.isUndefined(failure)) {
      result.failure = failure;
    }
    if (!type.isUndefined(dataSet)) {
      result.data = describeDataSetResult({ dataSet, loadMs });
      result.warnings = dataSet.warnings;
    }
    // Requests of external connections (mail, HTTP, ...) a data set run recorded instead of
    // sending, in the order they ran.
    if (session !== null && (session.sunk?.length ?? 0) > 0) {
      result.sunk = session.sunk;
    }
    // openPage already waited for the page's async lifecycle; an unsettled page
    // still runs its steps and reports `ready: false` alongside the result.
    if (!opened.main.ready) {
      return {
        ...result,
        ready: false,
        note: unsettledPageNote({ timeout: journey.openTimeout }),
      };
    }
    return result;
  } catch (error) {
    // A failed step, a refused input or a page that would not open is the run's
    // outcome. A programming error is the journey runner's own bug, which an
    // agent would otherwise read as a failure of its app.
    if (error instanceof JourneyStepError || !PROGRAMMING_ERRORS.has(error?.name)) {
      return { error: `Failed to run journey at "${url}": ${error.message}` };
    }
    return {
      error: `Failed to run journey at "${url}": ${reportDevToolFault({
        error,
        logger,
        tool: 'journey',
      })}`,
    };
  } finally {
    if (!type.isUndefined(journey)) {
      if (runRecording.record !== false) {
        await journey.actors.flushRecordings();
      }
      await journey.actors.closeAll();
    }
    releaseRunBuffer(runBuffer);
    // After the actors: no browser request still carries the data cookie. close() then waits for
    // the session's background work before it lets go of the databases. openJourney closed its own
    // actors when the first page failed to open.
    if (session !== null) {
      await session.close();
    }
  }
}

export default runJourney;
