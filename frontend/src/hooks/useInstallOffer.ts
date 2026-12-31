import { useEffect, useState } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}

function isAppleMobile() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return globalThis.matchMedia('(display-mode: standalone)').matches
    || ('standalone' in navigator && navigator.standalone === true);
}

//= openspec/changes/fix-pwa-installation/specs/pwa/spec.md#requirement-app-installation
//# The app SHALL offer native installation when available, show iOS installation instructions and hide the action in standalone mode or after installation.
export function useInstallOffer() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(isStandalone);

  useEffect(() => {
    const mode = globalThis.matchMedia('(display-mode: standalone)');
    function offer(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    function hide() {
      setPrompt(null);
      setInstalled(true);
    }
    function updateMode() {
      if (mode.matches) hide();
    }
    globalThis.addEventListener('beforeinstallprompt', offer);
    globalThis.addEventListener('appinstalled', hide);
    mode.addEventListener('change', updateMode);
    return () => {
      globalThis.removeEventListener('beforeinstallprompt', offer);
      globalThis.removeEventListener('appinstalled', hide);
      mode.removeEventListener('change', updateMode);
    };
  }, []);

  if (installed || (!prompt && !isAppleMobile())) return null;
  if (!prompt) return 'instructions';

  return () => {
    // A prompt can only be used once, even when the user dismisses it.
    setPrompt(null);
    void prompt.prompt().catch(error => console.warn('Install prompt unavailable', error));
  };
}
