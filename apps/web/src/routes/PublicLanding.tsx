import { motion } from "framer-motion";
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  FileText,
  Headphones,
  Layers3,
  Library,
  Mic2,
  PenLine,
  Play,
  ShieldCheck,
  Sparkles,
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

const visualTiles = [
  {
    title: "World texture",
    copy: "Atmospheric scenes for story hooks.",
    src: "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=900&q=82",
    alt: "A cinematic night mountain sky with stars."
  },
  {
    title: "Manuscript flow",
    copy: "Book-length imports become workable modules.",
    src: "https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=900&q=82",
    alt: "Books arranged on a warm library table."
  },
  {
    title: "Journey mood",
    copy: "Narration, pacing, and chapter identity stay visible.",
    src: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=82",
    alt: "A dramatic outdoor landscape at golden hour."
  }
];

const previewLines = [
  "Chapter 01 - The Lamp Beneath the Floorboards",
  "Voice: warm, curious, close-mic",
  "[whisper] The map was still breathing.",
  "[pause 0.6s] Then the house answered."
];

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
          <p className="landing-kicker">
            <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
            AI story studio for narrated worlds
          </p>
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

      <section className="landing-section landing-section--visuals" aria-labelledby="visuals-title">
        <div className="landing-section__intro">
          <p className="landing-eyebrow">Visual Direction</p>
          <h2 id="visuals-title">Designed around cinematic story matter, not empty app chrome.</h2>
        </div>

        <div className="landing-photo-grid">
          {visualTiles.map((tile, index) => (
            <motion.figure
              className="landing-photo"
              key={tile.title}
              initial={{ opacity: 0, y: 26 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-120px" }}
              transition={{ delay: index * 0.08, duration: 0.62, ease: [0.16, 1, 0.3, 1] }}
            >
              <img src={tile.src} alt={tile.alt} loading="lazy" />
              <figcaption>
                <strong>{tile.title}</strong>
                <span>{tile.copy}</span>
              </figcaption>
            </motion.figure>
          ))}
        </div>
      </section>

      <section className="landing-section landing-section--voices" id="voices" aria-labelledby="voices-title">
        <div className="landing-voice-card">
          <div>
            <p className="landing-eyebrow">Narration Syntax</p>
            <h2 id="voices-title">Review performance cues before the story leaves create mode.</h2>
            <p>
              The agent can show the final listening syntax first, then publish only after the creator asks for the
              library handoff.
            </p>
          </div>

          <div className="landing-code-preview" aria-label="Narration preview">
            <div className="landing-code-preview__mast">
              <Mic2 size={16} strokeWidth={1.8} aria-hidden="true" />
              <span>Preview pass</span>
            </div>
            {previewLines.map((line) => (
              <code key={line}>{line}</code>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-final" aria-labelledby="final-title">
        <p className="landing-eyebrow">Start From The First Line</p>
        <h2 id="final-title">Turn the next story idea into a playable world.</h2>
        <div className="landing-final__actions">
          <button type="button" className="landing-button landing-button--primary" onClick={requestSignup}>
            Create an account
            <ArrowRight size={16} strokeWidth={1.9} aria-hidden="true" />
          </button>
          <button type="button" className="landing-button landing-button--glass" onClick={requestLogin}>
            I already have one
          </button>
        </div>
      </section>

      <footer className="landing-footer">
        <span>Narrio</span>
        <span>Story creation, narration previews, and library playback.</span>
      </footer>
    </main>
  );
}
