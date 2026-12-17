import React from 'react';
import { Home, Play, RotateCcw } from 'lucide-react';
import { FIGHTERS } from '../roster';
import type { FighterId, MatchResultSummary } from '../types';

interface MatchModalProps {
  mode: 'paused' | 'gameover';
  summary: MatchResultSummary | null;
  portraits: Partial<Record<FighterId, string>>;
  onResume: () => void;
  onRematch: () => void;
  onQuitToTitle: () => void;
}

export const MatchModal: React.FC<MatchModalProps> = ({
  mode,
  summary,
  portraits,
  onResume,
  onRematch,
  onQuitToTitle,
}) => {
  const winnerSpec = summary ? FIGHTERS[summary.winnerFighterId] : null;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/80 p-4 select-none">
      <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#090d16] p-6 text-center text-slate-100 shadow-[0_24px_60px_rgba(0,0,0,0.9)]">
        {mode === 'paused' ? (
          <>
            <div className="font-display text-xs font-bold tracking-widest text-amber-400">
              AVENGERS: DOOMSDAY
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
            {summary && portraits[summary.winnerFighterId] && (
              <div className="mx-auto mb-3 h-20 w-20 overflow-hidden rounded-2xl border-2 border-amber-400/75 bg-slate-900 shadow-lg">
                <img
                  src={portraits[summary.winnerFighterId]}
                  alt={winnerSpec?.name ?? 'Winner'}
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div
              className={`font-display text-xs font-bold tracking-widest ${
                summary?.winner === 'p1' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {summary?.mode === '3v3' ? '3V3 TAG TEAM RESULT' : '1V1 VERSUS RESULT'}
            </div>
            <h2 className="font-display mt-1 text-3xl font-extrabold tracking-wider">
              {summary?.winner === 'p1'
                ? 'VICTORY!'
                : summary?.winner === 'p2'
                  ? `${winnerSpec?.name ?? 'OPPONENT'} WINS`
                  : 'DRAW'}
            </h2>

            {summary && (
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-xs">
                <div>
                  <div className="text-[10px] font-bold tracking-wider text-slate-400">
                    MAX COMBO
                  </div>
                  <div className="font-display mt-0.5 text-lg font-extrabold tabular-nums text-sky-300">
                    {summary.maxCombo}x
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold tracking-wider text-slate-400">KOs</div>
                  <div className="font-display mt-0.5 text-lg font-extrabold tabular-nums text-amber-300">
                    {summary.kos}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold tracking-wider text-slate-400">DAMAGE</div>
                  <div className="font-display mt-0.5 text-lg font-extrabold tabular-nums text-emerald-300">
                    {summary.damageDealt}
                  </div>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onRematch}
                className="font-display flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 py-3 text-sm font-extrabold tracking-wider text-slate-950 hover:from-amber-300 hover:to-orange-400"
              >
                <RotateCcw className="h-4 w-4" />
                REMATCH
              </button>
              <button
                type="button"
                onClick={onQuitToTitle}
                className="font-display flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 py-3 text-sm font-bold tracking-wider text-slate-200 hover:bg-slate-800"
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
