import { motion } from "framer-motion";
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  CheckCircle2,
  FileText,
  Headphones,
  Layers3,
  Library,
  Mic2,
  PenLine,
  Play,
  ShieldCheck,
  Volume2,
  Wand2,
  type LucideIcon
} from "lucide-react";
import { WelcomeTerminal } from "../components/create/WelcomeTerminal.js";
import type { AuthMode } from "../components/auth/AuthModal.js";
import "./publicLanding.css";

interface PublicLandingProps {
  onAuthRequired: (mode?: AuthMode) => void;
}

interface LandingFeature {
  icon: LucideIcon;
  title: string;
  copy: string;
  tone: "gold" | "mint" | "rose" | "blue";
}

const features: LandingFeature[] = [
  {
    icon: PenLine,
    title: "Story-first creation",
    copy: "Begin with a scene, a manuscript, or a loose idea and shape it into a structured listening journey.",
    tone: "gold"
  },
  {
    icon: AudioLines,
    title: "Voice-ready drafts",
    copy: "Preview narration syntax before publishing, then keep refining tone, pacing, and performance cues.",
    tone: "mint"
  },
  {
    icon: Layers3,
    title: "Chapter systems",
    copy: "Long stories become organized modules with clean handoffs from draft to library playback.",
    tone: "blue"
  },
  {
    icon: ShieldCheck,
    title: "Account-bound work",
    copy: "Sessions, imports, generated previews, and finished stories stay tied to the signed-in creator.",
    tone: "rose"
  }
];

const workflow = [
  { label: "01", title: "Prompt or import", copy: "Drop in a manuscript or seed a new world from a few vivid lines." },
  { label: "02", title: "Shape with the agent", copy: "Chat through structure, tone, chapters, and narration details." },
  { label: "03", title: "Inspect the final pass", copy: "Review the listening-ready result before it ever reaches the library." },
  { label: "04", title: "Publish when ready", copy: "Send approved stories into an organized playback collection." }
];

const studioPanels: Array<{ icon: LucideIcon; title: string; meta: string; copy: string }> = [
  {
    icon: FileText,
    title: "Manuscript intake",
    meta: "PDF EPUB TXT",
    copy: "Long drafts enter as workable sections instead of one fragile block."
  },
  {
    icon: Wand2,
    title: "Agent shaping",
    meta: "Scene logic",
    copy: "The chat agent keeps structure, pacing, and edits visible before publishing."
  },
  {
    icon: AudioLines,
    title: "Voice review",
    meta: "Syntax pass",
    copy: "Performance cues can be inspected and changed before library handoff."
  }
];

const previewLines = [
  "Chapter 01 - The Lamp Beneath the Floorboards",
  "Voice: warm, curious, close-mic",
  "[whisper] The map was still breathing.",
  "[pause 0.6s] Then the house answered."
];

const cueChips = ["warm narrator", "scene pause", "soft whisper", "bright reveal"];

