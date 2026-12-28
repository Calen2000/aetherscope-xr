import { useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { buildAndroidXrBlueprint } from '../kaleidoscope/androidXrBlueprint';

interface AndroidXrSourceModalProps {
  open: boolean;
  folds: number;
  seed: number;
  onClose: () => void;
}

export function AndroidXrSourceModal({ open, folds, seed, onClose }: AndroidXrSourceModalProps) {
  const files = useMemo(() => buildAndroidXrBlueprint(folds, seed), [folds, seed]);
  const [selectedId, setSelectedId] = useState(files[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const activeFile = files.find((f) => f.id === selectedId) ?? files[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedId(activeFile.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === activeFile.id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const handleDownload = () => {
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = activeFile.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="xr-source-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-2xl bg-[#0c1017] border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.75)] overflow-hidden text-[#edf1f7]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-white/10">
          <div>
            <h2 id="xr-source-title" className="font-display text-lg font-semibold text-white">
              Android &amp; Android XR Native Project
            </h2>
            <p className="mt-1 text-xs text-[#9ca7b8] leading-relaxed">
              Ready-to-drop Jetpack Compose for XR and OpenGL ES 3.0 source files initialized with your current {folds}-mirror symmetry and seed {String(seed).padStart(4, '0')}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Android XR source modal"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-white/8 hover:bg-white/16 text-[#d6dce6] hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* File tabs */}
        <div className="flex items-center gap-1.5 px-5 py-2.5 border-b border-white/10 overflow-x-auto xr-scroll">
          {files.map((file) => {
            const active = file.id === activeFile.id;
            return (
              <button
                key={file.id}
                type="button"
                onClick={() => setSelectedId(file.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white/16 text-[#f5d580]'
                    : 'text-[#a6b0bf] hover:text-white hover:bg-white/8'
                }`}
              >
                {file.filename}
              </button>
            );
          })}
        </div>

        {/* Active file metadata & actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-white/[0.025] border-b border-white/8">
          <div className="min-w-0">
            <div className="text-xs font-mono text-[#cfd6e2] truncate">{activeFile.path}</div>
            <div className="text-xs text-[#8f9baf] mt-0.5">{activeFile.summary}</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-medium text-white transition-colors whitespace-nowrap"
            >
              {copiedId === activeFile.id ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#7ad7c4]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#e2b857] hover:bg-[#ecc76e] text-xs font-semibold text-[#0c0f14] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download</span>
            </button>
          </div>
        </div>

        {/* Code view */}
        <div className="flex-1 overflow-auto xr-scroll bg-[#070a0f] p-5">
          <pre className="font-mono text-[12px] leading-relaxed text-[#d7e0ec] whitespace-pre">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
