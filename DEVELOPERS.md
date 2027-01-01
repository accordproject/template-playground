# Template Playground Development Guide

## ❗ Accord Project Development Guide ❗
We'd love for you to help develop improvements to the Template Playground! Please refer to the [Accord Project Development guidelines][apdev] we'd like you to follow.

## Development Setup

To build and run the Template Playground, clone the source code repository and use npm:

```shell
# Clone your Github repository:
git clone https://github.com/<GITHUB_USERNAME>/template-playground.git

# Go to the template-playground directory:
cd template-playground

# Add the main template-playground repository as an upstream remote:
git remote add upstream "https://github.com/accordproject/template-playground.git"

# Install Node.js dependencies (requires Node.js >= 22):
npm install

# Start the development server:
npm run dev
```

## Architecture Overview

The Template Playground supports two primary workflows:

1. **Build (Drafting)**: Authors write template grammar (`.tem.md`) and Concerto models (`.cto`), and test the resulting AST against sample JSON data.
2. **Simulate (Logic Execution)**: Authors write TypeScript logic (`logic.ts`) extending `TemplateLogic`. The playground compiles this logic and executes it securely against contract requests, modifying contract state and emitting events.

The application relies on:
- `@accordproject/cicero-core` for template initialization and parsing.
- `@accordproject/template-engine` for executing logic compilation.
- **Monaco Editor** for code authoring.
- **Zustand** (`src/store/store.ts`) for centralized state management.

## Logic Execution Architecture

The Logic Execution subsystem enables the authoring, compilation, and isolated execution of smart contract logic directly in the browser.

### Pipeline
1. **Authoring**: Users write TypeScript code in the `LogicEditor.tsx`. The editor provides rich intellisense powered by the `TemplateLogic` base class types.
2. **Compilation**: Triggered via `store.compileLogic()`, the playground leverages `TemplateArchiveProcessor.compileLogic()` (from `@accordproject/template-engine`). This step uses `@typescript/twoslash` under the hood to compile the `.ts` file into an executable JavaScript string, stripping away types.
3. **Execution Sandbox**: The application maintains a hidden iframe (`SandboxFrame.tsx`) pointing to `logic-handler.html`. This iframe serves as a secure execution adapter, fully isolated from the parent DOM.
4. **Invocation**: When a user clicks "Init Contract" or "Send Request", `store.executeInSandbox()` dispatches a `postMessage` to the iframe containing the compiled JS code, the method name (`'init'` or `'trigger'`), and the required arguments (data, request, and accumulated state).
5. **Execution**: The iframe intercepts the message and spawns a temporary Web Worker via a Blob URL. The worker `eval`s the compiled logic, instantiates the logic class, and invokes the requested method. It then posts the results (the response, state modifications, and emitted events) or any runtime errors back to the iframe.
6. **Result Routing**: The iframe forwards the result back to the playground parent window. The playground looks up the corresponding pending Promise in the `sandboxResolvers.ts` module map, resolves it with the output, and updates the Zustand store and UI.

### Sequence Diagram

```mermaid
%%{init: {'theme': 'dark'}}%%
sequenceDiagram
    actor User
    participant UI as LogicEditor / Runner
    participant Store as Zustand Store
    participant Compiler as TemplateArchiveProcessor
    participant Iframe as SandboxFrame (Iframe)
    participant Worker as Web Worker (Blob)

    User->>UI: Clicks "Apply & Compile"
    UI->>Store: setLogicTs()
    Store->>Compiler: compileLogic(logicTs)
    Compiler-->>Store: compiled JS code
    Store-->>UI: Update Monaco markers (Errors/Success)

    User->>UI: Clicks "Send Request"
    UI->>Store: triggerContract()
    Store->>Store: register pending promise (sandboxResolvers)
    Store->>Iframe: postMessage({ type: 'execute', code, method: 'trigger', args })
    
    Iframe->>Worker: spawn new Worker(BlobURL)
    Iframe->>Worker: postMessage(code, method, args)
    
    Note over Worker: Evaluates compiled JS<br/>Instantiates Logic Class<br/>Calls trigger()
    
    Worker-->>Iframe: execution results / error
    destroy Worker
    Iframe->>Worker: terminate()
    Iframe-->>Store: postMessage(result)
    Store->>Store: resolve promise & update state
    Store-->>UI: Display Response/State/Events
```

