# Research
- [openZinkBooth](https://github.com/oliexdev/openZinkBooth) GPL-3.0 Android implementation; do not copy code before licensing decision.
- [Protocol specification](https://github.com/oliexdev/openZinkBooth/wiki/Sprocket-200-Bluetooth-Protocol) reverse-engineered framing and commands.
- [Native macOS RFCOMM experiment](https://lilting.ch/en/articles/hp-sprocket-200-rfcomm-print-speedup): SPP channel 2; approximately 5.38 seconds to transfer 140 KB vs 60 seconds BLE; not browser measurements.
- [Chrome Serial over Bluetooth](https://developer.chrome.com/blog/serial-over-bluetooth/): SPP through Web Serial, secure context, user gesture.
- [Chromium issue](https://issuetracker.google.com/issues/569041183): macOS SDP timeout report, resolution unverified.
Browser hardware compatibility remains unproven. No native driver or backend required if the SPP probe works.
