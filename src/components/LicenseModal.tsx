import React, { useState } from 'react';
import { CheckCircle2, Crown, ExternalLink, KeyRound, LockOpen, Sparkles, X } from 'lucide-react';
import { LicenseEntitlement, getCheckoutUrl } from '../kaleidoscope/cloudClient';

interface LicenseModalProps {
  open: boolean;
  onClose: () => void;
  entitlement: LicenseEntitlement;
  onActivateKey: (key: string) => Promise<{ ok: boolean; error?: string }>;
  onResetToDemo: () => void;
}

const PRO_BENEFITS = [
  'All 12 photorealistic optical glass themes (Cathedral, Dichroic, Obsidian, Tiffany & more)',
  'All 12 optical chambers & 13 mirror symmetries including 3D Polyhedral Dome',
  'Unlimited Neon cloud-synced presets & shareable kaleidoscope links',
  'Full Spotify PKCE & YouTube Music album-art sync + 375 Hz 6-band EQ monitor',
  'Lifetime standalone XR, PCVR & Desktop 3D updates — one-time $20 license',
];

export const LicenseModal: React.FC<LicenseModalProps> = ({
  open,
  onClose,
  entitlement,
  onActivateKey,
  onResetToDemo,
}) => {
  const [licenseInput, setLicenseInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checkoutUrl = getCheckoutUrl();

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await onActivateKey(licenseInput);
      if (res.ok) {
        setLicenseInput('');
      } else {
        setError(res.error ?? 'Could not activate key.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleQuickPreviewUnlock = async () => {
    setError(null);
    setBusy(true);
    try {
      await onActivateKey('AETHER-DEMO-2026-FULL');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AetherScope XR Commercial License"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#0b101b]/96 border border-amber-300/25 shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-gradient-to-r from-amber-500/15 via-transparent to-teal-500/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center">
              <Crown className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight">
                {entitlement.entitled ? 'AetherScope XR Pro Active' : 'Unlock AetherScope XR Pro'}
              </h2>
              <p className="text-xs text-white/65">
                {entitlement.entitled
                  ? 'Full commercial optical suite unlocked'
                  : 'One-time $20 license · Stripe, LemonSqueezy & Gumroad ready'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition"
            aria-label="Close License Modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {entitlement.entitled ? (
            <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/30 p-4 space-y-2">
              <div className="flex items-center gap-2 text-emerald-300 text-sm font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                Pro License Verified
              </div>
              {entitlement.licenseKey && (
                <div className="text-xs font-mono text-white/80">
                  Key: {entitlement.licenseKey}
                </div>
              )}
              <div className="text-[11px] text-white/60">
                All 12 themes, 12 optical chambers, 13 mirror symmetries, unlimited Neon cloud presets, and live music integrations are unlocked.
              </div>
              <button
                type="button"
                onClick={onResetToDemo}
                className="mt-2 text-[11px] text-white/55 hover:text-white underline cursor-pointer"
              >
                Switch back to Demo Preview mode
              </button>
            </div>
          ) : (
            <>
              <ul className="space-y-2 text-xs text-white/80">
                {PRO_BENEFITS.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-col sm:flex-row gap-2">
                {checkoutUrl ? (
                  <a
                    href={checkoutUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-semibold text-xs flex items-center justify-center gap-1.5 transition"
                  >
                    Buy Pro License — $20
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleQuickPreviewUnlock()}
                    disabled={busy}
                    className="flex-1 h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <LockOpen className="w-3.5 h-3.5" />
                    Activate Full Pro Preview Pass
                  </button>
                )}
              </div>

              <form onSubmit={handleSubmit} className="space-y-2 pt-2 border-t border-white/10">
                <label className="text-[11px] font-medium text-white/65 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-amber-300" />
                  Already purchased? Enter your license key
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={licenseInput}
                    onChange={(e) => setLicenseInput(e.target.value)}
                    placeholder="AETHER-XXXX-XXXX-XXXX"
                    className="flex-1 h-9 px-3 rounded-xl bg-black/45 border border-white/15 text-xs font-mono uppercase text-white placeholder:text-white/35 focus:outline-none focus:border-amber-300/60"
                  />
                  <button
                    type="submit"
                    disabled={busy || !licenseInput.trim()}
                    className="h-9 px-4 rounded-xl bg-white/12 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-45"
                  >
                    Activate
                  </button>
                </div>
                {error && <p className="text-xs text-rose-300">{error}</p>}
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
