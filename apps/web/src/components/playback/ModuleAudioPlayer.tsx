import { AlertTriangle, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getBlob, ref } from "firebase/storage";
import type { ModuleAudio } from "@narrio/shared";
import { getFirebase } from "../../services/firebase.js";

interface ModuleAudioPlayerProps {
  audio: ModuleAudio;
}

type PlayerStatus = "loading" | "ready" | "recovering" | "error";

export function ModuleAudioPlayer({ audio }: ModuleAudioPlayerProps) {
  const [playerSrc, setPlayerSrc] = useState(audio.url);
  const [status, setStatus] = useState<PlayerStatus>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const recoveryAttempted = useRef(false);
  const objectUrl = useRef<string | null>(null);

  useEffect(() => {
    recoveryAttempted.current = false;
    setPlayerSrc(audio.url);
    setStatus("loading");
    setErrorMessage(null);
    revokeObjectUrl();

    return () => {
      revokeObjectUrl();
    };
  }, [audio.hash, audio.storagePath, audio.url]);

  async function recoverGeminiPcmAudio() {
    if (recoveryAttempted.current) {
      setStatus("error");
      setErrorMessage("Audio exists, but the browser could not decode it.");
      return;
    }

    recoveryAttempted.current = true;
    setStatus("recovering");
    setErrorMessage(null);

    try {
      const { storage } = getFirebase();
      const sourceBlob = await getBlob(ref(storage, audio.storagePath));
      const playableBlob = coerceBrowserPlayableAudio(await sourceBlob.arrayBuffer(), sourceBlob.type);
      const nextObjectUrl = URL.createObjectURL(playableBlob);
      revokeObjectUrl();
      objectUrl.current = nextObjectUrl;
      setPlayerSrc(nextObjectUrl);
      setStatus("loading");
    } catch (caught) {
      setStatus("error");
      setErrorMessage(caught instanceof Error ? caught.message : String(caught));
    }
  }

  function revokeObjectUrl() {
    if (!objectUrl.current) return;
    URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  }

  return (
    <div className="module-player-wrap">
      <audio
        className="module-player"
        controls
        preload="metadata"
        src={playerSrc}
        onCanPlay={() => {
          setStatus("ready");
          setErrorMessage(null);
        }}
        onError={() => {
          void recoverGeminiPcmAudio();
        }}
      >
        <a href={playerSrc}>Open audio</a>
      </audio>

      {status === "recovering" && (
        <p className="module-player-status">
          <LoaderCircle size={15} aria-hidden="true" />
          Preparing Gemini audio for browser playback.
        </p>
      )}

      {status === "error" && (
        <p className="module-player-status module-player-status--error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          {errorMessage ?? "Audio could not be loaded."}
        </p>
      )}
    </div>
  );
}

export function coerceBrowserPlayableAudio(buffer: ArrayBuffer, mimeType: string): Blob {
  const bytes = new Uint8Array(buffer);
  if (hasKnownContainerHeader(bytes) && mimeType.trim()) {
    return new Blob([arrayBufferFromBytes(bytes)], { type: mimeType });
  }
  if (hasKnownContainerHeader(bytes)) {
    return new Blob([arrayBufferFromBytes(bytes)], { type: inferContainerMimeType(bytes) });
  }

  const format = parsePcmMimeType(mimeType);
  return new Blob([buildWavHeader(bytes.byteLength, format), arrayBufferFromBytes(bytes)], { type: "audio/wav" });
}

function parsePcmMimeType(mimeType: string): {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
} {
  return {
    sampleRate: readMimeNumber(mimeType, "rate") ?? readMimeNumber(mimeType, "sample-rate") ?? 24_000,
    channels: readMimeNumber(mimeType, "channels") ?? 1,
    bitsPerSample: mimeType.toLowerCase().includes("l8") ? 8 : 16
  };
}

function buildWavHeader(
  dataLength: number,
  format: { sampleRate: number; channels: number; bitsPerSample: number }
): ArrayBuffer {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const byteRate = format.sampleRate * format.channels * (format.bitsPerSample / 8);
  const blockAlign = format.channels * (format.bitsPerSample / 8);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, format.channels, true);
  view.setUint32(24, format.sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, format.bitsPerSample, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataLength, true);

  return header;
}

function hasKnownContainerHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  const first4 = readAscii(bytes, 0, 4);
  if (first4 === "RIFF" || first4 === "OggS" || first4 === "fLaC") return true;
  if (readAscii(bytes, 0, 3) === "ID3") return true;
  return bytes[0] === 0xff && bytes.length > 1 && ((bytes[1] ?? 0) & 0xe0) === 0xe0;
}

function inferContainerMimeType(bytes: Uint8Array): string {
  const first4 = readAscii(bytes, 0, 4);
  if (first4 === "RIFF") return "audio/wav";
  if (first4 === "OggS") return "audio/ogg";
  if (first4 === "fLaC") return "audio/flac";
  return "audio/mpeg";
}

function readMimeNumber(mimeType: string, key: string): number | undefined {
  const pattern = new RegExp(`${key}\\s*=\\s*([0-9]+)`, "iu");
  const match = mimeType.match(pattern);
  if (!match?.[1]) return undefined;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function writeAscii(view: DataView, offset: number, value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
}

function arrayBufferFromBytes(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
