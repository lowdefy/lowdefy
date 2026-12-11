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

import { vi, beforeEach, describe, expect, test } from 'vitest';

import testContext from '../../test-utils/testContext.js';
import buildRefs from './buildRefs.js';

const mockLogWarn = vi.fn();

const logger = {
  warn: mockLogWarn,
};

const readConfigFileMockImplementation = (files) => {
  const mockImp = (filePath) => {
    const file = files.find((file) => file.path === filePath);
    if (!file) {
      return null;
    }
    return file.content;
  };
  return mockImp;
};

const mockReadConfigFile = vi.fn();

const context = testContext({
  logger,
  readConfigFile: mockReadConfigFile,
});

// collectExceptions needs errors[] and keyMap to collect instead of throwing
context.errors = [];
context.keyMap = context.keyMap ?? {};
context.unresolvedRefVars = context.unresolvedRefVars ?? {};

beforeEach(() => {
  context.errors = [];
  context.unresolvedRefVars = {};
  mockLogWarn.mockClear();
  mockReadConfigFile.mockClear();
});

test('buildRefs no refs', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `field: value`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  const res = await buildRefs({ context });
  expect(res).toEqual({
    field: 'value',
  });
});

test('buildRefs', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `
jsonFile:
  _ref: jsonFile.json
twoLevels:
  _ref: twoLevels.json
vars:
  _ref:
    path: vars.yaml
    vars:
      var_1: var_1_value
`,
    },
    {
      path: 'jsonFile.json',
      content: `{"file": "jsonFile.json"}`,
    },
    {
      path: 'twoLevels.json',
      content: `{"file": "twoLevels.json", "jsonFile": { "_ref": "jsonFile.json" }}`,
    },
    {
      path: 'vars.yaml',
      content: `
file: vars.yaml
var1:
  _var: var_1
`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  const res = await buildRefs({ context });
  expect(res).toEqual({
    jsonFile: { file: 'jsonFile.json' },
    twoLevels: { file: 'twoLevels.json', jsonFile: { file: 'jsonFile.json' } },
    vars: { file: 'vars.yaml', var1: 'var_1_value' },
  });
});

test('buildRefs file not found', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `
doesNotExist:
  _ref: doesNotExist`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  const res = await buildRefs({ context });
  expect(res).toEqual({ doesNotExist: null });
  expect(context.errors).toHaveLength(1);
  expect(context.errors[0].message).toMatch('Referenced file does not exist: "doesNotExist"');
});

test('buildRefs circular reference detection', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `
_ref: maxRecursion1.json`,
    },
    {
      path: 'maxRecursion1.json',
      content: `{ "_ref": "maxRecursion2.json" }`,
    },
    {
      path: 'maxRecursion2.json',
      content: `{ "_ref": "maxRecursion1.json" }`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  await buildRefs({ context });
  expect(context.errors).toHaveLength(1);
  expect(context.errors[0].message).toMatch('Circular reference detected');
  expect(context.errors[0].message).toMatch('maxRecursion1.json');
  expect(context.errors[0].message).toMatch('maxRecursion2.json');
});

test('buildRefs circular reference self-referencing file', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `
_ref: selfRef.yaml`,
    },
    {
      path: 'selfRef.yaml',
      content: `nested:
  _ref: selfRef.yaml`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  await buildRefs({ context });
  expect(context.errors).toHaveLength(1);
  expect(context.errors[0].message).toMatch('Circular reference detected');
  expect(context.errors[0].message).toMatch('selfRef.yaml');
});

test('buildRefs circular reference with longer chain', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `_ref: a.yaml`,
    },
    {
      path: 'a.yaml',
      content: `ref: { "_ref": "b.yaml" }`,
    },
    {
      path: 'b.yaml',
      content: `ref: { "_ref": "c.yaml" }`,
    },
    {
      path: 'c.yaml',
      content: `ref: { "_ref": "a.yaml" }`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  await buildRefs({ context });
  expect(context.errors).toHaveLength(1);
  expect(context.errors[0].message).toMatch('Circular reference detected');
  expect(context.errors[0].message).toMatch('a.yaml');
  expect(context.errors[0].message).toMatch('b.yaml');
  expect(context.errors[0].message).toMatch('c.yaml');
});

test('load refs to text files', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `
text:
  _ref: text.txt
html:
  _ref: html.html
md:
  _ref: markdown.md
`,
    },
    {
      path: 'text.txt',
      content: `Some multiline
text.

Hello.`,
    },
    {
      path: 'html.html',
      content: `<h1>Heading</h1>
<p>Hello there</p>`,
    },
    {
      path: 'markdown.md',
      content: `### Title

Hello there`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  const res = await buildRefs({ context });
  expect(res).toEqual({
    html: `<h1>Heading</h1>
<p>Hello there</p>`,
    md: `### Title

Hello there`,
    text: `Some multiline
text.

Hello.`,
  });
});

test('buildRefs null ref definition', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `
invalid:
  _ref: null`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  const res = await buildRefs({ context });
  expect(res).toEqual({ invalid: null });
  expect(context.errors).toHaveLength(1);
  expect(context.errors[0].message).toMatch('Invalid _ref definition');
});

test('buildRefs invalid ref definition', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `
invalid:
  _ref: 1`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  const res = await buildRefs({ context });
  expect(res).toEqual({ invalid: null });
  expect(context.errors).toHaveLength(1);
  expect(context.errors[0].message).toMatch('Invalid _ref definition');
});

test('buildRefs invalid ref definition 2', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `
invalid:
  _ref:
    a: b`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  const res = await buildRefs({ context });
  expect(res).toEqual({ invalid: null });
  expect(context.errors).toHaveLength(1);
  expect(context.errors[0].message).toMatch('Invalid _ref definition');
});

test('buildRefs for file not found', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `
invalid:
  _ref: no_file.yaml`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  const res = await buildRefs({ context });
  expect(res).toEqual({ invalid: null });
  expect(context.errors).toHaveLength(1);
  expect(context.errors[0].message).toMatch('Referenced file does not exist: "no_file.yaml"');
});

