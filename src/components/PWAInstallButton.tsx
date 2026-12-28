import {Download, Share, X} from 'lucide-react';
import {useState} from 'react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="btn-secondary px-3 py-2 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        style={{color: 'var(--accent-gold)'}}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="btn-secondary px-3 py-2 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          style={{color: 'var(--accent-gold)'}}
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Install App</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{background: 'rgba(0, 0, 0, 0.65)'}}
            role="dialog"
            aria-modal="true"
            aria-label="Install on iPhone or iPad"
          >
            <div className="glass-panel w-full max-w-sm p-6 relative">
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close"
                className="absolute top-4 right-4 p-1.5 cursor-pointer"
                style={{color: 'var(--text-muted)'}}
              >
                <X className="w-4 h-4" />
              </button>
              <p className="label-kicker mb-1">Add to Home Screen</p>
              <h3 className="text-lg font-semibold mb-3" style={{color: 'var(--text-main)'}}>
                Install Metrio IT Handbook
              </h3>
              <ol
                className="space-y-2.5 text-sm mb-5"
                style={{color: 'var(--text-muted)'}}
              >
                <li className="flex items-start gap-2">
                  <span style={{color: 'var(--accent-gold)'}}>1.</span>
                  <span>
                    Tap the <Share className="w-3.5 h-3.5 inline mx-0.5 -mt-0.5" />{' '}
                    <strong style={{color: 'var(--text-main)'}}>Share</strong> button in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span style={{color: 'var(--accent-gold)'}}>2.</span>
                  <span>
                    Scroll down and tap{' '}
                    <strong style={{color: 'var(--text-main)'}}>Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="btn-primary w-full py-2.5 text-sm font-medium cursor-pointer"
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
