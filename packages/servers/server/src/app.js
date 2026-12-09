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

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { etag } from 'hono/etag';
import { compress } from 'hono/compress';
import { serveStatic } from '@hono/node-server/serve-static';
import { runInCredentialScope } from '@lowdefy/node-utils';

import admitViewSession from './middleware/admitViewSession.js';
import agentHandler from './routes/agent.js';
import allowAnyOrigin from './middleware/allowAnyOrigin.js';
import apiContext from './middleware/apiContext.js';
import apiPageHandler from './routes/apiPage.js';
import appMeta from '../lib/build/appMeta.js';
import authJson from '../lib/build/auth.js';
import authMiddleware from './routes/auth.js';
import clientErrorHandler from './routes/clientError.js';
import createErrorHandler from './middleware/errorHandler.js';
import createLogger from '../lib/server/log/createLogger.js';
import cronForwardHandler from './routes/cronForward.js';
import cronHandler from './routes/cron.js';
import detachedHandler from './routes/detached.js';
import endpointsHandler from './routes/endpoints.js';
import getAuth from '../lib/server/auth/getAuth.js';
import getRequestSurface from './lib/getRequestSurface.js';
import getStrategies from '../lib/server/auth/getStrategies.js';
import getViewOrigins from './lib/getViewOrigins.js';
import lowdefyConfig from '../lib/build/config.js';
import logOtherBuild from './middleware/logOtherBuild.js';
import mcpJson from '../lib/build/mcp.js';
import mcpHandler from './routes/mcp.js';
import mobileConfig from '../lib/build/mobileConfig.js';
import mobileRootHandler from './routes/mobileRoot.js';
import mountMobileWellKnown from './routes/mountMobileWellKnown.js';
import mountOauthDiscovery from './routes/mountOauthDiscovery.js';
import mountPageRoutes from './routes/mountPageRoutes.js';
import noStore from './middleware/noStore.js';
import wellKnownFallbackHandler from './routes/wellKnownFallback.js';
import renderPage from './html/renderPage.js';
import requestHandler from './routes/request.js';
import refuseViewSession from './middleware/refuseViewSession.js';
import requestTimeout from './middleware/requestTimeout.js';
import sentryMiddleware from './middleware/sentry.js';
import stampBuildId from './middleware/stampBuildId.js';
import stampCaller from './middleware/stampCaller.js';
import upgradeIsolationScope from './middleware/upgradeIsolationScope.js';
import usageHandler from './routes/usage.js';
import userHandler from './routes/user.js';
import viewBootHandler from './routes/viewBoot.js';
import viewCors from './middleware/viewCors.js';
import viewRootHandler from './routes/viewRoot.js';
import viewRoutes from './lib/viewRoutes.js';
import createWebsocketHandler from './routes/websocket.js';

const basePath = lowdefyConfig.basePath ?? '';

// Cap how long a single request may run. A request that hangs on an upstream call (DB, SMTP, an
// external API) would otherwise run to the platform's function limit — on serverless (e.g. Vercel
// Fluid) that is billed compute. Configured via `config.requestTimeout` (ms) in lowdefy.yaml;
// defaults to 30s, 0 disables. Agent streaming is exempt below since it is long-lived by design.
const requestTimeoutMs = lowdefyConfig.requestTimeout ?? 30000;