describe('Parse ref content', () => {
  test('buildRefs nunjucks text file', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
templated:
  _ref:
    path: template.njk
    vars:
      var_1: There`,
      },
      {
        path: 'template.njk',
        content: 'Hello {{ var_1 }}',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      templated: 'Hello There',
    });
  });

  test('buildRefs nunjucks json file', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
templated:
  _ref:
    path: template.json.njk
    vars:
      field: field1`,
      },
      {
        path: 'template.json.njk',
        content: '{ "{{ field }}": true }',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      templated: { field1: true },
    });
  });

  test('buildRefs nunjucks yaml file', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
templated:
  _ref:
    path: template.yaml.njk
    vars:
      values:
        - value1
        - value2`,
      },
      {
        path: 'template.yaml.njk',
        content: `list:
{% for value in values %}
  - field: {{ value }}
{% endfor %}
`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      templated: { list: [{ field: 'value1' }, { field: 'value2' }] },
    });
  });

  test('buildRefs nunjucks yml file', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
templated:
  _ref:
    path: template.yml.njk
    vars:
      values:
        - value1
        - value2`,
      },
      {
        path: 'template.yml.njk',
        content: `list:
{% for value in values %}
  - field: {{ value }}
{% endfor %}
      `,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      templated: { list: [{ field: 'value1' }, { field: 'value2' }] },
    });
  });
});

describe('vars', () => {
  test('buildRefs var specified by field', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
  ref:
    _ref:
      path: file.yaml
      vars:
        var1: value`,
      },
      {
        path: 'file.yaml',
        content: `
  field:
    _var:
      key: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref: {
        field: 'value',
      },
    });
  });

  test('buildRefs var with default value, but value specified', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
  ref:
    _ref:
      path: file.yaml
      vars:
        var1: value`,
      },
      {
        path: 'file.yaml',
        content: `
  field:
    _var:
      key: var1
      default: default`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref: {
        field: 'value',
      },
    });
  });

  test('buildRefs var uses default value if value not specified', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
  ref:
    _ref:
      path: file.yaml
      vars:
        var1: null`,
      },
      {
        path: 'file.yaml',
        content: `
  field1:
    _var:
      key: var1
      default: default
  field2:
    _var:
      key: var2
      default: default`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref: {
        field1: null,
        field2: 'default',
      },
    });
  });

  test('buildRefs var default value can be empty string, boolean false, 0, NaN, or Infinity', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
  ref:
    _ref:
      path: file.yaml`,
      },
      {
        path: 'file.yaml',
        content: `
  field_empty_str:
    _var:
      key: var1
      default: ''
  field_false:
    _var:
      key: var2
      default: false
  field_NaN:
    _var:
      key: var3
      default: .nan
  field_Inf:
    _var:
      key: var4
      default: .inf
  field_zero:
    _var:
      key: var5
      default: 0`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref: {
        field_empty_str: '',
        field_false: false,
        field_NaN: NaN,
        field_Inf: Infinity,
        field_zero: 0,
      },
    });
  });

  test('buildRefs _var receives invalid type', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
  ref:
    _ref:
      path: file.yaml
      vars:
        var1: value`,
      },
      {
        path: 'file.yaml',
        content: `
  field:
    _var: [1]`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ ref: { field: null } });
    expect(context.errors).toHaveLength(1);
    expect(context.errors[0].message).toMatch(
      '_var operator takes a string or object with "key" field as arguments.'
    );
  });

  test('buildRefs should copy vars', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
  ref:
    _ref:
      path: file.yaml
      vars:
        var1:
          field: value`,
      },
      {
        path: 'file.yaml',
        content: `
  ref1:
    _var: var1
  ref2:
    _var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref: {
        ref1: { field: 'value' },
        ref2: { field: 'value' },
      },
    });
    res.ref.ref1.field = 'newValue';
    expect(res).toEqual({
      ref: {
        ref1: { field: 'newValue' },
        ref2: { field: 'value' },
      },
    });
  });
});

