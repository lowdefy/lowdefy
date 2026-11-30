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

import { vi, afterAll, beforeAll, expect, test } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

import createTestLogger from './test-utils/createTestLogger.js';
import { testTypesMap } from './test-utils/runBuild.js';

vi.doMock('./utils/writeBuildArtifact.js', () => ({
  default: () => vi.fn(),
}));

const { default: build } = await import('./index.js');

// The html link check (link-refs) reports each data-page-id on the node whose
// string holds it, so ~ignoreBuildChecks silences one link and leaves the rest
// of the endpoint or block checked.

let tempDirectory;

beforeAll(() => {
  tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'lowdefy-html-link-checks-'));
});

afterAll(() => {
  fs.rmSync(tempDirectory, { recursive: true, force: true });
});

async function runFixture({ name, files }) {
  const configDir = path.join(tempDirectory, name, 'config');
  const serverDir = path.join(tempDirectory, name, 'server');
  Object.entries(files).forEach(([file, content]) => {
    const full = path.join(configDir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  });
  fs.mkdirSync(serverDir, { recursive: true });
  fs.writeFileSync(
    path.join(serverDir, 'package.json'),
    '{ "name": "server", "dependencies": {} }\n'
  );
  const { logger, lines } = createTestLogger();
  await build({
    customTypesMap: testTypesMap,
    directories: {
      config: configDir,
      build: path.join(configDir, '.lowdefy'),
      server: serverDir,
    },
    logger,
    stage: 'prod',
    validateOnly: true,
  });
  return lines
    .filter((line) => line.err?.checkSlug === 'link-refs')
    .map((line) => ({
      message: line.msg,
      source: line.err.source?.split(path.sep).join('/') ?? null,
    }));
}

// A routine that writes an event shown in another app, with a link to a page
// only that app has, beside a link this app checks.
const routine = `- id: insert_event
  type: MongoDBInsertOne
  connectionId: events
  properties:
    doc:
      ~ignoreBuildChecks:
        - link-refs
      title: <a data-page-id="other-app-page">Ticket</a> closed
- ':return': <a data-page-id="contact-detail">Contact</a>
`;

const connections = `connections:
  - id: events
    type: MongoDBCollection
    properties:
      databaseUri: mongodb://localhost/test
      collection: events
`;

test('an endpoint warns only for the html link outside the ignored node', async () => {
  const warnings = await runFixture({
    name: 'endpoint',
    files: {
      'lowdefy.yaml': `lowdefy: local
${connections}
api:
  - id: close-ticket
    type: Api
    routine:
      _ref: routine.yaml
pages:
  - id: contact-details
    type: Box
`,
      'routine.yaml': routine,
    },
  });
  expect(warnings).toEqual([
    {
      message:
        'data-page-id="contact-detail" in endpoint "close-ticket" links to a page that does not exist. Did you mean "contact-details"?',
      source: expect.stringMatching(/config\/routine\.yaml:9$/),
    },
  ]);
});

test('endpoints a module generates from a shared routine warn only outside the ignored node', async () => {
  const warnings = await runFixture({
    name: 'module',
    files: {
      'lowdefy.yaml': `lowdefy: local
${connections}
modules:
  - id: workflows
    source: 'file:modules/workflows'
    vars:
      routine:
        _ref: routine.yaml
pages:
  - id: contact-details
    type: Box
`,
      'routine.yaml': routine,
      'modules/workflows/module.lowdefy.yaml': `name: Workflows
vars:
  routine:
    type: array
api:
  - id: step-one
    type: Api
    routine:
      _module.var: routine
  - id: step-two
    type: Api
    routine:
      _module.var: routine
`,
    },
  });
  // Each endpoint holds its own copy of the routine, so each warns, at the
  // routine's line.
  expect(warnings).toEqual([
    {
      message:
        'data-page-id="contact-detail" in endpoint "workflows/step-one" links to a page that does not exist. Did you mean "contact-details"?',
      source: expect.stringMatching(/config\/routine\.yaml:9$/),
    },
    {
      message:
        'data-page-id="contact-detail" in endpoint "workflows/step-two" links to a page that does not exist. Did you mean "contact-details"?',
      source: expect.stringMatching(/config\/routine\.yaml:9$/),
    },
  ]);
});

test('a block warns only for the html link outside the ignored node', async () => {
  const warnings = await runFixture({
    name: 'block',
    files: {
      'lowdefy.yaml': `lowdefy: local
pages:
  - id: contact-details
    type: Box
  - id: home
    type: Box
    blocks:
      - id: note
        type: Html
        properties:
          html: <a data-page-id="contact-detail">Contact</a>
        events:
          onClick:
            - id: message
              type: Log
              ~ignoreBuildChecks:
                - link-refs
              params:
                message: <a data-page-id="other-app-page">Ticket</a>
`,
    },
  });
  expect(warnings).toEqual([
    {
      message:
        'data-page-id="contact-detail" in page "home" links to a page that does not exist. Did you mean "contact-details"?',
      source: expect.stringMatching(/config\/lowdefy\.yaml:10$/),
    },
  ]);
});

// Endpoints that share a routine each hold their own copy of it, so
// ~ignoreBuildChecks on one endpoint leaves the others checked.
test('~ignoreBuildChecks on one endpoint of several sharing a routine silences that endpoint only', async () => {
  const app = await runFixture({
    name: 'shared-app',
    files: {
      'lowdefy.yaml': `lowdefy: local
${connections}
api:
  - id: a
    type: Api
    ~ignoreBuildChecks: true
    routine:
      _ref: routine.yaml
  - id: b
    type: Api
    routine:
      _ref: routine.yaml
pages:
  - id: contact-details
    type: Box
`,
      'routine.yaml': routine,
    },
  });
  const mod = await runFixture({
    name: 'shared-module',
    files: {
      'lowdefy.yaml': `lowdefy: local
${connections}
modules:
  - id: workflows
    source: 'file:modules/workflows'
    vars:
      routine:
        _ref: routine.yaml
pages:
  - id: contact-details
    type: Box
`,
      'routine.yaml': routine,
      'modules/workflows/module.lowdefy.yaml': `name: Workflows
vars:
  routine:
    type: array
api:
  - id: step-one
    type: Api
    ~ignoreBuildChecks: true
    routine:
      _module.var: routine
  - id: step-two
    type: Api
    routine:
      _module.var: routine
`,
    },
  });
  expect(app.map((warning) => warning.message)).toEqual([
    'data-page-id="contact-detail" in endpoint "b" links to a page that does not exist. Did you mean "contact-details"?',
  ]);
  expect(mod.map((warning) => warning.message)).toEqual([
    'data-page-id="contact-detail" in endpoint "workflows/step-two" links to a page that does not exist. Did you mean "contact-details"?',
  ]);
});

test('two missing links in one string each warn', async () => {
  const warnings = await runFixture({
    name: 'two-links',
    files: {
      'lowdefy.yaml': `lowdefy: local
pages:
  - id: home
    type: Box
    blocks:
      - id: note
        type: Html
        properties:
          html: <a data-page-id="missing-one">A</a> <a data-page-id="missing-two">B</a>
`,
    },
  });
  expect(warnings.map((warning) => warning.message)).toEqual([
    'data-page-id="missing-one" in page "home" links to a page that does not exist.',
    'data-page-id="missing-two" in page "home" links to a page that does not exist.',
  ]);
});

test('a link whose tag _string.concat puts together at runtime builds', async () => {
  const warnings = await runFixture({
    name: 'concat',
    files: {
      'lowdefy.yaml': `lowdefy: local
pages:
  - id: ticket
    type: Box
    path: tickets/{ticket_id}
  - id: home
    type: Box
    blocks:
      - id: link
        type: Html
        properties:
          html:
            _string.concat:
              - <a data-page-id="ticket" data-path-params='{"ticket_id":"
              - _state: id
              - '"}''>Ticket</a>'
`,
    },
  });
  expect(warnings).toEqual([]);
});
