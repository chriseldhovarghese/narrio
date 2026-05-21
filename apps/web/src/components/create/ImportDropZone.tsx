import { useState, type DragEvent } from "react";

export function ImportDropZone() {
  const [isDragOver, setIsDragOver] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragOver(true);
  }

  function onDragLeave() {
    setIsDragOver(false);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) setPicked(file.name);
  }

  return (
    <div
      className={isDragOver ? "import-drop import-drop--over" : "import-drop"}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <p className="eyebrow">Import</p>
      <h2>Drop a PDF, EPUB, or .txt here</h2>
      <p className="import-drop__hint">
        Narrio will extract the text, scan for chapters and characters, and prepare it for narration.
      </p>
      {picked ? (
        <p className="import-drop__file">Selected: {picked}</p>
      ) : (
        <button type="button" className="primary-button" disabled>
          Or choose a file (upload wiring coming soon)
        </button>
      )}
    </div>
  );
}
