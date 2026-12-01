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

import { getStepKey } from '@lowdefy/node-utils';
import { type } from '@lowdefy/helpers';

import BLOCK_STAND_INS from './BLOCK_STAND_INS.js';
import blurInputs from './blurInputs.js';
import checkHeadlessPressRails from './checkHeadlessPressRails.js';
import checkHeadlessRails from './checkHeadlessRails.js';
import checkFillTarget from './checkFillTarget.js';
import CLEARABLE_INPUTS from './CLEARABLE_INPUTS.js';
import clearInput from './clearInput.js';
import fillColorSelector from './fillColorSelector.js';
import fillDatePicker, { commitDatePicker, hasPendingDate } from './fillDatePicker.js';
import fillNumberInput, { checkNumberInputBlur, checkNumberInputEnter } from './fillNumberInput.js';
import findComponentValue from './findComponentValue.js';
import findAutoOpenedDropdown from './findAutoOpenedDropdown.js';
import findContentTrigger from './findContentTrigger.js';
import findTextWritingLabel from './findTextWritingLabel.js';
import INLINE_OPTION_TYPES from './INLINE_OPTION_TYPES.js';
import leaveDropdowns from './leaveDropdowns.js';
import pointerClick from './pointerClick.js';
import pressEscape from './pressEscape.js';
import readStandInState from './readStandInState.js';
import runHeadlessCall from './runHeadlessCall.js';
import runHeadlessExpect from './runHeadlessExpect.js';
import runHeadlessWebhook from './runHeadlessWebhook.js';
import { clickText, expectText, isTextTarget } from './runTextTarget.js';
import standInMissing from './standInMissing.js';
import waitForNextTask from './waitForNextTask.js';
import waitForRequestCall from './waitForRequestCall.js';
import waitForShownBlock from './waitForShownBlock.js';

const STEP_RUNNER_KEYS = ['fill', 'select', 'press', 'wait'];
const INTERACTION_KEYS = ['click', 'open', 'fill', 'select', 'clear', 'press'];

function readGoto(goto) {
  return type.isString(goto) ? { pageId: goto } : goto;
}

// A target only a block's stand-in resolves: a grid row by key, or a control the block draws.
function isStandInTarget(target) {
  return (
    type.isObject(target) && (Object.hasOwn(target, 'rowKey') || Object.hasOwn(target, 'control'))
  );
}

const INPUT_FOCUS_KEYS = ['fill', 'select'];
const POINTER_KEYS = ['click', 'open'];

function readTargetBlockId(target) {
  return type.isString(target) ? target : target.blockId;
}

// Whether a clear step leaves the focus in the input it clears (CLEARABLE_INPUTS' focusesInput):
// every clear button but the range picker's focuses its input. A block whose clear the run does
// not model is left to the browser, so its focus is not read.
function clearFocusesInput({ actor, step }) {
  const block = actor.page.context._internal.RootSlots.map[readTargetBlockId(step.clear)];
  return CLEARABLE_INPUTS[block?.type]?.focusesInput !== false;
}

// Whether an open step only hovers its block, as the browser runner's openDropdown does for a
// dropdown that opens on hover (a DropdownMenu unless its trigger says otherwise): the pointer
// moves and the focus stays where it was.
function opensOnHover({ actor, target }) {
  if (!type.isString(target) && !type.isUndefined(target.rowKey ?? target.row ?? target.column)) {
    return false;
  }
  const block = actor.page.context._internal.RootSlots.map[target.blockId ?? target];
  if (type.isNone(block)) {
    return false;
  }
  const trigger =
    block.eval.properties?.trigger ?? (block.type === 'DropdownMenu' ? 'hover' : 'click');
  return trigger === 'hover';
}