## Error Propagation

Compilation errors flow through a specific pipeline to provide immediate feedback to the developer:
1. `TemplateArchiveProcessor` returns compilation errors during the build step.
2. These errors are stored in `store.compilationErrors`.
3. The `LogicEditor.tsx` maps these errors to Monaco editor markers (via `monaco.editor.setModelMarkers`), highlighting the exact line and column of the syntax or type error.
4. General execution or timeout errors are displayed via the UI's `ProblemPanel`.

## Execution Boundary & Sandbox Communication

The execution environment is isolated from the UI and state management via the `executeInSandbox()` helper method in `store.ts`.

The playground uses asynchronous `postMessage` communications to evaluate contract logic inside a browser-based Web Worker (`logic-handler.html`). This structure decouples the user interface from the evaluation process, keeping execution asynchronous and preventing user-authored code from blocking the main thread.

## Security Model

The logic execution engine relies on a multi-layered security model to protect the parent application from malicious or infinite-looping contract code.

- **Iframe Sandbox**: `SandboxFrame.tsx` mounts `logic-handler.html` using `sandbox="allow-scripts"`. Because it omits `allow-same-origin`, the browser enforces a strict **null origin**, preventing the iframe from accessing the parent's `localStorage`, cookies, or DOM.
- **Content Security Policy (CSP)**: `logic-handler.html` enforces a strict CSP: `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:`. It cannot load external scripts or exfiltrate data via network requests.
- **Worker Isolation**: Each execution spawns a new Web Worker via a Blob URL, completely isolating the execution thread and preventing DOM access. The Worker is terminated immediately after completion.
- **Timeout Kill-Switches**: 
  - *Worker-side*: `logic-handler.html` terminates the worker if it exceeds 5000ms.
  - *Client-side*: `store.executeInSandbox()` enforces a 6000ms timeout to reject the promise in case the iframe itself fails to respond.
- **Concurrent Guard**: `store.isExecuting` prevents users from flooding the sandbox with overlapping execution requests.

## Template Rendering Sandbox

Rendering the agreement preview is user-code execution too: the Template Engine compiles the template's `{{% ... %}}` formulas and runs them with `new Function`. A shared link carries the template verbatim, so a formula written by whoever made the link would otherwise run in the page of whoever opens it. The rebuild pipeline therefore runs inside its own sandbox, separate from the logic sandbox above.

### Pipeline
1. `store.rebuild()` validates the inputs on the main thread (`validateBeforeRebuild`; CTO and JSON parsing only, no user code).
2. It calls `rebuildInSandbox()` (`src/store/rebuildSandbox.ts`), which posts the template, model and data strings to the rendering iframe and returns a Promise keyed by `requestId`.
3. `RebuildSandboxFrame.tsx` hosts a hidden iframe loaded from `srcdoc` with `sandbox="allow-scripts"`. The document (`src/sandbox/rebuildSandboxDocument.ts`) contains only a small bootstrap script that spawns a classic `blob:` Worker, loads the worker bundle into it with `importScripts()`, and relays messages.
4. The worker (`src/sandbox/rebuild.worker.ts`) first runs `workerEnvironment.ts`, which exposes the worker global as `window` with an empty `document` so the engine takes its browser code paths (without a `window` it assumes Node and fails to start). It then imports the engine bundle, rebuilds the `ModelManager` from the CTO source, runs `TemplateMarkTransformer` and `TemplateMarkInterpreter.generate()` (`src/sandbox/rebuildPipeline.ts`), and posts the resulting CiceroMark JSON back.
5. The main thread converts CiceroMark to HTML with `@accordproject/markdown-transform`, which runs no user code, and stores it in `agreementHtml`.

Errors are reduced to plain data in the worker (`serializeRebuildError`) in the exact shape `formatError()` reads, so the Problems panel shows the same text as before.

