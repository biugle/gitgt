# Security

Report a suspected vulnerability privately through the repository's GitHub Security → Advisories →
Report a vulnerability flow when enabled. Do not put credentials, private configuration or exploit
details in a public issue. Maintainers should enable private vulnerability reporting in GitHub.

Describe affected versions, reproduction, impact and a minimal demonstration.

Updates require HTTPS and Tauri signature verification. Keep updater private keys and OS signing
credentials in CI secrets. GitGT uses its own application identifier and release repository. Settings
imports are bounded JSON data and never execute code; the native bridge exposes minimal commands only.
