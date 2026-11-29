import { Link } from 'react-router-dom';
import EmptyState from '../primitives/EmptyState';

export default function NotFoundPage() {
  return (
    <EmptyState
      icon="fa-compass"
      title="Page not found"
      body="The URL doesn't match any route. Use the sidebar to find what you need."
      action="Back to overview"
      actionLabel="Back to overview"
      onAction={() => {}}
    >
      <Link to="/" className="mt-2 inline-flex text-xs font-semibold text-emerald-300 underline hover:text-white">
        Go to overview
      </Link>
    </EmptyState>
  );
}
