# MotorCoreOS 4.6.0 Rust/WASM integration R3
Source distribution, not a compiled release. Original ZedSuite detector modules for EDC15P, EDC15VM, EDC16U1/U31/U34 are included. GPL-3.0 license is in smart-detector/LICENSE. Ensure rights and GPL compliance for the combined distribution before public deployment.

1. Push project contents to main in your GitHub repository. Preserve .github/workflows.
2. Settings > Pages > Source > GitHub Actions. Existing CNAME retained; verify it belongs to your repository.
3. Actions > Build Smart Detector and Pages > Run workflow. Build, native tests, WASM smoke test and deployment run in order. If a step fails, deployment stops.
4. For local testing without Rust, download the MotorCoreOS-web-ready artifact from the successful build job, extract it and run START-LOCAL.bat. Open http://localhost:8000. Use Map Finder > Smart ECU.

The original Polo BIN is not distributed. No Rust toolchain or network access was available during preparation, so native compilation, WASM compilation and actual Rust scan of the Polo file are unverified. JS adapter, HEX codec, structural map finder tests and JS syntax checks passed. Browser UI not tested. Map candidates require independent validation. Row reversal is applied to the table only; 3D/2D display uses raw file order. Selector metadata is retained but no selector editor is implemented. Unsupported map data types/dimensions are filtered by the adapter. Do not use unverified definitions for ECU changes.
