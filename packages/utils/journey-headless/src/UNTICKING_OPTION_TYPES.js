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

// The blocks whose picked option a browser's select unticks: blocks-antd's dropdown
// multi-selects, whose options are `.ant-select-item-option` elements the browser runner clicks
// (runJourneySteps' runSelect), and antd unticks one picked already. Every other block whose
// value is a list never unticks on a select: a checkbox group's ticked box is left unclicked
// (tickCheckboxOption); TagMultipleSelector draws pills and TreeMultipleSelector tree nodes, which
// the browser runner's dropdown pick does not reach; a plugin's block is not known.
const UNTICKING_OPTION_TYPES = new Set(['MultipleSelector']);

export default UNTICKING_OPTION_TYPES;
