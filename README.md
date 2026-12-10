# Sprocket Web

Unofficial browser-based HP Sprocket 200 printing. Feasibility stage; no printing yet.

## Run
After enabling GitHub Pages from main / (root), open https://finebyte.github.io/sprocket-web/ in desktop Chrome. Use the [BLE probe](https://finebyte.github.io/sprocket-web/experiments/ble-probe/) (macOS Classic pairing not required), close the HP mobile app, click Connect via BLE and read status. No paper is required. Copy the diagnostic log to issue #1 and include OS/browser/firmware versions, and battery reading from HP app for comparison.

Local alternative: python3 -m http.server 8765 --bind 127.0.0.1 then open http://127.0.0.1:8765/.

Tests: node --test tests/*.test.mjs (Node 20+).

See [research](docs/research.md), [architecture](docs/architecture.md), [protocol](docs/protocol.md), [requirements](docs/requirements.md) and [hardware testing](docs/hardware-testing.md). No final licence selected; Apache-2.0 proposed. No GPL implementation code imported. Not affiliated with HP.

## Paper budget
Aim for one useful photo as the only dedicated physical acceptance attempt; a second requires fresh operator approval and passing paper-free regression tests. No automatic retries or live print commands in dry-run. See [paper-conserving test gates](docs/hardware-testing.md).
