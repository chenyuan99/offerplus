import { useEffect, useRef, useState } from 'react';
import { Download, Share } from 'lucide-react';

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
export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(isStandalone);
  const instructions = useRef<HTMLDialogElement>(null);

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

  function install() {
    if (!prompt) {
      instructions.current?.showModal();
      return;
    }
    // A prompt can only be used once, even when the user dismisses it.
    setPrompt(null);
    void prompt.prompt().catch(error => console.warn('Install prompt unavailable', error));
  }

  return (
    <>
      <button
        type="button"
        aria-label="Install OfferPlus"
        title="Install OfferPlus"
        className="inline-flex min-h-10 min-w-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2"
        onClick={install}
      >
        <Download className="size-5" aria-hidden="true" />
        <span className="hidden sm:inline lg:hidden 2xl:inline">Install</span>
      </button>
      <dialog ref={instructions} aria-labelledby="install-title"
        className="m-auto w-80 max-w-[90vw] rounded-xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/40">
        <h2 id="install-title" className="text-lg font-semibold">Install OfferPlus</h2>
        <ol className="my-4 list-decimal space-y-2 pl-5 text-sm">
          <li>In Safari, tap <Share className="inline size-4" aria-hidden="true" /> Share.</li>
          <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
          <li>Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</li>
        </ol>
        <form method="dialog">
          <button type="submit" className="w-full rounded-md bg-[#861F41] py-2 font-medium text-white">Done</button>
        </form>
      </dialog>
    </>
  );
}
