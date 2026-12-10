# Sprocket Web

Unofficial local browser printing for HP Sprocket 200. **[Open the application](https://finebyte.github.io/sprocket-web/)** in desktop Chrome. No native driver, server or account required. Not affiliated with HP.

## Everyday use
1. Switch on the printer, ensure paper is loaded, close the HP phone app and other probe tabs.
2. Select, drop or paste a photo; choose Fit/Fill, rotation and explicit white border (default 3 mm).
3. Optionally apply a local calibration profile. Neutral is default; the scan-based preset (96% X, 97% Y, -0.2 mm X, -0.6 mm Y) is provisional and based on one device's first print, not a universal correction.
4. Check printer or simulate the exact encoded 640x1002 JPEG without paper. Print one copy only when wanted, confirm the print dialog, wait for physical ejection.
5. Confirm the previous physical print and verify idle/empty queue before another job. The app recognizes the accepted marker from v0.10; confirm that the already printed photo ejected from the same device. Unknown outcomes remain blocked. Do not clear browser storage or bypass the lock using another browser/profile.
   
Install via Chrome if offered. Offline shell is intended for local preparation and simulation; browser installation/offline behavior still requires end-user verification. Photos stay on device; only layout settings and job state are saved locally.

## Development
Static ES modules, no runtime dependencies or build step. Local: python3 -m http.server 8765 --bind 127.0.0.1; visit http://127.0.0.1:8765/. Tests: node --test tests/*.test.mjs (Node 22 recommended). GitHub Pages deploys main root. Experimental [BLE probe](experiments/ble-probe/), [serial probe](experiments/connection-probe/), [virtual lab](experiments/dry-run/) and [first-print page](experiments/live-print/) retained for historical evidence, not normal use.

## Evidence and limits
v0.10 printed 102150 bytes in 43 seconds on the physical Sprocket 200 using single BLE frames <=244 bytes and the shared sender. Exactly one dedicated acceptance print used; no further test prints requested. New application uses the same commands and sender; physical operation of the new UI and scan calibration remain untested. No claim of statistically demonstrated reliability. Do not automatically retry. Unknown outcome needs review.

[Research](docs/research.md) · [Requirements](docs/requirements.md) · [Architecture](docs/architecture.md) · [Protocol](docs/protocol.md) · [Paper budget](docs/hardware-testing.md). No final open-source licence selected; Apache-2.0 proposed, no GPL implementation code copied.
