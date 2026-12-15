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

import { get, journeyTargetSelectors, type } from '@lowdefy/helpers';
import {
  getBlock,
  getRequestState,
  getShortcutModifier,
  getState,
} from '@lowdefy/e2e-utils/runtime';
import {
  describeNoClearButton,
  expectAnswerError,
  expectAnswerStatus,
  expectDb,
  expectSunk,
  findUnfiredFailGate,
  HeadlessStepError,
} from '@lowdefy/journey-headless';
import {
  ANSWER_STEP_KEYS,
  getStepKey,
  INTERACTION_STEP_KEYS,
  RAILED_STEPS,
} from '@lowdefy/node-utils';
import { findSessionDocuments } from '@lowdefy/test-utils/dataSets';

import checkAuthActionsRan from './rails/checkAuthActionsRan.js';
import checkPressRails from './rails/checkPressRails.js';
import checkStepRails from './rails/checkStepRails.js';
import checkStepReferences from './checkStepReferences.js';
import createLeftOriginError from './createLeftOriginError.js';
import { buildPageUrl } from './getBrowser.js';
import hasNoEffect from './observe/hasNoEffect.js';
import isDeepEqual from './isDeepEqual.js';
import isPageReady from './isPageReady.js';
import JourneyStepError from './JourneyStepError.js';
import nextJourneySequence from './nextJourneySequence.js';
import openJourneyEmail from './openJourneyEmail.js';
import readJourneyEmailMatch from './readJourneyEmailMatch.js';
import readPagePath from './readPagePath.js';
import runJourneyCall from './runJourneyCall.js';
import runJourneyWebhook from './runJourneyWebhook.js';
import shownTextSelector from './shownTextSelector.js';

