# Smart detector integration preview
Derived from ZedSuite 1.2.6 (https://github.com/LeZed97/ZedSuite), GPL-3.0. Original detector source retained; modifications: standalone WASM wrapper, removal of native timing and UUID dependency. No ZedSuite branding assets used. Distribution of the combined application requires compliance with GPL and rights to all included components.

GitHub Pages: set Settings > Pages > Source to GitHub Actions. Push to main or run Build Smart Detector and Pages manually. The workflow builds WASM before deploying. No backend is used. This preview has not been compiled in the supplied environment (Rust unavailable). The existing generic scan remains available. Smart map candidates must be verified manually. Row reversal and display orientation are not yet implemented; physical axes may need validation. Do not rely on this preview for calibration changes or flashing.

Test input (not included): 524288 bytes, VAG 038906019JK, Bosch 0281011075, V4.1 signatures at 0x50001 and 0x70001. Evidence consistent with EDC15P. Full detector output not tested.
