# GitGT: selected detail references after same-SHA changes (MAC-REF-01)

Scope: isolated ARM64 frontend regression. This is not native acceptance or a rerun of the original native C evidence.

- Baseline C manifest (612 files): `41a4a53dd8bd88f1d496d6b52d288382eec9ad6026835d83f9371cf5d14dfa42`.
- C + references manifest (612 files): `1657d939ab383bae54551b73311ce67e2213b1c31af7c973b13055c6b302b47b`.
- Patch SHA-256: `bd56fbca5c210a886338f78bdbe15daaffa58b6050f729c8b88ce59bc3b11072`. Only GitGraphView.tsx (+16/-11) and its test (+158). Applying the patch to an independent copy of 624-file candidate `58048277` changed precisely those files and produced `1e0ba96057268dc7e77164ad3820e6c0b268a12b08c14fe710c120cd87aa8481` before any other patches.

## Why and what changed

A commit SHA does not bind mutable HEAD, branch, remote or tag names. Rust already computes a snapshot over all reference records **before** display filtering, plus HEAD, branch and source names. A new complete page refreshes this token. The component now loads detail against root + selected SHA + snapshot. It reuses content and parent selection for the same SHA but withholds stale labels and their copy button. It never substitutes visible row labels. Read cancellation and disposal reject late responses. Changing the selected SHA, hiding/reclaiming the view, or remounting it still drops or revalidates the stored detail. There is no extra watch loop, Rust capability, or IPC endpoint.

## Checks

| Check                                        | Observation                                                                                                                                                                                                                                                                |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline reproduction                        | Red: after checkout the selected detail still showed only the local and remote tracking branches, missing HEAD.                                                                                                                                                            |
| Checkout and fetch (G10/G12 support)         | Green: HEAD appears without changing selection. A remote ref missing from the filtered row is correctly included, and then disappears after the simulated fetch refresh.                                                                                                   |
| Manual refresh and copy                      | Changed snapshot removes old HEAD; copied labels contain only the local branch and new tag. No full-detail reread on scroll or an unchanged snapshot.                                                                                                                      |
| Cancellation and diff                        | While the older request was pending the copy button was absent. The delayed result was cancelled and ignored; original body, second parent and corresponding diff remained selected.                                                                                       |
| Focused component suites                     | `vitest run --maxWorkers=1 GitGraphView gitGraphState GitWorkspace gitGraphLayout`: 4 files, 78/78 pass. `tsc --noEmit` and Prettier check for both changed files pass.                                                                                                    |
| Extra transient session test (not committed) | 1/1 pass in a separate scratch harness: restoring a tab from a stale handoff and then receiving a fresh page cancels the handoff detail; switching SHA during a read rejects late labels; focus after memory reclamation re-reads the same SHA even for the same snapshot. |
| Integrity                                    | Whitespace-strict reverse and fresh forward apply checks pass. The original candidates and native synthetic reproduction remain untouched.                                                                                                                                 |

Native G10/G12, combined-source gates and Windows are not marked passed from this component run. Rerun those using the final candidate.