export function PublicLanding({ onAuthRequired }: PublicLandingProps) {
  const requestSignup = () => onAuthRequired("signup");
  const requestLogin = () => onAuthRequired("login");

  return (
    <main className="landing-page" id="home">
      <div className="landing-lightfield" aria-hidden="true" />

      <nav className="landing-nav" aria-label="Public navigation">
        <a className="landing-brand" href="#home" aria-label="Narrio home">
          <span className="brand-mark__glyph" aria-hidden="true" />
          <span>Narrio</span>
        </a>

        <div className="landing-nav__links" aria-label="Landing sections">
          <a href="#features">Features</a>
          <a href="#workflow">Workflow</a>
          <a href="#library">Library</a>
          <a href="#voices">Voices</a>
        </div>

        <div className="landing-nav__actions">
          <button type="button" className="landing-nav__login" onClick={requestLogin}>
            Log in
          </button>
          <button type="button" className="landing-nav__signup" onClick={requestSignup}>
            Sign up
          </button>
        </div>
      </nav>

      <section className="landing-hero" aria-labelledby="landing-title">
        <motion.div
          className="landing-hero__copy"
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        >
          <p className="landing-kicker">Narrio creation system</p>
          <h1 id="landing-title">Create listening stories that feel finished before they reach the library.</h1>
          <p className="landing-hero__lead">
            Narrio turns prompts, drafts, and full manuscripts into editable story sessions with narration syntax,
            chapter structure, and a library-ready playback path.
          </p>

          <div className="landing-hero__actions">
            <button type="button" className="landing-button landing-button--primary" onClick={requestSignup}>
              Start creating
              <ArrowRight size={16} strokeWidth={1.9} aria-hidden="true" />
            </button>
            <button type="button" className="landing-button landing-button--ghost" onClick={requestLogin}>
              Log in
            </button>
          </div>

          <div className="landing-proof" aria-label="Narrio highlights">
            <span>Draft</span>
            <span>Preview</span>
            <span>Listen</span>
          </div>
        </motion.div>

        <motion.div
          className="landing-create-stage"
          initial={{ opacity: 0, y: 38, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.12, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="landing-create-stage__halo" aria-hidden="true" />
          <WelcomeTerminal
            variant="landing"
            headingLevel="h2"
            autoFocus={false}
            authRequired
            onAuthRequired={requestSignup}
            onSend={() => undefined}
          />
        </motion.div>
      </section>

      <section className="landing-section landing-section--features" id="features" aria-labelledby="features-title">
        <motion.div
          className="landing-section__intro"
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-120px" }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        >
          <p className="landing-eyebrow">Studio System</p>
          <h2 id="features-title">A creation surface that stays flexible until the story is truly ready.</h2>
        </motion.div>

        <div className="landing-feature-grid">
          {features.map((feature, index) => (
            <motion.article
              className="landing-feature"
              data-tone={feature.tone}
              key={feature.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-110px" }}
              transition={{ delay: index * 0.06, duration: 0.58, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="landing-feature__icon">
                <feature.icon size={19} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h3>{feature.title}</h3>
              <p>{feature.copy}</p>
            </motion.article>
          ))}
        </div>
      </section>

      <section className="landing-section landing-section--workflow" id="workflow" aria-labelledby="workflow-title">
        <div className="landing-section__intro landing-section__intro--split">
          <div>
            <p className="landing-eyebrow">Workflow</p>
            <h2 id="workflow-title">From spark to finished audio, without losing edit control.</h2>
          </div>
          <button type="button" className="landing-button landing-button--glass" onClick={requestSignup}>
            Open the studio
            <Wand2 size={16} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>

        <div className="landing-workflow">
          {workflow.map((step, index) => (
            <motion.article
              className="landing-step"
              key={step.label}
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ delay: index * 0.07, duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            >
              <span>{step.label}</span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.copy}</p>
              </div>
            </motion.article>
          ))}
        </div>
      </section>

      <section className="landing-section landing-section--showcase" id="library" aria-labelledby="library-title">
        <div className="landing-showcase__copy">
          <p className="landing-eyebrow">Library Preview</p>
          <h2 id="library-title">Finished stories land in a playback space built for browsing and returning.</h2>
          <p>
            Wider story cards, visible chapter state, and listening-focused controls give each generated story a clear
            destination after the creator approves it.
          </p>
        </div>

        <motion.div
          className="landing-product"
          initial={{ opacity: 0, y: 28 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-120px" }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Narrio product mockup"
        >
          <div className="landing-product__rail">
            <span className="brand-mark__glyph" aria-hidden="true" />
            <Library size={17} strokeWidth={1.8} aria-hidden="true" />
            <BookOpen size={17} strokeWidth={1.8} aria-hidden="true" />
            <Headphones size={17} strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div className="landing-product__main">
            <div className="landing-product__top">
              <span>Library</span>
              <button type="button" onClick={requestSignup}>
                New story
              </button>
            </div>
            <div className="landing-story-row landing-story-row--active">
              <div>
                <strong>The Clockwork Orchard</strong>
                <span>12 modules - narration preview ready</span>
              </div>
              <Play size={16} strokeWidth={2} aria-hidden="true" />
            </div>
            <div className="landing-story-row">
              <div>
                <strong>Moonlight Under the Library</strong>
                <span>8 modules - final review</span>
              </div>
              <Volume2 size={16} strokeWidth={1.9} aria-hidden="true" />
            </div>
            <div className="landing-product__reader">
              <div>
                <p>Now playing</p>
                <h3>The Lamp Beneath the Floorboards</h3>
              </div>
              <div className="landing-product__bars" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      <section className="landing-section landing-section--orchestration" id="studio" aria-labelledby="studio-title">
        <motion.div
          className="landing-orchestration"
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-120px" }}
          transition={{ duration: 0.68, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="landing-orchestration__copy">
            <p className="landing-eyebrow">Creation Pipeline</p>
            <h2 id="studio-title">A glass control room for drafts, chapters, and narration decisions.</h2>
            <p>
              The lower half of the product should feel like a working studio, not a gallery. Every panel shows where
              a story is in the process and what can still be changed.
            </p>
          </div>

          <div className="landing-orchestration__deck" aria-label="Narrio pipeline mockup">
            <span className="landing-orchestration__orb landing-orchestration__orb--one" aria-hidden="true" />
            <span className="landing-orchestration__orb landing-orchestration__orb--two" aria-hidden="true" />
            <div className="landing-orchestration__timeline" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            {studioPanels.map((panel, index) => (
              <motion.article
                className="landing-system-card"
                key={panel.title}
                initial={{ opacity: 0, y: 22, scale: 0.98 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={{ once: true, margin: "-110px" }}
                transition={{ delay: index * 0.08, duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              >
                <span className="landing-system-card__icon">
                  <panel.icon size={18} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <div>
                  <small>{panel.meta}</small>
                  <h3>{panel.title}</h3>
                  <p>{panel.copy}</p>
                </div>
              </motion.article>
            ))}
          </div>
        </motion.div>
      </section>

      <section className="landing-section landing-section--voices" id="voices" aria-labelledby="voices-title">
        <motion.div
          className="landing-voice-card"
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-120px" }}
          transition={{ duration: 0.68, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="landing-voice-card__copy">
            <p className="landing-eyebrow">Narration Syntax</p>
            <h2 id="voices-title">Review performance cues before the story leaves create mode.</h2>
            <p>
              The agent can show the final listening syntax first, then publish only after the creator asks for the
              library handoff.
            </p>
            <div className="landing-cue-row" aria-label="Voice cue examples">
              {cueChips.map((cue) => (
                <span key={cue}>{cue}</span>
              ))}
            </div>
          </div>

          <div className="landing-voice-lab" aria-label="Narration preview">
            <span className="landing-voice-lab__liquid" aria-hidden="true" />
            <div className="landing-voice-lab__header">
              <div>
                <Mic2 size={16} strokeWidth={1.8} aria-hidden="true" />
                <span>Preview pass</span>
              </div>
              <small>Editable</small>
            </div>
            <div className="landing-voice-wave" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
            <div className="landing-code-preview">
              {previewLines.map((line, index) => (
                <motion.code
                  key={line}
                  initial={{ opacity: 0, x: 14 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.18 + index * 0.07, duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                >
                  {line}
                </motion.code>
              ))}
            </div>
          </div>
        </motion.div>
      </section>

      <section className="landing-final" aria-labelledby="final-title">
        <div className="landing-final__copy">
          <p className="landing-eyebrow">Ready Studio</p>
          <h2 id="final-title">Open a session and keep control until the final handoff.</h2>
          <p>
            Start privately, review the generated result, adjust the narration syntax, then send it to the library only
            when it feels right.
          </p>
          <div className="landing-final__actions">
            <button type="button" className="landing-button landing-button--primary" onClick={requestSignup}>
              Create an account
              <ArrowRight size={16} strokeWidth={1.9} aria-hidden="true" />
            </button>
            <button type="button" className="landing-button landing-button--glass" onClick={requestLogin}>
              I already have one
            </button>
          </div>
        </div>
        <div className="landing-final__dock" aria-label="Final workflow preview">
          <span className="landing-final__pulse" aria-hidden="true" />
          <div>
            <CheckCircle2 size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>Final review visible</span>
          </div>
          <div>
            <AudioLines size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>Voice syntax editable</span>
          </div>
          <div>
            <Library size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>Library handoff on request</span>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <span>Narrio</span>
        <span>Story creation, narration previews, and library playback.</span>
      </footer>
    </main>
  );
}
