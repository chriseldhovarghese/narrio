import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { Create } from "./routes/Create.js";
import { Library } from "./routes/Library.js";

const routes = [
  { path: "/library", label: "Library" },
  { path: "/studio", label: "Studio" },
  { path: "/create", label: "Create" },
  { path: "/settings", label: "Settings" }
];

export function App() {
  return (
    <main className="app-shell">
      <nav className="top-nav" aria-label="Primary">
        <span className="brand">Narrio</span>
        <div className="nav-links">
          {routes.map((route) => (
            <NavLink
              key={route.path}
              to={route.path}
              className={({ isActive }) =>
                isActive ? "nav-button nav-button--active" : "nav-button"
              }
            >
              {route.label}
            </NavLink>
          ))}
        </div>
      </nav>

      <Routes>
        <Route path="/" element={<Navigate to="/library" replace />} />
        <Route path="/library" element={<Library />} />
        <Route path="/create" element={<Create />} />
        <Route path="/stories/:storyId" element={<Placeholder title="Story" />} />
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
      <h1>{title} coming soon</h1>
      <p>This route is queued for the next UI pipeline.</p>
    </section>
  );
}
