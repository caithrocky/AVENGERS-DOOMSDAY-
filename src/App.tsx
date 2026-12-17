import { useCallback, useEffect, useRef, useState } from 'react';
import { SoundEngine } from './game/audio/SoundEngine';
import { CombatEngine } from './game/engine/CombatEngine';
import { usePWAInstall } from './game/hooks/usePWAInstall';
import { InputManager } from './game/input/InputManager';
import { TouchControls } from './game/input/TouchControls';
import { loadSaveData, resetSaveData, writeSaveData } from './game/storage/SaveSystem';
import type {
  AIDifficulty,
  ArenaId,
  BattleMode,
  CombatPopupEvent,
  FighterId,
  GameScreen,
  MatchHUDState,
  MatchResultSummary,
  PlayerSaveData,
} from './game/types';
import { CombatHUD } from './game/ui/CombatHUD';
import { MatchModal } from './game/ui/MatchModal';
import { TitleScreen } from './game/ui/TitleScreen';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CombatEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const inputRef = useRef<InputManager | null>(null);

  const [saveData, setSaveData] = useState<PlayerSaveData>(() => loadSaveData());
  const saveRef = useRef(saveData);
  saveRef.current = saveData;

  const [screen, setScreen] = useState<GameScreen>('title');
  const screenRef = useRef(screen);
  screenRef.current = screen;

  const [mode, setMode] = useState<BattleMode>('1v1');
  const [difficulty, setDifficulty] = useState<AIDifficulty>(() => saveData.difficulty);
  const [arenaId, setArenaId] = useState<ArenaId>(() => saveData.lastArena);
  const [p1Team, setP1Team] = useState<FighterId[]>(() => [saveData.lastPlayedFighter]);
  const [p2Team, setP2Team] = useState<FighterId[]>(['doctor_doomsday']);
  const [hud, setHud] = useState<MatchHUDState | null>(null);
  const [portraits, setPortraits] = useState<Partial<Record<FighterId, string>>>({});
  const [popups, setPopups] = useState<CombatPopupEvent[]>([]);
  const [summary, setSummary] = useState<MatchResultSummary | null>(null);
  const [isPortraitTouch, setIsPortraitTouch] = useState(false);
  const [dismissRotatePrompt, setDismissRotatePrompt] = useState(false);

  const { isInstallable, install } = usePWAInstall();

  useEffect(() => {
    const checkOrientation = () => {
      const coarse = window.matchMedia('(pointer: coarse)').matches;
      setIsPortraitTouch(coarse && window.innerHeight > window.innerWidth);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    return () => window.removeEventListener('resize', checkOrientation);
  }, []);

  const requestLandscapeFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      const orient = window.screen.orientation as { lock?: (mode: string) => Promise<void> } | undefined;
      if (orient?.lock) {
        await orient.lock('landscape');
      }
    } catch {
      // Browser/iframe may restrict programmatic orientation lock
    }
  }, []);

  const handleMatchEnd = useCallback((result: MatchResultSummary) => {
    setSummary(result);
    setScreen('gameover');

    const prev = saveRef.current;
    const next: PlayerSaveData = {
      ...prev,
      totalMatches: prev.totalMatches + 1,
      totalWins: prev.totalWins + (result.winner === 'p1' ? 1 : 0),
      totalKOs: prev.totalKOs + result.kos,
      highestCombo: Math.max(prev.highestCombo, result.maxCombo),
      arcadeClears: prev.arcadeClears + (result.winner === 'p1' && result.mode === '3v3' ? 1 : 0),
    };
    setSaveData(next);
    writeSaveData(next);
  }, []);

  // Initialize isolated 3D WebGL engine once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const sound = new SoundEngine();
    sound.configure(saveRef.current.audio.muted, saveRef.current.audio.masterVolume);
    soundRef.current = sound;

    const input = new InputManager();
    inputRef.current = input;

    const engine = new CombatEngine(mount, sound, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onMatchEnd: handleMatchEnd,
      onPortraitsUpdate: (nextPortraits) => setPortraits({ ...nextPortraits }),
      onCombatPopup: (popup) => {
        setPopups((prev) => [...prev.slice(-6), popup]);
        window.setTimeout(() => {
          setPopups((prev) => prev.filter((item) => item.id !== popup.id));
        }, 850);
      },
    });
    engine.setInputProvider(() => input.consumeSnapshot());
    engine.updateSettings(saveRef.current.graphics, saveRef.current.nim);
    setPortraits(engine.getPortraits());
    engineRef.current = engine;

    return () => {
      engine.dispose();
      input.dispose();
      sound.dispose();
      engineRef.current = null;
      inputRef.current = null;
      soundRef.current = null;
    };
  }, [handleMatchEnd]);

  // Sync runtime graphics/audio/NIM settings without recreating WebGL context
  useEffect(() => {
    soundRef.current?.configure(saveData.audio.muted, saveData.audio.masterVolume);
    engineRef.current?.updateSettings(saveData.graphics, saveData.nim);
  }, [saveData]);

  // Update live 3D Title Showcase when roster/arena changes on Title screen
  useEffect(() => {
    if (screen === 'title') {
      engineRef.current?.loadShowcase(arenaId, p1Team[0], p2Team[0]);
    }
  }, [screen, arenaId, p1Team, p2Team]);

  const startBattle = useCallback(() => {
    soundRef.current?.unlock();
    if (window.matchMedia('(pointer: coarse)').matches) {
      void requestLandscapeFullscreen();
    }
    setPopups([]);
    setSummary(null);
    setScreen('playing');
    engineRef.current?.startMatch({
      mode,
      difficulty,
      arenaId,
      p1Team,
      p2Team,
    });
  }, [mode, difficulty, arenaId, p1Team, p2Team, requestLandscapeFullscreen]);

  // Global keyboard shortcuts for Game Shell (Enter/Space on Title, Escape to Pause/Resume)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (screenRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startBattle();
      } else if (e.code === 'Escape') {
        if (screenRef.current === 'playing') {
          engineRef.current?.setPaused(true);
          setScreen('paused');
        } else if (screenRef.current === 'paused') {
          engineRef.current?.setPaused(false);
          setScreen('playing');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startBattle]);

  const handleChangeMode = (nextMode: BattleMode) => {
    setMode(nextMode);
    if (nextMode === '1v1') {
      setP1Team((prev) => [prev[0]]);
      setP2Team((prev) => [prev[0]]);
    } else {
      setP1Team((prev) => {
        const pool: FighterId[] = [
          'iron_vanguard',
          'thunderclad',
          'vibra_sentinel',
          'spider_man',
          'hulk',
          'captain_marvel',
        ];
        const out = [...prev];
        for (const id of pool) {
          if (out.length >= 3) break;
          if (!out.includes(id)) out.push(id);
        }
        return out.slice(0, 3);
      });
      setP2Team((prev) => {
        const pool: FighterId[] = [
          'doctor_doomsday',
          'thanos',
          'loki',
          'venom',
          'magneto',
          'scarlet_mystic',
        ];
        const out = [...prev];
        for (const id of pool) {
          if (out.length >= 3) break;
          if (!out.includes(id)) out.push(id);
        }
        return out.slice(0, 3);
      });
    }
  };

  const handleSelectFighter = (side: 'p1' | 'p2', id: FighterId) => {
    const setter = side === 'p1' ? setP1Team : setP2Team;
    if (mode === '1v1') {
      setter([id]);
      if (side === 'p1') {
        const next = { ...saveData, lastPlayedFighter: id };
        setSaveData(next);
        writeSaveData(next);
      }
    } else {
      setter((prev) => {
        if (prev.includes(id)) {
          return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
        }
        const next = [...prev, id];
        if (next.length > 3) next.shift();
        return next;
      });
    }
  };

  const handleSelectArena = (id: ArenaId) => {
    setArenaId(id);
    const next = { ...saveData, lastArena: id };
    setSaveData(next);
    writeSaveData(next);
  };

  const handleChangeDifficulty = (d: AIDifficulty) => {
    setDifficulty(d);
    const next = { ...saveData, difficulty: d };
    setSaveData(next);
    writeSaveData(next);
  };

  const handleUpdateSave = (next: PlayerSaveData) => {
    setSaveData(next);
    writeSaveData(next);
  };

  const handleResetSave = () => {
    const fresh = resetSaveData();
    setSaveData(fresh);
  };

  const handleToggleMute = () => {
    const next = {
      ...saveData,
      audio: { ...saveData.audio, muted: !saveData.audio.muted },
    };
    handleUpdateSave(next);
  };

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-slate-950 text-white select-none"
      style={{ touchAction: 'none' }}
    >
      {/* Dedicated Isolated WebGL Canvas Container */}
      <div ref={canvasMountRef} className="pointer-events-none fixed inset-0 z-0 h-full w-full" aria-hidden="true" />

      {screen === 'title' && (
        <TitleScreen
          saveData={saveData}
          selectedMode={mode}
          p1Team={p1Team}
          p2Team={p2Team}
          arenaId={arenaId}
          difficulty={difficulty}
          portraits={portraits}
          onChangeMode={handleChangeMode}
          onSelectFighter={handleSelectFighter}
          onSelectArena={handleSelectArena}
          onChangeDifficulty={handleChangeDifficulty}
          onUpdateSave={handleUpdateSave}
          onResetSave={handleResetSave}
          onStartBattle={startBattle}
          isInstallablePwa={isInstallable}
          onInstallPwa={() => void install()}
        />
      )}

      {(screen === 'playing' || screen === 'paused') && hud && (
        <CombatHUD
          hud={hud}
          portraits={portraits}
          popups={popups}
          muted={saveData.audio.muted}
          showFps={saveData.graphics.showFps}
          onToggleMute={handleToggleMute}
          onPause={() => {
            engineRef.current?.setPaused(true);
            setScreen('paused');
          }}
        />
      )}

      {screen === 'playing' && hud && inputRef.current && (
        <TouchControls
          inputManager={inputRef.current}
          mode={mode}
          meter={hud.p1.meter}
          tagCooldown={hud.tagCooldownP1}
          canFly={hud.p1.canFly}
          isFlying={hud.p1.isFlying}
          scale={saveData.touchScale}
          onAnyInteraction={() => soundRef.current?.unlock()}
        />
      )}

      {(screen === 'paused' || screen === 'gameover') && (
        <MatchModal
          mode={screen === 'paused' ? 'paused' : 'gameover'}
          summary={summary}
          portraits={portraits}
          onResume={() => {
            engineRef.current?.setPaused(false);
            setScreen('playing');
          }}
          onRematch={startBattle}
          onQuitToTitle={() => {
            setPopups([]);
            setSummary(null);
            setScreen('title');
          }}
        />
      )}

      {isPortraitTouch && !dismissRotatePrompt && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/95 p-6 text-center">
          <div className="max-w-xs rounded-2xl border border-amber-400/50 bg-slate-900 p-5 shadow-2xl">
            <div className="text-xs font-black tracking-widest text-amber-400">
              LANDSCAPE MODE RECOMMENDED
            </div>
            <p className="mt-2 text-sm text-slate-200">
              Rotate your Android device horizontally for the full widescreen Shadow Fight Arena combat view.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void requestLandscapeFullscreen()}
                className="rounded-xl bg-amber-500 py-2.5 text-xs font-black text-slate-950"
              >
                ENTER LANDSCAPE FULLSCREEN
              </button>
              <button
                type="button"
                onClick={() => setDismissRotatePrompt(true)}
                className="rounded-xl border border-slate-700 py-2 text-xs font-bold text-slate-400"
              >
                Continue Anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
