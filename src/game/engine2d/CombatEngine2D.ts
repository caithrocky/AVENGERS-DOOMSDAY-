import { SoundEngine } from '../audio/SoundEngine';
import { generateNimRivalryLine, pickContextualDialogue, type DialogueBeat } from '../dialogue';
import { AIController } from '../engine/AIController';
import { ARENAS, FIGHTER_LIST, FIGHTERS, getMatchupAdvantage } from '../roster';
import type {
  AnimeCutInEvent,
  AnimeSkinVariant,
  ArenaId,
  ArmorZone,
  AttackId,
  BattleMode,
  CombatPopupEvent,
  CombatPopupKind,
  CombatState,
  FighterId,
  FighterSpec,
  GraphicsSettings,
  GroundPickupKind,
  InputSnapshot,
  MatchConfig,
  MatchHUDState,
  MatchResultSummary,
  NimSettings,
} from '../types';
import { AnimeArenaRenderer } from './AnimeArenaRenderer';
import { drawAnimeFighter, generateAnime2DPortrait } from './AnimeFighterDrawer';
import { preloadHdSprites } from './AnimeSpriteEngine';
import { AnimeVFX, type Projectile2D } from './AnimeVFX';

interface Fighter2D {
  side: 'p1' | 'p2';
  spec: FighterSpec;
  skin: AnimeSkinVariant;
  hp: number;
  guard: number;
  meter: number;
  alive: boolean;
  isFlying: boolean;
  awakened: boolean;
  blockStartTime: number;
  idleTime: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  state: CombatState;
  stateTimer: number;
  invulnTimer: number;
  stunTimer: number;
  hitFlash: number;
  restraintKind: 'web' | 'symbiote' | 'mystic' | 'lightning' | null;
  bleedTimer: number;
  bleedDripTimer: number;
  heldPickup: GroundPickupKind | null;
  zoneArmor: Record<ArmorZone, number>;
  zoneWounded: Record<ArmorZone, boolean>;
  comboCount: number;
  comboResetTimer: number;
  activeAttack: AttackId | null;
  attackElapsed: number;
  attackDuration: number;
  attackHitConfirmed: boolean;
  projectileFired: boolean;
  bufferedAttack: AttackId | null;
  squashX: number;
  squashY: number;
}

export interface CombatEngineCallbacks {
  onHudUpdate: (hud: MatchHUDState) => void;
  onMatchEnd: (summary: MatchResultSummary) => void;
  onCombatPopup?: (popup: CombatPopupEvent) => void;
  onPortraitsUpdate?: (portraits: Partial<Record<FighterId, string>>) => void;
}

const GRAVITY = 28;
const ARENA_MIN_X = -8.3;
const ARENA_MAX_X = 8.3;

export class CombatEngine2D {
  private readonly container: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sound: SoundEngine;
  private readonly ai = new AIController();
  private readonly callbacks: CombatEngineCallbacks;
  private readonly arenaRenderer = new AnimeArenaRenderer();
  private readonly vfx = new AnimeVFX();
  private readonly portraits: Record<FighterId, string> = {} as Record<FighterId, string>;

  private resizeObserver: ResizeObserver | null = null;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;

  private p1Team: Fighter2D[] = [];
  private p2Team: Fighter2D[] = [];
  private p1ActiveIdx = 0;
  private p2ActiveIdx = 0;
  private tagCooldownP1 = 0;
  private tagCooldownP2 = 0;

  private arenaId: ArenaId = 'citadel';
  private mode: BattleMode = '1v1';
  private matchConfig: MatchConfig = {
    mode: '1v1',
    difficulty: 'heroic',
    arenaId: 'citadel',
    p1Team: ['iron_vanguard'],
    p2Team: ['doctor_doomsday'],
  };
  private graphics: GraphicsSettings = {
    preset: 'balanced',
    showFps: false,
    cameraShake: true,
  };
  private nimSettings: NimSettings = {
    enabled: false,
    endpointUrl: 'https://integrate.api.nvidia.com/v1/chat/completions',
    apiKey: '',
    model: 'meta/llama-3.1-8b-instruct',
  };

  private showcaseMode = true;
  private paused = false;
  private round = 1;
  private p1Wins = 0;
  private p2Wins = 0;
  private roundTimer = 99;
  private roundPhase:
    | 'intro'
    | 'fight'
    | 'finish_him'
    | 'finisher_anim'
    | 'ko_wait'
    | 'exit_anim'
    | 'match_over' = 'intro';
  private phaseTimer = 1.2;
  private finisherWinnerSide: 'p1' | 'p2' | null = null;
  private finisherStep = 0;
  private exitWinnerSide: 'p1' | 'p2' = 'p1';
  private exitEffectsFired = false;
  private clashDialogueSpoken = false;
  private bannerText: string | null = null;
  private bannerClearTimer: number | null = null;
  private dialogueLine: { speaker: string; text: string; side: 'p1' | 'p2' } | null = null;
  private dialogueClearTimer: number | null = null;
  private dialogueSeq = 0;
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private shakeIntensity = 0;
  private impactFlashTimer = 0;
  private cutInEvent: AnimeCutInEvent | null = null;
  private cutInTimer = 0;
  private cutInSeq = 1;
  private popupSeq = 1;

  private maxComboP1 = 0;
  private kosByP1 = 0;
  private parriesByP1 = 0;
  private damageByP1 = 0;

  private camX = 0;
  private camZoom = 1;

  private inputProvider: () => InputSnapshot = () => ({
    moveX: 0,
    moveZ: 0,
    jumpHeld: false,
    flyHeld: false,
    flyTogglePressed: false,
    blockHeld: false,
    lightPressed: false,
    heavyPressed: false,
    dodgePressed: false,
    specialPressed: false,
    ultimatePressed: false,
    tagPressed: false,
    pickupPressed: false,
    finisherPressed: false,
  });

  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private elapsedTotal = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastHudSig = '';

  constructor(
    container: HTMLElement,
    sound: SoundEngine,
    callbacks: CombatEngineCallbacks,
  ) {
    this.container = container;
    this.sound = sound;
    this.callbacks = callbacks;

    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('2D Canvas context unavailable on this device.');
    }
    this.ctx = ctx;

    container.innerHTML = '';
    container.appendChild(this.canvas);

