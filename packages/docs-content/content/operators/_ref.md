# _ref

```
(path: string): any
(arguments: {
  path?: string,
  key?: string,
  resolver?: string,
  transformer?: string,
  vars?: object,
}): any
(arguments: {
  module: string,
  component: string,
  vars?: object,
  key?: string,
}): any
(arguments: {
  module: string,
  menu: string,
}): object[]
```

The `_ref` operator can be used to reference a configuration file, in order to split the Lowdefy configuration into multiple files. More information on references and the Lowdefy configuration schema can be found [here](/lowdefy-schema).

> The `_ref` operator is a build time operator: it is evaluated when the app configuration is being built. This means it is not evaluated dynamically as the app is running, and can be used anywhere in the configuration as long as the resulting configuration files are valid YAML.

The `_ref` operator requires a file path to the file to be referenced, relative to the root directory of the project.

If this file is a YAML or JSON file, and has file extension `.yaml`, `.yml`, or `.json`, the file is parsed as YAML/JSON, and the parsed result is included in the configuration.

If this file is a Nunjucks template file, with file extension `.njk`, the file is parsed as a Nunjucks template, using any variables provided in the `vars` argument. If the file extension is `.yaml.njk`, `.yml.njk` or `.json.njk`, the template output is also parsed as YAML/JSON.

If the file is not parsed (for example has an extension like `.txt`, `.md`, or `.html`), the file contents are included in the configuration as a string.

If the referenced file is a YAML or JSON file, the `key` argument can be used to reference a specific key inside that file, instead of the whole file.

###### Variables

Variables defined in the `vars` argument can be accessed in the referenced file using the [`_var`](/_var), and as template variables in Nunjucks files.

The whole `vars` object can come from a `_ref` (`vars: { _ref: config.yaml }`) or from a `_var` of the file that holds the `_ref` (`vars: { _var: config }`). A `_var` used this way must give an object: a list, string or other value fails the build, and a var that is not set or is null gives a warning and passes no vars, so every `_var` in the referenced file takes its default.

###### Only key

`_ref` must be the only key in its object, since it replaces the whole object. Options such as `vars` go inside the `_ref` object (`_ref: { path, vars }`). An object with another key beside `_ref` fails the build.

###### Resolver

A resolver is a JavaScript function that overwrites the default way configuration files are read from the filesystem. It does not need to read from the filesystem, it could generate a value to return programmatically, or it could fetch the configuration using HTTP (from Github for example). The `resolver` argument should be the file path (relative to the root of the project) to a JavaScript file that exports a resolver function.

The resolver function receives the `path`, `vars`, and a `context` object as arguments. If a resolver function is specified, the `path` argument to the `_ref` operator is optional, and does not need to correspond to a path to a file. If `path` ends with `.yaml`, `.yml`, `.json`, `.njk`, `.yaml.njk`, `.yml.njk`, or `.json.njk`, the returned result will be parsed as YAML/JSON/Nunjucks template.

A default `_ref` resolver can be specified in the `lowdefy.yaml` `cli` section (as `refResolver`), or as a command-line option when running the CLI (as `--ref-resolver`). This resolver will then be used for all references in the app, unless another resolver is specified.

###### Transformer

A transformer is a JavaScript function that receives the result of the `_ref` operator, and its `vars` as arguments. The value returned by this function will be included in the configuration as the final result of the `_ref` operator. The `transformer` argument should be the file path (relative to the root of the project) to a JavaScript file that exports a transformer function.

###### CommonJS and ES Modules