describe('Handle nested refs/vars', () => {
  test('buildRefs pass vars two levels', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref1:
  _ref:
    path: file1.yaml
    vars:
      var1: Hello`,
      },
      {
        path: 'file1.yaml',
        content: `
ref2:
  _ref:
    path: file2.yaml
    vars:
      var2:
        _var: var1`,
      },
      {
        path: 'file2.yaml',
        content: `
value:
  _var: var2`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref1: {
        ref2: {
          value: 'Hello',
        },
      },
    });
  });

  test('buildRefs use a ref in a var', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref1:
  _ref:
    path: file1.yaml
    vars:
      file2:
        _ref: file2.md`,
      },
      {
        path: 'file1.yaml',
        content: `
content:
  _var: file2`,
      },
      {
        path: 'file2.md',
        content: 'Hello',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref1: {
        content: 'Hello',
      },
    });
  });

  test('buildRefs resolves a ref at the root of vars', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
shorthand:
  _ref:
    path: template.yaml
    vars:
      _ref: config.yaml
withKey:
  _ref:
    path: template.yaml
    vars:
      _ref:
        path: nested_config.yaml
        key: vars`,
      },
      {
        path: 'template.yaml',
        content: `
title:
  _var: title
count:
  _var: count`,
      },
      {
        path: 'config.yaml',
        content: `
title: Config title
count: 1`,
      },
      {
        path: 'nested_config.yaml',
        content: `
vars:
  title: Nested title
  count: 2`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toEqual([]);
    expect(res).toEqual({
      shorthand: {
        title: 'Config title',
        count: 1,
      },
      withKey: {
        title: 'Nested title',
        count: 2,
      },
    });
  });

  test('buildRefs resolves a var at the root of vars in the parent scope', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  path: parent.yaml
  vars:
    config:
      roles:
        - a`,
      },
      {
        path: 'parent.yaml',
        content: `
stringForm:
  _ref:
    path: check.yaml
    vars:
      _var: config
objectForm:
  _ref:
    path: check.yaml
    vars:
      _var:
        key: config
        default:
          roles:
            - default`,
      },
      {
        path: 'check.yaml',
        content: `
roles:
  _var:
    key: roles
    default: []`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toEqual([]);
    expect(res).toEqual({
      stringForm: { roles: ['a'] },
      objectForm: { roles: ['a'] },
    });
  });

  test('buildRefs uses the default of a var at the root of vars when the parent does not set it', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  path: check.yaml
  vars:
    _var:
      key: config
      default:
        roles:
          - default`,
      },
      {
        path: 'check.yaml',
        content: `
roles:
  _var:
    key: roles
    default: []`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toEqual([]);
    expect(res).toEqual({ roles: ['default'] });
  });

  test('buildRefs warns and passes no vars when a var at the root of vars is not set', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  path: check.yaml
  vars:
    _var: missing`,
      },
      {
        path: 'check.yaml',
        content: `
roles:
  _var:
    key: roles
    default: []`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toEqual([]);
    expect(mockLogWarn.mock.calls).toEqual([
      [
        '_var "missing" at the root of _ref vars is not set or is null, so the referenced file gets no vars and each _var in it takes its default.',
      ],
    ]);
    expect(res).toEqual({ roles: [] });
  });

  test('buildRefs reports an error when a var at the root of vars is not an object', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  path: parent.yaml
  vars:
    text: not an object
    list:
      - a`,
      },
      {
        path: 'parent.yaml',
        content: `
text:
  _ref:
    path: check.yaml
    vars:
      _var: text
list:
  _ref:
    path: check.yaml
    vars:
      _var: list`,
      },
      {
        path: 'check.yaml',
        content: `
roles:
  _var:
    key: roles
    default: []
first:
  _var: '0'`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors.map((error) => error.message).sort()).toEqual([
      '_var "list" at the root of _ref vars must be an object, since it becomes the referenced file\'s vars. Received ["a"].',
      '_var "text" at the root of _ref vars must be an object, since it becomes the referenced file\'s vars. Received "not an object".',
    ]);
    expect(res).toEqual({
      text: { roles: [], first: null },
      list: { roles: [], first: null },
    });
  });

  test('buildRefs reports an error for keys beside a var at the root of vars', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  path: parent.yaml
  vars:
    config:
      title: From config`,
      },
      {
        path: 'parent.yaml',
        content: `
_ref:
  path: check.yaml
  vars:
    _var: config
    title: Beside`,
      },
      {
        path: 'check.yaml',
        content: `
title:
  _var: title`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors.map((error) => error.message)).toEqual([
      '_var must be the only key in its object, but this one also has "title". _var replaces the whole object, so those keys would be dropped.',
    ]);
    expect(mockLogWarn).not.toHaveBeenCalled();
    expect(res).toEqual({ title: null });
  });

  test('buildRefs reports an error for keys beside a _ref', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
block:
  _ref: check.yaml
  vars:
    title: Users`,
      },
      {
        path: 'check.yaml',
        content: `
title:
  _var: title`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors.map((error) => error.message)).toEqual([
      '_ref must be the only key in its object, but this one also has "vars". _ref replaces the whole object, so those keys would be dropped. Ref options such as vars go inside it: _ref: { path, vars }.',
    ]);
    expect(res).toEqual({ block: null });
  });

  test('buildRefs reports an error for keys beside a _var', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  path: check.yaml
  vars:
    title: Users`,
      },
      {
        path: 'check.yaml',
        content: `
title:
  _var: title
  default: Untitled`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors.map((error) => error.message)).toEqual([
      '_var must be the only key in its object, but this one also has "default". _var replaces the whole object, so those keys would be dropped.',
    ]);
    expect(res).toEqual({ title: null });
  });

  test('buildRefs reports an error for a var at the root of vars with an invalid argument', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  path: check.yaml
  vars:
    _var: 5`,
      },
      {
        path: 'check.yaml',
        content: `
roles:
  _var:
    key: roles
    default: []`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toHaveLength(1);
    expect(context.errors[0].message).toBe(
      '_var operator takes a string or object with "key" field as arguments.'
    );
    expect(res).toEqual({ roles: [] });
  });

  test('buildRefs use a ref in var, with a var from parent as a var', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref1:
  _ref:
    path: file1.yaml
    vars:
      parent1: 1
      parent2: 2`,
      },
      {
        path: 'file1.yaml',
        content: `
ref2:
  _ref:
    path: file2.yaml
    vars:
      var:
        _var: parent1
      ref:
        _ref:
          path: file3.yaml
          vars:
            var:
              _var: parent2
            const: 3
`,
      },
      {
        path: 'file2.yaml',
        content: `
value:
  _var: var
ref:
  _var: ref`,
      },
      {
        path: 'file3.yaml',
        content: `
value:
  _var: var
const:
  _var: const`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref1: {
        ref2: {
          value: 1,
          ref: {
            value: 2,
            const: 3,
          },
        },
      },
    });
  });

  test('buildRefs _ref path is a var, shorthand path', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
  _ref:
    path: file1.yaml
    vars:
      filePath: file2.md`,
      },
      {
        path: 'file1.yaml',
        content: `
  text:
    _ref:
      _var: filePath`,
      },
      {
        path: 'file2.md',
        content: 'Hello',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      text: 'Hello',
    });
  });

  test('buildRefs _ref path is a var', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
  _ref:
    path: file1.yaml
    vars:
      filePath: file2.md`,
      },
      {
        path: 'file1.yaml',
        content: `
  text:
    _ref:
      path:
        _var: filePath`,
      },
      {
        path: 'file2.md',
        content: 'Hello',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      text: 'Hello',
    });
  });

  test('buildRefs pass vars two levels with a transformer', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref1:
  _ref:
    path: file1.yaml
    vars:
      var1: Hello`,
      },
      {
        path: 'file1.yaml',
        content: `
ref2:
  _ref:
    path: file2.yaml
    transformer: src/test-utils/buildRefs/testBuildRefsTransformIdentity.js
    vars:
      var2:
        _var: var1`,
      },
      {
        path: 'file2.yaml',
        content: `a: 1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref1: {
        ref2: {
          obj: {
            a: 1,
          },
          vars: {
            var2: 'Hello',
          },
        },
      },
    });
  });
});

