# PR #1141 Final Verification Report — Open in an Editor (Design v2)

This package responds directly to the maintainer's review feedback and seven suggested acceptance criteria for PR #1141 (`feat/editor-agent-workflow`).

- **Repository:** `accordproject/template-playground` (fork PR branch `feat/editor-agent-workflow`)
- **Latest pushed application commit:** `616c81d` (`fix(design-v2): correct saved editor instructions and message handling`)
- **BEFORE baseline (screenshots & console comparison):** `2bd1e5d` (`fix(design-v2): improve deploy editor workflow`) — prior to the saved-state copy fix and `message.useMessage()` migration
- **AFTER state (screenshots, measurements, console, tests & build):** Working tree matching pushed commit `616c81d`
- **Excluded files:** `pr_fixes.diff` is intentionally excluded from this package and untouched.
- **No application source code was modified** while preparing this documentation package.

---

## Executive Summary

| # | Maintainer Acceptance Criterion | Status | Key Note |
| --- | --- | --- | --- |
| 1 | Deploy card dimensions (`1440 × 900`, `dpr: 1`) | **PASS** | `324 × 248 px` before and after saving (`0 px` height change); identical to all 3 sibling cards on the row |
| 2 | VS Code for the Web (`vscode.dev`) | **PASS** | Manually verified on Windows + Chrome; Explorer showed `AGENTS.md`, `model/`, `text/`; files opened and inspected |
| 3 | Desktop VS Code | **PARTIAL** | Windows (VS Code `1.151.1`): **PASS**; extension recommendation confirmed vs installation not separately verified; macOS: **NOT TESTED** |
| 4 | Claude Code | **BLOCKED** | Claude Code `2.1.357` launched & trust accepted (**PASS**), but `AGENTS.md` / prompt test blocked by org usage-credit restriction |
| 5 | Firefox and Safari fallback | **PARTIAL** | Simulated fallback (without `showDirectoryPicker`): **PASS**; native Firefox and Safari browsers: **NOT TESTED** |
| 6 | Copyable terminal commands | **PASS** | PowerShell & Bash/Zsh clipboard copy verified in Chromium; quoting edge cases verified by unit tests (not every live shell/browser pair executed) |
| 7 | Keyboard and screen-reader accessibility | **FAIL** | Keyboard modal initial focus stayed outside `[role="dialog"]` and first `Escape` did not close modal (**FAIL**); screen reader: **NOT TESTED** |

---

## 1. Maintainer's Seven Acceptance Criteria

### Criterion 1 — Deploy card dimensions

- **Requirement:** Keep the `Open in an editor` card compact and aligned with neighbouring Deploy cards at `1440 × 900` CSS pixels without expanding awkwardly after saving.
- **Verification method:** Automated DOM measurement (`Element.getBoundingClientRect()`) in headless Chromium after verifying `window.innerWidth === 1440`, `window.innerHeight === 900`, and `devicePixelRatio === 1`.
- **Browser / OS / Editor:** Headless Chromium (`dpr: 1`) on Windows.
- **Actual result:**

| State | `Open in an editor` (`W × H`) | Sibling cards on same row (`W × H`) | Position (`top`, `left`) | Height change |
| --- | --- | --- | --- | --- |
| BEFORE saving (`2bd1e5d`) | `324 × 248 px` | `Download template archive`, `Deploy to an APAP server`, `Embed in your app` — all `324 × 248 px` | `top: 523.55`, `left: 416` | — |
| BEFORE after saving (`2bd1e5d`) | `324 × 248 px` | All `324 × 248 px` | `top: 523.55`, `left: 416` | `0 px` |
| AFTER saving (`616c81d`) | `324 × 248 px` | All `324 × 248 px` | `top: 523.55`, `left: 416` | — |
| AFTER after saving (`616c81d`) | `324 × 248 px` | All `324 × 248 px` | `top: 523.55`, `left: 416` | `0 px` |

