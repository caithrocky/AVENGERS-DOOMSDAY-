import React from 'react';
import { Award, ChevronRight, Home, Play, RotateCcw } from 'lucide-react';
import { FIGHTERS } from '../roster';
import type { FighterId, MatchResultSummary } from '../types';

interface MatchModalProps {
  mode: 'paused' | 'gameover';
  summary: MatchResultSummary | null;
  portraits: Partial<Record<FighterId, string>>;
  onResume: () => void;
  onRematch: () => void;
  onNextArcadeStage?: () => void;
  onQuitToTitle: () => void;
}

const GRADE_STYLE: Record<'S+' | 'S' | 'A' | 'B', string> = {
  'S+': 'border-amber-300 bg-gradient-to-br from-amber-400 to-rose-500 text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.55)]',
  S: 'border-amber-400 bg-amber-500/20 text-amber-300',
  A: 'border-sky-400 bg-sky-500/20 text-sky-300',
  B: 'border-slate-500 bg-slate-800 text-slate-200',
};

export const MatchModal: React.FC<MatchModalProps> = ({
  mode,
  summary,
  portraits,
  onResume,
  onRematch,
  onNextArcadeStage,
  onQuitToTitle,
}) => {
  const winnerSpec = summary ? FIGHTERS[summary.winnerFighterId] : null;
  const canAdvanceArcade = Boolean(
    summary?.mode === 'arcade' &&
      summary.winner === 'p1' &&
      (summary.arcadeStage ?? 1) < (summary.arcadeTotalStages ?? 3) &&
      onNextArcadeStage,
  );

  const modeHeadline =
    summary?.mode === '3v3'
      ? '3V3 TAG TEAM RESULT'
      : summary?.mode === 'arcade'
        ? `ARCADE TOWER · STAGE ${summary.arcadeStage ?? 1}/${summary.arcadeTotalStages ?? 3}`
        : summary?.mode === 'training'
          ? 'TRAINING DOJO SESSION'
          : '1V1 VERSUS RESULT';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/80 p-4 select-none">
      <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#090d16] p-6 text-center text-slate-100 shadow-[0_24px_60px_rgba(0,0,0,0.9)]">
        {mode === 'paused' ? (
          <>
            <div className="font-display text-xs font-bold tracking-widest text-amber-400">
              AVENGERS: DOOMSDAY · ANIME EDITION
            </div>
            <h2 className="font-display mt-1 text-2xl font-extrabold tracking-wider">
              BATTLE PAUSED
            </h2>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onResume}
                className="font-display flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-sm font-extrabold tracking-wider text-slate-950 hover:from-amber-300 hover:to-amber-400"
              >
                <Play className="h-4 w-4" />
                RESUME COMBAT
              </button>
              <button
                type="button"
                onClick={onRematch}
                className="font-display flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 py-3 text-sm font-bold tracking-wider text-slate-200 hover:bg-slate-800"
              >
                <RotateCcw className="h-4 w-4" />
                RESTART MATCH
              </button>
              <button
                type="button"
                onClick={onQuitToTitle}
                className="font-display flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-950 py-3 text-sm font-bold tracking-wider text-slate-400 hover:text-white"
              >
                <Home className="h-4 w-4" />
                ROSTER & ARENAS
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-center gap-4">
              {summary && portraits[summary.winnerFighterId] && (
                <div className="h-20 w-20 overflow-hidden rounded-2xl border-2 border-amber-400/75 bg-slate-900 shadow-lg">
                  <img
                    src={portraits[summary.winnerFighterId]}
                    alt={winnerSpec?.name ?? 'Winner'}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              {summary && (
                <div
                  className={`flex h-20 w-20 flex-col items-center justify-center rounded-2xl border-2 ${GRADE_STYLE[summary.grade]}`}
                >
                  <div className="flex items-center gap-1 text-[9px] font-black tracking-widest uppercase">
                    <Award className="h-3 w-3" />
                    RANK
                  </div>
                  <div className="font-display text-3xl leading-none font-black">
                    {summary.grade}
                  </div>
                </div>
              )}
            </div>
            <div
              className={`font-display text-xs font-bold tracking-widest ${
                summary?.winner === 'p1' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {modeHeadline}
            </div>
            <h2 className="font-display mt-1 text-3xl font-extrabold tracking-wider">
              {summary?.winner === 'p1'
                ? summary.mode === 'arcade' &&
                  (summary.arcadeStage ?? 1) >= (summary.arcadeTotalStages ?? 3)
                  ? 'TOWER CLEARED!'
                  : 'VICTORY!'
                : summary?.winner === 'p2'
                  ? `${winnerSpec?.name ?? 'OPPONENT'} WINS`
                  : 'DRAW'}
            </h2>

            {summary && (
              <div className="mt-4 grid grid-cols-4 gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-xs">
                <div>
                  <div className="text-[10px] font-bold tracking-wider text-slate-400">COMBO</div>
                  <div className="font-display mt-0.5 text-base font-extrabold tabular-nums text-sky-300">
                    {summary.maxCombo}x
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold tracking-wider text-slate-400">KOs</div>
                  <div className="font-display mt-0.5 text-base font-extrabold tabular-nums text-amber-300">
                    {summary.kos}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold tracking-wider text-slate-400">PARRIES</div>
                  <div className="font-display mt-0.5 text-base font-extrabold tabular-nums text-cyan-300">
                    {summary.parries}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold tracking-wider text-slate-400">DAMAGE</div>
                  <div className="font-display mt-0.5 text-base font-extrabold tabular-nums text-emerald-300">
                    {summary.damageDealt}
                  </div>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              {canAdvanceArcade && onNextArcadeStage ? (
                <button
                  type="button"
                  onClick={onNextArcadeStage}
                  className="font-display flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 py-3 text-sm font-extrabold tracking-wider text-slate-950 hover:from-amber-300 hover:to-orange-400"
                >
                  <span>NEXT ARCADE STAGE ({(summary?.arcadeStage ?? 1) + 1}/{summary?.arcadeTotalStages ?? 3})</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRematch}
                  className="font-display flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 py-3 text-sm font-extrabold tracking-wider text-slate-950 hover:from-amber-300 hover:to-orange-400"
                >
                  <RotateCcw className="h-4 w-4" />
                  REMATCH
                </button>
              )}
              {canAdvanceArcade && (
                <button
                  type="button"
                  onClick={onRematch}
                  className="font-display flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold tracking-wider text-slate-200 hover:bg-slate-800"
                >
                  <RotateCcw className="h-4 w-4" />
                  RETRY STAGE
                </button>
              )}
              <button
                type="button"
                onClick={onQuitToTitle}
                className="font-display flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-sm font-bold tracking-wider text-slate-200 hover:bg-slate-800"
              >
                <Home className="h-4 w-4" />
                CHANGE FIGHTERS
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