// `serveStaticAssets` is true for the Node server (it serves `dist/client` itself). On a
// platform that serves the built client + public files from a CDN (e.g. Vercel), pass false so
// the request handler skips the Node-only static middleware and only owns the dynamic routes.
// `clientAddressHeader` names the header a platform's edge sets to the client address on every
// request (Vercel's x-real-ip). Without it the Node server resolves the address from the
// connection and config.trustedProxies.
// `runInBackground` takes a promise and keeps the process alive until it settles, without the
// response waiting. Sign-in emails send through it so response time does not reveal which
// addresses are members. A platform that can stop the function once the response ends passes its
// waitUntil (the Vercel entry does); the default suits a process that keeps running.
// `closeWebSocketsBeforeMaxDuration` is set by the Vercel entry, where the function stops at
// config.vercel.maxDuration (60 s when unset, as `lowdefy vercel-output` writes it), so each
// websocket is closed shortly before then (routes/websocket.js).
function createApp({
  serveStaticAssets = true,
  clientAddressHeader,
  closeWebSocketsBeforeMaxDuration = false,
  runInBackground,
} = {}) {
  const app = basePath ? new Hono().basePath(basePath) : new Hono();
  const logger = createLogger({ server: 'lowdefy' });

  // Liveness endpoint for container health checks and orchestrator probes. Registered
  // before all middleware so probes skip auth, session, request logging, and Sentry (Sentry's
  // own request tracing ignores this path, in initSentryServer).
  app.get('/api/lowdefy-health', (c) => c.json({ status: 'ok' }));

  // Each request runs in its own credential scope: what it marks with _credential is scrubbed
  // from every log line written while it is handled.
  app.use('*', (c, next) => runInCredentialScope(next));

  // A WebSocket upgrade gets a Sentry isolation scope of its own before the Sentry middleware
  // writes to it; every other request already has one.
  app.use('*', upgradeIsolationScope());
  app.use('*', sentryMiddleware());

  // An app with an MCP App view answers the view's origin with CORS headers on the
  // routes a view calls, and admits a view session on them. viewOrigins is empty for
  // an app without a view: it sends no CORS header anywhere and admits no view
  // session. Registered before the timeout so its 504 carries the headers too.
  const viewOrigins = getViewOrigins();
  if (viewOrigins.length > 0) {
    const viewCorsMiddleware = viewCors({ origins: viewOrigins });
    viewRoutes.cors.forEach((route) => app.use(route, viewCorsMiddleware));
    viewRoutes.session.forEach((route) => app.use(route, admitViewSession()));
  }

  // Bound request duration so a hung upstream returns an error instead of running to the platform's
  // function limit (cost protection on serverless). Agent streaming is long-lived by design, so it
  // is exempt. Configured via `config.requestTimeout` in lowdefy.yaml (0 disables).
  if (requestTimeoutMs > 0) {
    const timeoutMiddleware = requestTimeout({ timeoutMs: requestTimeoutMs });
    app.use('*', async (c, next) => {
      if (
        c.req.path.includes('/api/agent/') ||
        c.req.path.includes('/api/mcp') ||
        c.req.path.includes('/api/websocket')
      ) {
        return next();
      }
      return timeoutMiddleware(c, next);
    });
  }

  // Next.js compressed responses by default — keep parity, but leave
  // streaming responses (agent SSE) and websocket upgrades uncompressed.
  app.use('*', async (c, next) => {
    if (
      c.req.path.includes('/api/agent/') ||
      c.req.path.includes('/api/mcp') ||
      c.req.path.includes('/api/websocket')
    ) {
      return next();
    }
    return compress()(c, next);
  });

  if (authJson.configured === true) {
    // Construct the BetterAuth instance and strategy verifiers at startup so
    // config errors fail boot instead of the first request, and so the
    // process-memoized singletons capture the base logger rather than the
    // first request's rid-scoped child.
    getAuth({ logger, runInBackground });
    getStrategies({ logger });
  }

  mountOauthDiscovery({
    app,
    auth: authJson.configured === true ? getAuth({ logger }) : null,
  });
  mountMobileWellKnown({ app, basePath, mobileConfig });
  app.all('/.well-known/*', wellKnownFallbackHandler);

  app.use('/api/*', apiContext({ clientAddressHeader }));
  // A view session is refused on every route below that viewRoutes does not list, so
  // a route added here is closed to views by default.
  app.use('/api/*', refuseViewSession());
  // Responses that carry the caller's data are never stored by a browser or proxy cache.
  // Static assets keep their own caching below; the page routes use the same middleware.
  const noStoreMiddleware = noStore();
  [
    '/api/page/*',
    '/api/mobile/root',
    '/api/view/root',
    '/api/user',
    '/api/request/*',
    '/api/endpoints/*',
  ].forEach((route) => app.use(route, noStoreMiddleware));
  // A tab left open across a deploy (or restored from the browser cache) runs
  // the old bundle against this build. Its calls run, and every answer names
  // this build so the tab moves onto it at its next page navigation: see
  // stampBuildId and logOtherBuild.
  ['/api/auth/*', '/api/user', '/api/request/*', '/api/endpoints/*'].forEach((route) =>
    app.use(route, stampBuildId({ buildId: appMeta.buildId }))
  );
  app.use('/api/request/*', logOtherBuild({ buildId: appMeta.buildId }));
  app.use('/api/endpoints/*', logOtherBuild({ buildId: appMeta.buildId }));
  app.use('/api/auth/*', authMiddleware({ logger }));
  // The caller each page, request and endpoint response was answered as: the
  // client reloads when it differs from the caller it renders (stampCaller).
  app.use('/api/request/*', stampCaller());
  app.use('/api/endpoints/*', stampCaller());
  app.use('/api/page/*', stampCaller());
  app.use('/api/mobile/root', stampCaller());
  app.use('/api/view/root', stampCaller());
  // A shell revalidates the pages and root config it keeps with If-None-Match.
  // Registered inside noStore and stampCaller, so a 304 still carries both.
  // Browsers never revalidate a no-store page, so their page responses are
  // left as they were, with no ETag.
  const etagMiddleware = etag();
  app.use('/api/page/*', (c, next) =>
    getRequestSurface(c) === 'mobile' ? etagMiddleware(c, next) : next()
  );
  app.use('/api/mobile/root', etagMiddleware);
  app.all('/api/request/*', requestHandler);
  // Endpoint payloads may carry base64 file content (emitFileContent + CallAPI);
  // cap bodies at 10 MiB to match the agent route.
  app.all('/api/endpoints/*', bodyLimit({ maxSize: 10 * 1024 * 1024 }), endpointsHandler);
  app.get('/api/cron/*', cronHandler);
  app.get('/api/cron-forward/*', cronForwardHandler);
  app.post('/api/detached/*', detachedHandler);
  app.all('/api/client-error', clientErrorHandler);
  app.all('/api/usage', usageHandler);
  app.all('/api/agent/*', bodyLimit({ maxSize: 10 * 1024 * 1024 }), agentHandler);
  app.all('/api/mcp', bodyLimit({ maxSize: 10 * 1024 * 1024 }), mcpHandler);
  app.get(
    '/api/websocket',
    createWebsocketHandler({
      maxDurationMs: closeWebSocketsBeforeMaxDuration
        ? (lowdefyConfig.vercel?.maxDuration ?? 60) * 1000
        : null,
    })
  );
  app.get('/api/page/*', apiPageHandler);
  app.get('/api/mobile/root', mobileRootHandler);
  app.get('/api/user', userHandler);
  // The view routes exist only in an app with an MCP App view. In any other app
  // their paths are not routes, and answer as an unknown path does.
  if (mcpJson.views.configured === true) {
    app.get('/api/view/boot', viewBootHandler);
    app.get('/api/view/root', viewRootHandler);
  }

  // Vite build output (includes public/ via Vite's publicDir copy). Falls
  // through to the page routes when no file matches.
  if (serveStaticAssets) {
    // Vite content-hashes everything under assets/, so a file never changes at
    // its URL. Pages load many small chunks; without this each is re-fetched
    // whenever the browser's heuristic freshness runs out (serveStatic sets
    // Last-Modified but never answers 304).
    app.use('/assets/*', async (c, next) => {
      await next();
      if (c.res.status === 200) {
        c.header('Cache-Control', 'public, max-age=31536000, immutable');
      }
    });
    const staticMiddleware = serveStatic({
      root: './dist/client',
      rewriteRequestPath: basePath ? (path) => path.replace(basePath, '') : undefined,
    });
    // A view loads the client's scripts, stylesheets, fonts and public files from its
    // host's origin, so for an app with a view they may be read from any origin.
    app.use('/*', viewOrigins.length > 0 ? allowAnyOrigin(staticMiddleware) : staticMiddleware);
  }

  app.use('/*', apiContext({ clientAddressHeader }));
  // A page embeds its caller and root config, and a view shows its pages through
  // the /api routes, so a view session is refused on the page routes as well.
  app.use('/*', refuseViewSession());
  // Registered after the static middleware, which answers a file without calling next().
  app.use('/*', noStoreMiddleware);
  mountPageRoutes({ app, basePath, renderPage });

  app.onError(createErrorHandler({ basePath, logger }));

  return app;
}

export default createApp;