Both [CommonJS](https://nodejs.org/api/modules.html) and [ES Modules](https://nodejs.org/api/esm.html) are supported for in resolver and transformer functions. By default the functions are imported as CommonJs modules, and the function should be exported as a default export (`module.exports = transformer`). Files can also use the `.cjs` file extension to indicate they are CommonJs modules.

To use ES Modules, either use files with `.mjs` file extension, or add a `package.json` in the project directory file with `"type": "module"` set. When using ES Modules, the functions should also be a default export (`export default transformer;`)

#### Arguments

###### string
The file path to the referenced file, from the root of the project directory.

###### object
  - `path: string`:  The file path to the referenced file, from the root of the project directory. If no `resolver` is specified, `path` is required.
  - `key: string`: Only include the content at the specified key, instead of the entire file content. Dot notation is supported. A dot is always a separator unless it is escaped with `\.`, which makes it a literal character in the key — `a\.b` reads the key `a.b`; inside a double-quoted YAML string the escape must be written `\\.`. On an unescaped path each segment is tried as a plain key first, and a plain key that is present always wins: a nested `a.b.c` shadows a literal `a.b` key, and a present `a` blocks the literal key even when it holds a string or number rather than an object. A literal dotted key is only reached where the plain key is absent, so escape it to address one reliably. Reserved key names such as `__proto__` and `constructor` are rejected as a config error, failing the build. This can only be used with YAML or JSON files.
  - `resolver: string`: The file path to a JavaScript file, from the root of the project directory, that exports a resolver function.
  - `transformer: string`: The file path to a JavaScript file, from the root of the project directory, that exports a transformer function.
  - `vars: object`: An object to be used as variables for the `_var` operator in the referenced file, and as template variables in Nunjucks template files.
  - `module: string`: The module entry ID (as defined in `lowdefy.yaml` `modules` array). When `module` is specified, `path` is not used — the reference resolves from the module's exported components or menus. See [Modules](/modules).
  - `component: string`: The component name exported by the module (defined in `module.lowdefy.yaml` `components` array). Used with `module`.
  - `menu: string`: The menu ID exported by the module (defined in `module.lowdefy.yaml` `menus` array). Used with `module`. Returns the menu's `links` array.
  - `key: string`: Dot-notation path to extract from the resolved content. Works for both file refs and module component refs.

> When referencing a module component, `vars` are accessed via `_var` inside the component (same as standard `_ref`). Module-level configuration is accessed via [`_module.var`](/_module). Both are available simultaneously.

> Within module content, the `module` field can reference a declared dependency name (from the module's `dependencies` in `module.lowdefy.yaml`). The build resolves abstract names to concrete entry IDs via the dependency wiring. From app-level config, `module` is always a concrete entry ID.

#### Examples

###### Reference pages:
```yaml
# lowdefy.yaml
lowdefy: 7.4.0
pages:
  - _ref: pages/page1.yaml
  - _ref: pages/page2.yaml
```
```yaml
# pages/page1.yaml
id: page1
type: PageHeaderMenu
blocks:
  # ...
```
```yaml
# pages/page2.yaml
id: page2
type: PageHeaderMenu
blocks:
  # ...
```
Returns:
```
lowdefy: 7.4.0
pages:
  - id: page1
    type: PageHeaderMenu
    blocks:
      # ...
  - id: page2
    type: PageHeaderMenu
    blocks:
      # ...
```

###### Using a standardized input label template:
```yaml
blocks:
  - id: name
    type: TextInput
    properties:
      label:
        _ref:
          path: label.yaml
          vars:
            title: Name
            description: Your name and surname.
  - id: age
    type: NumberInput
    properties:
      label:
        _ref:
          path: label.yaml
          vars:
            title: Age
            description: Your age.
```
```yaml
# label.yaml
title:
  _var: title
extra:
  _var: description
span: 8
colon: false
extraStyle:
  color: '#546358'
```
Returns:
```yaml
blocks:
  - id: name
    type: TextInput
    properties:
      label:
        title: Name
        extra: Your name and surname.
        span: 8
        colon: false
        extraStyle:
          color: '#546358'
  - id: age
    type: NumberInput
    properties:
      label:
        title: Age
        extra: Your age.
        span: 8
        colon: false
        extraStyle:
          color: '#546358'
```

###### Use key:
```yaml
# lowdefy.yaml
lowdefy: 7.4.0
version:
  _ref:
    path: package.json
    field: version
```
```json
// package.json
{
  "version": "1.0.0"
}
```
Returns:
```
lowdefy: 7.4.0
version: 1.0.0
```

###### Local or shared resolver:

This resolver function will first look for the configuration file in the current working directory, but if the file is not found it will be read from an adjacent "shared" directory. This pattern can be used to build apps that mostly use a shared configuration, with a few components that are customised per app.

```js
// resolvers/useLocalOrSharedConfig.js
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');

const readFilePromise = promisify(fs.readFile);

async function useLocalOrSharedConfig(refPath, vars, context) {
  let fileContent
  try {
    fileContent =  await readFilePromise(path.resolve(refPath), 'utf8');
    return fileContent;
  } catch (error) {
    if (error.code === 'ENOENT') {
      fileContent = readFilePromise(path.resolve('../shared', refPath), 'utf8');
      return fileContent;
    }
    throw error;
  }


}

module.exports = useLocalOrSharedConfig;
```

```yaml
// lowdefy.yaml
lowdefy: 7.4.0

cli:
  refResolver: resolvers/useLocalOrSharedConfig.js

pages:
  - _ref: pages/local-page.yaml
  - _ref: pages/shared-page.yaml
```

###### This transformer adds a standard footer to each page:

```js
//  transformers/addFooter.js

function addFooter(page, vars) {
  const footer = {
    // ...
  };
  page.areas.footer = footer;
  return page;
}
module.exports = addFooter;
```
```yaml
// lowdefy.yaml
lowdefy: 7.4.0

pages:
  - _ref:
      path: pages/page1.yaml
      transformer: transformers/addFooter.js
```
###### Reference a module component:
```yaml
blocks:
  - _ref:
      module: notifications
      component: notification-badge
      vars:
        position: top-right
```

###### Data export with key extraction:
```yaml
icon:
  _ref:
    module: events
    component: event_types
    key: login.icon
```

###### Cross-module component ref within a module:
```yaml
# contacts module embedding companies' selector
blocks:
  - _ref:
      module: companies    # abstract dependency name
      component: company-selector
      vars:
        field_id: company_id
```

###### Module menu inside a MenuGroup:
```yaml
menus:
  - id: main
    links:
      - id: home
        type: MenuLink
        pageId: home
      - id: team-admin
        type: MenuGroup
        properties:
          title: Team Admin
        links:
          _ref:
            module: team-users
            menu: default
```

###### Using ES Modules with `.mjs` file extension:

```js
// resolvers/useLocalOrSharedConfig.mjs
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

const readFilePromise = promisify(fs.readFile);

async function useLocalOrSharedConfig(refPath, vars, context) {
  let fileContent
  try {
    fileContent =  await readFilePromise(path.resolve(refPath), 'utf8');
    return fileContent;
  } catch (error) {
    if (error.code === 'ENOENT') {
      fileContent = readFilePromise(path.resolve('../shared', refPath), 'utf8');
      return fileContent;
    }
    throw error;
  }


}

export default useLocalOrSharedConfig;
```