// Playwright colours its call log with ANSI escapes; the result is read by an
// agent as JSON, where they are noise.
function cleanMessage(error) {
  // eslint-disable-next-line no-control-regex
  return error.message.replace(/\u001b\[[0-9;]*m/g, '');
}

// Wraps a Playwright interaction so a locator that never became actionable
// (missing block, hidden, disabled, detached) reads as "expected the block
// to be actionable, actual: <Playwright's message>" instead of a bare error.
async function actOnTarget({ target, action }) {
  try {
    await action();
  } catch (error) {
    if (error instanceof JourneyStepError) {
      throw error;
    }
    const actual = cleanMessage(error);
    const description = describeTarget(target);
    throw new JourneyStepError(`${capitalise(description)} was not actionable: ${actual}`, {
      expected: `${description} to be actionable`,
      actual,
    });
  }
}

function capitalise(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// The #bl-<id> wrapper spans the full row while the control inside it (an
// antd button, a link, a checkbox) is usually narrower, so a click at the
// wrapper's centre can land beside the control. The block's own e2e helpers
// target the inner control for the same reason; a block with no interactive
// descendant (a Box with its own onClick) is clicked directly.
//
// A radio or checkbox inside a <label> is reached through the label: the label
// carries the option's text and is what a person clicks, while the input may
// have no size at all (antd Segmented hides it at zero width and height), so
// Playwright would never find it visible. The selectors live in
// @lowdefy/helpers, where the engine's describe functions read them too.
const {
  checkboxOption: CHECKBOX_OPTION,
  controlSelector,
  dropdownOption: DROPDOWN_OPTION,
  dropdownTrigger: DROPDOWN_TRIGGER,
  gridSelector,
  interactiveControl: INTERACTIVE_CONTROL,
  isGeneratedRowKey,
  layers: LAYERS,
  radioOption: RADIO_OPTION,
} = journeyTargetSelectors;

// An element antd is animating out: still visible, but no longer what a person acts on. antd's
// motion (rc-motion) gives it the class `ant-<motion>-leave` until it is hidden, for the motions
// antd 6 uses: Modal and ConfirmModal (zoom, their mask fade), Drawer (panel motions), dropdown,
// select, cascader and picker popups (slides), ColorPicker's popover and a vertical Menu's
// submenu popup (zoom-big), and an inline Menu's submenu (motion-collapse). Only whole class
// names match, so a block id or class with "leave" in it (the portal class
// `ldf-portal-leave_modal`, `annual-leave`) does not count as leaving.
const LEAVING_MOTIONS = [
  'zoom',
  'zoom-big',
  'fade',
  'slide-up',
  'slide-down',
  'slide-left',
  'slide-right',
  'drawer-panel-motion-left',
  'drawer-panel-motion-right',
  'drawer-panel-motion-top',
  'drawer-panel-motion-bottom',
  'motion-collapse',
];
const LEAVING = LEAVING_MOTIONS.map((motion) => `.ant-${motion}-leave`).join(', ');
const INSIDE_LEAVING = LEAVING_MOTIONS.map((motion) => `.ant-${motion}-leave *`).join(', ');
// An element antd is animating in or out, by the same motions: rc-motion gives it
// `ant-<motion>-appear` or `-enter` while it shows, and `-leave` while it hides.
const MOVING = LEAVING_MOTIONS.flatMap((motion) =>
  ['appear', 'enter', 'leave'].map((phase) => `.ant-${motion}-${phase}`)
).join(', ');

// The cell a row-key target with no column or control clicks: the row's first cell. AG Grid draws
// cells out of display order (ensureDomOrder is off), so it is the cell AG Grid and Table number
// first, not the first cell element.
const FIRST_CELL = '[aria-colindex="1"]';

// A lazy block (createLazyBlock in @lowdefy/block-utils) shows its wrapper and
// a fallback before its implementation, and counts itself in
// window.__lowdefyLazyLoads from mount until the implementation has rendered.
// A table that has loaded may still hold its loading skeleton for a minimum
// time (useSkeletonTiming in @lowdefy/blocks-antd), counted in
// window.__lowdefySkeletonHolds; a pointer press ends the hold, so a click
// started on the skeleton lands on rows that are no longer there. Waits for
// both counts to reach 0, as isPageReady does, so a block's controls are
// counted once they exist; with neither on screen it passes at once.
async function waitForLoadingBlocks({ page, timeout }) {
  try {
    await page.waitForFunction(
      () => (window.__lowdefyLazyLoads ?? 0) === 0 && (window.__lowdefySkeletonHolds ?? 0) === 0,
      undefined,
      { timeout }
    );
  } catch (error) {
    throw new JourneyStepError(`A block was still loading after ${timeout} ms.`, {
      expected:
        'every lazy block on the page to have loaded and every loading skeleton to have cleared',
      actual: cleanMessage(error),
    });
  }
}

// Waits for the block (or its control) to show, and for a lazy block's
// implementation, before counting, so a block that renders a moment after the
// step starts is clicked through its control, not at its wrapper's centre or
// on its fallback. A block that never shows fails the wait.
async function resolveClickTarget({ scope, timeout }) {
  const control = scope.locator(INTERACTIVE_CONTROL).first();
  await control.or(scope).first().waitFor({ state: 'visible', timeout });
  await waitForLoadingBlocks({ page: scope.page(), timeout });
  if ((await control.count()) > 0) {
    return control;
  }
  return scope;
}

// Exact match on a control's or option's text: a regex anchored at both ends,
// so "Cat" does not pick "Category".
function exactText(value) {
  return new RegExp(`^\\s*${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

// A step's target is a blockId string or an object narrowing the search (see
// validateJourneySteps). The string form is the object form with only blockId.
function normaliseTarget(target) {
  if (type.isString(target)) {
    return { blockId: target };
  }
  return target;
}

// The block, row and column a target is narrowed to, as describeTarget reads them.
function describeScopeParts(target) {
  const parts = [];
  if (!type.isUndefined(target.blockId)) {
    parts.push(`block "${target.blockId}"`);
  }
  if (!type.isUndefined(target.row)) {
    parts.push(`row ${target.row}`);
  }
  if (!type.isUndefined(target.rowKey)) {
    parts.push(`row key "${target.rowKey}"`);
  }
  if (!type.isUndefined(target.column)) {
    parts.push(`column "${target.column}"`);
  }
  return parts;
}

// Reads back the way an author thinks of it — `block "grid" row 1 control
// "Edit"` — for the expected/actual pair of a failed step.
function describeTarget(target) {
  const parts = describeScopeParts(target);
  if (!type.isUndefined(target.text)) {
    parts.push(`control "${target.text}"`);
  }
  if (!type.isUndefined(target.control)) {
    parts.push(`control key "${target.control}"`);
  }
  if (!type.isUndefined(target.containing)) {
    parts.push(`text containing "${target.containing}"`);
  }
  if (!type.isUndefined(target.nth)) {
    parts.push(`nth ${target.nth}`);
  }
  return parts.join(' ');
}

// The element the target's scope keys name: the block wrapper, narrowed to a
// grid row (the row as displayed: ag-grid's `.ag-row[row-index]`, rendered once
// per pinned/centre column container before AG Grid 36, or a Table's
// `.lf-table-row[data-row-index]`; or the row by its key: ag-grid's
// `.ag-row[row-id]`, a Table's `.lf-table-row[data-row-key]`)
// and to a cell (ag-grid's `.ag-cell[col-id]` or a Table's
// `.lf-table-gridcell[data-col-key]`: the column's field, colId or key). Undefined for a page-wide `text` target,
// which has no scope narrower than the page.
function resolveScope({ page, target }) {
  if (type.isUndefined(target.blockId)) {
    return undefined;
  }
  let scope = getBlock(page, target.blockId);
  if (!type.isUndefined(target.row)) {
    scope = scope.locator(gridSelector({ kind: 'row', value: target.row }));
  }
  if (!type.isUndefined(target.rowKey)) {
    scope = scope.locator(gridSelector({ kind: 'rowKey', value: target.rowKey }));
  }
  if (!type.isUndefined(target.column)) {
    scope = scope.locator(gridSelector({ kind: 'cell', value: target.column }));
  }
  return scope;
}

// The scope a `text` or `containing` target searches. A Modal or Drawer renders its content and
// footer in a portal outside its #bl- wrapper, marked with a class naming the block, so a target
// scoped to the block alone (no row or column) searches the wrapper and that portal's root.
function resolveMatchScope({ page, target }) {
  const scope = resolveScope({ page, target });
  if (
    type.isUndefined(scope) ||
    !type.isUndefined(target.row) ||
    !type.isUndefined(target.rowKey) ||
    !type.isUndefined(target.column)
  ) {
    return scope;
  }
  return scope.or(page.locator(`.${journeyTargetSelectors.portalClass(target.blockId)}`));
}

function controlsWithText({ root, text }) {
  return root
    .locator(INTERACTIVE_CONTROL)
    .filter({ hasText: exactText(text) })
    .filter({ visible: true });
}

// LAYERS are the portal layers, front-most first. A control found by text alone is looked
// for in the front-most open layer before the page, the way a person reads a
// screen: an open dropdown menu covers a dialog, a dialog covers the page. A
// confirm dialog's "Delete" is then found over the grid's "Delete" cell
// buttons behind its mask, without the author counting buttons.
async function locatePageWideText({ page, target }) {
  for (const layer of LAYERS) {
    const open = page.locator(layer).filter({ visible: true });
    if ((await open.count()) > 0) {
      const inLayer = controlsWithText({ root: open.last(), text: target.text });
      if ((await inLayer.count()) > 0) {
        return { matches: inLayer, where: 'the front-most open layer' };
      }
    }
  }
  return { matches: controlsWithText({ root: page, text: target.text }), where: 'the page' };
}

function namesMatches(target) {
  return !type.isUndefined(target.text) || !type.isUndefined(target.containing);
}

// Every visible element a `text` or `containing` target matches, before `nth`
// picks one, and where they were looked for. With `containing` they are the
// innermost elements whose shown text contains the string, however the markup
// splits it (registerShownTextEngine.js), inside the scope or on the page: a
// list row a person picks by the name or address it shows, which is neither a
// block nor an interactive control. With `text` they are the interactive
// controls with exactly that text (a cell button, a confirm dialog's OK, a
// menu item) inside the scope, or in the front-most open layer of the page
// when there is no blockId — portal-rendered controls live outside every
// block.
async function locateMatches({ page, target }) {
  const scope = resolveMatchScope({ page, target });
  const where = type.isUndefined(scope) ? 'the page' : describeScopeParts(target).join(' ');
  if (!type.isUndefined(target.containing)) {
    return {
      matches: (scope ?? page)
        .locator(shownTextSelector(target.containing))
        .filter({ visible: true }),
      where,
    };
  }
  if (type.isUndefined(scope)) {
    return locatePageWideText({ page, target });
  }
  return { matches: controlsWithText({ root: scope, text: target.text }), where };
}

// The element an expectation asserts about, or an action acts on when its
// target needs no single-match check (it gives `nth`, or names no `text` or
// `containing`). A `text` or `containing` target is its nth match, the first
// when no `nth` is given: an expectation holds for any match.
// With `nth` alone it is the nth interactive control in the scope. Otherwise
// it is the scope itself, and a click resolves its inner control the way a
// plain blockId click does.
async function resolveTarget({ page, target }) {
  if (namesMatches(target)) {
    const { matches } = await locateMatches({ page, target });
    return matches.nth(target.nth ?? 0);
  }
  const scope = resolveScope({ page, target });
  if (!type.isUndefined(target.nth)) {
    return scope.locator(INTERACTIVE_CONTROL).nth(target.nth);
  }
  return scope;
}

function plural({ count, word }) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// The element an action step (click, open, fill, select) acts on. A `text` or
// `containing` target with no `nth` must name exactly one visible element:
// acting on the first of several is a guess, and a guess that happens to pass
// hides a journey that clicks the wrong row. Waits for a first match to show,
// then looks again (a dialog may have opened over the page in the meantime) and
// counts. When none shows, the wait's own error reports it.
//
// A target with `nth` also waits for a first match before it is resolved, so
// the front-most open layer is chosen (locatePageWideText) once the control is
// showing, not before a dialog the previous step opened has rendered.
//
// beforeReveal runs once, before a `control` target hovers its row or opens a
// dropdown to show the control: those act on the block too (a dropdown fires
// onOpenChange), so a click's step rails check must come first.
async function resolveActionTarget({ page, target, timeout, beforeReveal }) {
  await refuseGeneratedRowKey({ page, target });
  if (!type.isUndefined(target.control)) {
    return locateControl({ page, target, timeout, beforeReveal });
  }
  if (!type.isUndefined(target.rowKey)) {
    await waitForOneKeyedRow({ page, target, timeout });
  }
  if (!namesMatches(target)) {
    return resolveTarget({ page, target });
  }
  const first = (await locateMatches({ page, target })).matches.first();
  await first.waitFor({ state: 'visible', timeout });
  if (!type.isUndefined(target.nth)) {
    return resolveTarget({ page, target });
  }
  const { matches, where } = await locateMatches({ page, target });
  const count = await matches.count();
  if (count > 1) {
    const noun = type.isUndefined(target.text) ? 'element' : 'control';
    const named = type.isUndefined(target.text)
      ? `containing "${target.containing}"`
      : `with text "${target.text}"`;
    throw new JourneyStepError(
      `Matched ${plural({ count, word: noun })} ${named} in ${where}; add nth: 0..${
        count - 1
      }, or a blockId/row to narrow it.`,
      {
        expected: `exactly one ${noun} ${named} in ${where}`,
        actual: plural({ count, word: noun }),
      }
    );
  }
  return matches.first();
}

// A target that names a control (`text`, `nth`, `control`) or the words shown
// (`containing`) is clicked as is - a click on a list row's text reaches the
// row's own click handler, the way a person clicks the row; a target that
// names a container (block, row, cell) is clicked on the first control inside
// it, or on itself when it has none. A row named by key with no column is
// clicked on its first cell, as that cell's own target would be.
async function resolveClickLocator({ located, target, timeout }) {
  if (namesMatches(target) || !type.isUndefined(target.nth) || !type.isUndefined(target.control)) {
    return located;
  }
  if (!type.isUndefined(target.rowKey) && type.isUndefined(target.column)) {
    return resolveClickTarget({ scope: located.locator(FIRST_CELL), timeout });
  }
  return resolveClickTarget({ scope: located, timeout });
}

// A grid writes a generated key (`__row_<n>`) for a row whose data has none, and it changes
// between renders, so a step that names a row by one fails before it acts, with the grid's fix.
async function refuseGeneratedRowKey({ page, target }) {
  if (type.isUndefined(target.rowKey) || !isGeneratedRowKey(target.rowKey)) {
    return;
  }
  const { type: blockType } = (await readBlockFacts({ page, blockId: target.blockId })) ?? {};
  const grid = type.isNone(blockType)
    ? `block "${target.blockId}"`
    : `block "${target.blockId}" (${blockType})`;
  const fix =
    blockType === 'Table'
      ? 'give rows an `_id` or `id`, or set `rowKey`'
      : 'give rows an `id` or set `rowId`';
  throw new JourneyStepError(
    `Row key "${target.rowKey}" is a key ${grid} generated for a row with no key of its own, and it changes between renders: ${fix}, and name the row by that key.`,
    {
      expected: `a row key the data of ${grid} holds`,
      actual: `the generated row key "${target.rowKey}"`,
    }
  );
}

// The rows of the target's block with its row key. A row AG Grid splits across pinned containers
// holds its first cell once, so the rows with a first cell count the rows.
function keyedRows({ page, target }) {
  return getBlock(page, target.blockId)
    .locator(gridSelector({ kind: 'rowKey', value: target.rowKey }))
    .filter({ has: page.locator(FIRST_CELL) });
}

// A row key names one row: waits for it to show, and fails when several rows carry the key, as a
// `text` that matches several controls does. A key no row carries fails the wait.
async function waitForOneKeyedRow({ page, target, timeout }) {
  const rows = keyedRows({ page, target });
  await rows.first().waitFor({ state: 'visible', timeout });
  const count = await rows.count();
  if (count > 1) {
    const where = `block "${target.blockId}"`;
    throw new JourneyStepError(
      `Matched ${plural({ count, word: 'row' })} with key "${
        target.rowKey
      }" in ${where}; a row key names one row, so give each row its own key.`,
      {
        expected: `exactly one row with key "${target.rowKey}" in ${where}`,
        actual: plural({ count, word: 'row' }),
      }
    );
  }
}

// The dropdown triggers in a scope whose popup is not showing: antd marks an open trigger
// `ant-dropdown-open`, and Table's cell menu sets aria-expanded.
const CLOSED_DROPDOWN_TRIGGER = DROPDOWN_TRIGGER.split(',')
  .map((selector) => `${selector.trim()}:not(.ant-dropdown-open):not([aria-expanded="true"])`)
  .join(', ');

// The dropdown popups antd draws in document.body. A cell's menu draws its items there, so a
// control target with a column looks in the cell and in the open popups.
const DROPDOWN_POPUP = '.ant-dropdown';

// The visible elements marked with the target's block, control key and row key: page-wide (antd
// draws modal footers, confirm dialogs and dropdown popups outside the block), or in the cell
// and the open dropdown popups when a column is given. A closed popup antd leaves in the DOM is
// hidden, and one still fading out is leaving, so neither matches.
function controlMatches({ page, target }) {
  const selector = `${controlSelector({
    blockId: target.blockId,
    control: target.control,
    rowKey: target.rowKey,
  })}:not(${INSIDE_LEAVING})`;
  if (type.isUndefined(target.column)) {
    return page.locator(selector).filter({ visible: true });
  }
  return resolveScope({ page, target })
    .locator(selector)
    .or(page.locator(DROPDOWN_POPUP).locator(selector))
    .filter({ visible: true });
}

// How the block's dropdown opens: its `trigger` property (hover, click or contextMenu), else hover
// for DropdownMenu (its default) and click for any other. A block the page does not hold opens
// on click.
async function readDropdownTrigger({ page, blockId }) {
  const facts = await readBlockFacts({ page, blockId });
  if (type.isNone(facts)) return 'click';
  if (!type.isNone(facts.trigger)) return facts.trigger;
  return facts.type === 'DropdownMenu' ? 'hover' : 'click';
}

// Opens a dropdown the way a person does: a hover dropdown by hovering its trigger, a
// contextMenu dropdown by right-clicking it, any other by clicking it. Only the block's own
// trigger reads the block's `trigger`; a row's or a cell's is a cell menu, which opens on click.
async function openDropdown({ page, target, trigger, timeout }) {
  const isBlockScope =
    !type.isUndefined(target.blockId) &&
    type.isUndefined(target.row) &&
    type.isUndefined(target.rowKey) &&
    type.isUndefined(target.column);
  const opensOn = isBlockScope
    ? await readDropdownTrigger({ page, blockId: target.blockId })
    : 'click';
  if (opensOn === 'hover') {
    await trigger.hover({ timeout });
    return;
  }
  await trigger.click({ timeout, button: opensOn === 'contextMenu' ? 'right' : 'left' });
}

// A ClickableHtml element in popover content waits hidden in the block's html until a click on
// its data-popover trigger opens the popover. The trigger of the popover whose hidden content
// holds the control the selector names, or null when no popover holds it.
async function findPopoverTrigger({ page, target, selector }) {
  // A block the page does not draw (hidden) has no wrapper, and evaluate would wait for one.
  if ((await getBlock(page, target.blockId).count()) === 0) return null;
  const id = await getBlock(page, target.blockId).evaluate((wrapper, controlSelector) => {
    const content = [...wrapper.querySelectorAll('[data-popover-content]')].find(
      (element) => element.querySelector(controlSelector) !== null
    );
    return content?.getAttribute('data-popover-content') ?? null;
  }, selector);
  if (id === null) return null;
  return getBlock(page, target.blockId)
    .locator(`[data-popover="${id.replace(/["\\]/g, '\\$&')}"]`)
    .filter({ visible: true })
    .first();
}

// The one visible control a `control` target names. When none shows it reveals the control as a
// person would: it hovers the target's row (a Table's `showOn: hover` buttons mount only then),
// then opens the first closed dropdown trigger in the scope (the cell, else the row, else the
// block) and waits for its popup, or opens the ClickableHtml popover that holds it. Several visible
// matches fail with the count, as a `text` that matches several controls does; none within the
// timeout fails naming what was tried. beforeReveal (a click's step rails) runs once, before the
// first hover or open.
async function locateControl({ page, target, timeout, beforeReveal }) {
  const deadline = Date.now() + timeout;
  const description = describeTarget(target);
  const matches = controlMatches({ page, target });
  const triggers = resolveScope({ page, target })
    .locator(CLOSED_DROPDOWN_TRIGGER)
    .filter({ visible: true });
  await waitForLoadingBlocks({ page, timeout });
  let hoveredRow = type.isUndefined(target.rowKey);
  let openedOf = 0;
  let openedPopover = false;
  let revealChecked = type.isUndefined(beforeReveal);
  const checkBeforeReveal = async () => {
    if (!revealChecked) {
      revealChecked = true;
      await beforeReveal();
    }
  };
  for (;;) {
    const count = await matches.count();
    if (count === 1) {
      return matches.first();
    }
    if (count > 1) {
      throw new JourneyStepError(
        `Matched ${plural({
          count,
          word: 'visible control',
        })} for ${description}; add a rowKey (and a column) to name one.`,
        {
          expected: `exactly one visible control for ${description}`,
          actual: plural({ count, word: 'control' }),
        }
      );
    }
    const remaining = Math.max(deadline - Date.now(), 1);
    if (!hoveredRow) {
      const row = keyedRows({ page, target }).first();
      if (await row.isVisible()) {
        await checkBeforeReveal();
        await row.hover({ timeout: remaining });
        hoveredRow = true;
        continue;
      }
    }
    if (openedOf === 0 && (await triggers.count()) > 0) {
      openedOf = await triggers.count();
      await checkBeforeReveal();
      await openDropdown({ page, target, trigger: triggers.first(), timeout: remaining });
      continue;
    }
    if (!openedPopover) {
      openedPopover = true;
      const popoverTrigger = await findPopoverTrigger({
        page,
        target,
        selector: controlSelector({
          blockId: target.blockId,
          control: target.control,
          rowKey: target.rowKey,
        }),
      });
      if (popoverTrigger !== null && (await popoverTrigger.count()) > 0) {
        await checkBeforeReveal();
        await popoverTrigger.click({ timeout: remaining });
        continue;
      }
    }
    if (Date.now() >= deadline) {
      const tried =
        openedOf > 1
          ? ` The scope held ${openedOf} dropdown triggers and the first was opened; add a column to name the cell whose menu holds the control.`
          : '';
      throw new JourneyStepError(
        `No visible control for ${description} showed within ${timeout} ms.${tried}`,
        {
          expected: `a visible control for ${description}`,
          actual:
            openedOf > 0 ? 'no visible control after opening its dropdown' : 'no visible control',
        }
      );
    }
    await page.waitForTimeout(50);
  }
}

// The element a person clicks to open an input's popup: the trigger antd draws
// inside the block. Every popup input - Select, MultipleSelector, AutoComplete,
// TreeSelector, Cascader (all `.ant-select`, whose clickable box antd 6 renders
// as `.ant-select-content`), the date and time pickers (`.ant-picker`), a
// colour picker, a dropdown button - has one.
const POPUP_TRIGGER = [
  '.ant-select-content',
  '.ant-picker',
  '.ant-color-picker-trigger',
  '.ant-dropdown-trigger',
  '.ant-mentions',
].join(', ');

// The popups those triggers open. antd mounts them in a portal at the end of
// <body>, so they are looked for page-wide; the hidden class marks a popup
// that has closed but is still in the DOM.
const POPUP = [
  '.ant-select-dropdown:not(.ant-select-dropdown-hidden)',
  '.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)',
  '.ant-cascader-dropdown:not(.ant-select-dropdown-hidden)',
  '.ant-color-picker-inner',
  '.ant-dropdown:not(.ant-dropdown-hidden)',
  '.ant-mentions-dropdown:not(.ant-mentions-dropdown-hidden)',
];

// Marks the popups already showing before an `open` step clicks, so the step
// waits for a popup its own click opened: the dropdown a previous step opened
// stays visible while it fades out, and would otherwise pass for the new one.
// A popup fading out (LEAVING, on the popup or, for ColorPicker's
// `.ant-color-picker-inner`, on the popover around it) is not showing: it is
// not marked, and never counts as new, so a dropdown reopened while its popup
// fades (antd reuses the element) is found once it shows again.
const SHOWING_BEFORE = 'data-lowdefy-journey-showing-before';

const NEW_POPUP = POPUP.map(
  (selector) => `${selector}:not([${SHOWING_BEFORE}]):not(${LEAVING}):not(${INSIDE_LEAVING})`
).join(', ');

async function markShowingPopups({ page }) {
  await page
    .locator(POPUP.join(', '))
    .evaluateAll(
      (popups, { attribute, leaving }) =>
        popups
          .filter((popup) => popup.checkVisibility() && popup.closest(leaving) === null)
          .forEach((popup) => popup.setAttribute(attribute, '')),
      { attribute: SHOWING_BEFORE, leaving: LEAVING }
    );
}

// The marks come off once the step is done, so a later `open` of the same
// input finds its popup again.
async function unmarkPopups({ page }) {
  await page
    .locator(`[${SHOWING_BEFORE}]`)
    .evaluateAll(
      (popups, attribute) => popups.forEach((popup) => popup.removeAttribute(attribute)),
      SHOWING_BEFORE
    );
}

// The data-set rails of one step that acts on a block (see checkStepRails): checked once, before
// the step first acts on the page. A `control` target is checked before its hover or open
// reveals the control (its block is the target's own, so no element is needed), else on the
// element the step acts on. blockId() is the block it checked, for checkAuthActionsRan.
function createStepRails({ journey, page, target, step }) {
  let checked = false;
  let blockId = null;
  return {
    check: async (locator) => {
      if (checked) return;
      checked = true;
      blockId = await checkStepRails({ journey, page, locator, target, step });
    },
    blockId: () => blockId,
  };
}

// Opens the popup of the input the target names and waits until it shows, so
// a screenshot or a `select`-less inspection sees the options. A block with no
// popup trigger (a button) is clicked as `click` does; a block whose click
// opens nothing fails the step, since `open` promises a popup.
async function runOpen({ journey, page, step, timeout }) {
  const target = normaliseTarget(step.open);
  const rails = createStepRails({ journey, page, target, step: 'open' });
  await markShowingPopups({ page });
  try {
    await actOnTarget({
      target,
      action: async () => {
        const located = await resolveActionTarget({ page, target, timeout });
        const trigger = located.locator(POPUP_TRIGGER).first();
        // The input renders its trigger with the block (a lazy block once its
        // implementation has rendered); counted once either shows.
        await trigger.or(located).first().waitFor({ state: 'visible', timeout });
        await waitForLoadingBlocks({ page, timeout });
        // Checked before the dropdown opens: opening it fires the block's onOpenChange.
        if ((await trigger.count()) > 0) {
          await rails.check(trigger);
          await openDropdown({ page, target, trigger, timeout });
        } else {
          const locator = await resolveClickLocator({ located, target, timeout });
          await rails.check(locator);
          await locator.click({ timeout });
        }
      },
    });
    const popup = page.locator(NEW_POPUP).filter({ visible: true }).first();
    try {
      await popup.waitFor({ state: 'visible', timeout });
    } catch (error) {
      const description = describeTarget(target);
      throw new JourneyStepError(`Opening ${description} showed no dropdown or popup.`, {
        expected: `a popup to open from ${description}`,
        actual: cleanMessage(error),
      });
    }
  } finally {
    await unmarkPopups({ page });
  }
  // Popups animate in; a capture mid-animation is faded or offset.
  await page.waitForTimeout(250);
  return { blockId: rails.blockId() };
}

// `count` clicks in quick succession through one Playwright click, as a
// person's double click: the runner's settle comes after all of them, so a
// double click is never turned into a second submit after the first settled.
async function runClick({ journey, page, step, timeout }) {
  const { count = 1, ...target } = normaliseTarget(step.click);
  const rails = createStepRails({ journey, page, target, step: 'click' });
  let control = null;
  await actOnTarget({
    target,
    action: async () => {
      const located = await resolveActionTarget({
        page,
        target,
        timeout,
        beforeReveal: () => rails.check(null),
      });
      const locator = await resolveClickLocator({ located, target, timeout });
      await rails.check(locator);
      await restOnHoverDropdownItem({ page, target, locator, timeout });
      if (readsPage(target)) {
        control = await readMarkedControl({ locator });
      }
      await locator.click({ timeout, clickCount: count });
    },
  });
  return { blockId: rails.blockId(), control };
}

// Whether a click target reads the page: its text, the words shown, a pick among matches or a
// displayed row.
function readsPage(target) {
  return namesMatches(target) || !type.isUndefined(target.nth) || !type.isUndefined(target.row);
}

// The control target the element a page-reading click lands on (at its centre) carries (its control
// marks: a ClickableHtml element, a grid cell's button, a modal's ok), when it names that one
// visible element, else null. Lint L8 reads it from the journey's measured run to suggest the
// target.
async function readMarkedControl({ locator }) {
  const marked = await locator.evaluate((element, attributes) => {
    // The click lands at the element's centre, on what is drawn there: a button inside a card.
    const box = element.getBoundingClientRect();
    const hit = element.ownerDocument.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2
    );
    const clicked = hit !== null && element.contains(hit) ? hit : element;
    const node = clicked.closest(`[${attributes.blockId}][${attributes.control}]`);
    if (node === null) return null;
    const mark = (name) => {
      const value = node.getAttribute(attributes[name]);
      return value === '' ? null : value;
    };
    const target = { blockId: mark('blockId'), control: mark('control'), rowKey: mark('rowKey') };
    const selector = Object.entries(target)
      .filter(([, value]) => value !== null)
      .map(([name, value]) => `[${attributes[name]}="${value.replace(/["\\]/g, '\\$&')}"]`)
      .join('');
    const visible = [...element.ownerDocument.querySelectorAll(selector)].filter((match) =>
      match.checkVisibility()
    );
    return visible.length === 1 ? target : null;
  }, journeyTargetSelectors.controlAttributes);
  if (marked === null || type.isNone(marked.blockId) || type.isNone(marked.control)) return null;
  if (!type.isNone(marked.rowKey) && isGeneratedRowKey(marked.rowKey)) return null;
  return marked;
}

// antd's Dropdown waits mouseEnterDelay (0.15 s; the blocks do not set it) after the pointer
// enters a hover dropdown's popup, then opens the dropdown. A click on an item within that wait
// closes the dropdown before the wait ends, and the dropdown opens again, with onOpenChange, under
// a pointer that never moved. A person is never that quick, so a click on a hover dropdown's
// control first rests on it past the wait, with room for a busy page. A row's or a cell's control
// is in a cell menu, which opens on click (see openDropdown), so it is clicked at once.
const HOVER_ENTER_WAIT_MS = 300;

async function restOnHoverDropdownItem({ page, target, locator, timeout }) {
  if (
    type.isUndefined(target.control) ||
    !type.isUndefined(target.row) ||
    !type.isUndefined(target.rowKey) ||
    !type.isUndefined(target.column)
  ) {
    return;
  }
  if ((await readDropdownTrigger({ page, blockId: target.blockId })) !== 'hover') return;
  await locator.hover({ timeout });
  await page.waitForTimeout(HOVER_ENTER_WAIT_MS);
}

// The inputs a fill types into: a text input or a textarea. An input a person cannot type
// into (a file picker, a hidden input, a checkbox, a radio, a button) is skipped, so a block that
// draws one before its text box, such as AgentChat's hidden attachment picker, is typed into at
// its text box.
const UNTYPED_INPUT_TYPES = [
  'file',
  'hidden',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'image',
];
const TYPED_INPUT = UNTYPED_INPUT_TYPES.map((inputType) => `:not([type="${inputType}"])`).join('');
const FILL_INPUT = `input${TYPED_INPUT}, textarea`;

// Where a fill looks for the input. A block that renders its input in a portal (the Search
// modal) marks the portal root with the block's portal class, so a block-scoped fill also
// searches that portal. The block's own input comes first in document order, and a closed
// portal is not in the DOM, so a block with an input of its own is unaffected.
function fillScope({ page, target, located }) {
  const isBlockScope =
    !type.isUndefined(target.blockId) &&
    type.isUndefined(target.row) &&
    type.isUndefined(target.column) &&
    !namesMatches(target) &&
    type.isUndefined(target.nth);
  if (!isBlockScope) return located;
  return located.or(page.locator(`.${journeyTargetSelectors.portalClass(target.blockId)}`));
}

// A fill types `value`, or text read from an email (`fromEmail`) - the way a
// person types a one-time code from their inbox into the tab they started in.
async function runFill({ journey, page, step, timeout }) {
  const { value: literal, fromEmail, ...target } = step.fill;
  const rails = createStepRails({ journey, page, target, step: 'fill' });
  let value = literal;
  if (!type.isUndefined(fromEmail)) {
    value = await readJourneyEmailMatch({
      page,
      params: fromEmail,
      since: journey.startedAt,
      configDirectory: journey.configDirectory,
      timeout,
    });
  }
  await actOnTarget({
    target,
    action: async () => {
      const located = await resolveActionTarget({ page, target, timeout });
      const input = fillScope({ page, target, located }).locator(FILL_INPUT).first();
      const colorTrigger = located.locator(COLOR_PICKER_TRIGGER).first();
      // A colour picker shows no input until its popup opens, so its trigger counts too.
      try {
        await input.or(colorTrigger).first().waitFor({ state: 'visible', timeout });
      } catch (error) {
        // A block that never showed fails as not actionable, as any other step on it does.
        if (!(await located.first().isVisible())) throw error;
        throw await createNoInputError({ page, target, error });
      }
      if ((await input.count()) === 0 && (await colorTrigger.count()) > 0) {
        await rails.check(colorTrigger);
        await fillColorPicker({ page, target, trigger: colorTrigger, value, timeout });
        return;
      }
      await rails.check(input);
      await input.fill(String(value), { timeout });
    },
  });
  return { blockId: rails.blockId() };
}

// The engine's type for a block and its `trigger` property (how its dropdown opens), or null
// when the shown page does not hold it or the tab is between pages.
async function readBlockFacts({ page, blockId }) {
  try {
    return await page.evaluate((id) => {
      const lowdefy = window.lowdefy;
      if (!lowdefy?.pageId || lowdefy._devNavigating === true) return null;
      const shownKey = lowdefy.pageInstances?.[lowdefy.pageId]?.at(-1);
      const block = lowdefy.contexts?.[shownKey]?._internal?.RootSlots?.map?.[id];
      if (!block) return null;
      return { type: block.type ?? null, trigger: block.eval?.properties?.trigger ?? null };
    }, blockId);
  } catch {
    return null;
  }
}

async function readBlockType({ page, blockId }) {
  return (await readBlockFacts({ page, blockId }))?.type ?? null;
}

async function createNoInputError({ page, target, error }) {
  const description = describeTarget(target);
  const blockType = await readBlockType({ page, blockId: target.blockId });
  const named = blockType === null ? description : `${description} (${blockType})`;
  return new JourneyStepError(
    `Fill found no input in ${named} to type into: fill types into a text input, textarea or colour picker.`,
    {
      expected: `a text input or colour picker in ${description}`,
      actual: cleanMessage(error),
    }
  );
}

// The antd colour picker (the ColorSelector block): its trigger opens a popup whose hex
// input sets the colour once it holds a full 6 or 8 digit hex value.
const COLOR_PICKER_TRIGGER = '.ant-color-picker-trigger';
const COLOR_PICKER_TRIGGER_ACTIVE = 'ant-color-picker-trigger-active';
const COLOR_PICKER_TRIGGER_DISABLED = 'ant-color-picker-trigger-disabled';
const COLOR_PICKER_PANEL = '.ant-popover:not(.ant-popover-hidden) .ant-color-picker-inner';
const COLOR_PICKER_HEX_INPUT =
  '.ant-color-picker-hex-input input, input.ant-color-picker-hex-input';
const HEX_COLOR = /^#?([\da-f]{6}|[\da-f]{8})$/i;

// The hex input shows its "#" as a prefix, so only the digits are typed. Escape closes the
// picker, leaving the page as a person who picked a colour leaves it. The close is waited
// for briefly and never fails the fill: a picker whose `open` the config holds stays open.
async function fillColorPicker({ page, target, trigger, value, timeout }) {
  const description = describeTarget(target);
  const hex = String(value);
  if (!HEX_COLOR.test(hex)) {
    throw new JourneyStepError(
      `Fill of the colour picker in ${description} takes a 6 or 8 digit hex colour, such as #1677ff; got "${hex}".`,
      { expected: 'a 6 or 8 digit hex colour', actual: hex }
    );
  }
  const triggerClass = (await trigger.getAttribute('class', { timeout })) ?? '';
  if (triggerClass.split(' ').includes(COLOR_PICKER_TRIGGER_DISABLED)) {
    throw new JourneyStepError(`The colour picker in ${description} is disabled.`, {
      expected: `an enabled colour picker in ${description}`,
      actual: 'disabled',
    });
  }
  // The picker's panel is not tied to its trigger in the DOM, so another picker's open
  // panel is closed first: then the one panel showing is this picker's.
  const panel = page.locator(COLOR_PICKER_PANEL).filter({ visible: true });
  if (!triggerClass.split(' ').includes(COLOR_PICKER_TRIGGER_ACTIVE)) {
    if ((await panel.count()) > 0) {
      await page.keyboard.press('Escape');
      await panel.first().waitFor({ state: 'hidden', timeout });
    }
    await trigger.click({ timeout });
  }
  const hexInput = panel.locator(COLOR_PICKER_HEX_INPUT).first();
  try {
    await hexInput.waitFor({ state: 'visible', timeout });
  } catch (error) {
    throw new JourneyStepError(
      `The colour picker in ${description} showed no hex input: fill types a hex colour, and the picker shows another format.`,
      {
        expected: `a hex input in the colour picker of ${description}`,
        actual: cleanMessage(error),
      }
    );
  }
  await hexInput.fill(hex.replace(/^#/, ''), { timeout });
  await page.keyboard.press('Escape');
  await panel
    .first()
    .waitFor({ state: 'hidden', timeout: Math.min(timeout, 1000) })
    .catch(() => {});
}

// The visible option labelled exactly `text` among a radio or checkbox group's options. It
// shows with the block, so a missing one fails the step at once with what was looked for.
async function findShownOption({ options, target, text, timeout }) {
  const option = options
    .filter({ hasText: exactText(text) })
    .filter({ visible: true })
    .first();
  try {
    await option.waitFor({ state: 'visible', timeout });
  } catch (error) {
    const description = describeTarget(target);
    throw new JourneyStepError(`No option with text "${text}" in ${description}.`, {
      expected: `option "${text}" in ${description}`,
      actual: cleanMessage(error),
    });
  }
  return option;
}

// The options of a radio group, a button selector or a segmented control are
// all on the page already: the one labelled `text` is clicked, no dropdown. The rails check
// the block of the option picked, since a container can hold several groups.
async function selectRadioOption({ options, rails, target, text, timeout }) {
  const option = await findShownOption({ options, target, text, timeout });
  await rails.check(option);
  await actOnTarget({ target, action: () => option.click({ timeout }) });
}

// A checkbox option is ticked, never toggled: clicking one already ticked would
// untick it, so a step that selects it reads the same on a rerun. The rails check the block of
// the option picked, as for a radio option.
async function tickCheckboxOption({ options, rails, target, text, timeout }) {
  const option = await findShownOption({ options, target, text, timeout });
  await rails.check(option);
  if (await option.locator('input[type="checkbox"]').isChecked()) {
    return;
  }
  await actOnTarget({ target, action: () => option.click({ timeout }) });
}

// A native <select> inside the block is preferred when present (Playwright's
// selectOption is exact and needs no open dropdown), then radio and checkbox
// options labelled in the block. Otherwise the block is clicked to open its dropdown
// and the option with exactly `value` as text is clicked — Ant Design renders
// options into a portal, so they are searched page-wide, restricted to visible
// ones so the hidden accessibility list is never matched.
async function runSelect({ journey, page, step, timeout }) {
  const { value, ...target } = step.select;
  const text = String(value);
  const rails = createStepRails({ journey, page, target, step: 'select' });
  let scope;
  await actOnTarget({
    target,
    action: async () => {
      scope = await resolveActionTarget({ page, target, timeout });
      // A native select or the radio and checkbox options render with the
      // block; counted once it shows, so a late block does not fall through to
      // the dropdown.
      await scope.first().waitFor({ state: 'visible', timeout });
    },
  });
  // Each way below is checked against the block of the element it picks (a container target's
  // scope holds the input block whose onChange the pick fires, and a radio or checkbox option
  // may sit in a second group in it), before it picks.
  const native = scope.locator('select');
  if ((await native.count()) > 0) {
    await actOnTarget({
      target,
      action: async () => {
        await rails.check(native.first());
        await native.first().selectOption({ label: text }, { timeout });
      },
    });
    return { blockId: rails.blockId() };
  }
  const radioOptions = scope.locator(RADIO_OPTION);
  if ((await radioOptions.count()) > 0) {
    await selectRadioOption({ options: radioOptions, rails, target, text, timeout });
    return { blockId: rails.blockId() };
  }
  const checkboxOptions = scope.locator(CHECKBOX_OPTION);
  if ((await checkboxOptions.count()) > 0) {
    await tickCheckboxOption({ options: checkboxOptions, rails, target, text, timeout });
    return { blockId: rails.blockId() };
  }
  await actOnTarget({
    target,
    action: async () => {
      const locator = await resolveClickLocator({ located: scope, target, timeout });
      await rails.check(locator);
      await locator.click({ timeout });
    },
  });
  const option = page
    .locator(DROPDOWN_OPTION)
    .filter({ hasText: exactText(text) })
    .filter({ visible: true })
    .first();
  try {
    await option.click({ timeout });
  } catch (error) {
    const description = describeTarget(target);
    throw new JourneyStepError(
      `No option with text "${text}" appeared in the dropdown of ${description}.`,
      {
        expected: `option "${text}" in the dropdown of ${description}`,
        actual: cleanMessage(error),
      }
    );
  }
  // The dropdown fades out for a few hundred ms after a pick; a screenshot or
  // click taken during the fade would still see it covering the rows below.
  // Tolerant and short: a multi-select dropdown stays open by design.
  await page
    .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
    .first()
    .waitFor({ state: 'hidden', timeout: Math.min(timeout, 1000) })
    .catch(() => {});
  return { blockId: rails.blockId() };
}

// The clear (x) button antd draws in an input with allowClear: a picker's (@rc-component/picker)
// and a select's (rc-select, rc-tree-select) while it holds a value and is enabled, and a text
// input's (rc-input), which stays in the page, hidden, while there is nothing to clear.
const CLEAR_BUTTON = '.ant-picker-clear, .ant-select-clear, .ant-input-clear-icon';

// A clear clicks the block's clear button, as a person clears an input: the pointer moves onto the
// block, then onto the button, which a picker and a select show while the pointer is over them,
// and clicks it. The button is waited for, as a value the page
// loads may bring it, and a block that shows none fails the step, naming it, in the words the
// headless runner uses (describeNoClearButton): allowClear is off, the block holds no value, or it
// is disabled.
async function runClear({ journey, page, step, timeout }) {
  const target = normaliseTarget(step.clear);
  const rails = createStepRails({ journey, page, target, step: 'clear' });
  await actOnTarget({
    target,
    action: async () => {
      const located = await resolveActionTarget({ page, target, timeout });
      await located.first().waitFor({ state: 'visible', timeout });
      await waitForLoadingBlocks({ page, timeout });
      await rails.check(located.first());
      await located.first().hover({ timeout });
      const button = located.locator(CLEAR_BUTTON).filter({ visible: true }).first();
      try {
        await button.waitFor({ state: 'visible', timeout });
      } catch {
        const blockType = await readBlockType({ page, blockId: target.blockId });
        const { message, expected, actual } = describeNoClearButton({
          blockId: target.blockId,
          blockType,
        });
        throw new JourneyStepError(message, { expected, actual });
      }
      await button.click({ timeout });
    },
  });
  return { blockId: rails.blockId() };
}

// An overlay antd is still animating stays on the page's Escape stack as it was before the
// motion: one opening has not fired its afterOpenChange yet, and one closing takes the Escape, so
// the overlay under it stays open. Escape waits, up to a second, for every overlay to come to
// rest, as a person presses it at a page that has settled and a headless run models one.
async function waitForOverlayMotion({ page, timeout }) {
  await page
    .waitForFunction((selector) => document.querySelector(selector) === null, MOVING, {
      timeout: Math.min(timeout, 1000),
    })
    .catch(() => {});
}

// `Mod` in a chord resolves to Meta or Control from the platform the page
// reports, the way the app's own shortcut handling (tinykeys) does. The rails check the press
// before it is pressed: the focused block and each block whose shortcut it fires. Escape first
// waits for the overlays to come to rest (waitForOverlayMotion).
async function runPress({ journey, page, step, timeout }) {
  const modifier = await getShortcutModifier(page);
  const key = step.press
    .split('+')
    .map((part) => (part === 'Mod' ? modifier : part))
    .join('+');
  if (key === 'Escape') {
    await waitForOverlayMotion({ page, timeout });
  }
  const blockId = await checkPressRails({ journey, page, key, modifier });
  try {
    await page.keyboard.press(key);
  } catch (error) {
    throw new JourneyStepError(`Could not press "${key}": ${cleanMessage(error)}`, {
      expected: `key "${key}" to be pressed`,
      actual: cleanMessage(error),
    });
  }
  return { blockId };
}

// Goes back one entry in the browser history, the way the Back button does.
// The headless tab opens on about:blank before the journey's page, which the
// Navigation API leaves out of the app's entries, so an entry index of 0 means
// the journey has not navigated anywhere it could go back from.
async function runBack({ page, timeout }) {
  const index = await page.evaluate(() => window.navigation.currentEntry.index);
  if (index === 0) {
    throw new JourneyStepError(
      'There is no earlier page in this journey to go back to: back needs a page the journey navigated from.',
      { expected: 'the browser to go back one page', actual: `no earlier page than ${page.url()}` }
    );
  }
  try {
    await page.goBack({ timeout });
  } catch (error) {
    throw new JourneyStepError(`Could not go back: ${cleanMessage(error)}`, {
      expected: 'the browser to go back one page',
      actual: cleanMessage(error),
    });
  }
}

// Whether going from one URL to the other only changes the fragment. The browser then moves to
// the fragment without loading the page, so the page's onMount never reads the new hash.
function isFragmentOnlyChange({ from, to }) {
  const fromUrl = new URL(from);
  const toUrl = new URL(to);
  if (toUrl.hash === '') {
    return false;
  }
  fromUrl.hash = '';
  toUrl.hash = '';
  return fromUrl.href === toUrl.href;
}

// Loads an app page the way a typed URL does. The page shown may not be the
// one asked for - a protected page redirects a signed-out actor to sign in -
// so the runner settles whichever page the app mounts (isPageReady reads the
// instance on screen, as in openPage) and lets the next step assert where it
// landed.
async function runGoto({ page, step, origin, timeout }) {
  const { pageId, pathParams, urlHash, urlQuery } = type.isString(step.goto)
    ? { pageId: step.goto }
    : step.goto;
  let url;
  try {
    url = buildPageUrl({
      origin,
      pageId,
      path: readPagePath({ pageId }),
      pathParams,
      urlHash,
      urlQuery,
    });
  } catch (error) {
    throw new JourneyStepError(`Could not open page "${pageId}": ${error.message}`, {
      expected: `page "${pageId}" to load`,
      actual: error.message,
    });
  }
  // A goto loads the page even when only its fragment changes, as the headless runner does, so a
  // page that reads _url_hash on mount reads the new value.
  const fragmentOnly = isFragmentOnlyChange({ from: page.url(), to: url });
  try {
    await page.goto(url, { waitUntil: 'load', timeout });
    if (fragmentOnly) {
      await page.reload({ waitUntil: 'load', timeout });
    }
  } catch (error) {
    throw new JourneyStepError(`Could not open page "${pageId}": ${cleanMessage(error)}`, {
      expected: `page "${pageId}" to load`,
      actual: cleanMessage(error),
    });
  }
  await page
    .waitForFunction(isPageReady, { deadline: Date.now() + timeout }, { timeout })
    .catch(() => {});
}

// Polls a page read until it satisfies `check`, or fails once `timeout` has
// elapsed. Playwright's own waitForFunction cannot be used here because the
// reads go through the e2e-utils helpers, which run in Node.
async function pollUntil({ page, read, check, timeout, expected }) {
  const deadline = Date.now() + timeout;
  let value = await read();
  while (!check(value)) {
    if (Date.now() >= deadline) {
      throw new JourneyStepError(`Timed out after ${timeout}ms waiting for ${expected}.`, {
        expected,
        actual: value,
      });
    }
    await page.waitForTimeout(50);
    value = await read();
  }
}

// A request the page made before the step's window (the call on page load,
// when a click was meant to call it again) does not satisfy wait.request: the
// actor's network counter must show a call started inside the window, and the
// page must have that request no longer loading.
async function readRequestWait({ journey, page, requestId, since }) {
  const state = await getRequestState(page, requestId);
  const pageId = await page.evaluate(() => window.lowdefy?.pageId);
  return {
    calledSinceLastInteraction: journey.actors.calledSince({ request: requestId, pageId, since }),
    state: state ?? null,
  };
}

async function runWait({ journey, page, step, timeout, requestWindowStart }) {
  const wait = step.wait;
  switch (getStepKey(wait)) {
    case 'ms':
      await page.waitForTimeout(wait.ms);
      return;
    case 'request':
      await pollUntil({
        page,
        read: () =>
          readRequestWait({ journey, page, requestId: wait.request, since: requestWindowStart }),
        check: ({ calledSinceLastInteraction, state }) =>
          calledSinceLastInteraction && !type.isNone(state) && state.loading !== true,
        timeout,
        expected: `request "${wait.request}" to have been called since the last interaction and finished loading`,
      });
      return;
    case 'state':
      await pollUntil({
        page,
        read: async () => get((await getState(page)) ?? {}, wait.state),
        check: (value) => !type.isUndefined(value),
        timeout,
        expected: `state "${wait.state}" to be defined`,
      });
      return;
    default:
      return;
  }
}

async function runScreenshot({ page, step, index, screenshots }) {
  const name = type.isString(step.screenshot) ? step.screenshot : `step-${index}`;
  const buffer = await page.screenshot({ type: 'png' });
  screenshots.push({ name, data: buffer.toString('base64'), mimeType: 'image/png' });
}

// A path that does not exist reads as null: a journey is JSON, where null is
// the only way to say "absent", and the failure report already shows a
// missing value as null - so `equals: null` asserts the value is not there.
// A read while the page navigates fails and is retried.
async function readStateValue({ page, path }) {
  try {
    return { value: get((await getState(page)) ?? {}, path) ?? null };
  } catch (error) {
    return { error };
  }
}

// Polled like every other expectation: the value a click leads to often
// lands once the request or endpoint it called has answered, which can be
// after the page has settled on a busy machine.
async function expectState({ page, params, timeout }) {
  const { path, equals } = params;
  const deadline = Date.now() + timeout;
  let read = await readStateValue({ page, path });
  while (
    (!type.isUndefined(read.error) || !isDeepEqual(read.value, equals)) &&
    Date.now() < deadline
  ) {
    await page.waitForTimeout(50);
    read = await readStateValue({ page, path });
  }
  if (!type.isUndefined(read.error)) {
    throw read.error;
  }
  if (!isDeepEqual(read.value, equals)) {
    throw new JourneyStepError(
      `Expected state "${path}" to equal ${JSON.stringify(equals)} but found ${JSON.stringify(
        read.value
      )}.`,
      { expected: equals, actual: read.value }
    );
  }
}

// A control target is expected as it is clicked: the one visible element marked with its block,
// key and row key, wherever antd draws it. Several visible fail with the count, as the click
// would.
async function expectVisibleControl({ page, target, timeout }) {
  const description = describeTarget(target);
  const matches = controlMatches({ page, target });
  try {
    await matches.first().waitFor({ state: 'visible', timeout });
  } catch (error) {
    throw new JourneyStepError(`Expected ${description} to be visible.`, {
      expected: `${description} to be visible`,
      actual: cleanMessage(error),
    });
  }
  const count = await matches.count();
  if (count > 1) {
    throw new JourneyStepError(
      `Expected ${description} to be visible, and matched ${plural({
        count,
        word: 'visible control',
      })}; add a rowKey to name one.`,
      {
        expected: `exactly one visible control for ${description}`,
        actual: plural({ count, word: 'control' }),
      }
    );
  }
}

async function expectVisible({ page, params, timeout }) {
  const target = normaliseTarget(params);
  const description = describeTarget(target);
  await refuseGeneratedRowKey({ page, target });
  if (!type.isUndefined(target.control)) {
    await expectVisibleControl({ page, target, timeout });
    return;
  }
  try {
    const located = await resolveTarget({ page, target });
    await located.waitFor({ state: 'visible', timeout });
  } catch (error) {
    throw new JourneyStepError(`Expected ${description} to be visible.`, {
      expected: `${description} to be visible`,
      actual: cleanMessage(error),
    });
  }
}

// Passes once no element the target names is visible: nothing matches, or
// every match is hidden. Resolves at once when nothing matches yet, so a
// journey pairs it with something that must be present first.
async function expectHidden({ page, params, timeout }) {
  const target = normaliseTarget(params);
  const description = describeTarget(target);
  await refuseGeneratedRowKey({ page, target });
  try {
    const located = type.isUndefined(target.control)
      ? await resolveTarget({ page, target })
      : controlMatches({ page, target });
    await located.filter({ visible: true }).first().waitFor({ state: 'hidden', timeout });
  } catch (error) {
    throw new JourneyStepError(`Expected ${description} to be hidden.`, {
      expected: `${description} to be hidden`,
      actual: cleanMessage(error),
    });
  }
}

// Counts the calls the current actor's browser made to one request or
// endpoint since the journey started, from the network counter, which keeps
// its counts across full page loads. Compared once, after the page settles,
// without polling: "not called" can only be judged once the moment has passed.
// A request with no pageId is counted on the page the actor is on; when no
// Lowdefy page is showing (it crashed or left the app) the step fails, since a
// count of 0 against no page would pass without proving anything.
async function expectCalls({ journey, page, params }) {
  await settlePage({ page, timeout: Math.min(journey.stepTimeout, SETTLE_TIMEOUT_MS) });
  let query;
  let description;
  if (type.isUndefined(params.endpoint)) {
    const pageId = params.pageId ?? (await page.evaluate(() => window.lowdefy?.pageId));
    if (type.isNone(pageId)) {
      throw new JourneyStepError(
        `Expected request "${params.request}" to be counted on the current page, but no Lowdefy page is showing.`,
        { expected: `a Lowdefy page to count request "${params.request}" on`, actual: null }
      );
    }
    query = { request: params.request, pageId };
    description = `request "${params.request}" on page "${pageId}"`;
  } else {
    query = { endpoint: params.endpoint };
    description = `endpoint "${params.endpoint}"`;
  }
  const actual = journey.actors.countCalls(query);
  if (actual !== params.count) {
    throw new JourneyStepError(
      `Expected ${description} to have been called ${plural({
        count: params.count,
        word: 'time',
      })} but it was called ${plural({ count: actual, word: 'time' })}.`,
      { expected: params.count, actual }
    );
  }
}

// Waits for the target to be in the page, then reads the text of every element
// it matches. Before AG Grid 36 a grid row was rendered once per column container
// (pinned left, centre, pinned right), so a row target could match more than one
// element; joining them reads the whole row.
async function readTargetText({ page, target, timeout }) {
  // A block's text includes its Modal or Drawer portal's (see resolveMatchScope).
  const located =
    !namesMatches(target) && type.isUndefined(target.nth) && !type.isUndefined(target.blockId)
      ? resolveMatchScope({ page, target })
      : await resolveTarget({ page, target });
  await located.first().waitFor({ state: 'attached', timeout });
  const texts = await located.allInnerTexts();
  return texts.join('\n');
}

// One read of the target's text: { text } or, when the target is not in the
// page yet or the page navigated mid-read, { error }.
async function tryReadTargetText({ page, target, timeout }) {
  try {
    return { text: await readTargetText({ page, target, timeout }) };
  } catch (error) {
    return { error };
  }
}

// Polled rather than read once, like the url and the title: a block often
// renders its text only once the request it shows has answered (a list hidden
// until its data arrives reads as ""), and a sign-in or sign-out may still be
// reloading the page when the step starts.
async function expectText({ page, params, timeout }) {
  const { contains, ...target } = params;
  const description = describeTarget(target);
  await refuseGeneratedRowKey({ page, target });
  const expected = `${description} text to contain "${contains}"`;
  const deadline = Date.now() + timeout;
  let read = await tryReadTargetText({ page, target, timeout });
  // The last text actually read. The final poll runs with whatever is left of
  // the timeout (1ms at the end), which can fail on its own latency: that
  // failure must not hide the text the earlier reads found.
  let lastText = read.text;
  while (read.text?.includes(contains) !== true && Date.now() < deadline) {
    await page.waitForTimeout(50);
    read = await tryReadTargetText({
      page,
      target,
      timeout: Math.max(deadline - Date.now(), 1),
    });
    lastText = read.text ?? lastText;
  }
  if (!type.isUndefined(read.error) && type.isUndefined(lastText)) {
    throw new JourneyStepError(`Expected ${description} to contain text "${contains}".`, {
      expected,
      actual: cleanMessage(read.error),
    });
  }
  if (!lastText.includes(contains)) {
    // innerText is the text as rendered, so CSS text-transform applies to it.
    const hint = lastText.toLowerCase().includes(String(contains).toLowerCase())
      ? ' It matches ignoring case: the block may render its text transformed (text-transform).'
      : '';
    throw new JourneyStepError(
      `Expected ${description} text to contain "${contains}" but found ${JSON.stringify(
        lastText
      )}.${hint}`,
      { expected, actual: lastText }
    );
  }
}

// The document title is set by the page after it renders, so it is polled
// rather than read once.
async function expectTitle({ page, params, timeout }) {
  if (!type.isUndefined(params.equals)) {
    await pollUntil({
      page,
      read: () => page.title(),
      check: (title) => title === params.equals,
      timeout,
      expected: `title to equal "${params.equals}"`,
    });
    return;
  }
  await pollUntil({
    page,
    read: () => page.title(),
    check: (title) => title.includes(params.contains),
    timeout,
    expected: `title to contain "${params.contains}"`,
  });
}

// Waits for the URL rather than reading it once, because a click that
// navigates resolves before the new route is committed — page.waitForURL is
// Playwright's own wait for exactly this.
async function expectUrl({ page, params, timeout }) {
  const { contains } = params;
  try {
    await page.waitForURL((url) => url.href.includes(contains), { timeout });
  } catch {
    throw new JourneyStepError(
      `Expected url to contain "${contains}" but found ${JSON.stringify(page.url())}.`,
      { expected: `url to contain "${contains}"`, actual: page.url() }
    );
  }
}

// Fails when the interaction just before it did nothing, the dead-click
// invariant inverted (see observe/hasNoEffect). It reads that
// interaction's window, which the runner closed once the page settled, so it
// does not wait. Only a run that watches its steps' windows (a journey run,
// not a screenshot's steps) has one to read.
function expectEffect({ journey }) {
  const window = journey.appErrors?.previousWindow();
  if (type.isNone(window)) {
    throw new JourneyStepError(
      'expect.effect can only be checked in a journey run, which watches what each step does.',
      { expected: 'the previous step to have an effect', actual: null }
    );
  }
  if (hasNoEffect({ window })) {
    throw new JourneyStepError(
      'Expected the previous step to have an effect, but it ran no event, changed nothing on the page, sent no app request and left the URL unchanged.',
      {
        expected: 'the previous step to have an effect',
        actual: 'no event, no DOM change, no app request, URL unchanged',
      }
    );
  }
}

// What expect.db reads in a browser run, as a headless host's findDocuments: the journey's data
// session databases on the data store.
function createDbReader({ journey }) {
  return {
    findDocuments: ({ collection, connectionId, match }) => {
      if (type.isNone(journey.dataSession)) {
        throw new Error(
          'expect.db reads the journey\'s data set database, and this journey declares no "data".'
        );
      }
      return findSessionDocuments({
        buildDirectory: journey.buildDirectory,
        client: journey.dataStore.client,
        collection,
        connectionId,
        match,
        session: journey.dataSession.session,
      });
    },
  };
}

// The checks on a call's answer, the database and the outside requests are the headless runner's
// own (@lowdefy/journey-headless), so each check has one implementation on every host.
async function runExpect({ journey, page, step, timeout }) {
  const expectation = step.expect;
  const key = getStepKey(expectation);
  const params = expectation[key];
  switch (key) {
    case 'state':
      await expectState({ page, params, timeout });
      return;
    case 'visible':
      await expectVisible({ page, params, timeout });
      return;
    case 'hidden':
      await expectHidden({ page, params, timeout });
      return;
    case 'calls':
      await expectCalls({ journey, page, params });
      return;
    case 'text':
      await expectText({ page, params, timeout });
      return;
    case 'url':
      await expectUrl({ page, params, timeout });
      return;
    case 'title':
      await expectTitle({ page, params, timeout });
      return;
    case 'error':
      // After a call or request, the answer's error. App errors are claimed when the step's
      // window closes (see observe/claimExpectedErrors).
      if (!type.isUndefined(journey.lastAnswer)) {
        expectAnswerError({ answer: journey.lastAnswer, text: params });
      }
      return;
    case 'effect':
      expectEffect({ journey });
      return;
    case 'status':
      expectAnswerStatus({ answer: journey.lastAnswer, status: params });
      return;
    case 'db':
      await expectDb({ host: createDbReader({ journey }), params, timeout });
      return;
    case 'sunk':
      await expectSunk({ params, session: journey.dataSession?.session, timeout });
      return;
    default:
      // The grammar admits nothing else; an expectation it gains is not passed unchecked.
      throw new Error(`The browser journey runner has no expect "${key}".`);
  }
}

// After an interaction, waits for the page's own load chain — the event the
// interaction fired, the requests it called — to settle, using the same
// readiness check openPage uses, so the next step asserts against the
// outcome rather than racing it. Tolerant: a page that never settles (a
// hung request) simply moves on and lets the next expect report what it
// finds. Waits for the instance on screen, since a click may have navigated
// to another page or instance.
//
// Never longer than SETTLE_TIMEOUT_MS, however long the steps may wait: every
// step after it waits for what it needs on its own. An event that only sleeps
// in a Wait until after this settle gives up (a sign-in link's resend
// cooldown, a page that polls with a Wait) is not waited for at all, since
// the settle could not outlast it; one whose Wait ends sooner (a pause before
// a request) is, as any working event (see isPageReady).
async function settlePage({ page, timeout }) {
  const pageId = await page.evaluate(() => window.lowdefy?.pageId);
  if (type.isNone(pageId)) {
    return;
  }
  await page
    .waitForFunction(isPageReady, { deadline: Date.now() + timeout }, { timeout })
    .catch(() => {});
}

// The steps that open a new window for wait.request: an interaction, or a step
// that loads or switches to a page. Before the first of them the window is the
// page open.
const REQUEST_WINDOW_STEPS = [...INTERACTION_STEP_KEYS, 'goto', 'as'];

const SETTLE_TIMEOUT_MS = 5000;

async function runStep({ journey, step, index, screenshots, requestWindowStart }) {
  const page = journey.actors.current().page;
  const timeout = journey.stepTimeout;
  await checkStepReferences({ journey, page, step });
  switch (getStepKey(step)) {
    case 'click':
      return runClick({ journey, page, step, timeout });
    case 'open':
      return runOpen({ journey, page, step, timeout });
    case 'fill':
      return runFill({ journey, page, step, timeout });
    case 'select':
      return runSelect({ journey, page, step, timeout });
    case 'clear':
      return runClear({ journey, page, step, timeout });
    case 'press':
      return runPress({ journey, page, step, timeout });
    case 'back':
      await runBack({ page, timeout });
      return;
    case 'goto':
      await runGoto({ page, step, origin: journey.origin, timeout: journey.openTimeout });
      return;
    case 'email':
      await openJourneyEmail({
        page,
        params: step.email,
        since: journey.startedAt,
        configDirectory: journey.configDirectory,
        timeout,
      });
      return;
    case 'as':
      await journey.actors.switchTo(step.as);
      return;
    case 'wait':
      await runWait({ journey, page, step, timeout, requestWindowStart });
      return;
    case 'screenshot':
      await runScreenshot({ page, step, index, screenshots });
      return;
    case 'expect':
      await runExpect({ journey, page, step, timeout });
      return;
    case 'call':
    case 'request':
      await runJourneyCall({ journey, step, timeout });
      return;
    case 'webhook':
      await runJourneyWebhook({ journey, step, timeout });
      return;
    default:
      // The grammar admits nothing else; a step it gains is not passed unchecked.
      throw new Error(`The browser journey runner has no step "${getStepKey(step)}".`);
  }
}

function toFailure({ error, index, step }) {
  if (error instanceof JourneyStepError || error instanceof HeadlessStepError) {
    // `actual` is null rather than undefined so the key survives JSON — an
    // agent reading the failure sees "found nothing", not a missing field.
    return {
      index,
      step,
      expected: error.expected,
      actual: type.isUndefined(error.actual) ? null : error.actual,
      message: error.message,
    };
  }
  return {
    index,
    step,
    expected: `step ${index} (${getStepKey(step)}) to complete`,
    actual: cleanMessage(error),
    message: cleanMessage(error),
  };
}

// Runs the steps in order, stopping at the first failure. Returns the step
// log, the failure (if any) and the screenshots taken — never throws for a
// step that fails, because a failed journey is a result an agent reads, not
// an error it recovers from. A journey run that watches for app errors
// (journey.appErrors, see createJourneyAppErrors) also fails at the step
// whose window held one, or on open when opening the page caused one.
async function runJourneySteps({ journey, steps }) {
  const results = [];
  const screenshots = [];
  const { appErrors } = journey;
  let failure;
  // In nextJourneySequence's order; 0 takes in every call since the page opened.
  let requestWindowStart = 0;
  if (!type.isUndefined(appErrors)) {
    failure = await appErrors.judgeOpen({ page: journey.actors.current().page });
  }
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (!type.isUndefined(failure)) {
      results.push({ index, step, status: 'skipped', durationMs: 0 });
      continue;
    }
    const started = Date.now();
    // A call's or webhook's answer is read only by the expect steps straight after it.
    if (!['expect', ...ANSWER_STEP_KEYS].includes(getStepKey(step))) {
      journey.lastAnswer = undefined;
    }
    if (REQUEST_WINDOW_STEPS.includes(getStepKey(step))) {
      requestWindowStart = nextJourneySequence();
    }
    await appErrors?.openWindow({ page: journey.actors.current().page });
    try {
      const ran = await runStep({ journey, step, index, screenshots, requestWindowStart });
      if (INTERACTION_STEP_KEYS.includes(getStepKey(step))) {
        await settlePage({
          page: journey.actors.current().page,
          timeout: Math.min(journey.stepTimeout, SETTLE_TIMEOUT_MS),
        });
      }
      if (Object.hasOwn(RAILED_STEPS, getStepKey(step))) {
        await checkAuthActionsRan({
          journey,
          page: journey.actors.current().page,
          blockId: ran?.blockId,
          step: getStepKey(step),
        });
      }
      await journey.actors.sampleRendered();
      const result = { index, step, status: 'ok', durationMs: Date.now() - started };
      if (!type.isNone(ran?.control)) {
        result.control = ran.control;
      }
      results.push(result);
    } catch (error) {
      failure = toFailure({ error, index, step });
      results.push({ index, step, status: 'failed', durationMs: Date.now() - started });
    }
    // A request this step caused to another host of the dev server was aborted, so whatever the
    // step saw afterwards is not what the app does: that request is the failure.
    const departure = journey.actors.leftOrigin();
    if (!type.isUndefined(departure)) {
      failure = toFailure({
        error: createLeftOriginError({ origin: journey.origin, departure }),
        index,
        step,
      });
      results[results.length - 1].status = 'failed';
    }
    if (!type.isUndefined(appErrors)) {
      failure = await appErrors.judgeStep({
        journey,
        steps,
        index,
        results,
        failure,
        leftOrigin: !type.isUndefined(departure),
      });
    }
  }
  if (!type.isUndefined(appErrors) && type.isUndefined(failure) && steps.length > 0) {
    failure = await appErrors.judgeDrain({ journey, steps, results });
  }
  // A fail gate the journey's stubs set that no request reached, or an answer stub naming its
  // request that never answered, fails it at its last step, once the session's background work
  // has drained. A journey on no data set has no fail gates.
  if (type.isUndefined(failure) && steps.length > 0 && !type.isNone(journey.dataSession)) {
    failure = await findUnfiredFailGate({ session: journey.dataSession.session, steps });
    if (!type.isUndefined(failure)) {
      results[failure.index].status = 'failed';
    }
  }
  return { results, screenshots, failure };
}

export default runJourneySteps;
