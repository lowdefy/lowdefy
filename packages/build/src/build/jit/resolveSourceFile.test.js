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

import { expect, test, vi } from 'vitest';

import testContext from '../../test-utils/testContext.js';
import resolveSourceFile from './resolveSourceFile.js';

const pageContent = `
title:
  _var: title
first:
  _var: '0'
roles:
  _var:
    key: roles
    default: none
`;

async function resolvePage({ unresolvedVars }) {
  const warn = vi.fn();
  const context = testContext({
    readConfigFile: vi.fn(async () => pageContent),
    logger: { warn },
  });
  context.refMap = {};
  context.errors = [];
  context.unresolvedRefVars = {};
  const { content } = await resolveSourceFile({
    entry: { refPath: 'page.yaml', unresolvedVars },
    buildContext: context,
    label: 'Page "page"',
  });
  return {
    content,
    errors: context.errors.map((error) => error.message),
    warnings: warn.mock.calls.map(([message]) => message),
  };
}

test('resolveSourceFile passes the default of a root var as the vars', async () => {
  const { content, errors, warnings } = await resolvePage({
    unresolvedVars: { _var: { key: 'config', default: { roles: ['a'], title: 'Users' } } },
  });
  expect(errors).toEqual([]);
  expect(warnings).toEqual([]);
  expect(content).toEqual({ title: 'Users', first: null, roles: ['a'] });
});

test('resolveSourceFile reports keys beside a root var and passes no vars', async () => {
  const { content, errors } = await resolvePage({
    unresolvedVars: {
      _var: { key: 'config', default: { roles: ['a'] } },
      title: 'Users',
    },
  });
  expect(errors).toEqual([
    '_var must be the only key in its object, but this one also has "title". _var replaces the whole object, so those keys would be dropped.',
  ]);
  expect(content).toEqual({ title: null, first: null, roles: 'none' });
});

test('resolveSourceFile reports a root var that resolves to an array and passes no vars', async () => {
  const { content, errors } = await resolvePage({
    unresolvedVars: { _var: { key: 'list', default: ['a'] } },
  });
  expect(errors).toEqual([
    '_var "list" at the root of _ref vars must be an object, since it becomes the referenced file\'s vars. Received ["a"].',
  ]);
  expect(content).toEqual({ title: null, first: null, roles: 'none' });
});

test('resolveSourceFile warns when a root var is not set and passes no vars', async () => {
  const { content, errors, warnings } = await resolvePage({
    unresolvedVars: { _var: 'missing' },
  });
  expect(errors).toEqual([]);
  expect(warnings).toEqual([
    '_var "missing" at the root of _ref vars is not set or is null, so the referenced file gets no vars and each _var in it takes its default.',
  ]);
  expect(content).toEqual({ title: null, first: null, roles: 'none' });
});
