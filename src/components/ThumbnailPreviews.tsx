import { CosinePalette, PatternMode, SymmetryModeOption } from '../kaleidoscope/math';

/**
 * Miniature stained-glass rosette disc thumbnail for each artisan theme.
 */
export function ThemeRosetteThumb({ palette, size = 24 }: { palette: CosinePalette; size?: number }) {
  const [c0, c1, c2, c3] = palette.swatches;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className="shrink-0 rounded-full"
    >
      <circle cx="16" cy="16" r="15" fill={c0} stroke="#d9b366" strokeWidth="1.2" />
      <polygon points="16,3 20,12 29,16 20,20 16,29 12,20 3,16 12,12" fill={c1} stroke="#0a0d13" strokeWidth="0.9" />
      <polygon points="16,6 23,9 26,16 23,23 16,26 9,23 6,16 9,9" fill={c2} fillOpacity="0.65" stroke="#0a0d13" strokeWidth="0.7" />
      <circle cx="16" cy="16" r="4.2" fill={c3} stroke="#0a0d13" strokeWidth="0.8" />
    </svg>
  );
}

/**
 * Crisp geometric mirror-plane icon for polar and optical mirror symmetries.
 */
export function SymmetryGlyph({ mode }: { mode: SymmetryModeOption }) {
  if (mode.shaderType === 1) {
    return (
      <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
        <polygon points="10,2 18,16 2,16" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <line x1="10" y1="2" x2="10" y2="16" stroke="currentColor" strokeWidth="1" opacity="0.6" />
      </svg>
    );
  }
  if (mode.shaderType === 2) {
    return (
      <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
        <polygon points="3,17 17,17 17,3" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <line x1="3" y1="17" x2="17" y2="3" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      </svg>
    );
  }
  if (mode.shaderType === 3) {
    return (
      <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
        <rect x="3" y="4" width="14" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <line x1="10" y1="4" x2="10" y2="16" stroke="currentColor" strokeWidth="1" opacity="0.6" />
        <line x1="3" y1="10" x2="17" y2="10" stroke="currentColor" strokeWidth="1" opacity="0.6" />
      </svg>
    );
  }
  if (mode.shaderType === 4) {
    return (
      <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
        <polygon points="10,2 18,7 15,17 5,17 2,7" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <polygon points="10,5 14,13 6,13" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      </svg>
    );
  }
  return null;
}

/**
 * Miniature visual chamber silhouette for all 12 optical chambers.
 */
export function ChamberGlyph({ pattern }: { pattern: PatternMode }) {
  switch (pattern) {
    case 'vortex':
    case 'tapered-funnel':
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 opacity-80">
          <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="8" cy="8" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.1" />
          <circle cx="8" cy="8" r="1.2" fill="currentColor" />
        </svg>
      );
    case 'dome':
    case 'teleidoscope':
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 opacity-80">
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <ellipse cx="8" cy="8" rx="3" ry="6" fill="none" stroke="currentColor" strokeWidth="0.9" />
          <line x1="2" y1="8" x2="14" y2="8" stroke="currentColor" strokeWidth="0.9" />
        </svg>
      );
    case 'lattice':
    case 'crystal-geode':
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 opacity-80">
          <polygon points="8,1.5 14,5 14,11 8,14.5 2,11 2,5" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <line x1="8" y1="1.5" x2="8" y2="14.5" stroke="currentColor" strokeWidth="0.9" />
        </svg>
      );
    case 'fluid-wand':
    case 'polarizer':
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 opacity-80">
          <path d="M2 10 Q5 4 8 8 T14 6" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M2 13 Q5 7 8 11 T14 9" fill="none" stroke="currentColor" strokeWidth="1.1" opacity="0.65" />
        </svg>
      );
    default:
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 opacity-80">
          <polygon points="8,1.5 10,6 14.5,8 10,10 8,14.5 6,10 1.5,8 6,6" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      );
  }
}