describe('get key from referenced file', () => {
  test('buildRefs get key from referenced yaml file', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
field:
  _ref:
    path: target.yaml
    key: targetField`,
      },
      {
        path: 'target.yaml',
        content: 'targetField: value',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      field: 'value',
    });
  });

  test('buildRefs get key from referenced json file', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
field:
  _ref:
    path: target.json
    key: targetField`,
      },
      {
        path: 'target.json',
        content: '{"targetField": "value"}',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      field: 'value',
    });
  });

  test('buildRefs get key from referenced file returns default null', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
field:
  _ref:
    path: target.yaml
    key: field2`,
      },
      {
        path: 'target.yaml',
        content: 'field1: value',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      field: null,
    });
  });

  test('buildRefs get key from referenced file returns null if file is not a yaml or json file', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
field:
  _ref:
    path: target.txt
    key: targetField`,
      },
      {
        path: 'target.txt',
        content: 'targetField: value',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      field: null,
    });
  });

  test('buildRefs get key from chained referenced files', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
field:
  _ref:
    path: target.yaml
    key: targetField`,
      },
      {
        path: 'target.yaml',
        content: '_ref: shared.yaml',
      },
      {
        path: 'shared.yaml',
        content: 'targetField: value',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      field: 'value',
    });
  });

  test('buildRefs get key from referenced file with build operators', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
field:
  _ref:
    path: target.yaml
    key: targetField`,
      },
      {
        path: 'target.yaml',
        content: `
        _build.object.assign:
          - field1: value1
            field2: value2
          - targetField: value
            `,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      field: 'value',
    });
  });

  test('buildRefs get key from chained referenced files with build operators', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
field:
  _ref:
    path: target.yaml
    key: field1`,
      },
      {
        path: 'target.yaml',
        content: `
        _build.object.assign:
          - _ref: defaults.yaml
          - field1: newValue
            field3: value3
            `,
      },
      {
        path: 'defaults.yaml',
        content: `
field1: value1
field2: value2`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      field: 'newValue',
    });
  });
  // This test fails until issue #1488 is fixed
  //   test('buildRefs get key, built using operators, from referenced file', async () => {
  //     const files = [
  //       {
  //         path: 'lowdefy.yaml',
  //         content: `
  // field:
  //   _ref:
  //     path: target.yaml
  //     key:
  //       _build.string.concat:
  //         - target
  //         - Field`,
  //       },
  //       {
  //         path: 'target.yaml',
  //         content: 'targetField: value',
  //       },
  //     ];
  //     mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  //     const res = await buildRefs({ context });
  //     expect( res).toEqual({
  //       field: 'value',
  //     });
  //   });
  test('buildRefs get _var key', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
field:
  _ref:
    path: target.yaml
    vars:
      field: targetField
    `,
      },
      {
        path: 'target.yaml',
        content: `
_ref:
    path: target2.yaml
    key:
      _var: field
    `,
      },
      {
        path: 'target2.yaml',
        content: 'targetField: value',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      field: 'value',
    });
  });
});

describe('transformer functions', () => {
  test('buildRefs with transformer function', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
  _ref:
    path: target.yaml
    transformer: src/test-utils/buildRefs/testBuildRefsTransform.js
    vars:
      var1: var1`,
      },
      {
        path: 'target.yaml',
        content: 'a: 1',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      add: 43,
      json: '{"a":1}',
      var: 'var1',
    });
  });

  test('buildRefs with async transformer function', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  path: target.yaml
  transformer: src/test-utils/buildRefs/testBuildRefsAsyncFunction.js`,
      },
      {
        path: 'target.yaml',
        content: 'a: 1',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ async: true });
  });

  test('buildRefs transformer error reports filePath as referencing manifest', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  path: target.yaml
  transformer: src/test-utils/buildRefs/testBuildRefsErrorResolver.js`,
      },
      {
        path: 'target.yaml',
        content: 'a: 1',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    await buildRefs({ context });
    expect(context.errors).toHaveLength(1);
    expect(context.errors[0].message).toMatch(
      /Error calling transformer ".*testBuildRefsErrorResolver\.js" from "target\.yaml"\./
    );
    // filePath points to the referencing manifest, not the transformer JS file.
    expect(context.errors[0].filePath).toBe('lowdefy.yaml');
  });
});

describe('resolver functions', () => {
  test('buildRefs with resolver function, no path or vars', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsResolver.js`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(mockReadConfigFile.mock.calls).toEqual([['lowdefy.yaml']]);
    expect(res).toEqual({
      resolved: true,
      path: null,
      vars: {},
      stage: 'test',
    });
  });

  test('buildRefs with resolver function, path and vars given', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsResolver.js
  path: target
  vars:
    var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(mockReadConfigFile.mock.calls).toEqual([['lowdefy.yaml']]);
    expect(res).toEqual({
      resolved: true,
      path: 'target',
      vars: {
        var: 'var1',
      },
      stage: 'test',
    });
  });

  test('buildRefs with async resolver function', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsAsyncFunction.js`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ async: true });
  });

  test('buildRefs with resolver function, returned yaml content is parsed', async () => {
    let files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsParsingResolver.js
  path: target.yaml
  vars:
    var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ array: [1, 2] });
  });

  test('buildRefs with resolver function, returned yml content is parsed', async () => {
    let files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsParsingResolver.js
  path: target.yml
  vars:
    var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ array: [1, 2] });
  });

  test('buildRefs with resolver function, returned json content is parsed', async () => {
    let files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsParsingResolver.js
  path: target.json
  vars:
    var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ a: 42 });
  });

  test('buildRefs with resolver function, returned yaml.njk content is parsed', async () => {
    let files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsParsingResolver.js
  path: target.yaml.njk
  vars:
    var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ a: 'var1' });
  });

  test('buildRefs with resolver function, returned yml.njk content is parsed', async () => {
    let files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsParsingResolver.js
  path: target.yaml.njk
  vars:
    var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ a: 'var1' });
  });

  test('buildRefs with resolver function, returned json.njk content is parsed', async () => {
    let files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsParsingResolver.js
  path: target.json.njk
  vars:
    var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ a: 'var1' });
  });

  test('buildRefs with resolver function, resolver throws error', async () => {
    let files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsErrorResolver.js`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({});
    expect(context.errors).toHaveLength(1);
    expect(context.errors[0].message).toMatch(
      'Error calling resolver "src/test-utils/buildRefs/testBuildRefsErrorResolver.js".'
    );
  });

  test('buildRefs with resolver function, resolver returns null', async () => {
    let files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsNullResolver.js
  path: "null"`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({});
    expect(context.errors).toHaveLength(1);
    expect(context.errors[0].message).toMatch(
      'Resolver "src/test-utils/buildRefs/testBuildRefsNullResolver.js" returned "null".'
    );
  });

  test('buildRefs with resolver function, resolver returns undefined', async () => {
    let files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsNullResolver.js`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({});
    expect(context.errors).toHaveLength(1);
    expect(context.errors[0].message).toMatch(
      'Resolver "src/test-utils/buildRefs/testBuildRefsNullResolver.js" returned "undefined".'
    );
  });

  test('buildRefs with default resolver function', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref: target`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({
      context: {
        ...context,
        refResolver: 'src/test-utils/buildRefs/testBuildRefsResolver.js',
      },
    });
    expect(mockReadConfigFile.mock.calls).toEqual([['lowdefy.yaml']]);
    // Return context gets JSON stringified and parsed, so functions are stripped
    expect(res).toEqual({
      resolved: true,
      path: 'target',
      vars: {},
      stage: 'test',
    });
  });

  test('buildRefs stores original definition on refMap for resolver refs (no path)', async () => {
    context.refMap = {};
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  resolver: src/test-utils/buildRefs/testBuildRefsResolver.js
  vars:
    var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    await buildRefs({ context });
    // Find the refMap entry for the resolver ref (not the root lowdefy.yaml entry)
    const resolverEntry = Object.values(context.refMap).find(
      (entry) => !entry.path && entry.original
    );
    expect(resolverEntry).toBeDefined();
    expect(resolverEntry.original.resolver).toBe(
      'src/test-utils/buildRefs/testBuildRefsResolver.js'
    );
    expect(resolverEntry.original.vars.var).toBe('var1');
  });
});

