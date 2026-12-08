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

// The failure of a clear step on a block that shows no clear (x) button, in the words both
// journey runners use: the browser's (runJourneySteps in @lowdefy/server-dev), which finds no
// clear button in the block, and the headless one (clearInput), which reads it from the block.
// An input shows the button while allowClear is on, it holds a value and it is enabled.
function describeNoClearButton({ blockId, blockType }) {
  const named = type.isNone(blockType) ? `Block "${blockId}"` : `Block "${blockId}" (${blockType})`;
  return {
    message: `${named} shows no clear button to click: an input shows one while allowClear is on, it holds a value and it is enabled.`,
    expected: `a clear button in block "${blockId}"`,
    actual: 'no clear button',
  };
}

export default describeNoClearButton;