// The input a step moves the focus off, or null: the one filled last, while it has the focus
// (page.inputFocused), when the step clicks another block, opens a dropdown by clicking it, or
// fills, selects or clears another block. Its blur flushes a NumberInput's text
// (checkNumberInputBlur) and submits the date a fill left pending in a date picker
// (commitDatePicker). A journey with no page (calls alone) has no focus.
function readBlurredInput({ actor, key, step }) {
  if (actor.page?.inputFocused !== true) {
    return null;
  }
  const block = actor.page.context._internal.RootSlots.map[actor.stepRunner.lastInputBlockId()];
  if (type.isNone(block)) {
    return null;
  }
  if (key === 'clear' && !clearFocusesInput({ actor, step })) {
    return null;
  }
  if (INPUT_FOCUS_KEYS.includes(key) || key === 'click' || key === 'clear') {
    return readTargetBlockId(step[key]) === block.blockId ? null : block;
  }
  if (key === 'open' && !opensOnHover({ actor, target: step.open })) {
    return block;
  }
  return null;
}

// Where the focus and the pointer are, for a press of Escape (pressEscape): a fill or select puts
// the focus in the input it acts on; a click or open moves the pointer to its block
// (page.pointerBlockId), and moves the focus off every input unless it only hovers. A clear moves
// the pointer to the input it clears, and its clear button focuses it, but a range picker's,
// which leaves the focus where it was (clearFocusesInput). A goto, back
// or `as` shows another page, whose focus starts on no input. A popup opening or closing moves
// the focus too (movePopupFocus).
function noteFocus({ actor, key, step }) {
  if (INPUT_FOCUS_KEYS.includes(key)) {
    actor.page.inputFocused = true;
  }
  if (key === 'clear') {
    actor.page.pointerBlockId = readTargetBlockId(step.clear);
    if (clearFocusesInput({ actor, step })) {
      actor.page.inputFocused = true;
    }
    return;
  }
  if (!POINTER_KEYS.includes(key)) {
    return;
  }
  const target = step[key];
  actor.page.pointerBlockId = readTargetBlockId(target);
  if (key === 'click' || !opensOnHover({ actor, target })) {
    actor.page.inputFocused = false;
  }
}

// Runs a part of the block's stand-in (BLOCK_STAND_INS) with what it keeps for the block, after
// the other open dropdowns hear the pointer leave them, then lets the page settle. A block whose
// type has no such part leaves the step to the browser, naming the block and its type.
async function runStandIn({ actor, block, part, what, ...args }) {
  const standIn = BLOCK_STAND_INS[block.type];
  if (!type.isFunction(standIn?.[part])) {
    actor.browserOnly.push(standInMissing({ block, what }));
    return;
  }
  await leaveDropdowns({ actor, except: block, targetBlock: block });
  await standIn[part]({ actor, block, state: readStandInState({ actor, block }), ...args });
  await actor.settle();
}

// The blocks a plain click fires events on, checked against the rails as the browser runner checks
// them (checkStepRails): the block the click lands on (a dropdown's content control, when the
// dropdown's stand-in says where its click lands: clickLandsOn), then the dropdown whose content
// holds it (findContentTrigger), whose trigger hears the click and opens.
function railClick({ actor, landed, rails }) {
  [landed, findContentTrigger({ actor, block: landed })]
    .filter((block) => block !== null)
    .forEach((block) =>
      checkHeadlessRails({ actor, blockId: block.blockId, rails, step: 'click' })
    );
}

// A click on a block: a rowKey or control target, and a plain click a component answers itself
// (a dropdown's trigger), go to the block's stand-in. Any other click fires the block's onClick
// through the step runner, as a pointer click (pointerClick: a block in a DropdownMenu's content
// clicks its trigger too); a block with none is left to the browser, where the click lands on a
// control inside it. On a data-set journey the click is checked against the rails before it acts,
// a dropdown's stand-in opening it included (railClick); a rowKey or control target's block is the
// target's own.
async function runBlockClick({ actor, rails, step, stepTimeout }) {
  const target = step.click;
  const block = await waitForShownBlock({ actor, target, timeout: stepTimeout });
  if (isStandInTarget(target)) {
    checkHeadlessRails({ actor, blockId: block.blockId, rails, step: 'click' });
    await runStandIn({
      actor,
      block,
      part: 'click',
      target,
      what: `a click on a ${Object.hasOwn(target, 'control') ? 'control' : 'rowKey'} target`,
    });
    return;
  }
  if (BLOCK_STAND_INS[block.type]?.answersBlockClick?.({ block }) === true) {
    const landed = BLOCK_STAND_INS[block.type].clickLandsOn?.({ actor, block }) ?? block;
    railClick({ actor, landed, rails });
    await runStandIn({ actor, block, part: 'clickBlock', what: 'a click on the block' });
    return;
  }
  if (!Object.hasOwn(block.Events.events, 'onClick')) {
    actor.browserOnly.push(
      `Block "${block.blockId}" has no onClick: in a browser a click on it lands on a control inside it.`
    );
    return;
  }
  railClick({ actor, landed: block, rails });
  await pointerClick({ actor, block, click: () => actor.stepRunner.run({ step }) });
  await actor.settle();
}