describe('Evaluate build time operators', () => {
  test('Evaluate build time operators in lowdefy.yaml', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
answer:
  _build.sum:
    - 1
    - 1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      answer: 2,
    });
  });

  test('Evaluate build time operators in referenced file', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
answer:
  _ref: file.yaml`,
      },
      {
        path: 'file.yaml',
        content: `
_build.sum:
  - 1
  - 1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      answer: 2,
    });
  });

  test('Build time operator error in lowdefy.yaml', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
answer:
  _build.sum: A`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      answer: null,
    });
    expect(context.errors).toHaveLength(1);
    expect(context.errors[0].message).toContain('_sum takes an array type as input.');
  });

  test('Evaluate build time operator inside _var default value', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref:
  _ref:
    path: template.yaml`,
      },
      {
        path: 'template.yaml',
        content: `
events:
  onChange:
    _var:
      key: onChange
      default:
        _build.array.concat:
          - - id: action_one
              type: SetState
          - - id: action_two
              type: Request`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref: {
        events: {
          onChange: [
            { id: 'action_one', type: 'SetState' },
            { id: 'action_two', type: 'Request' },
          ],
        },
      },
    });
  });

  test('Evaluate _ref inside _var default value', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref:
  _ref:
    path: template.yaml`,
      },
      {
        path: 'template.yaml',
        content: `
actions:
  _var:
    key: actions
    default:
      _build.array.concat:
        - - id: action_one
            type: SetState
        - _ref: extra_actions.yaml`,
      },
      {
        path: 'extra_actions.yaml',
        content: `
- id: action_two
  type: Request`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      ref: {
        actions: [
          { id: 'action_one', type: 'SetState' },
          { id: 'action_two', type: 'Request' },
        ],
      },
    });
  });

  test('Build time operator error in referenced file', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
answer:
  _ref: file.yaml`,
      },
      {
        path: 'file.yaml',
        content: `
_build.sum: A`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      answer: null,
    });
    expect(context.errors).toHaveLength(1);
    expect(context.errors[0].message).toContain('_sum takes an array type as input.');
  });
});

describe('unresolvedRefVars', () => {
  test('buildRefs does not store vars on refMap entries', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref:
  _ref:
    path: file.yaml
    vars:
      var1: value`,
      },
      {
        path: 'file.yaml',
        content: `
field:
  _var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    await buildRefs({ context });
    const refMapEntries = Object.values(context.refMap);
    refMapEntries.forEach((entry) => {
      expect(entry).not.toHaveProperty('vars');
    });
  });

  test('buildRefs populates unresolvedRefVars for refs with vars', async () => {
    context.unresolvedRefVars = {};
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref:
  _ref:
    path: file.yaml
    vars:
      var1: value`,
      },
      {
        path: 'file.yaml',
        content: `
field:
  _var: var1`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    await buildRefs({ context });
    const varsEntries = Object.values(context.unresolvedRefVars);
    expect(varsEntries.length).toBeGreaterThan(0);
    expect(varsEntries[0]).toEqual(expect.objectContaining({ var1: 'value' }));
  });

  test('buildRefs stores unresolved _ref objects in unresolvedRefVars, not resolved content', async () => {
    context.unresolvedRefVars = {};
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref:
  _ref:
    path: template.yaml
    vars:
      data:
        _ref: data.yaml`,
      },
      {
        path: 'data.yaml',
        content: `
id: map_script
type: GoogleAPIProvider
blocks:
  - id: view_map
    type: GoogleMaps`,
      },
      {
        path: 'template.yaml',
        content: `
field:
  _var: data`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    await buildRefs({ context });
    const varsEntries = Object.values(context.unresolvedRefVars);
    expect(varsEntries.length).toBeGreaterThan(0);
    // The stored var should be the unresolved _ref, not the resolved content
    expect(varsEntries[0].data).toEqual({ _ref: 'data.yaml' });
  });

  test('buildRefs unresolvedRefVars are cloned so resolution does not mutate them', async () => {
    context.unresolvedRefVars = {};
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref:
  _ref:
    path: template.yaml
    vars:
      title:
        _ref:
          path: config.yaml
          key: title`,
      },
      {
        path: 'config.yaml',
        content: `title: Hello`,
      },
      {
        path: 'template.yaml',
        content: `
field:
  _var: title`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const result = await buildRefs({ context });
    const varsEntries = Object.values(context.unresolvedRefVars);
    // unresolvedRefVars should have the original _ref definition
    expect(varsEntries[0].title).toEqual({ _ref: { path: 'config.yaml', key: 'title' } });
    // The resolved output should have the actual value
    expect(result.ref.field).toBe('Hello');
  });

  test('buildRefs does not populate unresolvedRefVars for refs without vars', async () => {
    context.unresolvedRefVars = {};
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
ref:
  _ref: file.yaml`,
      },
      {
        path: 'file.yaml',
        content: `field: value`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    await buildRefs({ context });
    expect(Object.keys(context.unresolvedRefVars)).toHaveLength(0);
  });
});

