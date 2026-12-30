import { Button, Modal } from "antd";
import { ModelDataView } from "./ModelDataView";
import { TextView } from "./TextView";
import { LogicView } from "./LogicView";
import SimulateView from "./SimulateView";
import SampleArt from "./SampleArt";
import ImportTemplates from "./ImportTemplates";
import { DeployView } from "./DeployView";
import useDesignV2Store from "../../store/designV2Store";
import useAppStore from "../../store/store";
import { usePickTemplate } from "./usePickTemplate";
import { hasUnsavedTemplateChanges } from "../../utils/templateChanges";
import { STEP_KEY, type DesignV2View } from "../../types/designV2.types";
import {
  URLS,
  WELCOME,
  START,
  START_SAMPLES,
  START_BLANK,
  sampleNameFor,
  type StartSample,
} from "./constants";

/*
 * Welcome hero and template gallery. Each is swapped
 * in by DesignV2Layout based on `view`; the editor steps live in their own files.
 */

interface WelcomeViewProps {
  onStart: () => void;
}

/**
 * Dark hero card: Accord Project wordmark, headline and the two CTAs.
 * "How it works" opens the docs site in a new tab (hence the ↗ in its label).
 * A note under the buttons says what the playground is for — learning the
 * structure of a template and prototyping — and points developers to VS Code.
 */
export const WelcomeView = ({ onStart }: WelcomeViewProps) => {
  const setAiAgentPanelOpen = useDesignV2Store((s) => s.setAiAgentPanelOpen);
  return (
    <div className="nd-view nd-view-welcome">
      <div className="nd-hero">
        <div className="nd-hero-grid" />
        <img className="nd-hero-logo" src={WELCOME.logoSrc} alt={WELCOME.logoAlt} />
        <div className="nd-spacer" />
        <h1 className="nd-hero-title">
          {WELCOME.titleLine}
          <br />
          <span className="nd-hero-title-accent">{WELCOME.titleAccent}</span>
        </h1>
        <p className="nd-hero-sub">
          {WELCOME.subtitleLine1}
          <br />
          {WELCOME.subtitleLine2}
        </p>
        <div className="nd-hero-actions">
          <Button type="primary" size="large" shape="round" onClick={onStart}>
            {WELCOME.start} →
          </Button>
          <Button ghost size="large" shape="round" href={URLS.templateDocs} target="_blank" rel="noopener noreferrer">
            {WELCOME.howItWorks}
          </Button>
        </div>
        <p className="nd-hero-note">
          {WELCOME.ideNote}{" "}
          <a href={URLS.vscodeTutorial} target="_blank" rel="noopener noreferrer">
            {WELCOME.ideNoteLink}
          </a>
          {" · "}
          <button type="button" className="nd-hero-note-button" onClick={() => setAiAgentPanelOpen(true, "hero")}>
            {WELCOME.ideNoteAgentPanel}
          </button>
          {" · "}
          <a href={URLS.skills} target="_blank" rel="noopener noreferrer">
            {WELCOME.ideNoteSkillsLink}
          </a>
          {" · "}
          <a href={URLS.apap} target="_blank" rel="noopener noreferrer">
            {WELCOME.ideNoteApapLink}
          </a>
        </p>
        <div className="nd-spacer" />
      </div>
    </div>
  );
};

interface SampleCardProps {
  sample: StartSample;
  /** The card's template is the one currently loaded (e.g. after Back from a later step). */
  current: boolean;
  onOpen: () => void;
}

/**
 * One gallery card: an illustration on top; name, tagline, a short list
 * of what the template demonstrates (omitted on the blank card) and its own
 * "Start with this template" button underneath. Nothing else on the card is
 * clickable — picking and opening a template is one click.
 */
const SampleCard = ({ sample, current, onOpen }: SampleCardProps) => {
  const classes = [
    "nd-sample-card",
    `nd-sample-card-${sample.accent}`,
    current ? "nd-sample-card-current" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article className={classes} aria-current={current ? "true" : undefined} aria-label={sample.name}>
      <div className="nd-sample-art">
        <SampleArt kind={sample.art} />
      </div>
      <div className="nd-sample-foot">
        <div className="nd-sample-foot-row">
          <span className="nd-sample-name">{sample.name}</span>
          {current && <span className="nd-sample-current">{START.current}</span>}
        </div>
        <p className="nd-sample-tagline">{sample.tagline}</p>
        {sample.demonstrates.length > 0 && (
          <ul className="nd-sample-learn" aria-label={START.learnLabel(sample.name)}>
            {sample.demonstrates.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        )}
        <Button
          type="primary"
          block
          className="nd-sample-open"
          aria-label={START.openLabel(sample.name)}
          onClick={onOpen}
        >
          {START.open}
        </Button>
      </div>
    </article>
  );
};

/**
 * "Choose a template" gallery: a curated set of cards, each opening the flow
 * on its template in one click. The blank template is the last card, styled
 * like the others, so the choice reads as one set of options.
 */
export const StartView = () => {
  const selectedTemplate = useDesignV2Store((s) => s.selectedTemplate);
  const goNext = useDesignV2Store((s) => s.goNext);
  const pick = usePickTemplate();
  const [modal, modalContext] = Modal.useModal();
  // Opening the card already in use carries on with it as it is, so edits
  // (including work kept from the classic playground) are not reloaded away.
  // It only counts as in use while the app still holds that card's sample:
  // the classic playground may have loaded another one since.
  const open = (name: string) => {
    const app = useAppStore.getState();
    const inUse = name === selectedTemplate && app.sampleName === sampleNameFor(name);
    if (inUse) {
      goNext();
      return;
    }

    const load = () => {
      pick(name);
      goNext();
    };
    const currentSample = app.samples.find((sample) => sample.NAME === app.sampleName);
    if (hasUnsavedTemplateChanges(app, currentSample)) {
      void modal.confirm({
        title: START.confirmSwitch.title,
        content: START.confirmSwitch.content,
        okText: START.confirmSwitch.ok,
        cancelText: START.confirmSwitch.cancel,
        onOk: load,
      });
      return;
    }
    load();
  };

  return (
    <>
      {modalContext}
      <div className="nd-view nd-view-start">
        <div className="nd-start-head">
          <span className="nd-start-title">{START.title}</span>
          <span className="nd-start-hint">{START.hint}</span>
        </div>
        <div className="nd-sample-grid">
          {[...START_SAMPLES, START_BLANK].map((sample) => (
            <SampleCard
              key={sample.name}
              sample={sample}
              current={selectedTemplate === sample.name}
              onOpen={() => open(sample.name)}
            />
          ))}
        </div>
        <ImportTemplates />
      </div>
    </>
  );
};

interface ViewSwitchProps {
  view: DesignV2View;
  onStart: () => void;
}

export const ViewSwitch = ({ view, onStart }: ViewSwitchProps) => {
  if (view === "welcome") return <WelcomeView onStart={onStart} />;
  const key = STEP_KEY[view];
  if (key === "template") return <StartView />;
  if (key === "modelData") return <ModelDataView />;
  if (key === "text") return <TextView />;
  if (key === "logic") return <LogicView />;
  if (key === "simulate") return <SimulateView />;
  return <DeployView />;
};
