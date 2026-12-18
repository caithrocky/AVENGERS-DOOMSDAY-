import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ARENAS, FIGHTERS, getMatchupAdvantage } from '../roster';
import { generateNimRivalryLine, pickContextualDialogue, type DialogueBeat } from '../dialogue';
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
import { SoundEngine } from '../audio/SoundEngine';
import { AIController } from './AIController';
import { buildArena, type BuiltArena } from './ArenaBuilder';
import { FighterRig } from './FighterRig';
import { captureFighterPortraits } from './PortraitRenderer';
import { createArenaTextures } from './ProceduralTextures';
import { VFXPool } from './VFXPool';

// Pre-allocated math scratch objects (zero GC in render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _hurtHead = new THREE.Vector3();
const _hurtChest = new THREE.Vector3();
const _hurtPelvis = new THREE.Vector3();
const _impactPt = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _projScreen = new THREE.Vector3();

interface FighterEntity {
  side: 'p1' | 'p2';
  spec: FighterSpec;
  skin: AnimeSkinVariant;
  rig: FighterRig;
  hp: number;
  guard: number;
  meter: number;
  alive: boolean;
  isFlying: boolean;
  awakened: boolean;
  blockStartTime: number;
  idleTime: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  facing: number;
  state: CombatState;
  stateTimer: number;
  invulnTimer: number;
  stunTimer: number;
  bleedTimer: number;
  bleedDripTimer: number;
  heldPickup: GroundPickupKind | null;
  zoneArmor: Record<ArmorZone, number>;
  zoneWounded: Record<ArmorZone, boolean>;
  comboCount: number;
  comboResetTimer: number;
  activeAttack: AttackId | null;
  attackElapsed: number;
  attackHitConfirmed: boolean;
  projectileFired: boolean;
  bufferedAttack: AttackId | null;
}

export interface CombatEngineCallbacks {
  onHudUpdate: (hud: MatchHUDState) => void;
  onMatchEnd: (summary: MatchResultSummary) => void;
  onCombatPopup?: (popup: CombatPopupEvent) => void;
  onPortraitsUpdate?: (portraits: Partial<Record<FighterId, string>>) => void;
}

