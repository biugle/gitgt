# macOS FX-date: native Dev build only

2026-12-15 13:43:27–13:44:17 UTC+8, Apple Silicon macOS 27.2.1, Node 24.22.3, pnpm 10.20.0, Rust 1.100.1. A separate offline copy matched all 627 source hashes both before and after packaging (manifest SHA-256 `9b28e5c4ea1eaa755ac0c53c7ec569745bbdf2fc21a654fbce79a60929219dd2`). Only dependency caches were brought forward; neither a previous GitGT executable nor a previous app bundle was reused.

`rtk proxy pnpm app:build:dev -- --target universal-apple-darwin --debug --bundles app --ci` exited 0. Stock Dev overlay, no override of version, bundle ID, source or QA instrumentation. GitGT Dev 0.1.10, `dev.gitgt.desktop.development`. Dev initial JS+CSS gzip 39,386 B; total 443,953 B. These are **not** the production asset gate (see the source verification report). Build log digest: `25162da8c520d15536b6c8508a3dfc72565183a5b83e1da2092f69a61b2499bb`.

- Main executable: 71,652,112 bytes, 0755, SHA-256 `7b941194db34ebdb1a32b88820517115e3f18582bea66ff87c1b729e323c0664`.
- Total file bytes: 71,726,608. SHA-256 of the sorted four-file checksum list using bundle-relative names: `9ba5785d2df7f5aa83a4f2c645e50a8ae300c5eb4a05a8d92435dc33392cc0eb`.
- `lipo -archs`: x86_64 and arm64. `codesign --verify --deep --strict --all-architectures` exited 0 and certified the designated requirement. Both slices ad hoc; arm64 CDHash `d2f2c89a509edb8d7ee4e4b11fab0bd43ca877df`, x86_64 CDHash `8bf9a44c6b8235d754045ec0c71a7f73de73633d`. No Developer ID signature, notarization, updater key or installation.

No window was launched. This is a package check only, not Intel execution, Dock, native table alignment, or timing evidence. Before a later authorized launch, verify the bundle checksum and no competing instance of the Dev identifier, and use an isolated test home, preferences and repository. Do not reuse a different build's approval or combine observations across candidates.
