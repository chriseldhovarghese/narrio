import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Sidebar } from "./components/shell/Sidebar.js";
import { ShellBackdrop } from "./components/shell/ShellBackdrop.js";
import { Create } from "./routes/Create.js";
import { Library } from "./routes/Library.js";
import { Module } from "./routes/Module.js";
import { Story } from "./routes/Story.js";
import "./components/shell/shell.css";

const COLLAPSED_QUERY = "(max-width: 1023px)";

export function App() {
  const location = useLocation();
  const initiallyCompact = typeof window !== "undefined" && window.matchMedia(COLLAPSED_QUERY).matches;
  const [sidebarExpanded, setSidebarExpanded] = useState(!initiallyCompact);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia(COLLAPSED_QUERY);
    const sync = () => setSidebarExpanded(!media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  return (
    <div className="shell" data-route={location.pathname}>
      <ShellBackdrop />
      <Sidebar expanded={sidebarExpanded} onToggle={() => setSidebarExpanded((value) => !value)} />
      <section className="shell__content" role="presentation">
        <Routes>
          <Route path="/" element={<Navigate to="/library" replace />} />
          <Route path="/library" element={<Library />} />
          <Route path="/create" element={<Create />} />
          <Route path="/stories/:storyId" element={<Story />} />
          <Route path="/stories/:storyId/modules/:moduleId" element={<Module />} />
          <Route path="/settings" element={<Placeholder title="Settings" />} />
          <Route path="*" element={<Placeholder title="Not found" />} />
        </Routes>
      </section>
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
