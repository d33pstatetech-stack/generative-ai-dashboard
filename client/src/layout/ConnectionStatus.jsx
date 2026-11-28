import { cn } from '../utils/cn';
import { useApp } from '../context/AppContext';
import Badge from '../primitives/Badge';

// Live connection indicator: green when /api/health succeeded, red otherwise.
// The dot is decorative — the badge label / aria-label carry the meaning so
// colorblind users get the same info.
export default function ConnectionStatus() {
  const { health, healthError } = useApp();
  const ok = !!health && !healthError;
  return (
    <span className="inline-flex items-center" title={ok ? `Worker ok — v${health.version || '?'}` : (healthError || 'Unknown')}>
      <Badge
        variant={ok ? 'live' : 'error'}
        label={ok ? 'Connected' : 'Offline'}
        icon={ok ? 'fa-circle-check' : 'fa-circle-xmark'}
      />
    </span>
  );
}
