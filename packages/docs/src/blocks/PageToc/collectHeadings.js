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

import slugifyHeading from './slugifyHeading.js';

// Markdown headings render without ids, so each heading gets one from its text, numbered when two
// headings share a text. An id a heading already has is kept, so a link to it still works.
function collectHeadings({ container }) {
  const used = new Set();
  return [...container.querySelectorAll('h2, h3')]
    .filter((element) => element.textContent.trim() !== '')
    .map((element) => {
      if (element.id === '') {
        const base = slugifyHeading({ text: element.textContent }) || 'section';
        let id = base;
        let count = 1;
        while (used.has(id) || document.getElementById(id)) {
          count += 1;
          id = `${base}-${count}`;
        }
        element.id = id;
      }
      used.add(element.id);
      return {
        element,
        id: element.id,
        level: element.tagName === 'H2' ? 2 : 3,
        text: element.textContent.trim(),
      };
    });
}

export default collectHeadings;
