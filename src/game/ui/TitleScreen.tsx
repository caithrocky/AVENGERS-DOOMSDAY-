import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Feather,
  Palette,
  Settings,
  Shield,
  Smartphone,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { ANIME_SKINS, ARENA_LIST, FIGHTER_LIST, FIGHTERS } from '../roster';
import type {
  AIDifficulty,
  AnimeSkinVariant,
  ArenaId,
  BattleMode,
  FighterId,
  FighterSpec,
  GraphicsPreset,
  PlayerSaveData,
} from '../types';

interface TitleScreenProps {
  saveData: PlayerSaveData;
  selectedMode: BattleMode;
  selectedSkin: AnimeSkinVariant;
  p1Team: FighterId[];
  p2Team: FighterId[];
  arenaId: ArenaId;
  difficulty: AIDifficulty;
  portraits: Partial<Record<FighterId, string>>;
  onChangeMode: (mode: BattleMode) => void;
  onSelectSkin: (skin: AnimeSkinVariant) => void;
  onSelectFighter: (side: 'p1' | 'p2', id: FighterId) => void;
  onSelectArena: (id: ArenaId) => void;
  onChangeDifficulty: (d: AIDifficulty) => void;
  onUpdateSave: (next: PlayerSaveData) => void;
  onResetSave: () => void;
  onStartBattle: () => void;
  isInstallablePwa: boolean;
  onInstallPwa: () => void;
}

type FactionFilter = 'ALL' | 'Avengers' | 'X-Cosmic' | 'Doomsday';

const MAX_STAT_HP = Math.max(...FIGHTER_LIST.map((f) => f.maxHp));
const MAX_STAT_SPD = Math.max(...FIGHTER_LIST.map((f) => f.walkSpeed));
const MAX_STAT_GRD = Math.max(...FIGHTER_LIST.map((f) => f.maxGuard));

function shortHeroName(name: string): string {
  return name
    .replace('CAPTAIN AMERICA', 'CAPTAIN')
    .replace('CAPTAIN MARVEL', 'C. MARVEL')
    .replace('DOCTOR STRANGE', 'STRANGE')
    .replace('DOCTOR DOOM', 'DOOM')
    .replace('WINTER SOLDIER', 'BUCKY')
    .replace('BLACK PANTHER', 'PANTHER')
    .replace('BLACK WIDOW', 'WIDOW')
    .replace('SCARLET WITCH', 'WANDA')
    .replace('SPIDER-MAN', 'SPIDEY');
}

const FACTION_BADGE_STYLES: Record<FighterSpec['faction'], string> = {
  Avengers: 'border-sky-400/50 bg-sky-500/15 text-sky-300',
  'X-Men': 'border-amber-400/50 bg-amber-500/15 text-amber-300',
  Cosmic: 'border-orange-400/50 bg-orange-500/15 text-orange-300',
  Doomsday: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
};

