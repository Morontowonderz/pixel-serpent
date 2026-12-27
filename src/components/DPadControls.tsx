import React from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { SkinPalette } from '../core/themes';
import { Direction, DpadPosition } from '../core/types';

interface DPadControlsProps {
  skin: SkinPalette;
  position?: DpadPosition;
  onDirection: (dir: Direction) => void;
  disabled?: boolean;
}

export const DPadControls: React.FC<DPadControlsProps> = ({
  skin,
  position = 'right',
  onDirection,
  disabled,
}) => {
  const trigger = (dir: Direction) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) {
      onDirection(dir);
    }
  };

  const btnStyle: React.CSSProperties = {
    backgroundColor: skin.surfaceElevated,
    borderColor: skin.border,
    color: skin.ink,
  };

  const alignClass =
    position === 'left'
      ? 'justify-start'
      : position === 'center'
        ? 'justify-center'
        : 'justify-end';

  return (
    <div className={`w-full flex ${alignClass} px-1 shrink-0`}>
      <div
        className="grid grid-cols-3 grid-rows-3 gap-1.5 w-[152px] h-[152px] select-none touch-none"
        aria-label="Directional pad"
      >
        <div />
        <button
          type="button"
          onPointerDown={trigger('UP')}
          style={btnStyle}
          aria-label="Move up"
          className="flex items-center justify-center rounded-xl border active:scale-95 transition-transform min-h-[46px] min-w-[46px] focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <ArrowUp className="w-5 h-5" strokeWidth={2.5} />
        </button>
        <div />

        <button
          type="button"
          onPointerDown={trigger('LEFT')}
          style={btnStyle}
          aria-label="Move left"
          className="flex items-center justify-center rounded-xl border active:scale-95 transition-transform min-h-[46px] min-w-[46px] focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <ArrowLeft className="w-5 h-5" strokeWidth={2.5} />
        </button>
        <div
          aria-hidden="true"
          className="flex items-center justify-center rounded-xl"
          style={{ backgroundColor: skin.boardBg, opacity: 0.4 }}
        >
          <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: skin.border }} />
        </div>
        <button
          type="button"
          onPointerDown={trigger('RIGHT')}
          style={btnStyle}
          aria-label="Move right"
          className="flex items-center justify-center rounded-xl border active:scale-95 transition-transform min-h-[46px] min-w-[46px] focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <ArrowRight className="w-5 h-5" strokeWidth={2.5} />
        </button>

        <div />
        <button
          type="button"
          onPointerDown={trigger('DOWN')}
          style={btnStyle}
          aria-label="Move down"
          className="flex items-center justify-center rounded-xl border active:scale-95 transition-transform min-h-[46px] min-w-[46px] focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <ArrowDown className="w-5 h-5" strokeWidth={2.5} />
        </button>
        <div />
      </div>
    </div>
  );
};
