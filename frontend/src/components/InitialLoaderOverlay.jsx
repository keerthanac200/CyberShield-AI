import { useEffect, useState } from 'react';
import { useBackendHealth } from '../hooks/useBackendHealth.js';
import { useLocalSettings } from '../hooks/useLocalSettings.js';
import BrandedLoader from './BrandedLoader.jsx';

export default function InitialLoaderOverlay() {
  const { status, lastChecked } = useBackendHealth();
  const { settings } = useLocalSettings();
  const [dismissed, setDismissed] = useState(false);
  const [mounted, setMounted] = useState(true);
  const [showContinueLink, setShowContinueLink] = useState(false);

  const isInitialPending = status === 'checking' && lastChecked === null && !dismissed;

  useEffect(() => {
    if (!isInitialPending) return undefined;
    const timer = window.setTimeout(() => setShowContinueLink(true), 3500);
    return () => window.clearTimeout(timer);
  }, [isInitialPending]);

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

    const timer = window.setTimeout(() => setMounted(false), 300);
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
              className="text-xs font-medium text-[#2E5E96] underline underline-offset-4 transition-colors hover:text-[#1D3E66] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
            >
              Enter workspace while backend wakes up
            </button>
          ) : null
        }
      />
    </div>
  );
}
