import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthModal, type AuthMode } from "./components/auth/AuthModal.js";
import { Sidebar } from "./components/shell/Sidebar.js";
import { ShellBackdrop } from "./components/shell/ShellBackdrop.js";
import { useAuth } from "./hooks/useAuth.js";
import { Create } from "./routes/Create.js";
import { Library } from "./routes/Library.js";
import { Module } from "./routes/Module.js";
import { PublicLanding } from "./routes/PublicLanding.js";
import { Story } from "./routes/Story.js";
import "./components/shell/shell.css";

const COLLAPSED_QUERY = "(max-width: 1023px)";

export function App() {
  const location = useLocation();
  const auth = useAuth();
  const initiallyCompact = typeof window !== "undefined" && window.matchMedia(COLLAPSED_QUERY).matches;
  const [sidebarExpanded, setSidebarExpanded] = useState(!initiallyCompact);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia(COLLAPSED_QUERY);
    const sync = () => setSidebarExpanded(!media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (auth.isSignedIn) setAuthOpen(false);
  }, [auth.isSignedIn]);

  const publicMode = auth.ready && !auth.isSignedIn;
  const shellClassName = !auth.ready || publicMode ? "shell shell--public" : "shell";

  function openAuth(mode: AuthMode = "login") {
    setAuthMode(mode);
    setAuthOpen(true);
  }

  return (
    <div className={shellClassName} data-route={location.pathname}>
      <ShellBackdrop />
      {!publicMode && auth.ready && (
        <Sidebar expanded={sidebarExpanded} onToggle={() => setSidebarExpanded((value) => !value)} />
      )}
      <section className="shell__content" role="presentation">
        {auth.ready ? (
          <Routes>
            <Route
              path="/"
              element={publicMode ? <PublicLanding onAuthRequired={openAuth} /> : <Navigate to="/create" replace />}
            />
            <Route
              path="/create"
              element={publicMode ? <PublicLanding onAuthRequired={openAuth} /> : <Create />}
            />
            <Route path="/library" element={publicMode ? <Navigate to="/create" replace /> : <Library />} />
            <Route path="/stories/:storyId" element={publicMode ? <Navigate to="/create" replace /> : <Story />} />
            <Route
              path="/stories/:storyId/modules/:moduleId"
              element={publicMode ? <Navigate to="/create" replace /> : <Module />}
            />
            <Route path="/settings" element={publicMode ? <Navigate to="/create" replace /> : <Placeholder title="Settings" />} />
            <Route path="*" element={publicMode ? <Navigate to="/create" replace /> : <Placeholder title="Not found" />} />
          </Routes>
        ) : (
          <section className="auth-loading" role="status" aria-live="polite">
            <span className="brand-mark__glyph" aria-hidden="true" />
            <p>Opening Narrio...</p>
          </section>
        )}
      </section>
      <AuthModal
        open={authOpen}
        mode={authMode}
        onClose={() => setAuthOpen(false)}
        onModeChange={setAuthMode}
      />
    </div>
  );
}

function Placeholder({ title }: { title: string }) {
  return (
    <section className="reader-preview">
      <p className="eyebrow">{title}</p>
      <h1>{title}</h1>
      <p>This surface is reserved for future work.</p>
    </section>
  );
}