- **Status:** **PASS**
- **Evidence:** `screenshots/before-deploy-unsaved-1440x900.png`, `screenshots/before-deploy-saved-1440x900.png`, `screenshots/after-deploy-unsaved-1440x900.png`, `screenshots/after-deploy-saved-1440x900.png`, `evidence/before-evidence.json`, `evidence/after-evidence.json`.
- **Remaining limitation:** Verified at `1440 × 900` (`dpr: 1`) only; other desktop resolutions/zoom levels were not measured in this run. The card does grow/wrap naturally at narrower breakpoints as governed by CSS grid rules.

---

### Criterion 2 — VS Code for the Web

- **Requirement:** A first-time user can save a template folder from Deploy, open it in `https://vscode.dev`, and inspect the generated template files using only the on-screen guidance.
- **Verification method:** Manual hands-on walkthrough + automated export/link checks (Playwright & Chromium).
- **Browser / OS / Editor:** Google Chrome on Windows; VS Code for the Web (`https://vscode.dev`).
- **Actual result:**
  1. Started from the **Deploy** step.
  2. Saved the generated template as a local folder.
  3. Opened VS Code for the Web at `https://vscode.dev`.
  4. Chose **File > Open Folder**.
  5. Selected the generated local folder.
  6. Verified the Explorer displayed `AGENTS.md`, `model/`, and `text/`.
  7. Opened and inspected `text/grammar.tem.md` and `model/model.cto`.
  8. Inspected `sample.json` and `package.json`.
  - Automated check also confirmed the modal link points to `https://vscode.dev` (`target="_blank"`, `rel="noopener noreferrer"`), and that saved-state copy no longer says `"Save the template as a folder first."`
  - What the user sees beyond the on-screen instructions: standard browser folder-access permission prompt inside `vscode.dev`, and the need to locate the saved folder inside its parent directory (since browsers using the File System Access API only expose the parent folder name, not its full filesystem path).
  - Exact click count: **not recorded precisely** in this report to avoid fabricating a count.
- **Status:** **PASS**
- **Evidence:** Candidate manual verification on Windows + Chrome; automated export inventory in `evidence/after-evidence.json` (`AGENTS.md`, `model/model.cto` + 8 bundled `@models.accordproject.org.*` `.cto` files, `text/grammar.tem.md`, `sample.json`, `request.json`, `package.json`, `.vscode/extensions.json`); modal screenshot `screenshots/after-instructions-modal-1440x900.png`.
- **Remaining limitation:** Verified in Chrome on Windows only. First-time users still need to know where their chosen parent directory lives on disk when picking the folder in `vscode.dev`.

---

### Criterion 3 — Desktop VS Code

- **Requirement:** Opening the generated folder in Desktop VS Code displays the template structure cleanly and recommends the Accord Project (Concerto) extension.
- **Verification method:** Manual hands-on test on Windows + automated inspection of exported `.vscode/extensions.json` + automated clipboard copy check.
- **Browser / OS / Editor:** Chrome / Windows; **VS Code Desktop `1.151.1`**.
- **Actual result:**
  - Generated template folder opened cleanly in **VS Code Desktop `1.151.1`**.
  - Explorer displayed `AGENTS.md`, `model/`, and `text/`.
  - `.vscode/extensions.json` is exported with:
    ```json
    {
      "recommendations": [
        "accordproject.concerto-vscode-extension"
      ]
    }
    ```
  - **Recommendation vs. installation distinction:** The Accord Project (Concerto) extension recommendation configuration in `.vscode/extensions.json` and the recommendation itself were confirmed manually during the Windows VS Code Desktop check. Installing the extension from the Marketplace and exercising its language features end-to-end were **not** separately verified and are **not** claimed here.
  - **macOS:** **NOT TESTED** (the modal includes a collapsible `<details>` hint explaining `Shell Command: Install 'code' command in PATH` for macOS, but macOS execution was not tested).
- **Status:** **PARTIAL** *(Windows Desktop VS Code workflow: **PASS**; extension installation: not separately verified; macOS: **NOT TESTED**)*
- **Evidence:** Candidate manual verification in VS Code Desktop `1.151.1`; exported `.vscode/extensions.json` recorded in `evidence/after-evidence.json` (`src/agent-context/extensions.json`); copyable `code` commands recorded in `evidence/after-evidence.json`.
- **Remaining limitation:** macOS (`code` CLI setup flow and `File > Open Folder`) is **NOT TESTED**, and extension installation/runtime behavior after accepting the recommendation was not separately recorded.

