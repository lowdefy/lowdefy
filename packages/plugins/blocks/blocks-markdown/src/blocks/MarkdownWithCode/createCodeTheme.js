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

// Every token colour keeps a contrast of at least 4.5:1 against the code background, on a white
// or near-white container in light mode and on a slate-900 container in dark mode.
const palettes = {
  light: {
    key: '#1d4ed8',
    string: '#0f7a3d',
    number: '#b4400b',
    comment: '#5b6779',
    meta: '#7c3aed',
    deletion: '#b91c1c',
  },
  dark: {
    key: '#7dd3fc',
    string: '#86efac',
    number: '#fdba74',
    comment: '#94a3b8',
    meta: '#c4b5fd',
    deletion: '#fca5a5',
  },
};

// The block and its text come from the app's Ant Design tokens, so a code block sits in any app's
// theme; only the syntax colours are fixed.
function createCodeTheme({ isDark }) {
  const palette = isDark ? palettes.dark : palettes.light;
  return {
    hljs: {
      display: 'block',
      overflowX: 'auto',
      padding: '0.875em 1em',
      color: 'var(--ant-color-text)',
      background: 'var(--ant-color-fill-tertiary)',
      border: '1px solid var(--ant-color-border-secondary)',
      borderRadius: 'var(--ant-border-radius)',
    },
    'hljs-attr': { color: palette.key },
    'hljs-attribute': { color: palette.key },
    'hljs-name': { color: palette.key },
    'hljs-tag': { color: palette.key },
    'hljs-selector-tag': { color: palette.key },
    'hljs-property': { color: palette.key },
    'hljs-keyword': { color: palette.meta },
    'hljs-built_in': { color: palette.meta },
    'hljs-type': { color: palette.meta },
    'hljs-meta': { color: palette.meta },
    'hljs-title': { color: palette.meta },
    'hljs-section': { color: palette.meta, fontWeight: 600 },
    'hljs-string': { color: palette.string },
    'hljs-regexp': { color: palette.string },
    'hljs-link': { color: palette.string },
    'hljs-addition': { color: palette.string },
    'hljs-symbol': { color: palette.string },
    'hljs-number': { color: palette.number },
    'hljs-literal': { color: palette.number },
    'hljs-variable': { color: palette.number },
    'hljs-template-variable': { color: palette.number },
    'hljs-deletion': { color: palette.deletion },
    'hljs-comment': { color: palette.comment, fontStyle: 'italic' },
    'hljs-quote': { color: palette.comment, fontStyle: 'italic' },
    'hljs-bullet': { color: palette.comment },
    'hljs-emphasis': { fontStyle: 'italic' },
    'hljs-strong': { fontWeight: 600 },
  };
}

export default createCodeTheme;