    preloadHdSprites();
    // Pre-generate crisp matching 2D anime portraits for all 20 heroes instantly (<10ms)
    for (const spec of FIGHTER_LIST) {
      this.portraits[spec.id] = generateAnime2DPortrait(spec, 'classic');
    }

    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }

    this.loadShowcase('citadel', 'iron_vanguard', 'doctor_doomsday', 'classic', 'classic');
    this.lastTimestamp = performance.now();
    this.startLoop();
  }

  public getPortraits(): Record<FighterId, string> {
    return { ...this.portraits };
  }

  public setInputProvider(provider: () => InputSnapshot): void {
    this.inputProvider = provider;
  }

  public updateSettings(graphics: GraphicsSettings, nim: NimSettings): void {
    this.graphics = { ...graphics };
    this.nimSettings = { ...nim };
    const mult =
      graphics.preset === 'performance' ? 0.55 : graphics.preset === 'ultra' ? 1.3 : 0.95;
    this.vfx.setDensity(mult);
    this.handleResize();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth || 1280);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight || 720);
    const rawDpr = window.devicePixelRatio || 1;
    const maxDpr = this.graphics.preset === 'performance' ? 1.0 : this.graphics.preset === 'balanced' ? 1.25 : 1.5;
    this.dpr = Math.min(rawDpr, maxDpr);
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  };

  private initZoneArmor(spec: FighterSpec): Record<ArmorZone, number> {
    const val = (p: FighterSpec['armorZones'][ArmorZone]) =>
      p === 'metal_armor' ? 100 : p === 'suit' ? 65 : 0;
    return {
      head: val(spec.armorZones.head),
      chest: val(spec.armorZones.chest),
      limbs: val(spec.armorZones.limbs),
    };
  }

  private createFighter(
    side: 'p1' | 'p2',
    id: FighterId,
    x: number,
    facing: number,
    skin: AnimeSkinVariant = 'classic',
  ): Fighter2D {
    const spec = FIGHTERS[id];
    return {
      side,
      spec,
      skin,
      hp: spec.maxHp,
      guard: spec.maxGuard,
      meter: 25,
      alive: true,
      isFlying: false,
      awakened: false,
      blockStartTime: -10,
      idleTime: 0,
      x,
      y: 0,
      vx: 0,
      vy: 0,
      facing,
      state: 'idle',
      stateTimer: 0,
      invulnTimer: 0,
      stunTimer: 0,
      hitFlash: 0,
      restraintKind: null,
      bleedTimer: 0,
      bleedDripTimer: 0,
      heldPickup: null,
      zoneArmor: this.initZoneArmor(spec),
      zoneWounded: { head: false, chest: false, limbs: false },
      comboCount: 0,
      comboResetTimer: 0,
      activeAttack: null,
      attackElapsed: 0,
      attackDuration: 0.3,
      attackHitConfirmed: false,
      projectileFired: false,
      bufferedAttack: null,
      squashX: 1,
      squashY: 1,
    };
  }

  public loadShowcase(
    arenaId: ArenaId,
    p1Id: FighterId,
    p2Id: FighterId,
    p1Skin: AnimeSkinVariant = 'classic',
    p2Skin: AnimeSkinVariant = 'classic',
  ): void {
    this.clearBannerTimer();
    this.clearDialogueTimer();
    this.dialogueLine = null;
    this.showcaseMode = true;
    this.paused = false;
    this.arenaId = arenaId;
    this.arenaRenderer.resetProps();
    this.vfx.clearMatchPersistent();
    this.p1Team = [this.createFighter('p1', p1Id, -2.25, 1, p1Skin)];
    this.p2Team = [this.createFighter('p2', p2Id, 2.25, -1, p2Skin)];
    this.p1ActiveIdx = 0;
    this.p2ActiveIdx = 0;
    this.camX = 0;
    this.camZoom = 1;
    this.bannerText = null;
    this.cutInEvent = null;

    // Refresh portraits cleanly for selected P1/P2 skins (keeping other heroes in classic)
    for (const spec of FIGHTER_LIST) {
      const skin = spec.id === p1Id ? p1Skin : spec.id === p2Id ? p2Skin : 'classic';
      this.portraits[spec.id] = generateAnime2DPortrait(spec, skin);
    }
    this.callbacks.onPortraitsUpdate?.({ ...this.portraits });
  }

  public startMatch(config: MatchConfig): void {
    this.clearBannerTimer();
    this.clearDialogueTimer();
    this.dialogueLine = null;
    this.showcaseMode = false;
    this.paused = false;
    this.slowMoTimer = 0;
    this.impactFlashTimer = 0;
    this.cutInEvent = null;
    this.cutInTimer = 0;
    this.lastHudSig = '';
    this.arenaId = config.arenaId;
    this.mode = config.mode;
    this.matchConfig = {
      ...config,
      p1Team: [...config.p1Team],
      p2Team: [...config.p2Team],
    };
    this.round = 1;
    this.p1Wins = 0;
    this.p2Wins = 0;
    this.maxComboP1 = 0;
    this.kosByP1 = 0;
    this.parriesByP1 = 0;
    this.damageByP1 = 0;
    this.clashDialogueSpoken = false;
    this.ai.reset();
    this.arenaRenderer.resetProps();
    this.vfx.clearMatchPersistent();

    const p1Skin = config.p1Skin ?? 'classic';
    const p2Skin = config.p2Skin ?? 'classic';
    this.p1Team = config.p1Team.map((id) => this.createFighter('p1', id, -3.5, 1, p1Skin));
    this.p2Team = config.p2Team.map((id) => this.createFighter('p2', id, 3.5, -1, p2Skin));
    this.p1ActiveIdx = 0;
    this.p2ActiveIdx = 0;

    this.beginRound();
    this.emitHud(null, true);
  }

  private beginRound(): void {
    this.clearBannerTimer();
    this.roundTimer = 99;
    this.roundPhase = 'intro';
    this.finisherWinnerSide = null;
    this.finisherStep = 0;
    this.exitEffectsFired = false;
    this.slowMoTimer = 0;
    this.vfx.clearProjectiles();
    this.tagCooldownP1 = 0;
    this.tagCooldownP2 = 0;

    const p1 = this.p1Team[this.p1ActiveIdx];
    const p2 = this.p2Team[this.p2ActiveIdx];
    this.resetForRound(p1, -3.5, 1, this.mode === '1v1');
    this.resetForRound(p2, 3.5, -1, this.mode === '1v1');

    if (this.mode === 'training') {
      p1.meter = 100;
      p2.meter = 100;
      this.phaseTimer = 0.7;
      this.bannerText = 'TRAINING DOJO — FIGHT!';
    } else if (this.round === 1) {
      this.phaseTimer = 2.05;
      p1.state = 'entrance';
      p2.state = 'entrance';
      p1.y = p1.spec.canFly ? 2.4 : 0;
      p2.y = p2.spec.canFly ? 2.4 : 0;
      this.bannerText = `${p1.spec.name} VS ${p2.spec.name}`;
      this.setContextualDialogue(p1, p2, 'intro', 2000);
      this.sound.playEntrance(p1.spec.entranceStyle);
      this.vfx.spawnShockwave(p1.x, 0.1, p1.spec.palette.emissive, 2.8, true);
      this.vfx.spawnShockwave(p2.x, 0.1, p2.spec.palette.emissive, 2.8, true);
      if (p1.spec.id === 'doctor_strange' || p1.spec.id === 'loki' || p1.spec.id === 'thanos') {
        this.vfx.spawnPortal(p1.x, 1.2, p1.spec.palette.emissive);
      }
      if (p2.spec.id === 'doctor_doomsday' || p2.spec.id === 'doctor_strange' || p2.spec.id === 'thanos') {
        this.vfx.spawnLightning(p2.x, p2.spec.palette.emissive);
      }
    } else {
      this.phaseTimer = 1.05;
      this.bannerText = `ROUND ${this.round}`;
    }
  }

  private resetForRound(f: Fighter2D, x: number, facing: number, fullHeal: boolean): void {
    if (fullHeal) {
      f.hp = f.spec.maxHp;
      f.guard = f.spec.maxGuard;
      f.alive = true;
      f.awakened = false;
      f.bleedTimer = 0;
      f.heldPickup = null;
      f.zoneArmor = this.initZoneArmor(f.spec);
      f.zoneWounded = { head: false, chest: false, limbs: false };
    }
    f.x = x;
    f.y = 0;
    f.vx = 0;
    f.vy = 0;
    f.facing = facing;
    f.isFlying = false;
    f.state = 'idle';
    f.stateTimer = 0;
    f.invulnTimer = 0;
    f.stunTimer = 0;
    f.hitFlash = 0;
    f.restraintKind = null;
    f.activeAttack = null;
    f.attackElapsed = 0;
    f.attackHitConfirmed = false;
    f.projectileFired = false;
    f.bufferedAttack = null;
    f.comboCount = 0;
    f.comboResetTimer = 0;
  }

  private clearBannerTimer(): void {
    if (this.bannerClearTimer !== null) {
      window.clearTimeout(this.bannerClearTimer);
      this.bannerClearTimer = null;
    }
  }

  private clearDialogueTimer(): void {
    if (this.dialogueClearTimer !== null) {
      window.clearTimeout(this.dialogueClearTimer);
      this.dialogueClearTimer = null;
    }
  }

  private setTemporaryBanner(text: string, ms = 1100): void {
    this.clearBannerTimer();
    this.bannerText = text;
    this.bannerClearTimer = window.setTimeout(() => {
      this.bannerClearTimer = null;
      if (this.bannerText === text) {
        this.bannerText = null;
        this.emitHud(null, true);
      }
    }, ms);
  }

  private setContextualDialogue(
    speaker: Fighter2D,
    opponent: Fighter2D,
    beat: DialogueBeat,
    holdMs = 2800,
  ): void {
    this.clearDialogueTimer();
    const seq = ++this.dialogueSeq;
    const fallback = pickContextualDialogue(speaker.spec, opponent.spec, beat);
    this.dialogueLine = { speaker: speaker.spec.name, text: fallback, side: speaker.side };

    if (this.nimSettings.enabled && this.nimSettings.apiKey.trim().length > 0) {
      void generateNimRivalryLine(speaker.spec, opponent.spec, beat, this.nimSettings).then(
        (aiLine) => {
          if (aiLine && !this.disposed && this.dialogueSeq === seq && this.dialogueLine) {
            this.dialogueLine = { ...this.dialogueLine, text: aiLine };
            this.emitHud(null, true);
          }
        },
      );
    }

    this.dialogueClearTimer = window.setTimeout(() => {
      this.dialogueClearTimer = null;
      if (this.dialogueSeq === seq) {
        this.dialogueLine = null;
      }
    }, holdMs);
  }

  private triggerCutIn(attacker: Fighter2D, moveName: string, color: string): void {
    this.cutInEvent = {
      id: ++this.cutInSeq,
      speaker: attacker.spec.name,
      title: attacker.spec.title,
      moveName,
      portraitId: attacker.spec.id,
      color,
      side: attacker.side,
    };
    this.cutInTimer = 1.05;
    this.impactFlashTimer = 0.14;
    this.arenaRenderer.triggerFlash(color, 0.72);
  }

  private emitPopup(
    worldX: number,
    worldY: number,
    text: string,
    kind: CombatPopupKind,
    side: 'p1' | 'p2',
    subText?: string,
  ): void {
    const { xPct, yPct } = this.worldToScreenPct(worldX, worldY);
    this.callbacks.onCombatPopup?.({
      id: ++this.popupSeq,
      text,
      subText,
      xPct,
      yPct,
      kind,
      side,
    });
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.disposed) return;
      const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
      this.lastTimestamp = now;
      const dt = Math.min(rawDt, 0.05);

      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      if (!this.paused) {
        this.stepSimulation(dt);
      }
      this.renderFrame();

      this.frameId = requestAnimationFrame(tick);
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private stepSimulation(rawDt: number): void {
    if (this.impactFlashTimer > 0) this.impactFlashTimer = Math.max(0, this.impactFlashTimer - rawDt);
    if (this.cutInTimer > 0) {
      this.cutInTimer = Math.max(0, this.cutInTimer - rawDt);
      if (this.cutInTimer <= 0) this.cutInEvent = null;
    }

    let dt = rawDt;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
      dt = rawDt * 0.28;
    }

    this.elapsedTotal += dt;
    this.arenaRenderer.update(dt);

    if (this.showcaseMode) {
      const p1 = this.p1Team[0];
      const p2 = this.p2Team[0];
      if (p1 && p2) {
        p1.y = p1.spec.canFly ? 0.55 + Math.sin(this.elapsedTotal * 2.4) * 0.16 : 0;
        p2.y = p2.spec.canFly ? 0.55 + Math.sin(this.elapsedTotal * 2.4 + 1.5) * 0.16 : 0;
        p1.state = 'idle';
        p2.state = 'idle';
      }
      this.vfx.update(dt);
      this.camX = Math.sin(this.elapsedTotal * 0.35) * 0.65;
      this.camZoom = 1.0;
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      this.vfx.update(rawDt * 0.22);
      this.emitHud();
      return;
    }

    const p1 = this.p1Team[this.p1ActiveIdx];
    const p2 = this.p2Team[this.p2ActiveIdx];
    if (!p1 || !p2) return;

    this.tagCooldownP1 = Math.max(0, this.tagCooldownP1 - dt);
    this.tagCooldownP2 = Math.max(0, this.tagCooldownP2 - dt);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - rawDt * 2.6);

    if (this.roundPhase === 'intro') {
      this.phaseTimer -= rawDt;
      p1.y = Math.max(0, p1.y - 3.6 * rawDt);
      p2.y = Math.max(0, p2.y - 3.6 * rawDt);
      if (this.phaseTimer <= 0) {
        p1.y = 0;
        p2.y = 0;
        p1.state = 'idle';
        p2.state = 'idle';
        this.roundPhase = 'fight';
        this.setTemporaryBanner('FIGHT!', 850);
      }
    } else if (this.roundPhase === 'fight') {
      if (this.mode === 'training') {
        this.roundTimer = 99;
        for (const f of [p1, p2]) {
          if (f.idleTime > 2.0 && f.hp < f.spec.maxHp) {
            f.hp = Math.min(f.spec.maxHp, f.hp + 260 * dt);
          }
          f.meter = Math.min(100, f.meter + 14 * dt);
        }
      } else {
        this.roundTimer = Math.max(0, this.roundTimer - dt);
      }

      if (this.mode === '3v3') {
        this.regenBench(this.p1Team, this.p1ActiveIdx, dt);
        this.regenBench(this.p2Team, this.p2ActiveIdx, dt);
      }

      const p1Input = this.inputProvider();
      const nearestProj = this.vfx.getNearestIncomingDist('p2', p2.x);
      const p2Pickup = this.arenaRenderer.findNearestPickup(p2.x, 1.65)?.kind ?? null;
      const p2Input = this.ai.computeInput(
        dt,
        this.matchConfig.difficulty,
        {
          distance: Math.abs(p1.x - p2.x),
          dx: p1.x - p2.x,
          dz: 0,
          selfHpRatio: p2.hp / p2.spec.maxHp,
          selfGuardRatio: p2.guard / p2.spec.maxGuard,
          selfMeter: p2.meter,
          selfState: p2.state,
          selfCanFly: p2.spec.canFly,
          selfIsFlying: p2.isFlying,
          selfY: p2.y,
          opponentY: p1.y,
          opponentIsFlying: p1.isFlying,
          opponentState: p1.state,
          opponentAttacking:
            p1.state === 'attack_startup' || p1.state === 'attack_active',
          incomingProjectileDist: nearestProj,
          canTag: this.p2Team.some((m, i) => i !== this.p2ActiveIdx && m.alive),
          tagCooldown: this.tagCooldownP2,
          is3v3: this.mode === '3v3',
          weaponStyle: p2.spec.weapon,
          nearbyPickup: p2Pickup,
          hasHeldPickup: Boolean(p2.heldPickup),
          finishWindowActive: false,
          aiCanFinish: false,
        },
        this.nimSettings,
      );

      this.updateFighter(p1, p2, p1Input, dt);
      this.updateFighter(p2, p1, p2Input, dt);
      this.separateFighters(p1, p2);
      this.updateProjectiles(p1, p2, dt);

      if (!this.clashDialogueSpoken && Math.min(p1.hp / p1.spec.maxHp, p2.hp / p2.spec.maxHp) < 0.58) {
        this.clashDialogueSpoken = true;
        this.setContextualDialogue(p2, p1, 'clash', 2600);
      }

      this.checkRoundOutcome(p1, p2);
    } else if (this.roundPhase === 'finish_him') {
      this.phaseTimer -= rawDt;
      const winnerSide = this.finisherWinnerSide ?? 'p1';
      const winner = winnerSide === 'p1' ? p1 : p2;
      const loser = winnerSide === 'p1' ? p2 : p1;
      loser.state = 'groggy';
      loser.vx = 0;
      loser.y = Math.max(0, loser.y - 8 * rawDt);

      const p1In = this.inputProvider();
      const trigger =
        winnerSide === 'p1'
          ? p1In.finisherPressed
          : this.phaseTimer < 2.9 && this.matchConfig.difficulty !== 'beginner';

      if (trigger) {
        this.roundPhase = 'finisher_anim';
        this.phaseTimer = 1.9;
        this.finisherStep = 0;
        winner.state = 'finisher';
        winner.facing = loser.x >= winner.x ? 1 : -1;
        this.triggerCutIn(winner, winner.spec.finisherName, winner.spec.palette.emissive);
        this.setContextualDialogue(winner, loser, 'finisher', 2600);
        this.sound.playEnergyBlast(true, winner.spec.weapon);
      } else if (this.phaseTimer <= 0) {
        this.completeKO(winner, loser);
      }
    } else if (this.roundPhase === 'finisher_anim') {
      this.phaseTimer -= rawDt;
      const winner = (this.finisherWinnerSide ?? 'p1') === 'p1' ? p1 : p2;
      const loser = winner === p1 ? p2 : p1;

      if (this.finisherStep === 0 && this.phaseTimer < 1.3) {
        this.finisherStep = 1;
        winner.x = loser.x - winner.facing * 1.6;
        this.vfx.spawnSlashArc(loser.x, loser.y + 1.1, winner.facing, winner.spec.palette.emissive, 2.2, -0.3);
        this.vfx.spawnShockwave(loser.x, loser.y + 1.0, winner.spec.palette.emissive, 4.4, false);
        this.vfx.spawnLightning(loser.x, winner.spec.palette.emissive);
        this.vfx.spawnBloodSpray(loser.x, loser.y + 1.0, winner.facing, 18);
        this.shakeIntensity = 0.72;
        this.impactFlashTimer = 0.18;
        this.slowMoTimer = 0.45;
        this.emitPopup(loser.x, loser.y + 2.0, 'FATAL FINISH!', 'finisher', winner.side, '終撃');
        this.sound.playKO();
      }

      if (this.phaseTimer <= 0) {
        this.completeKO(winner, loser);
      }
    } else if (this.roundPhase === 'ko_wait') {
      this.phaseTimer -= rawDt;
      if (this.phaseTimer <= 0) {
        const matchOver =
          this.mode === '3v3'
            ? this.p1Team.every((m) => !m.alive) || this.p2Team.every((m) => !m.alive)
            : this.p1Wins >= 2 || this.p2Wins >= 2;

        if (matchOver) {
          this.exitWinnerSide = this.p1Wins > this.p2Wins ? 'p1' : 'p2';
          const winner = this.exitWinnerSide === 'p1' ? p1 : p2;
          const loser = winner === p1 ? p2 : p1;
          this.roundPhase = 'exit_anim';
          this.phaseTimer = 2.0;
          this.exitEffectsFired = false;
          winner.state = 'victory';
          this.setContextualDialogue(winner, loser, 'exit', 2400);
          this.bannerText = `${winner.spec.name} WINS!`;
        } else {
          this.round++;
          this.beginRound();
        }
      }
    } else if (this.roundPhase === 'exit_anim') {
      this.phaseTimer -= rawDt;
      const winner = this.exitWinnerSide === 'p1' ? p1 : p2;
      if (!this.exitEffectsFired && this.phaseTimer < 1.35) {
        this.exitEffectsFired = true;
        this.vfx.spawnShockwave(winner.x, winner.y + 1.0, winner.spec.palette.emissive, 3.6, false);
        this.vfx.spawnImpactBurst(winner.x, winner.y + 1.2, winner.spec.palette.emissive, 18, 9, 0.5);
        if (winner.spec.id === 'thunderclad') {
          this.vfx.spawnLightning(winner.x, winner.spec.palette.emissive);
        }
      }
      if (this.phaseTimer <= 0) {
        this.roundPhase = 'match_over';
        const finalWinner: 'p1' | 'p2' | 'draw' =
          this.p1Wins > this.p2Wins ? 'p1' : this.p2Wins > this.p1Wins ? 'p2' : 'draw';
        const winnerFighterId = finalWinner === 'p2' ? p2.spec.id : p1.spec.id;
        const p1HpRatio =
          this.p1Team.reduce((s, m) => s + Math.max(0, m.hp), 0) /
          Math.max(1, this.p1Team.reduce((s, m) => s + m.spec.maxHp, 0));
        const score =
          (finalWinner === 'p1' ? 50 : 10) +
          Math.round(p1HpRatio * 25) +
          Math.min(15, this.maxComboP1 * 2) +
          Math.min(10, this.parriesByP1 * 5);
        const grade: MatchResultSummary['grade'] =
          score >= 86 ? 'S+' : score >= 72 ? 'S' : score >= 54 ? 'A' : 'B';
        this.emitHud(finalWinner, true);
        this.callbacks.onMatchEnd({
          winner: finalWinner,
          mode: this.mode,
          maxCombo: this.maxComboP1,
          kos: this.kosByP1,
          parries: this.parriesByP1,
          grade,
          damageDealt: Math.round(this.damageByP1),
          timeRemaining: Math.round(this.roundTimer),
          winnerFighterId,
          arcadeStage: this.matchConfig.arcadeStage,
          arcadeTotalStages: this.matchConfig.arcadeTotalStages,
        });
      }
    }

    this.vfx.update(dt);

    // Smooth camera framing both fighters dynamically
    const midX = (p1.x + p2.x) * 0.5;
    const dist = Math.abs(p1.x - p2.x);
    const targetZoom = Math.max(0.84, Math.min(1.16, 1.24 - dist * 0.036));
    this.camX += (midX - this.camX) * Math.min(1, rawDt * 8);
    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, rawDt * 6);

    this.emitHud();
  }

  private regenBench(team: Fighter2D[], activeIdx: number, dt: number): void {
    for (let i = 0; i < team.length; i++) {
      if (i === activeIdx || !team[i].alive) continue;
      const cap = team[i].spec.maxHp * 0.78;
      if (team[i].hp < cap) team[i].hp = Math.min(cap, team[i].hp + 18 * dt);
    }
  }

  private completeKO(winner: Fighter2D, loser: Fighter2D): void {
    loser.alive = false;
    loser.state = 'ko';
    loser.y = 0;
    this.sound.playKO();
    this.shakeIntensity = 0.55;
    this.slowMoTimer = 0.4;

    if (winner.side === 'p1') {
      this.kosByP1++;
      this.p1Wins++;
    } else {
      this.p2Wins++;
    }

    if (this.mode === '3v3') {
      const team = loser.side === 'p1' ? this.p1Team : this.p2Team;
      const nextIdx = team.findIndex((m) => m.alive);
      if (nextIdx !== -1) {
        if (loser.side === 'p1') this.p1ActiveIdx = nextIdx;
        else this.p2ActiveIdx = nextIdx;
        const incoming = team[nextIdx];
        incoming.x = loser.side === 'p1' ? -5.8 : 5.8;
        incoming.y = 0;
        incoming.facing = winner.x >= incoming.x ? 1 : -1;
        incoming.state = 'idle';
        this.vfx.spawnShockwave(incoming.x, 1.0, incoming.spec.palette.emissive, 2.5, false);
        this.setTemporaryBanner(`${incoming.spec.name} TAGS IN!`, 1100);
        this.roundPhase = 'fight';
        return;
      }
    }

    this.roundPhase = 'ko_wait';
    this.phaseTimer = 1.15;
    this.bannerText = 'K.O.!';
  }

  private checkRoundOutcome(p1: Fighter2D, p2: Fighter2D): void {
    if (this.mode === 'training') {
      if (p2.hp <= 1) p2.hp = p2.spec.maxHp;
      if (p1.hp <= 1) p1.hp = p1.spec.maxHp;
      return;
    }

    if (p2.hp <= 0 || p1.hp <= 0) {
      const winner = p2.hp <= 0 ? p1 : p2;
      const loser = winner === p1 ? p2 : p1;
      loser.hp = 0;
      if (this.mode === '3v3') {
        const team = loser.side === 'p1' ? this.p1Team : this.p2Team;
        if (team.filter((m) => m.alive).length > 1) {
          this.completeKO(winner, loser);
          return;
        }
      }
      this.finisherWinnerSide = winner.side;
      this.roundPhase = 'finish_him';
      this.phaseTimer = 3.8;
      this.bannerText = 'FINISH HIM!';
      this.slowMoTimer = 0.28;
      this.emitHud(null, true);
    } else if (this.roundTimer <= 0) {
      const winner = p1.hp >= p2.hp ? p1 : p2;
      const loser = winner === p1 ? p2 : p1;
      this.completeKO(winner, loser);
    }
  }

  private updateFighter(f: Fighter2D, opp: Fighter2D, input: InputSnapshot, dt: number): void {
    f.hitFlash = Math.max(0, f.hitFlash - dt * 6);
    f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    f.idleTime += dt;

    // Awakening power-up when HP < 35%
    if (!f.awakened && f.hp > 0 && f.hp / f.spec.maxHp < 0.35) {
      f.awakened = true;
      f.meter = Math.min(100, f.meter + 25);
      this.vfx.spawnShockwave(f.x, f.y + 1.0, '#facc15', 3.4, false);
      this.emitPopup(f.x, f.y + 2.2, 'AWAKENED!', 'awaken', f.side, '覚醒');
      this.sound.playEnergyBlast(false, f.spec.weapon);
    }
    if (f.awakened && Math.random() < dt * 10) {
      this.vfx.spawnKiAuraMote(f.x, f.y, '#facc15');
    }

    // Bleed drip tick
    if (f.bleedTimer > 0) {
      f.bleedTimer -= dt;
      f.bleedDripTimer -= dt;
      if (f.bleedDripTimer <= 0) {
        f.bleedDripTimer = 0.45;
        this.vfx.spawnBloodSpray(f.x, f.y + 0.9, f.facing, 2);
        if (f.hp > 10) f.hp = Math.max(10, f.hp - 4);
      }
    }

    // Combo decay
    if (f.comboResetTimer > 0) {
      f.comboResetTimer -= dt;
      if (f.comboResetTimer <= 0) f.comboCount = 0;
    }

    // Guard regeneration
    if (f.state !== 'block' && f.state !== 'blockstun' && f.guard < f.spec.maxGuard) {
      f.guard = Math.min(f.spec.maxGuard, f.guard + 16 * dt);
    }

    // Tag switch in 3v3
    if (
      this.mode === '3v3' &&
      input.tagPressed &&
      (f.side === 'p1' ? this.tagCooldownP1 <= 0 : this.tagCooldownP2 <= 0) &&
      (f.state === 'idle' || f.state === 'move')
    ) {
      const team = f.side === 'p1' ? this.p1Team : this.p2Team;
      const curIdx = f.side === 'p1' ? this.p1ActiveIdx : this.p2ActiveIdx;
      const nextIdx = team.findIndex((m, idx) => idx !== curIdx && m.alive);
      if (nextIdx !== -1) {
        const nextF = team[nextIdx];
        nextF.x = f.x;
        nextF.y = f.y;
        nextF.facing = f.facing;
        nextF.state = 'idle';
        if (f.side === 'p1') {
          this.p1ActiveIdx = nextIdx;
          this.tagCooldownP1 = 4.5;
        } else {
          this.p2ActiveIdx = nextIdx;
          this.tagCooldownP2 = 4.5;
        }
        this.vfx.spawnShockwave(nextF.x, nextF.y + 1.0, nextF.spec.palette.emissive, 2.2, false);
        this.setTemporaryBanner(`${nextF.spec.name} IN!`, 800);
        return;
      }
    }

    // Stun / hitstun / restraint countdown
    if (
      f.state === 'hitstun' ||
      f.state === 'blockstun' ||
      f.state === 'guard_break' ||
      f.state === 'stunned' ||
      f.state === 'knockdown'
    ) {
      f.stateTimer -= dt;
      f.vx *= Math.pow(0.08, dt);
      if (f.stateTimer <= 0) {
        f.state = f.isFlying ? 'jump' : 'idle';
        f.restraintKind = null;
      }
      this.applyPhysics(f, dt);
      return;
    }

    // Dodge motion
    if (f.state === 'dodge') {
      f.stateTimer -= dt;
      if (Math.random() < 0.45) {
        this.vfx.spawnAfterImage(f.x, f.y, f.facing, f.spec.palette.emissive, f.spec.scale);
      }
      if (f.stateTimer <= 0) {
        f.state = f.isFlying ? 'jump' : 'idle';
        f.vx *= 0.25;
      }
      this.applyPhysics(f, dt);
      return;
    }

    // Active attack progression
    if (
      f.state === 'attack_startup' ||
      f.state === 'attack_active' ||
      f.state === 'attack_recovery'
    ) {
      const atkId = f.activeAttack ?? 'light_1';
      const move = f.spec.moves[atkId];
      f.attackElapsed += dt;

      // Buffer next combo input
      if (input.lightPressed && move.canChainTo?.some((c) => c.startsWith('light') || c === 'combo_finisher')) {
        if (atkId === 'light_1') f.bufferedAttack = 'light_2';
        else if (atkId === 'light_2') f.bufferedAttack = 'light_3';
      } else if (input.heavyPressed && move.canChainTo?.includes('heavy')) {
        f.bufferedAttack = 'heavy';
      } else if (input.specialPressed && move.canChainTo?.includes('special') && f.meter >= 30) {
        f.bufferedAttack = 'special';
      } else if (input.ultimatePressed && move.canChainTo?.includes('ultimate') && f.meter >= 100) {
        f.bufferedAttack = 'ultimate';
      }

      if (f.attackElapsed < move.startup) {
        f.state = 'attack_startup';
      } else if (f.attackElapsed < move.startup + move.active) {
        const firesOnHeavy =
          atkId === 'heavy' &&
          (f.spec.id === 'iron_vanguard' || f.spec.id === 'doctor_doomsday' || f.spec.id === 'star_lord');
        if (f.state !== 'attack_active') {
          f.state = 'attack_active';
          if (move.lungeSpeed && !firesOnHeavy) f.vx = f.facing * move.lungeSpeed * 0.72;
          if (!move.isProjectile && !firesOnHeavy) {
            this.vfx.spawnSlashArc(
              f.x + f.facing * 0.9,
              f.y + 1.15,
              f.facing,
              f.spec.palette.emissive,
              atkId === 'heavy' || atkId === 'combo_finisher' ? 1.55 : 1.1,
              atkId === 'light_2' ? 0.35 : -0.25,
            );
            this.sound.playSwing(atkId === 'heavy' || atkId === 'combo_finisher');
          }
        }
        if ((move.isProjectile || firesOnHeavy) && !f.projectileFired) {
          f.projectileFired = true;
          this.fireSpecialOrUltimate(f, opp, atkId);
        } else if (!move.isProjectile && !firesOnHeavy && !f.attackHitConfirmed) {
          const hitRange = move.range * (f.heldPickup ? 1.2 : 1.0);
          const dx = Math.abs(opp.x - f.x);
          const dy = Math.abs(opp.y - f.y);
          if (dx <= hitRange && dy <= 1.95 && opp.invulnTimer <= 0) {
            f.attackHitConfirmed = true;
            this.resolveHit(f, opp, atkId, move.damage, move.chipDamage, move.guardDamage, move.knockbackX, move.knockbackY, move.hitstun, move.blockstun, move.hitstop, Boolean(move.knocksDown));
          }
        }
      } else if (f.attackElapsed < f.attackDuration) {
        f.state = 'attack_recovery';
        f.vx *= Math.pow(0.05, dt);
        if (f.bufferedAttack && f.attackHitConfirmed) {
          const next = f.bufferedAttack;
          f.bufferedAttack = null;
          this.startAttack(f, next);
          return;
        }
      } else {
        f.state = f.isFlying ? 'jump' : 'idle';
        f.activeAttack = null;
        f.bufferedAttack = null;
      }

      this.applyPhysics(f, dt);
      return;
    }

    // Face opponent during neutral states
    if (Math.abs(opp.x - f.x) > 0.2) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    // Ground Pickup Action
    if (input.pickupPressed && !f.heldPickup && f.y <= 0.1) {
      const got = this.arenaRenderer.consumePickup(f.x, 1.75);
      if (got) {
        f.heldPickup = got;
        this.vfx.spawnDustPuff(f.x, 0.08, '#f59e0b', 5);
        this.emitPopup(f.x, f.y + 1.8, 'DEBRIS ARMED!', 'heavy', f.side);
      }
    }

    // Flight toggle
    if (f.spec.canFly && input.flyTogglePressed) {
      f.isFlying = !f.isFlying;
      if (f.isFlying && f.y < 1.2) {
        f.vy = 7.2;
        this.vfx.spawnShockwave(f.x, 0.1, f.spec.palette.emissive, 2.0, true);
      }
    }

    // Guard / Perfect Parry start
    if (input.blockHeld) {
      if (f.state !== 'block') {
        f.blockStartTime = this.elapsedTotal;
      }
      f.state = 'block';
      f.vx *= 0.2;
      this.applyPhysics(f, dt);
      return;
    }

    // Dash / Dodge
    if (input.dodgePressed) {
      const dir = Math.abs(input.moveX) > 0.15 ? Math.sign(input.moveX) : f.facing;
      f.state = 'dodge';
      f.stateTimer = 0.2;
      f.invulnTimer = 0.22;
      f.vx = dir * f.spec.dodgeSpeed * 0.92;
      f.idleTime = 0;
      this.vfx.spawnAfterImage(f.x, f.y, f.facing, f.spec.palette.emissive, f.spec.scale);
      this.sound.playDodge();
      this.applyPhysics(f, dt);
      return;
    }

    // Attacks
    if (input.ultimatePressed && f.meter >= 100) {
      this.startAttack(f, 'ultimate');
      return;
    }
    if (input.specialPressed && f.meter >= 30) {
      this.startAttack(f, 'special');
      return;
    }
    if (input.heavyPressed) {
      this.startAttack(f, 'heavy');
      return;
    }
    if (input.lightPressed) {
      this.startAttack(f, f.y > 0.45 && !f.isFlying ? 'air_kick' : 'light_1');
      return;
    }

    // Movement & Jumping / Flying
    if (Math.abs(input.moveX) > 0.08) {
      f.vx = input.moveX * f.spec.walkSpeed * (f.awakened ? 1.12 : 1.0);
      f.idleTime = 0;
      if (f.y <= 0.05) f.state = 'move';
    } else {
      f.vx = 0;
      if (f.y <= 0.05) f.state = 'idle';
    }

    if (f.isFlying) {
      if (input.jumpHeld || input.moveZ < -0.25) {
        f.vy = 5.6;
      } else if (input.moveZ > 0.35) {
        f.vy = -5.6;
      } else {
        f.vy = (1.65 - f.y) * 2.5;
      }
      f.state = 'jump';
    } else if (input.jumpHeld && f.y <= 0.05) {
      f.vy = f.spec.jumpForce * 0.92;
      f.state = 'jump';
      f.idleTime = 0;
      this.vfx.spawnDustPuff(f.x, 0.05, '#94a3b8', 5);
    }

    this.applyPhysics(f, dt);
  }

  private startAttack(f: Fighter2D, atkId: AttackId): void {
    const move = f.spec.moves[atkId];
    if (move.meterCost > 0) {
      f.meter = Math.max(0, f.meter - move.meterCost);
    }
    f.idleTime = 0;
    f.activeAttack = atkId;
    f.attackElapsed = 0;
    f.attackDuration = move.startup + move.active + move.recovery;
    f.attackHitConfirmed = false;
    f.projectileFired = false;
    f.state = 'attack_startup';
    f.vx *= 0.25;

    if (atkId === 'ultimate') {
      this.triggerCutIn(f, f.spec.ultimateName, f.spec.palette.emissive);
      this.sound.playEnergyBlast(true, f.spec.weapon);
    } else if (
      atkId === 'special' ||
      (atkId === 'heavy' &&
        (f.spec.id === 'iron_vanguard' || f.spec.id === 'doctor_doomsday' || f.spec.id === 'star_lord'))
    ) {
      this.vfx.spawnShockwave(f.x + f.facing * 0.7, f.y + 1.2, f.spec.palette.emissive, 1.8, false);
    }
  }

  private fireSpecialOrUltimate(f: Fighter2D, opp: Fighter2D, atkId: AttackId): void {
    const move = f.spec.moves[atkId];
    const color = move.projectileColor || f.spec.palette.emissive;
    const isUlt = atkId === 'ultimate';

    // Signature teleport ambush for Doctor Strange / Loki / Deadpool
    if (
      atkId === 'special' &&
      (f.spec.specialKind === 'portal_ambush' ||
        f.spec.specialKind === 'illusion_swap' ||
        f.spec.specialKind === 'katana_blink')
    ) {
      this.vfx.spawnPortal(f.x, f.y + 1.1, color);
      f.x = Math.max(ARENA_MIN_X, Math.min(ARENA_MAX_X, opp.x + opp.facing * -1.8));
      f.facing = opp.x >= f.x ? 1 : -1;
      this.vfx.spawnPortal(f.x, f.y + 1.1, color);
      this.sound.playEnergyBlast(false, f.spec.weapon);
    }

    // Thor Thunder Cage calls lightning straight onto opponent
    if (atkId === 'special' && f.spec.specialKind === 'thunder_cage') {
      this.vfx.spawnLightning(opp.x, '#7dd3fc');
      opp.restraintKind = 'lightning';
    }

    let projKind: Projectile2D['kind'] = isUlt ? 'beam' : 'energy';
    if (f.spec.id === 'iron_vanguard') projKind = 'rocket';
    else if (f.spec.id === 'doctor_doomsday') projKind = 'plasma';
    else if (f.spec.id === 'vibra_sentinel') projKind = 'shield';
    else if (f.spec.id === 'thunderclad' && !isUlt) projKind = 'hammer';
    else if (f.spec.id === 'spider_man' && !isUlt) projKind = 'web';

    const isTwinVolley =
      (atkId === 'heavy' || isUlt) &&
      (f.spec.id === 'iron_vanguard' || f.spec.id === 'doctor_doomsday' || f.spec.id === 'star_lord');

    const projColor =
      projKind === 'rocket'
        ? '#f97316'
        : projKind === 'plasma'
          ? '#22c55e'
          : color;

    if (isTwinVolley) {
      const offsets = [
        { dy: 1.02, dx: 0.96, spdMul: 1.0 },
        { dy: 1.40, dx: 1.18, spdMul: 1.07 },
      ];
      const eachDamage = Math.max(12, Math.round(move.damage * (isUlt ? 0.56 : 0.64)));
      const eachChip = Math.max(2, Math.round(move.chipDamage * 0.62));
      const eachGuard = Math.max(6, Math.round(move.guardDamage * 0.64));
      for (const off of offsets) {
        this.vfx.spawnProjectile({
          ownerSide: f.side,
          style: f.spec.weapon,
          x: f.x + f.facing * off.dx,
          y: f.y + off.dy,
          vx: f.facing * (move.projectileSpeed ?? 19.5) * off.spdMul,
          vy: 0,
          radius: isUlt ? 0.72 : 0.62,
          color: projColor,
          damage: eachDamage,
          chipDamage: eachChip,
          guardDamage: eachGuard,
          hitstun: move.hitstun,
          blockstun: move.blockstun,
          knockbackX: move.knockbackX * 0.85,
          knockbackY: move.knockbackY,
          knocksDown: Boolean(move.knocksDown) || atkId === 'heavy',
          isUltimate: isUlt,
          maxLife: 1.45,
          kind: projKind,
        });
      }
      this.vfx.spawnDustPuff(f.x + f.facing * 0.95, f.y + 1.22, '#fef08a', 5);
    } else {
      this.vfx.spawnProjectile({
        ownerSide: f.side,
        style: f.spec.weapon,
        x: f.x + f.facing * 1.15,
        y: f.y + (projKind === 'rocket' || projKind === 'plasma' ? 1.28 : 1.14),
        vx: f.facing * (move.projectileSpeed ?? 19),
        vy: 0,
        radius: isUlt ? 0.85 : projKind === 'rocket' || projKind === 'plasma' ? 0.58 : 0.56,
        color: projColor,
        damage: move.damage,
        chipDamage: move.chipDamage,
        guardDamage: move.guardDamage,
        hitstun: move.hitstun,
        blockstun: move.blockstun,
        knockbackX: move.knockbackX,
        knockbackY: move.knockbackY,
        knocksDown: Boolean(move.knocksDown),
        isUltimate: isUlt,
        maxLife: 1.4,
        kind: projKind,
      });
    }
    this.sound.playEnergyBlast(isUlt || isTwinVolley, f.spec.weapon);
  }

  private updateProjectiles(p1: Fighter2D, p2: Fighter2D, dt: number): void {
    for (const p of this.vfx.projectiles) {
      if (!p.active) continue;
      p.life -= dt;
      p.spin += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.life <= 0 || p.x < -10.5 || p.x > 10.5) {
        p.active = false;
        continue;
      }

      const attacker = p.ownerSide === 'p1' ? p1 : p2;
      const defender = p.ownerSide === 'p1' ? p2 : p1;
      const dx = Math.abs(p.x - defender.x);
      const dy = Math.abs(p.y - (defender.y + 1.05));
      if (dx <= p.radius + 0.65 && dy <= p.radius + 1.15 && defender.invulnTimer <= 0) {
        p.active = false;
        if (p.kind === 'rocket' || p.kind === 'plasma') {
          this.vfx.spawnExplosion(p.x, p.y, p.color, p.isUltimate || p.radius > 0.60);
          this.shakeIntensity = Math.max(this.shakeIntensity, p.isUltimate || p.radius > 0.60 ? 0.48 : 0.30);
        }
        if (p.kind === 'web') defender.restraintKind = 'web';
        else if (attacker.spec.specialKind === 'symbiote_bind') defender.restraintKind = 'symbiote';
        else if (attacker.spec.specialKind === 'chaos_lift' || attacker.spec.specialKind === 'latverian_trap') {
          defender.restraintKind = 'mystic';
        }
        this.resolveHit(
          attacker,
          defender,
          p.isUltimate ? 'ultimate' : 'special',
          p.damage,
          p.chipDamage,
          p.guardDamage,
          p.knockbackX,
          p.knockbackY,
          p.hitstun,
          p.blockstun,
          p.isUltimate ? 0.085 : 0.06,
          p.knocksDown,
        );
      }
    }
  }

  private resolveHit(
    atk: Fighter2D,
    def: Fighter2D,
    atkId: AttackId,
    baseDamage: number,
    chipDamage: number,
    guardDamage: number,
    kbX: number,
    kbY: number,
    hitstun: number,
    blockstun: number,
    hitstop: number,
    knocksDown: boolean,
  ): void {
    const dir = def.x >= atk.x ? 1 : -1;
    const isBlocked = def.state === 'block' || def.state === 'blockstun';

    // Perfect Parry check (blocking within 180ms of impact!)
    if (isBlocked && this.elapsedTotal - def.blockStartTime <= 0.19) {
      def.meter = Math.min(100, def.meter + 18);
      atk.state = 'hitstun';
      atk.stateTimer = 0.34;
      this.hitstopTimer = 0.08;
      this.impactFlashTimer = 0.09;
      if (def.side === 'p1') this.parriesByP1++;
      this.vfx.spawnShockwave(def.x, def.y + 1.15, '#38bdf8', 2.4, false);
      this.vfx.spawnImpactBurst(def.x, def.y + 1.15, '#e0f2fe', 14, 8, 0.3);
      this.emitPopup(def.x, def.y + 2.0, 'PARRY!', 'parry', def.side, '弾き!');
      this.sound.playBlock();
      return;
    }

    if (isBlocked) {
      def.hp = Math.max(1, def.hp - chipDamage);
      def.guard = Math.max(0, def.guard - guardDamage);
      def.vx = dir * kbX * 0.35;
      def.meter = Math.min(100, def.meter + 6);
      atk.meter = Math.min(100, atk.meter + 8);
      this.vfx.spawnImpactBurst(def.x - dir * 0.4, def.y + 1.15, '#93c5fd', 8, 5, 0.22);

      if (def.guard <= 0) {
        def.state = 'guard_break';
        def.stateTimer = 0.85;
        def.guard = def.spec.maxGuard * 0.35;
        this.emitPopup(def.x, def.y + 2.0, 'GUARD BREAK!', 'break', def.side);
        this.sound.playGuardBreak();
      } else {
        def.state = 'blockstun';
        def.stateTimer = blockstun;
        this.emitPopup(def.x, def.y + 1.75, 'BLOCK', 'block', def.side);
        this.sound.playBlock();
      }
      return;
    }

    // Matchup Advantage + Held Debris Bonus + Awakening Bonus
    const matchup = getMatchupAdvantage(atk.spec, def.spec, atkId);
    let dmg = baseDamage * matchup.multiplier;
    if (atk.awakened) dmg *= 1.18;
    if (atk.heldPickup && (atkId === 'heavy' || atkId === 'combo_finisher')) {
      dmg *= 1.48;
      this.vfx.spawnDebrisShards(def.x, def.y + 1.1, '#94a3b8', 14);
      atk.heldPickup = null;
    }
    dmg = Math.round(dmg);

    def.hp = Math.max(0, def.hp - dmg);
    def.hitFlash = 1.0;
    def.vx = dir * kbX;
    def.vy = Math.max(def.vy, kbY);
    def.state = knocksDown ? 'knockdown' : def.restraintKind ? 'stunned' : 'hitstun';
    def.stateTimer = def.restraintKind ? 1.1 : knocksDown ? 0.65 : hitstun;

    atk.comboCount++;
    atk.comboResetTimer = 1.85;
    atk.meter = Math.min(100, atk.meter + (atkId === 'ultimate' ? 0 : 12));
    def.meter = Math.min(100, def.meter + 8);

    if (atk.side === 'p1') {
      this.maxComboP1 = Math.max(this.maxComboP1, atk.comboCount);
      this.damageByP1 += dmg;
    }

    // Armor tearing & blood realism
    const zone: ArmorZone = atkId === 'light_3' || atkId === 'air_kick' ? 'limbs' : atkId === 'heavy' ? 'head' : 'chest';
    if (def.spec.armorZones[zone] !== 'none' && def.zoneArmor[zone] > 0) {
      def.zoneArmor[zone] = Math.max(0, def.zoneArmor[zone] - (atkId === 'ultimate' ? 50 : atkId === 'special' ? 32 : 18));
      this.vfx.spawnDebrisShards(def.x, def.y + 1.2, '#e2e8f0', 6);
    } else {
      def.zoneWounded[zone] = true;
      this.vfx.spawnBloodSpray(def.x, def.y + 1.15, dir, atkId === 'heavy' || atkId === 'ultimate' ? 12 : 6);
      if (atkId === 'heavy' || atkId === 'special' || atkId === 'ultimate') {
        def.bleedTimer = Math.max(def.bleedTimer, 3.2);
      }
    }

    // Damage nearby destructible arena pillar on heavy knocks!
    if (kbX >= 4.5) {
      const broken = this.arenaRenderer.damageNearestPillar(def.x, atkId === 'ultimate' ? 70 : 40);
      if (broken) {
        this.vfx.spawnDebrisShards(broken.x, 1.2, '#64748b', broken.destroyed ? 18 : 8);
      }
    }

    this.hitstopTimer = hitstop;
    this.shakeIntensity = Math.min(0.68, atkId === 'ultimate' ? 0.52 : atkId === 'heavy' ? 0.34 : 0.16);
    this.vfx.spawnImpactBurst(def.x, def.y + 1.15, atk.spec.palette.emissive, atkId === 'ultimate' ? 24 : 12, 8, 0.34);

    if (atkId === 'ultimate' || atkId === 'heavy') {
      this.impactFlashTimer = 0.08;
      this.vfx.spawnShockwave(def.x, def.y + 1.15, atk.spec.palette.emissive, atkId === 'ultimate' ? 3.5 : 2.1, false);
    }

    const popKind: CombatPopupKind =
      atkId === 'ultimate' ? 'ultimate' : atkId === 'heavy' || atkId === 'special' ? 'heavy' : 'hit';
    this.emitPopup(
      def.x,
      def.y + 1.9,
      `-${dmg}`,
      popKind,
      atk.side,
      matchup.label ?? (atkId === 'ultimate' ? '必殺!' : atkId === 'heavy' ? 'ドゴォ!' : undefined),
    );
    this.sound.playHit(atkId === 'heavy' || atkId === 'ultimate', atk.spec.weapon);
  }

  private applyPhysics(f: Fighter2D, dt: number): void {
    f.x += f.vx * dt;
    f.y += f.vy * dt;

    // Smooth spring-damped squash & stretch recovery
    f.squashX += (1 - f.squashX) * Math.min(1, dt * 16);
    f.squashY += (1 - f.squashY) * Math.min(1, dt * 16);

    if (!f.isFlying && f.y > 0) {
      f.vy -= GRAVITY * dt;
    }

    // Ground contact, landing squash & hard-knockdown bounce restitution
    if (f.y <= 0) {
      if (f.vy < -5.5) {
        const impact = Math.min(1, Math.abs(f.vy) / 14);
        f.squashX = 1 + 0.22 * impact;
        f.squashY = 1 - 0.18 * impact;
        this.vfx.spawnDustPuff(f.x, 0.05, '#cbd5e1', Math.round(5 + 6 * impact));

        if (f.state === 'knockdown' && f.vy < -7.5) {
          // Real-life elastic ground bounce on heavy slam / launcher!
          f.y = 0.02;
          f.vy = Math.abs(f.vy) * 0.36;
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.45);
          this.vfx.spawnShockwave(f.x, 0.08, f.spec.palette.emissive, 1.9, true);
          this.vfx.addFloorMark(f.x, 'crack', '#0b1020', 0.55);
          return;
        }
      }
      f.y = 0;
      f.vy = 0;
      if (f.state === 'jump') f.state = 'idle';
    }

    if (f.y > 4.2) {
      f.y = 4.2;
      if (f.vy > 0) f.vy = 0;
    }

    // Wall-bounce off arena edges on high-velocity knockback!
    if (f.x <= ARENA_MIN_X) {
      f.x = ARENA_MIN_X;
      if ((f.state === 'hitstun' || f.state === 'knockdown') && f.vx < -6.5) {
        f.vx = Math.abs(f.vx) * 0.48;
        f.vy = Math.max(f.vy, 3.8);
        f.squashX = 0.78;
        f.squashY = 1.24;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
        this.vfx.spawnImpactBurst(ARENA_MIN_X + 0.1, f.y + 1.1, '#fef08a', 10, 7, 0.28);
        this.arenaRenderer.damageNearestPillar(ARENA_MIN_X + 1.2, 42);
      } else {
        f.vx = Math.max(0, f.vx);
      }
    }
    if (f.x >= ARENA_MAX_X) {
      f.x = ARENA_MAX_X;
      if ((f.state === 'hitstun' || f.state === 'knockdown') && f.vx > 6.5) {
        f.vx = -Math.abs(f.vx) * 0.48;
        f.vy = Math.max(f.vy, 3.8);
        f.squashX = 0.78;
        f.squashY = 1.24;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
        this.vfx.spawnImpactBurst(ARENA_MAX_X - 0.1, f.y + 1.1, '#fef08a', 10, 7, 0.28);
        this.arenaRenderer.damageNearestPillar(ARENA_MAX_X - 1.2, 42);
      } else {
        f.vx = Math.min(0, f.vx);
      }
    }
  }

  private separateFighters(p1: Fighter2D, p2: Fighter2D): void {
    const minSep = 1.55;
    const dx = p2.x - p1.x;
    if (Math.abs(dx) < minSep && Math.abs(p1.y - p2.y) < 1.2) {
      const push = (minSep - Math.abs(dx)) * 0.5;
      const dir = dx >= 0 ? 1 : -1;
      p1.x = Math.max(ARENA_MIN_X, p1.x - dir * push);
      p2.x = Math.min(ARENA_MAX_X, p2.x + dir * push);
    }
  }

  private getProjection() {
    const isShort = this.viewH < 520;
    const floorY = this.showcaseMode
      ? this.viewH * (isShort ? 0.57 : 0.65)
      : this.viewH * (isShort ? 0.88 : 0.89);
    const baseScale = this.showcaseMode
      ? Math.min(this.viewW / 13.0, this.viewH / 5.4)
      : isShort
        ? Math.min(this.viewW / 11.4, this.viewH / 5.55)
        : Math.min(this.viewW / 11.2, this.viewH / 4.85);
    const pxPerUnit = baseScale * this.camZoom;
    const w2sx = (wx: number) => this.viewW * 0.5 + (wx - this.camX) * pxPerUnit;
    const w2sy = (wy: number) => floorY - wy * pxPerUnit;
    return { floorY, pxPerUnit, w2sx, w2sy };
  }

  private worldToScreenPct(wx: number, wy: number): { xPct: number; yPct: number } {
    const { w2sx, w2sy } = this.getProjection();
    return {
      xPct: Math.max(12, Math.min(88, (w2sx(wx) / this.viewW) * 100)),
      yPct: Math.max(16, Math.min(82, (w2sy(wy) / this.viewH) * 100)),
    };
  }

  private renderFrame(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Screen shake offset
    let sxOff = 0;
    let syOff = 0;
    if (this.shakeIntensity > 0.01 && this.graphics.cameraShake) {
      sxOff = (Math.random() - 0.5) * this.shakeIntensity * 28;
      syOff = (Math.random() - 0.5) * this.shakeIntensity * 20;
    }
    ctx.translate(sxOff, syOff);

    const { floorY, pxPerUnit, w2sx, w2sy } = this.getProjection();
    const arena = ARENAS[this.arenaId];

    // 1. Anime Background + Skybox + Perspective Floor
    this.arenaRenderer.drawBackground(ctx, this.viewW, this.viewH, arena, this.camX, floorY, this.elapsedTotal);

    // 2. Persistent Floor Blood Pools / Impact Cracks / Scorch Marks
    this.vfx.drawFloorMarks(ctx, w2sx, floorY, pxPerUnit);

    // 3. Destructible Pillars & Ground Debris Pickups (hidden on Title showcase)
    const p1 = this.p1Team[this.p1ActiveIdx];
    const nearbyPickupId =
      !this.showcaseMode && p1 && !p1.heldPickup
        ? this.arenaRenderer.findNearestPickup(p1.x, 1.65)?.id ?? null
        : null;
    if (!this.showcaseMode) {
      this.arenaRenderer.drawPropsAndPickups(ctx, w2sx, floorY, pxPerUnit, arena, nearbyPickupId, this.elapsedTotal);
    }

    // 4. After-images & Mystic Portals behind fighters
    this.vfx.drawBehind(ctx, w2sx, w2sy, pxPerUnit);

    // 5. Pure 2D Anime Fighters
    const p2 = this.p2Team[this.p2ActiveIdx];
    const fighters = [p2, p1].filter(Boolean) as Fighter2D[];
    for (const f of fighters) {
      drawAnimeFighter(
        ctx,
        {
          spec: f.spec,
          skin: f.skin,
          x: f.x,
          y: f.y,
          facing: f.facing,
          state: f.state,
          activeAttack: f.activeAttack,
          attackProgress: f.attackDuration > 0 ? Math.min(1, f.attackElapsed / f.attackDuration) : 0,
          time: this.elapsedTotal,
          isFlying: f.isFlying,
          awakened: f.awakened,
          hitFlash: f.hitFlash,
          zoneArmor: f.zoneArmor,
          zoneWounded: f.zoneWounded,
          heldPickup: f.heldPickup,
          restraintKind: f.restraintKind,
          squashX: f.squashX,
          squashY: f.squashY,
          groundRefY: floorY,
        },
        w2sx,
        w2sy,
        pxPerUnit,
      );
    }

    // 6. Foreground Anime VFX (Lightning, Shockwaves, Projectiles, Slash Arcs, Sparks)
    this.vfx.drawForeground(ctx, w2sx, w2sy, pxPerUnit);

    // 7. Anime Speed Lines during Finisher / Impact Flash / Ultimate
    if (this.impactFlashTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.28, this.impactFlashTimer * 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }

    ctx.restore();
  }

  private emitHud(winner: 'p1' | 'p2' | 'draw' | null = null, force = false): void {
    const p1 = this.p1Team[this.p1ActiveIdx];
    const p2 = this.p2Team[this.p2ActiveIdx];
    if (!p1 || !p2) return;

    const timerVal = Math.ceil(this.roundTimer);
    const p1Hp = Math.round(p1.hp);
    const p2Hp = Math.round(p2.hp);
    const p1Guard = Math.round(p1.guard);
    const p2Guard = Math.round(p2.guard);
    const p1Meter = Math.round(p1.meter);
    const p2Meter = Math.round(p2.meter);
    const nearbyPickupP1 =
      this.roundPhase === 'fight' && !p1.heldPickup
        ? this.arenaRenderer.findNearestPickup(p1.x, 1.65)?.kind ?? null
        : null;
    const finishWindowActive = this.roundPhase === 'finish_him';
    const finishReadyForP1 = finishWindowActive && this.finisherWinnerSide === 'p1';
    const tagCd = Number(this.tagCooldownP1.toFixed(1));
    const impactFlash = this.impactFlashTimer > 0;
    const cutId = this.cutInEvent ? this.cutInEvent.id : 0;

    const sig = `${this.round}|${this.roundPhase}|${timerVal}|${this.p1Wins}|${this.p2Wins}|${this.bannerText ?? ''}|${this.dialogueLine?.text ?? ''}|${nearbyPickupP1 ?? ''}|${finishWindowActive}:${finishReadyForP1}|${impactFlash ? 1 : 0}:${cutId}|${p1.spec.id}:${p1Hp}:${p1Guard}:${p1Meter}:${p1.comboCount}:${p1.isFlying}:${p1.awakened}:${p1.state}:${p1.heldPickup ?? ''}|${p2.spec.id}:${p2Hp}:${p2Guard}:${p2Meter}:${p2.comboCount}:${p2.isFlying}:${p2.awakened}:${p2.state}|${tagCd}|${this.currentFps}|${winner ?? ''}`;
    if (!force && sig === this.lastHudSig) return;
    this.lastHudSig = sig;

    this.callbacks.onHudUpdate({
      mode: this.mode,
      round: this.round,
      maxRounds: this.mode === '3v3' ? 1 : 3,
      timer: timerVal,
      p1Wins: this.p1Wins,
      p2Wins: this.p2Wins,
      bannerText: this.bannerText,
      dialogueLine: this.dialogueLine,
      nearbyPickupP1,
      finishWindowActive,
      finishReadyForP1,
      impactFlash,
      cutInEvent: this.cutInEvent,
      arcadeStage: this.matchConfig.arcadeStage,
      arcadeTotalStages: this.matchConfig.arcadeTotalStages,
      p1: {
        id: p1.spec.id,
        name: p1.spec.name,
        title: p1.spec.title,
        hp: p1Hp,
        maxHp: p1.spec.maxHp,
        guard: p1Guard,
        maxGuard: p1.spec.maxGuard,
        meter: p1Meter,
        comboCount: p1.comboCount,
        state: p1.state,
        isBlocking: p1.state === 'block' || p1.state === 'blockstun',
        isInvulnerable: p1.invulnTimer > 0,
        isFlying: p1.isFlying,
        canFly: p1.spec.canFly,
        isStunned: p1.state === 'stunned',
        awakened: p1.awakened,
        skin: p1.skin,
        heldPickup: p1.heldPickup,
        armorIntegrity: { ...p1.zoneArmor },
        facing: p1.facing,
        alive: p1.alive,
      },
      p2: {
        id: p2.spec.id,
        name: p2.spec.name,
        title: p2.spec.title,
        hp: p2Hp,
        maxHp: p2.spec.maxHp,
        guard: p2Guard,
        maxGuard: p2.spec.maxGuard,
        meter: p2Meter,
        comboCount: p2.comboCount,
        state: p2.state,
        isBlocking: p2.state === 'block' || p2.state === 'blockstun',
        isInvulnerable: p2.invulnTimer > 0,
        isFlying: p2.isFlying,
        canFly: p2.spec.canFly,
        isStunned: p2.state === 'stunned',
        awakened: p2.awakened,
        skin: p2.skin,
        heldPickup: p2.heldPickup,
        armorIntegrity: { ...p2.zoneArmor },
        facing: p2.facing,
        alive: p2.alive,
      },
      p1Team: this.p1Team.map((m, idx) => ({
        id: m.spec.id,
        name: m.spec.name,
        hp: Math.round(m.hp),
        maxHp: m.spec.maxHp,
        alive: m.alive,
        active: idx === this.p1ActiveIdx,
        accent: m.spec.palette.emissive,
      })),
      p2Team: this.p2Team.map((m, idx) => ({
        id: m.spec.id,
        name: m.spec.name,
        hp: Math.round(m.hp),
        maxHp: m.spec.maxHp,
        alive: m.alive,
        active: idx === this.p2ActiveIdx,
        accent: m.spec.palette.emissive,
      })),
      tagCooldownP1: tagCd,
      nimActive: this.nimSettings.enabled && this.nimSettings.apiKey.trim().length > 0,
      nimLastDirective: this.ai.getLastDirective(),
      fps: this.currentFps,
      winner,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.clearBannerTimer();
    this.clearDialogueTimer();
    cancelAnimationFrame(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }
}
