import type { JobStatus } from "../../hooks/useGenerationChat.js";

interface DocumentPaneProps {
  draftDocument: string;
  jobStatus: JobStatus;
  canFinalize: boolean;
  finalizing: boolean;
  onFinalize: () => void;
}

export function DocumentPane({
  draftDocument,
  jobStatus,
  canFinalize,
  finalizing,
  onFinalize
}: DocumentPaneProps) {
  const hasContent = draftDocument.trim().length > 0;
  const finalized = jobStatus === "DONE";
  const needsReview = jobStatus === "NEEDS_REVIEW";
  const cueCount = countCueTokens(draftDocument);

  return (
    <section className="document-pane" aria-label="Live story draft">
      <header className="document-pane__header">
        <p className="eyebrow">{finalized ? "final narration script" : "live draft"}</p>
        <h2>{extractTitle(draftDocument) ?? "The Untitled Story"}</h2>
        {hasContent && (
          <div className="document-pane__meta" aria-label="Narration metadata">
            <span>{finalized ? "ready" : jobStatus.toLowerCase()}</span>
            <span>{cueCount} cue{cueCount === 1 ? "" : "s"}</span>
            <span>{estimateWords(draftDocument)} words</span>
          </div>
        )}
        <div className="document-pane__actions">
          <button type="button" className="ghost-button" disabled={!finalized}>
            Export .md
          </button>
          <button type="button" className="ghost-button" disabled={!finalized}>
            Export .pdf
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!canFinalize || finalizing}
            onClick={onFinalize}
          >
            {finalizing ? "Finalizing..." : finalized ? "Finalized" : "Finalize"}
          </button>
        </div>
        {jobStatus !== "PENDING" && !finalized && (
          <p className="document-pane__status">
            {needsReview
              ? "Needs review. The structure could not be approved after retries."
              : `Status: ${jobStatus.toLowerCase()}...`}
          </p>
        )}
      </header>
      <article className="document-pane__body">
        {hasContent ? (
          <div className="document-prose" aria-label="Narrio Markdown preview">
            {renderPreviewBlocks(draftDocument)}
          </div>
        ) : (
          <p className="document-empty">
            As you chat on the left, the full story will take shape here, paragraph by paragraph.
            When it feels ready, hit <strong>Finalize</strong> and Narrio's agents will polish it
            into a narrate-able book.
          </p>
        )}
      </article>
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
