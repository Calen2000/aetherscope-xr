import { useState } from 'react';
import { Check, LayoutGrid, Maximize2, Sparkles, X } from 'lucide-react';
import { CosinePalette, PALETTES, PaletteId } from '../kaleidoscope/math';

interface InspirationBoardModalProps {
  open: boolean;
  activePaletteId: PaletteId;
  onSelectTheme: (theme: CosinePalette) => void;
  onClose: () => void;
}

const BOARD_IMAGE_PATH = '/images/artisan_kaleidoscope_board_1798413513987.jpg';
const BANFF_MACRO_PATH = '/images/banff_glacial_mandala_1798413688764.jpg';
const JASPER_MACRO_PATH = '/images/jasper_darksky_mandala_1798413805834.jpg';

type BoardViewMode = 'grid' | 'banff' | 'jasper';

export function InspirationBoardModal({
  open,
  activePaletteId,
  onSelectTheme,
  onClose,
}: InspirationBoardModalProps) {
  const [viewMode, setViewMode] = useState<BoardViewMode>('grid');
  const [imgFailed, setImgFailed] = useState(false);
  const [banffFailed, setBanffFailed] = useState(false);
  const [jasperFailed, setJasperFailed] = useState(false);

  if (!open) return null;

  const activeTheme = PALETTES.find((p) => p.id === activePaletteId) ?? PALETTES[0];
  const banffTheme = PALETTES.find((p) => p.id === 'banff') ?? PALETTES[0];
  const jasperTheme = PALETTES.find((p) => p.id === 'jasper') ?? PALETTES[1];

  const footerTheme =
    viewMode === 'banff' ? banffTheme : viewMode === 'jasper' ? jasperTheme : activeTheme;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspiration-board-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#0c1017] border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.78)] overflow-hidden text-[#edf1f7]">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 border-b border-white/10">
          <div className="min-w-0">
            <h2 id="inspiration-board-title" className="font-display text-lg font-semibold text-white">
              Artisan Stained-Glass Inspiration Board
            </h2>
            <p className="mt-1 text-xs text-[#9ca7b8] leading-relaxed">
              {viewMode === 'grid' &&
                'Select any of the 12 radial glass mandalas to apply its stained-glass palette and optical symmetry to the live chamber.'}
              {viewMode === 'banff' &&
                '100mm macro study of the 12-point Banff Glacial mandala: Lake Louise turquoise, golden larch petals, alpine spruce, and beveled prisms.'}
              {viewMode === 'jasper' &&
                '100mm macro study of the 10-point Jasper Dark Sky mandala: midnight indigo, gold aventurine, emerald aurora dichroic glass, and brass constellations.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white/6">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'grid' ? 'bg-white/16 text-white' : 'text-[#aeb7c4] hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                <span>4×3 Board</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('banff')}
                aria-pressed={viewMode === 'banff'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'banff' ? 'bg-white/16 text-white' : 'text-[#aeb7c4] hover:text-white'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Banff Macro</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('jasper')}
                aria-pressed={viewMode === 'jasper'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'jasper' ? 'bg-white/16 text-white' : 'text-[#aeb7c4] hover:text-white'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Jasper Macro</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close artisan inspiration board"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-white/8 hover:bg-white/16 text-[#d6dce6] hover:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body: 4x3 Grid or 1:1 Macro Studies */}
        <div className="flex-1 overflow-auto xr-scroll p-4 sm:p-5 bg-[#070a0f]">
          {viewMode === 'grid' && (
            <div className="relative mx-auto w-full max-w-3xl aspect-[4/3] rounded-xl overflow-hidden border border-white/12 bg-[#12161d]">
              {!imgFailed ? (
                <img
                  src={BOARD_IMAGE_PATH}
                  alt="Overhead flat-lay photograph of 12 circular stained-glass kaleidoscope mandalas arranged in a 4x3 grid on dark slate"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover block"
                />
              ) : (
                <div className="w-full h-full grid grid-cols-4 grid-rows-3 gap-3 p-4 bg-[#10141b]">
                  {PALETTES.map((pal) => (
                    <div
                      key={pal.id}
                      className="rounded-full border border-white/15 flex items-center justify-center"
                      style={{
                        background: `radial-gradient(circle, ${pal.swatches[3]} 0%, ${pal.swatches[1]} 45%, ${pal.swatches[0]} 100%)`,
                      }}
                    >
                      <Sparkles className="w-5 h-5 text-white/80" aria-hidden="true" />
                    </div>
                  ))}
                </div>
              )}

              {/* Interactive 4x3 clickable overlay matching the 12 roundels */}
              <div className="absolute inset-0 grid grid-cols-4 grid-rows-3">
                {PALETTES.map((theme) => {
                  const isActive = theme.id === activePaletteId;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => onSelectTheme(theme)}
                      aria-label={`Apply ${theme.name} stained glass theme`}
                      aria-pressed={isActive}
                      className={`group relative flex items-start justify-end p-2 transition-colors focus-visible:ring-2 focus-visible:ring-[#e2b857] focus-visible:ring-inset ${
                        isActive
                          ? 'ring-2 ring-inset ring-[#e2b857] bg-[#e2b857]/10'
                          : 'hover:bg-white/8'
                      }`}
                    >
                      {isActive && (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#e2b857] text-[#0c0f14] shadow-md">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                      )}
                      <span className="sr-only">{theme.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {viewMode === 'banff' && (
            <div className="mx-auto w-full max-w-xl aspect-square rounded-xl overflow-hidden border border-white/14 bg-[#12161d]">
              {!banffFailed ? (
                <img
                  src={BANFF_MACRO_PATH}
                  alt="100mm macro photograph of a 12-point symmetrical Banff Glacial stained-glass kaleidoscope mandala"
                  referrerPolicy="no-referrer"
                  onError={() => setBanffFailed(true)}
                  className="w-full h-full object-cover block"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{
                    background: `radial-gradient(circle, ${banffTheme.swatches[3]} 0%, ${banffTheme.swatches[1]} 45%, ${banffTheme.swatches[0]} 100%)`,
                  }}
                >
                  <Sparkles className="w-10 h-10 text-white/80" aria-hidden="true" />
                </div>
              )}
            </div>
          )}

          {viewMode === 'jasper' && (
            <div className="mx-auto w-full max-w-xl aspect-square rounded-xl overflow-hidden border border-white/14 bg-[#12161d]">
              {!jasperFailed ? (
                <img
                  src={JASPER_MACRO_PATH}
                  alt="100mm macro photograph of a 10-point symmetrical Jasper Dark Sky stained-glass kaleidoscope mandala"
                  referrerPolicy="no-referrer"
                  onError={() => setJasperFailed(true)}
                  className="w-full h-full object-cover block"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{
                    background: `radial-gradient(circle, ${jasperTheme.swatches[3]} 0%, ${jasperTheme.swatches[1]} 45%, ${jasperTheme.swatches[0]} 100%)`,
                  }}
                >
                  <Sparkles className="w-10 h-10 text-white/80" aria-hidden="true" />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer craft notes */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-white/10 bg-[#0b0f16]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-0.5 shrink-0">
              {footerTheme.swatches.slice(1).map((hex) => (
                <span
                  key={hex}
                  className="w-3.5 h-5 rounded-sm block"
                  style={{ backgroundColor: hex }}
                  aria-hidden="true"
                />
              ))}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {viewMode === 'banff'
                  ? `${banffTheme.name} · 12-Point Macro`
                  : viewMode === 'jasper'
                    ? `${jasperTheme.name} · 10-Point Macro`
                    : activeTheme.name}
              </div>
              <div className="text-xs text-[#9ca7b8] truncate">
                {footerTheme.description}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {viewMode === 'banff' && (
              <button
                type="button"
                onClick={() =>
                  onSelectTheme({
                    ...banffTheme,
                    suggestedPattern: 'mandala',
                    suggestedFolds: 12,
                    suggestedSymmetry: 'radial-12',
                  })
                }
                className="px-3.5 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-xs font-medium text-white transition-colors whitespace-nowrap"
              >
                Apply 12-Fold Banff
              </button>
            )}
            {viewMode === 'jasper' && (
              <button
                type="button"
                onClick={() =>
                  onSelectTheme({
                    ...jasperTheme,
                    suggestedPattern: 'mandala',
                    suggestedFolds: 10,
                    suggestedSymmetry: 'decagonal-10',
                  })
                }
                className="px-3.5 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-xs font-medium text-white transition-colors whitespace-nowrap"
              >
                Apply 10-Fold Jasper
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-[#e2b857] hover:bg-[#ecc76e] text-xs font-semibold text-[#0c0f14] transition-colors whitespace-nowrap"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
