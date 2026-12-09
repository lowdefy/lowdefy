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

import isSameOriginRequest from '../../context/isSameOriginRequest.js';

// BetterAuth reads the client address (its rate-limit key, the session's
// ipAddress, the captcha remote IP) only from request headers. The server
// resolves the address itself - from the connection and the app's trusted
// proxies - and hands it over in this header, which getBetterAuthConfig names
// as the one BetterAuth reads. Any copy the client sent is replaced, so the
// header carries only what the server resolved.
const CLIENT_ADDRESS_HEADER = 'x-lowdefy-client-address';

// The fields MagicLinkVerify posts: the token and the destinations BetterAuth
// put on the verify URL it minted. Nothing else is carried onto the verify
// query, including any query on the post's own URL.
const MAGIC_LINK_VERIFY_FIELDS = ['token', 'callbackURL', 'newUserCallbackURL', 'errorCallbackURL'];

// A form of four short fields. Anything larger is not MagicLinkVerify.
const MAX_MAGIC_LINK_FORM_LENGTH = 8192;

function isMagicLinkVerifyPost({ auth, request }) {
  return (
    request.method === 'POST' &&
    new URL(request.url).pathname === `${auth.options.basePath}/magic-link/verify`
  );
}

// The magic-link landing page posts the token rather than navigating to
// BetterAuth's GET verify URL, so the token never sits in a URL the server,
// its host's request logs or a Referer header receive. The post becomes the
// GET BetterAuth serves, built inside the server and handed to auth.handler as
// a real Request, so BetterAuth's checks and Lowdefy's request hooks run as
// on the GET path.
//
// The post comes only from the landing page, which MagicLinkVerify runs on and
// which the email links to on the app's own origin, so only a same-origin post
// is accepted: the request's own host, the pinned base URL (behind a proxy
// that rewrites Host), or the first X-Forwarded-Host, which a form post from
// another site cannot set. This keeps the post route from becoming a second
// cross-site way in. It does not on its own stop a site from signing a visitor
// in to an account whose token it holds: BetterAuth's GET verify route still
// answers a plain link, as it must for apps with no landing page.
//
// Under Referrer-Policy: no-referrer a browser sends Origin: null on a
// same-origin form post. BetterAuth accepts that when Sec-Fetch-Site, which
// page script cannot set, says same-origin, and so does this check; without
// Sec-Fetch-Site a null Origin is refused.
function isMagicLinkPostAllowed({ auth, request }) {
  function getHeader(name) {
    return request.headers.get(name);
  }
  if (getHeader('origin') === 'null') {
    return getHeader('sec-fetch-site') === 'same-origin';
  }
  return isSameOriginRequest({
    getHeader,
    acceptForwardedHost: true,
    publicOrigins: type.isString(auth.options.baseURL) ? [auth.options.baseURL] : [],
  });
}

// A refused post was a person's click on the landing page (a proxy or browser
// setting that drops the Origin header, say), so it goes to the app's error
// page with BetterAuth's own code, as a failed verify does, rather than to a
// bare text page. The error page comes from the app's config, never from the
// refused post. 303 turns the post into a GET.
//
// Unpinned, the error page is an app-relative path, and it stays relative in
// the Location header, as BetterAuth sends it: the browser resolves it against
// the address it posted to. request.url holds the internal host behind a proxy
// that rewrites Host, so resolving it here would send the person there.
function refuseMagicLinkPost({ auth }) {
  const errorURL = auth.options.onAPIError?.errorURL;
  if (!type.isString(errorURL)) {
    return new Response('Forbidden.', { status: 403 });
  }
  const isAbsolute = URL.canParse(errorURL);
  const location = new URL(errorURL, 'http://relative.invalid');
  location.searchParams.set('error', 'INVALID_ORIGIN');
  const href = isAbsolute ? location.href : `${location.pathname}${location.search}`;
  return new Response(null, { status: 303, headers: { location: href } });
}

// Reads the body a chunk at a time and stops past the limit, so an oversized
// post is refused without holding it in memory. Returns null when too large.
async function readLimitedBody({ request, limit }) {
  if (Number(request.headers.get('content-length')) > limit) {
    return null;
  }
  if (type.isNone(request.body)) {
    return '';
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let body = '';
  let length = 0;
  let chunk = await reader.read();
  while (!chunk.done) {
    length += chunk.value.byteLength;
    if (length > limit) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(chunk.value, { stream: true });
    chunk = await reader.read();
  }
  return body + decoder.decode();
}

async function getMagicLinkVerifyRequest({ auth, request, headers }) {
  const sameOrigin = isMagicLinkPostAllowed({ auth, request });
  if (!sameOrigin) {
    return { response: refuseMagicLinkPost({ auth }) };
  }
  const body = await readLimitedBody({ request, limit: MAX_MAGIC_LINK_FORM_LENGTH });
  if (body === null) {
    return { response: new Response('Request too large.', { status: 413 }) };
  }
  const form = new URLSearchParams(body);
  const verifyUrl = new URL(request.url);
  verifyUrl.search = '';
  MAGIC_LINK_VERIFY_FIELDS.forEach((field) => {
    if (form.has(field)) {
      verifyUrl.searchParams.set(field, form.get(field));
    }
  });
  headers.delete('content-type');
  headers.delete('content-length');
  return {
    request: new Request(verifyUrl.href, {
      method: 'GET',
      headers,
      signal: request.signal,
    }),
  };
}

// The new Request is built from the incoming one's parts rather than cloned
// from it: @hono/node-server hands the app a lightweight stand-in for a
// Request, which only its own copy's Request constructor accepts as input,
// and the dev server loads two copies.
async function handleAuthRequest({ auth, request, clientAddress }) {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_ADDRESS_HEADER);
  if (!type.isNone(clientAddress)) {
    headers.set(CLIENT_ADDRESS_HEADER, clientAddress);
  }
  if (isMagicLinkVerifyPost({ auth, request })) {
    const verify = await getMagicLinkVerifyRequest({ auth, request, headers });
    if (verify.response) {
      return verify.response;
    }
    return auth.handler(verify.request);
  }
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  return auth.handler(
    new Request(request.url, {
      method: request.method,
      headers,
      body: hasBody ? request.body : null,
      duplex: 'half',
      signal: request.signal,
    })
  );
}

export default handleAuthRequest;
export { CLIENT_ADDRESS_HEADER };
