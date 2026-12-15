import { useEffect, useRef } from "react";
import { ConfigProvider, message } from "antd";
import useDesignV2Store from "../../store/designV2Store";
import useAppStore, { SHARED_TEMPLATE_NAME } from "../../store/store";
import { pendingLogic } from "../../editors/logicSource";
import { designV2Theme } from "./theme";
import Rail from "./Rail";
import Header from "./Header";
import Footer from "./Footer";
import DesignV2Notice from "./DesignV2Notice";
import SandboxFrame from "../SandboxFrame";
import { ViewSwitch } from "./views";
import { DEFAULT_TEMPLATE, cardNameFor, hasWorkInProgress, usePickTemplate } from "./usePickTemplate";
import { ensureLogicCompiles, usePendingLogic } from "./useCompileOnArrival";
import { FOOTER } from "./constants";
import { useWebMcpTools } from "../../webmcp";
import { FIRST_STEP, STEPS, STEP_ID, type DesignV2View } from "../../types/designV2.types";
import "./DesignV2Layout.css";

/**
 * DesignV2Layout
 *
 * Skeleton of the redesigned, step-based Template Playground (work in progress).
 * Structure follows the "Template Playground v4" design:
 *
 *   ┌ rail ┬───────────────────────────────────────────┐
 *   │      │ header  (eyebrow / sample · docs Help)
 *   │      │ stepper (1 Template · 2 Text · 3 Data · 4 Logic · 5 Simulate · 6 Deploy)
 *   │      ├─────────────────────────────┬─────────────┤
 *   │      │ view (welcome/start/editor/ │ help rail   │
 *   │      │  model+data/simulate/deploy)│ (editor steps) │
 *   │      ├─────────────────────────────┴─────────────┤
 *   │      │ footer  (problems · Back · Next)             — editor steps only
 *   └──────┴───────────────────────────────────────────┘
 *
 * View / preview state lives in useDesignV2Store (src/store/designV2Store.ts);
 * the Text and Data steps carry a Write | Preview switch (PreviewToggle.tsx)
 * that shows the rendered agreement in place of their editors.
 * Editor contents live in the legacy app store: picking a card on the Start
 * step loads its sample there, and the editor steps edit it through the same
 * containers as the old layout. The Start step has no footer: each gallery
 * card carries its own "Start with this template" button.
 * antd components inside are themed with the v2 palette via ConfigProvider (see theme.ts).
 * There is no compile button: the Logic step compiles its logic when it
 * opens, and every move to Simulate — Next or the stepper — compiles it
 * again if it changed; a compile error keeps the user where they are with
 * the error in view (see useCompileOnArrival.ts). Simulate runs the compiled
 * logic through the store's initContract / triggerContract (SimulateView.tsx).
 * A template without logic has nothing to simulate: Next and Back pass over
 * Simulate, and the stepper shows it greyed out.
 * Deploy is still a placeholder.
 * In browsers with WebMCP, the user's agent can read the draft through the
 * tools in src/webmcp while this layout is mounted.
 * Rendered from App.tsx when the "Enable Design v2" (isDesignV2Enabled) feature flag is on.
 */
