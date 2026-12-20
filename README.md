# Meehl Solutions pack station

Private shipping, receiving and stock station for Meehl Solutions, run as one Cloudflare Worker (`meehl-pack`).

- `/` is the ship station: Pack, Identify, Orders (batch ship and pick lists), Pickups, Sell, Shipped, Barcodes and Stock.
- `/receive` is the receiving page, with Receive and Count modes.

It talks to the ShipStation v2 API and the Squarespace Inventory and Orders APIs. Its data is stored in a KV namespace bound as `PACK_KV`.

## Layout
- `dist/_worker.js` is the deployable worker, a single file. The pages are embedded in it as `PAGE`, `RECV_PAGE` and `COMMON_JS`.
- `dist/index.html`, `dist/receive.html` and `dist/common.js` are the built pages.
- `src/` holds the feature sources, which are inserted into `index.html`, plus `receive.src.html` and `common.src.js`.
- `tools/rebuild3.py` puts `src/*.src.js` into `index.html` and rewrites `PAGE` in `_worker.js`. Its paths point at the original build folder, so adjust `P` before running it.
- `tests/` holds Playwright mock tests. They run the worker with faked ShipStation and Squarespace responses, and the paths inside them are from the build machine.

## Deploy
Open Cloudflare, go to Workers & Pages, then meehl-pack, then Edit code. Paste `dist/_worker.js` and press Deploy. Deploying this way keeps the bindings, cron and secrets.

The worker needs these secrets, which are set in Cloudflare and never in this repo:
- `PACK_PIN`
- `SHIPSTATION_API_KEY`
- `SQUARESPACE_API_KEY`
- optional: `QZ_CERT` and `QZ_PRIVATE_KEY`
- optional: `SHIPSTATION_V1_KEY` and `SHIPSTATION_V1_SECRET` (ShipStation v1 API key and secret). With them, Refresh and F9 also ask ShipStation to pull new orders from the stores (at most once a minute).

Binding: `PACK_KV`. Cron: `*/2 * * * *`, which runs the Botnia backorder sweep.

See `SETUP.md` for printer and QZ Tray setup.

## Deploy from GitHub (connected 2026-12-17)
In Cloudflare, go to Workers & Pages, then meehl-pack, then Settings, then Build. Choose Connect, pick this repo and branch `main`, and leave the build command empty. The deploy command is `npx wrangler deploy`. From then on, every push to `main` deploys `dist/_worker.js` using `wrangler.toml`, which sets the KV binding and the cron. Secrets stay in Cloudflare.

From a PC with Node.js installed: `npx wrangler login` and then `npx wrangler deploy` in this folder.