---

### Criterion 4 — Claude Code

- **Requirement:** A user can launch Claude Code inside the saved template folder and have it use `AGENTS.md` to understand and work with the template.
- **Verification method:** Manual CLI launch and prompt attempt on Windows.
- **Browser / OS / Editor:** Windows terminal; **Claude Code `2.1.357`**.
- **Actual result:**
  - **Launch: PASS** — Claude Code `2.1.357` launched successfully from the generated project folder, and the workspace trust prompt was accepted.
  - **Attempted prompt:** `"what is this project?"`
  - **Prompt / `AGENTS.md` result: BLOCKED** — Claude Code returned the organization usage-credit restriction:
    > `Your organization is out of usage credits for Claude Code`
  - No claim is made that Claude Code read `AGENTS.md`, understood the template layout, or completed any prompt.
- **How a user can try it** (replace `consulting-agreement-5` with the actual saved folder name shown in the instructions modal):
  - **Windows PowerShell** (from the parent directory):
    ```powershell
    cd -LiteralPath 'consulting-agreement-5'; if ($?) { claude }
    ```
  - **Bash / Zsh** (from the parent directory):
    ```bash
    cd 'consulting-agreement-5' && claude
    ```
- **Status:** **BLOCKED** *(Launch & trust prompt: **PASS**; `AGENTS.md` instruction-following & prompt completion: **BLOCKED**)*
- **Evidence:** Manual Windows CLI session with Claude Code `2.1.357`; generated `AGENTS.md` preview verified in `evidence/after-evidence.json`; copyable Claude Code commands visible in `screenshots/after-instructions-modal-1440x900.png`.
- **Remaining limitation:** Cannot confirm whether Claude Code reads and follows `AGENTS.md` until tested with an account that has available usage credits.

---

### Criterion 5 — Firefox and Safari fallback

- **Requirement:** On browsers without the File System Access API (`showDirectoryPicker`), explain the limitation clearly, download a `.cta` archive, and tell users how to extract and open it.
- **Verification method:** **Simulated** fallback in headless Chromium by deleting `window.showDirectoryPicker` before loading the page.
- **Browser / OS / Editor:** Headless Chromium (simulating unsupported API) on Windows. **Real Firefox and Safari browsers were NOT tested.**
- **Actual result:**
  - When `window.showDirectoryPicker` is absent, clicking **View editor instructions** displays fallback guidance for all three targets (none containing `"Save the template as a folder first"`):
    - **VS Code for the Web:** `"Firefox and Safari cannot open local folders in VS Code Web. Save the .cta file (a ZIP archive), unzip it (or rename .cta to .zip and extract), then open the extracted folder in Desktop VS Code or Claude Code."`
    - **Desktop VS Code:** `"The downloaded .cta is a ZIP archive. Unzip it (or rename .cta to .zip and extract), then open the extracted folder in Desktop VS Code (File > Open Folder)."`
    - **Claude Code:** `"The downloaded .cta is a ZIP archive. Unzip it (or rename .cta to .zip and extract), open a terminal inside the extracted folder, and run claude."`
  - Clicking **Save as folder** triggers download of `consulting-agreement.cta` and displays the warning toast explaining how to unzip `.cta` and open the extracted folder.
- **Status:** **PARTIAL** *(Simulated fallback behavior: **PASS**; native Firefox and Safari browser testing: **NOT TESTED**)*
- **Evidence:** `evidence/after-evidence.json` (`fallbackCheck`), plus unit test `'downloads a .cta and explains when the browser cannot save folders'` in `src/tests/components/designV2/DeployView.test.tsx`.
- **Remaining limitation:** Simulated in Chromium only. Native Firefox (Windows/macOS) and Safari (macOS) download dialogs, permissions, and archive handling are **NOT TESTED**.

---

### Criterion 6 — Copyable terminal commands

