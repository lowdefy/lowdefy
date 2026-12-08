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

import CLEARABLE_INPUTS from './CLEARABLE_INPUTS.js';
import describeNoClearButton from './describeNoClearButton.js';
import { dropPendingDate, hasPendingDate } from './fillDatePicker.js';
import HeadlessStepError from './HeadlessStepError.js';
import leaveDropdowns from './leaveDropdowns.js';
import fireEvent from './standIns/fireEvent.js';

const BROWSER = 'the step runs in a browser';

const SELECTOR_TYPES = new Set([
  'MultipleSelector',
  'Selector',
  'TreeMultipleSelector',
  'TreeSelector',
]);

// Whether the block holds what its clear button clears: a value that is not empty, or a date a
// fill left pending in a picker, which the picker's input shows.
function holdsValue({ actor, block }) {
  if (hasPendingDate({ actor, block })) {
    return true;
  }
  return hasStoredValue({ block });
}

function hasStoredValue({ block }) {
  const { value } = block;
  if (type.isArray(value)) {
    return value.some((item) => !type.isNone(item));
  }
  if (type.isString(value)) {
    return value !== '';
  }
  return !type.isNone(value);
}

// Why the clear needs a browser, or undefined. A DateRangeSelector with one date disabled clears
// only the other. A selector whose dropdown is open or holds search text clears the search too.
function checkClearInBrowser({ actor, block }) {
  const properties = block.eval.properties ?? {};
  if (block.type === 'DateRangeSelector' && type.isArray(properties.disabled)) {
    return `Block "${block.blockId}" (DateRangeSelector) has one of its dates disabled, whose clear button a headless run does not model: ${BROWSER}.`;
  }
  if (!SELECTOR_TYPES.has(block.type)) {
    return undefined;
  }
  const state = actor.page.standIns.get(block.id)?.state;
  const searching = type.isString(state?.searchValue) && state.searchValue !== '';
  if (state?.open === true || searching) {
    return `Block "${block.blockId}" (${block.type}) has its dropdown open or holds search text, which its clear button also changes and a headless run does not model: ${BROWSER}.`;
  }
  return undefined;
}

// Whether the block shows its clear button: allowClear is on, it is enabled and it holds a value.
function showsClearButton({ actor, block, clearable }) {
  const properties = block.eval.properties ?? {};
  const allowClear = clearable.allowClearByDefault
    ? properties.allowClear !== false
    : properties.allowClear === true;
  if (!allowClear || properties.disabled === true) {
    return false;
  }
  return holdsValue({ actor, block });
}

// A clear step: a click on the block's clear (x) button, as a person clears an input. The block
// shows the button only while allowClear is on, it holds a value and it is enabled, and the step
// fails otherwise, in the browser runner's words (describeNoClearButton). The click closes the
// other open dropdowns (leaveDropdowns) and drops a date a fill left pending in a picker, which
// the picker's own clear resets. The block then stores what its onChange stores for the cleared
// component and fires onChange { value } (only when it held a value of its own: a picker holding
// only a typed date changes nothing), and onClear, in the order the component fires them. The
// events are fired without waiting on them, and the page then settles. The clear leaves the focus
// in the input, as each component but the DateRangeSelector focuses it (focusesInput). A block
// whose clear the run does not model needs the browser.
async function clearInput({ actor, block }) {
  const clearable = CLEARABLE_INPUTS[block.type];
  if (type.isUndefined(clearable)) {
    actor.browserOnly.push(
      `Block "${block.blockId}" (${block.type}) has no clear button a headless run models (${Object.keys(
        CLEARABLE_INPUTS
      ).join(', ')}): ${BROWSER}.`
    );
    return;
  }
  const browserOnly = checkClearInBrowser({ actor, block });
  if (!type.isUndefined(browserOnly)) {
    actor.browserOnly.push(browserOnly);
    return;
  }
  if (!showsClearButton({ actor, block, clearable })) {
    const { message, expected, actual } = describeNoClearButton({
      blockId: block.blockId,
      blockType: block.type,
    });
    throw new HeadlessStepError(message, { actual, expected });
  }
  await leaveDropdowns({ actor, except: block, targetBlock: block });
  const changes = hasStoredValue({ block });
  dropPendingDate({ actor, block });
  if (clearable.onClearFirst) {
    fireEvent({ actor, block, name: 'onClear' });
  }
  if (changes) {
    const value = clearable.clearedValue();
    block.setValue(value);
    fireEvent({ actor, block, name: 'onChange', event: { value } });
  }
  if (!clearable.onClearFirst) {
    fireEvent({ actor, block, name: 'onClear' });
  }
  if (clearable.focusesInput) {
    actor.stepRunner.setLastInputBlockId(block.blockId);
  }
  await actor.settle();
}

export default clearInput;
