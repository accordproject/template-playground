# Agent Guidelines for Template Playground

This is the one file of guidelines for AI coding agents (GitHub Copilot, Claude Code and
others) and reviewers working on the Template Playground. `.github/copilot-instructions.md`
only points here: add new guidance to this file.

## What this repo is

A web IDE for writing, testing and sharing Accord Project templates: TemplateMark text,
a Concerto model and TypeScript logic. React and TypeScript (strict), built with Vite,
state in a single Zustand store (with immer), Monaco editors, Ant Design for the UI.

| Path | What it holds |
| --- | --- |
| `src/components/`, `src/pages/` | React components and route pages |
| `src/store/` | The Zustand store; `rebuild()` is debounced (500 ms), so don't call it in a loop |
| `src/editors/` | The Monaco editors (Concerto, JSON, logic) |
| `src/samples/` | Sample templates; register a new one in `src/samples/index.ts` |
| `src/utils/compression/` | Shareable links: the whole state, compressed into the URL hash |
| `src/tests/`, `e2e/` | Vitest unit tests and Playwright end-to-end tests |

Use the Accord Project's words in identifiers, UI text and docs. The code in a
template's `logic/logic.ts` is **Template Logic**. The engine's own code is **Runtime
Logic**. Keep template-engine's own names, such as `compileUserLogicForDraft`, where
you call its API (#1047). Sample logic is written for template authors, so it works in
the contract's own units, such as days rather than milliseconds (#1468).

## Development

- `npm run build` needs a large heap; the script sets it with `cross-env`. Scripts must
  work on Windows, macOS and Linux, so set environment variables with `cross-env`.
- Shareable links carry the whole state in the URL hash. A change to the state must keep
  old links loading.
- Register a Monaco language or theme once, and check whether it is registered first.

## Where a change belongs

The playground is a user interface over the Accord Project libraries. It calls them
and shows what they return; it doesn't reimplement or correct them. Fix a problem in
the lowest layer that produces it, so the CLI, the VS Code extension and every other
app get the fix too. Then the playground bumps the dependency.

### The libraries it uses

| Library (repo) | What it does | Fix it there when the problem is in… |
| --- | --- | --- |
| **Concerto** (`concerto-core`, `concerto-cto`; [concerto](https://github.com/accordproject/concerto)) | Parses and validates `model.cto`, and validates JSON data against a model. Also looks up a model's types and their properties (`ModelManager.getType()`), builds an instance of a type with empty or sample values (`Factory` with `generate: 'empty'` or `'sample'`), and converts instances to and from JSON (`Serializer`) | model syntax, model or data validation, their error messages, the instances it generates |
| **markdown-transform** ([markdown-transform](https://github.com/accordproject/markdown-transform)) | Parses and converts markdown. `markdown-common`: CommonMark. `markdown-template`: `text/grammar.tem.md` to TemplateMark JSON. `markdown-cicero`: CiceroMark, the rendered agreement. `markdown-html`: CiceroMark to HTML. `markdown-transform`: the `transform()` between formats | TemplateMark syntax and its parse errors, or the markdown or HTML of the rendered agreement: its elements, attributes, classes and text direction |
| **template-engine** ([template-engine](https://github.com/accordproject/template-engine)) | Merges TemplateMark with the JSON data to produce the agreement: compiles and runs TypeScript formulas and conditions, and formats variable values (`src/drafting/`: dates, amounts, numbers) | formulas, conditionals, optional guards, how a value is formatted, template logic |
| **template-archive** (`cicero-core`; [template-archive](https://github.com/accordproject/template-archive)) | A template as a package: loading and saving `.cta` archives, `package.json` metadata, the template library | archive import or export, template metadata, the template library |

The playground's own code covers the UI and what only a browser needs: the editors,
the store, the rendering sandbox, sanitising HTML with DOMPurify, PDF export with
html2canvas, shareable links and the samples.

### Signs that the playground is doing a library's job

- It post-processes a library's output: walks, rewrites or annotates the HTML or
  markdown that markdown-transform produced, or reads its markers (`span.variable`,
  `span.formula`) to correct it.
- It copies a library's code into the playground, or monkey-patches it.
- It rebuilds something a library already exports. For example, it walks a model's
  declarations to build a JSON instance, resolve a type or check a `$class`, when
  Concerto's `Factory`, `ModelManager` and `Serializer` already do that. Call the
  library instead. If the library falls short, fix it there.
- It matches a library's error message with a regular expression to work out what
  went wrong, where the library could throw a clearer error or an error class.
- Another app using the same library would need the same patch.

### Examples

- **Right-to-left agreements** rendered left to right (#1170): each block's `dir`
  comes from the HTML renderer in markdown-transform (`markdown-html`). Only the PDF
  workaround for list markers, which is html2canvas's problem, stays here.
- **An engine bug the playground worked around** (#1162): fixed in template-engine,
  then called from the playground.
- **A date or amount shown in the wrong format:** template-engine's drafting code,
  not a reformat of the preview.
- **A TemplateMark construct that doesn't parse** or gives an unhelpful error:
  `markdown-template` in markdown-transform.
- **A `.cta` archive that doesn't round-trip:** `cicero-core` in template-archive.
- **A default request or data for a model** (#1127): Concerto's `Factory` builds it,
  through the template's own factory and serializer, the way `generateSampleData` in
  `src/utils/templateArchive.ts` does. It doesn't need a hand-written walk over the
  model's fields, enums and scalars.

### When the fix goes upstream

1. Open the issue or PR on the library, and link it from the playground issue.
2. If users need a stopgap before the library's release, agree it with a maintainer
   first. Keep it small, mark it with a comment linking the upstream issue, and make
   it stand aside when the library starts doing the job (for example, keep a `dir` the
   HTML already has). Remove it when the playground bumps the dependency.

## Design V2 and the store

Design V2 is the playground's only UI (#1470). New work goes in
`src/components/designV2/`, with its UI text in `constants.ts` there.

- **Stateless templates.** A stateless template never runs `init()`, the Init button
  is hidden, and its runs store `{}` as their state (#1083). Every notice and hint in
  Simulate has a stateless version, chosen with `isTemplateStateful`, like
  `SIMULATE.noRunsStateless`, `restartHintStateless` and `noStateStateless` (#1135,
  #1107).
- **Stale async work.** Loading a template bumps `templateGeneration`, read with
  `currentTemplateGeneration()`, and a render reads `currentRenderRevision()`. Async
  work captures the value when it starts and compares it before it changes anything:
  on success, on failure, and again after a confirmation dialog (#1084, #1126, #1226).
  Reuse these counters rather than adding another (#1044). Archives and share links
  load through `loadImportedTemplate`, and samples through `loadSample`. Both call
  `invalidateCompilations()`, which bumps the generation, so hook in there.
- **Renders publish through `refreshPreview`.** `rebuild`, `setTemplateMarkdown`,
  `setModelCto` and `setData` all call it. It captures `renderSourceRevision`, sets
  `agreementRevision`, and drops a result whose sources have changed since it started.
  A new render path goes through it rather than calling `rebuildDeBounce` and `set`
  itself (#1106, #1126, #1047).
- **Errors show on their own step**, in the footer pill (#1105). The classic
  full-width banner (`src/utils/helpers/Errors.tsx`) doesn't fit Design V2 and overflows at mobile widths
  (#1133, #1126).
- **Deploy cards share one shape**: a title, one line of description and one main
  action. Step-by-step help opens in a modal (#1141).

## UI Component Library: Ant Design (antd)

**Always use Ant Design components** for any new UI development or when modifying existing components.

### Do NOT use Tailwind CSS for new components
This project previously used both Ant Design and Tailwind CSS. We are actively migrating away from Tailwind. When contributing:

- ❌ **Do NOT** add new Tailwind utility classes (e.g. `className="flex items-center gap-2"`)
- ❌ **Do NOT** create new inline `theme` objects or `useMemo` blocks that generate Tailwind class strings based on dark/light mode
- ✅ **DO** use Ant Design components: `Button`, `Input`, `Select`, `Form`, `Space`, `Flex`, `Typography`, `Divider`, `Checkbox`, `Switch`, `Collapse`, `Card`, etc.
- ✅ **DO** use Ant Design's `theme` token system via `useToken()` or `ConfigProvider` for custom styling if needed

### Dark Mode / Theming
Ant Design manages dark and light mode through `ConfigProvider` with `theme={{ algorithm: theme.darkAlgorithm }}`. The application's theme state is stored in Zustand (`backgroundColor`, `textColor`). Do **not** manually construct CSS class strings to handle dark/light variations — let Ant Design handle it automatically.

### Layout
Use Ant Design layout primitives instead of Tailwind flex/grid utilities:

| Instead of (Tailwind)                    | Use (Ant Design)                              |
|------------------------------------------|-----------------------------------------------|
| `<div className="flex items-center">`    | `<Flex align="center">`                       |
| `<div className="flex flex-col gap-4">`  | `<Space direction="vertical" size={16}>`      |
| `<div className="space-y-4">`            | `<Space direction="vertical" style={{width:'100%'}}>` |
| `<hr className="...">`                   | `<Divider />`                                 |
| `<h4 className="font-medium">`           | `<Typography.Text strong>`                    |
| `<p className="text-sm text-gray-500">`  | `<Typography.Text type="secondary">`          |

### Forms
Use `Form` and `Form.Item` for form layout and validation:

```tsx
import { Form, Input, Select, Button, Checkbox } from 'antd';

<Form layout="vertical">
  <Form.Item label="Provider">
    <Select options={[{ value: 'openai', label: 'OpenAI' }]} />
  </Form.Item>
  <Form.Item label="API Key">
    <Input.Password placeholder="Enter API key" />
  </Form.Item>
</Form>
```

### Buttons
Use `<Button>` from antd with the appropriate `type` prop:

```tsx
import { Button } from 'antd';

<Button type="primary" onClick={handleSave}>Save Configuration</Button>
<Button danger onClick={handleReset}>Reset Configuration</Button>
```

### Dialogs, messages and copying
Design V2 renders inside `ConfigProvider theme={designV2Theme(isDark)}` in
`DesignV2Layout.tsx`. The static `Modal.confirm()` and `message.*()` render in a
separate React root outside it, so they lose the Design V2 theme. New code uses the
hook forms, as `Rail.tsx` and `DeployView.tsx` do (#1107):

```tsx
const [modal, modalContext] = Modal.useModal();
// modal.confirm({...}), and render {modalContext} inside the component
```

For text the user copies, use `<Typography.Text copyable>` rather than a custom Copy
button (#1141).

### Icons
Use icons from `@ant-design/icons`. Do not add new icon libraries unless absolutely necessary.

```tsx
import { SettingOutlined, RobotOutlined, EyeOutlined, EyeInvisibleOutlined } from '@ant-design/icons';
```

### Existing Tailwind Usage
Some existing components still contain Tailwind classes from the legacy codebase. These are being phased out. When you touch an existing component, migrate any Tailwind classes you encounter to Ant Design equivalents.

The `.twp` wrapper class (scoped Tailwind preflight) should be removed as components are migrated to Ant Design.

## AI Features

See [RFC #1108](https://github.com/accordproject/template-playground/issues/1108). The playground does not host an AI assistant. It makes itself usable by the agent the user already has.

- ❌ **Do NOT** open issues or PRs for the in-app AI chat, inline completion (`src/ai-assistant/autocompletion.ts`, `chatRelay.ts`) or the per-provider LLM clients (`llmProviders.ts`). They are being removed, and changes to them will be closed.
- ❌ **Do NOT** add provider-specific SDKs, hard-coded provider model IDs or API-key UI for an in-app assistant. The LLM Executor is the exception: it uses the `openai` SDK with one generic OpenAI-compatible endpoint, a configurable base URL and model, and an optional key held in memory only (never persisted). It stays off by default on the hosted site.
- ✅ **DO** direct AI-related work to the items #1108 lists, each with a named owner. Coordinate with the owner before starting:
  - the agent context in exported template folders (`src/agent-context/`)
  - WebMCP in-page tools, behind feature detection (#1138)
  - the LLM Executor's single OpenAI-compatible endpoint (issues labelled `option-e`)
  - Concerto and TemplateMark authoring rules, which live in [accordproject/skills](https://github.com/accordproject/skills), not in this repo

## Commits and pull requests
All commits must follow the Accord Project format and include DCO sign-off:

```
type(scope): description

Signed-off-by: Name <email>
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `ci`

- **The PR title becomes the squash commit on `main`**, so it takes the same
  `type(scope): description` form, spelled correctly (#1084, #994, #1140, #1115).
- **The description describes what merges.** Update it when review changes the
  approach (#1073, #1140). Write "Fixes #N" only when the PR closes the whole issue,
  and "Part of #N" otherwise (#994).
- **One change per PR.** Leave out unrelated edits, including whitespace-only ones
  (#1102), and split a PR that bundles several fixes (#1084). A change to a file in
  `.github/workflows/` needs extra review and CI approval, so touch one only when the
  PR is about it (#1140).
- **Test UI flows by hand, end to end, as a first-time user would.** Put the test plan
  in the description: each acceptance criterion as pass, fail or not tested, the
  browser, OS and editor used, and screenshots attached to the PR. #1141 is the
  example.

## Testing
- Unit tests live in `src/tests/` and use Vitest + Testing Library
- E2E tests live in `e2e/` and use Playwright
- New features must include tests
- Each test fails when the change is reverted. Cover the other path too, such as
  Cancel on a confirmation (#1110, #1135, #1107)
- In unit tests, wrap components that navigate in `<MemoryRouter>`, and reset the store
  with `useAppStore.setState(...)` in `beforeEach`. Restore spies with
  `vi.restoreAllMocks()` in `afterEach` (#1107)
- In e2e tests, wait for `.app-spinner-container` to be hidden (up to 30 s) before acting.
  Drive the test through the UI. Importing `/src/...` modules into the page only works
  against the dev server (#1044)
- When migrating components from Tailwind to Ant Design, update tests to use semantic selectors (`getByRole`, `getByLabel`, `getByPlaceholderText`) that remain stable across UI library changes

## Reviewing

For reviewers, human or agent:

1. **Ask whether it is the right change before whether the code is right.**
   - **Fixes belong in the lowest layer that causes the problem.** A PR that patches
     around a library's output in the playground goes to that library first, and a
     PR that rebuilds what a library already exports should call the library; see
     "Where a change belongs" above for which library does what.
   - **Engine bugs are fixed in template-engine.** If the faulty code also exists in
     `@accordproject/template-engine`, or the playground copies engine logic, the fix
     goes there first; the playground then bumps the dependency and calls it (#1162).
   - **Concerto's limits are intended.** Values are clamped or rejected where the
     Concerto spec says so (for example integers beyond `Number.MAX_SAFE_INTEGER`).
     Keeping a value the model and logic can't represent is not a fix (#1236).
   - **AI features follow RFC #1108** (see "AI Features" above). Changes to the in-app
     chat, inline completion or per-provider clients will be closed.
2. **Read the maintainer review threads first.** A maintainer's request for changes
   that isn't addressed at the current head is the most important finding.
3. **Error display touches shared routing.** `ModelDataView` routes errors to panes by
   message and file name, and `ProblemPanel` files them under a source from their text.
   A change to an error message or a file name can move errors to the wrong pane, so
   check both, and other open PRs that change them.
4. **Monaco editors mount lazily.** Markers and themes set before an editor mounts are
   lost; apply them in `onMount` as well.
5. Check the usual items: Ant Design rather than Tailwind, tests for the change (unit
   in `src/tests/`, e2e in `e2e/` for UI flows), the commit format and DCO sign-off,
   and that the PR is one change.
