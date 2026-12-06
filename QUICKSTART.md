# First local test and demo

Use Node.js 22.13 or newer in the 22.x line, npm and a fresh clone. Installation downloads dependencies and the Prisma engine. The first test and seeded dashboard need no service accounts.

```sh
git clone https://github.com/sev7enITA/policywatcher.git
cd policywatcher
export DATABASE_URL=file:./demo.db
npm ci
npm run check
```

The check type-checks the critical test project, runs the authentication, rate-limit and scraper fallback tests, then checks the renderer and agent controls. It uses local fixtures. The full web test suite runs with `npm test`.

## Browse the seeded dashboard

From that fresh clone, run the following in a POSIX shell. The commands create a dedicated SQLite demo file and a local-only environment file. Seed only this new database. Seeding replaces existing records.

```sh
(
  set -eu
  test ! -e prisma/demo.db
  test ! -e .env
  test ! -e .env.local
  set -C
  printf '%s\n' 'DATABASE_URL=file:./demo.db' 'ALLOW_SEEDED_PUBLIC_DATA=true' > .env
  : > prisma/demo.db
  export DATABASE_URL=file:./demo.db
  npx --no-install prisma db push
  npx --no-install prisma db seed
  npm run dev -- --hostname 127.0.0.1
)
```

Open [the local dashboard](http://127.0.0.1:3000). Stop it with Ctrl+C. To reopen the same demo, run `npm run dev -- --hostname 127.0.0.1` from the clone. The public read views use seeded records. A local demo of the analysis fallback can opt in with `ALLOW_DEMO_AI_FALLBACK=true` in the development environment. The example fixtures and mock analyses are unsuitable for publication.

In a Codespace, use the same commands from `npm run check` onwards after the container finishes installing packages. Forward port 3000 privately. For deployment, use the [operator guide](docs/hostinger-staging-promotion.md).

## Docker Compose

Build from tracked files at the current commit. Docker receives the source snapshot without local environment files or databases. The image includes a disposable seeded SQLite database.

```sh
git archive HEAD | docker build -f .devcontainer/demo.Dockerfile -t policywatcher-local-demo:local -
docker compose --profile demo up
```

Open [localhost:3000](http://127.0.0.1:3000). Stop the container with Ctrl+C. Run `docker compose --profile demo down` to remove its writable demo state.

## Work on a particular component

The commands below run from the checkout root after the web setup above. Each package uses its own lockfile. Install only the tools for the component you are changing.

| Component | Dependencies and first check |
| --- | --- |
| Browser extension | Run `npm run extension:validate`. Load or remove the unpacked extension in the browser's extension manager. See the [extension guide](browser-extension/README.md). |
| Android companion | Run `npm ci --prefix mobile/android-companion` and `npm test --prefix mobile/android-companion`. For native builds install the Android toolchain described in the [companion guide](mobile/android-companion/README.md). |
| Safari wrapper | Use macOS with the Swift and Xcode toolchain specified in the [Apple guide](browser-extension/apple/README.md). Run `swift test --package-path browser-extension/apple`. |
| Renderer | Run `npm ci --prefix renderer` and `npm test --prefix renderer`. The install fetches Chromium. See the [service guide](renderer/README.md). |
| VPS agent | Run `npm ci --prefix vps-agent` and `npm test --prefix vps-agent`. The [agent guide](vps-agent/README.md) covers the separate deployment permissions. |
| Engine worker | The worker uses the web package and its database tooling. Use the [runtime contracts](docs/runtime-boundaries.md) to select the correct database and preview channel. |
