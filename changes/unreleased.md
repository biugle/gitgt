# Unreleased

- Validate Node, the pinned pnpm version, and the MSVC/Windows SDK before Windows Dev or packaging. Keep nested Tauri commands on the same Node runtime and resolve linker/SDK tools from the active Visual Studio environment.
- Show the selected history row's commit summary immediately, load full details and changed files concurrently, start the diff as soon as its file path is available, and ignore results from superseded selections.
- Batch current and parent blob-size checks into one Git request. A Windows `ds-web` sample reduced this preflight by about 145 ms; older Git versions retain the existing fallback.
- Reduce redundant Git process launches during repository activation and avoid locking the global toolbar for optional background Fetch.
- Skip unrelated working-tree status reads for explicit Fetch. Refresh history once required Fetch/Pull status and ref snapshots are current.
- Avoid starting Windows `taskkill` after an owned Git process has exited; suppress helper output while preserving cancellation of live process trees.
- Limit parallel Rust test execution to four threads on high-core Windows hosts; keep application read deadlines unchanged. Fix isolated acceptance-repository setup for strict `safe.bareRepository` configurations.
- Document Windows source-development prerequisites, PowerShell Node/pnpm paths, generated platform window configuration, and the official RTK source.
- Add a reusable Windows performance checklist covering source-Dev reproduction, latency/resource measurements, Git-state recovery, and disposable Fetch/Pull fixtures.
