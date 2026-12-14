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
// The payload-schema check gives the same warnings for a page whichever build
// builds it: the full build builds every page, the dev skeleton build builds
// pages written inline in lowdefy.yaml, and buildPageJit builds a page with a
// source file of its own on first request.

import { vi, beforeAll, expect, test } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { serializer } from '@lowdefy/helpers';

vi.doMock('../buildApp.js', () => ({
  computeAppMeta: () => ({ slug: null, name: null, version: null, gitSha: 'test-git-sha' }),
  default: ({ components }) => {
    components.app = components.app ?? {};
    components.app.html = { appendBody: '', appendHead: '', ...components.app.html };
    components.appMeta = { gitSha: 'test-git-sha' };
    return components;
  },
}));
vi.doMock('../full/updateServerPackageJson.js', () => ({
  default: vi.fn(async () => {}),
}));
vi.doMock('../copyPublicFolder.js', () => ({
  default: vi.fn(async () => {}),
}));
vi.doMock('../copyAgentFileSystems.js', () => ({
  default: vi.fn(async () => {}),
}));

const { default: build } = await import('../../index.js');
const { default: shallowBuild } = await import('./shallowBuild.js');
const { default: buildPageJit } = await import('./buildPageJit.js');
const { default: createContext } = await import('../../createContext.js');
const { default: makeId } = await import('../../utils/makeId.js');
const { snapshotTypesMap } = await import('../../test-utils/runBuildForSnapshots.js');

function pageRequests(pageId) {
  return `    requests:
      - id: ${pageId}_no_schema
        type: AxiosHttp
        connectionId: api
        properties:
          url: /users
          params:
            id:
              _payload: id
      - id: ${pageId}_with_schema
        type: AxiosHttp
        connectionId: api
        payloadSchema:
          type: object
        properties:
          url: /users
          params:
            id:
              _payload: id
      - id: ${pageId}_ignored
        type: AxiosHttp
        connectionId: api
        ~ignoreBuildChecks:
          - payload-schema
        properties:
          url: /users
          params:
            id:
              _payload: id
`;
}

const lowdefyYaml = `lowdefy: local
name: Payload schema parity

connections:
  - id: api
    type: AxiosHttp
    properties:
      baseURL: http://example.com

api:
  - id: open_api
    type: Api
    routine:
      - :return:
          _payload: id

pages:
  - id: inline_page
    type: Box
${pageRequests('inline_page')}  - _ref: pages/ref_page.yaml
`;

const refPageYaml = `id: ref_page
type: Box
${pageRequests('ref_page').replace(/^ {4}/gm, '')}`;

function payloadSchemaWarnings(messages) {
  return messages.filter((message) => message.includes('declares no payloadSchema')).sort();
}

function createLogger(messages) {
  return {
    info: () => {},
    log: () => {},
    warn: (warning) => messages.push(warning?.message ?? String(warning)),
    error: () => {},
    succeed: () => {},
  };
}

function writeConfig(root) {
  const configDir = path.join(root, 'config');
  fs.mkdirSync(path.join(configDir, 'pages'), { recursive: true });
  fs.writeFileSync(path.join(configDir, 'lowdefy.yaml'), lowdefyYaml);
  fs.writeFileSync(path.join(configDir, 'pages', 'ref_page.yaml'), refPageYaml);
  return configDir;
}

function readArtifact(buildDir, fileName) {
  return serializer.deserialize(JSON.parse(fs.readFileSync(path.join(buildDir, fileName), 'utf8')));
}

let fullWarnings;
let shallowWarnings;
let jitWarnings;

beforeAll(async () => {
  const fullRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ldf-payload-schema-full-'));
  const fullConfigDir = writeConfig(fullRoot);
  const fullMessages = [];
  await build({
    customTypesMap: snapshotTypesMap,
    directories: {
      config: fullConfigDir,
      build: path.join(fullRoot, '.lowdefy', 'server', 'build'),
      server: path.join(fullRoot, '.lowdefy', 'server'),
    },
    logger: createLogger(fullMessages),
    stage: 'dev',
  });
  fullWarnings = payloadSchemaWarnings(fullMessages);
  fs.rmSync(fullRoot, { recursive: true, force: true });

  const devRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ldf-payload-schema-dev-'));
  const configDir = writeConfig(devRoot);
  const serverDir = path.join(devRoot, '.lowdefy', 'server');
  const buildDir = path.join(serverDir, 'build');
  fs.mkdirSync(buildDir, { recursive: true });
  const logger = createLogger([]);
  const result = await shallowBuild({
    customTypesMap: snapshotTypesMap,
    directories: { config: configDir, build: buildDir, server: serverDir },
    logger,
    stage: 'dev',
  });
  shallowWarnings = payloadSchemaWarnings(
    result.context.warnings.map((warning) => warning.message)
  );

  // The dev server's getBuildContext: a fresh context restored from artifacts.
  const context = createContext({
    customTypesMap: snapshotTypesMap,
    directories: { build: buildDir, config: configDir, server: serverDir },
    logger,
    stage: 'dev',
  });
  for (const id of readArtifact(buildDir, 'connectionIds.json')) {
    context.connectionIds.add(id);
  }
  context.installedPluginPackages = new Set([
    '@lowdefy/blocks-basic',
    '@lowdefy/connection-axios-http',
    '@lowdefy/operators-js',
  ]);
  context.components = { api: [] };
  context.bundledIcons = new Set();
  context.dynamicIconData = {};
  makeId.continueFrom(readArtifact(buildDir, 'idCounter.json'));
  const page = await buildPageJit({
    pageId: 'ref_page',
    pageRegistry: readArtifact(buildDir, 'pageRegistry.json'),
    context,
  });
  jitWarnings = payloadSchemaWarnings(page._warnings.map((warning) => warning.message));
  fs.rmSync(devRoot, { recursive: true, force: true });
});

test('full build warns once for each public request and endpoint reading _payload with no schema', () => {
  expect(fullWarnings).toEqual([
    'Public endpoint "open_api" reads _payload but declares no payloadSchema, so anyone can call it with any payload. Declare a payloadSchema on the endpoint to describe the payload it accepts, or add "~ignoreBuildChecks: [payload-schema]" to the endpoint to silence this warning.',
    'Request "inline_page_no_schema" on public page "inline_page" reads _payload but declares no payloadSchema, so anyone can call it with any payload. Declare a payloadSchema on the request to describe the payload it accepts, or add "~ignoreBuildChecks: [payload-schema]" to the request to silence this warning.',
    'Request "ref_page_no_schema" on public page "ref_page" reads _payload but declares no payloadSchema, so anyone can call it with any payload. Declare a payloadSchema on the request to describe the payload it accepts, or add "~ignoreBuildChecks: [payload-schema]" to the request to silence this warning.',
  ]);
});

test('skeleton build gives the full build warnings for inline pages and endpoints', () => {
  expect(shallowWarnings).toEqual(
    fullWarnings.filter((message) => !message.includes('"ref_page"'))
  );
});

test('JIT page build gives the full build warnings for a page with its own file', () => {
  expect(jitWarnings).toEqual(fullWarnings.filter((message) => message.includes('"ref_page"')));
});
