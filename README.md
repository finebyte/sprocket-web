# Sprocket Web — v0.4.1

Unofficial local browser printing for HP Sprocket 200. **[Open the app](https://finebyte.github.io/sprocket-web/)** in desktop Chrome. No native driver, server, account or photo uploads. Not affiliated with HP.

## Studio
- Photo editor: choose, paste, or drop; fit/fill, direct pan and zoom, rotation, flip, brightness, contrast, saturation, monochrome, quick enhancement preset, undo/redo, white border presets and precise border slider, optional caption.
- Layout studio: 2/3/4-photo layouts, individually adjusted images, text label sheets with nominal width/height/gap, local QR stickers (UTF-8, up to 105 bytes), named reusable layout templates. Save exact 640 × 1002 JPEG.
- Printer settings: browser-permission-based remembered devices, per-device locally saved calibration; neutral by default, optional provisional scan preset (96% X, 97% Y, −0.2 mm X, −0.6 mm Y).
- Local history: up to 200 resolved attempts with device, timestamp, layout type, byte count, and user-confirmed outcome. No photo, caption, label or QR payload stored. Templates save geometry/style only; no personal text.
- QR codes are locally encoded (versions 1–5, ECC L); scan the preview before use. Physical QR readability and label dimensions depend on printer calibration and have not been validated.

## Printing
1. Choose and edit a layout; review actual encoded JPEG.
2. Print one copy. If selecting a new printer changes calibration, review the updated preview before proceeding.
3. The app checks battery, idle state and empty queue, checks again and sends the proven BLE transfer.
4. After transfer acceptance, wait for physical ejection. Confirmation is optional: the next intentional print checks the same printer is idle with an empty queue and at least ten seconds have elapsed since acceptance; the history records the transfer, not verified physical output. For failed/uncertain transfers, inspect/power-cycle the same printer and explicitly resolve the outcome; no replay. New print jobs require fresh confirmation.
   
A pending job is bound to the browser-granted Bluetooth device ID and uses the shared origin lock, including the historical v0.10 one-shot marker. A legacy accepted marker can be migrated only with explicit same-printer physical confirmation and read-only readiness check. Do not bypass locks with a new profile or clear storage. Permission restoration through getDevices is browser-dependent; choose again if needed.

## Development
Static ES modules; no runtime dependencies or build step. Local: python3 -m http.server 8765 --bind 127.0.0.1. Node tests: node --test tests/*.test.mjs. Browser tests: npm install --no-save --no-package-lock playwright@1.56.1 jsqr@1.4.0; npx playwright install chromium; node tests/browser-flow.mjs. Tests use fake Bluetooth only, and independently decode QR matrices and actual encoded preview. GitHub Pages serves main root. Install/offline shell provided, browser-specific behavior may vary.

## Evidence and limits
v0.10 successfully printed 102150 bytes in 43 seconds on real hardware using single BLE frames <=244 bytes. v0.4 preserves the sender and transport. No additional physical test prints requested or initiated. New layout/calibration and the new recovery UI are not physically validated. Keep print count one and no automatic retries. Quick enhance is a fixed adjustment preset, not AI or automatic image analysis. No batch copies, firmware writes, cloud integrations or QR secret persistence.

[Architecture](docs/architecture.md) · [Requirements](docs/requirements.md) · [Protocol](docs/protocol.md) · [Paper budget](docs/hardware-testing.md). No final open-source licence selected; Apache-2.0 proposed; no GPL code copied.

### v0.4.1
One-click printing; no redundant pre-print modal. Loaded preview uses nominal CSS 50.8 × 76.2 mm paper geometry, without the grey drop zone. CSS mm are not guaranteed actual physical screen size. New-printer calibration still requires preview review. Accepted transfers are recorded as physically unconfirmed unless the operator marks them printed. Uncertain transfers still require explicit recovery. No additional test sheet required.

## v0.5.0 — Pre-cut sticker paper
Choose Paper type: standard full sheet, two rounded squares (33 mm), or two circles (33 mm). Each sticker supports photo (independent crop, zoom, rotation and adjustments), text, QR code, or an explicitly blank slot. Copy a sticker to the other slot. Cut and safe-area guides are SVG overlays only; the exported/printed 640×1002 JPEG contains artwork and bleed, never the guides. Default provisional die: centre X 25.4 mm, first centre Y 19.05 mm, pitch 38.1 mm, square radius 3 mm (estimated), bleed 1 mm and safe inset 2 mm. Adjust and save under Paper measurements; geometry is stored per paper type, separate from printer alignment saved per printer/paper combination. Existing full-sheet calibration remains unchanged. Canon circle media is not verified compatible with HP Sprocket 200. No factory die-position or physical alignment claims until blank sheet scans and subsequent ordinary use. No additional dedicated test sheets.
