import { useRef } from 'react';
import { Download, Share } from 'lucide-react';
import type { useInstallOffer } from '../hooks/useInstallOffer';

export function InstallApp({ offer, inMenu = false }: Readonly<{
  offer: ReturnType<typeof useInstallOffer>;
  inMenu?: boolean;
}>) {
  const instructions = useRef<HTMLDialogElement>(null);
  if (!offer) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Install OfferPlus"
        title="Install OfferPlus"
        className={inMenu
          ? "flex min-h-11 w-full items-center rounded-md px-3 hover:bg-gray-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#861F41]"
          : "inline-flex min-h-10 min-w-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41]"}
        onClick={offer === 'instructions' ? () => instructions.current?.showModal() : offer}
      >
        {inMenu ? 'Install OfferPlus' : <>
          <Download className="size-5" aria-hidden="true" />
          <span className="hidden sm:inline lg:hidden 2xl:inline">Install</span>
        </>}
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
          <button type="submit" className="w-full rounded-md bg-[#861F41] py-2 font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41]">Done</button>
        </form>
      </dialog>
    </>
  );
}
