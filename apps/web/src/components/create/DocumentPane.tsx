import { Check, Code2, FileText, Save, Sparkles, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { JobStatus } from "../../hooks/useGenerationChat.js";

interface DocumentPaneProps {
  draftDocument: string;
  previewSsml: string;
  jobStatus: JobStatus;
  saving: boolean;
  building: boolean;
  publishing: boolean;
  onSavePreview: (nmd: string) => Promise<void>;
  onBuildPreview: () => Promise<void>;
  onPublish: () => Promise<void>;
}

type DocumentTab = "script" | "ssml";

export function DocumentPane({
  draftDocument,
  previewSsml,
  jobStatus,
  saving,
  building,
  publishing,
  onSavePreview,
  onBuildPreview,
  onPublish
}: DocumentPaneProps) {
  const hasContent = draftDocument.trim().length > 0;
  const previewReady = jobStatus === "PREVIEW_READY" || jobStatus === "DONE";
  const finalized = jobStatus === "DONE";
  const needsReview = jobStatus === "NEEDS_REVIEW";
  const [tab, setTab] = useState<DocumentTab>("script");
  const [editableScript, setEditableScript] = useState(draftDocument);
  const [confirmingPublish, setConfirmingPublish] = useState(false);
  const dirty = editableScript !== draftDocument;
  const cueCount = countCueTokens(draftDocument);
  const title = useMemo(() => extractTitle(draftDocument) ?? "The Untitled Story", [draftDocument]);

  const pipelineRunning =
    jobStatus === "PREVIEWING"
    || jobStatus === "STRUCTURING"
    || jobStatus === "VALIDATING"
    || jobStatus === "ENRICHING"
    || jobStatus === "COMPILING"
    || jobStatus === "PUBLISHING";
  const inProgress = pipelineRunning || building || publishing;
  const canBuildPreview = hasContent && !previewReady && !inProgress && !needsReview;
  const canPublish = previewReady && !finalized && !inProgress && !dirty;

  useEffect(() => {
    setEditableScript(draftDocument);
  }, [draftDocument]);

  async function handleSave() {
    if (!dirty || saving) return;
    await onSavePreview(editableScript);
  }

  async function handleBuildPreview() {
    if (!canBuildPreview) return;
    await onBuildPreview();
  }

  async function handleConfirmPublish() {
    setConfirmingPublish(false);
    await onPublish();
  }

  return (
    <section className={previewReady ? "document-pane document-pane--preview" : "document-pane"} aria-label="Live story draft">
      <header className="document-pane__header">
        <div className="document-pane__topline">
          <div>
            <p className="eyebrow">{previewReady ? "final preview" : "live draft"}</p>
            <h2>{title}</h2>
          </div>
          {previewReady && (
            <div className="document-pane__tabs" role="tablist" aria-label="Preview format">
              <button
                type="button"
                className={tab === "script" ? "is-active" : ""}
                onClick={() => setTab("script")}
                role="tab"
                aria-selected={tab === "script"}
              >
                <FileText size={14} aria-hidden="true" />
                Script
              </button>
              <button
                type="button"
                className={tab === "ssml" ? "is-active" : ""}
                onClick={() => setTab("ssml")}
                role="tab"
                aria-selected={tab === "ssml"}
              >
                <Code2 size={14} aria-hidden="true" />
                SSML
              </button>
            </div>
          )}
        </div>

        {hasContent && (
          <div className="document-pane__meta" aria-label="Narration metadata">
            <span>{finalized ? "in library" : previewReady ? "reviewable" : jobStatus.toLowerCase()}</span>
            <span>{cueCount} cue{cueCount === 1 ? "" : "s"}</span>
            <span>{estimateWords(draftDocument)} words</span>
          </div>
        )}

        {!previewReady && hasContent && (
          <div className="document-pane__actions">
            <button
              type="button"
              className="primary-button"
              disabled={!canBuildPreview}
              onClick={() => void handleBuildPreview()}
              title={
                needsReview
                  ? "Structure could not be approved. Revise the draft and try again."
                  : "Run the enricher and prepare the final preview"
              }
            >
              <Sparkles size={14} aria-hidden="true" />
              {inProgress ? "Building preview..." : "Build preview"}
            </button>
          </div>
        )}

        {previewReady && !finalized && tab === "script" && (
          <div className="document-pane__actions">
            <button
              type="button"
              className="ghost-button"
              disabled={!dirty || saving || publishing}
              onClick={() => void handleSave()}
            >
              {dirty ? <Save size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
              {saving ? "Saving..." : dirty ? "Save preview" : "Saved"}
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={!canPublish}
              onClick={() => setConfirmingPublish(true)}
              title={
                dirty
                  ? "Save your edits before sending to the library."
                  : "Move this story to your library and start audio rendering"
              }
            >
              <Send size={14} aria-hidden="true" />
              {publishing ? "Sending..." : "Send to library"}
            </button>
          </div>
        )}

        {jobStatus !== "PENDING" && !previewReady && (
          <p className="document-pane__status">
            {needsReview
              ? "Needs review. The structure could not be approved after retries."
              : inProgress
                ? "Building the final preview in the background. You can stay on this page while Narrio prepares the script and SSML."
                : `Status: ${jobStatus.toLowerCase()}...`}
          </p>
        )}
        {previewReady && (
          <p className="document-pane__status">
            {finalized
              ? "This story has been sent to the library."
              : "Review the final result. Ask Narrio for revisions, edit the script directly, then click Send to library when it's ready."}
          </p>
        )}
      </header>

      <article className="document-pane__body">
        {hasContent ? (
          previewReady ? (
            tab === "script" ? (
              <textarea
                className="document-editor"
                value={editableScript}
                onChange={(event) => setEditableScript(event.currentTarget.value)}
                readOnly={finalized}
                spellCheck={false}
                aria-label="Editable Narrio final script"
              />
            ) : (
              <pre className="document-code" aria-label="ElevenLabs SSML preview"><code>{previewSsml || "SSML will appear after saving the script."}</code></pre>
            )
          ) : (
            <div className="document-prose" aria-label="Narrio Markdown preview">
              {renderPreviewBlocks(draftDocument)}
            </div>
          )
        ) : (
          <p className="document-empty">
            As you chat on the left, the full story will take shape here, paragraph by paragraph.
            When it looks ready, click <strong>Build preview</strong> above to run the enricher.
          </p>
        )}
      </article>

      {confirmingPublish && (
        <div className="document-pane__confirm" role="dialog" aria-modal="true" aria-labelledby="confirm-publish-title">
          <div className="document-pane__confirm-card">
            <h3 id="confirm-publish-title">Send to library?</h3>
            <p>
              This moves the story into your library and starts rendering the audio.
              You won't be able to edit the script after this.
            </p>
            <div className="document-pane__confirm-actions">
              <button
                type="button"
                className="ghost-button"
                onClick={() => setConfirmingPublish(false)}
                disabled={publishing}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => void handleConfirmPublish()}
                disabled={publishing}
              >
                <Send size={14} aria-hidden="true" />
                {publishing ? "Sending..." : "Send to library"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function extractTitle(draft: string): string | null {
  const firstHeading = draft.match(/^#\s+([^\n]+)/m);
  if (firstHeading?.[1]) return firstHeading[1].trim();
  return null;
}

function countCueTokens(draft: string): number {
  return draft.match(/\[[a-z][a-z-]*(?::[^\]]+)?\]|\{[^}]+\}/giu)?.length ?? 0;
}

function estimateWords(draft: string): number {
  return draft
    .replace(/^---[\s\S]*?---/u, "")
    .replace(/\[[^\]]+\]|\{[^}]+\}|^#+\s+/gmu, " ")
    .split(/\s+/u)
    .filter(Boolean).length;
}

function renderPreviewBlocks(draft: string) {
  return draft
    .replace(/^---[\s\S]*?---\s*/u, "")
    .split(/\n{2,}/u)
    .map((block, index) => {
      const trimmed = block.trim();
      if (!trimmed) return null;
      if (trimmed.startsWith("#")) {
        return <h3 key={index}>{trimmed.replace(/^#+\s*/u, "")}</h3>;
      }
      if (/^\{[^}]+\}$/u.test(trimmed)) {
        return <p key={index} className="document-cue document-cue--scene">{trimmed}</p>;
      }
      return <p key={index}>{renderInlineCues(trimmed)}</p>;
    });
}

function renderInlineCues(value: string) {
  const parts = value.split(/(\[[a-z][a-z-]*(?::[^\]]+)?\])/giu);
  return parts.map((part, index) => {
    if (/^\[[a-z][a-z-]*(?::[^\]]+)?\]$/iu.test(part)) {
      return <span key={index} className="document-cue">{part}</span>;
    }
    return part;
  });
}
