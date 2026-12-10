# Sprocket Web

Unofficial browser-based printing for HP Sprocket 200. Hardware feasibility only; not yet a print application. Target: current desktop Chrome on Apple Silicon macOS, no backend or native helper.

## Run the probe

Hosted (after Pages is enabled): https://finebyte.github.io/sprocket-web/ . Pair printer in macOS Bluetooth settings, close HP phone app, open the page in Chrome, then click Connect and read status. No paper needed; no print or persistent writes. Copy sanitised results to issue #1 with OS/browser/firmware details. Verify battery separately against HP app and repeat connection.

To run locally: `python3 -m http.server 8765 --bind 127.0.0.1` and open http://127.0.0.1:8765/experiments/connection-probe/ .

## Deployment

Settings > Pages > Deploy from a branch > main > / (root). The site is public even if the source repository is private on a qualifying plan. No photos or private logs should be committed. No build or dependencies needed for the probe. If publishing is not available on your plan use localhost.

## Development

[Research](docs/research.md) · [Requirements](docs/requirements.md) · [Architecture](docs/architecture.md) · [Protocol notes](docs/protocol.md) · [Hardware testing](docs/hardware-testing.md). Run `node --test tests/*.test.mjs` (Node 20+). No final licence selected; Apache-2.0 proposed for independently authored implementation. No GPL implementation code imported. Not affiliated with HP. Do not assume compatibility with other models.
