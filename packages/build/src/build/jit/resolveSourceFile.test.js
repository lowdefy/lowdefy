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
  const context = testContext({ readConfigFile: vi.fn(async () => pageContent) });
  context.refMap = {};
  context.errors = [];
  context.unresolvedRefVars = {};
  const { content } = await resolveSourceFile({
    entry: { refPath: 'page.yaml', unresolvedVars },
    buildContext: context,
    label: 'Page "page"',
  });
  return { content, errors: context.errors };
}

test('resolveSourceFile keeps vars beside a root var that is not set', async () => {
  const { content, errors } = await resolvePage({
    unresolvedVars: { _var: 'missing', title: 'Users' },
  });
  expect(errors).toEqual([]);
  expect(content).toEqual({ title: 'Users', first: null, roles: 'none' });
});

test('resolveSourceFile merges vars beside a root var over its default', async () => {
  const { content, errors } = await resolvePage({
    unresolvedVars: {
      _var: { key: 'config', default: { roles: ['a'], title: 'Default' } },
      title: 'Users',
    },
  });
  expect(errors).toEqual([]);
  expect(content).toEqual({ title: 'Users', first: null, roles: ['a'] });
});

test('resolveSourceFile passes no vars when a root var resolves to an array', async () => {
  const { content, errors } = await resolvePage({
    unresolvedVars: { _var: { key: 'list', default: ['a'] } },
  });
  expect(errors).toEqual([]);
  expect(content).toEqual({ title: null, first: null, roles: 'none' });
});