### Security Model
- **Null origin**: the iframe omits `allow-same-origin`, so it cannot reach the parent's DOM, cookies or `localStorage` (where the AI provider keys live).
- **Runtime Content Security Policy**: the policy is generated when the frame mounts because it must name the worker bundle's exact URL, which is hashed at build time (`'self'` matches nothing inside an opaque origin). It is `default-src 'none'; script-src 'nonce-…' <worker bundle URL> 'unsafe-eval'; worker-src blob:; connect-src https://playgroundcdn.typescriptlang.org; base-uri 'none'; form-action 'none'`. Naming the one file rather than the whole origin stops formula code from using `importScripts()` to request any other playground URL; `workerScriptSource()` rejects any URL that could widen the policy. `'unsafe-eval'` is required for the engine's `new Function`; the TypeScript CDN is required because the compiler fetches its `lib.*.d.ts` files from there.
- **Blob worker**: a worker created from a `blob:` URL inherits its creator's policy, so the rules above apply to the code the engine evaluates. A worker has no DOM, so there are no image, script or navigation side channels either; with `connect-src` limited to the CDN, formula code has no way to send data anywhere it controls.
- **Bundle loading**: the blob worker's only statement is `importScripts(<worker bundle URL>)`. It is a *classic* worker because Chrome cannot start a module worker from a `blob:` URL inside a null-origin document, and it uses `importScripts()` because a null origin is cross-origin to the playground: module scripts would need CORS headers the static production host does not send, `importScripts()` needs none. In production the bundle is the self-contained IIFE emitted by Vite's worker build (`worker` in `vite.config.ts`, which also injects the Node globals the Accord Project libraries expect). The dev server serves workers as ES modules, which a classic worker cannot load, so `vite-plugin-rebuild-worker.ts` (dev only) bundles the worker with esbuild and serves it at `/__rebuild-worker.js`.
- **Message authentication**: the frame accepts messages only from its parent window; the parent accepts messages only when `event.origin === "null"` **and** `event.source` is the frame's own `contentWindow`. Formula code inside the worker can post anything, so the frame relays only the four rendering reply types (result, pong, worker-ready, worker-error), rebuilt from checked fields; anything else, such as a forged message aimed at the logic sandbox, is dropped. Each relayed message is stamped with the *generation* of the worker that sent it: the page numbers every worker it asks for and ignores messages from any other one. Replies are still treated as untrusted data: a result only becomes HTML through `markdown-transform` and is sanitised with DOMPurify before display, and errors are shown as text.
- **One worker per template that runs code**: formula code runs in the worker's global scope and could tamper with it, for example by replacing its message handler to fake every later preview. So a render whose template may run code (it contains a formula `{{% ... %}}` or a `condition=` attribute, the only two constructs the engine executes; `templateMayRunCode()` matches them loosely) gets a worker that has never run code, runs alone on it, and that worker is replaced as soon as it answers. The replacement starts loading straight away, so the next render usually does not wait. Templates without code keep sharing the warm worker. A render that is still waiting when a newer one needs a fresh worker settles with the newer render's outcome.
- **Heartbeat kill-switch**: rendering has no fixed time limit, because the first render downloads the TypeScript `lib.*.d.ts` files and can take a long time on a slow network. Instead, while a render is in progress `rebuildInSandbox()` pings the worker every 2 s. A worker waiting on the network still answers; one stuck in a formula that never returns cannot. If a ping to a worker that has finished loading its bundle (it announces this with `rebuild-worker-ready`) stays unanswered for 30 s, the render fails with a clear message and the frame terminates and respawns the worker. The stall is measured from the unanswered ping rather than from the last reply, so background tabs, where browsers throttle timers to about once a minute, do not trigger it. Before the worker is loaded, `importScripts()` blocks it by design, so it is not held to the heartbeat. A 5-minute ceiling per render catches anything else (a bundle that never loads, a worker that answers pings but never the request). On the main thread such a formula would have frozen the page; here only the preview fails.

## WebMCP Tools

The playground exposes the open draft to the user's own browser agent through [WebMCP](https://webmachinelearning.github.io/webmcp/) (RFC #1108, option D). The tools live in `src/webmcp/` and are registered while `DesignV2Layout` is mounted.

