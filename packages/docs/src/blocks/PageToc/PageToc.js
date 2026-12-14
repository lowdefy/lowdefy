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

import React, { useEffect, useState } from 'react';
import { withBlockDefaults } from '@lowdefy/block-utils';

import collectHeadings from './collectHeadings.js';
import styles from './style.module.css';

// The page header covers the top of the scrolled content, so a heading counts as the current
// section once it passes this line.
const ACTIVE_LINE = 96;

function PageToc({ blockId, classNames, properties, styles: blockStyles }) {
  const [headings, setHeadings] = useState([]);
  const [activeId, setActiveId] = useState(null);

  // Blocks on the page load on their own, so the headings are read again whenever the content
  // changes, not only when this block mounts.
  useEffect(() => {
    const container = document.getElementById(properties.containerId);
    if (!container) return undefined;
    let frame = null;
    const scan = () => {
      frame = null;
      setHeadings(collectHeadings({ container }));
    };
    const observer = new MutationObserver(() => {
      if (frame === null) frame = window.requestAnimationFrame(scan);
    });
    observer.observe(container, { childList: true, subtree: true });
    scan();
    return () => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [properties.containerId]);

  useEffect(() => {
    if (headings.length === 0) return undefined;
    const update = () => {
      let current = headings[0].id;
      for (const heading of headings) {
        if (heading.element.getBoundingClientRect().top > ACTIVE_LINE) break;
        current = heading.id;
      }
      setActiveId(current);
    };
    update();
    // The scrolling element depends on the page layout, so scroll events are caught on the way
    // down from the document.
    document.addEventListener('scroll', update, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', update, { capture: true });
  }, [headings]);

  if (headings.length < 2) return null;

  const title = properties.title ?? 'On this page';
  return (
    <nav
      id={blockId}
      aria-label={title}
      className={`${styles.toc} ${classNames?.element ?? ''}`}
      style={blockStyles?.element}
    >
      <div className={styles.title}>{title}</div>
      <ul className={styles.list}>
        {headings.map((heading) => (
          <li key={heading.id} className={heading.level === 3 ? styles.nested : undefined}>
            <a
              href={`#${heading.id}`}
              className={heading.id === activeId ? `${styles.link} ${styles.active}` : styles.link}
              aria-current={heading.id === activeId ? 'location' : undefined}
              onClick={(event) => {
                event.preventDefault();
                heading.element.scrollIntoView({ behavior: 'smooth', block: 'start' });
                window.history.replaceState(window.history.state, '', `#${heading.id}`);
              }}
            >
              {heading.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default withBlockDefaults(PageToc);
