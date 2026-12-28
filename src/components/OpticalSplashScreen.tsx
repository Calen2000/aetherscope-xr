import React from 'react';

interface OpticalSplashScreenProps {
  ready: boolean;
  contextLost: boolean;
}

/**
 * Branded optical loading overlay displayed during initial shader pre-compilation,
 * and automatic GPU recovery banner if a WebGL context loss occurs.
 */
export const OpticalSplashScreen: React.FC<OpticalSplashScreenProps> = ({
  ready,
  contextLost,
}) => {
  if (ready && !contextLost) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid={contextLost ? 'webgl-context-lost-banner' : 'optical-splash-screen'}
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-[#06080d]/95 backdrop-blur-md text-white transition-opacity duration-300"
    >
      <div className="relative w-16 h-16 mb-4 flex items-center justify-center">
        <svg viewBox="0 0 64 64" className="w-16 h-16 animate-spin" style={{ animationDuration: '9s' }}>
          <defs>
            <linearGradient id="splashPrism" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2dd4bf" />
              <stop offset="50%" stopColor="#e2b857" />
              <stop offset="100%" stopColor="#c084fc" />
            </linearGradient>
          </defs>
          <polygon
            points="32,4 56,18 56,46 32,60 8,46 8,18"
            fill="none"
            stroke="url(#splashPrism)"
            strokeWidth="2.5"
          />
          <polygon
            points="32,12 49,22 49,42 32,52 15,42 15,22"
            fill="none"
            stroke="rgba(255,255,255,0.35)"
            strokeWidth="1.5"
          />
        </svg>
        <div className="absolute w-3 h-3 rounded-full bg-amber-300 shadow-[0_0_18px_rgba(226,184,87,0.9)]" />
      </div>

      <h2 className="font-display text-lg font-semibold tracking-tight text-white">
        AetherScope XR
      </h2>
      <p className="mt-1 text-xs text-white/65">
        {contextLost
          ? 'Graphics context interrupted — restoring optical glass shaders...'
          : 'Pre-compiling PBR optical glass shaders & 375 Hz audio pipeline...'}
      </p>
    </div>
  );
};
