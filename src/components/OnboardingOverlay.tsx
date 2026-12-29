import { useState } from 'react';
import { ArrowRight, Disc3, RotateCw, Sparkles, X } from 'lucide-react';

interface OnboardingOverlayProps {
  open: boolean;
  onComplete: () => void;
  onTriggerTwist: () => void;
  onOpenBoard: () => void;
  onOpenMusicSync: () => void;
}

const STEPS = [
  {
    id: 'barrel',
    icon: RotateCw,
    title: 'Twist & Steer the Optical Barrel',
    description:
      'Drag anywhere (or grab with XR controllers) to steer through the front-surface mirrors. Double-tap, shake, or press Twist to tumble the leaded glass crystals into a new formation.',
    actionLabel: 'Try a barrel twist',
  },
  {
    id: 'optics',
    icon: Sparkles,
    title: '12 Artisan Glass Themes & 13 Mirror Rigs',
    description:
      'Switch between cathedral stained glass, frosty waterglass, dichroic ribbons, and crackled obsidian across 12 optical chambers and 13 polar or 3D polyhedral mirror geometries.',
    actionLabel: 'Preview artisan board',
  },
  {
    id: 'music',
    icon: Disc3,
    title: 'Ultra-Low-Latency Audio Output Sync',
    description:
      'Tap Listen to react directly to your device audio output (or microphone for speakers) using the 375 Hz 6-band EQ so every sub rumble, kick, snare snap, and hi-hat shimmer drives the glass.',
    actionLabel: 'Listen to audio',
  },
] as const;

export function OnboardingOverlay({
  open,
  onComplete,
  onTriggerTwist,
  onOpenBoard,
  onOpenMusicSync,
}: OnboardingOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);

  if (!open) return null;

  const step = STEPS[stepIdx] ?? STEPS[0];
  const Icon = step.icon;
  const isLast = stepIdx === STEPS.length - 1;

  const handleAction = () => {
    if (step.id === 'barrel') {
      onTriggerTwist();
    } else if (step.id === 'optics') {
      onOpenBoard();
    } else {
      onOpenMusicSync();
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Quick optical tour"
      data-testid="onboarding-overlay"
      className="fixed bottom-24 sm:bottom-28 left-1/2 -translate-x-1/2 z-40 w-[min(420px,calc(100vw-24px))] rounded-2xl bg-[#0a0e16]/94 backdrop-blur-xl border border-[#e2b857]/40 shadow-[0_24px_64px_rgba(0,0,0,0.75)] p-4 text-[#edf1f7]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#e2b857]/18 border border-[#e2b857]/45 flex items-center justify-center text-[#f5d580] shrink-0">
            <Icon className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#e2b857]">
              Quick Tour · {stepIdx + 1} / {STEPS.length}
            </p>
            <h2 className="font-display text-sm font-semibold text-white">{step.title}</h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onComplete}
          aria-label="Skip quick tour"
          className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/8 hover:bg-white/16 text-[#b5becc] hover:text-white transition-colors shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <p className="mt-2.5 text-xs text-[#c7d0dd] leading-relaxed">{step.description}</p>

      <div className="mt-3.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleAction}
          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-medium text-[#f5d580] transition-colors whitespace-nowrap"
        >
          {step.actionLabel}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onComplete}
            className="px-2.5 py-1.5 rounded-lg text-xs text-[#9ca7b8] hover:text-white transition-colors"
          >
            Skip
          </button>
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                onComplete();
              } else {
                setStepIdx((i) => i + 1);
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#e2b857] hover:bg-[#ecc76e] text-xs font-semibold text-[#0c0f14] transition-colors whitespace-nowrap"
          >
            <span>{isLast ? 'Start Exploring' : 'Next'}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
