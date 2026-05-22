import { AlertTriangle, CheckCircle2, FileText, UploadCloud } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { uploadImportPdf, type UploadImportResult } from "../../services/importApi.js";

type ImportStatus = "idle" | "uploading" | "uploaded" | "error";

export function ImportDropZone() {
  const [isDragOver, setIsDragOver] = useState(false);
  const [status, setStatus] = useState<ImportStatus>("idle");
  const [result, setResult] = useState<UploadImportResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const uploading = status === "uploading";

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
    if (file) {
      void uploadFile(file);
    }
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) {
      void uploadFile(file);
    }
    event.target.value = "";
  }

  async function uploadFile(file: File) {
    setStatus("uploading");
    setResult(null);
    setErrorMessage(null);
    try {
      const nextResult = await uploadImportPdf(file);
      setResult(nextResult);
      setStatus("uploaded");
    } catch (caught) {
      setErrorMessage(caught instanceof Error ? caught.message : String(caught));
      setStatus("error");
    }
  }

  return (
    <div
      className={isDragOver ? "import-drop import-drop--over" : "import-drop"}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      aria-busy={uploading}
    >
      <UploadCloud size={30} aria-hidden="true" />
      <p className="eyebrow">Import</p>
      <h2>Drop a PDF here</h2>
      <p className="import-drop__hint">
        Upload writes to Firebase Storage and starts the real import trigger. The finished story appears in Library when the pipeline completes.
      </p>
      <input
        ref={fileInputRef}
        id="import-file"
        className="import-drop__input"
        type="file"
        accept="application/pdf,.pdf"
        onChange={onPick}
        tabIndex={-1}
        aria-hidden="true"
      />
      <button
        type="button"
        className="primary-button import-drop__pick"
        disabled={uploading}
        onClick={() => fileInputRef.current?.click()}
      >
        <FileText size={15} aria-hidden="true" />
        {uploading ? "Uploading" : "Choose PDF"}
      </button>
      {result && (
        <p className="import-drop__file import-drop__file--success">
          <CheckCircle2 size={15} aria-hidden="true" />
          Uploaded {result.fileName}
        </p>
      )}
      {errorMessage && (
        <p className="import-drop__file import-drop__file--error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          {errorMessage}
        </p>
      )}
    </div>
  );
}