describe('Error collection', () => {
  test('collects multiple missing file errors', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
a:
  _ref: missing1.yaml
b:
  _ref: missing2.yaml
c:
  _ref: missing3.yaml`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ a: null, b: null, c: null });
    expect(context.errors).toHaveLength(3);
    expect(context.errors[0].message).toMatch('missing1.yaml');
    expect(context.errors[1].message).toMatch('missing2.yaml');
    expect(context.errors[2].message).toMatch('missing3.yaml');
  });

  test('collects multiple YAML parse errors', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
a:
  _ref: bad1.yaml
b:
  _ref: bad2.yaml`,
      },
      { path: 'bad1.yaml', content: `key: [unclosed` },
      { path: 'bad2.yaml', content: `key: {also: bad` },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ a: null, b: null });
    expect(context.errors).toHaveLength(2);
    expect(context.errors[0].message).toMatch('YAML parse error in "bad1.yaml"');
    expect(context.errors[1].message).toMatch('YAML parse error in "bad2.yaml"');
  });

  test('collects mixed error types', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
missing:
  _ref: nothere.yaml
badYaml:
  _ref: bad.yaml
valid:
  _ref: good.yaml`,
      },
      { path: 'bad.yaml', content: `key: [unclosed` },
      { path: 'good.yaml', content: `key: value` },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res.missing).toBeNull();
    expect(res.badYaml).toBeNull();
    expect(res.valid).toEqual({ key: 'value' });
    expect(context.errors).toHaveLength(2);
  });

  test('resolves valid refs alongside failed refs', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
good1:
  _ref: good1.yaml
bad:
  _ref: missing.yaml
good2:
  _ref: good2.json`,
      },
      { path: 'good1.yaml', content: `title: Hello` },
      { path: 'good2.json', content: `{"count": 42}` },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res.good1).toEqual({ title: 'Hello' });
    expect(res.good2).toEqual({ count: 42 });
    expect(res.bad).toBeNull();
    expect(context.errors).toHaveLength(1);
    expect(context.errors[0].message).toMatch('missing.yaml');
  });

  test('collects errors from nested refs', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
outer:
  _ref: outer.yaml`,
      },
      {
        path: 'outer.yaml',
        content: `
a:
  _ref: missing_nested.yaml
b: works`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res.outer.a).toBeNull();
    expect(res.outer.b).toBe('works');
    expect(context.errors).toHaveLength(1);
    expect(context.errors[0].message).toMatch('missing_nested.yaml');
  });

  test('non-ConfigError still throws immediately', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
a:
  _ref: a.yaml`,
      },
    ];
    mockReadConfigFile.mockImplementation(() => {
      throw new TypeError('Unexpected programming error');
    });
    await expect(buildRefs({ context })).rejects.toThrow('Unexpected programming error');
    expect(context.errors).toHaveLength(0);
  });
});