// expect.visible or expect.hidden by text or containing reads the ClickableHtml blocks the page
// shows (expectText). One on a grid row by key, or on a control a block draws (a ClickableHtml
// element), goes to the block's stand-in. A block that is not on the page has no
// rows or controls: the check reads it as runHeadlessExpect does. Resolves true when the check is
// done.
async function runStandInExpect({ actor, step, stepTimeout }) {
  const kind = getStepKey(step.expect);
  const target = step.expect[kind];
  if (!['visible', 'hidden'].includes(kind)) {
    return false;
  }
  if (isTextTarget(target)) {
    await expectText({ actor, kind, target, timeout: stepTimeout });
    return true;
  }
  if (!isStandInTarget(target)) {
    return false;
  }
  const block = actor.page?.context._internal.RootSlots.map[target.blockId];
  if (type.isNone(block)) {
    return false;
  }
  const standIn = BLOCK_STAND_INS[block.type];
  if (!type.isFunction(standIn?.expect)) {
    actor.browserOnly.push(
      standInMissing({
        block,
        what: `expect.${kind} on a ${Object.hasOwn(target, 'control') ? 'control' : 'rowKey'}`,
      })
    );
    return true;
  }
  await standIn.expect({
    actor,
    block,
    kind,
    state: readStandInState({ actor, block }),
    target,
    timeout: stepTimeout,
  });
  return true;
}

