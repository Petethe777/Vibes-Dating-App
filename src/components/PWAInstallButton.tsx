import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { triggerHaptic } from '../lib/haptics';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          triggerHaptic('medium');
          install();
        }}
        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1A1A20] border border-white/15 hover:border-[#E85D75] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors active:scale-[0.97] whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4 text-[#E85D75]" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setShowGuide(true);
          }}
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1A1A20] border border-white/15 hover:border-[#E85D75] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors active:scale-[0.97] whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-4 h-4 text-[#E85D75]" />
          <span>{compact ? 'Install' : 'Install App'}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="w-full sm:max-w-sm bg-[#121216] border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
              <div className="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden" aria-hidden="true" />
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl text-white">Install Vibes on iPhone</h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="text-sm text-zinc-300 space-y-2.5 leading-relaxed">
                <li className="flex items-center gap-2.5">
                  <Share className="w-4 h-4 text-[#E85D75] shrink-0" />
                  <span>
                    1. Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li>
                  2. Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                </li>
                <li>3. Launch Vibes full-screen from your home screen like a native app.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#E85D75] text-white text-xs font-semibold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
