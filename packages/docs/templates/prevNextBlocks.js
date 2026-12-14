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

const navLinkClass = [
  'flex w-full flex-col gap-0.5 rounded-lg border border-solid px-4 py-3',
  'border-[var(--ant-color-border)] text-[15px] font-medium text-[var(--ant-color-text)]',
  'transition-colors hover:border-[var(--ant-color-primary)] hover:text-[var(--ant-color-link)]',
  'before:text-xs before:font-normal before:text-[var(--ant-color-text-secondary)]',
].join(' ');

// A link, not a button, so the page it leads to can be opened in a new tab and read by a crawler.
// The direction label is CSS content: the Anchor block renders its title as text only.
function navLink({ id, direction, item }) {
  const directionClass =
    direction === 'previous'
      ? "items-start before:content-['←_Previous']"
      : "items-end text-right before:content-['Next_→']";
  return {
    id,
    type: 'Anchor',
    layout: {
      span: 12,
    },
    class: {
      element: `${navLinkClass} ${directionClass}`,
    },
    properties: {
      pageId: item.pageId,
      title: item.title,
    },
    events: {
      onClick: [
        {
          id: `${id}_scroll_to_top`,
          type: 'ScrollTo',
          params: {
            top: 0,
          },
        },
      ],
    },
  };
}

function navSpacer(id) {
  return {
    id,
    type: 'Box',
    layout: {
      span: 12,
    },
  };
}

// Build the prev/next footer strip injected by the menu transformer in
// generateSiteAssets.js. Mirrors the layout of the removed
// templates/navigation_buttons.yaml fragment.
function prevNextBlocks({ prev, next }) {
  return {
    id: 'prev_next_nav',
    type: 'Box',
    style: {
      marginTop: '56px',
      marginBottom: '40px',
    },
    layout: {
      gap: 16,
    },
    blocks: [
      prev
        ? navLink({ id: 'previous_page_link', direction: 'previous', item: prev })
        : navSpacer('previous_page_spacer'),
      next
        ? navLink({ id: 'next_page_link', direction: 'next', item: next })
        : navSpacer('next_page_spacer'),
    ],
  };
}

export default prevNextBlocks;
