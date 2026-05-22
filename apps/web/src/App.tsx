import { BookOpen, PenLine, type LucideIcon } from "lucide-react";
import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { Create } from "./routes/Create.js";
import { Library } from "./routes/Library.js";
import { Module } from "./routes/Module.js";
import { Story } from "./routes/Story.js";

const routes: Array<{ path: string; label: string; icon: LucideIcon }> = [
  { path: "/library", label: "Library", icon: BookOpen },
  { path: "/create", label: "Create", icon: PenLine }
];

export function App() {
  return (
    <main className="app-shell">
      <nav className="top-nav" aria-label="Primary">
        <span className="brand">Narrio</span>
        <div className="nav-links">
          {routes.map((route) => {
            const Icon = route.icon;
            return (
              <NavLink
                key={route.path}
                to={route.path}
                className={({ isActive }) =>
                  isActive ? "nav-button nav-button--active" : "nav-button"
                }
              >
                <Icon size={16} aria-hidden="true" />
                {route.label}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <Routes>
        <Route path="/" element={<Navigate to="/library" replace />} />
        <Route path="/library" element={<Library />} />
        <Route path="/create" element={<Create />} />
        <Route path="/stories/:storyId" element={<Story />} />
        <Route path="/stories/:storyId/modules/:moduleId" element={<Module />} />
        <Route path="/studio" element={<Placeholder title="Studio" />} />
        <Route path="/settings" element={<Placeholder title="Settings" />} />
      </Routes>
    </main>
  );
}

function Placeholder({ title }: { title: string }) {
  return (
    <section className="reader-preview">
      <p className="eyebrow">{title}</p>
      <h1>{title} is not wired yet</h1>
      <p>This surface has no deployed data contract in the current build.</p>
    </section>
  );
}
