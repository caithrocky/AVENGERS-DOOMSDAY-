import React, { useRef, useState } from 'react';
import { Feather, Flame, Shield, Sparkles, Swords, Wind, Zap } from 'lucide-react';
import type { BattleMode } from '../types';
import type { InputManager } from './InputManager';

interface TouchControlsProps {
  inputManager: InputManager;
  mode: BattleMode;
  meter: number;
  tagCooldown: number;
  canFly: boolean;
  isFlying: boolean;
  scale: number;
  onAnyInteraction: () => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  inputManager,
  mode,
  meter,
  tagCooldown,
  canFly,
  isFlying,
  scale,
  onAnyInteraction,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const [pressedBtn, setPressedBtn] = useState<string | null>(null);

  const maxRadius = 46;

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }
    inputManager.setTouchStick(dx / maxRadius, dy / maxRadius);
    inputManager.setTouchJump(dy < -24);
  };

  const resetStick = () => {
    stickPointerId.current = null;
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    inputManager.setTouchStick(0, 0);
    inputManager.setTouchJump(false);
  };

  const fireAction = (
    name: 'light' | 'heavy' | 'dodge' | 'special' | 'ultimate' | 'tag' | 'flyToggle',
    e: React.PointerEvent,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    onAnyInteraction();
    setPressedBtn(name);
    inputManager.triggerAction(name);
  };

  const specialReady = meter >= 30;
  const ultimateReady = meter >= 100;
  const tagReady = mode === '3v3' && tagCooldown <= 0;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-4 pb-3 sm:px-8 sm:pb-5 select-none"
      style={{ touchAction: 'none' }}
    >
      {/* Left Hand: Brushed Metallic Directional Joystick */}
      <div
        className="pointer-events-auto flex items-end gap-3 origin-bottom-left"
        style={{ transform: `scale(${scale})`, touchAction: 'none' }}
      >
        <div
          ref={stickRef}
          onPointerDown={(e) => {
            e.preventDefault();
            onAnyInteraction();
            if (stickPointerId.current === null) {
              stickPointerId.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              updateStickFromPointer(e.clientX, e.clientY);
            }
          }}
          onPointerMove={(e) => {
            if (stickPointerId.current === e.pointerId) {
              updateStickFromPointer(e.clientX, e.clientY);
            }
          }}
          onPointerUp={(e) => {
            if (stickPointerId.current === e.pointerId) {
              resetStick();
            }
          }}
          onPointerCancel={(e) => {
            if (stickPointerId.current === e.pointerId) {
              resetStick();
            }
          }}
          className={`relative flex h-28 w-28 items-center justify-center rounded-full border-2 bg-gradient-to-b from-[#1e293b]/85 via-[#0f172a]/85 to-[#090d16]/90 shadow-[0_8px_24px_rgba(0,0,0,0.75)] ${
            isFlying ? 'border-sky-400/90' : 'border-slate-300/60'
          }`}
          style={{ touchAction: 'none' }}
          aria-label="Movement Stick"
        >
          <span className="font-display absolute top-1.5 text-[9px] font-bold tracking-wider text-slate-300/85">
            {isFlying ? '▲ FLY' : '▲ JUMP'}
          </span>
          {isFlying && (
            <span className="font-display absolute bottom-1.5 text-[8px] font-bold tracking-wider text-sky-300/85">
              ▼ DOWN
            </span>
          )}
          <span className="absolute left-2 text-[10px] font-black text-slate-300/80">◀</span>
          <span className="absolute right-2 text-[10px] font-black text-slate-300/80">▶</span>

          <div className="h-16 w-16 rounded-full border border-slate-400/35 bg-[#090d16]/65" />
          <div
            ref={knobRef}
            className="absolute h-12 w-12 rounded-full border-2 border-slate-200/85 bg-gradient-to-b from-slate-400/75 via-slate-600/80 to-slate-800/90 shadow-lg will-change-transform"
          />
        </div>
      </div>

      {/* Right Hand: Circular Color-Coded Medallion Combat Controls */}
      <div
        className="pointer-events-auto flex flex-col items-end gap-2 origin-bottom-right"
        style={{ transform: `scale(${scale})`, touchAction: 'none' }}
      >
        <div className="flex items-center gap-2">
          {canFly && (
            <button
              type="button"
              onPointerDown={(e) => fireAction('flyToggle', e)}
              onPointerUp={() => setPressedBtn(null)}
              className={`font-display flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 text-[9px] font-extrabold tracking-wider transition-transform active:scale-90 ${
                isFlying
                  ? 'border-sky-300 bg-sky-500/90 text-slate-950 shadow-[0_6px_16px_rgba(56,189,248,0.45)]'
                  : 'border-sky-400/75 bg-[#090d16]/90 text-sky-200'
              }`}
              style={{ touchAction: 'none' }}
            >
              <Feather className="h-3.5 w-3.5 mb-0.5" />
              <span>{isFlying ? 'LAND' : 'FLY'}</span>
            </button>
          )}

          {mode === '3v3' && (
            <button
              type="button"
              onPointerDown={(e) => fireAction('tag', e)}
              onPointerUp={() => setPressedBtn(null)}
              disabled={!tagReady}
              className={`font-display flex h-12 w-12 items-center justify-center rounded-full border-2 text-[10px] font-extrabold tracking-wider transition-transform ${
                tagReady
                  ? 'border-emerald-400/90 bg-emerald-950/90 text-emerald-200 active:scale-90'
                  : 'border-slate-700/65 bg-[#090d16]/70 text-slate-500'
              }`}
              style={{ touchAction: 'none' }}
            >
              {tagReady ? 'TAG' : `${tagCooldown}s`}
            </button>
          )}

          {/* Violet Circular Special / Ability Medallion */}
          <button
            type="button"
            onPointerDown={(e) => fireAction('special', e)}
            onPointerUp={() => setPressedBtn(null)}
            className={`font-display flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 text-[9px] font-extrabold tracking-wider transition-transform ${
              specialReady
                ? 'border-purple-400 bg-gradient-to-b from-purple-500/35 to-purple-950/95 text-purple-100 shadow-[0_6px_16px_rgba(168,85,247,0.3)] active:scale-90'
                : 'border-slate-600/70 bg-[#090d16]/78 text-slate-500'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Zap className="h-4 w-4 mb-0.5" />
            <span>SPECIAL</span>
          </button>

          {/* Magenta Circular Ultimate Medallion */}
          <button
            type="button"
            onPointerDown={(e) => fireAction('ultimate', e)}
            onPointerUp={() => setPressedBtn(null)}
            className={`font-display flex h-15 w-15 flex-col items-center justify-center rounded-full border-2 text-[9px] font-extrabold tracking-wider transition-transform ${
              ultimateReady
                ? 'border-fuchsia-300 bg-gradient-to-b from-fuchsia-500/75 to-purple-950/95 text-white shadow-[0_6px_20px_rgba(217,70,239,0.45)] active:scale-90'
                : 'border-slate-600/70 bg-[#090d16]/78 text-slate-400'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Sparkles className="h-4 w-4 mb-0.5" />
            <span className="tabular-nums">{ultimateReady ? 'ULTIMATE' : `${Math.min(100, meter)}%`}</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Cyan Circular Dash / Step Medallion */}
          <button
            type="button"
            onPointerDown={(e) => fireAction('dodge', e)}
            onPointerUp={() => setPressedBtn(null)}
            className={`font-display flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 text-[10px] font-extrabold tracking-wide transition-transform ${
              pressedBtn === 'dodge'
                ? 'scale-90 border-cyan-200 bg-cyan-500/85 text-white'
                : 'border-cyan-400 bg-gradient-to-b from-cyan-500/30 to-[#090d16]/90 text-cyan-200 shadow-[0_4px_14px_rgba(34,211,238,0.22)]'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Wind className="h-3.5 w-3.5 mb-0.5" />
            <span>DASH</span>
          </button>

          {/* Slate-Indigo Circular Guard Medallion */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAnyInteraction();
              e.currentTarget.setPointerCapture(e.pointerId);
              inputManager.setTouchBlock(true);
              setPressedBtn('block');
            }}
            onPointerUp={() => {
              inputManager.setTouchBlock(false);
              setPressedBtn(null);
            }}
            onPointerCancel={() => {
              inputManager.setTouchBlock(false);
              setPressedBtn(null);
            }}
            className={`font-display flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 text-[10px] font-extrabold tracking-wide transition-transform ${
              pressedBtn === 'block'
                ? 'scale-90 border-sky-300 bg-sky-600/85 text-white'
                : 'border-slate-300/75 bg-gradient-to-b from-slate-700/60 to-[#090d16]/92 text-slate-100'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Shield className="h-4 w-4 mb-0.5" />
            <span>GUARD</span>
          </button>

          {/* Crimson-Amber Circular Heavy Attack Medallion */}
          <button
            type="button"
            onPointerDown={(e) => fireAction('heavy', e)}
            onPointerUp={() => setPressedBtn(null)}
            className={`font-display flex h-15 w-15 flex-col items-center justify-center rounded-full border-2 text-[10px] font-extrabold tracking-wide transition-transform ${
              pressedBtn === 'heavy'
                ? 'scale-90 border-orange-200 bg-orange-500/90 text-white'
                : 'border-orange-400 bg-gradient-to-b from-orange-600/35 to-[#160a06]/92 text-orange-100'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Flame className="h-4 w-4 mb-0.5" />
            <span>HEAVY</span>
          </button>

          {/* Primary Large Gold Circular Strike / Attack Medallion */}
          <button
            type="button"
            onPointerDown={(e) => fireAction('light', e)}
            onPointerUp={() => setPressedBtn(null)}
            className={`font-display flex h-18 w-18 flex-col items-center justify-center rounded-full border-2 text-xs font-extrabold tracking-wider transition-transform ${
              pressedBtn === 'light'
                ? 'scale-90 border-yellow-100 bg-amber-400/95 text-slate-950'
                : 'border-amber-300 bg-gradient-to-b from-amber-500/45 via-amber-700/60 to-[#140e04]/95 text-amber-200 shadow-[0_6px_18px_rgba(245,158,11,0.3)]'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Swords className="h-5 w-5 mb-0.5" />
            <span>ATTACK</span>
          </button>
        </div>
      </div>
    </div>
  );
};
