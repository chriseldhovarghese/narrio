import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  BookMarked,
  Library as LibraryIcon,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  LogOut,
  Trash2
} from "lucide-react";
import { useSessions, type GenerationSessionSummary } from "../../hooks/useSessions.js";
import { useAuth } from "../../hooks/useAuth.js";
import { deleteGenerationSession } from "../../services/sessionApi.js";

interface SidebarProps {
  expanded: boolean;
  onToggle: () => void;
}

export function Sidebar({ expanded, onToggle }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOutUser, user } = useAuth();
  const { sessions, loading } = useSessions();
  const [now, setNow] = useState(() => Date.now());
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const grouped = groupSessions(sessions, now);

  async function handleDeleteSession(session: GenerationSessionSummary) {
    const confirmed = window.confirm(`Delete "${session.title || "Untitled story"}" from sessions?`);
    if (!confirmed) return;
    setDeleteError(null);
    setDeletingSessionId(session.sessionDocId);
    try {
      await deleteGenerationSession(session.sessionDocId);
      const activeSession = location.pathname === "/create"
        && new URLSearchParams(location.search).get("session") === session.id;
      if (activeSession) navigate("/create", { replace: true });
    } catch (caught) {
      setDeleteError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setDeletingSessionId(null);
    }
  }

  return (
    <aside
      className={expanded ? "side-rail side-rail--expanded" : "side-rail"}
      data-expanded={expanded}
      aria-label="Primary navigation"
    >
      <div className="side-rail__brand">
        {expanded ? (
          <>
            <Link to="/library" className="brand-mark" aria-label="Narrio home">
              <span className="brand-mark__glyph" aria-hidden="true" />
              <span className="brand-mark__name">Narrio</span>
            </Link>
            <button
              type="button"
              className="side-rail__toggle"
              onClick={onToggle}
              aria-label="Collapse sidebar"
              aria-pressed={expanded}
            >
              <PanelLeftClose size={16} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </>
        ) : (
          <button
            type="button"
            className="brand-mark brand-mark--button"
            onClick={onToggle}
            aria-label="Expand sidebar"
            aria-pressed={expanded}
            title="Expand sidebar"
          >
            <span className="brand-mark__glyph" aria-hidden="true" />
          </button>
        )}
      </div>

      <Link to="/create" className="side-rail__new" aria-label="Start a new story">
        <Plus size={15} strokeWidth={2} aria-hidden="true" />
        <span>New story</span>
      </Link>

      <nav className="side-rail__nav" aria-label="Primary">
        <SideLink to="/library" icon={<LibraryIcon size={16} strokeWidth={1.7} />} label="Library" />
        <SideLink to="/create" icon={<MessageCircle size={16} strokeWidth={1.7} />} label="Create" />
      </nav>

      <div className="side-rail__divider" aria-hidden="true" />

      <div className="side-rail__sessions">
        <p className="side-rail__heading">Sessions</p>
        {loading && (
          <ul className="side-rail__sessions-list" aria-busy="true">
            {Array.from({ length: 3 }).map((_, index) => (
              <li key={index} className="side-rail__session side-rail__session--skeleton">
                <span />
              </li>
            ))}
          </ul>
        )}
        {!loading && sessions.length === 0 && (
          <p className="side-rail__empty">No sessions yet. Start one from Create.</p>
        )}
        {deleteError && <p className="side-rail__empty side-rail__empty--error">{deleteError}</p>}
        {!loading && grouped.map((bucket) => (
          <div key={bucket.id} className="side-rail__bucket">
            <p className="side-rail__bucket-label">{bucket.label}</p>
            <ul className="side-rail__sessions-list">
              {bucket.sessions.map((session) => (
                <SessionItem
                  key={session.id}
                  session={session}
                  deleting={deletingSessionId === session.sessionDocId}
                  active={
                    location.pathname === "/create" &&
                    new URLSearchParams(location.search).get("session") === session.id
                  }
                  onDelete={handleDeleteSession}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="side-rail__foot">
        {expanded && (
          <p className="side-rail__account" title={user?.email ?? "Signed in"}>
            {user?.email ?? "Signed in"}
          </p>
        )}
        <Link to="/settings" className="side-rail__foot-link">
          <Settings size={15} strokeWidth={1.7} aria-hidden="true" />
          <span>Settings</span>
        </Link>
        <button
          type="button"
          className="side-rail__foot-link side-rail__foot-button"
          onClick={() => void signOutUser()}
        >
          <LogOut size={15} strokeWidth={1.7} aria-hidden="true" />
          <span>Log out</span>
        </button>
      </div>
    </aside>
  );
}

function SideLink({ to, icon, label }: { to: string; icon: React.ReactNode; label: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => (isActive ? "side-link side-link--active" : "side-link")}
    >
      <span aria-hidden="true">{icon}</span>
      <span>{label}</span>
    </NavLink>
  );
}

function SessionItem({
  session,
  active,
  deleting,
  onDelete
}: {
  session: GenerationSessionSummary;
  active: boolean;
  deleting: boolean;
  onDelete: (session: GenerationSessionSummary) => void;
}) {
  const href = `/create?session=${encodeURIComponent(session.id)}`;
  return (
    <li className="side-rail__session-row">
      <Link
        to={href}
        className={active ? "side-rail__session side-rail__session--active" : "side-rail__session"}
        title={session.title}
      >
        <BookMarked size={13} strokeWidth={1.6} aria-hidden="true" />
        <span className="side-rail__session-title">{session.title || "Untitled story"}</span>
      </Link>
      <button
        type="button"
        className="side-rail__session-delete"
        disabled={deleting}
        onClick={() => onDelete(session)}
        aria-label={`Delete ${session.title || "session"}`}
        title="Delete session"
      >
        <Trash2 size={13} strokeWidth={1.8} aria-hidden="true" />
      </button>
    </li>
  );
}

interface SessionBucket {
  id: string;
  label: string;
  sessions: GenerationSessionSummary[];
}

function groupSessions(sessions: readonly GenerationSessionSummary[], now: number): SessionBucket[] {
  const today: GenerationSessionSummary[] = [];
  const earlier7: GenerationSessionSummary[] = [];
  const earlier30: GenerationSessionSummary[] = [];
  const older: GenerationSessionSummary[] = [];

  for (const session of sessions) {
    const ts = session.lastActivityMs ?? session.createdAtMs ?? 0;
    const ageMs = now - ts;
    if (ageMs < 24 * 60 * 60 * 1000) today.push(session);
    else if (ageMs < 7 * 24 * 60 * 60 * 1000) earlier7.push(session);
    else if (ageMs < 30 * 24 * 60 * 60 * 1000) earlier30.push(session);
    else older.push(session);
  }

  const buckets: SessionBucket[] = [];
  if (today.length) buckets.push({ id: "today", label: "Today", sessions: today });
  if (earlier7.length) buckets.push({ id: "week", label: "Previous 7 days", sessions: earlier7 });
  if (earlier30.length) buckets.push({ id: "month", label: "Previous 30 days", sessions: earlier30 });
  if (older.length) buckets.push({ id: "older", label: "Older", sessions: older });
  return buckets;
}
