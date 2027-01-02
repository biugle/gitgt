# Third-party sources and notices

The GitGT License applies only to material the licensors may relicense. Contributions
made under MIT without separate relicensing permission remain under MIT. Consult
the relevant revision history and the original MIT terms retained in LICENSE.

The following sources contributed code and UI resources under their own licenses.

- [CodeMirror 6](https://codemirror.net/) provides editing, selection, search and undo. The editor and its runtime dependencies retain their notices in `public/licenses/CodeMirror-and-dependencies.txt`.
- [Prism.js](https://github.com/PrismJS/prism) 1.30.0 supplies offline syntax highlighting. Its MIT notice is distributed at `public/licenses/Prism-MIT.txt`.
- [Appbox](https://github.com/biugle/appbox), snapshot `63f9625d413a8875d03426254297bb0aba9ff0c8`.
- [Tide](https://github.com/ilemon18/tide), snapshot `37f587befb75642f5d3f94341536d14c322e7d58` and Git changes present on 2026-11-30.
- [Aora Bot React](https://github.com/sam70361/aora-bot), package `@aora-bot/react` 0.3.0. GitGT lazy-loads the complete character animation engine for the 小美 companion and retains the MIT license at `public/licenses/AoraBot-MIT.txt`.

Packaged fonts retain their original font data. JetBrains
Mono, Fira Code, IBM Plex Mono, Source Code Pro and Smiley Sans use SIL Open Font License 1.1. The local
license notices are distributed under `public/licenses/`. Their authors are the JetBrains Mono Project
Authors, Fira Code Project Authors, IBM Corp., Adobe Systems Incorporated and atelierAnchor,
respectively. The Plex and Source reserved names remain unchanged. Smiley Sans is the upstream v2.0.1
oblique resource with its native slanted glyphs. Consolas and system font files are not redistributed.

Local Agent logos identify third-party products. See the [sources and trademark notices](src/features/ai/agent-icons/README.md),
[MIT notices](public/licenses/AgentIcons-MIT.txt) and [ZCode license](public/licenses/ZCode-Apache-2.0.txt).

Other interface icons are original geometric SVG. File-type artwork includes Material Icon Theme 5.40.0 under MIT; its notice is retained in `public/licenses/MaterialIconTheme-MIT.txt`. Desktop and website screenshots are captures of GitGT's actual UI,
when configured; no reference application images are presented as GitGT screenshots. Runtime packages
retain their respective package licenses. Developer skills are not shipped in the application.

Project developer workflows adapt Tide's UI-copy and release skills from snapshot
`4a176088a498da05714e81bd75831644765f9a68`, with GitGT-specific commands and scope rules.
The `gitgt-ui-review` design reference adapts Paul Bakaus's
[Impeccable](https://github.com/pbakaus/impeccable), snapshot
`69b9fe284c5f6566bb6766bb6c87e6ee12ea0ce5`, under Apache-2.0. Its source record and full license
are retained beside the skill in `.skillshare/skills/gitgt-ui-review/` and synchronized Codex copies.
No upstream engine, hooks or telemetry is included. Skillshare is optional developer tooling;
Knip runs locally on demand at a pinned version. Neither ships with the application.
