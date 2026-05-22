import { BookOpen, Plus } from "lucide-react";
import { Link } from "react-router-dom";

export function EmptyState() {
  return (
    <section className="library-empty" aria-labelledby="library-empty-title">
      <BookOpen size={30} aria-hidden="true" />
      <h2 id="library-empty-title">No cards available</h2>
      <p>Create or import a story. Completed pipeline output appears here.</p>
      <Link to="/create" className="library-primary-action">
        <Plus size={16} aria-hidden="true" />
        New story
      </Link>
    </section>
  );
}
