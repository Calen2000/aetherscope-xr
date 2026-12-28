import React, { useState } from 'react';
import { BookmarkPlus, Check, Cloud, Copy, Download, Share2, Sparkles, Trash2, X } from 'lucide-react';
import {
  DEMO_MAX_SAVED_PRESETS,
  SavedKaleidoscopePreset,
  buildPresetShareUrl,
} from '../kaleidoscope/cloudClient';
import { getPalette, getPatternOption, getSymmetryMode } from '../kaleidoscope/math';
import { ThemeRosetteThumb } from './ThumbnailPreviews';

interface PresetStudioModalProps {
  open: boolean;
  onClose: () => void;
  presets: SavedKaleidoscopePreset[];
  entitled: boolean;
  onSaveCurrent: (name: string) => Promise<void>;
  onLoadPreset: (preset: SavedKaleidoscopePreset) => void;
  onDeletePreset: (id: string) => Promise<void>;
  onImportShareCode: (code: string) => Promise<void>;
  onOpenLicense: () => void;
}

export const PresetStudioModal: React.FC<PresetStudioModalProps> = ({
  open,
  onClose,
  presets,
  entitled,
  onSaveCurrent,
  onLoadPreset,
  onDeletePreset,
  onImportShareCode,
  onOpenLicense,
}) => {
  const [name, setName] = useState('');
  const [importCode, setImportCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const atFreeLimit = !entitled && presets.length >= DEMO_MAX_SAVED_PRESETS;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (atFreeLimit) {
      onOpenLicense();
      return;
    }
    setSaving(true);
    try {
      await onSaveCurrent(name.trim() || `Kaleidoscope #${presets.length + 1}`);
      setName('');
    } finally {
      setSaving(false);
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = importCode.trim();
    if (!trimmed) return;
    setImporting(true);
    try {
      await onImportShareCode(trimmed);
      setImportCode('');
    } finally {
      setImporting(false);
    }
  };

  const handleCopyShare = async (preset: SavedKaleidoscopePreset) => {
    const shareUrl = buildPresetShareUrl(preset.shareCode, preset);
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // ignore clipboard errors
    }
    setCopiedId(preset.id);
    window.setTimeout(() => setCopiedId((cur) => (cur === preset.id ? null : cur)), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label="My Kaleidoscopes Preset Studio"
    >
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl bg-[#0b101b]/95 border border-white/18 shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-300" />
            <div>
              <h2 className="text-base font-semibold tracking-tight">My Kaleidoscopes</h2>
              <p className="text-xs text-white/60">
                Save custom Theme + Chamber + Symmetry + Album setups & share via short code
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition"
            aria-label="Close Preset Studio"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Save current + Load shared code */}
        <div className="p-5 space-y-3 border-b border-white/10 bg-white/[0.02]">
          <form onSubmit={handleSave} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name current kaleidoscope (e.g. Midnight Cathedral)..."
              maxLength={64}
              className="flex-1 h-10 px-3.5 rounded-xl bg-black/45 border border-white/15 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-amber-300/60"
            />
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-4 rounded-xl bg-amber-400/90 hover:bg-amber-300 text-black font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 disabled:opacity-60"
            >
              <BookmarkPlus className="w-4 h-4" />
              {atFreeLimit ? 'Unlock Unlimited ($20)' : saving ? 'Saving...' : 'Save Current'}
            </button>
          </form>

          <form onSubmit={handleImport} className="flex gap-2">
            <input
              type="text"
              value={importCode}
              onChange={(e) => setImportCode(e.target.value)}
              placeholder="Load friend's share code (e.g. K7M9P2)..."
              maxLength={16}
              className="flex-1 h-9 px-3 rounded-xl bg-black/35 border border-white/12 text-xs font-mono uppercase text-white placeholder:text-white/35 placeholder:normal-case placeholder:font-sans focus:outline-none focus:border-teal-300/60"
            />
            <button
              type="submit"
              disabled={importing || !importCode.trim()}
              className="h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-medium text-white/90 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" />
              Load Code
            </button>
          </form>

          {!entitled && (
            <div className="flex items-center justify-between text-[11px] text-amber-200/85 bg-amber-500/10 border border-amber-400/25 rounded-lg px-3 py-1.5">
              <span>
                Demo mode saves up to {DEMO_MAX_SAVED_PRESETS} local presets. Pro unlocks unlimited Neon cloud sync.
              </span>
              <button
                type="button"
                onClick={onOpenLicense}
                className="underline font-semibold hover:text-amber-100 ml-2 shrink-0 cursor-pointer"
              >
                Upgrade
              </button>
            </div>
          )}
        </div>

        {/* Saved preset list */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {presets.length === 0 ? (
            <div className="py-10 text-center text-sm text-white/50">
              No saved kaleidoscopes yet. Dial in a favorite glass combination and click{' '}
              <span className="text-amber-300 font-medium">Save Current</span> above.
            </div>
          ) : (
            presets.map((preset) => {
              const pal = getPalette(preset.themeId);
              const chamber = getPatternOption(preset.chamberId);
              const sym = getSymmetryMode(preset.symmetryMode);
              return (
                <div
                  key={preset.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/10 transition"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onLoadPreset(preset);
                      onClose();
                    }}
                    className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <ThemeRosetteThumb palette={pal} size={36} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white truncate">{preset.name}</span>
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-amber-200">
                          {preset.shareCode}
                        </span>
                        {preset.syncedToCloud && (
                          <span title="Synced to Neon Cloud">
                            <Cloud className="w-3.5 h-3.5 text-teal-300" />
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-white/60 truncate">
                        {pal.name} · {chamber.label} · {sym.shortLabel} ({preset.folds}×) · {preset.intensityCurve}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyShare(preset)}
                      className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/18 text-xs text-white/85 flex items-center gap-1.5 transition cursor-pointer"
                      title="Copy shareable kaleidoscope URL"
                    >
                      {copiedId === preset.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                          <span className="text-emerald-200">Copied</span>
                        </>
                      ) : (
                        <>
                          <Share2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Share</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(preset.shareCode).catch(() => {});
                        setCopiedId(preset.id);
                        window.setTimeout(() => setCopiedId(null), 1500);
                      }}
                      className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 text-white/70 hover:text-white flex items-center justify-center transition cursor-pointer"
                      title="Copy 6-character code"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeletePreset(preset.id)}
                      className="w-8 h-8 rounded-lg bg-rose-500/12 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center transition cursor-pointer"
                      title="Delete preset"
                      aria-label={`Delete ${preset.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
