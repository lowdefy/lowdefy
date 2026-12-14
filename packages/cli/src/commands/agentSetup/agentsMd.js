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

import agentsMdSkills from './agentsMdSkills.js';
import devServerRules from './devServerRules.js';
import TESTING_RULES from './testingRules.js';

function agentsMd({ cliVersion, skills }) {
  return `## Lowdefy

This project contains a [Lowdefy](https://lowdefy.com) app, or several: a web app defined in YAML config files
rather than hand-written code. Pages compose **blocks** (UI components), **operators** (logic
like \`_if\`, \`_get\`, \`_state\`), **actions** (event handlers), and **connections/requests**
(databases and APIs).

### The dev server

${devServerRules({ cliVersion })}

### Looking up types, schemas, and docs

The dev server serves documentation for every block, operator, action, connection, and request type
installed in this project (including local plugins).

**Never guess type names or properties.** Before writing or editing Lowdefy config:

1. List available types: call \`lowdefy_list_types\` — this includes this project's local plugins.
2. Get the exact schema: call \`lowdefy_get_schema\`.
3. See real usage: call \`lowdefy_get_examples\`.
4. Read concept docs or search: call \`lowdefy_get_doc\` or \`lowdefy_search_docs\`.

### Payloads are user input

A request or endpoint runs with whatever payload its caller sends, whatever the page would build. Every
value read with \`_payload\` is user input:

- Declare a \`payloadSchema\` on every request and endpoint that reads \`_payload\`, typing each key it
  reads: \`type: string\` for an id, an \`enum\` for a status or a field name, \`additionalProperties: false\`
  with the allowed fields listed for an object used as a filter. A \`_url_query\` value can be an object.
- In a MongoDB aggregation expression (\`$addFields\`, \`$set\`, \`$project\`, \`$group\`, \`$expr\`,
  \`$lookup.let\`, an update pipeline) wrap a payload value in \`$literal\`, or type it as a non-string,
  give it a \`pattern\` or list its values in an \`enum\`: a \`"$field"\` string there reads that field.
- Payload keys that start with \`$\` are refused with a 400. Never add \`payloadOperators: allow\` to get past
  it. Allow named paths (\`payloadOperators: { allow: [messages] }\`) only for data the request stores and
  never queries with. Filters users build go through a server-mode \`Table\` and \`MongoDBTableQuery\`.
- Never put agent \`messages\` or model output in a \`filter\`, \`query\` or \`pipeline\`, nor a whole payload
  object unless its schema lists the fields. Raw SQL, Elasticsearch bodies and URLs built from \`_payload\`
  rely on the schema alone.
- Fix \`payload-schema\` and \`payload-expression\` build warnings rather than silencing them. See the
  \`concepts/connections-and-requests\` doc, "Payload safety".

### Icons and interactive HTML

- Icons: use a semantic name (\`icon: edit\`, \`delete\`, \`warning\`). Otherwise use a Lucide name in
  PascalCase (\`Receipt\`), found with \`lowdefy_search_icons\`. Never invent a name, and never use emoji.
  Do not write old react-icons names (\`AiOutlineUser\`). Add app-specific semantic names under
  \`theme.icons.aliases\` in lowdefy.yaml.
- In any HTML string (Html, ClickableHtml, DangerousHtml, and html properties like Tooltip titles)
  write \`<i data-icon="edit"></i>\` — never paste inline SVG. Add \`data-tooltip="Text"\` for hover
  help and \`data-popover="id"\` with a hidden \`data-popover-content="id"\` element for a popover.
- For clicks inside HTML use ClickableHtml: \`data-event="onEdit"\` fires that block event, with the
  element's other \`data-*\` attributes as the event object, when the block lists it in
  \`properties.dataEvents\` (unlisted events do nothing). Escape data in HTML built from requests or
  users: \`_nunjucks\` escapes \`{{ values }}\`; \`_string.concat\` and \`_js\` do not.
- Links in HTML: \`<a data-page-id="contacts" data-url-query="_id=42">\` — never a hard-coded
  \`href="/contacts?..."\` (it reloads the app and ignores basePath). \`data-new-tab\` instead of
  \`target="_blank"\` (sanitising strips \`target\`).
- Statuses in HTML: \`<span data-tag="success">Approved</span>\` or \`<span data-status="warning">…</span>\`
  — never inline-styled pills or hex status colours.
- Dates, numbers, people and copyable values in HTML: \`<time datetime="{{ iso }}" data-time="relative">\`
  (or \`date\`, \`datetime\`, \`time\`), \`data-format="currency" data-currency="USD"\` (or \`number\`,
  \`percent\`, \`compact\`, \`bytes\`) on the raw number, \`data-avatar="{{ name }}"\` (never an avatar image
  service), and \`data-copy\` for a copy button.
- \`data-truncate="2"\` clamps block text (full text in a tooltip when cut off), \`data-tone="secondary"\`
  mutes text (never inline grey hex colours), and in ClickableHtml a destructive event is listed as
  \`{ name: onDelete, confirm: "Delete this row?" }\` in \`dataEvents\` so every click asks first. See the \`concepts/html-attributes\` doc.

### Testing a change

${TESTING_RULES}

${agentsMdSkills({ skills })}`;
}

export default agentsMd;
