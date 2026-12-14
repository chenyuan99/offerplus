import { useContext, useEffect, useState, type ReactNode } from 'react';
import { LoadingMotion } from '../contexts/loadingMotion';
import { Owlffer, type OwlfferMood } from './Owlffer';

const sizes = { small: 32, medium: 64, large: 96 };

//= openspec/changes/add-owlffer-loader/specs/loader-feedback/spec.md#requirement-consecutive-requests
//# Adjacent web loaders SHALL share one animation and leave an immediately following greeting or empty pose still.
export function OwlfferLoadingBoundary({ children }: Readonly<{ children: ReactNode }>) {
  const [motion] = useState(() => {
    let visible = 0;
    let resumeAt = 0;
    return {
      canPlay: () => visible === 0 && Date.now() >= resumeAt,
      begin() { visible++; },
      end() {
        visible--;
        resumeAt = Date.now() + 500;
      },
    };
  });
  return <LoadingMotion.Provider value={motion}>{children}</LoadingMotion.Provider>;
}

function DelayedPose({ mood, size }: Readonly<{ mood: OwlfferMood; size: number }>) {
  const motion = useContext(LoadingMotion);
  const [play, setPlay] = useState<boolean | null>(null);
  useEffect(() => {
    let visible = false;
    const timer = setTimeout(() => {
      setPlay(motion?.canPlay() ?? true);
      motion?.begin();
      visible = true;
    }, 250);
    return () => {
      clearTimeout(timer);
      if (visible) motion?.end();
    };
  }, [motion]);

  return play === null ? null : <Owlffer mood={mood} size={size} playOnce={play} />;
}

//= openspec/changes/add-owlffer-loader/specs/loader-feedback/spec.md#requirement-delayed-feedback
//# The web loader SHALL show a readable status immediately, delay its decorative owl for at least 250 ms and cancel pending playback when the request ends.
export function OwlfferLoader({ mood, message, size = 'medium', className = '' }: Readonly<{
  mood: OwlfferMood;
  message: string;
  size?: keyof typeof sizes;
  className?: string;
}>) {
  const pixels = sizes[size];
  const layout = size === 'small' ? 'inline-flex gap-2' : 'flex flex-col gap-4';
  return (
    <output className={`${layout} items-center justify-center ${className}`}>
      <span aria-hidden="true" className="shrink-0" style={{ width: pixels, height: pixels }}>
        <DelayedPose key={mood} mood={mood} size={pixels} />
      </span>
      {message}
    </output>
  );
}
