# OfferPlus RenderCV gateway

The web app posts raw UTF-8 YAML to the same origin at `/api/rendercv` with its Supabase access token. The gateway verifies the token with the configured Supabase Auth project. Only the token and public API key go to Auth. A successful response contains a PDF. Clients treat any other result as a failed validation or export.

## Provision before enabling the client

1. Apply `supabase/migrations/20261228010000_rendercv_source.sql` through the usual migration process. It adds one nullable column under the existing owner policies and immutable snapshot grants. Previous rows remain text only. On rollback keep the column and its contents.
2. On a dedicated Linux host with Docker BuildKit, Python 3.12 and a dedicated unprivileged account with its own rootless Docker daemon and delegated cgroup v2 limits, run the following from this directory. Verify that CPU, memory and PID limits are enforced. Never expose the Docker socket to jobs or the web network.

```sh
docker build -t offerplus-rendercv:2.8 .
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements-gateway.txt
# Supply SUPABASE_URL (trusted HTTPS project origin) and SUPABASE_ANON_KEY via the supervisor.
gunicorn --bind 127.0.0.1:8091 --workers 2 --timeout 45 gateway:application
```

3. Route only POST requests for that exact path through the site's TLS reverse proxy to the gateway before the SPA rewrite. Forward Authorization and Content-Length. Set a 64 KiB body limit, keep request and PDF buffers in memory, limit connections and requests per client, and allow 40 seconds for responses. Disable caching, body and header logging, tracing payloads, and disk spooling. Static hosting alone cannot run the gateway. Restrict its outbound traffic to the Auth origin. No service role key is needed.

The image includes RenderCV 2.8, Typst 0.15.2 and rendercv-fonts 0.5.1. BuildKit verifies the SHA-256 of the Typst fontawesome 0.6.0 archive and retains its MIT license at `/app/icons/LICENSE`. Each job seeds an empty cache, suppresses the CLI update check and runs as a non-root user without networking, host mounts or credentials. Docker disables job logging and removes the container. The writable filesystem is a 32 MiB tmpfs. Limits include one CPU, 512 MiB memory, 64 processes, an 18 second CLI timeout and a 5 MiB PDF. A failed job returns a fixed diagnostic. No remote rendering fallback exists.

## Refresh dependency locks

Review updates to the pinned inputs before regenerating the locks with uv. The image and CI use hash-verified wheels only.

```sh
uv pip compile --python-version 3.12 --python-platform linux --generate-hashes --only-binary :all: --no-header --no-annotate requirements.txt -o renderer.lock
uv pip compile --python-version 3.12 --generate-hashes --only-binary :all: --no-header --no-annotate requirements-test.in -o tests.lock
```

## Verify with synthetic documents

After building the image and activating the gateway environment, install the test dependencies and run the tests here.

```sh
python -m pip install --only-binary :all: --require-hashes -r tests.lock
python -m pytest -q
cd ../../frontend
npm ci --ignore-scripts
./node_modules/.bin/playwright install chromium
node scripts/rendercv.mjs
```

The browser harness uses local Vite, synthetic Auth and in-memory REST responses, real version services and disposable renderer jobs. It exercises desktop light and mobile dark layouts. To exercise another synthetic example and save both downloads in a new temporary directory, run `node scripts/rendercv.mjs --stdin < example.yml`. The first output line names the directory. The rich example changes only `cv.name` from Alex Example to Jordan Example. Compare parsed documents, extracted PDF text, page count and a 144 dpi raster with a matching Swelist installation. Use the agent API integration script separately to verify the migration and owner isolation in disposable Postgres.