export class CombatEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;
  private readonly sound: SoundEngine;
  private readonly ai = new AIController();
  private readonly callbacks: CombatEngineCallbacks;
  private readonly portraits: Record<FighterId, string>;

  private envRT: THREE.WebGLRenderTarget | null = null;
  private arena: BuiltArena | null = null;
  private vfx: VFXPool | null = null;
  private shadowTex: THREE.CanvasTexture | null = null;
  private glowTex: THREE.CanvasTexture | null = null;
  private popupSeq = 1;

  private p1Team: FighterEntity[] = [];
  private p2Team: FighterEntity[] = [];
  private p1ActiveIdx = 0;
  private p2ActiveIdx = 0;
  private tagCooldownP1 = 0;
  private tagCooldownP2 = 0;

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
  private exitDuration = 2.35;
  private exitWinnerSide: 'p1' | 'p2' = 'p1';
  private exitEffectsFired = false;
  private introElapsed = 0;
  private introDuration = 4.25;
  private p1IntroTriggered = false;
  private p2IntroTriggered = false;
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

  private maxComboP1 = 0;
  private kosByP1 = 0;
  private parriesByP1 = 0;
  private damageByP1 = 0;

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
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;
  private lastTimestamp = 0;
  private elapsedTotal = 0;
  private hudEmitAccum = 0;
  private lastHudSig = '';
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;

  // Dynamic DPR scaler for consistent 60 FPS on mid-tier Android GPUs
  private currentDprScale = 1.5;
  private frameTimeSum = 0;
  private frameTimeCount = 0;

  // Heroic Shadow Fight Arena 2.5D spatial camera
  private camPosCurrent = new THREE.Vector3(0, 2.12, 11.4);
  private camLookCurrent = new THREE.Vector3(0, 1.08, 0);

  constructor(
    container: HTMLElement,
    sound: SoundEngine,
    callbacks: CombatEngineCallbacks,
  ) {
    this.container = container;
    this.sound = sound;
    this.callbacks = callbacks;

    // Create main WebGLRenderer directly (no throwaway probe context that triggers Android WebGL context loss)
    const preserveBuffer = typeof navigator !== 'undefined' && Boolean(navigator.webdriver);
    let createdRenderer: THREE.WebGLRenderer;
    try {
      createdRenderer = new THREE.WebGLRenderer({
        antialias: !preserveBuffer,
        powerPreference: 'high-performance',
        alpha: false,
        preserveDrawingBuffer: preserveBuffer,
      });
    } catch {
      createdRenderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: 'default',
        alpha: false,
        failIfMajorPerformanceCaveat: false,
      });
    }
    this.renderer = createdRenderer;

    this.isSoftwareGl = (() => {
      try {
        const gl = this.renderer.getContext();
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyGraphicsToRenderer();

    const width = Math.max(1, container.clientWidth || window.innerWidth || 1280);
    const height = Math.max(1, container.clientHeight || window.innerHeight || 720);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 240);
    this.camera.position.copy(this.camPosCurrent);

    // PMREM environment uses half-float render targets on some mobile GPUs — skip on software GL and guard cleanly
    if (!this.isSoftwareGl) {
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        const roomEnv = new RoomEnvironment();
        this.envRT = pmrem.fromScene(roomEnv, 0.04);
        this.scene.environment = this.envRT.texture;
        roomEnv.dispose();
        pmrem.dispose();
      } catch (envErr) {
        console.warn('PMREM environment fallback active:', envErr);
        this.envRT = null;
        this.scene.environment = null;
      }
    }

    const sharedTex = createArenaTextures('#1e293b', '#38bdf8', 1, 'citadel');
    this.shadowTex = sharedTex.shadowSprite;
    this.glowTex = sharedTex.glowSprite;
    sharedTex.floorMap.dispose();
    sharedTex.floorRoughnessMap.dispose();
    sharedTex.floorBumpMap.dispose();

    this.vfx = new VFXPool(this.scene, this.glowTex);
    this.portraits = captureFighterPortraits(
      this.renderer,
      this.envRT?.texture ?? null,
      (next) => {
        if (!this.disposed) {
          this.callbacks.onPortraitsUpdate?.(next);
        }
      },
      () => this.disposed,
      this.isSoftwareGl,
    );

    window.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }

    this.loadShowcase('citadel', 'iron_vanguard', 'doctor_doomsday');

    try {
      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.camera);
      } else {
        this.stepSimulation(0.016);
        this.renderer.render(this.scene, this.camera);
      }
    } catch (compileErr) {
      console.warn('Initial WebGL precompile warning:', compileErr);
    }

    this.lastTimestamp = performance.now();
    this.startLoop();
  }

  public getPortraits(): Record<FighterId, string> {
    return this.portraits;
  }

  public setInputProvider(provider: () => InputSnapshot): void {
    this.inputProvider = provider;
  }

  public updateSettings(graphics: GraphicsSettings, nim: NimSettings): void {
    this.graphics = { ...graphics };
    this.nimSettings = { ...nim };
    this.currentDprScale = this.getMaxTargetDpr();
    this.applyGraphicsToRenderer();
    if (this.arena) {
      this.arena.setShadowQuality(graphics.preset, this.isSoftwareGl);
    }
    if (this.vfx) {
      const mult =
        graphics.preset === 'performance' ? 0.55 : graphics.preset === 'ultra' ? 1.35 : 1.0;
      this.vfx.setDensityMultiplier(mult);
    }
  }

  private getMaxTargetDpr(): number {
    const devDpr = window.devicePixelRatio || 1;
    const cap =
      this.graphics.preset === 'performance'
        ? 1.0
        : this.graphics.preset === 'balanced'
          ? 1.5
          : 2.0;
    return Math.min(devDpr, cap);
  }

  private applyGraphicsToRenderer(): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const dpr = Math.max(0.75, Math.min(this.currentDprScale, this.getMaxTargetDpr()));
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = this.graphics.preset !== 'performance';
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

  private setContextualDialogue(
    speaker: FighterEntity,
    opponent: FighterEntity,
    beat: DialogueBeat,
    holdMs = 3400,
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

  public setPaused(paused: boolean): void {
    this.paused = paused;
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
    this.impactFlashTimer = 0;
    this.cutInEvent = null;
    this.cutInTimer = 0;
    this.showcaseMode = true;
    this.paused = false;
    this.slowMoTimer = 0;
    this.vfx?.clearMatchPersistentEffects();
    this.clearTeamsAndArena();
    this.buildArenaScene(arenaId);
    this.p1Team = [this.createFighter('p1', p1Id, -2.6, 0, 1, true, p1Skin)];
    this.p2Team = [this.createFighter('p2', p2Id, 2.6, 0, -1, true, p2Skin)];
    this.p1ActiveIdx = 0;
    this.p2ActiveIdx = 0;
    this.bannerText = null;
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
    this.matchConfig = {
      ...config,
      p1Team: [...config.p1Team],
      p2Team: [...config.p2Team],
    };
    this.mode = config.mode;
    this.round = 1;
    this.p1Wins = 0;
    this.p2Wins = 0;
    this.maxComboP1 = 0;
    this.kosByP1 = 0;
    this.parriesByP1 = 0;
    this.damageByP1 = 0;
    this.clashDialogueSpoken = false;
    this.finisherWinnerSide = null;
    this.finisherStep = 0;
    this.exitEffectsFired = false;
    this.ai.reset();
    this.vfx?.clearMatchPersistentEffects();

    this.clearTeamsAndArena();
    this.buildArenaScene(config.arenaId);

    const p1Skin = config.p1Skin ?? 'classic';
    const p2Skin = config.p2Skin ?? 'classic';
    this.p1Team = config.p1Team.map((id, idx) =>
      this.createFighter('p1', id, -3.5, 0, 1, idx === 0, p1Skin),
    );
    this.p2Team = config.p2Team.map((id, idx) =>
      this.createFighter('p2', id, 3.5, 0, -1, idx === 0, p2Skin),
    );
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
    this.vfx?.clearProjectiles();
    this.tagCooldownP1 = 0;
    this.tagCooldownP2 = 0;

    const p1 = this.p1Team[this.p1ActiveIdx];
    const p2 = this.p2Team[this.p2ActiveIdx];
    p1.rig.clearAuraProps();
    p2.rig.clearAuraProps();

    if (this.mode === '1v1') {
      this.resetFighterForRound(p1, -3.5, 1);
      this.resetFighterForRound(p2, 3.5, -1);
    } else {
      this.resetFighterPosition(p1, -3.5, 1);
      this.resetFighterPosition(p2, 3.5, -1);
    }

    if (this.mode === 'training') {
      this.introElapsed = this.introDuration;
      this.phaseTimer = 0.85;
      this.p1IntroTriggered = true;
      this.p2IntroTriggered = true;
      p1.meter = 100;
      p2.meter = 100;
      this.bannerText = 'TRAINING DOJO — PRACTICE!';
    } else if (this.round === 1) {
      this.introElapsed = 0;
      this.introDuration = 4.25;
      this.phaseTimer = this.introDuration;
      this.p1IntroTriggered = false;
      this.p2IntroTriggered = false;
      this.clashDialogueSpoken = false;
      this.setupFighterEntrance(p1, -3.5, 1);
      this.setupFighterEntrance(p2, 3.5, -1);
      p2.rig.rootGroup.visible = false;
      this.camPosCurrent.set(p1.pos.x * 0.88, 1.65 + Math.max(0, p1.pos.y) * 0.72, 7.6 + Math.max(0, p1.pos.y) * 0.65);
      this.camLookCurrent.set(p1.pos.x, 1.08 + Math.max(0, p1.pos.y) * 0.7, 0);
      this.bannerText = `${p1.spec.name} ENTERS`;
      this.setContextualDialogue(p1, p2, 'intro', 2100);
    } else {
      this.introElapsed = 0;
      this.introDuration = 1.15;
      this.phaseTimer = this.introDuration;
      this.p1IntroTriggered = true;
      this.p2IntroTriggered = true;
      this.bannerText = `ROUND ${this.round}`;
    }
  }

  private setupFighterEntrance(f: FighterEntity, targetX: number, facing: number): void {
    const id = f.spec.id;
    f.facing = facing;
    f.state = 'entrance';
    f.isFlying = f.spec.canFly && (
      id === 'doctor_doomsday' ||
      id === 'scarlet_mystic' ||
      id === 'captain_marvel' ||
      id === 'vision' ||
      id === 'magneto'
    );

    if (id === 'doctor_doomsday') {
      f.pos.set(targetX, 4.9, 0);
    } else if (id === 'spider_man') {
      f.pos.set(f.side === 'p1' ? -11.4 : 11.4, 4.6, 0);
    } else if (id === 'thunderclad') {
      f.pos.set(targetX, 6.0, 0);
    } else if (id === 'hulk') {
      f.pos.set(f.side === 'p1' ? -10.2 : 10.2, 5.2, 0);
    } else if (id === 'captain_marvel') {
      f.pos.set(targetX - facing * 3.8, 5.4, 0);
    } else if (id === 'star_lord') {
      f.pos.set(f.side === 'p1' ? -9.6 : 9.6, 3.6, 0);
    } else if (id === 'venom') {
      f.pos.set(targetX, 5.0, 0);
    } else if (id === 'black_widow') {
      f.pos.set(targetX - facing * 0.9, 4.6, 0);
    } else if (id === 'scarlet_mystic' || id === 'magneto') {
      f.pos.set(targetX, 3.2, 0);
    } else if (id === 'vision') {
      f.pos.set(targetX, -0.75, 0);
    } else if (id === 'doctor_strange' || id === 'thanos') {
      f.pos.set(targetX - facing * 1.85, 0, 0);
    } else if (id === 'loki') {
      f.pos.set(targetX, 0, 0);
    } else if (id === 'black_panther' || id === 'wolverine') {
      f.pos.set(f.side === 'p1' ? -9.2 : 9.2, 2.5, 0);
    } else if (id === 'iron_vanguard' || id === 'vibra_sentinel' || id === 'deadpool') {
      f.pos.set(targetX - facing * 1.75, 0, 0);
    } else {
      f.pos.set(f.side === 'p1' ? -8.4 : 8.4, 0.35, 0);
    }

    f.vel.set(0, 0, 0);
    f.rig.rootGroup.position.copy(f.pos);
    f.rig.setEntranceProgress(0, this.elapsedTotal);
    f.rig.setAnimationState('entrance', null, 1, 'rightHand', f.isFlying);
  }

  private initZoneArmor(spec: FighterSpec): Record<ArmorZone, number> {
    const val = (p: FighterSpec['armorZones'][ArmorZone]) =>
      p === 'metal_armor' ? 100 : p === 'suit' ? 65 : 0;
    return {
      head: val(spec.armorZones.head),
      chest: val(spec.armorZones.chest),
      limbs: val(spec.armorZones.limbs),
    };
  }

  private resetFighterForRound(f: FighterEntity, x: number, facing: number): void {
    f.hp = f.spec.maxHp;
    f.guard = f.spec.maxGuard;
    f.alive = true;
    f.awakened = false;
    f.blockStartTime = -10;
    f.idleTime = 0;
    f.comboCount = 0;
    f.comboResetTimer = 0;
    f.stunTimer = 0;
    f.bleedTimer = 0;
    f.bleedDripTimer = 0;
    f.heldPickup = null;
    f.zoneArmor = this.initZoneArmor(f.spec);
    f.zoneWounded = { head: false, chest: false, limbs: false };
    f.rig.resetBattleDamage();
    f.rig.setRestraintVisual(null);
    f.rig.setHeldPickup(null);
    this.resetFighterPosition(f, x, facing);
  }

  private resetFighterPosition(f: FighterEntity, x: number, facing: number): void {
    f.isFlying = false;
    f.pos.set(x, 0, 0);
    f.vel.set(0, 0, 0);
    f.facing = facing;
    f.state = 'idle';
    f.stateTimer = 0;
    f.invulnTimer = 0;
    f.stunTimer = 0;
    f.activeAttack = null;
    f.attackElapsed = 0;
    f.attackHitConfirmed = false;
    f.projectileFired = false;
    f.bufferedAttack = null;
    f.rig.setRestraintVisual(null);
    f.rig.rootGroup.position.copy(f.pos);
    f.rig.rootGroup.visible = true;
    f.rig.setAnimationState('idle', null);
  }

  private createFighter(
    side: 'p1' | 'p2',
    id: FighterId,
    x: number,
    z: number,
    facing: number,
    visible = true,
    skin: AnimeSkinVariant = 'classic',
  ): FighterEntity {
    const spec = FIGHTERS[id];
    const rig = new FighterRig(spec, this.shadowTex!, skin);
    rig.rootGroup.position.set(x, 0, z);
    rig.rootGroup.visible = visible;
    this.scene.add(rig.rootGroup);

    return {
      side,
      spec,
      skin,
      rig,
      hp: spec.maxHp,
      guard: spec.maxGuard,
      meter: 25,
      alive: true,
      isFlying: false,
      awakened: false,
      blockStartTime: -10,
      idleTime: 0,
      pos: new THREE.Vector3(x, 0, z),
      vel: new THREE.Vector3(),
      facing,
      state: 'idle',
      stateTimer: 0,
      invulnTimer: 0,
      stunTimer: 0,
      bleedTimer: 0,
      bleedDripTimer: 0,
      heldPickup: null,
      zoneArmor: this.initZoneArmor(spec),
      zoneWounded: { head: false, chest: false, limbs: false },
      comboCount: 0,
      comboResetTimer: 0,
      activeAttack: null,
      attackElapsed: 0,
      attackHitConfirmed: false,
      projectileFired: false,
      bufferedAttack: null,
    };
  }

  private buildArenaScene(arenaId: ArenaId): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.arena = buildArena(
      this.scene,
      ARENAS[arenaId],
      maxAniso,
      this.graphics.preset,
      this.isSoftwareGl,
    );
  }

  private clearTeamsAndArena(): void {
    for (const f of [...this.p1Team, ...this.p2Team]) {
      this.scene.remove(f.rig.rootGroup);
      f.rig.dispose();
    }
    this.p1Team = [];
    this.p2Team = [];
    this.vfx?.clearProjectiles();
    if (this.arena) {
      this.arena.dispose();
      this.arena = null;
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width <= 1 || height <= 1) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as Partial<WebGL2RenderingContext>;
      if (typeof gl.fenceSync !== 'function' || typeof gl.getSyncParameter !== 'function') {
        this.frameId = window.setTimeout(cb, 32);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE!, 0);
      gl.flush?.();
      let polls = 0;
      const poll = () => {
        if (this.disposed) return;
        polls++;
        const status = sync && gl.getSyncParameter?.(sync, gl.SYNC_STATUS!);
        if (status === gl.UNSIGNALED && polls < 4) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync?.(sync);
          this.frameId = window.setTimeout(cb, 32);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = (now?: number) => {
      if (this.disposed) return;
      const ts = typeof now === 'number' ? now : performance.now();
      const rawDt = (ts - this.lastTimestamp) / 1000;
      this.lastTimestamp = ts;
      const maxStep = this.isSoftwareGl ? 0.1 : 0.05;
      const dt = Math.min(Math.max(rawDt, 0.001), maxStep);

      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      // Adaptive dynamic DPR scaler on hardware WebGL to hold 60 FPS smoothly
      if (!this.isSoftwareGl && !this.paused && rawDt < 0.1) {
        this.frameTimeSum += rawDt;
        this.frameTimeCount++;
        if (this.frameTimeCount >= 45) {
          const avgMs = (this.frameTimeSum / this.frameTimeCount) * 1000;
          this.frameTimeSum = 0;
          this.frameTimeCount = 0;
          const maxDpr = this.getMaxTargetDpr();
          if (avgMs > 19.5 && this.currentDprScale > 0.78) {
            this.currentDprScale = Math.max(0.75, this.currentDprScale - 0.15);
            this.renderer.setPixelRatio(this.currentDprScale);
          } else if (avgMs < 14.5 && this.currentDprScale < maxDpr) {
            this.currentDprScale = Math.min(maxDpr, this.currentDprScale + 0.1);
            this.renderer.setPixelRatio(this.currentDprScale);
          }
        }
      }

      if (!this.paused) {
        this.stepSimulation(dt);
      }

      // Bulletproof safeguard: ensure main scene always draws to screen framebuffer (null)
      if (this.renderer.getRenderTarget() !== null) {
        this.renderer.setRenderTarget(null);
      }
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        afterDraw(() => tick());
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(() => tick(), 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private stepSimulation(rawDt: number): void {
    if (this.impactFlashTimer > 0) {
      this.impactFlashTimer = Math.max(0, this.impactFlashTimer - rawDt);
    }
    if (this.cutInTimer > 0) {
      this.cutInTimer = Math.max(0, this.cutInTimer - rawDt);
      if (this.cutInTimer <= 0) {
        this.cutInEvent = null;
      }
    }

    let simDt = rawDt;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
      simDt = rawDt * 0.28;
    }

    this.elapsedTotal += simDt;
    this.arena?.update(this.elapsedTotal);

    if (this.showcaseMode) {
      this.stepShowcase(rawDt);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      this.updateCamera(rawDt);
      this.vfx?.update(rawDt * 0.25);
      this.emitHud();
      return;
    }

    const p1 = this.p1Team[this.p1ActiveIdx];
    const p2 = this.p2Team[this.p2ActiveIdx];
    if (!p1 || !p2) return;

    this.tagCooldownP1 = Math.max(0, this.tagCooldownP1 - simDt);
    this.tagCooldownP2 = Math.max(0, this.tagCooldownP2 - simDt);

    if (this.mode === '3v3') {
      this.regenBench(this.p1Team, this.p1ActiveIdx, simDt);
      this.regenBench(this.p2Team, this.p2ActiveIdx, simDt);
    }

    if (this.roundPhase === 'intro') {
      this.stepIntro(rawDt, simDt, p1, p2);
    } else if (this.roundPhase === 'fight') {
      if (this.mode === 'training') {
        this.roundTimer = 99;
        for (const f of [p1, p2]) {
          if (f.idleTime > 2.0 && f.hp < f.spec.maxHp) {
            f.hp = Math.min(f.spec.maxHp, f.hp + 260 * simDt);
          }
          f.meter = Math.min(100, f.meter + 14 * simDt);
        }
      } else {
        this.roundTimer = Math.max(0, this.roundTimer - simDt);
      }

      const p1Input = this.inputProvider();
      const nearestProjDist = this.getNearestIncomingProjectileDist(p2);
      const p2NearbyPickup = this.arena?.findNearestPickup(p2.pos.x, 1.75) ?? null;
      const p2Input = this.ai.computeInput(
        simDt,
        this.matchConfig.difficulty,
        {
          distance: Math.abs(p1.pos.x - p2.pos.x),
          dx: p1.pos.x - p2.pos.x,
          dz: 0,
          selfHpRatio: p2.hp / p2.spec.maxHp,
          selfGuardRatio: p2.guard / p2.spec.maxGuard,
          selfMeter: p2.meter,
          selfState: p2.state,
          selfCanFly: p2.spec.canFly,
          selfIsFlying: p2.isFlying,
          selfY: p2.pos.y,
          opponentY: p1.pos.y,
          opponentIsFlying: p1.isFlying,
          opponentState: p1.state,
          opponentAttacking:
            p1.state === 'attack_startup' || p1.state === 'attack_active',
          incomingProjectileDist: nearestProjDist,
          canTag: this.hasLivingReserve(this.p2Team, this.p2ActiveIdx),
          tagCooldown: this.tagCooldownP2,
          is3v3: this.mode === '3v3',
          weaponStyle: p2.spec.weapon,
          nearbyPickup: p2NearbyPickup,
          hasHeldPickup: p2.heldPickup !== null,
          finishWindowActive: false,
          aiCanFinish: false,
        },
        this.nimSettings,
      );

      if (this.mode === '3v3') {
        if (p1Input.tagPressed && this.tagCooldownP1 <= 0 && this.canControl(p1)) {
          this.performTagSwitch('p1');
        }
        if (p2Input.tagPressed && this.tagCooldownP2 <= 0 && this.canControl(p2)) {
          this.performTagSwitch('p2');
        }
      }

      const activeP1 = this.p1Team[this.p1ActiveIdx];
      const activeP2 = this.p2Team[this.p2ActiveIdx];

      this.updateFighter(activeP1, activeP2, p1Input, simDt);
      this.updateFighter(activeP2, activeP1, p2Input, simDt);
      this.resolvePushboxes(activeP1, activeP2);
      this.resolveAttackHitboxes(activeP1, activeP2);
      this.resolveAttackHitboxes(activeP2, activeP1);
      this.resolveProjectiles(activeP1, activeP2);

      // Mid-match contextual rivalry banter once an active fighter drops under 60% HP
      if (
        !this.clashDialogueSpoken &&
        this.roundPhase === 'fight' &&
        (activeP1.hp / activeP1.spec.maxHp < 0.6 || activeP2.hp / activeP2.spec.maxHp < 0.6)
      ) {
        this.clashDialogueSpoken = true;
        const speaker = activeP1.hp / activeP1.spec.maxHp >= activeP2.hp / activeP2.spec.maxHp ? activeP1 : activeP2;
        const opp = speaker === activeP1 ? activeP2 : activeP1;
        this.setContextualDialogue(speaker, opp, 'clash', 3200);
      }

      if (
        this.roundPhase === 'fight' &&
        (!activeP1.alive || !activeP2.alive || this.roundTimer <= 0)
      ) {
        this.handleCombatKnockoutOrTimeout(activeP1, activeP2);
      }
    } else if (this.roundPhase === 'finish_him') {
      this.phaseTimer -= rawDt;
      const winner = this.finisherWinnerSide === 'p2' ? p2 : p1;
      const victim = winner === p1 ? p2 : p1;
      victim.state = 'groggy';
      victim.vel.x *= Math.pow(0.04, simDt);
      winner.state = 'idle';
      winner.vel.x *= Math.pow(0.04, simDt);

      const p1Input = this.inputProvider();
      const p2Input = this.ai.computeInput(
        simDt,
        this.matchConfig.difficulty,
        {
          distance: Math.abs(p1.pos.x - p2.pos.x),
          dx: p1.pos.x - p2.pos.x,
          dz: 0,
          selfHpRatio: p2.hp / p2.spec.maxHp,
          selfGuardRatio: p2.guard / p2.spec.maxGuard,
          selfMeter: p2.meter,
          selfState: p2.state,
          selfCanFly: p2.spec.canFly,
          selfIsFlying: p2.isFlying,
          selfY: p2.pos.y,
          opponentY: p1.pos.y,
          opponentIsFlying: p1.isFlying,
          opponentState: p1.state,
          opponentAttacking: false,
          incomingProjectileDist: -1,
          canTag: false,
          tagCooldown: 9,
          is3v3: this.mode === '3v3',
          weaponStyle: p2.spec.weapon,
          nearbyPickup: null,
          hasHeldPickup: p2.heldPickup !== null,
          finishWindowActive: true,
          aiCanFinish: this.finisherWinnerSide === 'p2',
        },
        this.nimSettings,
      );

      this.stepFighterPhysicsOnly(winner, simDt);
      this.stepFighterPhysicsOnly(victim, simDt);
      this.stepFighterRigOnly(winner, victim, simDt);
      this.stepFighterRigOnly(victim, winner, simDt);

      if (
        (this.finisherWinnerSide === 'p1' && p1Input.finisherPressed) ||
        (this.finisherWinnerSide === 'p2' && p2Input.finisherPressed)
      ) {
        this.startFinisherSequence(winner, victim);
      } else if (this.phaseTimer <= 0) {
        victim.hp = 0;
        victim.alive = false;
        victim.state = 'ko';
        if (winner.side === 'p1') this.kosByP1++;
        this.sound.playKO();
        this.finalizeKnockoutBanner(p1, p2);
      }
    } else if (this.roundPhase === 'finisher_anim') {
      this.stepFinisherSequence(rawDt, simDt, p1, p2);
    } else if (this.roundPhase === 'ko_wait') {
      this.phaseTimer -= rawDt;
      this.stepFighterPhysicsOnly(p1, simDt);
      this.stepFighterPhysicsOnly(p2, simDt);
      this.stepFighterRigOnly(p1, p2, simDt);
      this.stepFighterRigOnly(p2, p1, simDt);

      if (this.phaseTimer <= 0) {
        this.advanceAfterKo(p1, p2);
      }
    } else if (this.roundPhase === 'exit_anim') {
      this.stepExitAnim(rawDt, simDt, p1, p2);
    } else if (this.roundPhase === 'match_over') {
      this.stepFighterRigOnly(p1, p2, simDt);
      this.stepFighterRigOnly(p2, p1, simDt);
    }

    this.vfx?.update(simDt);
    this.updateCamera(rawDt);

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.045) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private stepIntro(rawDt: number, simDt: number, p1: FighterEntity, p2: FighterEntity): void {
    this.phaseTimer -= rawDt;
    this.introElapsed += rawDt;

    if (this.round === 1) {
      this.p1IntroTriggered = this.advanceEntranceFighter(
        p1,
        this.introElapsed,
        this.p1IntroTriggered,
        -3.5,
      );

      const p2LocalT = this.introElapsed - 1.9;
      if (p2LocalT >= 0 && !this.p2IntroTriggered && this.introElapsed < 3.75) {
        this.bannerText = `${p2.spec.name} ENTERS`;
        this.setContextualDialogue(p2, p1, 'intro', 2100);
      }
      if (p2LocalT >= 0) {
        this.p2IntroTriggered = this.advanceEntranceFighter(
          p2,
          p2LocalT,
          this.p2IntroTriggered,
          3.5,
        );
      } else {
        p2.rig.rootGroup.visible = false;
      }

      if (this.introElapsed >= 3.8) {
        this.bannerText = 'FIGHT!';
        if (!this.clashDialogueSpoken) {
          this.clashDialogueSpoken = true;
        }
      }

      this.stepFighterRigOnly(p1, p2, simDt);
      if (p2LocalT >= 0) {
        this.stepFighterRigOnly(p2, p1, simDt);
      }
    } else {
      if (this.phaseTimer <= 0.35) {
        this.bannerText = 'FIGHT!';
      }
      this.stepFighterRigOnly(p1, p2, simDt);
      this.stepFighterRigOnly(p2, p1, simDt);
    }

    if (this.phaseTimer <= 0) {
      this.roundPhase = 'fight';
      this.bannerText = null;
      p1.rig.rootGroup.visible = true;
      p2.rig.rootGroup.visible = true;
      p1.rig.clearAuraProps();
      p2.rig.clearAuraProps();
      if (p1.state === 'entrance') p1.state = p1.isFlying ? 'jump' : 'idle';
      if (p2.state === 'entrance') p2.state = p2.isFlying ? 'jump' : 'idle';
    }
  }

  private advanceEntranceFighter(
    f: FighterEntity,
    localT: number,
    triggered: boolean,
    targetX: number,
  ): boolean {
    if (localT < 0) return triggered;

    const id = f.spec.id;
    const facing = f.facing;
    const isPortalHide = (id === 'doctor_strange' || id === 'thanos' || id === 'loki') && localT < 0.08;
    f.rig.rootGroup.visible = !isPortalHide;

    const progress = THREE.MathUtils.clamp(localT / 1.75, 0, 1);
    const easeOut = 1 - Math.pow(1 - progress, 3);
    const moveT = THREE.MathUtils.clamp(localT / 1.25, 0, 1);
    const moveEase = 1 - Math.pow(1 - moveT, 3);
    const hoverFinalY = f.isFlying ? 0.72 : 0;

    if (id === 'iron_vanguard') {
      // Steps forward in dark Stark undersuit as Mark-85 nanotech armor pieces fly onto him
      f.pos.set(THREE.MathUtils.lerp(targetX - facing * 1.75, targetX, moveEase), 0, 0);
    } else if (id === 'doctor_doomsday') {
      // Floats imperiously down from the sky while horned Doombots materialize, bow & vanish
      f.pos.set(targetX, THREE.MathUtils.lerp(3.65, hoverFinalY, easeOut), 0);
    } else if (id === 'spider_man') {
      // Sweeps down along a taut 3D web pendulum into signature crouch
      const swingStart = f.side === 'p1' ? -8.4 : 8.4;
      const swingT = THREE.MathUtils.clamp(localT / 1.15, 0, 1);
      const sEase = 1 - Math.pow(1 - swingT, 2.5);
      const arc = Math.sin(swingT * Math.PI) * 0.65;
      f.pos.set(
        THREE.MathUtils.lerp(swingStart, targetX, sEase),
        THREE.MathUtils.lerp(2.65, 0, sEase) - arc * 0.25,
        0,
      );
      if (f.pos.y < 0) f.pos.y = 0;
    } else if (id === 'thunderclad') {
      // Bifrost skyfall crash slam
      const slamT = THREE.MathUtils.clamp(localT / 0.62, 0, 1);
      f.pos.set(targetX, THREE.MathUtils.lerp(6.0, 0, slamT * slamT), 0);
    } else if (id === 'vibra_sentinel') {
      // Strides forward catching Vibranium shield mid-air
      f.pos.set(THREE.MathUtils.lerp(targetX - facing * 1.75, targetX, moveEase), 0, 0);
    } else if (id === 'scarlet_mystic' || id === 'magneto') {
      // Levitating descent framed by Chaos mandalas or orbiting steel girders
      f.pos.set(targetX, THREE.MathUtils.lerp(3.2, hoverFinalY, easeOut), 0);
    } else if (id === 'hulk') {
      // Massive parabolic meteor leap into shattering boulder crater
      const leapT = THREE.MathUtils.clamp(localT / 0.68, 0, 1);
      const startX = f.side === 'p1' ? -10.2 : 10.2;
      f.pos.set(THREE.MathUtils.lerp(startX, targetX, leapT), THREE.MathUtils.lerp(5.2, 0, leapT * leapT), 0);
    } else if (id === 'black_panther' || id === 'wolverine') {
      // Feral acrobatic pounce into crouch / claw unsheathe
      const pounceT = THREE.MathUtils.clamp(localT / 0.85, 0, 1);
      const startX = f.side === 'p1' ? -9.2 : 9.2;
      f.pos.set(
        THREE.MathUtils.lerp(startX, targetX, 1 - Math.pow(1 - pounceT, 2)),
        THREE.MathUtils.lerp(2.5, 0, pounceT) + Math.sin(pounceT * Math.PI) * 0.9,
        0,
      );
    } else if (id === 'doctor_strange' || id === 'thanos') {
      // Steps out of golden Sling-Ring / Space-Stone portal
      f.pos.set(THREE.MathUtils.lerp(targetX - facing * 1.85, targetX, moveEase), 0, 0);
    } else if (id === 'captain_marvel') {
      // Diagonal binary photon comet dive
      const diveT = THREE.MathUtils.clamp(localT / 0.88, 0, 1);
      f.pos.set(
        THREE.MathUtils.lerp(targetX - facing * 3.8, targetX, 1 - Math.pow(1 - diveT, 2.6)),
        THREE.MathUtils.lerp(5.4, hoverFinalY, diveT),
        0,
      );
    } else if (id === 'black_widow') {
      // Drops down cyan grapple cable into low roll
      const dropT = THREE.MathUtils.clamp(localT / 0.88, 0, 1);
      f.pos.set(
        THREE.MathUtils.lerp(targetX - facing * 0.9, targetX, dropT),
        THREE.MathUtils.lerp(4.6, 0, dropT),
        0,
      );
    } else if (id === 'vision') {
      // Phases vertically upward through the arena stone floor into serene hover
      f.pos.set(targetX, THREE.MathUtils.lerp(-0.75, hoverFinalY, easeOut), 0);
    } else if (id === 'deadpool') {
      // Casual fifth-wall strut toward duel spot
      f.pos.set(THREE.MathUtils.lerp(targetX - facing * 1.75, targetX, moveEase), 0, 0);
    } else if (id === 'star_lord') {
      // Diagonal rocket-boot glide
      const glideT = THREE.MathUtils.clamp(localT / 1.05, 0, 1);
      const startX = f.side === 'p1' ? -9.6 : 9.6;
      f.pos.set(
        THREE.MathUtils.lerp(startX, targetX, 1 - Math.pow(1 - glideT, 2.4)),
        THREE.MathUtils.lerp(3.6, 0, glideT),
        0,
      );
    } else if (id === 'loki') {
      // Emerald illusion coalesce in place
      f.pos.set(targetX, 0, 0);
    } else if (id === 'venom') {
      // Ceiling drop slam with symbiote tendrils
      const dropT = THREE.MathUtils.clamp(localT / 0.65, 0, 1);
      f.pos.set(targetX, THREE.MathUtils.lerp(5.0, 0, dropT * dropT), 0);
    } else {
      // Winter Soldier tactical sprint & EMP fist punch
      const sprintT = THREE.MathUtils.clamp(localT / 0.9, 0, 1);
      const startX = f.side === 'p1' ? -8.4 : 8.4;
      f.pos.set(THREE.MathUtils.lerp(startX, targetX, 1 - Math.pow(1 - sprintT, 3)), Math.sin(sprintT * Math.PI) * 0.65, 0);
    }

    f.rig.rootGroup.position.copy(f.pos);
    f.rig.setEntranceProgress(progress, this.elapsedTotal);

    const triggerAt =
      id === 'doctor_strange' || id === 'thanos' || id === 'loki'
        ? 0.1
        : id === 'doctor_doomsday'
          ? 0.18
          : id === 'iron_vanguard'
            ? 0.85
            : 0.55;

    if (!triggered && localT >= triggerAt) {
      triggered = true;
      this.sound.playEntrance(f.spec.entranceStyle);
      const fxColor = f.spec.palette.emissive;

      if (id === 'thunderclad') {
        _vecA.set(targetX, 0.05, 0);
        this.vfx?.spawnLightningStrike(_vecA, fxColor, 1.45);
        this.shakeIntensity = 0.34;
      } else if (id === 'doctor_strange' || id === 'thanos' || id === 'loki') {
        _vecA.set(targetX - facing * 0.5, 1.25, 0);
        this.vfx?.spawnPortalEffect(_vecA, fxColor);
      } else if (id === 'doctor_doomsday') {
        _vecA.set(targetX, 0.12, 0);
        this.vfx?.spawnShockwave(_vecA, '#4ade80', 4.2, true);
        this.vfx?.spawnImpactBurst(_vecA, '#22c55e', 20, 7.5, 0.52);
      } else if (id === 'iron_vanguard') {
        _vecA.set(targetX, 1.22, 0);
        this.vfx?.spawnShockwave(_vecA, '#38bdf8', 3.4, false);
        this.vfx?.spawnImpactBurst(_vecA, '#f59e0b', 22, 8.8, 0.45);
        this.shakeIntensity = 0.18;
      } else if (id === 'hulk' || id === 'venom' || id === 'captain_marvel') {
        _vecA.set(targetX, 0.08, 0);
        this.vfx?.spawnShockwave(_vecA, fxColor, id === 'hulk' ? 4.8 : 3.6, true);
        this.vfx?.spawnImpactBurst(_vecA, fxColor, 20, 9.0, 0.5);
        this.shakeIntensity = id === 'hulk' ? 0.38 : 0.24;
      } else if (id === 'wolverine' || id === 'black_panther') {
        _vecA.set(targetX, 1.25, 0);
        this.vfx?.spawnSlashArc(_vecA, f.facing, fxColor, 1.35, 0.35);
        this.vfx?.spawnImpactBurst(_vecA, fxColor, 14, 6.2, 0.38);
      } else {
        _vecA.set(targetX, 0.85, 0);
        this.vfx?.spawnImpactBurst(_vecA, fxColor, 16, 6.8, 0.44);
      }

      if (this.arena) {
        this.arena.flashLight.color.set(fxColor);
        this.arena.flashLight.position.set(targetX, 1.8, 0.4);
        this.arena.flashLight.intensity = 7.5;
      }
    }

    if (localT >= 1.76) {
      f.state = f.isFlying ? 'jump' : 'idle';
    } else {
      f.state = 'entrance';
    }

    return triggered;
  }

  private stepExitAnim(
    rawDt: number,
    simDt: number,
    p1: FighterEntity,
    p2: FighterEntity,
  ): void {
    this.phaseTimer -= rawDt;
    const t = THREE.MathUtils.clamp((this.exitDuration - this.phaseTimer) / this.exitDuration, 0, 1);
    const winner = this.exitWinnerSide === 'p2' ? p2 : p1;
    const loser = winner === p1 ? p2 : p1;
    const id = winner.spec.id;
    const fxColor = winner.spec.palette.emissive;

    winner.state = 'victory';
    winner.rig.setExitProgress(t, this.elapsedTotal);

    if (
      id === 'iron_vanguard' ||
      id === 'captain_marvel' ||
      id === 'doctor_doomsday' ||
      id === 'scarlet_mystic' ||
      id === 'vision' ||
      id === 'magneto' ||
      id === 'star_lord'
    ) {
      winner.isFlying = true;
      winner.pos.y = THREE.MathUtils.lerp(0.15, 0.95, Math.min(1, t * 1.6));
      winner.rig.rootGroup.position.copy(winner.pos);
    } else if (id === 'spider_man' && t > 0.55) {
      const zipT = (t - 0.55) / 0.45;
      winner.pos.y = THREE.MathUtils.lerp(0, 1.6, zipT * zipT);
      winner.rig.rootGroup.position.copy(winner.pos);
    }

    if (!this.exitEffectsFired && t >= 0.35) {
      this.exitEffectsFired = true;
      _vecA.set(winner.pos.x, winner.pos.y + 1.15, 0);
      if (id === 'thunderclad') {
        this.vfx?.spawnLightningStrike(winner.pos, fxColor, 1.6);
      } else if (id === 'doctor_strange' || id === 'loki' || id === 'scarlet_mystic') {
        this.vfx?.spawnPortalEffect(_vecA, fxColor);
      } else if (id === 'thanos') {
        this.vfx?.spawnShockwave(_vecA, '#facc15', 5.8, false);
        this.vfx?.spawnImpactBurst(_vecA, '#facc15', 30, 11.0, 0.56);
      } else if (id === 'hulk' || id === 'venom') {
        this.vfx?.spawnShockwave(winner.pos, fxColor, 4.8, true);
        this.shakeIntensity = 0.36;
      } else {
        this.vfx?.spawnShockwave(_vecA, fxColor, 4.0, false);
        this.vfx?.spawnImpactBurst(_vecA, fxColor, 20, 8.5, 0.48);
      }
      this.sound.playEnergyBlast(true, winner.spec.weapon);
    }

    this.stepFighterRigOnly(winner, loser, simDt);
    this.stepFighterRigOnly(loser, winner, simDt);

    if (this.phaseTimer <= 0) {
      winner.rig.clearAuraProps();
      this.roundPhase = 'match_over';
      const finalWinner: 'p1' | 'p2' | 'draw' =
        this.p1Wins > this.p2Wins ? 'p1' : this.p2Wins > this.p1Wins ? 'p2' : 'draw';
      const winnerFighterId = finalWinner === 'p2' ? p2.spec.id : p1.spec.id;
      const p1AliveTeam = this.p1Team.reduce((sum, m) => sum + Math.max(0, m.hp), 0);
      const p1MaxTeam = Math.max(1, this.p1Team.reduce((sum, m) => sum + m.spec.maxHp, 0));
      const hpPct = p1AliveTeam / p1MaxTeam;
      const gradeScore =
        (finalWinner === 'p1' ? 50 : 10) +
        Math.round(hpPct * 25) +
        Math.min(15, this.maxComboP1 * 2) +
        Math.min(10, this.parriesByP1 * 5);
      const grade: MatchResultSummary['grade'] =
        gradeScore >= 86 ? 'S+' : gradeScore >= 72 ? 'S' : gradeScore >= 54 ? 'A' : 'B';

      this.bannerText =
        finalWinner === 'p1' ? 'VICTORY!' : finalWinner === 'p2' ? `${p2.spec.name} WINS` : 'DRAW';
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

  private stepShowcase(dt: number): void {
    const p1 = this.p1Team[0];
    const p2 = this.p2Team[0];
    if (p1 && p2) {
      const p1Hover = p1.spec.canFly ? 0.68 + Math.sin(this.elapsedTotal * 2.1) * 0.14 : 0;
      const p2Hover = p2.spec.canFly ? 0.68 + Math.sin(this.elapsedTotal * 2.1 + 1.4) * 0.14 : 0;
      p1.pos.y = p1Hover;
      p2.pos.y = p2Hover;
      p1.rig.rootGroup.position.copy(p1.pos);
      p2.rig.rootGroup.position.copy(p2.pos);
      p1.rig.setAnimationState('idle', null, 1, 'rightHand', p1.spec.canFly);
      p2.rig.setAnimationState('idle', null, 1, 'rightHand', p2.spec.canFly);
      p1.rig.update(dt, Math.PI / 2, p1Hover, false, 0, p1.spec.canFly);
      p2.rig.update(dt, -Math.PI / 2, p2Hover, false, 0, p2.spec.canFly);
    }
    this.vfx?.update(dt);
    this.arena?.updateShadowFocus(0);
    const sway = Math.sin(this.elapsedTotal * 0.35) * 1.45;
    this.camera.position.set(
      THREE.MathUtils.damp(this.camera.position.x, sway, 3.5, dt),
      THREE.MathUtils.damp(this.camera.position.y, 2.08, 3.5, dt),
      THREE.MathUtils.damp(this.camera.position.z, 10.8, 3.5, dt),
    );
    this.camera.lookAt(0, 1.08, 0);
  }

  private regenBench(team: FighterEntity[], activeIdx: number, dt: number): void {
    for (let i = 0; i < team.length; i++) {
      if (i === activeIdx) continue;
      const f = team[i];
      if (!f.alive) continue;
      const cap = f.spec.maxHp * 0.78;
      if (f.hp < cap) {
        f.hp = Math.min(cap, f.hp + 10 * dt);
      }
      f.guard = Math.min(f.spec.maxGuard, f.guard + 12 * dt);
    }
  }

  private hasLivingReserve(team: FighterEntity[], activeIdx: number): boolean {
    return team.some((f, i) => i !== activeIdx && f.alive);
  }

  private performTagSwitch(side: 'p1' | 'p2'): void {
    const team = side === 'p1' ? this.p1Team : this.p2Team;
    const currentIdx = side === 'p1' ? this.p1ActiveIdx : this.p2ActiveIdx;
    const nextIdx = team.findIndex((f, idx) => idx !== currentIdx && f.alive);
    if (nextIdx === -1) return;

    const outgoing = team[currentIdx];
    const incoming = team[nextIdx];

    outgoing.rig.rootGroup.visible = false;
    incoming.isFlying = false;
    incoming.pos.set(outgoing.pos.x, 0, 0);
    incoming.vel.set(outgoing.facing * 5.5, 0, 0);
    incoming.facing = outgoing.facing;
    incoming.state = 'tag_in';
    incoming.stateTimer = 0.25;
    incoming.invulnTimer = 0.35;
    incoming.activeAttack = null;
    incoming.rig.rootGroup.position.copy(incoming.pos);
    incoming.rig.rootGroup.visible = true;

    if (side === 'p1') {
      this.p1ActiveIdx = nextIdx;
      this.tagCooldownP1 = 3.5;
    } else {
      this.p2ActiveIdx = nextIdx;
      this.tagCooldownP2 = 3.5;
    }

    _vecA.copy(incoming.pos).setY(0.95);
    this.vfx?.spawnShockwave(_vecA, incoming.spec.palette.emissive, 3.4, true);
    this.vfx?.spawnImpactBurst(_vecA, incoming.spec.palette.emissive, 16, 8);
    this.sound.playTag();
  }

  private canControl(f: FighterEntity): boolean {
    return f.state === 'idle' || f.state === 'move' || f.state === 'block';
  }

  private updateFighter(
    f: FighterEntity,
    opp: FighterEntity,
    input: InputSnapshot,
    dt: number,
  ): void {
    if (!f.alive) {
      this.stepFighterPhysicsOnly(f, dt);
      this.stepFighterRigOnly(f, opp, dt);
      return;
    }

    f.idleTime += dt;

    // Anime Awakening Overdrive when HP drops below 35%
    if (!f.awakened && f.hp > 0 && f.hp / f.spec.maxHp < 0.35 && this.roundPhase === 'fight') {
      f.awakened = true;
      f.meter = Math.min(100, f.meter + 25);
      _vecA.set(f.pos.x, f.pos.y + 1.15, 0);
      this.vfx?.spawnShockwave(_vecA, f.spec.palette.emissive, 4.4, false);
      this.vfx?.spawnImpactBurst(_vecA, '#fde047', 22, 9.5, 0.52);
      this.sound.playTag();
      this.emitProjectedPopup(
        _vecA.clone().setY(f.pos.y + 1.75),
        'AWAKENED!',
        'awaken',
        f.side,
        '覚醒 OVERDRIVE',
      );
    }

    // Ongoing bleed drips from open unarmored / armor-broken wounds
    if (f.bleedTimer > 0) {
      f.bleedTimer = Math.max(0, f.bleedTimer - dt);
      f.bleedDripTimer -= dt;
      if (f.bleedDripTimer <= 0) {
        f.bleedDripTimer = 0.85;
        this.vfx?.spawnFloorBlood(f.pos.x, 0.44);
        if (f.hp > 6) {
          f.hp = Math.max(5, f.hp - 2);
        }
      }
    }

    if (f.comboResetTimer > 0) {
      f.comboResetTimer -= dt;
      if (f.comboResetTimer <= 0) {
        f.comboCount = 0;
      }
    }

    if (f.invulnTimer > 0) {
      f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    }

    if (f.state !== 'block' && f.state !== 'blockstun' && f.state !== 'guard_break') {
      f.guard = Math.min(f.spec.maxGuard, f.guard + 9 * dt);
    }

    if (this.canControl(f) || f.state === 'jump') {
      const dx = opp.pos.x - f.pos.x;
      if (Math.abs(dx) > 0.1) {
        f.facing = dx >= 0 ? 1 : -1;
      }
    }

    const isAirborne = f.pos.y > 0.02 || f.vel.y > 0;

    if (f.state === 'stunned') {
      f.stunTimer -= dt;
      f.vel.x *= Math.pow(0.05, dt);
      if (f.stunTimer <= 0) {
        f.rig.setRestraintVisual(null);
        f.state = isAirborne ? 'jump' : 'idle';
      }
    } else if (
      f.state === 'attack_startup' ||
      f.state === 'attack_active' ||
      f.state === 'attack_recovery'
    ) {
      const move = f.activeAttack ? f.spec.moves[f.activeAttack] : null;
      if (!move) {
        f.state = 'idle';
      } else {
        const wanted = this.getRequestedAttack(input, f, isAirborne);
        if (wanted && move.canChainTo?.includes(wanted)) {
          f.bufferedAttack = wanted;
        }

        f.attackElapsed += dt;
        const activeStart = move.startup;
        const recoveryStart = move.startup + move.active;
        const totalEnd = recoveryStart + move.recovery;

        if (f.attackElapsed < activeStart) {
          f.state = 'attack_startup';
        } else if (f.attackElapsed < recoveryStart) {
          if (f.state !== 'attack_active') {
            f.state = 'attack_active';
            if (move.lungeSpeed) {
              f.vel.x = f.facing * move.lungeSpeed;
            }
            if (
              move.id === 'special' &&
              (f.spec.specialKind === 'portal_ambush' ||
                f.spec.specialKind === 'katana_blink' ||
                f.spec.specialKind === 'illusion_swap')
            ) {
              const targetX = THREE.MathUtils.clamp(
                opp.pos.x - opp.facing * 1.45,
                -(ARENAS[this.matchConfig.arenaId].boundaryRadius - 1.2),
                ARENAS[this.matchConfig.arenaId].boundaryRadius - 1.2,
              );
              this.vfx?.spawnTwinPortals(f.pos.x, targetX, f.spec.palette.emissive);
              if (f.spec.specialKind !== 'portal_ambush' || Math.abs(f.pos.x - opp.pos.x) > 3.2) {
                f.pos.x = targetX;
                f.facing = opp.pos.x >= f.pos.x ? 1 : -1;
              }
            }
            if (move.isProjectile && !f.projectileFired) {
              f.projectileFired = true;
              if (f.spec.weapon === 'shield' && move.id === 'special') {
                f.rig.setShieldTemporarilyThrown(0.62);
              }
              this.fireProjectile(f, opp, move);
            }
            if (move.id === 'special' || move.id === 'ultimate') {
              this.sound.playEnergyBlast(move.id === 'ultimate', f.spec.weapon);
              const fxColor = move.projectileColor ?? f.spec.palette.emissive;
              if (!move.isProjectile && f.spec.weapon === 'hammer') {
                _vecC.copy(f.pos).add(new THREE.Vector3(f.facing * 1.6, 0, 0));
                this.vfx?.spawnLightningStrike(_vecC, fxColor, move.id === 'ultimate' ? 1.55 : 1.05);
              } else if (!move.isProjectile) {
                _vecC.copy(f.pos).setY(1.0);
                this.vfx?.spawnShockwave(_vecC, fxColor, move.id === 'ultimate' ? 4.8 : 3.2, true);
              }
              if (this.arena) {
                this.arena.flashLight.color.set(fxColor);
                this.arena.flashLight.position.copy(f.pos).setY(1.8);
                this.arena.flashLight.intensity = move.id === 'ultimate' ? 11 : 6;
              }
            } else {
              this.sound.playSwing(move.id === 'heavy' || move.id === 'combo_finisher');
              if (move.id === 'heavy' || move.id === 'combo_finisher' || move.id === 'light_3') {
                f.rig.getBoneWorldPosition(move.hitboxBone, _vecC);
                this.vfx?.spawnSlashArc(
                  _vecC,
                  f.facing,
                  move.projectileColor ?? f.spec.palette.emissive,
                  move.id === 'combo_finisher' ? 1.35 : 1.05,
                  move.id === 'light_3' ? 0.1 : 0.42,
                );
              }
            }
          }

          if (f.attackHitConfirmed && f.bufferedAttack) {
            const nextMove = f.bufferedAttack;
            f.bufferedAttack = null;
            this.startAttack(f, nextMove);
            return;
          }
        } else if (f.attackElapsed < totalEnd) {
          f.state = 'attack_recovery';
          if (f.bufferedAttack && (f.attackHitConfirmed || f.attackElapsed > recoveryStart + 0.06)) {
            const nextMove = f.bufferedAttack;
            f.bufferedAttack = null;
            this.startAttack(f, nextMove);
            return;
          }
        } else {
          f.state = isAirborne ? 'jump' : 'idle';
          f.activeAttack = null;
          f.bufferedAttack = null;
        }
      }
    } else if (
      f.state === 'hitstun' ||
      f.state === 'blockstun' ||
      f.state === 'guard_break' ||
      f.state === 'dodge' ||
      f.state === 'knockdown' ||
      f.state === 'tag_in'
    ) {
      f.stateTimer -= dt;
      if (f.stateTimer <= 0) {
        if (f.state === 'knockdown') {
          f.invulnTimer = 0.35;
        }
        f.state = isAirborne ? 'jump' : 'idle';
      }
    } else {
      // Pick up ground debris/materials when standing near them
      if (input.pickupPressed && this.canControl(f) && !f.heldPickup && this.arena) {
        const grabbed = this.arena.collectNearestPickup(f.pos.x, 1.75);
        if (grabbed) {
          f.heldPickup = grabbed.kind;
          f.rig.setHeldPickup(grabbed.kind);
          this.sound.playTag();
          this.emitProjectedPopup(
            _vecA.set(f.pos.x, f.pos.y + 1.65, 0),
            grabbed.kind.replace('_', ' ').toUpperCase(),
            'heavy',
            f.side,
            'PICKED UP',
          );
        }
      }

      // Superhero Flight Toggle / Mid-Air Hover Ignition
      if (f.spec.canFly && input.flyTogglePressed) {
        if (!f.isFlying) {
          f.isFlying = true;
          f.vel.y = Math.max(f.vel.y, 5.2);
          f.state = 'jump';
          _vecA.copy(f.pos).setY(Math.max(0.25, f.pos.y));
          this.vfx?.spawnImpactBurst(_vecA, f.spec.palette.emissive, 10, 6, 0.36);
          this.sound.playDodge();
        } else {
          f.isFlying = false;
        }
      } else if (f.spec.canFly && !f.isFlying && f.pos.y > 0.72 && input.jumpHeld && f.vel.y < 1.2) {
        f.isFlying = true;
        f.vel.y = 2.4;
      }

      const attackReq = this.getRequestedAttack(input, f, isAirborne && !f.isFlying);
      const holdingBack = input.moveX * f.facing < -0.35;
      const opponentThreatening =
        (opp.state === 'attack_startup' || opp.state === 'attack_active') &&
        Math.abs(opp.pos.x - f.pos.x) < 3.4;

      if (attackReq) {
        this.startAttack(f, attackReq);
      } else if (input.dodgePressed && (!isAirborne || f.isFlying)) {
        f.state = 'dodge';
        f.stateTimer = 0.28;
        f.invulnTimer = 0.27;
        const dashDir = Math.abs(input.moveX) > 0.15 ? Math.sign(input.moveX) : -f.facing;
        f.vel.x = dashDir * f.spec.dodgeSpeed * (f.isFlying ? 1.12 : 1.0);
        _vecA.copy(f.pos).setY(f.pos.y + 0.45);
        this.vfx?.spawnImpactBurst(_vecA, f.spec.palette.emissive, 10, 5, 0.38);
        this.sound.playDodge();
      } else if ((input.blockHeld || (holdingBack && opponentThreatening)) && !isAirborne && !f.isFlying) {
        if (f.state !== 'block') {
          f.blockStartTime = this.elapsedTotal;
        }
        f.state = 'block';
        f.vel.x *= 0.7;
      } else if (f.isFlying) {
        // Free 2D Aerial Flight (horizontal boost + hover ascent/descent)
        const flySpeed = f.spec.walkSpeed * 1.24 * (f.awakened ? 1.12 : 1.0);
        if (Math.abs(input.moveX) > 0.08) {
          f.vel.x = THREE.MathUtils.damp(f.vel.x, input.moveX * flySpeed, 12, dt);
        } else {
          f.vel.x *= Math.pow(0.08, dt);
        }

        const ascend = input.jumpHeld || input.moveZ < -0.35;
        const descend = input.moveZ > 0.35;
        let targetVy = Math.sin(this.elapsedTotal * 3.4 + (f.side === 'p1' ? 0 : 2.1)) * 0.42;
        if (ascend) {
          targetVy = f.pos.y < 3.65 ? 5.8 : 0;
        } else if (descend) {
          targetVy = -6.0;
        } else if (f.pos.y < 0.75) {
          targetVy = 3.2;
        }
        f.vel.y = THREE.MathUtils.damp(f.vel.y, targetVy, 12, dt);
        f.state = 'jump';
      } else {
        const moveMult = f.awakened ? 1.12 : 1.0;
        if (Math.abs(input.moveX) > 0.08) {
          f.vel.x = input.moveX * f.spec.walkSpeed * moveMult;
          if (!isAirborne) f.state = 'move';
        } else {
          f.vel.x *= 0.72;
          if (!isAirborne) f.state = 'idle';
        }

        const upJump = input.jumpHeld || input.moveZ < -0.55;
        if (upJump && !isAirborne) {
          f.vel.y = f.spec.jumpForce;
          f.state = 'jump';
        }
      }
    }

    this.stepFighterPhysicsOnly(f, dt);
    this.stepFighterRigOnly(f, opp, dt);
  }

  private getRequestedAttack(
    input: InputSnapshot,
    f: FighterEntity,
    isUnpoweredAir: boolean,
  ): AttackId | null {
    if (input.ultimatePressed && f.meter >= 100) return 'ultimate';
    if (input.specialPressed && f.meter >= 30) return 'special';
    if (input.heavyPressed) {
      if (f.activeAttack === 'light_2') return 'combo_finisher';
      return 'heavy';
    }
    if (input.lightPressed) {
      if (isUnpoweredAir) return 'air_kick';
      if (f.activeAttack === 'light_1') return 'light_2';
      if (f.activeAttack === 'light_2') return f.isFlying ? 'air_kick' : 'light_3';
      return 'light_1';
    }
    return null;
  }

  private startAttack(f: FighterEntity, id: AttackId): void {
    const move = f.spec.moves[id];
    if (move.meterCost > 0 && f.meter < move.meterCost) return;
    f.meter = Math.max(0, f.meter - move.meterCost);
    f.activeAttack = id;
    f.state = 'attack_startup';
    f.attackElapsed = 0;
    f.attackHitConfirmed = false;
    f.projectileFired = false;
    f.bufferedAttack = null;
    if (id === 'ultimate') {
      f.invulnTimer = 0.5;
      this.impactFlashTimer = 0.1;
      this.cutInTimer = 1.1;
      this.cutInEvent = {
        id: this.cutInSeq++,
        speaker: f.spec.name,
        title: f.spec.title,
        moveName: f.spec.ultimateName.toUpperCase(),
        portraitId: f.spec.id,
        color: f.spec.palette.emissive,
        side: f.side,
      };
      this.clearBannerTimer();
      this.bannerText = `${f.spec.name}: ${f.spec.ultimateName.toUpperCase()}!`;
      this.bannerClearTimer = window.setTimeout(() => {
        this.bannerClearTimer = null;
        if (this.roundPhase === 'fight') this.bannerText = null;
      }, 900);
    }
  }

  private fireProjectile(
    attacker: FighterEntity,
    target: FighterEntity,
    move: FighterSpec['moves'][AttackId],
  ): void {
    attacker.rig.getBoneWorldPosition(move.hitboxBone, _vecA);
    _vecA.z = 0;
    _vecB.set(target.pos.x, target.pos.y + 1.18, 0);
    _dir.subVectors(_vecB, _vecA);
    if (_dir.lengthSq() < 0.01) _dir.set(attacker.facing, 0, 0);

    this.vfx?.spawnProjectile({
      ownerSide: attacker.side,
      style: attacker.spec.weapon,
      origin: _vecA,
      direction: _dir,
      speed: move.projectileSpeed ?? 22,
      radius: move.id === 'ultimate' ? 1.18 : 0.62,
      damage: move.damage,
      chipDamage: move.chipDamage,
      guardDamage: move.guardDamage,
      hitstun: move.hitstun,
      blockstun: move.blockstun,
      hitstop: move.hitstop,
      knockbackX: move.knockbackX,
      knockbackY: move.knockbackY,
      knocksDown: Boolean(move.knocksDown),
      color: move.projectileColor ?? attacker.spec.palette.emissive,
      isUltimate: move.id === 'ultimate',
    });
  }

  private stepFighterPhysicsOnly(f: FighterEntity, dt: number): void {
    const wasAirborne = f.pos.y > 0.08;
    if (!f.isFlying && (f.pos.y > 0 || f.vel.y !== 0)) {
      f.vel.y -= 29 * dt;
    } else if (f.isFlying && f.state !== 'jump') {
      // Gentle hover stabilization during mid-air attacks or dashes
      f.vel.y *= Math.pow(0.04, dt);
    }

    f.pos.x += f.vel.x * dt;
    f.pos.y += f.vel.y * dt;
    f.pos.z = 0;

    if (f.pos.y > 3.9) {
      f.pos.y = 3.9;
      if (f.vel.y > 0) f.vel.y = 0;
    }

    if (f.pos.y <= 0) {
      if (wasAirborne && f.vel.y < -4.5) {
        _vecA.set(f.pos.x, 0.08, 0);
        this.vfx?.spawnImpactBurst(_vecA, '#94a3b8', 6, 3.2, 0.34);
      }
      f.pos.y = 0;
      if (f.isFlying && f.vel.y <= -1.5) {
        f.isFlying = false;
      }
      if (f.vel.y < 0) f.vel.y = 0;
      if (
        f.state === 'hitstun' ||
        f.state === 'blockstun' ||
        f.state === 'knockdown' ||
        f.state === 'ko' ||
        f.state === 'attack_startup' ||
        f.state === 'attack_recovery'
      ) {
        f.vel.x *= Math.pow(0.05, dt);
      }
    }

    const maxX = ARENAS[this.matchConfig.arenaId].boundaryRadius - 0.85;
    f.pos.x = THREE.MathUtils.clamp(f.pos.x, -maxX, maxX);
    f.rig.rootGroup.position.copy(f.pos);
  }

  private stepFighterRigOnly(f: FighterEntity, opp: FighterEntity, dt: number): void {
    let yaw = opp.pos.x >= f.pos.x ? Math.PI / 2 : -Math.PI / 2;
    if (this.roundPhase === 'intro' && this.round === 1 && this.introElapsed < 3.7 && f.state === 'entrance') {
      yaw = f.side === 'p1' ? 0.42 : -0.42;
    } else if (this.roundPhase === 'exit_anim' && f.state === 'victory') {
      yaw = f.side === 'p1' ? 0.3 : -0.3;
    }
    const activeBone = f.activeAttack ? f.spec.moves[f.activeAttack].hitboxBone : 'rightHand';
    f.rig.setAnimationState(f.state, f.activeAttack, 1, activeBone, f.isFlying);
    f.rig.update(
      dt,
      yaw,
      f.pos.y,
      f.state === 'block' || f.state === 'blockstun',
      f.vel.x,
      f.isFlying,
    );
  }

  private resolvePushboxes(a: FighterEntity, b: FighterEntity): void {
    if (a.state === 'dodge' || b.state === 'dodge') return;
    if (Math.abs(a.pos.y - b.pos.y) > 1.2) return;

    const minDist = 1.08;
    const dx = b.pos.x - a.pos.x;
    const absDx = Math.abs(dx);
    if (absDx < minDist) {
      const overlap = (minDist - absDx) * 0.5;
      const sign = dx >= 0 ? 1 : -1;
      a.pos.x -= sign * overlap;
      b.pos.x += sign * overlap;
      a.rig.rootGroup.position.copy(a.pos);
      b.rig.rootGroup.position.copy(b.pos);
    }
  }

  private resolveAttackHitboxes(attacker: FighterEntity, defender: FighterEntity): void {
    if (
      attacker.state !== 'attack_active' ||
      attacker.attackHitConfirmed ||
      !attacker.activeAttack ||
      !defender.alive
    ) {
      return;
    }

    const move = attacker.spec.moves[attacker.activeAttack];
    if (move.isProjectile) return;

    attacker.rig.getBoneWorldPosition(move.hitboxBone, _vecA);
    defender.rig.getHurtZones(_hurtHead, _hurtChest, _hurtPelvis);

    const dHead = _vecA.distanceTo(_hurtHead);
    const dChest = _vecA.distanceTo(_hurtChest);
    const dPelvis = _vecA.distanceTo(_hurtPelvis);

    let bestDist = dChest;
    _impactPt.copy(_hurtChest);
    if (dHead < bestDist) {
      bestDist = dHead;
      _impactPt.copy(_hurtHead);
    }
    if (dPelvis < bestDist) {
      bestDist = dPelvis;
      _impactPt.copy(_hurtPelvis);
    }

    const maxHitDist = move.hitboxRadius + 0.58;
    const xDist = Math.abs(attacker.pos.x - defender.pos.x);
    const yDist = Math.abs(attacker.pos.y - defender.pos.y);

    if (bestDist <= maxHitDist || (xDist <= move.range * 0.88 && yDist < 1.35)) {
      attacker.attackHitConfirmed = true;
      _impactPt.lerp(_vecA, 0.4);
      this.applyHit(attacker, defender, _impactPt, move);
    }
  }

  private resolveProjectiles(p1: FighterEntity, p2: FighterEntity): void {
    if (!this.vfx) return;
    for (const proj of this.vfx.projectiles) {
      if (!proj.active) continue;
      const defender = proj.ownerSide === 'p1' ? p2 : p1;
      const attacker = proj.ownerSide === 'p1' ? p1 : p2;
      if (!defender.alive) continue;

      defender.rig.getHurtZones(_hurtHead, _hurtChest, _hurtPelvis);
      const minD = Math.min(
        proj.pos.distanceTo(_hurtHead),
        proj.pos.distanceTo(_hurtChest),
        proj.pos.distanceTo(_hurtPelvis),
      );
      if (minD <= proj.radius + 0.58) {
        proj.active = false;
        proj.mesh.visible = false;
        const isUltProj = proj.radius > 0.9;
        this.applyHit(attacker, defender, proj.pos, {
          id: isUltProj ? 'ultimate' : 'special',
          name: isUltProj ? attacker.spec.ultimateName : attacker.spec.specialName,
          startup: 0,
          active: 0,
          recovery: 0,
          damage: proj.damage,
          chipDamage: proj.chipDamage,
          guardDamage: proj.guardDamage,
          meterGain: 6,
          meterCost: 0,
          knockbackX: proj.knockbackX,
          knockbackY: proj.knockbackY,
          hitstun: proj.hitstun,
          blockstun: proj.blockstun,
          hitstop: proj.hitstop,
          range: 3,
          hitboxRadius: proj.radius,
          hitboxBone: 'weapon',
          knocksDown: proj.knocksDown,
          projectileColor: proj.color,
        });
      }
    }
  }

  private emitProjectedPopup(
    worldPt: THREE.Vector3,
    text: string,
    kind: CombatPopupKind,
    side: 'p1' | 'p2',
    subText?: string,
  ): void {
    if (!this.callbacks.onCombatPopup) return;
    _projScreen.copy(worldPt).project(this.camera);
    const xPct = THREE.MathUtils.clamp((_projScreen.x * 0.5 + 0.5) * 100, 10, 90);
    const yPct = THREE.MathUtils.clamp((-_projScreen.y * 0.5 + 0.5) * 100, 18, 76);
    this.callbacks.onCombatPopup({
      id: this.popupSeq++,
      text,
      subText,
      xPct,
      yPct,
      kind,
      side,
    });
  }

  private isDecidingKnockout(attackerSide: 'p1' | 'p2'): boolean {
    if (this.mode === '3v3') {
      const defTeam = attackerSide === 'p1' ? this.p2Team : this.p1Team;
      const defIdx = attackerSide === 'p1' ? this.p2ActiveIdx : this.p1ActiveIdx;
      return !this.hasLivingReserve(defTeam, defIdx);
    }
    const currentWins = attackerSide === 'p1' ? this.p1Wins : this.p2Wins;
    return currentWins + 1 >= 2;
  }

  private applySpecialAbilityEffect(
    attacker: FighterEntity,
    defender: FighterEntity,
    impactPoint: THREE.Vector3,
    pushSign: number,
  ): void {
    const kind = attacker.spec.specialKind;
    if (kind === 'web_snare') {
      defender.state = 'stunned';
      defender.stunTimer = 2.35;
      defender.isFlying = false;
      defender.rig.setRestraintVisual('web');
      this.emitProjectedPopup(impactPoint, 'WEBBED!', 'heavy', defender.side, 'SNARED');
    } else if (kind === 'symbiote_bind') {
      defender.state = 'stunned';
      defender.stunTimer = 2.0;
      defender.isFlying = false;
      defender.rig.setRestraintVisual('symbiote');
      this.emitProjectedPopup(impactPoint, 'SYMBIOTE BIND!', 'heavy', defender.side);
    } else if (kind === 'chaos_lift') {
      defender.state = 'stunned';
      defender.stunTimer = 1.85;
      defender.pos.y = Math.max(defender.pos.y, 0.52);
      defender.rig.setRestraintVisual('hex');
      this.emitProjectedPopup(impactPoint, 'HEX LOCK!', 'heavy', defender.side);
    } else if (kind === 'thunder_cage') {
      defender.state = 'stunned';
      defender.stunTimer = 1.65;
      defender.rig.setRestraintVisual('electric');
      this.vfx?.spawnLightningStrike(defender.pos, '#38bdf8', 1.25);
      this.emitProjectedPopup(impactPoint, 'THUNDER CAGE!', 'heavy', defender.side);
    } else if (kind === 'widow_bite' || kind === 'emp_bionic') {
      defender.state = 'stunned';
      defender.stunTimer = 1.55;
      defender.rig.setRestraintVisual('electric');
      this.emitProjectedPopup(impactPoint, 'SHOCK STUN!', 'heavy', defender.side);
    } else if (kind === 'gravity_mine' || kind === 'magnetic_crush' || kind === 'latverian_trap') {
      defender.state = 'stunned';
      defender.stunTimer = 1.6;
      defender.rig.setRestraintVisual('gravity');
      this.emitProjectedPopup(
        impactPoint,
        kind === 'latverian_trap'
          ? 'DOOM RUNE!'
          : kind === 'magnetic_crush'
            ? 'MAGNETIC LOCK!'
            : 'GRAVITY MINE!',
        'heavy',
        defender.side,
      );
    } else if (kind === 'portal_ambush') {
      const bound = ARENAS[this.matchConfig.arenaId].boundaryRadius - 1.4;
      const hazardX = THREE.MathUtils.clamp(defender.pos.x + pushSign * 2.8, -bound, bound);
      this.vfx?.spawnTwinPortals(defender.pos.x, hazardX, '#f59e0b');
      defender.pos.x = hazardX;
      defender.rig.rootGroup.position.copy(defender.pos);
      const hazardDmg = 65;
      defender.hp = Math.max(1, defender.hp - hazardDmg);
      this.vfx?.spawnShockwave(defender.pos, '#f59e0b', 3.6, true);
      this.emitProjectedPopup(
        defender.pos.clone().setY(1.6),
        `-${hazardDmg}`,
        'heavy',
        defender.side,
        'PORTAL HAZARD!',
      );
    } else if (
      kind === 'repulsor_shield' ||
      kind === 'shield_ricochet' ||
      kind === 'vibranium_pulse'
    ) {
      attacker.guard = Math.min(attacker.spec.maxGuard, attacker.guard + 20);
      this.emitProjectedPopup(
        attacker.pos.clone().setY(1.65),
        'SHIELD CHARGED',
        'block',
        attacker.side,
      );
    } else if (kind === 'binary_surge' || kind === 'phase_beam') {
      attacker.meter = Math.min(100, attacker.meter + 18);
    } else if (kind === 'berserk_slash') {
      attacker.hp = Math.min(attacker.spec.maxHp, attacker.hp + 45);
      defender.bleedTimer = Math.max(defender.bleedTimer, 5.5);
      this.emitProjectedPopup(
        attacker.pos.clone().setY(1.65),
        '+45 HEAL',
        'block',
        attacker.side,
      );
    }
  }

  private applyHit(
    attacker: FighterEntity,
    defender: FighterEntity,
    impactPoint: THREE.Vector3,
    move: FighterSpec['moves'][AttackId],
  ): void {
    if (defender.invulnTimer > 0) {
      this.vfx?.spawnImpactBurst(impactPoint, '#e2e8f0', 6, 4, 0.3);
      return;
    }

    const pushSign = defender.pos.x >= attacker.pos.x ? 1 : -1;
    const isBlocking = defender.state === 'block' || defender.state === 'blockstun';

    if (isBlocking) {
      const parryWindow = this.elapsedTotal - defender.blockStartTime;
      if (defender.state === 'block' && parryWindow >= 0 && parryWindow <= 0.22) {
        // ANIME PERFECT PARRY / JUST GUARD!
        defender.guard = Math.min(defender.spec.maxGuard, defender.guard + 16);
        defender.meter = Math.min(100, defender.meter + 20);
        defender.invulnTimer = 0.35;
        attacker.state = 'hitstun';
        attacker.stateTimer = 0.55;
        attacker.activeAttack = null;
        attacker.bufferedAttack = null;
        attacker.vel.x = -pushSign * 4.5;
        this.hitstopTimer = 0.09;
        this.impactFlashTimer = 0.08;
        this.shakeIntensity = 0.28;
        if (defender.side === 'p1') this.parriesByP1++;
        this.vfx?.spawnShockwave(impactPoint, '#fde047', 3.4, false);
        this.vfx?.spawnImpactBurst(impactPoint, '#38bdf8', 18, 9.0, 0.4);
        this.sound.playTag();
        this.emitProjectedPopup(
          impactPoint,
          'PARRY!',
          'parry',
          defender.side,
          'ガキィン! JUST GUARD',
        );
        return;
      }

      defender.guard = Math.max(0, defender.guard - move.guardDamage);
      defender.hp = Math.max(1, defender.hp - move.chipDamage);
      defender.idleTime = 0;
      attacker.meter = Math.min(100, attacker.meter + move.meterGain * 0.6);
      defender.meter = Math.min(100, defender.meter + 6);
      defender.vel.x = pushSign * move.knockbackX * 0.45;

      if (defender.guard <= 0) {
        defender.state = 'guard_break';
        defender.stateTimer = 0.95;
        this.hitstopTimer = 0.075;
        this.impactFlashTimer = 0.07;
        this.shakeIntensity = 0.4;
        this.vfx?.spawnShockwave(impactPoint, '#ef4444', 3.4, false);
        this.vfx?.spawnImpactBurst(impactPoint, '#f97316', 20, 10);
        this.sound.playGuardBreak();
        this.emitProjectedPopup(impactPoint, 'GUARD BREAK!', 'break', defender.side, 'バキィ!');
      } else {
        defender.state = 'blockstun';
        defender.stateTimer = move.blockstun;
        this.hitstopTimer = move.hitstop * 0.5;
        this.vfx?.spawnImpactBurst(impactPoint, '#38bdf8', 10, 6);
        this.sound.playBlock();
        this.emitProjectedPopup(
          impactPoint,
          move.chipDamage > 0 ? `-${move.chipDamage}` : 'BLOCKED',
          'block',
          defender.side,
          'BLOCK',
        );
      }
      return;
    }

    // Matchup power scaling + Awakening Overdrive + Ground-Pickup smash bonus
    const matchup = getMatchupAdvantage(attacker.spec, defender.spec, move.id);
    const awakenMult = attacker.awakened ? 1.18 : 1.0;
    let actualDamage = Math.round(move.damage * matchup.multiplier * awakenMult);
    let bonusLabel = matchup.label;

    if (
      attacker.heldPickup &&
      (move.id === 'heavy' || move.id === 'combo_finisher' || move.id === 'light_3')
    ) {
      actualDamage += 90;
      bonusLabel = `${attacker.heldPickup.replace('_', ' ').toUpperCase()} CRUSH!`;
      this.vfx?.spawnDebrisShatter(impactPoint, '#94a3b8', 14);
      this.sound.playGuardBreak();
      attacker.heldPickup = null;
      attacker.rig.setHeldPickup(null);
    }

    defender.hp = Math.max(0, defender.hp - actualDamage);
    defender.idleTime = 0;
    attacker.meter = Math.min(100, attacker.meter + move.meterGain);
    defender.meter = Math.min(100, defender.meter + 8);
    attacker.comboCount++;
    attacker.comboResetTimer = 1.65;

    if (attacker.side === 'p1') {
      this.damageByP1 += actualDamage;
      if (attacker.comboCount > this.maxComboP1) {
        this.maxComboP1 = attacker.comboCount;
      }
    }

    defender.activeAttack = null;
    defender.bufferedAttack = null;
    defender.rig.triggerHitFlash();

    const kbScale = 1 / defender.spec.weight;
    defender.vel.x = pushSign * move.knockbackX * kbScale;
    if (move.knockbackY > 0) {
      defender.vel.y = move.knockbackY * kbScale;
    }

    // Destructible arena props near impact shatter and stay ruined for the match
    const propHit = this.arena?.damagePropNear(
      impactPoint.x,
      move.id === 'light_1' || move.id === 'light_2' ? 30 : 52,
    );
    if (propHit?.broke) {
      this.vfx?.spawnDebrisShatter(
        new THREE.Vector3(propHit.propX, 0.55, -1.1),
        '#64748b',
        16,
      );
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.42);
      this.sound.playGuardBreak();
      this.emitProjectedPopup(
        new THREE.Vector3(propHit.propX, 1.45, -0.5),
        'PROP SHATTERED!',
        'break',
        defender.side,
        'PICKUP DROPPED',
      );
    }

    // Zone-based Armor Breaking, Suit Ripping & Persistent Dripping Blood
    defender.rig.getHurtZones(_hurtHead, _hurtChest, _hurtPelvis);
    const dH = impactPoint.distanceTo(_hurtHead);
    const dC = impactPoint.distanceTo(_hurtChest);
    const dP = impactPoint.distanceTo(_hurtPelvis);
    const hitZone: ArmorZone =
      dH <= dC && dH <= dP ? 'head' : dP < dC ? 'limbs' : 'chest';
    const prot = defender.spec.armorZones[hitZone];

    if (prot !== 'none' && defender.zoneArmor[hitZone] > 0) {
      const prevArmor = defender.zoneArmor[hitZone];
      const armorDamage = Math.round(actualDamage * 0.48 + move.guardDamage * 0.72);
      defender.zoneArmor[hitZone] = Math.max(0, prevArmor - armorDamage);
      if (prevArmor > 55 && defender.zoneArmor[hitZone] <= 55) {
        defender.rig.applyZoneDamage(hitZone, prot, 1);
        this.vfx?.spawnDebrisShatter(
          impactPoint,
          prot === 'metal_armor' ? '#94a3b8' : defender.spec.palette.primary,
          8,
        );
      }
      if (defender.zoneArmor[hitZone] <= 0) {
        defender.rig.applyZoneDamage(hitZone, prot, 1);
        this.vfx?.spawnDebrisShatter(
          impactPoint,
          prot === 'metal_armor' ? '#cbd5e1' : defender.spec.palette.primary,
          14,
        );
        this.sound.playGuardBreak();
        this.emitProjectedPopup(
          impactPoint.clone().add(new THREE.Vector3(0, 0.35, 0)),
          prot === 'metal_armor' ? 'METAL BROKEN!' : 'SUIT RIPPED!',
          'break',
          defender.side,
        );
      }
    } else {
      defender.rig.applyZoneDamage(hitZone, prot, 2);
      defender.zoneWounded[hitZone] = true;
      defender.bleedTimer = Math.max(defender.bleedTimer, 5.5);
      defender.bleedDripTimer = 0.75;
      this.vfx?.spawnBloodSpray(
        impactPoint,
        move.id === 'heavy' || move.id === 'ultimate' ? 14 : 9,
        pushSign,
      );
    }

    const isHeavy = move.id === 'heavy' || move.id === 'combo_finisher' || move.id === 'special';
    if (isHeavy || move.id === 'ultimate') {
      this.impactFlashTimer = Math.max(this.impactFlashTimer, move.id === 'ultimate' ? 0.1 : 0.055);
    }
    const popupKind: CombatPopupKind =
      move.id === 'ultimate' ? 'ultimate' : isHeavy ? 'heavy' : 'hit';
    const mangaSfx =
      move.id === 'ultimate'
        ? `必殺! ${move.name.toUpperCase()}`
        : bonusLabel ?? (move.id === 'heavy' ? 'ドゴォ! CRIT!' : move.id === 'combo_finisher' ? 'ズバァ!' : undefined);
    this.emitProjectedPopup(
      impactPoint,
      `-${actualDamage}`,
      popupKind,
      defender.side,
      mangaSfx,
    );

    if (defender.hp <= 0) {
      if (this.mode === 'training') {
        defender.hp = Math.max(40, Math.round(defender.spec.maxHp * 0.15));
        defender.state = 'knockdown';
        defender.stateTimer = 0.65;
        this.sound.playHit(true, attacker.spec.weapon);
        return;
      }
      if (this.roundPhase === 'fight' && this.isDecidingKnockout(attacker.side)) {
        // Trigger dedicated Finisher window: opponent drops groggy at 0 HP while controls swap to FINISHER!
        defender.hp = 0;
        defender.alive = true;
        defender.isFlying = false;
        defender.state = 'groggy';
        defender.rig.setRestraintVisual(null);
        attacker.activeAttack = null;
        attacker.bufferedAttack = null;
        attacker.state = 'idle';
        this.roundPhase = 'finish_him';
        this.finisherWinnerSide = attacker.side;
        this.phaseTimer = 6.5;
        this.slowMoTimer = 0.45;
        this.hitstopTimer = 0.08;
        this.impactFlashTimer = 0.11;
        this.shakeIntensity = 0.45;
        this.bannerText = 'FINISH THEM!';
        this.sound.playGuardBreak();
        return;
      }

      defender.alive = false;
      defender.isFlying = false;
      defender.state = 'ko';
      defender.stateTimer = 1.6;
      defender.rig.setRestraintVisual(null);
      if (attacker.side === 'p1') this.kosByP1++;
      this.hitstopTimer = 0.095;
      this.slowMoTimer = 0.92;
      this.impactFlashTimer = 0.12;
      this.shakeIntensity = 0.62;
      this.sound.playKO();
    } else if (move.id === 'special') {
      // Character-specific tactical Special Ability effects (web bind, twin portals, thunder cage, etc.)
      this.applySpecialAbilityEffect(attacker, defender, impactPoint, pushSign);
      this.hitstopTimer = move.hitstop;
      this.shakeIntensity = 0.34;
      this.sound.playHit(true, attacker.spec.weapon);
    } else if (move.knocksDown) {
      defender.isFlying = false;
      defender.state = 'knockdown';
      defender.stateTimer = 0.85;
      this.hitstopTimer = move.hitstop;
      this.shakeIntensity = 0.34;
      this.sound.playHit(true, attacker.spec.weapon);
    } else {
      if (move.launches || move.id === 'heavy') {
        defender.isFlying = false;
      }
      if (defender.state !== 'stunned') {
        defender.state = 'hitstun';
        defender.stateTimer = move.hitstun;
      }
      this.hitstopTimer = move.hitstop;
      this.shakeIntensity = move.id === 'heavy' ? 0.25 : 0.12;
      this.sound.playHit(move.id === 'heavy' || move.id === 'combo_finisher', attacker.spec.weapon);
    }

    const vfxColor = move.projectileColor ?? attacker.spec.palette.emissive;
    this.vfx?.spawnImpactBurst(impactPoint, vfxColor, move.id === 'ultimate' ? 30 : 18, 9.5);
    if (move.id === 'heavy' || move.id === 'combo_finisher' || move.id === 'ultimate') {
      this.vfx?.spawnShockwave(impactPoint, vfxColor, move.id === 'ultimate' ? 5.4 : 3.2, false);
    }
    if (this.arena) {
      this.arena.flashLight.color.set(vfxColor);
      this.arena.flashLight.position.copy(impactPoint);
      this.arena.flashLight.intensity = move.id === 'ultimate' ? 11 : 6;
    }
  }

  private startFinisherSequence(winner: FighterEntity, victim: FighterEntity): void {
    this.roundPhase = 'finisher_anim';
    this.phaseTimer = 2.25;
    this.finisherStep = 0;
    this.slowMoTimer = 0.85;
    this.impactFlashTimer = 0.12;
    this.cutInTimer = 1.3;
    this.cutInEvent = {
      id: this.cutInSeq++,
      speaker: winner.spec.name,
      title: winner.spec.title,
      moveName: winner.spec.finisherName.toUpperCase(),
      portraitId: winner.spec.id,
      color: winner.spec.palette.emissive,
      side: winner.side,
    };
    winner.state = 'finisher';
    winner.isFlying = false;
    victim.state = 'groggy';
    this.bannerText = winner.spec.finisherName.toUpperCase();
    this.setContextualDialogue(winner, victim, 'finisher', 3000);
    this.sound.playEnergyBlast(true, winner.spec.weapon);
    if (
      winner.spec.specialKind === 'portal_ambush' ||
      winner.spec.specialKind === 'katana_blink' ||
      winner.spec.specialKind === 'illusion_swap'
    ) {
      this.vfx?.spawnTwinPortals(winner.pos.x, victim.pos.x - victim.facing * 1.4, winner.spec.palette.emissive);
    }
  }

  private stepFinisherSequence(
    rawDt: number,
    simDt: number,
    p1: FighterEntity,
    p2: FighterEntity,
  ): void {
    this.phaseTimer -= rawDt;
    const winner = this.finisherWinnerSide === 'p2' ? p2 : p1;
    const victim = winner === p1 ? p2 : p1;
    const elapsed = 2.25 - this.phaseTimer;
    const fxColor = winner.spec.palette.emissive;

    // Close distance smoothly for dramatic finisher execution
    const desiredX = victim.pos.x - Math.sign(victim.pos.x - winner.pos.x || 1) * 1.35;
    winner.pos.x = THREE.MathUtils.damp(winner.pos.x, desiredX, 10, rawDt);
    winner.rig.rootGroup.position.copy(winner.pos);

    if (this.finisherStep === 0 && elapsed >= 0.72) {
      this.finisherStep = 1;
      const pushSign = victim.pos.x >= winner.pos.x ? 1 : -1;
      _vecA.set(victim.pos.x, 1.2, 0);
      this.vfx?.spawnShockwave(_vecA, fxColor, 5.6, false);
      this.vfx?.spawnImpactBurst(_vecA, fxColor, 32, 11.5, 0.56);
      this.vfx?.spawnBloodSpray(_vecA, 18, pushSign);
      this.vfx?.spawnSlashArc(_vecA, winner.facing, fxColor, 1.85, 0.45);
      if (winner.spec.weapon === 'hammer' || winner.spec.specialKind === 'thunder_cage') {
        this.vfx?.spawnLightningStrike(_vecA, fxColor, 1.7);
      } else if (winner.spec.powerArchetype === 'mystic') {
        this.vfx?.spawnTwinPortals(winner.pos.x, victim.pos.x, fxColor);
      }
      victim.rig.applyZoneDamage('chest', victim.spec.armorZones.chest, 2);
      victim.rig.triggerHitFlash();
      this.emitProjectedPopup(
        _vecA.clone().setY(1.85),
        winner.spec.finisherName.toUpperCase(),
        'finisher',
        victim.side,
        'FINISHER!',
      );
      this.shakeIntensity = 0.72;
      this.sound.playHit(true, winner.spec.weapon);
    }

    if (this.finisherStep === 1 && elapsed >= 1.45) {
      this.finisherStep = 2;
      victim.hp = 0;
      victim.alive = false;
      victim.state = 'ko';
      victim.vel.x = Math.sign(victim.pos.x - winner.pos.x || 1) * 7.5;
      victim.vel.y = 4.5;
      if (winner.side === 'p1') this.kosByP1++;
      this.vfx?.spawnFloorBlood(victim.pos.x, 1.35);
      this.sound.playKO();
    }

    this.stepFighterPhysicsOnly(victim, simDt);
    this.stepFighterRigOnly(winner, victim, simDt);
    this.stepFighterRigOnly(victim, winner, simDt);

    if (this.phaseTimer <= 0) {
      this.setContextualDialogue(winner, victim, 'exit', 3800);
      this.finalizeKnockoutBanner(p1, p2);
    }
  }

  private finalizeKnockoutBanner(p1: FighterEntity, p2: FighterEntity): void {
    this.roundPhase = 'ko_wait';
    this.phaseTimer = 1.55;
    if (!p1.alive && !p2.alive) {
      this.bannerText = 'DOUBLE KO!';
    } else if (!p2.alive || (this.roundTimer <= 0 && p1.hp > p2.hp)) {
      this.p1Wins++;
      p1.state = 'victory';
      this.bannerText = this.roundTimer <= 0 ? 'TIME OVER — VICTORY!' : 'K.O.!';
    } else if (!p1.alive || (this.roundTimer <= 0 && p2.hp > p1.hp)) {
      this.p2Wins++;
      p2.state = 'victory';
      this.bannerText = this.roundTimer <= 0 ? 'TIME OVER — DEFEAT' : 'K.O.!';
    } else {
      this.bannerText = 'DRAW!';
    }
  }

  private handleCombatKnockoutOrTimeout(p1: FighterEntity, p2: FighterEntity): void {
    if (this.mode === '3v3' && this.roundTimer > 0) {
      const p1HasNext = this.hasLivingReserve(this.p1Team, this.p1ActiveIdx);
      const p2HasNext = this.hasLivingReserve(this.p2Team, this.p2ActiveIdx);

      if (!p1.alive && p1HasNext) {
        this.roundPhase = 'ko_wait';
        this.phaseTimer = 1.15;
        this.bannerText = `${p1.spec.name} KO!`;
        return;
      }
      if (!p2.alive && p2HasNext) {
        this.roundPhase = 'ko_wait';
        this.phaseTimer = 1.15;
        this.bannerText = `${p2.spec.name} KO!`;
        return;
      }
    }

    this.finalizeKnockoutBanner(p1, p2);
  }

  private advanceAfterKo(p1: FighterEntity, p2: FighterEntity): void {
    if (this.mode === '3v3') {
      if (!p1.alive && this.hasLivingReserve(this.p1Team, this.p1ActiveIdx)) {
        this.performTagSwitch('p1');
        this.roundPhase = 'fight';
        this.bannerText = null;
        return;
      }
      if (!p2.alive && this.hasLivingReserve(this.p2Team, this.p2ActiveIdx)) {
        this.performTagSwitch('p2');
        this.roundPhase = 'fight';
        this.bannerText = null;
        return;
      }
    }

    const neededWins = this.mode === '3v3' ? 1 : 2;
    if (this.p1Wins >= neededWins || this.p2Wins >= neededWins) {
      const winnerSide: 'p1' | 'p2' = this.p2Wins > this.p1Wins ? 'p2' : 'p1';
      const winEntity = winnerSide === 'p2' ? p2 : p1;
      const loseEntity = winnerSide === 'p2' ? p1 : p2;

      this.roundPhase = 'exit_anim';
      this.phaseTimer = this.exitDuration;
      this.exitWinnerSide = winnerSide;
      this.exitEffectsFired = false;
      winEntity.state = 'victory';
      winEntity.rig.setExitProgress(0, this.elapsedTotal);
      loseEntity.state = 'ko';
      this.bannerText = `${winEntity.spec.name} WINS!`;
      if (!this.dialogueLine) {
        this.setContextualDialogue(winEntity, loseEntity, 'exit', 3800);
      }
      return;
    }

    this.round++;
    this.beginRound();
  }

  private getNearestIncomingProjectileDist(target: FighterEntity): number {
    if (!this.vfx) return -1;
    let best = -1;
    for (const p of this.vfx.projectiles) {
      if (!p.active || p.ownerSide === target.side) continue;
      const d = Math.abs(p.pos.x - target.pos.x);
      if (best < 0 || d < best) best = d;
    }
    return best;
  }

  private updateCamera(dt: number): void {
    const p1 = this.p1Team[this.p1ActiveIdx];
    const p2 = this.p2Team[this.p2ActiveIdx];
    if (!p1 || !p2) return;

    const midX = (p1.pos.x + p2.pos.x) * 0.5;
    let camTargetX = midX;
    let camTargetLookX = midX;
    let maxAirY = Math.max(p1.pos.y, p2.pos.y);
    const sep = Math.abs(p1.pos.x - p2.pos.x);
    const isFinisherMoment =
      this.roundPhase === 'finish_him' || this.roundPhase === 'finisher_anim';
    const isCinemaMoment =
      this.slowMoTimer > 0 ||
      isFinisherMoment ||
      p1.activeAttack === 'ultimate' ||
      p2.activeAttack === 'ultimate';
    const koZoom = isFinisherMoment ? -2.2 : this.slowMoTimer > 0 ? -2.4 : 0;
    let desiredDist = THREE.MathUtils.clamp(8.6 + sep * 0.72 + maxAirY * 0.6 + koZoom, 7.2, 15.8);
    let desiredY = THREE.MathUtils.clamp(1.98 + sep * 0.06 + maxAirY * 0.52, 1.85, 3.85);
    let targetFov = isCinemaMoment ? 36.5 : 42;

    if (this.roundPhase === 'intro' && this.round === 1) {
      if (this.introElapsed < 1.9) {
        camTargetX = p1.pos.x * 0.88;
        camTargetLookX = p1.pos.x;
        desiredDist = 7.4 + Math.max(0, p1.pos.y) * 0.72;
        desiredY = 1.65 + Math.max(0, p1.pos.y) * 0.72;
        maxAirY = Math.min(p1.pos.y * 1.55, 5.2);
        targetFov = 39;
      } else if (this.introElapsed < 3.8) {
        camTargetX = p2.pos.x * 0.88;
        camTargetLookX = p2.pos.x;
        desiredDist = 7.4 + Math.max(0, p2.pos.y) * 0.72;
        desiredY = 1.65 + Math.max(0, p2.pos.y) * 0.72;
        maxAirY = Math.min(p2.pos.y * 1.55, 5.2);
        targetFov = 39;
      } else {
        camTargetX = 0;
        camTargetLookX = 0;
        desiredDist = 11.2;
        desiredY = 2.08;
        targetFov = 42;
      }
    } else if (this.roundPhase === 'exit_anim') {
      const winner = this.exitWinnerSide === 'p2' ? p2 : p1;
      camTargetX = winner.pos.x;
      camTargetLookX = winner.pos.x;
      desiredDist = 6.2;
      desiredY = 1.6 + Math.max(0, winner.pos.y) * 0.5;
      maxAirY = winner.pos.y;
      targetFov = 34;
    }

    this.arena?.updateShadowFocus(camTargetLookX);

    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    _vecD.set(camTargetX, desiredY, desiredDist);

    this.camPosCurrent.x = THREE.MathUtils.damp(this.camPosCurrent.x, _vecD.x, 8, dt);
    this.camPosCurrent.y = THREE.MathUtils.damp(this.camPosCurrent.y, _vecD.y, 8, dt);
    this.camPosCurrent.z = THREE.MathUtils.damp(this.camPosCurrent.z, _vecD.z, 8, dt);

    this.camLookCurrent.x = THREE.MathUtils.damp(this.camLookCurrent.x, camTargetLookX, 11, dt);
    this.camLookCurrent.y = THREE.MathUtils.damp(
      this.camLookCurrent.y,
      1.08 + maxAirY * 0.45,
      11,
      dt,
    );
    this.camLookCurrent.z = 0;

    if (this.shakeIntensity > 0.005 && this.graphics.cameraShake) {
      this.camera.position.set(
        this.camPosCurrent.x + (Math.random() - 0.5) * this.shakeIntensity,
        this.camPosCurrent.y + (Math.random() - 0.5) * this.shakeIntensity,
        this.camPosCurrent.z,
      );
      this.shakeIntensity *= Math.pow(0.015, dt);
    } else {
      this.shakeIntensity = 0;
      this.camera.position.copy(this.camPosCurrent);
    }
    this.camera.lookAt(this.camLookCurrent);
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
    const tagCd = Number(this.tagCooldownP1.toFixed(1));
    const fpsVal = this.graphics.showFps ? this.currentFps : 60;
    const directive = this.ai.getLastDirective();
    const nearbyPickupP1 =
      this.roundPhase === 'fight' && !p1.heldPickup && this.arena
        ? this.arena.findNearestPickup(p1.pos.x, 1.75)
        : null;
    const finishWindowActive = this.roundPhase === 'finish_him';
    const finishReadyForP1 = finishWindowActive && this.finisherWinnerSide === 'p1';
    const dlgSig = this.dialogueLine ? `${this.dialogueLine.speaker}:${this.dialogueLine.text}` : '';

    const impactFlash = this.impactFlashTimer > 0;
    const cutId = this.cutInEvent ? this.cutInEvent.id : 0;

    const sig = `${this.round}|${this.roundPhase}|${timerVal}|${this.p1Wins}|${this.p2Wins}|${this.bannerText ?? ''}|${dlgSig}|${nearbyPickupP1 ?? ''}|${finishWindowActive}:${finishReadyForP1}|${impactFlash ? 1 : 0}:${cutId}|${p1.spec.id}:${p1Hp}:${p1Guard}:${p1Meter}:${p1.comboCount}:${p1.isFlying}:${p1.awakened}:${p1.state}:${p1.heldPickup ?? ''}:${p1.zoneArmor.head},${p1.zoneArmor.chest},${p1.zoneArmor.limbs}|${p2.spec.id}:${p2Hp}:${p2Guard}:${p2Meter}:${p2.comboCount}:${p2.isFlying}:${p2.awakened}:${p2.state}:${p2.heldPickup ?? ''}:${p2.zoneArmor.head},${p2.zoneArmor.chest},${p2.zoneArmor.limbs}|${tagCd}|${fpsVal}|${directive ?? ''}|${winner ?? ''}`;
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
      nimLastDirective: directive,
      fps: this.currentFps,
      winner,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.clearBannerTimer();
    this.clearDialogueTimer();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    this.clearTeamsAndArena();
    this.vfx?.dispose(this.scene);
    this.shadowTex?.dispose();
    this.glowTex?.dispose();
    this.envRT?.dispose();
    this.renderer.dispose();
  }
}