- **Requirement:** Provide safe, copyable, shell-specific commands for opening the saved folder in Desktop VS Code or starting Claude Code, including quoting for spaces, apostrophes, and special characters.
- **Verification method:**
  - **Automated unit tests (`buildSavedFolderCommands`):** Verified quoting logic for spaces, double quotes, single quotes, `$HOME`, backslashes, backticks, ASCII apostrophes (`'`), curly apostrophes (`U+2018`/`U+2019`), combined apostrophes, and leading hyphens (`-leading-hyphen`).
  - **Automated Chromium clipboard check:** Clicked all four **Copy** buttons inside the saved instructions modal and read back the clipboard via `navigator.clipboard.readText()`.
- **Browser / OS / Editor:** Headless Chromium on Windows (clipboard read); Vitest/Node (quoting unit tests).
- **Actual result (clipboard values verified for saved folder `consulting-agreement`):**
  - **Windows PowerShell — VS Code:** `code 'consulting-agreement'`
  - **Windows PowerShell — Claude Code:** `cd -LiteralPath 'consulting-agreement'; if ($?) { claude }`
  - **Bash/Zsh — VS Code:** `code 'consulting-agreement'`
  - **Bash/Zsh — Claude Code:** `cd 'consulting-agreement' && claude`
  - Failure handling when clipboard write rejects is covered by unit test `'reports clipboard failures when copying a saved command'` (`messageApi.error(DEPLOY.commandCopyFailed)`).
  - Note on visual wrapping: inside the PowerShell Claude Code code pill at `1440 × 900`, `claude }` visually wraps onto a second line, though the copied clipboard string is the exact single-line command.
- **Status:** **PASS**
- **Evidence:** `evidence/after-evidence.json` (`copiedCommands`), `screenshots/after-instructions-modal-1440x900.png`, `src/tests/components/designV2/DeployView.test.tsx` (quoting & copy-button tests).
- **Remaining limitation:** Live execution across every shell/browser combination (e.g., native bash on Linux/macOS, zsh on macOS, PowerShell 5.1 vs 7 with every special-character folder name) was **not** manually executed in this automated run — special-character quoting is verified by unit tests rather than live execution in each shell.

---

### Criterion 7 — Keyboard and screen-reader accessibility

- **Requirement:** The Deploy editor card and instructions modal are operable via keyboard (focus moves into modal, `Escape` closes it, focus returns to trigger) and usable with screen readers.
- **Verification method:** Automated Playwright keyboard/focus check in headless Chromium (`after-evidence.json`), plus semantic role/label checks in Vitest & Playwright. **No real screen reader was run.**
- **Browser / OS / Editor:** Headless Chromium on Windows.
- **Actual result:**
  - Trigger button `View editor instructions` can be focused and opened with `Enter`.
  - **FAIL — initial focus:** At 200 ms after pressing `Enter`, `document.activeElement` remained on the `View editor instructions` `<BUTTON>` **outside** `[role="dialog"]` (`inDialog: false`).
  - **FAIL — first `Escape` press:** Pressing `Escape` immediately after opening did **not** close the modal (`escapeClosed: false`; focus moved to a `DIV` while the modal remained visible).
  - **Closing after focusing inside modal:** Clicking inside the modal title and then pressing `Escape` **did** close the modal (`escapeClosedAfterClick: true`) and restored focus to the `View editor instructions` button.
  - **Screen-reader testing:** **NOT TESTED** (ARIA roles/labels such as `role="dialog"`, `role="status"`, and `aria-label` on buttons, selector, and command groups are present and asserted by tests, but no NVDA, Narrator, or VoiceOver run was performed).
- **Status:** **FAIL** *(Keyboard initial-focus & initial `Escape`: **FAIL**; screen-reader testing: **NOT TESTED**)*
- **Evidence:** `evidence/after-evidence.json` (`keyboardCheck`).
- **Remaining limitation:** Needs a follow-up fix to ensure focus moves into the modal on open so the first `Escape` press closes it reliably, plus manual screen-reader verification.

---

## 2. How to Use the Generated Template

A beginner-friendly walkthrough of the end-to-end flow:

