import {useState} from 'react';
import {Check, Copy, Download, X} from 'lucide-react';
import {getCodeGsSource, getIndexHtmlSource} from '../utils/appsScriptTemplates';

interface ExportHtmlModalProps {
  open: boolean;
  onClose: () => void;
}

type ScriptFileTab = 'codeGs' | 'indexHtml';

export function ExportHtmlModal({open, onClose}: ExportHtmlModalProps) {
  const [activeTab, setActiveTab] = useState<ScriptFileTab>('codeGs');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const sourceCode = activeTab === 'codeGs' ? getCodeGsSource() : getIndexHtmlSource();
  const downloadFilename = activeTab === 'codeGs' ? 'Code.gs' : 'Index.html';
  const mimeType =
    activeTab === 'codeGs' ? 'text/plain;charset=utf-8' : 'text/html;charset=utf-8';

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(sourceCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handleDownload() {
    const blob = new Blob([sourceCode], {type: mimeType});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = downloadFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{
        background: 'color-mix(in srgb, var(--bg-base) 86%, transparent)',
        backdropFilter: 'blur(var(--blur-amount))',
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="glass-panel w-full max-w-4xl p-6 md:p-8 flex flex-col max-h-[90vh]">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="label-kicker mb-1">Google Sheets + Google Drive Backend</p>
            <h2
              id="export-modal-title"
              className="text-xl md:text-2xl font-bold"
              style={{color: 'var(--text-main)'}}
            >
              Google Apps Script Source Files
            </h2>
            <p className="text-sm mt-1" style={{color: 'var(--text-muted)'}}>
              Copy or download <strong style={{color: 'var(--text-main)'}}>Code.gs</strong> (and
              optionally <strong style={{color: 'var(--text-main)'}}>Index.html</strong>) into
              Google Apps Script, deploy as a Web App, and connect the{' '}
              <strong style={{color: 'var(--text-main)'}}>/exec</strong> URL in Settings to
              auto-create and sync your Google Sheet database.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary p-2 shrink-0 cursor-pointer"
            aria-label="Close Apps Script code modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2 p-1 callout-box">
            <button
              type="button"
              onClick={() => {
                setActiveTab('codeGs');
                setCopied(false);
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                activeTab === 'codeGs' ? 'btn-primary' : 'btn-secondary'
              }`}
              style={
                activeTab === 'codeGs'
                  ? undefined
                  : {
                      background: 'transparent',
                      borderColor: 'transparent',
                      color: 'var(--text-muted)',
                    }
              }
            >
              Code.gs (Apps Script Backend)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('indexHtml');
                setCopied(false);
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                activeTab === 'indexHtml' ? 'btn-primary' : 'btn-secondary'
              }`}
              style={
                activeTab === 'indexHtml'
                  ? undefined
                  : {
                      background: 'transparent',
                      borderColor: 'transparent',
                      color: 'var(--text-muted)',
                    }
              }
            >
              Index.html (Web App Frontend)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownload}
              className="btn-primary px-4 py-2 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download {downloadFilename}</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="btn-secondary px-4 py-2 text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {copied ? (
                <Check className="w-4 h-4" style={{color: 'var(--accent-gold)'}} />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>{copied ? 'Copied' : `Copy ${downloadFilename}`}</span>
            </button>
          </div>
        </div>

        <pre
          className="font-mono-code text-xs leading-relaxed p-4 overflow-auto flex-1 callout-box"
          style={{maxHeight: '54vh'}}
        >
          <code>{sourceCode}</code>
        </pre>
      </div>
    </div>
  );
}
