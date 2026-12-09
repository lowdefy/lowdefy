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

import normaliseBlockId from '../journeyGrammar/normaliseBlockId.js';
import findExternalBlocks from './findExternalBlocks.js';
import RAILED_STEPS from './railedSteps.js';

// A list item's block (`rows.2.delete`) is listed by its template id
// (`rows.$.delete`).
function findListed({ blocks, blockId }) {
  const normalised = normaliseBlockId(blockId);
  const listed = Object.keys(blocks).find((id) => normaliseBlockId(id) === normalised);
  return type.isUndefined(listed) ? undefined : blocks[listed];
}

// What the connection's type declares, as the author would fix it.
function describeDeclaration({ type: connectionType, dataSet }) {
  if (type.isNone(connectionType)) return 'no connection artifact';
  if (type.isNone(dataSet)) return `${connectionType}, no dataSet declaration`;
  if (!type.isString(dataSet)) return `${connectionType}, dataSet: ${JSON.stringify(dataSet)}`;
  return `${connectionType}, dataSet: ${dataSet}`;
}

function describeReason({ dataSet }) {
  if (dataSet === 'external') return 'which reaches a real service';
  return 'which a data set cannot redirect';
}

function describeConnection(connection) {
  return `"${connection.connectionId}" (${describeDeclaration(connection)})`;
}

// The static rail of a data-set journey run: a step that acts on a block (a click, an open, a
// fill, a select or a press, see railedSteps) whose events reach a connection whose type declares
// meta.dataSet 'external', declares nothing, or has no artifact would reach a real service or be
// refused by the gate. Declarations are read from connections, the plugin connection map the
// gate reads, and the build through readArtifact(name), a build artifact by its path in the build
// ("pages/home.json"), deserialized, or null when the build has none. Both journey runners check
// a step against it before it acts: the browser's (checkStepRails in @lowdefy/server-dev) and the
// headless one (@lowdefy/journey-headless). refusal({ pageId, blockId, step }) says why such a
// step is refused, in that step's words, or null when the block may be acted on. Each page's list
// is read from the build once per run. (Auth-engine actions are a runtime rail: see
// checkAuthActionsRan in @lowdefy/server-dev.)
function createDataSetRails({ readArtifact, connections }) {
  const pages = new Map();
  function readPage(pageId) {
    if (!pages.has(pageId)) {
      pages.set(pageId, findExternalBlocks({ readArtifact, pageId, connections }).blocks);
    }
    return pages.get(pageId);
  }
  function refusal({ pageId, blockId, step }) {
    const words = RAILED_STEPS[step];
    const refused = findListed({ blocks: readPage(pageId), blockId });
    if (!type.isUndefined(refused)) {
      const reasons = refused
        .map(
          (connection) =>
            `connection ${describeConnection(connection)}, ${describeReason(connection)}`
        )
        .join(', and ');
      const named = refused.map(describeConnection).join(', ');
      return {
        message: `Block "${blockId}" reaches ${reasons}, so a data-set journey cannot ${words.act}.`,
        actual: `${words.step} that reaches connection ${named}`,
      };
    }
    return null;
  }
  return { refusal };
}

export default createDataSetRails;