describe('parallel resolution', () => {
  test('wide array resolves all siblings in correct positions', async () => {
    const count = 20;
    const pageRefs = Array.from(
      { length: count },
      (_, i) => `  - _ref: page-${String(i + 1).padStart(2, '0')}.yaml`
    ).join('\n');
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `pages:\n${pageRefs}`,
      },
      ...Array.from({ length: count }, (_, i) => ({
        path: `page-${String(i + 1).padStart(2, '0')}.yaml`,
        content: `id: page-${String(i + 1).padStart(2, '0')}`,
      })),
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res.pages).toHaveLength(count);
    for (let i = 0; i < count; i++) {
      expect(res.pages[i]).toEqual({ id: `page-${String(i + 1).padStart(2, '0')}` });
    }
  });

  test('wide object resolves all sibling keys correctly', async () => {
    const keys = Array.from({ length: 10 }, (_, i) => `key${i + 1}`);
    const yamlLines = keys.map((k) => `${k}:\n  _ref: ${k}.yaml`).join('\n');
    const files = [
      {
        path: 'lowdefy.yaml',
        content: yamlLines,
      },
      ...keys.map((k) => ({
        path: `${k}.yaml`,
        content: `value: ${k}`,
      })),
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    for (const k of keys) {
      expect(res[k]).toEqual({ value: k });
    }
  });

  test('multiple errors collected from sibling refs with missing files', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
items:
  - _ref: missing-1.yaml
  - _ref: exists.yaml
  - _ref: missing-2.yaml`,
      },
      {
        path: 'exists.yaml',
        content: 'id: exists',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res.items[0]).toBeNull();
    expect(res.items[1]).toEqual({ id: 'exists' });
    expect(res.items[2]).toBeNull();
    expect(context.errors).toHaveLength(2);
    expect(context.errors.some((e) => e.message.includes('missing-1.yaml'))).toBe(true);
    expect(context.errors.some((e) => e.message.includes('missing-2.yaml'))).toBe(true);
  });

  test('malformed _var errors collected from siblings alongside valid refs', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
items:
  - _var: 42
  - _ref: valid.yaml
  - _var:
    - 1
    - 2`,
      },
      {
        path: 'valid.yaml',
        content: 'id: valid',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res.items[0]).toBeNull();
    expect(res.items[1]).toEqual({ id: 'valid' });
    expect(res.items[2]).toBeNull();
    expect(context.errors).toHaveLength(2);
    expect(
      context.errors.every((e) =>
        e.message.includes('_var operator takes a string or object with "key" field')
      )
    ).toBe(true);
  });

  test('nested parallel resolves refs inside refs correctly', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
root:
  _ref: parent.yaml`,
      },
      {
        path: 'parent.yaml',
        content: `
a:
  _ref: child-a.yaml
b:
  _ref: child-b.yaml
c:
  _ref: child-c.yaml`,
      },
      {
        path: 'child-a.yaml',
        content: 'value: a',
      },
      {
        path: 'child-b.yaml',
        content: 'value: b',
      },
      {
        path: 'child-c.yaml',
        content: 'value: c',
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res.root).toEqual({
      a: { value: 'a' },
      b: { value: 'b' },
      c: { value: 'c' },
    });
  });
});

describe('module component refs', () => {
  test('component ref with vars resolves through deferred _ref', async () => {
    const componentContent = { _ref: '/mod/components/page.yaml' };
    Object.defineProperty(componentContent, '~deferredFrom', {
      value: '/mod/module.lowdefy.yaml',
      enumerable: false,
      writable: true,
      configurable: true,
    });
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [{ id: 'page', component: componentContent }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    title: Users`,
      },
      {
        path: '/mod/components/page.yaml',
        content: `
heading:
  _var: title`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ heading: 'Users' });
  });

  test('component ref resolves a var at the root of its vars', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [{ id: 'page', component: { heading: { _var: 'title' } } }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  path: parent.yaml
  vars:
    config:
      title: Users`,
      },
      {
        path: 'parent.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    _var: config`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toEqual([]);
    expect(res).toEqual({ heading: 'Users' });
  });

  test('component ref without ~deferredFrom resolves consumer vars (JIT path)', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [{ id: 'page', component: { _ref: '/mod/components/page.yaml' } }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    id: my-page`,
      },
      {
        path: '/mod/components/page.yaml',
        content: `
id:
  _var: id
type: PageHeaderMenu`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ id: 'my-page', type: 'PageHeaderMenu' });
  });

  test('component ref with vars resolves inline content', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [{ id: 'page', component: { heading: { _var: 'title' } } }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    title: Users`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ heading: 'Users' });
  });

  test('component ref vars override inner _ref vars', async () => {
    const componentContent = {
      _ref: { path: '/mod/components/page.yaml', vars: { color: 'blue' } },
    };
    Object.defineProperty(componentContent, '~deferredFrom', {
      value: '/mod/module.lowdefy.yaml',
      enumerable: false,
      writable: true,
      configurable: true,
    });
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [{ id: 'page', component: componentContent }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    title: Users
    color: red`,
      },
      {
        path: '/mod/components/page.yaml',
        content: `
heading:
  _var: title
color:
  _var: color`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ heading: 'Users', color: 'red' });
  });

  test('component ref vars reach an inner _ref whose vars are a root var', async () => {
    const componentContent = {
      _ref: { path: '/mod/components/page.yaml', vars: { _var: 'config' } },
    };
    Object.defineProperty(componentContent, '~deferredFrom', {
      value: '/mod/module.lowdefy.yaml',
      enumerable: false,
      writable: true,
      configurable: true,
    });
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [{ id: 'page', component: componentContent }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    title: Users
    config:
      color: red`,
      },
      {
        path: '/mod/components/page.yaml',
        content: `
heading:
  _var: title
color:
  _var: color`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toEqual([]);
    expect(res).toEqual({ heading: 'Users', color: 'red' });
  });

  test('component ref with no vars resolves through deferred _ref', async () => {
    const componentContent = { _ref: '/mod/components/page.yaml' };
    Object.defineProperty(componentContent, '~deferredFrom', {
      value: '/mod/module.lowdefy.yaml',
      enumerable: false,
      writable: true,
      configurable: true,
    });
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [{ id: 'page', component: componentContent }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page`,
      },
      {
        path: '/mod/components/page.yaml',
        content: `
heading:
  _var: title`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({ heading: null });
  });

  test('two consumers of same deferred component do not leak vars', async () => {
    const componentContent = { _ref: '/mod/components/page.yaml' };
    Object.defineProperty(componentContent, '~deferredFrom', {
      value: '/mod/module.lowdefy.yaml',
      enumerable: false,
      writable: true,
      configurable: true,
    });
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [{ id: 'page', component: componentContent }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
consumerA:
  _ref:
    module: layout
    component: page
    vars:
      id: users
consumerB:
  _ref:
    module: layout
    component: page
    vars:
      title: Orders`,
      },
      {
        path: '/mod/components/page.yaml',
        content: `
id:
  _var: id
title:
  _var: title`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res.consumerA).toEqual({ id: 'users', title: null });
    expect(res.consumerB).toEqual({ id: null, title: 'Orders' });
  });

  test('two consumers of same inline component do not cross-contaminate', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [
            {
              id: 'page',
              component: { id: { _var: 'id' }, type: 'PageHeaderMenu' },
            },
          ],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
consumerA:
  _ref:
    module: layout
    component: page
    vars:
      id: users
consumerB:
  _ref:
    module: layout
    component: page
    vars:
      id: orders`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res.consumerA).toEqual({ id: 'users', type: 'PageHeaderMenu' });
    expect(res.consumerB).toEqual({ id: 'orders', type: 'PageHeaderMenu' });
  });

  test('two consumers of same inline component with different var sets', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [
            {
              id: 'page',
              component: { id: { _var: 'id' }, title: { _var: 'title' }, type: 'Box' },
            },
          ],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
consumerA:
  _ref:
    module: layout
    component: page
    vars:
      id: users
      title: User List
consumerB:
  _ref:
    module: layout
    component: page
    vars:
      id: orders`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res.consumerA).toEqual({ id: 'users', title: 'User List', type: 'Box' });
    expect(res.consumerB).toEqual({ id: 'orders', title: null, type: 'Box' });
  });

  test('inline component with nested _ref does not leak consumer vars into nested ref scope', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [
            {
              id: 'page',
              component: {
                id: 'static-id',
                type: 'Title',
                properties: { _ref: '/mod/properties.yaml' },
              },
            },
          ],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    color: red`,
      },
      {
        path: '/mod/properties.yaml',
        content: `
color:
  _var: color
size: large`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(res).toEqual({
      id: 'static-id',
      type: 'Title',
      properties: { color: null, size: 'large' },
    });
  });

  test('consumer _module.pageId object form in vars resolves at app level', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [
            {
              id: 'page',
              component: { type: 'PageHeaderMenu', blocks: { _var: 'blocks' } },
            },
          ],
          pages: [{ id: 'dashboard' }, { id: 'users-list' }],
          connections: [],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    blocks:
      - id: user-link
        type: Anchor
        properties:
          pageId:
            _module.pageId:
              module: layout
              id: users-list`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toHaveLength(0);
    expect(res).toEqual({
      type: 'PageHeaderMenu',
      blocks: [
        {
          id: 'user-link',
          type: 'Anchor',
          properties: {
            pageId: 'layout/users-list',
          },
        },
      ],
    });
  });

  test('consumer _module.pageId string form in vars errors at app level', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [
            {
              id: 'page',
              component: { type: 'PageHeaderMenu', blocks: { _var: 'blocks' } },
            },
          ],
          pages: [{ id: 'dashboard' }, { id: 'users-list' }],
          connections: [],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    blocks:
      - id: user-link
        type: Anchor
        properties:
          pageId:
            _module.pageId: users-list`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    await expect(buildRefs({ context })).rejects.toThrow(/ambiguous at the app level/);
  });

  test('consumer _module.connectionId object form in vars resolves at app level', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [
            {
              id: 'page',
              component: { type: 'Box', content: { _var: 'content' } },
            },
          ],
          pages: [],
          connections: [{ id: 'user-contacts' }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    content:
      connectionId:
        _module.connectionId:
          module: layout
          id: user-contacts`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toHaveLength(0);
    expect(res).toEqual({
      type: 'Box',
      content: {
        connectionId: 'layout/user-contacts',
      },
    });
  });

  test('consumer _module.endpointId object form in vars resolves at app level', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [
            {
              id: 'page',
              component: { type: 'Box', endpoint: { _var: 'endpoint' } },
            },
          ],
          pages: [],
          connections: [],
          api: [{ id: 'update-user' }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    endpoint:
      endpointId:
        _module.endpointId:
          module: layout
          id: update-user`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toHaveLength(0);
    expect(res).toEqual({
      type: 'Box',
      endpoint: {
        endpointId: 'layout/update-user',
      },
    });
  });

  test('menu ref with _module.pageId still resolves', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          menus: [
            {
              id: 'main',
              links: [
                {
                  id: 'dashboard-link',
                  type: 'MenuLink',
                  pageId: { '_module.pageId': 'dashboard' },
                },
              ],
            },
          ],
          pages: [{ id: 'dashboard' }],
          connections: [],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  menu: main`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toHaveLength(0);
    expect(res).toEqual([
      {
        id: 'layout/dashboard-link',
        type: 'MenuLink',
        pageId: 'layout/dashboard',
      },
    ]);
  });

  test('menu ref with _module.connectionId still resolves', async () => {
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          menus: [
            {
              id: 'main',
              links: [
                {
                  id: 'data-link',
                  type: 'MenuLink',
                  connectionId: { '_module.connectionId': 'db' },
                },
              ],
            },
          ],
          pages: [],
          connections: [{ id: 'db' }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  menu: main`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toHaveLength(0);
    expect(res).toEqual([
      {
        id: 'layout/data-link',
        type: 'MenuLink',
        connectionId: 'layout/db',
      },
    ]);
  });

  test('component ref with deferred _ref, vars, and _module.* object form resolves', async () => {
    const componentContent = { _ref: '/mod/components/page.yaml' };
    Object.defineProperty(componentContent, '~deferredFrom', {
      value: '/mod/module.lowdefy.yaml',
      enumerable: false,
      writable: true,
      configurable: true,
    });
    context.modules = {
      layout: {
        id: 'layout',
        manifest: {
          components: [{ id: 'page', component: componentContent }],
          pages: [{ id: 'dashboard' }, { id: 'users-list' }],
          connections: [{ id: 'db' }, { id: 'user-contacts' }],
        },
        moduleRoot: '/mod',
        packageRoot: '/mod',
        vars: {},
        moduleDependencies: {},
      },
    };
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
_ref:
  module: layout
  component: page
  vars:
    id: users
    blocks:
      - id: user-link
        type: Anchor
        properties:
          pageId:
            _module.pageId:
              module: layout
              id: users-list
          connectionId:
            _module.connectionId:
              module: layout
              id: user-contacts`,
      },
      {
        path: '/mod/components/page.yaml',
        content: `
id:
  _var: id
type: PageHeaderMenu
blocks:
  _var: blocks`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toHaveLength(0);
    expect(res).toEqual({
      id: 'users',
      type: 'PageHeaderMenu',
      blocks: [
        {
          id: 'user-link',
          type: 'Anchor',
          properties: {
            pageId: 'layout/users-list',
            connectionId: 'layout/user-contacts',
          },
        },
      ],
    });
  });
});