const HeroDossierCard: React.FC<{
  side: 'p1' | 'p2';
  lead: FighterSpec;
  team: FighterId[];
  selectedMode: BattleMode;
  portraits: Partial<Record<FighterId, string>>;
  onClickSide: () => void;
}> = ({ side, lead, team, selectedMode, portraits, onClickSide }) => {
  const isP1 = side === 'p1';
  const hpPct = Math.round((lead.maxHp / MAX_STAT_HP) * 100);
  const spdPct = Math.round((lead.walkSpeed / MAX_STAT_SPD) * 100);
  const grdPct = Math.round((lead.maxGuard / MAX_STAT_GRD) * 100);

  return (
    <button
      type="button"
      onClick={onClickSide}
      className={`pointer-events-auto hidden md:flex [@media(max-height:560px)]:hidden w-[264px] lg:w-[292px] flex-col gap-2 rounded-xl border bg-[#090d16]/90 p-2.5 text-left shadow-[0_14px_34px_rgba(0,0,0,0.75)] transition ${
        isP1
          ? 'border-sky-400/45 hover:border-sky-400/80'
          : 'border-rose-400/45 hover:border-rose-400/80'
      }`}
    >
      <div className={`flex items-center gap-2.5 ${isP1 ? '' : 'flex-row-reverse text-right'}`}>
        <div
          className="relative h-14 w-14 lg:h-16 lg:w-16 shrink-0 overflow-hidden rounded-lg border bg-slate-950"
          style={{ borderColor: lead.palette.emissive }}
        >
          {portraits[lead.id] && (
            <img
              src={portraits[lead.id]}
              alt={lead.name}
              className={`h-full w-full object-cover ${isP1 ? '' : '-scale-x-100'}`}
            />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div
            className={`flex items-center gap-1.5 text-[9px] font-bold tracking-widest ${
              isP1 ? 'text-sky-400' : 'justify-end text-rose-400'
            }`}
          >
            <span>{isP1 ? 'PLAYER 1' : 'AI RIVAL'}</span>
            <span className={`rounded border px-1 py-0.2 ${FACTION_BADGE_STYLES[lead.faction]}`}>
              {lead.faction.toUpperCase()}
            </span>
            {lead.canFly && (
              <span className="inline-flex items-center gap-0.5 rounded border border-cyan-400/40 bg-cyan-500/15 px-1 py-0.2 text-cyan-300">
                <Feather className="h-2.5 w-2.5" />
                FLY
              </span>
            )}
          </div>
          <div className="font-display truncate text-base font-extrabold tracking-wide text-white">
            {lead.name}
          </div>
          <div className="truncate text-[11px] font-medium text-slate-400">{lead.title}</div>
          <div className="truncate text-[10px] italic text-amber-300/90">
            &ldquo;{lead.entranceLine}&rdquo;
          </div>
        </div>
      </div>

      {/* Stat Gauges */}
      <div className="grid grid-cols-3 gap-1.5 border-t border-slate-800/90 pt-1.5 text-[9px] font-bold">
        <div>
          <div className="flex justify-between text-slate-400">
            <span>HP</span>
            <span className="tabular-nums text-slate-200">{lead.maxHp}</span>
          </div>
          <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-emerald-400" style={{ width: `${hpPct}%` }} />
          </div>
        </div>
        <div>
          <div className="flex justify-between text-slate-400">
            <span>SPD</span>
            <span className="tabular-nums text-slate-200">{lead.walkSpeed.toFixed(1)}</span>
          </div>
          <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-sky-400" style={{ width: `${spdPct}%` }} />
          </div>
        </div>
        <div>
          <div className="flex justify-between text-slate-400">
            <span>GRD</span>
            <span className="tabular-nums text-slate-200">{lead.maxGuard}</span>
          </div>
          <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-amber-400" style={{ width: `${grdPct}%` }} />
          </div>
        </div>
      </div>

      <div
        className={`flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-300 ${
          isP1 ? '' : 'flex-row-reverse'
        }`}
      >
        <span className="truncate text-amber-300">{lead.specialName}</span>
        <span className="text-slate-600">|</span>
        <span className="truncate text-slate-200">{lead.ultimateName}</span>
      </div>

      {selectedMode === '3v3' && (
        <div
          className={`flex items-center gap-1.5 border-t border-slate-800/80 pt-1.5 ${
            isP1 ? '' : 'justify-end'
          }`}
        >
          {team.map((id, idx) => (
            <div
              key={`${id}-${idx}`}
              className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-1.5 py-0.5 text-[9px] font-bold text-slate-200"
            >
              <span className="text-amber-400 tabular-nums">{idx + 1}.</span>
              <span>{shortHeroName(FIGHTERS[id].name)}</span>
            </div>
          ))}
        </div>
      )}
    </button>
  );
};

export const TitleScreen: React.FC<TitleScreenProps> = ({
  saveData,
  selectedMode,
  selectedSkin,
  p1Team,
  p2Team,
  arenaId,
  difficulty,
  portraits,
  onChangeMode,
  onSelectSkin,
  onSelectFighter,
  onSelectArena,
  onChangeDifficulty,
  onUpdateSave,
  onResetSave,
  onStartBattle,
  isInstallablePwa,
  onInstallPwa,
}) => {
  const [showSettings, setShowSettings] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [activePickSide, setActivePickSide] = useState<'p1' | 'p2'>('p1');
  const [factionFilter, setFactionFilter] = useState<FactionFilter>('ALL');

  const p1Lead = FIGHTERS[p1Team[0]];
  const p2Lead = FIGHTERS[p2Team[0]];

  const filteredRoster = useMemo(() => {
    if (factionFilter === 'ALL') return FIGHTER_LIST;
    if (factionFilter === 'X-Cosmic') {
      return FIGHTER_LIST.filter((f) => f.faction === 'X-Men' || f.faction === 'Cosmic');
    }
    return FIGHTER_LIST.filter((f) => f.faction === factionFilter);
  }, [factionFilter]);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between gap-1.5 overflow-y-auto p-2 sm:p-4 [@media(max-height:560px)]:p-1.5 select-none">
      {/* Top Bar: Metallic Anime Crest & Quick Utility Strip */}
      <div className="flex items-start justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-3">
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/45 bg-[#090d16]/90 px-3 py-1.5 sm:px-3.5 sm:py-2 shadow-[0_10px_30px_rgba(0,0,0,0.65)]">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-rose-500 text-slate-950 shadow-inner">
              <Zap className="h-4 w-4 sm:h-5 sm:w-5 fill-slate-950" />
            </div>
            <div>
              <div className="font-display text-base sm:text-xl leading-none font-extrabold tracking-widest text-amber-300">
                AVENGERS
              </div>
              <div className="font-display text-[10px] sm:text-xs font-bold tracking-[0.22em] text-rose-400">
                DOOMSDAY · ANIME EDITION
              </div>
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <div className="hidden sm:flex items-center gap-2 rounded-xl border border-slate-700/80 bg-[#090d16]/90 px-3 py-2 text-xs font-bold text-slate-200 shadow-lg">
            <Trophy className="h-3.5 w-3.5 text-amber-400" />
            <span className="tabular-nums">{saveData.totalWins} WINS</span>
            <span className="text-slate-600">/</span>
            <span className="tabular-nums text-sky-300">{saveData.highestCombo}x COMBO</span>
          </div>

          {isInstallablePwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-400/60 bg-emerald-950/90 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-900"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Install</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#090d16]/90 px-3 py-2 text-xs font-bold text-slate-100 hover:border-sky-400 hover:bg-slate-800"
          >
            <BookOpen className="h-4 w-4 text-sky-400" />
            <span className="hidden sm:inline">Move List</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateSave({
                ...saveData,
                audio: { ...saveData.audio, muted: !saveData.audio.muted },
              })
            }
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-[#090d16]/90 text-slate-200 hover:border-slate-500 hover:bg-slate-800"
            aria-label="Toggle Sound"
          >
            {saveData.audio.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#090d16]/90 px-3 py-2 text-xs font-bold text-slate-100 hover:border-slate-500 hover:bg-slate-800"
          >
            <Settings className="h-4 w-4 text-amber-400" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {/* Left & Right Hero Dossier Cards framing an unobstructed central 3D Stage */}
      <div className="flex items-center justify-between px-0.5">
        <HeroDossierCard
          side="p1"
          lead={p1Lead}
          team={p1Team}
          selectedMode={selectedMode}
          portraits={portraits}
          onClickSide={() => setActivePickSide('p1')}
        />
        <HeroDossierCard
          side="p2"
          lead={p2Lead}
          team={p2Team}
          selectedMode={selectedMode}
          portraits={portraits}
          onClickSide={() => setActivePickSide('p2')}
        />
      </div>

      {/* Compact VS Ribbon on short Android landscape screens where tall cards hide */}
      <div className="hidden [@media(max-height:560px)]:flex items-center justify-center">
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#090d16]/85 px-3 py-1 text-[10px] font-extrabold tracking-wider">
          <button type="button" onClick={() => setActivePickSide('p1')} className="text-sky-300">
            P1: {p1Lead.name}
          </button>
          <span className="text-amber-400">VS</span>
          <button type="button" onClick={() => setActivePickSide('p2')} className="text-rose-300">
            AI: {p2Lead.name}
          </button>
        </div>
      </div>

      {/* Bottom Marvel All-Star Selection Command Dock */}
      <div className="pointer-events-auto mx-auto w-full max-w-6xl rounded-2xl border border-slate-700/80 bg-[#090d16]/94 p-2 sm:p-3 [@media(max-height:560px)]:p-2 shadow-[0_20px_50px_rgba(0,0,0,0.88)]">
        {/* Control Header: Mode + Difficulty + Arena */}
        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-800/90 pb-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: '1v1', label: '1V1' },
                { id: '3v3', label: '3V3' },
                { id: 'arcade', label: 'ARCADE' },
                { id: 'training', label: 'TRAINING' },
              ] as Array<{ id: BattleMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMode(m.id)}
                className={`font-display min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-extrabold tracking-wider transition ${
                  selectedMode === m.id
                    ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {m.label}
              </button>
            ))}

            <div className="mx-0.5 hidden sm:block h-4 w-px bg-slate-700" />

            {(['beginner', 'recruit', 'heroic', 'master', 'legendary'] as AIDifficulty[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChangeDifficulty(d)}
                className={`min-h-[32px] rounded-lg px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
                  difficulty === d
                    ? 'border border-emerald-400/70 bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {ARENA_LIST.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => onSelectArena(a.id)}
                className={`font-display min-h-[34px] rounded-lg px-2.5 py-1 text-[10px] font-bold tracking-wider transition ${
                  arenaId === a.id
                    ? 'border border-sky-400/75 bg-sky-500/20 text-sky-200'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {a.id === 'citadel'
                  ? 'CITADEL'
                  : a.id === 'helicarrier'
                    ? 'HELICARRIER'
                    : a.id === 'bifrost'
                      ? 'BIFROST'
                      : 'NEO-TOKYO'}
              </button>
            ))}
          </div>
        </div>

        {/* Squad Draft Switch + Anime Skin Selector + Faction Filter Tabs */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActivePickSide('p1')}
              className={`min-h-[30px] rounded-md px-2.5 py-1 transition ${
                activePickSide === 'p1'
                  ? 'border border-sky-400/75 bg-sky-500/25 text-sky-200'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              DRAFT P1: {p1Team.map((id) => shortHeroName(FIGHTERS[id].name)).join(' · ')}
            </button>
            {selectedMode !== 'arcade' && (
              <button
                type="button"
                onClick={() => setActivePickSide('p2')}
                className={`min-h-[30px] rounded-md px-2.5 py-1 transition ${
                  activePickSide === 'p2'
                    ? 'border border-rose-400/75 bg-rose-500/25 text-rose-200'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                DRAFT AI: {p2Team.map((id) => shortHeroName(FIGHTERS[id].name)).join(' · ')}
              </button>
            )}

            <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950/90 px-1.5 py-0.5">
              <Palette className="h-3 w-3 text-amber-400" />
              {ANIME_SKINS.map((sk) => (
                <button
                  key={sk.id}
                  type="button"
                  onClick={() => onSelectSkin(sk.id)}
                  className={`min-h-[26px] rounded px-2 py-0.5 text-[9px] font-extrabold tracking-wider transition ${
                    selectedSkin === sk.id
                      ? 'bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sk.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: 'ALL', label: `ALL (${FIGHTER_LIST.length})` },
                { id: 'Avengers', label: 'AVENGERS' },
                { id: 'X-Cosmic', label: 'X-MEN & COSMIC' },
                { id: 'Doomsday', label: 'DOOMSDAY' },
              ] as Array<{ id: FactionFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFactionFilter(tab.id)}
                className={`min-h-[30px] rounded-md px-2 py-1 text-[10px] font-bold tracking-wider transition ${
                  factionFilter === tab.id
                    ? 'border border-amber-400/70 bg-amber-500/20 text-amber-200'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* 20-Character Roster Grid + Enter Battle CTA */}
        <div className="mt-1.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
          <div className="max-h-[82px] sm:max-h-[96px] lg:max-h-[126px] flex-1 overflow-y-auto pr-1">
            <div className="grid grid-cols-5 sm:grid-cols-7 lg:grid-cols-10 gap-1.5">
              {filteredRoster.map((f) => {
                const activeList = activePickSide === 'p1' ? p1Team : p2Team;
                const slotIdx = activeList.indexOf(f.id);
                const selected = slotIdx !== -1;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onSelectFighter(activePickSide, f.id)}
                    className={`group relative flex items-center gap-1.5 overflow-hidden rounded-lg border p-1 text-left transition ${
                      selected
                        ? activePickSide === 'p1'
                          ? 'border-sky-400 bg-sky-950/90 text-white shadow-[0_0_12px_rgba(56,189,248,0.28)]'
                          : 'border-rose-400 bg-rose-950/90 text-white shadow-[0_0_12px_rgba(244,63,94,0.28)]'
                        : 'border-slate-700/80 bg-slate-900/90 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span
                      className="absolute inset-x-0 top-0 h-[2px]"
                      style={{ backgroundColor: f.palette.emissive }}
                    />
                    <div
                      className="relative h-8 w-8 shrink-0 overflow-hidden rounded-md border bg-slate-950"
                      style={{ borderColor: selected ? f.palette.emissive : '#334155' }}
                    >
                      {portraits[f.id] && (
                        <img
                          src={portraits[f.id]}
                          alt={f.name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 hidden sm:block">
                      <div className="font-display truncate text-[10px] font-extrabold tracking-wide leading-tight">
                        {shortHeroName(f.name)}
                      </div>
                      <div className="flex items-center gap-1 text-[8px] font-semibold text-slate-400">
                        <span className="truncate">{f.faction}</span>
                        {f.canFly && <Feather className="h-2.5 w-2.5 shrink-0 text-cyan-300" />}
                      </div>
                    </div>
                    {selected && selectedMode === '3v3' && (
                      <span className="absolute top-0.5 right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded bg-amber-400 text-[8px] font-black text-slate-950">
                        {slotIdx + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={onStartBattle}
            className="font-display flex min-h-[54px] shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 px-6 py-3 text-sm sm:text-base font-extrabold tracking-widest text-slate-950 shadow-[0_10px_28px_rgba(245,158,11,0.38)] transition hover:from-amber-300 hover:to-orange-400 active:scale-95"
          >
            <Swords className="h-5 w-5" />
            <span>ENTER BATTLE</span>
          </button>
        </div>

        <div className="mt-1.5 hidden lg:block [@media(max-height:560px)]:hidden text-center text-[10px] font-medium text-slate-400">
          Keyboard: WASD Move · F Fly · J/K Strikes · L Block · Shift Dash · U Special · I Ultimate · E Pick Up Debris · R Finisher · Q Tag
        </div>
      </div>

      {/* Settings & Offline/NIM/APK Modal */}
      {showSettings && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-[#090d16] p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-amber-400" />
                <h2 className="font-display text-lg font-extrabold tracking-wider">
                  SYSTEM & COMBAT SETTINGS
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              {/* 5-Tier Difficulty Setting */}
              <div>
                <div className="mb-1.5 font-bold text-slate-200">
                  AI Combat Difficulty
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {(['beginner', 'recruit', 'heroic', 'master', 'legendary'] as AIDifficulty[]).map(
                    (d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onChangeDifficulty(d)}
                        className={`font-display rounded-lg border py-2 text-[10px] font-extrabold uppercase tracking-wider ${
                          difficulty === d
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {d}
                      </button>
                    ),
                  )}
                </div>
              </div>

              {/* Scalable Graphics */}
              <div>
                <div className="mb-1.5 font-bold text-slate-200">
                  Graphics Quality (60 FPS Target)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['performance', 'balanced', 'ultra'] as GraphicsPreset[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() =>
                        onUpdateSave({
                          ...saveData,
                          graphics: { ...saveData.graphics, preset: p },
                        })
                      }
                      className={`font-display rounded-lg border py-2 text-xs font-extrabold uppercase tracking-wider ${
                        saveData.graphics.preset === p
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs text-slate-300">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={saveData.graphics.showFps}
                      onChange={(e) =>
                        onUpdateSave({
                          ...saveData,
                          graphics: { ...saveData.graphics, showFps: e.target.checked },
                        })
                      }
                    />
                    Show Live FPS Counter
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={saveData.graphics.cameraShake}
                      onChange={(e) =>
                        onUpdateSave({
                          ...saveData,
                          graphics: { ...saveData.graphics, cameraShake: e.target.checked },
                        })
                      }
                    />
                    Impact Camera Shake
                  </label>
                </div>
              </div>

              {/* Touch Scale & Audio */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">
                    Touch Control Scale ({Math.round(saveData.touchScale * 100)}%)
                  </label>
                  <input
                    type="range"
                    min="0.8"
                    max="1.25"
                    step="0.05"
                    value={saveData.touchScale}
                    onChange={(e) =>
                      onUpdateSave({ ...saveData, touchScale: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">
                    SFX Volume ({Math.round(saveData.audio.masterVolume * 100)}%)
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={saveData.audio.masterVolume}
                    onChange={(e) =>
                      onUpdateSave({
                        ...saveData,
                        audio: { ...saveData.audio, masterVolume: Number(e.target.value) },
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>

              {/* Optional NVIDIA NIM AI */}
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-extrabold text-emerald-300">
                      OPTIONAL NVIDIA NIM TACTICAL AI
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Core combat AI runs 100% offline. Enable only for optional online NIM tactics.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={saveData.nim.enabled}
                    onChange={(e) =>
                      onUpdateSave({
                        ...saveData,
                        nim: { ...saveData.nim, enabled: e.target.checked },
                      })
                    }
                  />
                </div>
                {saveData.nim.enabled && (
                  <div className="mt-2.5 space-y-2 text-xs">
                    <input
                      type="text"
                      placeholder="NIM Endpoint URL"
                      value={saveData.nim.endpointUrl}
                      onChange={(e) =>
                        onUpdateSave({
                          ...saveData,
                          nim: { ...saveData.nim, endpointUrl: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
                    />
                    <input
                      type="password"
                      placeholder="Optional NVIDIA NIM Key (stored locally)"
                      value={saveData.nim.apiKey}
                      onChange={(e) =>
                        onUpdateSave({
                          ...saveData,
                          nim: { ...saveData.nim, apiKey: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                )}
              </div>

              {/* Local Career Save Stats */}
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/75 p-3 text-xs">
                <div>
                  <div className="font-bold text-slate-200 tabular-nums">
                    Career: {saveData.totalWins} Wins / {saveData.totalMatches} Matches ·{' '}
                    {saveData.totalKOs} KOs
                  </div>
                  <div className="text-slate-400 tabular-nums">
                    Best Combo: {saveData.highestCombo}x · Parries: {saveData.totalParries} · Arcade Clears: {saveData.arcadeClears}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onResetSave}
                  className="rounded-lg border border-rose-500/50 px-2.5 py-1.5 font-bold text-rose-300 hover:bg-rose-950"
                >
                  Reset Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Anime Move List & Mechanics Guide Modal */}
      {showGuide && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-[#090d16] p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-sky-400" />
                <h2 className="font-display text-lg font-extrabold tracking-wider">
                  ANIME COMBAT MOVE LIST & GUIDE
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-3">
                <div className="font-display font-extrabold text-cyan-300">
                  PERFECT PARRY (JUST GUARD) · HOLD GUARD &lt; 0.22s
                </div>
                <p className="mt-1 text-slate-300">
                  Tap Guard (L / Guard Button) right before impact to negate 100% damage, restore Guard, gain +20 Meter, and stagger the attacker.
                </p>
              </div>

              <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3">
                <div className="font-display font-extrabold text-amber-300">
                  ANIME AWAKENING OVERDRIVE · BELOW 35% HP
                </div>
                <p className="mt-1 text-slate-300">
                  Automatically ignites golden anime aura below 35% HP: +25 Meter, +18% Attack Damage, and +12% Movement Speed.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div>
                  <div className="font-bold text-amber-300">3-HIT CHAIN</div>
                  <div className="text-slate-300">Light → Light → Light (Knockdown)</div>
                </div>
                <div>
                  <div className="font-bold text-orange-300">BREAKER COMBO</div>
                  <div className="text-slate-300">Light → Light → Heavy</div>
                </div>
                <div>
                  <div className="font-bold text-violet-300">SPECIAL (30 METER)</div>
                  <div className="text-slate-300">U Key / Special Button (Unique CC/Trap)</div>
                </div>
                <div>
                  <div className="font-bold text-rose-300">ULTIMATE (100 METER)</div>
                  <div className="text-slate-300">I Key / Ultimate Cut-In Burst</div>
                </div>
                <div>
                  <div className="font-bold text-emerald-300">FINISHER (0 HP FOE)</div>
                  <div className="text-slate-300">R Key / Finisher Button when foe is groggy</div>
                </div>
                <div>
                  <div className="font-bold text-sky-300">FLIGHT & DEBRIS</div>
                  <div className="text-slate-300">F to Fly (Aerial heroes) · E near rubble to Grab</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
