# Deploy with Floo

A Lowdefy app builds a [Hono](https://hono.dev) server serving a Vite-built React client. On [Floo](https://getfloo.com) it runs as the same long-lived Node.js server described in [Deploy with Docker](/docker): Floo runs agents' web apps in production, with managed Postgres, sign-in for people and agents, scheduled jobs, file storage, secrets, and logs, all managed through the Floo MCP server and API. Your agent deploys and operates the app for you, so there is no separate Floo dashboard workflow to learn.

###### Build the app image

Run the `init-docker` CLI command in your project to create a `Dockerfile` and `.dockerignore`, as on the Docker page:

```
pnpx lowdefy@6 init-docker
docker build -t my-lowdefy-app .
```

The image contains the built app configuration, the Hono server, and the built client assets, listens on `PORT` (default `3000`), runs as the non-root `node` user, and serves a liveness endpoint at `/api/lowdefy-health`. That is the artifact to deploy to Floo: a self-contained Node.js server with no external build steps at runtime.

###### Deploy through the Floo MCP server

Connect your agent to the Floo MCP server and ask it to deploy the image:

- **MCP server:** `https://api.getfloo.com/mcp` (Streamable HTTP).
- **Auth:** OAuth, or `Authorization: Bearer <your Floo API key>`, with the key supplied as the `FLOO_KEY` environment variable to your agent. Never commit `FLOO_KEY` to your repository.
- **Deploy:** ask the agent to create a Floo app from this repository's `Dockerfile`, deploy the built image, and report the app's public URL once the health check passes.

See the [Floo MCP guide](https://getfloo.com/docs/guides/mcp) for connecting a client and the full tool list. Point Floo's health check at `/api/lowdefy-health` (prepend `config.basePath` when one is set), the same endpoint the Dockerfile `HEALTHCHECK` uses.

###### Secrets and environment variables

Set these in Floo's secrets or environment settings for the app, not in the image (the generated `.dockerignore` excludes `.env` on purpose):

| Variable | Purpose |
| -------- | ------- |
| `PORT` | Port the server listens on (default `3000`). |
| `LOWDEFY_SECRET_*` | App secrets, accessed with the [`_secret`](/_secret) operator. |
| `AUTH_SECRET` | Required when using [Lowdefy Auth](/users-introduction). |
| `BETTER_AUTH_URL` | The app's canonical Floo URL, so auth links and MCP resource URIs use the public `https://` origin. With `auth.email` configured the app refuses to start without it or the current environment's `url`. |
| `LOWDEFY_ENVIRONMENT` | The environment this deployment is, one of `config.environments`; see [Deployment environments](/deployment-environments). |
| `CRON_SECRET` | Bearer token protecting `/api/cron/*` and `/api/detached/*` endpoints. |
| `LOWDEFY_LOG_LEVEL` | Server log level: `debug`, `info` (default), `warn`, `error`. |

If the app uses a database, a Floo managed Postgres database can supply the connection string as a `LOWDEFY_SECRET_*` value, instead of running a separate database host.

###### Public files

Files in your app's `public/` directory are copied into `dist/client` by Vite during the image build and served by the Lowdefy server itself, so they work on Floo with no extra configuration.

###### Scheduled endpoints (cron)

Like a Docker deployment, a long-lived Lowdefy server has no built-in scheduler for API endpoint `schedules`. Use a Floo scheduled job to call the cron route with the `CRON_SECRET` bearer token, on the endpoint's cron expression:

```
curl -H "Authorization: Bearer $CRON_SECRET" https://<your-floo-app-url>/api/cron/<endpointId>
```

Scheduled runs have no logged-in user, so `_user` is `undefined`; write scheduled routines to be idempotent and not depend on a user.

###### Logs and shutdown

The server writes structured JSON logs to stdout, which Floo collects as the app's logs. On shutdown the server handles `SIGTERM` for graceful shutdown: it stops accepting new connections, finishes in-flight requests, and exits, so a Floo redeploy or stop needs no extra wrapper.

###### When Floo does not fit

Streaming agent responses and websocket connections run for as long as the client stays connected. Because Floo runs the app as a long-lived server (not a per-request function), there is no function duration cap to set here: bound agent runs with a `timeout` on the agent or its connection instead, as on the Docker and Node.js pages.
