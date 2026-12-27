import { useEffect, useState } from 'react';
import { useBackendHealth } from '../hooks/useBackendHealth.js';
import { useLocalSettings } from '../hooks/useLocalSettings.js';
import BrandedLoader from './BrandedLoader.jsx';

/**
 * Full-screen initial branded loader tied directly to the first live
 * `/health` check. No artificial delay is introduced: it begins fading out
 * immediately once initialization resolves (success or failure) and never
 * re-appears on manual re-checks.
 */
export default function InitialLoaderOverlay() {
  const { status, lastChecked } = useBackendHealth();
  const { settings } = useLocalSettings();
  const [dismissed, setDismissed] = useState(false);
  const [mounted, setMounted] = useState(true);
  const [showContinueLink, setShowContinueLink] = useState(false);

  const isInitialPending = status === 'checking' && lastChecked === null && !dismissed;

  // Offer a non-blocking escape link only if the backend takes >3.5s (e.g. cold start)
  useEffect(() => {
    if (!isInitialPending) return undefined;
    const timer = window.setTimeout(() => setShowContinueLink(true), 3500);
    return () => window.clearTimeout(timer);
  }, [isInitialPending]);

  // Unmount cleanly after fade-out transition (or immediately if reduced motion)
  useEffect(() => {
    if (isInitialPending) return undefined;
    const prefersReduced =
      settings.reducedMotion ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (prefersReduced) {
      setMounted(false);
      return undefined;
    }

    const timer = window.setTimeout(() => setMounted(false), 320);
    return () => window.clearTimeout(timer);
  }, [isInitialPending, settings.reducedMotion]);

  if (!mounted) return null;

  return (
    <div data-reduced-motion={settings.reducedMotion ? 'true' : 'false'}>
      <BrandedLoader
        variant="fullscreen"
        title="CyberShield AI"
        label="Securing your digital experience"
        className={
          isInitialPending ? 'opacity-100' : 'pointer-events-none opacity-0'
        }
        action={
          showContinueLink && isInitialPending ? (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="text-xs font-medium text-[#315E91] underline underline-offset-4 transition-colors hover:text-[#264B76] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40"
            >
              Enter workspace while backend wakes up
            </button>
          ) : null
        }
      />
    </div>
  );
}
