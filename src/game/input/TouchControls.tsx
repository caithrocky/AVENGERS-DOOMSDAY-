import React, { useRef, useState } from 'react';
import { Feather, Flame, Hand, Shield, Skull, Sparkles, Swords, Wind, Zap } from 'lucide-react';
import type { BattleMode, GroundPickupKind } from '../types';
import type { InputManager } from './InputManager';

interface TouchControlsProps {
  inputManager: InputManager;
  mode: BattleMode;
  meter: number;
  tagCooldown: number;
  canFly: boolean;
  isFlying: boolean;
  nearbyPickup: GroundPickupKind | null;
  heldPickup: GroundPickupKind | null;
  finishWindowActive: boolean;
  finishReadyForP1: boolean;
  finisherName: string;
  scale: number;
  onAnyInteraction: () => void;
}

type ActionButtonName =
  | 'light'
  | 'heavy'
  | 'dodge'
  | 'special'
  | 'ultimate'
  | 'tag'
  | 'flyToggle'
  | 'pickup'
  | 'finisher';

function formatPickupShort(kind: GroundPickupKind): string {
  switch (kind) {
    case 'steel_beam':
      return 'BEAM';
    case 'crystal_shard':
      return 'CRYSTAL';
    case 'metal_crate':
      return 'CRATE';
    default:
      return 'STONE';
  }
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  inputManager,
  mode,
  meter,
  tagCooldown,
  canFly,
  isFlying,
  nearbyPickup,
  heldPickup,
  finishWindowActive,
  finishReadyForP1,
  finisherName,
  scale,
  onAnyInteraction,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const stickTouchId = useRef<number | null>(null);
  const lastFiredRef = useRef<Record<string, number>>({});
  const [pressedBtn, setPressedBtn] = useState<string | null>(null);

  const maxRadius = 46;

  const updateStickFromCoords = (clientX: number, clientY: number) => {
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
    inputManager.setTouchJump(dy < -22);
  };

  const resetStick = () => {
    stickPointerId.current = null;
    stickTouchId.current = null;
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    inputManager.setTouchStick(0, 0);
    inputManager.setTouchJump(false);
  };

  // Deduplicated multi-input action dispatcher (works reliably across Android WebView touch, pointer, and mouse clicks)
  const fireAction = (
    name: ActionButtonName,
    e: React.PointerEvent | React.TouchEvent | React.MouseEvent,
  ) => {
    if (e.type !== 'touchstart' && 'cancelable' in e && e.cancelable) {
      e.preventDefault();
    }
    e.stopPropagation();
    const now = performance.now();
    const prev = lastFiredRef.current[name] ?? 0;
    if (now - prev < 65) return;
    lastFiredRef.current[name] = now;
    onAnyInteraction();
    setPressedBtn(name);
    inputManager.triggerAction(name);
  };

  const bindActionProps = (name: ActionButtonName) => ({
    onPointerDown: (e: React.PointerEvent) => fireAction(name, e),
    onTouchStart: (e: React.TouchEvent) => fireAction(name, e),
    onClick: (e: React.MouseEvent) => fireAction(name, e),
    onPointerUp: () => setPressedBtn((cur) => (cur === name ? null : cur)),
    onPointerCancel: () => setPressedBtn((cur) => (cur === name ? null : cur)),
    onTouchEnd: () => setPressedBtn((cur) => (cur === name ? null : cur)),
  });

  // Finisher Takeover: hide all standard combat buttons and display the dedicated FINISHER trigger
  if (finishWindowActive) {
    return (
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-25 flex items-center justify-center px-6 pb-8 select-none"
        style={{ touchAction: 'none' }}
      >
        {finishReadyForP1 ? (
          <button
            type="button"
            data-testid="finisher-button"
            {...bindActionProps('finisher')}
            className="pointer-events-auto flex min-h-[72px] items-center gap-3.5 rounded-2xl border-2 border-red-400 bg-gradient-to-r from-red-700 via-rose-600 to-amber-600 px-8 py-4 text-white shadow-[0_14px_40px_rgba(220,38,38,0.65)] transition-transform active:scale-95"
            style={{ touchAction: 'none' }}
          >
            <Skull className="h-7 w-7 shrink-0 text-amber-200" />
            <div className="text-left">
              <div className="font-display text-xl sm:text-2xl leading-none font-black tracking-[0.2em]">
                FINISHER
              </div>
              <div className="mt-1 text-[11px] font-bold tracking-wider text-amber-200 uppercase">
                {finisherName} · Press R or Tap
              </div>
            </div>
          </button>
        ) : (
          <div className="rounded-xl border border-rose-500/70 bg-[#090d16]/90 px-5 py-3 text-center">
            <div className="font-display text-sm font-black tracking-[0.22em] text-rose-400">
              OPPONENT PREPARING FINISHER...
            </div>
          </div>
        )}
      </div>
    );
  }

  const specialReady = meter >= 30;
  const ultimateReady = meter >= 100;
  const tagReady = mode === '3v3' && tagCooldown <= 0;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-4 pb-3 sm:px-8 sm:pb-5 select-none"
      style={{ touchAction: 'none' }}
    >
      {/* Left Hand: Anime Directional Control Pad */}
      <div
        className="pointer-events-auto flex items-end gap-3 origin-bottom-left"
        style={{ transform: `scale(${scale})`, touchAction: 'none' }}
      >
        <div
          ref={stickRef}
          onPointerDown={(e) => {
            if (e.cancelable) e.preventDefault();
            onAnyInteraction();
            if (stickPointerId.current === null) {
              stickPointerId.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Android WebView may throw if synthetic pointer is already released
              }
              updateStickFromCoords(e.clientX, e.clientY);
            }
          }}
          onPointerMove={(e) => {
            if (stickPointerId.current === e.pointerId) {
              updateStickFromCoords(e.clientX, e.clientY);
            }
          }}
          onPointerUp={(e) => {
            if (stickPointerId.current === e.pointerId) {
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              resetStick();
            }
          }}
          onPointerCancel={(e) => {
            if (stickPointerId.current === e.pointerId) {
              resetStick();
            }
          }}
          onTouchStart={(e) => {
            onAnyInteraction();
            if (stickTouchId.current === null && e.changedTouches.length > 0) {
              const t = e.changedTouches[0];
              stickTouchId.current = t.identifier;
              updateStickFromCoords(t.clientX, t.clientY);
            }
          }}
          onTouchMove={(e) => {
            if (stickTouchId.current === null) return;
            for (let i = 0; i < e.changedTouches.length; i++) {
              const t = e.changedTouches[i];
              if (t.identifier === stickTouchId.current) {
                updateStickFromCoords(t.clientX, t.clientY);
                break;
              }
            }
          }}
          onTouchEnd={(e) => {
            if (stickTouchId.current === null) return;
            for (let i = 0; i < e.changedTouches.length; i++) {
              if (e.changedTouches[i].identifier === stickTouchId.current) {
                resetStick();
                break;
              }
            }
          }}
          onTouchCancel={() => resetStick()}
          className={`relative flex h-28 w-28 items-center justify-center rounded-full border-2 shadow-[0_8px_24px_rgba(0,0,0,0.6)] ${
            isFlying
              ? 'border-sky-300/90 bg-sky-950/35'
              : 'border-slate-200/70 bg-[#1e2948]/35'
          }`}
          style={{ touchAction: 'none' }}
          aria-label="Movement Stick"
        >
          <span className="pointer-events-none absolute top-2 text-[10px] font-black text-slate-100/80">▲</span>
          <span className="pointer-events-none absolute bottom-2 text-[10px] font-black text-slate-100/80">▼</span>
          <span className="pointer-events-none absolute left-2 text-[10px] font-black text-slate-100/80">◀</span>
          <span className="pointer-events-none absolute right-2 text-[10px] font-black text-slate-100/80">▶</span>

          <div className="pointer-events-none h-16 w-16 rounded-full border border-slate-200/35 bg-slate-900/25" />
          <div
            ref={knobRef}
            className="pointer-events-none absolute h-12 w-12 rounded-full border-2 border-slate-100/85 bg-gradient-to-b from-slate-200/65 to-slate-500/45 shadow-lg will-change-transform"
          />
        </div>
      </div>

      {/* Right Hand: Anime Inked Combat Action Medallions */}
      <div
        className="pointer-events-auto flex flex-col items-end gap-2 origin-bottom-right"
        style={{ transform: `scale(${scale})`, touchAction: 'none' }}
      >
        <div className="flex items-center gap-2">
          {nearbyPickup && !heldPickup && (
            <button
              type="button"
              data-testid="pickup-button"
              {...bindActionProps('pickup')}
              className="font-display flex min-h-[48px] items-center gap-1.5 rounded-full border-2 border-amber-300 bg-amber-950/95 px-3.5 py-2 text-[10px] font-extrabold tracking-wider text-amber-200 shadow-[0_6px_18px_rgba(245,158,11,0.4)] active:scale-90"
              style={{ touchAction: 'none' }}
            >
              <Hand className="h-4 w-4 shrink-0" />
              <span>GRAB {formatPickupShort(nearbyPickup)}</span>
            </button>
          )}

          {heldPickup && (
            <div className="rounded-lg border border-amber-400/70 bg-[#090d16]/90 px-2.5 py-1 text-[9px] font-extrabold tracking-wider text-amber-300">
              HELD: {formatPickupShort(heldPickup)} · HEAVY TO SMASH
            </div>
          )}

          {canFly && (
            <button
              type="button"
              {...bindActionProps('flyToggle')}
              className={`font-display flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 text-[9px] font-extrabold tracking-wider transition-transform active:scale-90 ${
                isFlying
                  ? 'border-sky-300 bg-sky-500/90 text-slate-950 shadow-[0_6px_16px_rgba(56,189,248,0.45)]'
                  : 'border-sky-400/80 bg-[#090d16]/92 text-sky-200'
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
              {...bindActionProps('tag')}
              disabled={!tagReady}
              className={`font-display flex h-12 w-12 items-center justify-center rounded-full border-2 text-[10px] font-extrabold tracking-wider transition-transform ${
                tagReady
                  ? 'border-emerald-400/90 bg-emerald-950/90 text-emerald-200 active:scale-90'
                  : 'border-slate-700/65 bg-[#090d16]/75 text-slate-500'
              }`}
              style={{ touchAction: 'none' }}
            >
              {tagReady ? 'TAG' : `${tagCooldown}s`}
            </button>
          )}

          {/* Special Blast Medallion */}
          <button
            type="button"
            {...bindActionProps('special')}
            className={`font-display flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 text-[8px] font-extrabold tracking-wider transition-transform ${
              specialReady
                ? 'border-sky-200/90 bg-[#1e3a8a]/55 text-white shadow-[0_6px_18px_rgba(56,189,248,0.45)] active:scale-90'
                : 'border-slate-300/45 bg-[#0f172a]/45 text-slate-300/70'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Zap className="h-5 w-5" />
            <span className="leading-none mt-0.5">POW</span>
          </button>

          {/* Ultimate Medallion */}
          <button
            type="button"
            {...bindActionProps('ultimate')}
            className={`font-display flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 text-[8px] font-extrabold tracking-wider transition-transform ${
              ultimateReady
                ? 'border-cyan-200 bg-gradient-to-b from-sky-400/80 to-indigo-800/85 text-white shadow-[0_6px_22px_rgba(56,189,248,0.65)] active:scale-90'
                : 'border-slate-300/45 bg-[#0f172a]/45 text-slate-200/80'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Sparkles className="h-5 w-5" />
            <span className="tabular-nums leading-none mt-0.5">{ultimateReady ? 'ULT' : `${Math.min(100, meter)}%`}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {/* Dash / Evade Medallion */}
          <button
            type="button"
            {...bindActionProps('dodge')}
            className={`font-display flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 text-[8px] font-extrabold tracking-wide transition-transform ${
              pressedBtn === 'dodge'
                ? 'scale-90 border-white bg-sky-500/75 text-white'
                : 'border-slate-100/80 bg-[#1e2948]/50 text-white shadow-[0_4px_14px_rgba(0,0,0,0.45)]'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Wind className="h-4 w-4" />
            <span className="leading-none mt-0.5">DASH</span>
          </button>

          {/* Guard / Perfect Parry Hold Medallion */}
          <button
            type="button"
            onPointerDown={(e) => {
              if (e.cancelable) e.preventDefault();
              e.stopPropagation();
              onAnyInteraction();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore unsupported capture on some Android WebViews
              }
              inputManager.setTouchBlock(true);
              setPressedBtn('block');
            }}
            onPointerUp={(e) => {
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              inputManager.setTouchBlock(false);
              setPressedBtn(null);
            }}
            onPointerCancel={() => {
              inputManager.setTouchBlock(false);
              setPressedBtn(null);
            }}
            onTouchStart={(e) => {
              e.stopPropagation();
              onAnyInteraction();
              inputManager.setTouchBlock(true);
              setPressedBtn('block');
            }}
            onTouchEnd={() => {
              inputManager.setTouchBlock(false);
              setPressedBtn(null);
            }}
            onTouchCancel={() => {
              inputManager.setTouchBlock(false);
              setPressedBtn(null);
            }}
            className={`font-display flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 text-[8px] font-extrabold tracking-wide transition-transform ${
              pressedBtn === 'block'
                ? 'scale-90 border-white bg-sky-500/80 text-white'
                : 'border-slate-100/85 bg-[#1e2948]/55 text-white shadow-[0_4px_14px_rgba(0,0,0,0.5)]'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Shield className="h-5 w-5" />
            <span className="leading-none mt-0.5">BLOCK</span>
          </button>

          {/* Heavy Attack Medallion */}
          <button
            type="button"
            {...bindActionProps('heavy')}
            className={`font-display flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 text-[8px] font-extrabold tracking-wide transition-transform ${
              pressedBtn === 'heavy'
                ? 'scale-90 border-white bg-amber-500/85 text-white'
                : 'border-slate-100/85 bg-[#1e2948]/55 text-white shadow-[0_4px_16px_rgba(0,0,0,0.55)]'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Flame className="h-5 w-5" />
            <span className="leading-none mt-0.5">HEAVY</span>
          </button>

          {/* Primary Punch / Strike Medallion */}
          <button
            type="button"
            {...bindActionProps('light')}
            className={`font-display flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 text-[9px] font-extrabold tracking-wider transition-transform ${
              pressedBtn === 'light'
                ? 'scale-90 border-white bg-sky-400/90 text-slate-950'
                : 'border-white/95 bg-[#1e3a8a]/60 text-white shadow-[0_6px_22px_rgba(56,189,248,0.45)]'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Swords className="h-6 w-6" />
            <span className="leading-none mt-0.5">STRIKE</span>
          </button>
        </div>
      </div>
    </div>
  );
};
