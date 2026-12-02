# Sources

GitGT uses the [Appbox](https://github.com/biugle/appbox) platform shell and the desktop UI palettes,
font choices and Git implementation from [Tide](https://github.com/ilemon18/tide). Both are MIT licensed. Their copyright notices are retained in
LICENSE. SourceTree screenshots supplied for this task were used as interaction references; SourceTree
code, trademarks and image assets are not distributed with GitGT.

- Appbox source snapshot: `63f9625d413a8875d03426254297bb0aba9ff0c8`.
- Tide source snapshot: `37f587befb75642f5d3f94341536d14c322e7d58`, including the Git changes present
  in its working directory on 2026-11-30.
- Migrated Tide domains: `src/features/git/`, `src-tauri/src/commands/git*.rs`, blame, selected Git
  process support, paths, errors, and Git-only limits/defaults. Editor, AI, Markdown and PTY modules
  are excluded. Git Actions retain their bounded process executor.
- Tide UI migration: compact desktop/settings conventions and the 21 UI palettes under `src/theme/`.
  Only palette UI colors and preview metadata are copied; editor and terminal theme adapters remain
  excluded. The Appbox sample UI is replaced by this Tide visual vocabulary.

Packaged fonts are reused from the supplied Tide source without changing their font data. JetBrains
Mono, Fira Code, IBM Plex Mono, Source Code Pro and Smiley Sans use SIL Open Font License 1.1. The local
license notices are distributed under `public/licenses/`. Their authors are the JetBrains Mono Project
Authors, Fira Code Project Authors, IBM Corp., Adobe Systems Incorporated and atelierAnchor,
respectively. The Plex and Source reserved names remain unchanged. Smiley Sans is the upstream v2.0.1
oblique resource with its native slanted glyphs. Consolas and system font files are not redistributed.

Icons are original geometric SVG. Desktop and website screenshots are captures of GitGT's actual UI,
when configured; no reference application images are presented as GitGT screenshots. Runtime packages
retain their respective package licenses. Developer skills are not shipped in the application.