const DesignV2Layout = () => {
  // The CSS shell follows html[data-theme] (set in App.tsx); antd needs the algorithm passed in.
  const isDark = useAppStore((s) => s.backgroundColor === "#121212");
  const view = useDesignV2Store((s) => s.view);
  const setView = useDesignV2Store((s) => s.setView);
  const start = useDesignV2Store((s) => s.start);
  const selectedTemplate = useDesignV2Store((s) => s.selectedTemplate);
  const selectTemplate = useDesignV2Store((s) => s.selectTemplate);
  const pick = usePickTemplate();
  useWebMcpTools();

  /**
   * "Start building": enter the flow on a template — the first card unless
   * one was already picked, a share link already loaded one, or the user
   * already has work open (for example from the classic playground), which is
   * kept rather than replaced.
   */
  const handleStart = () => {
    const app = useAppStore.getState();
    const currentTemplate = app.sampleName === SHARED_TEMPLATE_NAME
      ? SHARED_TEMPLATE_NAME
      : cardNameFor(app.sampleName);
    if (selectedTemplate && selectedTemplate !== currentTemplate) {
      // The classic playground can load a different sample while this layout
      // is hidden. Keep the current work, but update the gallery selection to
      // match the sample that is actually in the app store.
      selectTemplate(currentTemplate);
    } else if (!selectedTemplate) {
      if (app.sampleName === SHARED_TEMPLATE_NAME) selectTemplate(SHARED_TEMPLATE_NAME);
      else if (hasWorkInProgress(app)) selectTemplate(currentTemplate);
      else pick(DEFAULT_TEMPLATE);
    }
    start();
  };

  /** Steps the flow passes over: Simulate, while the template has no logic. */
  const hasLogic = usePendingLogic() !== null;
  const isSkipped = (id: DesignV2View) => id === STEP_ID.simulate && !hasLogic;

  /** Id of the latest move; a move to Simulate still compiling is void once a newer one starts. */
  const latestMove = useRef(0);

  /**
   * Returning from the classic playground remounts this layout on whichever
   * step was open before. If that step is Simulate, run the same compile gate
   * as navigate() so uncompiled or edited logic cannot deadlock Simulate or
   * execute stale JS.
   */
  useEffect(() => {
    if (useDesignV2Store.getState().view !== STEP_ID.simulate) return;
    const move = latestMove.current;
    let cancelled = false;
    void (async () => {
      const result = await ensureLogicCompiles();
      const superseded =
        cancelled ||
        move !== latestMove.current ||
        useDesignV2Store.getState().view !== STEP_ID.simulate;
      if (superseded || result === "cancelled") return;
      if (result === "failed") {
        void message.error(FOOTER.logicBlocked);
        setView(STEP_ID.logic);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setView]);

  /**
   * Any move to another step — Next, Back or the stepper. Simulate opens
   * only if the logic compiles. A move that waited on the compile is dropped
   * if, meanwhile, a newer move started, the step changed (e.g. back to
   * Template to pick another sample) or the template was replaced.
   */
  const navigate = (target: DesignV2View) => {
    if (isSkipped(target)) return;
    const move = ++latestMove.current;
    const from = useDesignV2Store.getState().view;
    void (async () => {
      if (target === STEP_ID.simulate) {
        const result = await ensureLogicCompiles();
        const superseded = move !== latestMove.current || useDesignV2Store.getState().view !== from;
        if (superseded || result === "cancelled") return;
        if (result === "failed") {
          void message.error(FOOTER.logicBlocked);
          return;
        }
        // The editor may have been emptied while the compile ran: then there is
        // no logic to simulate. Read the store now, not this render's hasLogic.
        if (pendingLogic(useAppStore.getState().editorLogicTs) === null) return;
      }
      setView(target);
    })();
  };
  /** The nearest step before (-1) or after (+1) the current one that is not skipped. */
  const neighbour = (direction: -1 | 1) => {
    const index = STEPS.findIndex((step) => step.id === view);
    if (index < 0) return undefined;
    for (let i = index + direction; i >= 0 && i < STEPS.length; i += direction) {
      if (!isSkipped(STEPS[i].id)) return STEPS[i].id;
    }
    return undefined;
  };
  const next = () => {
    const target = neighbour(1);
    if (target !== undefined) navigate(target);
  };
  const back = () => {
    const target = neighbour(-1);
    if (target !== undefined) navigate(target);
  };

  const showChrome = view !== "welcome";
  const showFooter = showChrome && view !== FIRST_STEP;

  return (
    <ConfigProvider theme={designV2Theme(isDark)}>
    <div className="nd-root">
      {/* Hidden iframe the store runs compiled logic in (initContract / triggerContract). */}
      <SandboxFrame />
      <Rail />
      <div className="nd-main">
        <DesignV2Notice />
        <Header view={view} onNavigate={navigate} isSkipped={isSkipped} />
        <div className="nd-body">
          <div className="nd-body-content">
            <ViewSwitch view={view} onStart={handleStart} />
          </div>
        </div>
        {showFooter && <Footer view={view} onBack={back} onNext={next} />}
      </div>
    </div>
    </ConfigProvider>
  );
};

export default DesignV2Layout;
