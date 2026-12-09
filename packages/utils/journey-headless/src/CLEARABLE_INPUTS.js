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

// The blocks-antd inputs whose clear (x) button a headless clear models, read from each block and
// the component it draws:
// - allowClearByDefault: whether the block shows the button when allowClear is not set. The
//   pickers and selectors pass allowClear unless it is false; the text inputs only when it is true.
// - clearedValue: what the block's onChange receives from the cleared component and passes on as
//   { value }; the block's setValue stores it as its value type allows (a Selector's undefined and
//   a TextInput's '' as null, a DateRangeSelector's null as []).
// - onClearFirst: whether onClear fires before onChange. rc-select and rc-tree-select fire
//   onClear, then change the value; the pickers (@rc-component/picker) and rc-input change the
//   value, then fire onClear.
// - focusesInput: whether the clear leaves the focus in the input. Each component focuses it but
//   the range picker, whose clear button keeps the focus where it was (its mousedown is
//   prevented and its clear calls no focus).
const PICKER = {
  allowClearByDefault: true,
  clearedValue: () => null,
  focusesInput: true,
  onClearFirst: false,
};
const SELECT = {
  allowClearByDefault: true,
  clearedValue: () => null,
  focusesInput: true,
  onClearFirst: true,
};
const MULTIPLE_SELECT = {
  allowClearByDefault: true,
  clearedValue: () => [],
  focusesInput: true,
  onClearFirst: true,
};
const TEXT = {
  allowClearByDefault: false,
  clearedValue: () => '',
  focusesInput: true,
  onClearFirst: false,
};

const CLEARABLE_INPUTS = {
  DateRangeSelector: { ...PICKER, focusesInput: false },
  DateSelector: PICKER,
  DateTimeSelector: PICKER,
  MonthSelector: PICKER,
  MultipleSelector: MULTIPLE_SELECT,
  PasswordInput: TEXT,
  // Selector's onChange reads the cleared value through its options, which gives undefined.
  Selector: { ...SELECT, clearedValue: () => undefined },
  TextArea: TEXT,
  TextInput: TEXT,
  TreeMultipleSelector: MULTIPLE_SELECT,
  TreeSelector: SELECT,
  WeekSelector: PICKER,
};

export default CLEARABLE_INPUTS;