describe('module entry config preservation', () => {
  test('preserves modules.<i>.vars and connections without resolving their refs', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
modules:
  - id: team-users
    source: "file:../team-users"
    vars:
      slot:
        _ref: shared-vars.yaml
    connections:
      users-db: my-app-mongodb
pages:
  - id: home
    type: Box
`,
      },
      {
        path: 'shared-vars.yaml',
        content: `title: Shared`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toHaveLength(0);
    // Raw blobs preserved — parseLowdefyYaml already resolved these onto
    // context.modules; the app pass must not resolve them a second time.
    expect(res.modules[0].vars).toEqual({ slot: { _ref: 'shared-vars.yaml' } });
    expect(res.modules[0].connections).toEqual({ 'users-db': 'my-app-mongodb' });
    // The var ref's file was never pulled by the app pass.
    const pulledPaths = mockReadConfigFile.mock.calls.map(([filePath]) => filePath);
    expect(pulledPaths).not.toContain('shared-vars.yaml');
  });

  test('refs outside module entry config still resolve in the app pass', async () => {
    const files = [
      {
        path: 'lowdefy.yaml',
        content: `
modules:
  - id: team-users
    source: "file:../team-users"
    vars:
      title: My Title
pages:
  - _ref: page.yaml
`,
      },
      {
        path: 'page.yaml',
        content: `
id: home
type: Box
`,
      },
    ];
    mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
    const res = await buildRefs({ context });
    expect(context.errors).toHaveLength(0);
    expect(res.pages).toEqual([{ id: 'home', type: 'Box' }]);
    expect(res.modules[0].vars).toEqual({ title: 'My Title' });
  });
});

test('buildRefs warns at the inline site when _build.env names a variable the environment does not set', async () => {
  delete process.env.LDF_TEST_UNSET_VAR;
  context.warnings = [];
  mockReadConfigFile.mockImplementation(
    readConfigFileMockImplementation([
      { path: 'lowdefy.yaml', content: `field:\n  _build.env: LDF_TEST_UNSET_VAR` },
    ])
  );
  const res = await buildRefs({ context });
  expect(res.field).toBeNull();
  expect(context.warnings).toHaveLength(1);
  expect(context.warnings[0].message).toContain(
    'Environment variable "LDF_TEST_UNSET_VAR" is not set'
  );
  expect(context.warnings[0].checkSlug).toBe('secrets');
  context.warnings = undefined;
});

test('buildRefs does not warn when an unset _build.env variable has a default', async () => {
  delete process.env.LDF_TEST_UNSET_VAR;
  context.warnings = [];
  mockReadConfigFile.mockImplementation(
    readConfigFileMockImplementation([
      {
        path: 'lowdefy.yaml',
        content: `field:\n  _build.env:\n    key: LDF_TEST_UNSET_VAR\n    default: fallback`,
      },
    ])
  );
  const res = await buildRefs({ context });
  expect(res.field).toBe('fallback');
  expect(context.warnings).toEqual([]);
  context.warnings = undefined;
});

test('buildRefs carries a shared request payloadSchema with its vars, as it carries payload', async () => {
  const files = [
    {
      path: 'lowdefy.yaml',
      content: `
pages:
  - id: tickets
    type: Box
    requests:
      - _ref:
          path: shared/set_status.yaml
          vars:
            statuses:
              - open
              - closed
`,
    },
    {
      path: 'shared/set_status.yaml',
      content: `
id: set_status
type: MongoDBUpdateOne
connectionId: tickets
payload:
  status:
    _state: status
payloadSchema:
  type: object
  properties:
    status:
      enum:
        _var: statuses
  required:
    - status
  additionalProperties: false
`,
    },
  ];
  mockReadConfigFile.mockImplementation(readConfigFileMockImplementation(files));
  const res = await buildRefs({ context });
  expect(res.pages[0].requests[0].payload).toEqual({ status: { _state: 'status' } });
  expect(res.pages[0].requests[0].payloadSchema).toEqual({
    type: 'object',
    properties: { status: { enum: ['open', 'closed'] } },
    required: ['status'],
    additionalProperties: false,
  });
});
