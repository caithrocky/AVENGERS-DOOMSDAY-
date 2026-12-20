import React from 'react';
import { Pause, Shield, Volume2, VolumeX } from 'lucide-react';
import type { CombatPopupEvent, FighterId, MatchHUDState } from '../types';

interface CombatHUDProps {
  hud: MatchHUDState;
  portraits: Partial<Record<FighterId, string>>;
  popups: CombatPopupEvent[];
  muted: boolean;
  showFps: boolean;
  onToggleMute: () => void;
  onPause: () => void;
}

function shortHeroName(name: string): string {
  return name
    .replace('CAPTAIN AMERICA', 'CAP')
    .replace('CAPTAIN MARVEL', 'MARVEL')
    .replace('DOCTOR STRANGE', 'STRANGE')
    .replace('DOCTOR DOOM', 'DOOM')
    .replace('WINTER SOLDIER', 'BUCKY')
    .replace('BLACK PANTHER', 'PANTHER')
    .replace('BLACK WIDOW', 'WIDOW')
    .replace('SCARLET WITCH', 'WANDA')
    .replace('SPIDER-MAN', 'SPIDEY')
    .replace('IRON MAN', 'IRON');
}

export const CombatHUD: React.FC<CombatHUDProps> = ({
  hud,
  portraits,
  popups,
  muted,
  showFps,
  onToggleMute,
  onPause,
}) => {
  const p1HpPct = Math.max(0, Math.min(100, (hud.p1.hp / hud.p1.maxHp) * 100));
  const p2HpPct = Math.max(0, Math.min(100, (hud.p2.hp / hud.p2.maxHp) * 100));
  const p1GuardPct = Math.max(0, Math.min(100, (hud.p1.guard / hud.p1.maxGuard) * 100));
  const p2GuardPct = Math.max(0, Math.min(100, (hud.p2.guard / hud.p2.maxGuard) * 100));

  const speedLinesActive =
    hud.impactFlash ||
    Boolean(hud.cutInEvent) ||
    hud.p1.isFlying ||
    hud.p2.isFlying ||
    hud.p1.awakened ||
    hud.p2.awakened;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-4 select-none">
      {/* Anime Impact Flash Frame */}
      {hud.impactFlash && (
        <div className="pointer-events-none fixed inset-0 z-20 bg-white/30 mix-blend-screen" />
      )}

      {/* Radial Anime Speed-Lines Overlay */}
      {speedLinesActive && (
        <div
          className="pointer-events-none fixed inset-0 z-0 opacity-30"
          style={{
            background:
              'repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0.22) 0deg 1.1deg, transparent 1.1deg 9deg)',
            WebkitMaskImage:
              'radial-gradient(circle at 50% 50%, transparent 40%, rgba(0,0,0,0.85) 85%, #000 100%)',
            maskImage:
              'radial-gradient(circle at 50% 50%, transparent 40%, rgba(0,0,0,0.85) 85%, #000 100%)',
          }}
        />
      )}

      {/* Anime Ultimate / Finisher Cut-In Splash Panel */}
      {hud.cutInEvent && (
        <div
          key={hud.cutInEvent.id}
          className={`animate-anime-cutin pointer-events-none fixed inset-x-0 top-[24%] z-20 flex items-center justify-center px-3`}
        >
          <div
            className="flex w-full max-w-2xl -skew-x-12 items-center gap-4 border-y-4 bg-[#070b14]/95 px-5 py-2.5 shadow-[0_18px_48px_rgba(0,0,0,0.92)]"
            style={{ borderColor: hud.cutInEvent.color }}
          >
            {portraits[hud.cutInEvent.portraitId] && (
              <div
                className="h-16 w-20 sm:h-20 sm:w-24 shrink-0 overflow-hidden rounded-lg border-2 bg-slate-950"
                style={{ borderColor: hud.cutInEvent.color }}
              >
                <img
                  src={portraits[hud.cutInEvent.portraitId]}
                  alt={hud.cutInEvent.speaker}
                  className="h-full w-full skew-x-12 scale-110 object-cover"
                />
              </div>
            )}
            <div className="min-w-0 flex-1 skew-x-12">
              <div
                className="font-display text-[11px] font-black tracking-[0.26em]"
                style={{ color: hud.cutInEvent.color }}
              >
                必殺技 · {hud.cutInEvent.speaker}
              </div>
              <div className="font-display truncate text-xl sm:text-3xl font-black italic tracking-wider text-white">
                {hud.cutInEvent.moveName}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Top HD Arcade Fight HUD matching Reference Art */}
      <div className="flex items-start justify-between gap-1.5 sm:gap-2.5">
        {/* Player 1 Cluster */}
        <div className="flex flex-1 max-w-[44%] items-start gap-1.5 sm:gap-2">
          {/* White-Trimmed Metallic Portrait Box + Lv. Badge */}
          <div className="relative h-14 w-14 sm:h-16 sm:w-16 shrink-0 overflow-hidden rounded-sm border-2 border-slate-100 bg-[#090d16] shadow-[0_6px_18px_rgba(0,0,0,0.85)]">
            {portraits[hud.p1.id] && (
              <img
                src={portraits[hud.p1.id]}
                alt={hud.p1.name}
                className="h-full w-full scale-105 object-cover"
              />
            )}
            <span className="font-display absolute bottom-0 left-0 rounded-tr bg-[#050810]/95 px-1 py-0.2 text-[9px] font-black tracking-wide text-white border-t border-r border-slate-300/70">
              Lv. {hud.mode === 'arcade' ? hud.arcadeStage ?? 1 : 1}
            </span>
          </div>

          <div className="flex-1 min-w-0 pt-0.5">
            <div className="mb-0.5 flex items-center justify-between text-xs font-black tracking-wider text-white">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-display truncate drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">{hud.p1.name}</span>
                {hud.p1.awakened && (
                  <span className="rounded border border-amber-300 bg-amber-500/30 px-1 text-[8px] font-black text-amber-200">
                    AWAKENED
                  </span>
                )}
                {hud.p1.isFlying && (
                  <span className="rounded border border-sky-400/70 bg-sky-950/90 px-1 text-[8px] font-bold text-sky-200">
                    AIR
                  </span>
                )}
                {hud.p1.isStunned && (
                  <span className="rounded border border-amber-400/80 bg-amber-950/90 px-1 text-[8px] font-bold text-amber-200">
                    BOUND
                  </span>
                )}
              </div>
              <span className="tabular-nums text-[10px] font-extrabold text-lime-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                {hud.p1.hp}/{hud.p1.maxHp}
              </span>
            </div>

            {/* Beveled Electric-Lime Health Bar */}
            <div className="relative h-4 sm:h-5 w-full -skew-x-[22deg] overflow-hidden border-2 border-slate-100 bg-[#070b14] shadow-[0_4px_12px_rgba(0,0,0,0.85)]">
              <div
                className="absolute inset-y-0 left-0 bg-amber-100/90 transition-[width] delay-150 duration-500 ease-out"
                style={{ width: `${p1HpPct}%` }}
              />
              <div
                className="relative h-full bg-gradient-to-b from-lime-300 via-lime-400 to-emerald-500 transition-[width] duration-75"
                style={{ width: `${p1HpPct}%` }}
              />
            </div>

            {/* Beveled Cyan Power / Super Bar + Guard Sub-Strip */}
            <div className="mt-1 flex items-center gap-2">
              <div className="relative h-2.5 flex-1 -skew-x-[22deg] overflow-hidden border border-slate-100/90 bg-[#070b14] shadow-md">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.p1.meter >= 100
                      ? 'bg-gradient-to-r from-cyan-200 via-sky-300 to-amber-300'
                      : 'bg-gradient-to-r from-sky-600 via-sky-400 to-cyan-200'
                  }`}
                  style={{ width: `${hud.p1.meter}%` }}
                />
              </div>
              <div className="flex items-center gap-1 w-16 sm:w-22 shrink-0">
                <Shield className="h-2.5 w-2.5 shrink-0 text-sky-300" />
                <div className="h-1.5 flex-1 -skew-x-[18deg] overflow-hidden border border-slate-400/70 bg-slate-950/95">
                  <div
                    className="h-full bg-sky-300 transition-[width] duration-75"
                    style={{ width: `${p1GuardPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Round Pips or 3v3 Bench Strip */}
            <div className="mt-1 flex items-center gap-1.5">
              {hud.mode === '1v1' ? (
                Array.from({ length: 2 }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-2.5 rounded-full border ${
                      i < hud.p1Wins
                        ? 'border-lime-200 bg-lime-400'
                        : 'border-slate-500 bg-slate-900/90'
                    }`}
                  />
                ))
              ) : (
                <div className="flex flex-wrap items-center gap-1">
                  {hud.p1Team.map((m, idx) => (
                    <div
                      key={`${m.id}-${idx}`}
                      className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                        !m.alive
                          ? 'border-slate-800 bg-slate-950/70 text-slate-600 line-through'
                          : m.active
                            ? 'border-lime-300 bg-emerald-950/90 text-white'
                            : 'border-slate-600/70 bg-slate-900/85 text-slate-300'
                      }`}
                    >
                      <span>{shortHeroName(m.name)}</span>
                      <span className="tabular-nums">{Math.round((m.hp / m.maxHp) * 100)}%</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Center Fiery Comic VS Emblem + Compact Controls */}
        <div className="flex flex-col items-center shrink-0 -mt-1">
          <div
            className="font-display select-none text-3xl sm:text-5xl leading-none font-black italic tracking-tight bg-gradient-to-b from-yellow-200 via-orange-500 to-red-600 bg-clip-text text-transparent"
            style={{ filter: 'drop-shadow(0 2px 0 #070a14) drop-shadow(0 -1px 0 #070a14) drop-shadow(2px 0 0 #070a14) drop-shadow(-2px 0 0 #070a14) drop-shadow(0 4px 10px rgba(234,88,12,0.55))' }}
          >
            VS
          </div>
          <div className="mt-0.5 flex items-center gap-1 rounded-full border border-slate-200/70 bg-[#070b14]/90 px-2 py-0.5 shadow-lg">
            <button
              type="button"
              onClick={onToggleMute}
              className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-full text-slate-200 hover:text-amber-300"
              aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
            <span className="font-display text-sm leading-none font-extrabold tabular-nums text-white px-0.5">
              {hud.mode === 'training' ? '∞' : hud.timer}
            </span>
            <button
              type="button"
              onClick={onPause}
              className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-full text-slate-200 hover:text-amber-300"
              aria-label="Pause Match"
            >
              <Pause className="h-3.5 w-3.5 fill-current" />
            </button>
          </div>
          {showFps && (
            <span className="mt-0.5 rounded bg-[#090d16]/90 px-1.5 py-0.5 text-[9px] font-bold tabular-nums text-lime-300">
              {hud.fps} FPS
            </span>
          )}
          {hud.nimActive && (
            <span className="mt-0.5 rounded bg-emerald-950/90 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-emerald-300">
              NIM AI{hud.nimLastDirective ? `: ${hud.nimLastDirective}` : ''}
            </span>
          )}
        </div>

        {/* Opponent Cluster */}
        <div className="flex flex-1 max-w-[44%] flex-row-reverse items-start gap-1.5 sm:gap-2 text-right">
          {/* White-Trimmed Metallic Portrait Box + Lv. Badge */}
          <div className="relative h-14 w-14 sm:h-16 sm:w-16 shrink-0 overflow-hidden rounded-sm border-2 border-slate-100 bg-[#090d16] shadow-[0_6px_18px_rgba(0,0,0,0.85)]">
            {portraits[hud.p2.id] && (
              <img
                src={portraits[hud.p2.id]}
                alt={hud.p2.name}
                className={`h-full w-full object-cover ${hud.p2.id === 'doctor_doomsday' ? '' : '-scale-x-105'}`}
              />
            )}
            <span className="font-display absolute bottom-0 right-0 rounded-tl bg-[#050810]/95 px-1 py-0.2 text-[9px] font-black tracking-wide text-white border-t border-l border-slate-300/70">
              Lv. {hud.mode === 'arcade' ? hud.arcadeStage ?? 1 : 1}
            </span>
          </div>

          <div className="flex-1 min-w-0 pt-0.5">
            <div className="mb-1 flex items-center justify-between text-xs font-extrabold tracking-wider text-slate-100">
              <span className="tabular-nums text-[11px] font-bold text-rose-300">
                {hud.p2.hp}/{hud.p2.maxHp}
              </span>
              <div className="flex items-center gap-1.5 min-w-0">
                {hud.p2.awakened && (
                  <span className="rounded border border-amber-300 bg-amber-500/25 px-1 py-0.2 text-[9px] font-black tracking-wider text-amber-200">
                    覚醒 AWAKENED
                  </span>
                )}
                {hud.p2.isFlying && (
                  <span className="rounded border border-rose-400/65 bg-rose-950/90 px-1 py-0.2 text-[9px] font-bold tracking-wider text-rose-200">
                    AIRBORNE
                  </span>
                )}
                {hud.p2.isStunned && (
                  <span className="rounded border border-amber-400/75 bg-amber-950/90 px-1 py-0.2 text-[9px] font-bold tracking-wider text-amber-200">
                    BOUND
                  </span>
                )}
                <span className="font-display truncate">{hud.p2.name}</span>
              </div>
            </div>

            {/* Beveled Electric-Lime Opponent Health Bar matching Reference Art */}
            <div className="relative h-4 sm:h-5 w-full skew-x-[22deg] overflow-hidden border-2 border-slate-100 bg-[#070b14] shadow-[0_4px_12px_rgba(0,0,0,0.85)]">
              <div
                className="absolute inset-y-0 right-0 bg-amber-100/90 transition-[width] delay-150 duration-500 ease-out"
                style={{ width: `${p2HpPct}%` }}
              />
              <div
                className="relative ml-auto h-full bg-gradient-to-b from-lime-300 via-lime-400 to-emerald-500 transition-[width] duration-75"
                style={{ width: `${p2HpPct}%` }}
              />
            </div>

            {/* Cyan Opponent Energy Sub-Strip + Guard */}
            <div className="mt-1 flex items-center justify-end gap-2">
              <div className="flex items-center gap-1 w-16 sm:w-22 shrink-0">
                <div className="h-1.5 flex-1 skew-x-[18deg] overflow-hidden border border-slate-400/70 bg-slate-950/95">
                  <div
                    className="ml-auto h-full bg-sky-300 transition-[width] duration-75"
                    style={{ width: `${p2GuardPct}%` }}
                  />
                </div>
                <Shield className="h-2.5 w-2.5 shrink-0 text-sky-300" />
              </div>
              <div className="relative h-2.5 flex-1 skew-x-[22deg] overflow-hidden border border-slate-100/90 bg-[#070b14] shadow-md">
                <div
                  className={`ml-auto h-full transition-[width] duration-75 ${
                    hud.p2.meter >= 100
                      ? 'bg-gradient-to-l from-cyan-200 via-sky-300 to-amber-300'
                      : 'bg-gradient-to-l from-sky-600 via-sky-400 to-cyan-200'
                  }`}
                  style={{ width: `${hud.p2.meter}%` }}
                />
              </div>
            </div>

            <div className="mt-1 flex items-center justify-end gap-1.5">
              {hud.mode === '1v1' ? (
                Array.from({ length: 2 }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-2.5 rounded-full border ${
                      i < hud.p2Wins
                        ? 'border-rose-200 bg-rose-500'
                        : 'border-slate-600 bg-slate-900/90'
                    }`}
                  />
                ))
              ) : (
                <div className="flex flex-wrap items-center justify-end gap-1">
                  {hud.p2Team.map((m, idx) => (
                    <div
                      key={`${m.id}-${idx}`}
                      className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                        !m.alive
                          ? 'border-slate-800 bg-slate-950/70 text-slate-600 line-through'
                          : m.active
                            ? 'border-rose-300 bg-rose-950/90 text-white'
                            : 'border-slate-600/70 bg-slate-900/85 text-slate-300'
                      }`}
                    >
                      <span>{shortHeroName(m.name)}</span>
                      <span className="tabular-nums">{Math.round((m.hp / m.maxHp) * 100)}%</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Upper-Third Announcement Banner, Rivalry Dialogue & Fiery Gold Combo Callouts */}
      <div className="flex flex-1 flex-col items-center justify-start pt-0.5">
        {hud.bannerText && (
          <div
            key={hud.bannerText}
            className="animate-banner-slam rounded-lg border border-amber-400/75 bg-[#090d16]/90 px-4 py-1 text-center shadow-[0_10px_28px_rgba(0,0,0,0.85)]"
          >
            <span className="font-display text-sm sm:text-lg font-extrabold tracking-widest text-amber-300">
              {hud.bannerText}
            </span>
          </div>
        )}

        {hud.dialogueLine && (
          <div
            data-testid="rivalry-dialogue"
            className={`mt-1 max-w-md rounded-md border px-3 py-0.5 text-center shadow-lg ${
              hud.dialogueLine.side === 'p1'
                ? 'border-sky-400/60 bg-[#090d16]/88 text-sky-100'
                : 'border-rose-400/60 bg-[#090d16]/88 text-rose-100'
            }`}
          >
            <span className="font-display mr-1.5 text-[9px] font-extrabold tracking-widest text-amber-300">
              {hud.dialogueLine.speaker}:
            </span>
            <span className="text-[11px] font-medium italic">&ldquo;{hud.dialogueLine.text}&rdquo;</span>
          </div>
        )}

        <div className="mt-2 flex w-full items-center justify-between px-4 sm:px-8">
          <div>
            {hud.p1.comboCount >= 2 && (
              <div className="flex items-center gap-2 -skew-x-12 border-b-2 border-orange-500/90 bg-gradient-to-r from-[#090d16]/90 via-orange-950/75 to-transparent px-4 py-1 shadow-lg">
                <span className="font-display text-4xl leading-none font-black italic tabular-nums bg-gradient-to-b from-yellow-200 via-amber-400 to-orange-500 bg-clip-text text-transparent">
                  {hud.p1.comboCount}
                </span>
                <div className="flex flex-col leading-tight">
                  <span className="font-display text-xs font-black italic tracking-widest text-white">
                    HIT
                  </span>
                  <span className="font-display text-sm font-black italic tracking-widest text-amber-300">
                    COMBO!
                  </span>
                </div>
              </div>
            )}
          </div>
          <div>
            {hud.p2.comboCount >= 2 && (
              <div className="flex items-center gap-2 skew-x-12 border-b-2 border-rose-500/90 bg-gradient-to-l from-[#090d16]/90 via-rose-950/75 to-transparent px-4 py-1 shadow-lg">
                <div className="flex flex-col leading-tight text-right">
                  <span className="font-display text-xs font-black italic tracking-widest text-white">
                    HIT
                  </span>
                  <span className="font-display text-sm font-black italic tracking-widest text-rose-300">
                    COMBO!
                  </span>
                </div>
                <span className="font-display text-4xl leading-none font-black italic tabular-nums bg-gradient-to-b from-rose-200 via-rose-400 to-red-600 bg-clip-text text-transparent">
                  {hud.p2.comboCount}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Projected 3D->2D Floating Damage Numbers & Combat Callouts */}
      {popups.map((p) => {
        const colorClass =
          p.kind === 'finisher'
            ? 'text-red-400 text-2xl sm:text-3xl'
            : p.kind === 'parry'
              ? 'text-cyan-300 text-xl sm:text-2xl italic'
              : p.kind === 'awaken'
                ? 'text-amber-300 text-xl sm:text-2xl italic'
                : p.kind === 'bleed'
                  ? 'text-rose-500 text-sm sm:text-base'
                  : p.kind === 'ultimate'
                    ? 'text-amber-300 text-2xl sm:text-3xl'
                    : p.kind === 'break'
                      ? 'text-orange-400 text-lg sm:text-xl'
                      : p.kind === 'heavy'
                        ? 'text-yellow-300 text-xl sm:text-2xl'
                        : p.kind === 'block'
                          ? 'text-sky-300 text-sm sm:text-base'
                          : 'text-white text-base sm:text-lg';
        return (
          <div
            key={p.id}
            className="animate-combat-popup pointer-events-none fixed z-15 flex flex-col items-center text-center drop-shadow-[0_3px_8px_rgba(0,0,0,0.95)]"
            style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
          >
            {p.subText && (
              <span className="font-display text-[10px] font-extrabold tracking-widest text-amber-200">
                {p.subText}
              </span>
            )}
            <span className={`font-display leading-none font-extrabold tabular-nums ${colorClass}`}>
              {p.text}
            </span>
          </div>
        );
      })}

      {/* Bottom spacer for TouchControls */}
      <div className="h-24" />
    </div>
  );
};