1. **Generate or pick a template** in the Accord Project Template Playground (e.g., Consulting Agreement, Residential Lease, Late Payment Penalty, or your own edits).
2. **Go to step 6 — Deploy.**
3. **Select your preferred editor** in the **Open in an editor** card dropdown (`VS Code for the Web`, `Desktop VS Code`, or `Claude Code`).
4. **Save the template as a local folder** by clicking **Save as folder** and choosing a parent folder (in Chrome or Edge). A `Saved` badge appears on the card and a confirmation toast displays `<parent>/<folder>`. *(On browsers that cannot save folders directly, a `.cta` ZIP archive downloads instead — unzip it and open the extracted folder.)*
5. **Open the saved folder in your editor:**
   - **VS Code for the Web:** Click **View editor instructions**, click **Open VS Code for the Web** (`https://vscode.dev`), choose **File > Open Folder**, and select the saved folder inside the parent directory you chose in step 4.
   - **Desktop VS Code:** Choose **File > Open Folder** and pick the saved folder, or open a terminal in the parent directory and run the copied command (e.g., `code 'consulting-agreement-5'`, substituting your actual folder name).
6. **Inspect the generated project structure:**
   - `AGENTS.md` — Template structure and Accord Project development guidance intended as context for coding agents.
   - `model/` — Concerto data model definitions (`model.cto` and bundled dependency `.cto` files).
   - `text/` — TemplateMark grammar and contract text (`grammar.tem.md`).
   - `sample.json` — Sample agreement instance data.
   - `package.json` — Template metadata and Accord Project configuration.
   - *(Optional, when present: `request.json` for Simulate requests, `logic/` for TypeScript contract logic, and `.vscode/extensions.json` recommending `accordproject.concerto-vscode-extension`.)*
7. **Develop with the template and context files:** Edit the grammar, model, sample data, or logic locally using your editor and `AGENTS.md` as project reference material. *(Note: this report does not claim that an AI coding agent has followed `AGENTS.md`, because the live Claude Code prompt test was blocked by an organization usage-credit restriction.)*
8. **Optional — start Claude Code from the terminal:** Open a terminal in the **parent directory** shown in the modal, then run the copyable command for your shell (substituting your actual saved folder name):
   - PowerShell: `cd -LiteralPath '<your-folder>'; if ($?) { claude }`
   - Bash/Zsh: `cd '<your-folder>' && claude`

### Saved-State On-Screen Instructions (Actual Strings in `616c81d`)

| Editor target | Unsaved state (`instructions`) | Saved state (`savedInstructions`) |
| --- | --- | --- |
| **VS Code for the Web** | Save the template as a folder first. In vscode.dev, choose File > Open Folder to inspect text/grammar.tem.md, model/, and AGENTS.md. | In vscode.dev, choose File > Open Folder and select the saved folder to inspect text/grammar.tem.md, model/, and AGENTS.md. |
| **Desktop VS Code** | Save the template as a folder first, then open it in VS Code (File > Open Folder) to work with text/grammar.tem.md, model/, and AGENTS.md. | Open the saved folder in VS Code (File > Open Folder) to work with text/grammar.tem.md, model/, and AGENTS.md, or use the copyable command below from its parent folder. |
| **Claude Code** | Save the template as a folder first. Run `claude` from a terminal inside the saved folder, or use the copyable command below from its parent folder. | Run `claude` from a terminal inside the saved folder, or use the copyable command below from its parent folder. |

---

## 3. Visual Evidence & Comparison

All six screenshots below are unmodified full-viewport PNGs captured at verified `1440 × 900` CSS pixels (`devicePixelRatio: 1`). No screenshots of untested browsers or editors were fabricated.

### Screenshot Index

