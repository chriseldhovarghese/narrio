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

  return (
    <section className="document-pane" aria-label="Live story draft">
      <header className="document-pane__header">
        <p className="eyebrow">Live draft</p>
        <h2>{extractTitle(draftDocument) ?? "The Untitled Story"}</h2>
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
          <pre className="document-prose">{draftDocument}</pre>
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
