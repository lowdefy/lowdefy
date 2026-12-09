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

import toLocation from './toLocation.js';

// The page's window.history, for a plugin that keeps the page's URL in step with what it shows (a
// list's filter kept in the query, say). pushState and replaceState change the URL as a browser's
// do: the location the page reads (_url_query reads location.search each time it evaluates), and
// the actor's history entry, through onChange({ method: 'push' | 'replace', url }). The page is not
// shown again, as the History API does not navigate. The URL resolves against the page's, an
// absent one keeps it, and one on another origin is refused, as in a browser.
function createNodeHistory({ onChange, window }) {
  const history = { state: null };

  function change({ method, state, url }) {
    const current = window.location;
    const next = new URL(url ?? current.href, current.href);
    if (next.origin !== current.origin) {
      throw new Error(
        `A history entry with URL "${next.href}" cannot be made on a page with origin "${current.origin}".`
      );
    }
    window.location = toLocation({ url: next });
    history.state = state ?? null;
    onChange({ method, url: next });
  }

  history.pushState = (state, unused, url) => change({ method: 'push', state, url });
  history.replaceState = (state, unused, url) => change({ method: 'replace', state, url });
  return history;
}

export default createNodeHistory;