| Filename | State | Commit | Size | SHA-256 | Description |
| --- | --- | --- | --- | --- | --- |
| `screenshots/before-deploy-unsaved-1440x900.png` | BEFORE (unsaved) | `2bd1e5d` | 187,297 B | `EA4D0099...707` | Deploy page before saving; `Open in an editor` card aligned at `324 × 248 px` |
| `screenshots/before-deploy-saved-1440x900.png` | BEFORE (saved) | `2bd1e5d` | 193,871 B | `DB9DBFE4...02E` | Deploy page after saving; `Saved` badge and toast shown (card stays `324 × 248 px`) |
| `screenshots/before-instructions-modal-1440x900.png` | BEFORE (modal) | `2bd1e5d` | 184,267 B | `82953457...A78` | Modal after saving still shows `"Save the template as a folder first."` |
| `screenshots/after-deploy-unsaved-1440x900.png` | AFTER (unsaved) | `616c81d` | 187,297 B | `EA4D0099...707` | Identical unsaved layout (byte-for-byte match to BEFORE) |
| `screenshots/after-deploy-saved-1440x900.png` | AFTER (saved) | `616c81d` | 193,895 B | `B2FE2763...8EB` | Deploy page after saving with `message.useMessage()` toast and `Saved` badge |
| `screenshots/after-instructions-modal-1440x900.png` | AFTER (modal) | `616c81d` | 183,940 B | `640CDAF4...569` | Modal after saving shows updated saved-state wording and copyable commands |

### Before vs. After

#### Deploy page — before saving
| BEFORE (`2bd1e5d`) | AFTER (`616c81d`) |
| --- | --- |
| ![BEFORE deploy unsaved](screenshots/before-deploy-unsaved-1440x900.png) | ![AFTER deploy unsaved](screenshots/after-deploy-unsaved-1440x900.png) |

#### Deploy page — after saving
| BEFORE (`2bd1e5d`) | AFTER (`616c81d`) |
| --- | --- |
| ![BEFORE deploy saved](screenshots/before-deploy-saved-1440x900.png) | ![AFTER deploy saved](screenshots/after-deploy-saved-1440x900.png) |

#### Instructions modal — after saving (key fix)
| BEFORE (`2bd1e5d`) | AFTER (`616c81d`) |
| --- | --- |
| ![BEFORE instructions modal](screenshots/before-instructions-modal-1440x900.png) | ![AFTER instructions modal](screenshots/after-instructions-modal-1440x900.png) |

**What changed between BEFORE and AFTER:**
1. Saved-state instructions modal copy removes the contradictory `"Save the template as a folder first."` wording across all three editor targets while preserving unsaved and fallback instructions.
2. `DeployView.tsx` migrates all six static `message.*` calls to `message.useMessage()` with `{messageContext}` rendered inside `DeployView` (eliminating the Ant Design dynamic theme warning).
3. Card geometry (`324 × 248 px`) and unsaved visual layout are unchanged (`before-deploy-unsaved-1440x900.png` and `after-deploy-unsaved-1440x900.png` share the exact same SHA-256 hash).

### Browser Console Comparison

| Message | BEFORE (`2bd1e5d`) | AFTER (`616c81d`) |
| --- | --- | --- |
| `Warning: [antd: message] Static function can not consume context like dynamic theme. Please use 'App' component instead.` | **Present (`type: "error"`)** | **Absent (resolved)** |
| React Router v7 future-flag warnings (`v7_startTransition`, `v7_relativeSplatPath`) | 2 warnings (pre-existing) | 2 warnings (pre-existing) |
| HTTP responses >= 400 (e.g., 404) | None | None |
| `localStorage` `SecurityError` in sandboxed iframe | 2 errors (Playwright `addInitScript` test-harness artifact, not an app bug) | 2 errors (same test-harness artifact) |

---

## 4. Automated Verification

Run against the implementation matching `616c81d`:

| Check | Exact Command | Result | Details |
| --- | --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | **PASS** (exit `0`) | Zero errors |
| Unit + archive tests | `npx vitest run src/tests/components/designV2/DeployView.test.tsx src/tests/utils/templateArchive.test.ts` | **PASS** (exit `0`) | **52/52 PASS** (`templateArchive.test.ts`: 22/22, `DeployView.test.tsx`: 30/30) |
| Playwright E2E | `npx playwright test e2e/design-v2-editor-targets.spec.ts` | **PASS** (exit `0`) | **1/1 PASS** (`chromium`, 14.6 s) |
| Production build | `npm run build` (`TEMP`/`TMP=D:\tmp\accord-build`, `NODE_OPTIONS=--max-old-space-size=8192`) | **PASS** (exit `0`) | `✓ built in 3m 11s` (`C: 4.81 → 4.77 GB` free, `D: 135.13 GB` free) |

