import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ARENAS, FIGHTERS } from '../roster';
import type {
  ArenaId,
  AttackId,
  BattleMode,
  CombatPopupEvent,
  CombatPopupKind,
  CombatState,
  FighterId,
  FighterSpec,
  GraphicsSettings,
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
  rig: FighterRig;
  hp: number;
  guard: number;
  meter: number;
  alive: boolean;
  isFlying: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  facing: number;
  state: CombatState;
  stateTimer: number;
  invulnTimer: number;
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
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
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
  private roundPhase: 'intro' | 'fight' | 'ko_wait' | 'match_over' = 'intro';
  private phaseTimer = 1.2;
  private introElapsed = 0;
  private introDuration = 2.45;
  private p1IntroTriggered = false;
  private p2IntroTriggered = false;
  private bannerText: string | null = null;
  private bannerClearTimer: number | null = null;
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private shakeIntensity = 0;

  private maxComboP1 = 0;
  private kosByP1 = 0;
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
  });

  private frameId = 0;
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

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyGraphicsToRenderer();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 240);
    this.camera.position.copy(this.camPosCurrent);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const sharedTex = createArenaTextures('#1e293b', '#38bdf8', 1, 'citadel');
    this.shadowTex = sharedTex.shadowSprite;
    this.glowTex = sharedTex.glowSprite;
    sharedTex.floorMap.dispose();
    sharedTex.floorRoughnessMap.dispose();
    sharedTex.floorBumpMap.dispose();

    this.vfx = new VFXPool(this.scene, this.glowTex);
    this.portraits = captureFighterPortraits(this.renderer, this.envRT.texture, (next) => {
      this.callbacks.onPortraitsUpdate?.(next);
    });

    if (!this.isSoftwareGl) {
      this.setupPostProcessing(width, height);
    }

    window.addEventListener('resize', this.handleResize);
    this.loadShowcase('citadel', 'iron_vanguard', 'doctor_doomsday');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    } else {
      this.stepSimulation(0.016);
      this.renderer.render(this.scene, this.camera);
    }

    this.lastTimestamp = performance.now();
    this.startLoop();
  }

  public getPortraits(): Record<FighterId, string> {
    return this.portraits;
  }

  private setupPostProcessing(width: number, height: number): void {
    const composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      this.graphics.preset === 'ultra' ? 0.08 : 0.05,
      0.18,
      1.8,
    );
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    composer.setPixelRatio(Math.max(0.75, Math.min(this.currentDprScale, this.getMaxTargetDpr())));
    composer.setSize(width, height);
    this.composer = composer;
    this.bloomPass = bloomPass;
  }

  public setInputProvider(provider: () => InputSnapshot): void {
    this.inputProvider = provider;
  }

  public updateSettings(graphics: GraphicsSettings, nim: NimSettings): void {
    this.graphics = { ...graphics };
    this.nimSettings = { ...nim };
    this.currentDprScale = this.getMaxTargetDpr();
    this.applyGraphicsToRenderer();
    if (this.bloomPass) {
      this.bloomPass.strength = graphics.preset === 'ultra' ? 0.08 : 0.05;
      this.bloomPass.radius = 0.18;
      this.bloomPass.threshold = 1.8;
    }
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
    this.composer?.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = this.graphics.preset !== 'performance';
  }

  private clearBannerTimer(): void {
    if (this.bannerClearTimer !== null) {
      window.clearTimeout(this.bannerClearTimer);
      this.bannerClearTimer = null;
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public loadShowcase(arenaId: ArenaId, p1Id: FighterId, p2Id: FighterId): void {
    this.clearBannerTimer();
    this.showcaseMode = true;
    this.paused = false;
    this.slowMoTimer = 0;
    this.clearTeamsAndArena();
    this.buildArenaScene(arenaId);
    this.p1Team = [this.createFighter('p1', p1Id, -2.6, 0, 1)];
    this.p2Team = [this.createFighter('p2', p2Id, 2.6, 0, -1)];
    this.p1ActiveIdx = 0;
    this.p2ActiveIdx = 0;
    this.bannerText = null;
  }

  public startMatch(config: MatchConfig): void {
    this.clearBannerTimer();
    this.showcaseMode = false;
    this.paused = false;
    this.slowMoTimer = 0;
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
    this.damageByP1 = 0;
    this.ai.reset();

    this.clearTeamsAndArena();
    this.buildArenaScene(config.arenaId);

    this.p1Team = config.p1Team.map((id, idx) =>
      this.createFighter('p1', id, -3.5, 0, 1, idx === 0),
    );
    this.p2Team = config.p2Team.map((id, idx) =>
      this.createFighter('p2', id, 3.5, 0, -1, idx === 0),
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
    this.slowMoTimer = 0;
    this.vfx?.clearProjectiles();
    this.tagCooldownP1 = 0;
    this.tagCooldownP2 = 0;

    const p1 = this.p1Team[this.p1ActiveIdx];
    const p2 = this.p2Team[this.p2ActiveIdx];

    if (this.mode === '1v1') {
      this.resetFighterForRound(p1, -3.5, 1);
      this.resetFighterForRound(p2, 3.5, -1);
    } else {
      this.resetFighterPosition(p1, -3.5, 1);
      this.resetFighterPosition(p2, 3.5, -1);
    }

    if (this.round === 1) {
      this.introElapsed = 0;
      this.introDuration = 2.45;
      this.phaseTimer = this.introDuration;
      this.p1IntroTriggered = false;
      this.p2IntroTriggered = false;
      this.setupFighterEntrance(p1, -3.5, 1);
      this.setupFighterEntrance(p2, 3.5, -1);
      this.bannerText = `${p1.spec.name}: "${p1.spec.entranceLine}"`;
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
    const style = f.spec.entranceStyle;
    f.facing = facing;
    f.state = 'entrance';
    f.isFlying = f.spec.canFly && style === 'hex_descend';
    if (
      style === 'superhero_landing' ||
      style === 'bifrost_drop' ||
      style === 'photon_dive' ||
      style === 'meteor_slam'
    ) {
      f.pos.set(targetX, 3.6, 0);
    } else if (style === 'hex_descend') {
      f.pos.set(targetX, 2.7, 0);
    } else if (style === 'web_swing') {
      f.pos.set(f.side === 'p1' ? -9.6 : 9.6, 3.2, 0);
    } else if (style === 'portal_step' || style === 'illusion_reveal') {
      f.pos.set(f.side === 'p1' ? -5.0 : 5.0, 0, 0);
    } else {
      f.pos.set(f.side === 'p1' ? -8.6 : 8.6, 0.35, 0);
    }
    f.vel.set(0, 0, 0);
    f.rig.rootGroup.position.copy(f.pos);
    f.rig.setAnimationState('entrance', null, 1, 'rightHand', f.isFlying);
  }

  private resetFighterForRound(f: FighterEntity, x: number, facing: number): void {
    f.hp = f.spec.maxHp;
    f.guard = f.spec.maxGuard;
    f.alive = true;
    f.comboCount = 0;
    f.comboResetTimer = 0;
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
    f.activeAttack = null;
    f.attackElapsed = 0;
    f.attackHitConfirmed = false;
    f.projectileFired = false;
    f.bufferedAttack = null;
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
  ): FighterEntity {
    const spec = FIGHTERS[id];
    const rig = new FighterRig(spec, this.shadowTex!);
    rig.rootGroup.position.set(x, 0, z);
    rig.rootGroup.visible = visible;
    this.scene.add(rig.rootGroup);

    return {
      side,
      spec,
      rig,
      hp: spec.maxHp,
      guard: spec.maxGuard,
      meter: 25,
      alive: true,
      isFlying: false,
      pos: new THREE.Vector3(x, 0, z),
      vel: new THREE.Vector3(),
      facing,
      state: 'idle',
      stateTimer: 0,
      invulnTimer: 0,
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
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
    this.bloomPass?.setSize(width, height);
  };

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let polls = 0;
      const poll = () => {
        if (this.disposed) return;
        polls++;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED && polls < 4) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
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
            this.composer?.setPixelRatio(this.currentDprScale);
          } else if (avgMs < 14.5 && this.currentDprScale < maxDpr) {
            this.currentDprScale = Math.min(maxDpr, this.currentDprScale + 0.1);
            this.renderer.setPixelRatio(this.currentDprScale);
            this.composer?.setPixelRatio(this.currentDprScale);
          }
        }
      }

      if (!this.paused) {
        this.stepSimulation(dt);
      }

      if (this.composer && this.graphics.preset !== 'performance') {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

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
      this.roundTimer = Math.max(0, this.roundTimer - simDt);

      const p1Input = this.inputProvider();
      const nearestProjDist = this.getNearestIncomingProjectileDist(p2);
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

      if (!activeP1.alive || !activeP2.alive || this.roundTimer <= 0) {
        this.handleCombatKnockoutOrTimeout(activeP1, activeP2);
      }
    } else if (this.roundPhase === 'ko_wait') {
      this.phaseTimer -= rawDt;
      this.stepFighterPhysicsOnly(p1, simDt);
      this.stepFighterPhysicsOnly(p2, simDt);
      this.stepFighterRigOnly(p1, p2, simDt);
      this.stepFighterRigOnly(p2, p1, simDt);

      if (this.phaseTimer <= 0) {
        this.advanceAfterKo(p1, p2);
      }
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

      const p2LocalT = this.introElapsed - 0.95;
      if (p2LocalT >= 0 && !this.p2IntroTriggered && this.introElapsed < 1.95) {
        this.bannerText = `${p2.spec.name}: "${p2.spec.entranceLine}"`;
      }
      this.p2IntroTriggered = this.advanceEntranceFighter(
        p2,
        p2LocalT,
        this.p2IntroTriggered,
        3.5,
      );

      if (this.phaseTimer <= 0.45) {
        this.bannerText = 'FIGHT!';
      }
    } else if (this.phaseTimer <= 0.35) {
      this.bannerText = 'FIGHT!';
    }

    if (this.phaseTimer <= 0) {
      this.roundPhase = 'fight';
      this.bannerText = null;
      p1.rig.rootGroup.visible = true;
      p2.rig.rootGroup.visible = true;
      if (p1.state === 'entrance') p1.state = p1.isFlying ? 'jump' : 'idle';
      if (p2.state === 'entrance') p2.state = p2.isFlying ? 'jump' : 'idle';
    }

    this.stepFighterRigOnly(p1, p2, simDt);
    this.stepFighterRigOnly(p2, p1, simDt);
  }

  private advanceEntranceFighter(
    f: FighterEntity,
    localT: number,
    triggered: boolean,
    targetX: number,
  ): boolean {
    const style = f.spec.entranceStyle;
    const isPortal = style === 'portal_step' || style === 'illusion_reveal';

    if (localT < 0) {
      if (isPortal) {
        f.rig.rootGroup.visible = false;
      }
      return triggered;
    }

    f.rig.rootGroup.visible = true;
    const progress = THREE.MathUtils.clamp(localT / 0.56, 0, 1);
    const easeOut = 1 - Math.pow(1 - progress, 3);
    const startX = f.side === 'p1' ? -8.6 : 8.6;
    const portalX = f.side === 'p1' ? -5.0 : 5.0;
    const finalY = style === 'hex_descend' && f.spec.canFly ? 0.72 : 0;

    if (
      style === 'superhero_landing' ||
      style === 'bifrost_drop' ||
      style === 'photon_dive' ||
      style === 'meteor_slam'
    ) {
      f.pos.set(targetX, THREE.MathUtils.lerp(3.6, 0, Math.min(1, progress * 1.25)), 0);
    } else if (style === 'hex_descend') {
      f.pos.set(targetX, THREE.MathUtils.lerp(2.7, finalY, easeOut), 0);
    } else if (style === 'web_swing') {
      const swingStart = f.side === 'p1' ? -9.6 : 9.6;
      const arc = Math.sin(progress * Math.PI) * 0.9;
      f.pos.set(
        THREE.MathUtils.lerp(swingStart, targetX, easeOut),
        THREE.MathUtils.lerp(3.2, 0, easeOut) + arc * (1 - progress),
        0,
      );
    } else if (isPortal) {
      f.pos.set(THREE.MathUtils.lerp(portalX, targetX, easeOut), 0, 0);
    } else {
      const hop = Math.sin(progress * Math.PI) * (style === 'acrobat_flip' ? 1.85 : 1.15);
      f.pos.set(THREE.MathUtils.lerp(startX, targetX, easeOut), hop, 0);
    }

    f.rig.rootGroup.position.copy(f.pos);

    const triggerAt = isPortal ? 0.05 : style === 'hex_descend' ? 0.12 : 0.42;
    if (!triggered && localT >= triggerAt) {
      triggered = true;
      this.sound.playEntrance(style);
      const fxColor = f.spec.palette.emissive;

      if (style === 'bifrost_drop') {
        _vecA.set(targetX, 0.05, 0);
        this.vfx?.spawnLightningStrike(_vecA, fxColor, 1.35);
        this.shakeIntensity = 0.28;
      } else if (isPortal) {
        _vecA.set(portalX + f.facing * 0.4, 1.25, 0);
        this.vfx?.spawnPortalEffect(_vecA, fxColor);
      } else if (
        style === 'superhero_landing' ||
        style === 'meteor_slam' ||
        style === 'photon_dive'
      ) {
        _vecA.set(targetX, 0.08, 0);
        this.vfx?.spawnShockwave(_vecA, fxColor, style === 'meteor_slam' ? 4.4 : 3.4, true);
        this.vfx?.spawnImpactBurst(_vecA, fxColor, 18, 8.2, 0.48);
        this.shakeIntensity = style === 'meteor_slam' ? 0.34 : 0.22;
      } else if (style === 'claw_unsheathe' || style === 'panther_pounce') {
        _vecA.set(targetX, 1.25, 0);
        this.vfx?.spawnSlashArc(_vecA, f.facing, fxColor, 1.25, 0.36);
        this.vfx?.spawnImpactBurst(_vecA, fxColor, 12, 6.0, 0.38);
      } else {
        _vecA.set(targetX, 0.35, 0);
        this.vfx?.spawnImpactBurst(_vecA, fxColor, 12, 6.2, 0.4);
      }

      if (this.arena) {
        this.arena.flashLight.color.set(fxColor);
        this.arena.flashLight.position.set(targetX, 1.8, 0.4);
        this.arena.flashLight.intensity = 6;
      }
    }

    if (localT >= 0.85) {
      f.state = f.isFlying ? 'jump' : 'idle';
    } else {
      f.state = 'entrance';
    }

    return triggered;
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

    if (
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
        f.state = 'block';
        f.vel.x *= 0.7;
      } else if (f.isFlying) {
        // Free 2D Aerial Flight (horizontal boost + hover ascent/descent)
        const flySpeed = f.spec.walkSpeed * 1.24;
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
        if (Math.abs(input.moveX) > 0.08) {
          f.vel.x = input.moveX * f.spec.walkSpeed;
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
    const yaw = opp.pos.x >= f.pos.x ? Math.PI / 2 : -Math.PI / 2;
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
        this.applyHit(attacker, defender, proj.pos, {
          id: 'special',
          name: 'Energy Blast',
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
      defender.guard = Math.max(0, defender.guard - move.guardDamage);
      defender.hp = Math.max(1, defender.hp - move.chipDamage);
      attacker.meter = Math.min(100, attacker.meter + move.meterGain * 0.6);
      defender.meter = Math.min(100, defender.meter + 6);
      defender.vel.x = pushSign * move.knockbackX * 0.45;

      if (defender.guard <= 0) {
        defender.state = 'guard_break';
        defender.stateTimer = 0.95;
        this.hitstopTimer = 0.075;
        this.shakeIntensity = 0.4;
        this.vfx?.spawnShockwave(impactPoint, '#ef4444', 3.4, false);
        this.vfx?.spawnImpactBurst(impactPoint, '#f97316', 20, 10);
        this.sound.playGuardBreak();
        this.emitProjectedPopup(impactPoint, 'GUARD BREAK!', 'break', defender.side);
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

    const actualDamage = move.damage;
    defender.hp = Math.max(0, defender.hp - actualDamage);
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

    const isHeavy = move.id === 'heavy' || move.id === 'combo_finisher' || move.id === 'special';
    const popupKind: CombatPopupKind =
      move.id === 'ultimate' ? 'ultimate' : isHeavy ? 'heavy' : 'hit';
    this.emitProjectedPopup(
      impactPoint,
      `-${actualDamage}`,
      popupKind,
      defender.side,
      move.id === 'ultimate' ? move.name.toUpperCase() : isHeavy ? 'CRIT!' : undefined,
    );

    if (defender.hp <= 0) {
      defender.alive = false;
      defender.isFlying = false;
      defender.state = 'ko';
      defender.stateTimer = 1.6;
      if (attacker.side === 'p1') this.kosByP1++;
      this.hitstopTimer = 0.095;
      this.slowMoTimer = 0.92;
      this.shakeIntensity = 0.62;
      this.sound.playKO();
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
      defender.state = 'hitstun';
      defender.stateTimer = move.hitstun;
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

    this.roundPhase = 'ko_wait';
    this.phaseTimer = 1.85;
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
      this.roundPhase = 'match_over';
      const winner =
        this.p1Wins > this.p2Wins ? 'p1' : this.p2Wins > this.p1Wins ? 'p2' : 'draw';
      const winnerFighterId =
        winner === 'p2' ? p2.spec.id : p1.spec.id;
      this.bannerText = winner === 'p1' ? 'VICTORY!' : winner === 'p2' ? `${p2.spec.name} WINS` : 'DRAW';
      this.emitHud(winner, true);
      this.callbacks.onMatchEnd({
        winner,
        mode: this.mode,
        maxCombo: this.maxComboP1,
        kos: this.kosByP1,
        damageDealt: Math.round(this.damageByP1),
        timeRemaining: Math.round(this.roundTimer),
        winnerFighterId,
      });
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
    const isCinemaMoment =
      this.slowMoTimer > 0 || p1.activeAttack === 'ultimate' || p2.activeAttack === 'ultimate';
    const koZoom = this.slowMoTimer > 0 ? -2.4 : 0;
    let desiredDist = THREE.MathUtils.clamp(8.6 + sep * 0.72 + maxAirY * 0.6 + koZoom, 8.2, 15.8);
    let desiredY = THREE.MathUtils.clamp(1.98 + sep * 0.06 + maxAirY * 0.52, 1.95, 3.85);
    let targetFov = isCinemaMoment ? 37.5 : 42;

    if (this.roundPhase === 'intro' && this.round === 1) {
      if (this.introElapsed < 0.95) {
        camTargetX = -1.75;
        camTargetLookX = -2.25;
        desiredDist = 9.8 + Math.max(0, p1.pos.y - 1.0) * 0.45;
        desiredY = 2.0 + Math.max(0, p1.pos.y - 0.6) * 0.55;
        maxAirY = Math.min(p1.pos.y, 3.2);
        targetFov = 40;
      } else if (this.introElapsed < 1.92) {
        camTargetX = 1.75;
        camTargetLookX = 2.25;
        desiredDist = 9.8 + Math.max(0, p2.pos.y - 1.0) * 0.45;
        desiredY = 2.0 + Math.max(0, p2.pos.y - 0.6) * 0.55;
        maxAirY = Math.min(p2.pos.y, 3.2);
        targetFov = 40;
      } else {
        camTargetX = 0;
        camTargetLookX = 0;
        desiredDist = 11.2;
        desiredY = 2.08;
      }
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

    const sig = `${this.round}|${timerVal}|${this.p1Wins}|${this.p2Wins}|${this.bannerText ?? ''}|${p1.spec.id}:${p1Hp}:${p1Guard}:${p1Meter}:${p1.comboCount}:${p1.isFlying}|${p2.spec.id}:${p2Hp}:${p2Guard}:${p2Meter}:${p2.comboCount}:${p2.isFlying}|${tagCd}|${fpsVal}|${directive ?? ''}|${winner ?? ''}`;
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
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);

    this.clearTeamsAndArena();
    this.vfx?.dispose(this.scene);
    this.shadowTex?.dispose();
    this.glowTex?.dispose();
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.envRT?.dispose();
    this.renderer.dispose();
  }
}
