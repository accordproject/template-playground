# Agent Guidelines for Template Playground

This document provides guidelines for AI coding agents (e.g. GitHub Copilot) contributing to the Template Playground project.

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

## Commit Conventions
All commits must follow the Accord Project format and include DCO sign-off:

```
type(scope): description

Signed-off-by: Name <email>
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`

## Testing
- Unit tests live in `src/tests/` and use Vitest + Testing Library
- E2E tests live in `e2e/` and use Playwright
- New features must include tests
- When migrating components from Tailwind to Ant Design, update tests to use semantic selectors (`getByRole`, `getByLabel`, `getByPlaceholderText`) that remain stable across UI library changes

## Reviewing

When reviewing a pull request here, check in particular that it:

1. **Targets Design V2.** Design V2 is the default playground, and the V1 interface is not taking further fixes or features. New work belongs under `src/components/designV2`. A change that only touches V1 components (for example the V1 navbar, sidebar or dialogs) is out of scope, so say so rather than reviewing the detail.
2. **Is not a duplicate.** Search open and merged PRs for the same fix (same issue, same files, similar title) before reviewing. Maintainers keep the older or smaller PR and close the later one as a duplicate.
3. **Settles design questions before code.** A change that adds agent-facing tools, names or schemas, or otherwise makes a design choice, should link the RFC or issue where that choice was agreed. Ask for the options and the reasoning to be written up there first.
4. **Is one change.** Unrelated CSS or whitespace reformatting, wording or typography edits, test timeout changes, and code carried over from another PR belong in their own PRs.
5. **Has tests that run.** `npm test` runs `vitest run`, which only picks up `*.test.*` and `*.spec.*` files, so a test file with another name is not run by CI. Tests for a new behaviour should fail without the change.
6. **Takes account of earlier review threads.** Check resolved threads, including those from Copilot, before raising the same point again.