// Runs one journey step headless on the current actor (actors.current()): block steps through
// client-core's step runner, then the page settles, a navigation it started included; goto is a
// full page load, back goes back one page, as switches person (opening the journey's first page
// for one met for the first time); call and request go to the server directly, as the step's
// `as` or the current actor, and a webhook as its sender posts it, and resolve the answer the
// expect steps after them read; expect
// checks the engine, the answer or the data (runHeadlessExpect). Resolves the answer of a call,
// request or webhook, and undefined for any other step.
//
// A click, expect.visible or expect.hidden by text or containing looks for what it names in the
// ClickableHtml blocks the page shows, and leaves the step to the browser when none shows it or
// another block may (runTextTarget).
//
// Before a block step acts, its block must be shown, as the browser waits for a visible target. A
// click on a rowKey or control target, an open, a plain click a component answers itself (a
// dropdown's trigger) and expect.visible or hidden on a rowKey or control go to the block's
// stand-in (BLOCK_STAND_INS); a block with no stand-in for the step marks the journey browser-only
// (actor.browserOnly), naming the block and its type, as a click on a block with no onClick of its
// own does, which in a browser lands on a control inside it. A click, open or select first closes
// any other open dropdown (leaveDropdowns), and a fill the browser would not refuse blurs the input
// that had the focus (blurInputs). A fill or select on a block whose stand-in has a part for it
// goes to the stand-in (a searching selector's fill types into its search box); an Enter after such
// a fill, which the stand-in has no press for, needs the browser, and so does a fill or select the
// stand-in says it cannot model (needsBrowser: a selector with onOpenChange actions). Any other
// fill is refused where the browser's would be (checkFillTarget), and one on a block that is no
// input, which a browser types into the first text input it draws, needs the browser; a
// ColorSelector's fill clicks its picker first, as the browser's does (fillColorSelector), a
// NumberInput's reads the typed text as a number, as antd's InputNumber does (fillNumberInput), and
// a date picker's reads it as a date in the block's format (fillDatePicker). A clear clicks the
// block's clear (x) button (clearInput), refused when the block shows none, as the browser's is.
// While the page renders a block that opened its own dropdown and has onOpenChange actions, every
// click, open, fill, select, clear or press needs the browser (findAutoOpenedDropdown).
// wait.request waits for a call made since the last interaction: `since` is the actor's call
// count when that window opened. A press of Escape closes the overlay that opened last, or the open
// dropdown of the searching selector that has the focus (pressEscape), which needs to know where
// the focus is (noteFocus).
//
// On a data-set journey (rails: the run's createDataSetRails, else null), a click, open, fill,
// select, clear or press is checked against the rails on the block it acts on before it acts, as
// the browser runner checks it (checkHeadlessRails): a press on the input it presses Enter in, the
// one filled last, the blocks around it and the blocks whose shortcut Enter fires
// (checkHeadlessPressRails).
async function runHeadlessStep({ actors, answer, host, rails, since, step, stepTimeout }) {
  const key = getStepKey(step);
  const actor = actors.current();
  if (INTERACTION_KEYS.includes(key)) {
    const autoOpened = findAutoOpenedDropdown({ actor });
    if (!type.isUndefined(autoOpened)) {
      actor.browserOnly.push(autoOpened);
      return undefined;
    }
  }
  const blurred = readBlurredInput({ actor, key, step });
  if (blurred?.type === 'NumberInput') {
    const flushed = checkNumberInputBlur({ actor, block: blurred });
    if (!type.isUndefined(flushed)) {
      actor.browserOnly.push(flushed);
      return undefined;
    }
  }
  if (blurred !== null && hasPendingDate({ actor, block: blurred })) {
    commitDatePicker({ actor, block: blurred });
    await actor.settle();
  }
  noteFocus({ actor, key, step });
  if (key === 'press' && step.press === 'Escape') {
    await pressEscape({ actor, rails });
    return undefined;
  }
  if (key === 'click' && isTextTarget(step.click)) {
    await clickText({ actor, rails, step, stepTimeout });
    return undefined;
  }
  if (key === 'click') {
    await runBlockClick({ actor, rails, step, stepTimeout });
    return undefined;
  }
  if (key === 'open') {
    const block = await waitForShownBlock({ actor, target: step.open, timeout: stepTimeout });
    checkHeadlessRails({ actor, blockId: block.blockId, rails, step: 'open' });
    await runStandIn({ actor, block, part: 'open', what: 'open' });
    return undefined;
  }
  if (key === 'fill') {
    const block = await waitForShownBlock({ actor, target: step.fill, timeout: stepTimeout });
    checkHeadlessRails({ actor, blockId: block.blockId, rails, step: 'fill' });
    const standIn = BLOCK_STAND_INS[block.type];
    if (type.isFunction(standIn?.fill)) {
      standIn.checkFill({ block });
      const needsBrowser = standIn.needsBrowser?.({ block });
      if (!type.isUndefined(needsBrowser)) {
        actor.browserOnly.push(needsBrowser);
        return undefined;
      }
      await blurInputs({ actor, except: block });
      await standIn.fill({
        actor,
        block,
        state: readStandInState({ actor, block }),
        value: step.fill.value,
      });
      await actor.settle();
      return undefined;
    }
    const notInput = checkFillTarget({ block, value: step.fill.value });
    if (!type.isUndefined(notInput)) {
      actor.browserOnly.push(notInput);
      return undefined;
    }
    await blurInputs({ actor, except: block });
    if (block.type === 'ColorSelector') {
      await fillColorSelector({ actor, block, step });
      return undefined;
    }
    if (block.type === 'NumberInput') {
      await fillNumberInput({ actor, block, step });
      return undefined;
    }
    if (block.meta?.valueType === 'date') {
      await fillDatePicker({ actor, block, step });
      return undefined;
    }
  }
  if (key === 'clear') {
    const block = await waitForShownBlock({ actor, target: step.clear, timeout: stepTimeout });
    checkHeadlessRails({ actor, blockId: block.blockId, rails, step: 'clear' });
    await clearInput({ actor, block });
    return undefined;
  }
  if (key === 'select') {
    const block = await waitForShownBlock({ actor, target: step.select, timeout: stepTimeout });
    checkHeadlessRails({ actor, blockId: block.blockId, rails, step: 'select' });
    const textWritten = await findTextWritingLabel({ actor, block });
    if (textWritten !== null) {
      actor.browserOnly.push(textWritten);
      return undefined;
    }
    const needsBrowser = BLOCK_STAND_INS[block.type]?.needsBrowser?.({ block });
    if (!type.isUndefined(needsBrowser)) {
      actor.browserOnly.push(needsBrowser);
      return undefined;
    }
    await leaveDropdowns({ actor, except: block, targetBlock: block });
    // A browser's select on a dropdown clicks the block open before it picks the option, so a
    // selector that click closed clears its search (a task later) before the pick's onChange. An
    // inline option is one click, whose onChange starts first, as after any other click.
    if (!INLINE_OPTION_TYPES.has(block.type)) {
      await waitForNextTask();
    }
    const standIn = BLOCK_STAND_INS[block.type];
    if (type.isFunction(standIn?.select)) {
      await standIn.select({ actor, block, state: readStandInState({ actor, block }), step });
      await actor.settle();
      return undefined;
    }
  }
  // Any other press is Enter in the input the step runner filled last (classifyJourney leaves
  // every key but Enter and Escape to the browser). It is checked as the browser checks a press
  // (checkHeadlessPressRails). With no input filled, or one no longer on the page, the step runner
  // refuses the press itself, saying why.
  if (key === 'press') {
    const focused = actor.page.context._internal.RootSlots.map[actor.stepRunner.lastInputBlockId()];
    if (!type.isNone(focused)) {
      checkHeadlessPressRails({ actor, focused, key: step.press, rails });
      if (focused.type === 'NumberInput') {
        const flushed = checkNumberInputEnter({ actor, block: focused });
        if (!type.isUndefined(flushed)) {
          actor.browserOnly.push(flushed);
          return undefined;
        }
      }
      // Enter in a date picker submits the date a fill left pending, before onPressEnter.
      if (hasPendingDate({ actor, block: focused })) {
        commitDatePicker({ actor, block: focused });
        await actor.settle();
      }
      const standIn = BLOCK_STAND_INS[focused.type];
      if (type.isFunction(standIn?.fill) && !type.isFunction(standIn.press)) {
        actor.browserOnly.push(standInMissing({ block: focused, what: 'press "Enter"' }));
        return undefined;
      }
    }
  }
  if (key === 'wait' && type.isString(step.wait.state)) {
    const componentValue = findComponentValue({ actor, path: step.wait.state });
    if (!type.isUndefined(componentValue)) {
      actor.browserOnly.push(componentValue);
      return undefined;
    }
  }
  if (key === 'wait' && type.isString(step.wait.request)) {
    await waitForRequestCall({
      actor,
      requestId: step.wait.request,
      since: since.get(actor) ?? 0,
      timeout: stepTimeout,
    });
    return undefined;
  }
  if (STEP_RUNNER_KEYS.includes(key)) {
    await actor.stepRunner.run({ step });
    await actor.settle();
    return;
  }
  switch (key) {
    case 'goto':
      await actor.load(readGoto(step.goto));
      await actor.settle();
      return;
    case 'back':
      await actor.back();
      await actor.settle();
      return;
    case 'as':
      await actors.switchTo(step.as);
      await actors.current().settle();
      return;
    case 'expect':
      if (await runStandInExpect({ actor, step, stepTimeout })) {
        return;
      }
      await runHeadlessExpect({ actor, answer, host, step, timeout: stepTimeout });
      return;
    case 'call':
    case 'request':
      return runHeadlessCall({ actors, host, step });
    case 'webhook':
      return runHeadlessWebhook({ actors, host, step });
    default:
      // The grammar admits nothing else; a step it gains is not passed unchecked.
      throw new Error(`The headless journey runner has no step "${key}".`);
  }
}

export default runHeadlessStep;
