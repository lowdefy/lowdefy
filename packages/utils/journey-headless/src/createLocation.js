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

import { urlQuery as urlQueryFn } from '@lowdefy/helpers';

import toLocation from './toLocation.js';

// A page's URL as the engine reads window.location, on a fixed origin: a headless page has no
// server address. The query is written as the browser's links and the browser runner's goto write
// it (urlQuery.stringify: a value that is not a string as its JSON), which _url_query reads back
// with urlQuery.parse, so a nested urlQuery reaches the page as it was given.
function createLocation({ path, urlQuery }) {
  const search = urlQueryFn.stringify(urlQuery ?? {});
  return toLocation({
    url: new URL(`http://localhost/${path}${search === '' ? '' : `?${search}`}`),
  });
}

export default createLocation;