### Existing Non-Fatal Warnings (separate from failures)
- **Vite CJS Node API deprecation** notice during build and Vitest.
- **Duplicate `worker` key** warning in `vite.config.ts` (lines 96 and 123).
- **Browserslist** database age notice (`caniuse-lite` 11 months old).
- **Large chunks** warning from Rollup (`template-engine`, `typescript`, `formatConcertoModel`, etc. > 500 kB minified).
- **Rollup `"use client"`** directive ignored warnings from `antd` modules during production build.
- **React Router future-flag warnings** (`v7_startTransition`, `v7_relativeSplatPath`) in browser console.
- **React `act(...)` warnings** in Vitest jsdom stderr from `antd` `useMessage()`/`rc-motion` portal updates (non-failing).
- **Ant Design static `message` warning:** Present in BEFORE (`2bd1e5d`), **absent** in AFTER (`616c81d`).

---

## 5. Honest Hands-On Testing Notes

| Environment | Browser | OS | Editor | Workflow tested | Result | Steps / clicks | Hesitation or missing guidance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Manual | Chrome | Windows | VS Code for the Web (`vscode.dev`) | Save folder on Deploy, open `vscode.dev`, **File > Open Folder**, inspect `AGENTS.md`, `model/model.cto`, `text/grammar.tem.md`, `sample.json`, `package.json` | **PASS** | Not precisely counted | User must remember which parent folder they saved to because browsers do not expose the full local path |
| Manual | Chrome | Windows | VS Code Desktop `1.151.1` | Open saved folder, inspect Explorer (`AGENTS.md`, `model/`, `text/`), confirm extension recommendation config | **PASS** (Windows); extension install not separately verified | Not precisely counted | Initial BEFORE modal still said `"Save the template as a folder first."` after saving (fixed in `616c81d`) |
| Manual (CLI) | — | Windows | Claude Code `2.1.357` | Launch from saved folder, accept trust prompt, ask `"what is this project?"` | **Launch: PASS; Prompt / `AGENTS.md`: BLOCKED** | Not precisely counted | Blocked by `Your organization is out of usage credits for Claude Code` |
| Automated (simulated) | Headless Chromium | Windows | Fallback mode (`showDirectoryPicker` deleted) | Open modal for all 3 targets, click **Save as folder**, verify `.cta` download & toast | **PASS (simulated)** | Automated | Not a substitute for real Firefox or Safari testing |
| Automated | Headless Chromium | Windows | Instructions modal | Keyboard `Enter` open, check `document.activeElement`, press `Escape`, click inside & press `Escape` | **FAIL** | Automated | Focus remained outside `[role="dialog"]` after `Enter`; first `Escape` did not close modal |

**Not tested (no fabricated results):** Native Firefox, native Safari, Microsoft Edge, macOS, and real screen readers (NVDA, Narrator, VoiceOver).

---

## 6. Design Exploration / Alternative Sketches

The maintainer requested two alternative sketches/screenshots before polishing a direction.

**Honest status:** Two alternative design sketches were **not** produced prior to implementation. The PR iterated directly toward the compact single-card layout with a dropdown selector and instructions modal (`0dfaabd` → `2bd1e5d` → `616c81d`).

### Retrospective Conceptual Alternatives (Proposals Only — Not Historical Evidence)

If the maintainer would like to revisit layout exploration in a follow-up PR, two lightweight alternatives to consider are:
1. **Option A — Inline two-step card (no modal):** Keep `Save as folder` + editor dropdown inside the card, and reveal a compact 2-line post-save callout directly below the dropdown once saved, reserving the full shell-command panel for an expandable drawer. *Trade-off:* Fewer clicks after saving, but grows card height past `248 px` when expanded.
2. **Option B — Post-save split action row:** Before saving, show only `Save as folder` + editor dropdown. After saving, swap the primary row to `Open vscode.dev ↗` / `Copy command` depending on the selected editor, with a subtle `Save again` secondary link. *Trade-off:* Stronger next-step affordance after saving, but adds branching state to card actions and button labels.