- **Who can use them**: only browsers that expose WebMCP. Today that means Chrome with `chrome://flags/#enable-webmcp-testing` turned on, or a site enrolled in the WebMCP origin trial. The live playground sends no origin-trial token, so visitors without the flag see no tools and no change; whether to request a token is a maintainer decision.
- **Which API**: `src/webmcp/modelContext.ts` is the only file that touches the browser API. It registers on `window.toolManager` (the spec since webmachinelearning/webmcp#416, with the metadata under `naturalLanguageProperties`) when the browser has it, and otherwise on `document.modelContext`, which is what Chrome 159 ships.
- **Untrusted content**: a shared link can put any text into the draft, so `playground_get_draft`, `playground_check_draft` and `playground_apply_draft` carry `untrustedContentHint` and their descriptions tell the agent to treat the fields as data.
- **Writes**: `playground_apply_draft` takes the `revision` that `playground_get_draft` returned and refuses with `DRAFT_CHANGED` if the user has edited the draft since, so an agent never overwrites an edit it has not seen. A cancelled call commits nothing. Each applied change shows `AgentChangeNotice`, whose Undo reverts every change the agent made since the user last touched the draft. Render errors are classified by the step of the render that failed: the rendering worker tags each failure with `model`, `text`, `data` or `formula` (`generateCiceroMark` validates the data as its own step), using `instanceof` and fixed messages, never class names, which the production build minifies. `classifyRenderError` in `src/webmcp/draftWrites.ts` maps the step to an error code. Revisions carry an id of the page load, so one read before a reload is never accepted after it.

### Using the tools

1. Use a recent Chrome. The steps below were tested with Chrome 159. With Chrome 151, Chrome DevTools MCP lists only one of the four tools, although the page registers them all.
2. Open `chrome://flags/#enable-webmcp-testing`, set it to **Enabled** and relaunch Chrome.
3. Open the playground.

| Tool | What it does | What it returns |
| --- | --- | --- |
| `playground_get_draft` | Reads the open draft | The template's name, text, model, data, logic, request and state, the current step, the render, compile and run errors, and the `revision` to pass to `playground_apply_draft` |
| `playground_get_guide` | Reads the authoring guide | The `AGENTS.md` the playground writes into saved templates (the folder layout and how to install the Accord Project agent skills, which teach the TemplateMark and Concerto syntax), and which draft field holds which template file |
| `playground_check_draft` | Tries a change to the text, model or data without applying it | The agreement as Markdown, or an error with a code, the panel at fault and, when known, the line and column |
| `playground_apply_draft` | Applies a change if it renders and the draft is still at that `revision` | The agreement as Markdown, the fields that changed and the new `revision`, or an error. The user can undo the change |

**Check that it works.** In Chrome DevTools, open **Application > WebMCP**. **Available Tools** should list the four tools, and you can [run each one by hand](https://developer.chrome.com/docs/devtools/application/webmcp) there without an agent. If the list is empty, check the WebMCP flag.

**Connect an agent.** Any agent that can call WebMCP tools will do. One way is [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp), which gives an MCP client the tools of the pages open in the Chrome it starts. For Claude Code:

```bash
claude mcp add chrome-devtools -- npx chrome-devtools-mcp@latest --categoryExperimentalWebmcp --chromeArg=--enable-features=WebMCP
```

This starts Chrome with its own profile and turns WebMCP on, so step 2 isn't needed. Work on the template in that window: a draft open in another window isn't visible to the agent.

**Example prompt:**

> Open https://playground.accordproject.org and use the page's WebMCP tools. Read the guide and my draft, then add a late payment clause with a penalty percentage. Update the text, the model and the data together, check the change, and apply it once it renders.

## LLM Executor (Option E)

The Playground includes an optional client-side LLM Executor (`LLMExecutor` from `@accordproject/template-engine/lib/llm`) for running `init` and `trigger` against a single vendor-neutral, OpenAI-compatible `/v1` endpoint (RFC #1108, Option E / #1372).

### Feature Flag (`VITE_ENABLE_LLM_EXECUTOR`)

- **Off by default:** `isLLMExecutorEnabled()` (`src/utils/llmExecutorFlag.ts`) returns `true` only when `import.meta.env.VITE_ENABLE_LLM_EXECUTOR === 'true'`.
- **Hosted site:** Remains disabled on the hosted site and Netlify deploy previews (`store.ts` forces `llmExecutionMode` to `disabled` and blocks `executeWithLLM` when the flag is off).
- **Enabling locally or in a custom build:**

  ```bash
  # macOS / Linux
  VITE_ENABLE_LLM_EXECUTOR=true npm run dev
  ```

  ```powershell
  # Windows PowerShell
  $env:VITE_ENABLE_LLM_EXECUTOR="true"; npm run dev
  ```

  Or set `VITE_ENABLE_LLM_EXECUTOR=true` in a local `.env.local` file (Vite loads it automatically; do not commit `.env*` files).

### Endpoint Configuration & Security Model

- **Single OpenAI-compatible client:** `src/ai-assistant/sdkLoaders.ts` lazy-loads only the `openai` SDK, and `buildLLMExecutorConfig()` (`src/ai-assistant/llmProviders.ts`) targets that single `openai-compatible` endpoint.
- **URL validation:** `validateCustomEndpoint()` (`src/utils/fetchModels.ts`) requires `https://` for remote hosts, allows `http://` only for loopback addresses (`localhost`, `127.0.0.1`, `::1`), rejects embedded `user:pass@` credentials, and strips query strings and fragments. Changing the base URL to a different origin in **Settings → AI Configuration** (`src/components/AIConfigSection.tsx`) clears the in-memory API key before querying `/models`.
- **Storage & memory-only API keys:**
  - Non-secret fields (`aiCustomEndpoint`, `aiModel`, `aiResMaxTokens`) and `llmExecutionMode` persist in `localStorage`.
  - Any API key is optional (blank keys fall back to `'ollama'` for local servers) and is **held strictly in memory** for the current tab session — never written to `localStorage`. `scrubLegacyAIStorage()` (`src/ai-assistant/configHydration.ts`) also removes legacy pre-Option-E keys (such as `aiApiKey` and `aiApiKeyEncrypted`) on startup even when the flag is off.
- **Browser XSS exposure:** Because requests are sent directly from the browser (`dangerouslyAllowBrowser: true`), any XSS vulnerability or untrusted browser extension running on the page origin could read an in-memory API key for that tab. Only connect to endpoints you trust, avoid using high-privilege keys in the browser, and close or reload the tab when finished.

### Local Ollama Setup (CORS)

Browsers block cross-origin requests from the dev server (`http://localhost:5173`) to Ollama (`http://localhost:11434`) unless Ollama allows your exact origin. Configure `OLLAMA_ORIGINS` with the **exact** Playground origin rather than `*` (so arbitrary websites you visit cannot query your local Ollama instance):

```bash
# macOS / Linux
OLLAMA_ORIGINS=http://localhost:5173 ollama serve
```

```powershell
# Windows PowerShell
$env:OLLAMA_ORIGINS="http://localhost:5173"; ollama serve
```

If you run Vite on a different port or host, replace `http://localhost:5173` with your exact `window.location.origin` (the exact command for your active origin is also shown in **Settings → AI Configuration**).

### Using the Executor

1. Start the app with `VITE_ENABLE_LLM_EXECUTOR=true` and open **Settings → AI Configuration**.
2. Set **Base URL** (defaults to `http://localhost:11434/v1`), pick or enter a **Model** (use **Refresh** to query `/models` with a 15-second timeout), optionally set **API Key** / **Max Tokens**, and click **Save Configuration**.
3. Set **AI Execution Mode** (`Disabled`, `Fallback`, or `Force`) in **Settings → AI Configuration**, then run **Init** / **Send** in **Simulate**.

## Shareable Links

The Playground allows sharing full state via URL fragments (`#data=...`).
- `store.generateShareableLink()` serializes the active template, models, data, and logic (if present).
- `store.loadFromLink()` decompresses the state. If logic is present, it automatically enables the logic feature panels and triggers compilation immediately upon load.

## Deploy Previews (Netlify)

Netlify builds a deploy preview for each pull request. Build settings live in [`netlify.toml`](netlify.toml). The real site is deployed to CloudFront by `.github/workflows/build-and-publish.yml`. Netlify production (pushes to `main`) publishes only a redirect to https://playground.accordproject.org, from `deploy/netlify-production/`.

A PR's own `netlify.toml` decides how its preview is built. These settings can't be set from the repository, so they are kept in the Netlify web app:

- **Fork PR builds need approval.** Previews for PRs from outside contributors build only after a maintainer approves them. Check the PR's changes to `netlify.toml`, `package.json` scripts, `vite.config.ts` and `public/_redirects` before approving.
- **Production deploys come from git only.** Manual (CLI/API) production deploys are blocked.
- **Branch deploys are limited to `main`.**
- **No environment variables are defined.** Don't add secrets: preview builds run code from PRs.
- **The Netlify Drawer is turned off on previews**, so no extra Netlify scripts are injected into the page.

## Testing Guide

The playground implements a dual-layer testing strategy:

1. **Unit Tests (Vitest)**: `npm run test:unit` runs every `*.test.*` and `*.spec.*` file outside `e2e/`. The logic execution workflow is covered by:
   - `src/tests/store/compileLogic.test.ts`: compiling `logic.ts` and reporting its errors.
   - `src/tests/store/executionEngine.test.ts`: init and trigger, the choice between the sandbox and the LLM, and error handling.
   - `src/tests/store/executionHistory.test.ts`: the state before and after each request, and failed runs.
   - `src/tests/components/SandboxFrame.test.tsx`: the logic sandbox iframe and the routing of its results.

2. **End-to-End Tests (Playwright)**: `npm run test:e2e` runs the specs in `e2e/` against the dev server set up in the `webServer` section of `playwright.config.ts`.
   - There is no end-to-end spec for the logic workflow yet. `e2e/rebuild-sandbox.spec.ts` covers the template rendering sandbox.
   - The specs do not stub the TypeScript CDN. The first render downloads the `lib.*.d.ts` files, which is why `e2e/rebuild-sandbox.spec.ts` uses long timeouts.

## Key Files Reference

| File | Responsibility |
| --- | --- |
| `src/store/store.ts` | Central state management, coordinates compilation and sandbox dispatch. |
| `src/store/rebuildSandbox.ts` | Main-window bridge to the template rendering sandbox (request routing, timeouts, restart). |
| `src/components/RebuildSandboxFrame.tsx` | Hidden null-origin iframe that hosts the rendering worker. |
| `src/sandbox/rebuildSandboxDocument.ts` | Builds the sandbox document and its runtime Content Security Policy. |
| `src/sandbox/rebuild.worker.ts` | Worker entry: runs the Template Engine and posts CiceroMark JSON back. |
| `src/sandbox/rebuildPipeline.ts` | The render itself (ModelManager, transformer, interpreter) and error serialisation. |
| `src/sandbox/workerEnvironment.ts` | Worker prelude: exposes `window`/`document` so the engine takes its browser code paths. |
| `vite-plugin-rebuild-worker.ts` | Dev server only: serves the worker as the classic script `importScripts()` needs. |
| `src/utils/llmExecutorFlag.ts` | Feature flag gate (`VITE_ENABLE_LLM_EXECUTOR`) for the Option E LLM Executor. |
| `src/utils/fetchModels.ts` | Validates OpenAI-compatible base URLs and fetches `/models` with a bounded timeout. |
| `src/ai-assistant/configHydration.ts` | Hydrates non-secret LLM endpoint settings and scrubs legacy persisted AI keys. |
| `src/ai-assistant/llmProviders.ts` | Builds and caches `LLMExecutor` instances for the OpenAI-compatible endpoint. |
| `src/components/SandboxFrame.tsx` | Hidden iframe mounting `logic-handler.html`. |
| `public/logic-handler.html` | The execution environment. Spawns Workers for untrusted code. |
| `src/store/sandboxResolvers.ts` | Module-scoped map tracking pending execution promises. |
| `src/editors/LogicEditor.tsx` | Monaco editor configured for TypeScript with auto-completion. |
| `src/components/ContractRunnerPanel.tsx` | The unified panel container for sending logic requests and viewing results. |

[apdev]: https://github.com/accordproject/techdocs/blob/master/DEVELOPERS.md