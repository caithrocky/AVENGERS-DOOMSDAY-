import { resolveAnimeSkinPalette } from '../roster';
import { drawHdSpriteFighter, getHdPortraitUrl } from './AnimeSpriteEngine';
import type {
  AnimeSkinVariant,
  ArmorZone,
  AttackId,
  CombatState,
  FighterId,
  FighterPalette,
  FighterSpec,
  GroundPickupKind,
} from '../types';

export interface FighterDrawState {
  spec: FighterSpec;
  skin: AnimeSkinVariant;
  x: number;
  y: number;
  facing: number;
  state: CombatState;
  activeAttack: AttackId | null;
  attackProgress: number; // 0..1
  time: number;
  isFlying: boolean;
  awakened: boolean;
  hitFlash: number; // 0..1
  zoneArmor: Record<ArmorZone, number>;
  zoneWounded: Record<ArmorZone, boolean>;
  heldPickup: GroundPickupKind | null;
  restraintKind: 'web' | 'symbiote' | 'mystic' | 'lightning' | null;
  squashX?: number;
  squashY?: number;
  groundRefY?: number;
}

const INK = '#05070e';

const SKIN_TONES: Partial<Record<FighterId, string>> = {
  thunderclad: '#eab68c',
  vibra_sentinel: '#e8b38a',
  scarlet_mystic: '#f0c4a2',
  doctor_strange: '#e5b28c',
  captain_marvel: '#f0c19d',
  black_widow: '#f0c4a2',
  star_lord: '#e8b38a',
  loki: '#ecc8b0',
  magneto: '#e5c4ae',
  winter_soldier: '#e6b793',
  wolverine: '#e4ad82',
  hulk: '#418c34',
  thanos: '#8057a1',
  vision: '#b91c1c',
};

const CASTER_IDS = new Set<FighterId>([
  'doctor_doomsday',
  'doctor_strange',
  'scarlet_mystic',
  'magneto',
  'loki',
  'thanos',
  'vision',
]);

const ARMORED_IDS = new Set<FighterId>([
  'iron_vanguard',
  'doctor_doomsday',
  'thanos',
  'black_panther',
  'vision',
  'vibra_sentinel',
  'thunderclad',
  'magneto',
  'winter_soldier',
]);

function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return hex;
  const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 255) + amount * 255)));
  const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 255) + amount * 255)));
  const b = Math.max(0, Math.min(255, Math.round((num & 255) + amount * 255)));
  return `rgb(${r},${g},${b})`;
}

function getHairColor(id: FighterId, skin: AnimeSkinVariant): string | null {
  if (skin === 'awakened' && (id === 'captain_marvel' || id === 'thunderclad' || id === 'scarlet_mystic')) {
    return '#fef08a';
  }
  if (skin === 'shadow_ink') {
    if (id === 'black_widow' || id === 'scarlet_mystic') return '#dc2626';
    if (id === 'thunderclad' || id === 'captain_marvel') return '#e4e4e7';
  }
  switch (id) {
    case 'thunderclad':
      return '#eab308';
    case 'captain_marvel':
      return '#facc15';
    case 'black_widow':
      return '#b45309';
    case 'scarlet_mystic':
      return '#7c2d12';
    case 'doctor_strange':
      return '#1e293b';
    case 'loki':
      return '#0f172a';
    case 'magneto':
      return '#e2e8f0';
    case 'winter_soldier':
      return '#18181b';
    case 'hulk':
      return '#14532d';
    case 'vibra_sentinel':
      return '#ca8a04';
    default:
      return null;
  }
}

interface BuildSpec {
  shoulderW: number;
  waistW: number;
  hipW: number;
  torsoH: number;
  armW: number;
  legW: number;
  headR: number;
  armLen: number;
  foreLen: number;
  thighLen: number;
  shinLen: number;
  isBulky: boolean;
}

function getBuild(id: FighterId): BuildSpec {
  if (id === 'hulk') {
    return { shoulderW: 0.44, waistW: 0.27, hipW: 0.26, torsoH: 0.66, armW: 0.145, legW: 0.165, headR: 0.165, armLen: 0.42, foreLen: 0.40, thighLen: 0.46, shinLen: 0.44, isBulky: true };
  }
  if (id === 'thanos') {
    return { shoulderW: 0.41, waistW: 0.24, hipW: 0.25, torsoH: 0.63, armW: 0.132, legW: 0.152, headR: 0.17, armLen: 0.40, foreLen: 0.38, thighLen: 0.47, shinLen: 0.44, isBulky: true };
  }
  if (id === 'venom') {
    return { shoulderW: 0.39, waistW: 0.20, hipW: 0.22, torsoH: 0.61, armW: 0.122, legW: 0.142, headR: 0.168, armLen: 0.40, foreLen: 0.39, thighLen: 0.46, shinLen: 0.44, isBulky: true };
  }
  if (id === 'doctor_doomsday') {
    return { shoulderW: 0.36, waistW: 0.20, hipW: 0.23, torsoH: 0.61, armW: 0.106, legW: 0.124, headR: 0.165, armLen: 0.38, foreLen: 0.36, thighLen: 0.48, shinLen: 0.46, isBulky: true };
  }
  if (id === 'black_widow' || id === 'scarlet_mystic' || id === 'captain_marvel') {
    return { shoulderW: 0.25, waistW: 0.13, hipW: 0.185, torsoH: 0.55, armW: 0.082, legW: 0.105, headR: 0.15, armLen: 0.35, foreLen: 0.33, thighLen: 0.47, shinLen: 0.45, isBulky: false };
  }
  if (id === 'spider_man' || id === 'deadpool') {
    return { shoulderW: 0.29, waistW: 0.155, hipW: 0.185, torsoH: 0.57, armW: 0.092, legW: 0.115, headR: 0.156, armLen: 0.36, foreLen: 0.34, thighLen: 0.47, shinLen: 0.45, isBulky: false };
  }
  if (id === 'wolverine') {
    return { shoulderW: 0.34, waistW: 0.20, hipW: 0.215, torsoH: 0.55, armW: 0.112, legW: 0.132, headR: 0.16, armLen: 0.36, foreLen: 0.34, thighLen: 0.42, shinLen: 0.40, isBulky: true };
  }
  // Iron Man & standard heroic comic build
  return { shoulderW: 0.33, waistW: 0.168, hipW: 0.205, torsoH: 0.59, armW: 0.10, legW: 0.122, headR: 0.156, armLen: 0.37, foreLen: 0.35, thighLen: 0.48, shinLen: 0.46, isBulky: false };
}

interface PoseAngles {
  lean: number;
  bobY: number;
  backArmA: number;
  backForeA: number;
  frontArmA: number;
  frontForeA: number;
  backLegA: number;
  backKneeA: number;
  frontLegA: number;
  frontKneeA: number;
  headTilt: number;
  capeFlare: number;
  smearAlpha: number;
  bodyRot: number;
  castGlow: number;
}

function clampAngle(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function computePose(s: FighterDrawState): PoseAngles {
  const t = s.time;
  const p = s.attackProgress;
  const breathe = Math.sin(t * 3.1 + s.spec.id.length);
  const id = s.spec.id;
  const isIron = id === 'iron_vanguard';
  const isDoom = id === 'doctor_doomsday';
  const isSpidey = id === 'spider_man';
  const isRangedHeavy =
    id === 'star_lord' ||
    id === 'scarlet_mystic' ||
    id === 'doctor_strange' ||
    id === 'magneto' ||
    id === 'captain_marvel' ||
    id === 'vision' ||
    id === 'loki';

  const base: PoseAngles = {
    lean: isIron ? 0.16 : isSpidey ? 0.24 : isDoom ? 0.08 : 0.11,
    bobY: breathe * 0.022,
    backArmA: isDoom ? 0.85 : isIron ? 0.58 : 0.52,
    backForeA: isDoom ? 1.25 : 1.05,
    frontArmA: isDoom ? 0.32 : isIron ? 0.24 : 0.18,
    frontForeA: isDoom ? 0.65 : isIron ? 1.15 : 1.18,
    backLegA: isIron ? -0.46 : isDoom ? -0.36 : -0.38,
    backKneeA: 0.18,
    frontLegA: isIron ? 0.54 : isDoom ? 0.46 : 0.44,
    frontKneeA: 0.52,
    headTilt: isIron ? -0.06 : isDoom ? 0.04 : -0.02,
    capeFlare: 0.22 + Math.sin(t * 3.4) * 0.14,
    smearAlpha: 0,
    bodyRot: 0,
    castGlow: 0,
  };

  let out: PoseAngles = base;

  if (s.state === 'move') {
    const cycle = t * 9.5;
    const stride = Math.sin(cycle);
    out = {
      ...base,
      lean: 0.20,
      bobY: Math.abs(Math.cos(cycle)) * 0.036,
      frontLegA: 0.18 + stride * 0.48,
      frontKneeA: Math.max(0.12, 0.44 - stride * 0.28),
      backLegA: -0.18 - stride * 0.48,
      backKneeA: Math.max(0.12, 0.44 + stride * 0.28),
      frontArmA: 0.28 - stride * 0.38,
      backArmA: 0.42 + stride * 0.38,
      capeFlare: 0.48 + Math.sin(t * 7) * 0.18,
    };
  } else if (s.state === 'dodge') {
    out = {
      ...base,
      lean: 0.38,
      frontLegA: 0.66,
      frontKneeA: 0.72,
      backLegA: -0.58,
      backKneeA: 0.24,
      frontArmA: -0.22,
      frontForeA: 0.65,
      backArmA: -0.42,
      backForeA: 0.55,
      capeFlare: 0.88,
      smearAlpha: 0.55,
    };
  } else if (s.state === 'jump' || s.isFlying) {
    out = {
      ...base,
      lean: isDoom ? 0.06 : 0.16,
      bobY: Math.sin(t * 5.4) * 0.035,
      frontLegA: 0.20,
      frontKneeA: 0.36,
      backLegA: -0.06,
      backKneeA: 0.22,
      frontArmA: 0.34,
      frontForeA: 0.52,
      backArmA: -0.16,
      backForeA: 0.36,
      capeFlare: 0.66 + Math.sin(t * 7) * 0.08,
      castGlow: 0.35,
    };
  } else if (s.state === 'block') {
    out = {
      ...base,
      lean: -0.08,
      frontArmA: 1.02,
      frontForeA: 1.48,
      backArmA: 0.88,
      backForeA: 1.38,
      frontLegA: 0.42,
      frontKneeA: 0.46,
      backLegA: -0.42,
      backKneeA: 0.18,
      capeFlare: 0.12,
    };
  } else if (s.state === 'hitstun' || s.state === 'stunned') {
    out = {
      ...base,
      lean: -0.22,
      headTilt: -0.18,
      frontArmA: 0.58,
      frontForeA: 1.25,
      backArmA: 0.36,
      backForeA: 1.15,
      frontLegA: 0.26,
      frontKneeA: 0.42,
      backLegA: -0.28,
      backKneeA: 0.26,
      capeFlare: 0.52,
    };
  } else if (s.state === 'knockdown' || s.state === 'ko') {
    out = {
      ...base,
      bodyRot: -Math.PI * 0.46,
      lean: 0,
      headTilt: -0.08,
      frontArmA: 0.22,
      frontForeA: 0.18,
      backArmA: -0.16,
      backForeA: 0.14,
      frontLegA: 0.08,
      frontKneeA: 0.06,
      backLegA: -0.08,
      backKneeA: 0.04,
      capeFlare: 0.1,
    };
  } else if (s.state === 'victory') {
    out = {
      ...base,
      lean: -0.05,
      frontArmA: 2.35,
      frontForeA: 0.12,
      backArmA: -0.32,
      backForeA: 0.25,
      frontLegA: 0.28,
      frontKneeA: 0.22,
      backLegA: -0.34,
      backKneeA: 0.14,
      capeFlare: 0.65,
      castGlow: 0.65,
    };
  } else if (s.state === 'attack_startup' || s.state === 'attack_active' || s.state === 'attack_recovery') {
    const atk = s.activeAttack;
    const active = s.state === 'attack_active';
    const windup = s.state === 'attack_startup';
    const power = active ? 1 : windup ? -0.45 * (1 - p) : 0.28;

    if (atk === 'air_kick' || atk === 'light_3' || (atk === 'heavy' && !isRangedHeavy)) {
      out = {
        ...base,
        lean: active ? -0.16 : -0.08,
        frontLegA: active ? 1.38 : windup ? 0.52 : 0.64,
        frontKneeA: active ? 0.08 : 0.78,
        backLegA: -0.26,
        backKneeA: 0.14,
        frontArmA: -0.18 + power * 0.16,
        frontForeA: 0.75,
        backArmA: 0.68,
        backForeA: 0.92,
        capeFlare: 0.74,
        smearAlpha: active ? 0.95 : 0,
      };
    } else if (atk === 'heavy' && isRangedHeavy || atk === 'ultimate') {
      out = {
        ...base,
        lean: active ? 0.22 : -0.16,
        frontArmA: active ? 1.56 : 0.24,
        frontForeA: active ? 0.04 : 1.15,
        backArmA: active ? 1.48 : -0.18,
        backForeA: active ? 0.06 : 1.05,
        frontLegA: 0.52,
        frontKneeA: 0.44,
        backLegA: -0.46,
        backKneeA: 0.18,
        capeFlare: 0.95,
        smearAlpha: 0,
        castGlow: active ? 1.0 : 0.6,
      };
    } else if (atk === 'special') {
      out = {
        ...base,
        lean: active ? 0.18 : -0.14,
        frontArmA: active ? 1.54 : 0.16,
        frontForeA: active ? 0.04 : 1.12,
        backArmA: active ? 0.18 : 0.58,
        backForeA: active ? 0.92 : 1.05,
        frontLegA: 0.48,
        frontKneeA: 0.42,
        backLegA: -0.44,
        backKneeA: 0.18,
        capeFlare: 0.78,
        smearAlpha: 0,
        castGlow: active ? 0.95 : 0.55,
      };
    } else if (atk === 'light_2') {
      out = {
        ...base,
        lean: active ? 0.28 : -0.1,
        backArmA: active ? 1.56 : 0.22,
        backForeA: active ? 0.04 : 1.18,
        frontArmA: active ? 0.08 : 0.45,
        frontForeA: 0.95,
        frontLegA: 0.48,
        frontKneeA: 0.42,
        backLegA: -0.42,
        backKneeA: 0.18,
        capeFlare: 0.56,
        smearAlpha: active ? 0.88 : 0,
      };
    } else {
      out = {
        ...base,
        lean: active ? 0.24 : -0.1,
        frontArmA: active ? 1.56 : 0.12,
        frontForeA: active ? 0.04 : 1.22,
        backArmA: active ? -0.14 : 0.62,
        backForeA: 0.95,
        frontLegA: 0.48,
        frontKneeA: 0.44,
        backLegA: -0.42,
        backKneeA: 0.18,
        capeFlare: 0.56,
        smearAlpha: active ? 0.88 : 0,
      };
    }
  }

  return {
    ...out,
    lean: clampAngle(out.lean, -0.35, 0.42),
    headTilt: clampAngle(out.headTilt, -0.28, 0.28),
    backKneeA: clampAngle(out.backKneeA, 0.0, 1.35),
    frontKneeA: clampAngle(out.frontKneeA, 0.0, 1.35),
    backForeA: clampAngle(out.backForeA, 0.0, 2.1),
    frontForeA: clampAngle(out.frontForeA, 0.0, 2.1),
  };
}

/**
 * Draws a sculpted tapered anatomical/armored limb segment using Bezier curves,
 * dark crisp ink outline, multi-tone cel shading, specular edge glint & cool moonlight rim.
 */
function drawSculptedLimb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  wStart: number,
  wEnd: number,
  color: string,
  armored: boolean,
  isBack: boolean,
  secondaryColor?: string,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const wMid = Math.max(wStart, wEnd) * 1.12;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x1 + nx * wStart * 0.5, y1 + ny * wStart * 0.5);
  ctx.quadraticCurveTo(mx + nx * wMid * 0.58, my + ny * wMid * 0.58, x2 + nx * wEnd * 0.5, y2 + ny * wEnd * 0.5);
  ctx.arc(x2, y2, wEnd * 0.5, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
  ctx.quadraticCurveTo(mx - nx * wMid * 0.54, my - ny * wMid * 0.54, x1 - nx * wStart * 0.5, y1 - ny * wStart * 0.5);
  ctx.arc(x1, y1, wStart * 0.5, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  ctx.closePath();

  const fillBase = isBack ? shadeHex(color, -0.22) : color;
  if (isBack) {
    ctx.fillStyle = shadeHex(fillBase, -0.1);
  } else {
    const cyl = ctx.createLinearGradient(
      mx - nx * wMid * 0.55,
      my - ny * wMid * 0.55,
      mx + nx * wMid * 0.55,
      my + ny * wMid * 0.55,
    );
    cyl.addColorStop(0, shadeHex(fillBase, -0.44));
    cyl.addColorStop(0.32, shadeHex(fillBase, -0.14));
    cyl.addColorStop(0.68, fillBase);
    cyl.addColorStop(0.92, shadeHex(fillBase, armored ? 0.34 : 0.2));
    cyl.addColorStop(1, shadeHex(fillBase, armored ? 0.16 : 0.08));
    ctx.fillStyle = cyl;
  }
  ctx.fill();

  // Clipped interior cel-shading + sleek cuff bands
  ctx.save();
  ctx.clip();

  // Sleek tapered gauntlet/boot cuff accent (distal 30% band, never covering half the limb!)
  if (secondaryColor) {
    const cx0 = x1 + dx * 0.68;
    const cy0 = y1 + dy * 0.68;
    ctx.fillStyle = isBack ? shadeHex(secondaryColor, -0.26) : secondaryColor;
    ctx.beginPath();
    ctx.moveTo(cx0 + nx * wMid * 0.58, cy0 + ny * wMid * 0.58);
    ctx.lineTo(x2 + nx * wEnd * 0.65, y2 + ny * wEnd * 0.65);
    ctx.lineTo(x2 - nx * wEnd * 0.65, y2 - ny * wEnd * 0.65);
    ctx.lineTo(cx0 - nx * wMid * 0.58, cy0 - ny * wMid * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(5,7,14,0.68)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx0 - nx * wMid * 0.56, cy0 - ny * wMid * 0.56);
    ctx.lineTo(cx0 + nx * wMid * 0.56, cy0 + ny * wMid * 0.56);
    ctx.stroke();
  }

  // Sharp specular armor/muscle glint streak along front ridge
  ctx.strokeStyle = armored ? 'rgba(255,255,255,0.68)' : 'rgba(255,255,255,0.28)';
  ctx.lineWidth = Math.max(1.6, wStart * 0.14);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1 + nx * wStart * 0.24, y1 + ny * wStart * 0.24);
  ctx.quadraticCurveTo(mx + nx * wMid * 0.26, my + ny * wMid * 0.26, x2 + nx * wEnd * 0.2, y2 + ny * wEnd * 0.2);
  ctx.stroke();

  // Subtle cool moonlit rim edge on back side matching HD Citadel lighting
  ctx.strokeStyle = 'rgba(147,197,253,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x1 - nx * wStart * 0.44, y1 - ny * wStart * 0.44);
  ctx.lineTo(x2 - nx * wEnd * 0.44, y2 - ny * wEnd * 0.44);
  ctx.stroke();

  // Crisp armored plate seam & rivet / muscular contour line
  if (!isBack) {
    ctx.strokeStyle = armored ? 'rgba(5,7,14,0.58)' : 'rgba(5,7,14,0.28)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(mx - nx * wMid * 0.42, my - ny * wMid * 0.42);
    ctx.lineTo(mx + nx * wMid * 0.46, my + ny * wMid * 0.46);
    ctx.stroke();
    if (armored) {
      ctx.fillStyle = 'rgba(255,255,255,0.48)';
      ctx.beginPath();
      ctx.arc(mx + nx * wMid * 0.22, my + ny * wMid * 0.22, Math.max(1.2, wStart * 0.06), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  // Crisp comic ink outline
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2.3, Math.min(3.4, wStart * 0.14));
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawKneeGuard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  armored: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, -r * 0.65);
  ctx.lineTo(r * 0.72, -r * 0.35);
  ctx.lineTo(r * 0.85, r * 0.22);
  ctx.lineTo(0, r * 0.78);
  ctx.lineTo(-r * 0.62, r * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  if (armored) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(r * 0.18, -r * 0.18, r * 0.24, r * 0.14, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawArticulatedBoot(
  ctx: CanvasRenderingContext2D,
  footX: number,
  footY: number,
  len: number,
  color: string,
  trim: string,
  armored: boolean,
  isBack: boolean,
): void {
  ctx.save();
  ctx.translate(footX, footY);
  const base = isBack ? shadeHex(color, -0.22) : color;
  const h = len * 0.42;

  ctx.fillStyle = base;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-len * 0.34, -h * 0.85);
  ctx.lineTo(len * 0.14, -h * 0.85);
  ctx.lineTo(len * 0.52, -h * 0.28);
  ctx.lineTo(len * 0.74, 0);
  ctx.lineTo(-len * 0.38, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sole plate
  ctx.fillStyle = '#090d16';
  ctx.fillRect(-len * 0.36, -3.5, len * 1.08, 3.5);

  // Armored toe glint + trim strap
  if (armored) {
    ctx.fillStyle = trim;
    ctx.fillRect(-len * 0.22, -h * 0.56, len * 0.42, 3.5);
    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.beginPath();
    ctx.moveTo(len * 0.08, -h * 0.72);
    ctx.lineTo(len * 0.46, -h * 0.26);
    ctx.lineTo(len * 0.28, -h * 0.22);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawHeroHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  isClawOpen: boolean,
  angle: number,
  emissive?: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  if (isClawOpen) {
    // Expressive menacing open casting claw (Doctor Doom / Strange / Wanda)
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r * 0.4);
    ctx.lineTo(r * 0.42, -r * 0.5);
    ctx.lineTo(r * 0.85, -r * 0.88);
    ctx.lineTo(r * 0.55, -r * 0.22);
    ctx.lineTo(r * 1.05, -r * 0.14);
    ctx.lineTo(r * 0.58, r * 0.18);
    ctx.lineTo(r * 0.88, r * 0.65);
    ctx.lineTo(r * 0.15, r * 0.55);
    ctx.lineTo(-r * 0.42, r * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (emissive) {
      ctx.fillStyle = emissive;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(r * 0.35, -r * 0.1, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  } else {
    // Clenched armored comic fist with knuckle ridge
    ctx.beginPath();
    ctx.roundRect(-r * 0.55, -r * 0.58, r * 1.25, r * 1.12, r * 0.3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(5,7,14,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(r * 0.18, -r * 0.46);
    ctx.lineTo(r * 0.18, r * 0.46);
    ctx.moveTo(-r * 0.16, -r * 0.1);
    ctx.lineTo(r * 0.58, -r * 0.1);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(-r * 0.32, -r * 0.44, r * 0.55, r * 0.18);
  }
  ctx.restore();
}

function drawAnimeHead(
  ctx: CanvasRenderingContext2D,
  spec: FighterSpec,
  skin: AnimeSkinVariant,
  p: FighterPalette,
  r: number,
  wounded: boolean,
  time: number,
): void {
  const id = spec.id;
  const skinTone = SKIN_TONES[id];
  const hair = getHairColor(id, skin);

  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2.2, r * 0.11);
  ctx.lineJoin = 'round';

  // Doctor Doom: Iconic Deep Emerald Hood + Shadowed Riveted Steel Faceplate!
  if (id === 'doctor_doomsday') {
    const hoodBase = p.capeColor ?? '#15803d';
    const hoodDark = shadeHex(hoodBase, -0.30);
    const hoodHi = shadeHex(hoodBase, 0.22);

    // Outer flowing draped cowl hood
    ctx.fillStyle = hoodBase;
    ctx.beginPath();
    ctx.moveTo(-r * 1.22, r * 1.02);
    ctx.quadraticCurveTo(-r * 1.18, -r * 0.55, -r * 0.18, -r * 1.28);
    ctx.quadraticCurveTo(r * 0.58, -r * 1.38, r * 1.04, -r * 0.72);
    ctx.quadraticCurveTo(r * 1.18, r * 0.15, r * 0.92, r * 0.96);
    ctx.lineTo(-r * 1.22, r * 1.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Moonlit top-fold highlight on hood crown
    ctx.fillStyle = hoodHi;
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, -r * 0.42);
    ctx.quadraticCurveTo(-r * 0.18, -r * 1.18, r * 0.75, -r * 0.82);
    ctx.quadraticCurveTo(r * 0.08, -r * 0.85, -r * 0.62, -r * 0.2);
    ctx.closePath();
    ctx.fill();

    // Deep pitch-dark hood cavity framing steel mask
    ctx.fillStyle = hoodDark;
    ctx.beginPath();
    ctx.ellipse(r * 0.14, r * 0.05, r * 0.76, r * 0.88, 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#04060b';
    ctx.beginPath();
    ctx.ellipse(r * 0.18, r * 0.05, r * 0.62, r * 0.78, 0.06, 0, Math.PI * 2);
    ctx.fill();

    // Sculpted menacing steel faceplate
    const maskGrad = ctx.createLinearGradient(-r * 0.2, -r * 0.5, r * 0.7, r * 0.6);
    maskGrad.addColorStop(0, '#cbd5e1');
    maskGrad.addColorStop(0.55, '#94a3b8');
    maskGrad.addColorStop(1, '#475569');
    ctx.fillStyle = maskGrad;
    ctx.beginPath();
    ctx.moveTo(-r * 0.22, -r * 0.46);
    ctx.lineTo(r * 0.58, -r * 0.46);
    ctx.lineTo(r * 0.68, r * 0.02);
    ctx.lineTo(r * 0.46, r * 0.66);
    ctx.lineTo(r * 0.06, r * 0.68);
    ctx.lineTo(-r * 0.26, r * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Heavy scowling brow overhang & recessed glowing eye slits
    ctx.fillStyle = '#070a10';
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -r * 0.18);
    ctx.lineTo(r * 0.24, -r * 0.04);
    ctx.lineTo(-r * 0.06, r * 0.04);
    ctx.closePath();
    ctx.moveTo(r * 0.34, -r * 0.04);
    ctx.lineTo(r * 0.66, -r * 0.16);
    ctx.lineTo(r * 0.58, r * 0.04);
    ctx.closePath();
    ctx.fill();

    const eyeGlow = p.emissive;
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.ellipse(r * 0.06, -r * 0.05, r * 0.11, r * 0.045, 0.24, 0, Math.PI * 2);
    ctx.ellipse(r * 0.48, -r * 0.05, r * 0.10, r * 0.045, -0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = eyeGlow;
    ctx.globalAlpha = 0.35 + Math.sin(time * 5) * 0.15;
    ctx.beginPath();
    ctx.arc(r * 0.28, -r * 0.04, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Riveted vertical mouth grille slits
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(1.8, r * 0.075);
    for (let gx = -0.02; gx <= 0.44; gx += 0.11) {
      ctx.beginPath();
      ctx.moveTo(r * gx, r * 0.26);
      ctx.lineTo(r * gx, r * 0.56);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Iron Man: Sleek Sculpted Mark-85 Crimson/Gold Helmet
  if (id === 'iron_vanguard') {
    const cr = p.primary;
    const gd = p.secondary;

    // Aerodynamic red helmet dome
    const hGrad = ctx.createLinearGradient(-r * 0.6, -r * 0.9, r * 0.8, r * 0.8);
    hGrad.addColorStop(0, shadeHex(cr, 0.24));
    hGrad.addColorStop(0.55, cr);
    hGrad.addColorStop(1, shadeHex(cr, -0.32));
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.moveTo(-r * 0.72, -r * 0.32);
    ctx.quadraticCurveTo(-r * 0.68, -r * 1.12, r * 0.12, -r * 1.10);
    ctx.quadraticCurveTo(r * 0.82, -r * 1.02, r * 0.84, -r * 0.18);
    ctx.lineTo(r * 0.68, r * 0.72);
    ctx.lineTo(r * 0.02, r * 0.88);
    ctx.lineTo(-r * 0.64, r * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sculpted gold faceplate
    const fGrad = ctx.createLinearGradient(-r * 0.1, -r * 0.6, r * 0.8, r * 0.7);
    fGrad.addColorStop(0, '#fef08a');
    fGrad.addColorStop(0.45, gd);
    fGrad.addColorStop(1, shadeHex(gd, -0.28));
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -r * 0.74);
    ctx.lineTo(r * 0.52, -r * 0.70);
    ctx.lineTo(r * 0.78, -r * 0.16);
    ctx.lineTo(r * 0.66, r * 0.68);
    ctx.lineTo(r * 0.22, r * 0.84);
    ctx.lineTo(-r * 0.18, r * 0.54);
    ctx.lineTo(-r * 0.24, -r * 0.20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sharp glowing cyan eyes
    ctx.fillStyle = '#070a10';
    ctx.beginPath();
    ctx.moveTo(-r * 0.06, -r * 0.14);
    ctx.lineTo(r * 0.28, -r * 0.02);
    ctx.lineTo(-r * 0.04, r * 0.05);
    ctx.closePath();
    ctx.moveTo(r * 0.36, -r * 0.02);
    ctx.lineTo(r * 0.70, -r * 0.14);
    ctx.lineTo(r * 0.64, r * 0.05);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(-r * 0.02, -r * 0.09);
    ctx.lineTo(r * 0.25, -r * 0.01);
    ctx.lineTo(-r * 0.02, r * 0.03);
    ctx.closePath();
    ctx.moveTo(r * 0.39, -r * 0.01);
    ctx.lineTo(r * 0.66, -r * 0.09);
    ctx.lineTo(r * 0.62, r * 0.03);
    ctx.closePath();
    ctx.fill();

    // Mouth slit & jawline seam
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.8, r * 0.065);
    ctx.beginPath();
    ctx.moveTo(-r * 0.02, r * 0.42);
    ctx.lineTo(r * 0.52, r * 0.42);
    ctx.stroke();

    // Specular crown glint
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.22, -r * 0.74, r * 0.34, r * 0.11, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Standard Heroic Sculpted Head / Mask / Helmet (All other 18 fighters)
  const baseFill = skinTone ?? p.primary;
  ctx.fillStyle = baseFill;
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, -r * 0.28);
  ctx.quadraticCurveTo(-r * 0.68, -r * 1.05, r * 0.06, -r * 1.05);
  ctx.quadraticCurveTo(r * 0.78, -r * 1.02, r * 0.78, -r * 0.12);
  ctx.lineTo(r * 0.58, r * 0.68);
  ctx.lineTo(r * 0.06, r * 0.88);
  ctx.lineTo(-r * 0.56, r * 0.56);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Shading on back side of head
  ctx.fillStyle = shadeHex(baseFill, -0.22);
  ctx.beginPath();
  ctx.moveTo(-r * 0.70, -r * 0.28);
  ctx.quadraticCurveTo(-r * 0.66, -r * 0.96, -r * 0.05, -r * 1.0);
  ctx.lineTo(-r * 0.18, r * 0.72);
  ctx.lineTo(-r * 0.56, r * 0.56);
  ctx.closePath();
  ctx.fill();

  // Bespoke Helmets / Masks / Hair / Horns
  if (id === 'spider_man' || id === 'deadpool') {
    if (id === 'spider_man') {
      ctx.strokeStyle = 'rgba(5,7,14,0.42)';
      ctx.lineWidth = 1.2;
      for (let a = -1.2; a <= 1.2; a += 0.55) {
        ctx.beginPath();
        ctx.moveTo(r * 0.28, -r * 0.05);
        ctx.lineTo(r * 0.28 + Math.cos(a) * r * 0.9, -r * 0.05 + Math.sin(a) * r * 0.95);
        ctx.stroke();
      }
      // Classic angled white spider lenses
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-r * 0.16, -r * 0.24);
      ctx.quadraticCurveTo(r * 0.06, -r * 0.36, r * 0.26, -r * 0.02);
      ctx.quadraticCurveTo(-r * 0.04, r * 0.12, -r * 0.16, -r * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.36, -r * 0.02);
      ctx.quadraticCurveTo(r * 0.54, -r * 0.32, r * 0.76, -r * 0.20);
      ctx.quadraticCurveTo(r * 0.66, r * 0.12, r * 0.36, -r * 0.02);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Deadpool dark eye patches
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(r * 0.05, -r * 0.1, r * 0.24, r * 0.36, -0.18, 0, Math.PI * 2);
      ctx.ellipse(r * 0.56, -r * 0.1, r * 0.20, r * 0.34, 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(r * 0.08, -r * 0.08, r * 0.13, r * 0.05, 0.15, 0, Math.PI * 2);
      ctx.ellipse(r * 0.54, -r * 0.08, r * 0.12, r * 0.05, -0.15, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'venom') {
    // Glossy obsidian symbiote + fierce white jagged eyes + fanged grin
    ctx.fillStyle = '#090c14';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, -r * 0.42);
    ctx.lineTo(r * 0.24, -r * 0.02);
    ctx.lineTo(-r * 0.18, r * 0.05);
    ctx.closePath();
    ctx.moveTo(r * 0.4, -r * 0.02);
    ctx.lineTo(r * 0.85, -r * 0.44);
    ctx.lineTo(r * 0.72, r * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.ellipse(r * 0.28, r * 0.42, r * 0.48, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (let tx = -0.1; tx <= 0.6; tx += 0.14) {
      ctx.beginPath();
      ctx.moveTo(r * tx, r * 0.26);
      ctx.lineTo(r * (tx + 0.06), r * 0.46);
      ctx.lineTo(r * (tx + 0.12), r * 0.26);
      ctx.closePath();
      ctx.fill();
    }
  } else if (id === 'thanos') {
    // Ornate golden Titan helmet + chin grooves + glowing eyes
    ctx.fillStyle = p.secondary;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-r * 0.82, -r * 0.16);
    ctx.quadraticCurveTo(-r * 0.72, -r * 1.18, r * 0.1, -r * 1.14);
    ctx.quadraticCurveTo(r * 0.88, -r * 1.04, r * 0.88, -r * 0.12);
    ctx.lineTo(r * 0.62, -r * 0.18);
    ctx.lineTo(r * 0.42, -r * 0.68);
    ctx.lineTo(-r * 0.26, -r * 0.30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Glowing fierce eyes
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(-r * 0.05, -r * 0.08, r * 0.26, r * 0.11);
    ctx.fillRect(r * 0.42, -r * 0.08, r * 0.24, r * 0.11);
    // Vertical chin grooves
    ctx.strokeStyle = 'rgba(20,10,35,0.65)';
    ctx.lineWidth = 1.6;
    for (let cx = -0.14; cx <= 0.44; cx += 0.14) {
      ctx.beginPath();
      ctx.moveTo(r * cx, r * 0.44);
      ctx.lineTo(r * cx, r * 0.78);
      ctx.stroke();
    }
  } else if (id === 'wolverine' || id === 'black_panther' || id === 'vibra_sentinel') {
    ctx.fillStyle = p.primary;
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, 0);
    ctx.quadraticCurveTo(-r * 0.72, -r * 1.12, r * 0.1, -r * 1.08);
    ctx.quadraticCurveTo(r * 0.82, -r * 0.98, r * 0.82, -r * 0.08);
    ctx.lineTo(r * 0.56, r * 0.14);
    ctx.lineTo(-r * 0.64, r * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (id === 'wolverine' || id === 'black_panther') {
      // Sharp swept mask fins / ears
      ctx.fillStyle = id === 'wolverine' ? '#0f172a' : p.primary;
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 0.35);
      ctx.lineTo(-r * 0.95, -r * 1.28);
      ctx.lineTo(-r * 0.15, -r * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.25, -r * 0.52);
      ctx.lineTo(r * 0.68, -r * 1.28);
      ctx.lineTo(r * 0.58, -r * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Cap forehead "A" emblem
      ctx.fillStyle = '#f8fafc';
      ctx.font = `900 ${Math.round(r * 0.68)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('A', r * 0.35, -r * 0.32);
    }
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-r * 0.04, -r * 0.12, r * 0.26, r * 0.10);
    ctx.fillRect(r * 0.42, -r * 0.12, r * 0.24, r * 0.10);
  } else {
    // Hair / Crown / Horns + Heroic Eyes for human/cosmic heroes
    if (hair) {
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.moveTo(-r * 0.88, r * 0.15);
      ctx.quadraticCurveTo(-r * 0.94, -r * 1.18, r * 0.08, -r * 1.14);
      ctx.quadraticCurveTo(r * 0.88, -r * 1.06, r * 0.82, -r * 0.25);
      ctx.lineTo(r * 0.56, -r * 0.44);
      ctx.lineTo(-r * 0.24, -r * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (id === 'loki') {
      // Curved golden horns
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(-r * 0.22, -r * 0.65);
      ctx.quadraticCurveTo(-r * 0.85, -r * 1.75, -r * 0.15, -r * 1.9);
      ctx.quadraticCurveTo(-r * 0.35, -r * 1.38, r * 0.08, -r * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.25, -r * 0.68);
      ctx.quadraticCurveTo(r * 1.05, -r * 1.65, r * 0.68, -r * 1.92);
      ctx.quadraticCurveTo(r * 0.62, -r * 1.35, r * 0.52, -r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'scarlet_mystic') {
      // Crimson Scarlet Witch tiara
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, -r * 0.32);
      ctx.lineTo(-r * 0.28, -r * 1.24);
      ctx.lineTo(r * 0.16, -r * 0.62);
      ctx.lineTo(r * 0.58, -r * 1.22);
      ctx.lineTo(r * 0.72, -r * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'vision') {
      // Glowing yellow Mind Stone
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(r * 0.26, -r * 0.72);
      ctx.lineTo(r * 0.38, -r * 0.54);
      ctx.lineTo(r * 0.26, -r * 0.36);
      ctx.lineTo(r * 0.14, -r * 0.54);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'magneto') {
      ctx.fillStyle = p.primary;
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, r * 0.25);
      ctx.quadraticCurveTo(-r * 0.75, -r * 1.18, r * 0.12, -r * 1.12);
      ctx.quadraticCurveTo(r * 0.9, -r * 1.02, r * 0.86, r * 0.18);
      ctx.lineTo(r * 0.62, r * 0.18);
      ctx.lineTo(r * 0.52, -r * 0.34);
      ctx.lineTo(-r * 0.22, -r * 0.24);
      ctx.lineTo(-r * 0.46, r * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'star_lord') {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.ellipse(r * 0.15, -r * 0.08, r * 0.76, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(r * 0.06, -r * 0.12, r * 0.16, 0, Math.PI * 2);
      ctx.arc(r * 0.54, -r * 0.12, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    if (id !== 'star_lord') {
      // Heroic sharp anime eyes
      ctx.fillStyle = '#090d16';
      ctx.fillRect(-r * 0.06, -r * 0.15, r * 0.30, r * 0.16);
      ctx.fillRect(r * 0.40, -r * 0.15, r * 0.28, r * 0.16);
      ctx.fillStyle = id === 'hulk' ? '#a3e635' : id === 'thunderclad' || id === 'captain_marvel' ? '#bae6fd' : '#f8fafc';
      ctx.fillRect(-r * 0.01, -r * 0.10, r * 0.19, r * 0.09);
      ctx.fillRect(r * 0.44, -r * 0.10, r * 0.18, r * 0.09);
      // Determined mouth line
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(r * 0.05, r * 0.38);
      ctx.lineTo(r * 0.44, r * 0.34);
      ctx.stroke();
    }
  }

  // Visible battle wound gash if head armor broken
  if (wounded) {
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = Math.max(2, r * 0.08);
    ctx.beginPath();
    ctx.moveTo(r * 0.22, -r * 0.38);
    ctx.lineTo(r * 0.45, r * 0.25);
    ctx.stroke();
  }

  ctx.restore();
}

function drawHeldWeaponOrProp(
  ctx: CanvasRenderingContext2D,
  spec: FighterSpec,
  p: FighterPalette,
  hx: number,
  hy: number,
  angle: number,
  unit: number,
  heldPickup: GroundPickupKind | null,
): void {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;

  if (heldPickup) {
    ctx.fillStyle =
      heldPickup === 'crystal_shard'
        ? '#38bdf8'
        : heldPickup === 'steel_beam'
          ? '#94a3b8'
          : heldPickup === 'metal_crate'
            ? '#d97706'
            : '#64748b';
    ctx.fillRect(-unit * 0.09, -unit * 0.25, unit * 0.48, unit * 0.2);
    ctx.strokeRect(-unit * 0.09, -unit * 0.25, unit * 0.48, unit * 0.2);
    ctx.restore();
    return;
  }

  switch (spec.weapon) {
    case 'shield': {
      // Iconic glossy vibranium red/white/blue concentric star shield
      const sx = unit * 0.08;
      const r0 = unit * 0.37;
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(sx, 0, r0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(sx, 0, r0 * 0.76, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(sx, 0, r0 * 0.54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath();
      ctx.arc(sx, 0, r0 * 0.34, 0, Math.PI * 2);
      ctx.fill();
      // White center star
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        const ia = a + Math.PI / 5;
        const px0 = sx + Math.cos(a) * r0 * 0.28;
        const py0 = Math.sin(a) * r0 * 0.28;
        const px1 = sx + Math.cos(ia) * r0 * 0.12;
        const py1 = Math.sin(ia) * r0 * 0.12;
        if (i === 0) ctx.moveTo(px0, py0);
        else ctx.lineTo(px0, py0);
        ctx.lineTo(px1, py1);
      }
      ctx.closePath();
      ctx.fill();
      // Specular metallic sheen sweep
      const shg = ctx.createLinearGradient(sx - r0, -r0, sx + r0, r0);
      shg.addColorStop(0, 'rgba(255,255,255,0.42)');
      shg.addColorStop(0.45, 'rgba(255,255,255,0)');
      shg.addColorStop(1, 'rgba(15,23,42,0.28)');
      ctx.fillStyle = shg;
      ctx.beginPath();
      ctx.arc(sx, 0, r0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'hammer': {
      // Sculpted Asgardian Mjolnir with leather grip wraps, beveled uru metal head & rune glow
      ctx.fillStyle = '#451a03';
      ctx.fillRect(0, -unit * 0.036, unit * 0.36, unit * 0.072);
      ctx.strokeRect(0, -unit * 0.036, unit * 0.36, unit * 0.072);
      const hg = ctx.createLinearGradient(unit * 0.26, -unit * 0.19, unit * 0.54, unit * 0.19);
      hg.addColorStop(0, '#f1f5f9');
      hg.addColorStop(0.45, '#94a3b8');
      hg.addColorStop(1, '#334155');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.roundRect(unit * 0.27, -unit * 0.18, unit * 0.26, unit * 0.36, 4);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(125,211,252,0.85)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(unit * 0.31, -unit * 0.13, unit * 0.18, unit * 0.26);
      break;
    }
    case 'claws': {
      ctx.fillStyle = '#e2e8f0';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * unit * 0.065);
        ctx.lineTo(unit * 0.42, i * unit * 0.075 - unit * 0.015);
        ctx.lineTo(0, i * unit * 0.065 + unit * 0.025);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case 'dual_blades': {
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(0, -unit * 0.03);
      ctx.lineTo(unit * 0.72, -unit * 0.05);
      ctx.lineTo(unit * 0.80, unit * 0.01);
      ctx.lineTo(0, unit * 0.04);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'heavy_fist': {
      if (spec.id === 'thanos') {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.roundRect(-unit * 0.1, -unit * 0.14, unit * 0.28, unit * 0.28, 5);
        ctx.fill();
        ctx.stroke();
        const stones = ['#a855f7', '#38bdf8', '#ef4444', '#f97316', '#22c55e', '#fef08a'];
        for (let i = 0; i < stones.length; i++) {
          ctx.fillStyle = stones[i];
          ctx.beginPath();
          ctx.arc(unit * 0.04 + (i % 3) * 6, -unit * 0.05 + Math.floor(i / 3) * 8, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'repulsors': {
      // Soft glowing cyan palm repulsor emitter (no chunky opaque disc)
      const rg = ctx.createRadialGradient(unit * 0.04, 0, 1, unit * 0.04, 0, unit * 0.16);
      rg.addColorStop(0, 'rgba(255,255,255,0.95)');
      rg.addColorStop(0.35, 'rgba(125,211,252,0.72)');
      rg.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(unit * 0.04, 0, unit * 0.16, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

export function drawAnimeFighter(
  ctx: CanvasRenderingContext2D,
  s: FighterDrawState,
  w2sx: (x: number) => number,
  w2sy: (y: number) => number,
  pxPerUnit: number,
): void {
  const p = resolveAnimeSkinPalette(s.spec, s.skin);
  // Use real HD Capcom/MvC2 pixel-art sprites for headline fighters!
  if (drawHdSpriteFighter(ctx, s, p, w2sx, w2sy, pxPerUnit)) {
    return;
  }
  const build = getBuild(s.spec.id);
  const pose = computePose(s);
  const unit = pxPerUnit * s.spec.scale * 1.16;
  const sx = w2sx(s.x);
  const sy = w2sy(s.y);
  const groundY = s.groundRefY ?? w2sy(0);
  const id = s.spec.id;
  const armored = ARMORED_IDS.has(id);
  const isCaster = CASTER_IDS.has(id);
  const isDoom = id === 'doctor_doomsday';
  const isIron = id === 'iron_vanguard';
  const isThanos = id === 'thanos';

  const legSpan = build.thighLen + build.shinLen;
  // Exact foot-to-hip height so boots plant solidly onto floorY without hovering!
  const hipY = -unit * (legSpan * 0.85) + pose.bobY * unit;
  const torsoH = build.torsoH * unit;
  const shY = -torsoH;
  const armLen = build.armLen * unit;
  const foreLen = build.foreLen * unit;
  const thighLen = build.thighLen * unit;
  const shinLen = build.shinLen * unit;
  const armW = build.armW * unit;
  const legW = build.legW * unit;

  // 1. Grounded Contact Shadow directly beneath boots
  const heightRatio = Math.max(0.28, 1 - s.y * 0.18);
  ctx.save();
  ctx.fillStyle = `rgba(3,5,12,${(0.68 * heightRatio).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(sx, groundY + 4, unit * 0.62 * heightRatio, Math.max(5, unit * 0.11 * heightRatio), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(s.facing * (s.squashX ?? 1), s.squashY ?? 1);
  ctx.rotate(pose.bodyRot);

  // Subtle Awakened / Power-Up Rim Glow Aura
  if (s.awakened || pose.castGlow > 0.25) {
    const aGrad = ctx.createRadialGradient(0, hipY - torsoH * 0.45, unit * 0.15, 0, hipY - torsoH * 0.45, unit * 1.15);
    aGrad.addColorStop(0, s.awakened ? 'rgba(254,240,138,0.34)' : `${p.emissive}44`);
    aGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aGrad;
    ctx.beginPath();
    ctx.arc(0, hipY - torsoH * 0.45, unit * 1.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Dramatic Flowing Pleated Cape (behind body!)
  if (p.capeColor) {
    const cCol = p.capeColor;
    const cDark = shadeHex(cCol, -0.34);
    const cHi = shadeHex(cCol, 0.20);
    const flutter = Math.sin(s.time * 4.4) * unit * 0.11;
    const spread = pose.capeFlare * unit * 0.68;

    ctx.save();
    ctx.translate(0, hipY);
    ctx.rotate(pose.lean * 0.45);
    ctx.fillStyle = cCol;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-build.shoulderW * unit * 0.56, shY + unit * 0.04);
    ctx.quadraticCurveTo(
      -unit * 0.58 - spread * 0.55,
      shY + unit * 0.55,
      -unit * 0.78 - spread + flutter,
      unit * 0.70,
    );
    ctx.lineTo(-unit * 0.48 - spread * 0.55 + flutter * 0.5, unit * 0.52);
    ctx.lineTo(-unit * 0.30 - spread * 0.35 + flutter * 0.3, unit * 0.74);
    ctx.lineTo(-unit * 0.06, unit * 0.52);
    ctx.lineTo(build.shoulderW * unit * 0.28, shY + unit * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rich vertical cloth pleat shadow & emerald ridge highlight
    ctx.fillStyle = cDark;
    ctx.beginPath();
    ctx.moveTo(-build.shoulderW * unit * 0.30, shY + unit * 0.18);
    ctx.lineTo(-unit * 0.48 - spread * 0.55 + flutter * 0.5, unit * 0.52);
    ctx.lineTo(-unit * 0.30 - spread * 0.35 + flutter * 0.3, unit * 0.74);
    ctx.lineTo(-unit * 0.12, shY + unit * 0.48);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = cHi;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-build.shoulderW * unit * 0.50, shY + unit * 0.12);
    ctx.quadraticCurveTo(-unit * 0.50 - spread * 0.48, shY + unit * 0.52, -unit * 0.70 - spread * 0.88 + flutter, unit * 0.62);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Back Leg (planted flat behind fighter)
  const bKneeX = Math.sin(pose.backLegA) * thighLen;
  const bKneeY = hipY + Math.cos(pose.backLegA) * thighLen;
  const bFootX = bKneeX + Math.sin(pose.backLegA - pose.backKneeA) * shinLen;
  const bFootY = bKneeY + Math.cos(pose.backLegA - pose.backKneeA) * shinLen;

  const thighCol = isDoom ? '#94a3b8' : isIron ? p.primary : p.primary;
  const shinCol = isDoom ? '#94a3b8' : isIron ? p.primary : isThanos ? p.secondary : p.secondary;

  drawSculptedLimb(ctx, -unit * 0.06, hipY, bKneeX, bKneeY, legW * 1.08, legW * 0.78, thighCol, armored, true, isIron ? p.secondary : undefined);
  drawSculptedLimb(ctx, bKneeX, bKneeY, bFootX, bFootY, legW * 0.82, legW * 0.62, shinCol, armored, true);
  drawKneeGuard(ctx, bKneeX, bKneeY, legW * 0.56, shadeHex(isIron ? p.secondary : isDoom ? '#cbd5e1' : p.secondary, -0.18), armored);
  drawArticulatedBoot(ctx, bFootX, bFootY, unit * 0.28, isDoom ? '#94a3b8' : isIron ? p.primary : p.secondary, p.accent, armored, true);

  // 4. Back Arm (raised claw for Doom, cocked fist for Iron Man!)
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(pose.lean);
  const bShoulderX = -build.shoulderW * unit * 0.42;
  const bShoulderY = shY + unit * 0.14;
  const bElbowX = bShoulderX + Math.sin(pose.backArmA) * armLen;
  const bElbowY = bShoulderY + Math.cos(pose.backArmA) * armLen;
  const bHandX = bElbowX + Math.sin(pose.backArmA + pose.backForeA) * foreLen;
  const bHandY = bElbowY + Math.cos(pose.backArmA + pose.backForeA) * foreLen;

  drawSculptedLimb(ctx, bShoulderX, bShoulderY, bElbowX, bElbowY, armW * 1.04, armW * 0.78, isIron ? p.primary : isDoom ? '#94a3b8' : p.primary, armored, true, isIron ? p.secondary : undefined);
  drawSculptedLimb(ctx, bElbowX, bElbowY, bHandX, bHandY, armW * 0.86, armW * 0.72, isIron ? p.primary : isDoom ? '#cbd5e1' : p.secondary, armored, true);
  drawHeroHand(ctx, bHandX, bHandY, armW * 0.82, shadeHex(isDoom ? '#cbd5e1' : p.primary, -0.12), isCaster && !isIron, pose.backArmA + pose.backForeA, pose.castGlow > 0.2 ? p.emissive : undefined);
  ctx.restore();

  // 5. Sculpted Heroic Torso + Belt + Tunic Skirt + Armor Plates + Contoured Shoulders
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(pose.lean);

  const sW = build.shoulderW * unit;
  const wW = build.waistW * unit;
  const hW = build.hipW * unit;
  const torsoMain = isDoom ? (p.capeColor ?? '#15803d') : p.primary;

  // Athletic V-taper armored torso silhouette
  const tGrad = ctx.createLinearGradient(-sW, shY, sW, 0);
  tGrad.addColorStop(0, shadeHex(torsoMain, -0.28));
  tGrad.addColorStop(0.45, torsoMain);
  tGrad.addColorStop(0.85, shadeHex(torsoMain, 0.16));
  tGrad.addColorStop(1, shadeHex(torsoMain, -0.12));
  ctx.fillStyle = tGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-sW * 0.88, shY + unit * 0.08);
  ctx.quadraticCurveTo(-sW * 0.35, shY - unit * 0.06, 0, shY - unit * 0.02);
  ctx.quadraticCurveTo(sW * 0.42, shY - unit * 0.06, sW * 0.88, shY + unit * 0.08);
  ctx.quadraticCurveTo(sW * 0.80, shY + torsoH * 0.48, wW * 0.92, -unit * 0.08);
  ctx.lineTo(hW * 0.88, unit * 0.14);
  ctx.lineTo(0, unit * 0.26);
  ctx.lineTo(-hW * 0.88, unit * 0.14);
  ctx.lineTo(-wW * 0.92, -unit * 0.08);
  ctx.quadraticCurveTo(-sW * 0.80, shY + torsoH * 0.48, -sW * 0.88, shY + unit * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Integrated Tight Contoured Shoulder Caps (NO floating balloons!)
  // Tailored shoulders: heavy beveled pauldrons ONLY for armored titans; sleek rounded deltoids for agile heroes!
  const hasPauldrons = id === 'thanos' || id === 'magneto' || id === 'thunderclad';
  const capCol = isDoom ? torsoMain : isIron ? p.primary : hasPauldrons ? p.secondary : p.primary;
  for (const side of [-1, 1]) {
    const cx = side * sW * (hasPauldrons ? 0.68 : 0.60);
    ctx.fillStyle = side < 0 ? shadeHex(capCol, -0.24) : capCol;
    if (hasPauldrons) {
      ctx.beginPath();
      ctx.moveTo(cx - side * unit * 0.12, shY + unit * 0.02);
      ctx.quadraticCurveTo(cx + side * unit * 0.14, shY + unit * 0.01, cx + side * unit * 0.12, shY + unit * 0.20);
      ctx.lineTo(cx - side * unit * 0.08, shY + unit * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx, shY + unit * 0.10, unit * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (side > 0) {
      ctx.fillStyle = armored ? 'rgba(255,255,255,0.48)' : 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(cx + unit * 0.01, shY + unit * 0.07, unit * 0.06, unit * 0.025, 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Hero-specific iconic chest armor & tunic detailing
  if (isIron) {
    // Sculpted gold chest flanks + ribbed crimson abs
    ctx.fillStyle = p.secondary;
    ctx.beginPath();
    ctx.moveTo(-sW * 0.56, shY + unit * 0.10);
    ctx.lineTo(-wW * 0.58, shY + torsoH * 0.56);
    ctx.lineTo(-wW * 0.32, shY + torsoH * 0.42);
    ctx.lineTo(-sW * 0.28, shY + unit * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(sW * 0.56, shY + unit * 0.10);
    ctx.lineTo(wW * 0.58, shY + torsoH * 0.56);
    ctx.lineTo(wW * 0.32, shY + torsoH * 0.42);
    ctx.lineTo(sW * 0.28, shY + unit * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing triangular Cyan Mark-85 Arc Reactor!
    const arX = unit * 0.08;
    const arY = shY + torsoH * 0.32;
    const glow = ctx.createRadialGradient(arX, arY, 1, arX, arY, unit * 0.22);
    glow.addColorStop(0, '#e0f2fe');
    glow.addColorStop(0.4, 'rgba(56,189,248,0.85)');
    glow.addColorStop(1, 'rgba(56,189,248,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(arX, arY, unit * 0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#070b14';
    ctx.beginPath();
    ctx.moveTo(arX - unit * 0.11, arY - unit * 0.07);
    ctx.lineTo(arX + unit * 0.11, arY - unit * 0.07);
    ctx.lineTo(arX, arY + unit * 0.11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(arX - unit * 0.08, arY - unit * 0.05);
    ctx.lineTo(arX + unit * 0.08, arY - unit * 0.05);
    ctx.lineTo(arX, arY + unit * 0.08);
    ctx.closePath();
    ctx.fill();
  } else if (isDoom) {
    // Draped green tunic tabard skirt falling cleanly between steel legs
    ctx.fillStyle = torsoMain;
    ctx.beginPath();
    ctx.moveTo(-hW * 0.88, -unit * 0.02);
    ctx.lineTo(hW * 0.90, -unit * 0.02);
    ctx.lineTo(hW * 1.15, unit * 0.42);
    ctx.lineTo(hW * 0.15, unit * 0.46);
    ctx.lineTo(-hW * 0.12, unit * 0.28);
    ctx.lineTo(-hW * 0.95, unit * 0.46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Heavy wide dark-leather belt + ornate gold rectangular buckle
    ctx.fillStyle = '#291c11';
    ctx.fillRect(-wW * 0.98, -unit * 0.10, wW * 1.96, unit * 0.13);
    ctx.strokeRect(-wW * 0.98, -unit * 0.10, wW * 1.96, unit * 0.13);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-unit * 0.02, -unit * 0.11, unit * 0.16, unit * 0.15);
    ctx.strokeRect(-unit * 0.02, -unit * 0.11, unit * 0.16, unit * 0.15);
    ctx.fillStyle = '#291c11';
    ctx.fillRect(unit * 0.02, -unit * 0.06, unit * 0.08, unit * 0.06);

    // Twin iconic gold cloak medallions linked by golden chain
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-sW * 0.34, shY + unit * 0.18);
    ctx.quadraticCurveTo(unit * 0.04, shY + unit * 0.26, sW * 0.40, shY + unit * 0.18);
    ctx.stroke();
    ctx.fillStyle = '#eab308';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    for (const cx of [-sW * 0.34, sW * 0.40]) {
      ctx.beginPath();
      ctx.arc(cx, shY + unit * 0.18, unit * 0.075, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    // Classic hero chest emblem + belt trim
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.fillStyle = shadeHex(p.secondary, -0.05);
    ctx.fillRect(-wW * 0.96, -unit * 0.08, wW * 1.92, unit * 0.10);
    ctx.strokeRect(-wW * 0.96, -unit * 0.08, wW * 1.92, unit * 0.10);

    if (id === 'spider_man' || id === 'venom') {
      // Iconic chest spider crest with sharp angled legs
      ctx.fillStyle = id === 'venom' ? '#f8fafc' : '#090d16';
      ctx.beginPath();
      ctx.ellipse(unit * 0.08, shY + torsoH * 0.34, unit * 0.065, unit * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = id === 'venom' ? 2.4 : 1.9;
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(unit * 0.08, shY + torsoH * 0.34 + k * 5);
        ctx.lineTo(unit * 0.08 + unit * 0.18, shY + torsoH * 0.34 + k * 12);
        ctx.moveTo(unit * 0.08, shY + torsoH * 0.34 + k * 5);
        ctx.lineTo(unit * 0.08 - unit * 0.18, shY + torsoH * 0.34 + k * 12);
        ctx.stroke();
      }
      if (id === 'spider_man') {
        // Subtle blue torso flank panels & webbing lines
        ctx.strokeStyle = 'rgba(5,7,14,0.34)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(unit * 0.08, shY + unit * 0.04);
        ctx.lineTo(unit * 0.08, -unit * 0.06);
        ctx.moveTo(-sW * 0.55, shY + torsoH * 0.25);
        ctx.lineTo(sW * 0.55, shY + torsoH * 0.25);
        ctx.moveTo(-wW * 0.72, shY + torsoH * 0.55);
        ctx.lineTo(wW * 0.72, shY + torsoH * 0.55);
        ctx.stroke();
      }
    } else if (id === 'vibra_sentinel') {
      // Crisp Captain America star emblem + red/white torso stripes!
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-wW * 0.85, shY + torsoH * 0.56, wW * 1.7, unit * 0.08);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(-wW * 0.85, shY + torsoH * 0.64, wW * 1.7, unit * 0.08);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        const ia = a + Math.PI / 5;
        const rO = unit * 0.11;
        const rI = unit * 0.045;
        if (i === 0) ctx.moveTo(unit * 0.08 + Math.cos(a) * rO, shY + torsoH * 0.30 + Math.sin(a) * rO);
        else ctx.lineTo(unit * 0.08 + Math.cos(a) * rO, shY + torsoH * 0.30 + Math.sin(a) * rO);
        ctx.lineTo(unit * 0.08 + Math.cos(ia) * rI, shY + torsoH * 0.30 + Math.sin(ia) * rI);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'captain_marvel') {
      // Glowing Hala 8-point gold star crest & crimson waist sash
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(-wW * 1.0, -unit * 0.09, wW * 2.0, unit * 0.12);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? unit * 0.125 : unit * 0.05;
        if (i === 0) ctx.moveTo(unit * 0.08 + Math.cos(a) * rad, shY + torsoH * 0.30 + Math.sin(a) * rad);
        else ctx.lineTo(unit * 0.08 + Math.cos(a) * rad, shY + torsoH * 0.30 + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'thunderclad') {
      // Iconic 6 sleek gleaming silver Asgardian armor chest discs
      for (const [dx, dy] of [[-0.17, 0.24], [0.22, 0.24], [-0.15, 0.44], [0.20, 0.44], [-0.12, 0.64], [0.16, 0.64]]) {
        const rx = unit * dx;
        const ry = shY + torsoH * dy;
        const dg = ctx.createRadialGradient(rx - 2, ry - 2, 1, rx, ry, unit * 0.048);
        dg.addColorStop(0, '#f8fafc');
        dg.addColorStop(0.6, '#94a3b8');
        dg.addColorStop(1, '#334155');
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(rx, ry, unit * 0.045, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (id === 'black_panther') {
      // Wakandan vibranium necklace claws + glowing violet kinetic energy veins
      ctx.strokeStyle = '#c4b5fd';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(unit * 0.05, shY + unit * 0.12, unit * 0.19, 0.25, Math.PI - 0.25);
      ctx.stroke();
      ctx.strokeStyle = p.emissive;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-sW * 0.38, shY + torsoH * 0.26);
      ctx.lineTo(unit * 0.06, shY + torsoH * 0.44);
      ctx.lineTo(sW * 0.42, shY + torsoH * 0.24);
      ctx.stroke();
    } else if (id === 'thanos') {
      // Ornate gold Titan breastplate & abdominal bevel segments
      ctx.fillStyle = p.secondary;
      ctx.beginPath();
      ctx.moveTo(-sW * 0.64, shY + unit * 0.06);
      ctx.lineTo(sW * 0.68, shY + unit * 0.06);
      ctx.lineTo(sW * 0.44, shY + torsoH * 0.50);
      ctx.lineTo(-sW * 0.42, shY + torsoH * 0.50);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-unit * 0.08, shY + torsoH * 0.16, unit * 0.18, unit * 0.14);
      ctx.strokeRect(-unit * 0.08, shY + torsoH * 0.16, unit * 0.18, unit * 0.14);
    } else if (id === 'doctor_strange') {
      // Eye of Agamotto golden chest medallion
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.arc(unit * 0.06, shY + torsoH * 0.28, unit * 0.085, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(unit * 0.06, shY + torsoH * 0.28, unit * 0.05, unit * 0.028, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'wolverine') {
      // Classic bold black tiger flank stripes
      ctx.fillStyle = '#090d16';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * sW * 0.58, shY + torsoH * 0.26);
        ctx.lineTo(side * sW * 0.18, shY + torsoH * 0.34);
        ctx.lineTo(side * sW * 0.54, shY + torsoH * 0.42);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(-unit * 0.1, -unit * 0.1, unit * 0.22, unit * 0.12);
      ctx.strokeRect(-unit * 0.1, -unit * 0.1, unit * 0.22, unit * 0.12);
    } else if (id === 'deadpool') {
      // Tactical cross-harness straps & metallic pouches
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-sW * 0.52, shY + unit * 0.04);
      ctx.lineTo(wW * 0.62, -unit * 0.06);
      ctx.moveTo(sW * 0.54, shY + unit * 0.04);
      ctx.lineTo(-wW * 0.62, -unit * 0.06);
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(unit * 0.04, -unit * 0.04, unit * 0.075, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Sculpted heroic armor pectoral bevels & abs segmentation
      ctx.strokeStyle = 'rgba(5,7,14,0.58)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-sW * 0.52, shY + torsoH * 0.34);
      ctx.lineTo(unit * 0.06, shY + torsoH * 0.45);
      ctx.lineTo(sW * 0.54, shY + torsoH * 0.32);
      ctx.moveTo(unit * 0.06, shY + torsoH * 0.45);
      ctx.lineTo(unit * 0.06, -unit * 0.08);
      ctx.moveTo(-wW * 0.42, shY + torsoH * 0.62);
      ctx.lineTo(wW * 0.48, shY + torsoH * 0.62);
      ctx.moveTo(-wW * 0.38, shY + torsoH * 0.78);
      ctx.lineTo(wW * 0.42, shY + torsoH * 0.78);
      ctx.stroke();
      // Subtle specular pec sheen
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(unit * 0.24, shY + torsoH * 0.24, sW * 0.26, torsoH * 0.08, 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Visible chest armor crack / wound
  if (s.zoneArmor.chest < 50 && s.spec.armorZones.chest !== 'none') {
    ctx.strokeStyle = s.zoneWounded.chest ? '#dc2626' : INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-unit * 0.12, shY + torsoH * 0.22);
    ctx.lineTo(unit * 0.08, shY + torsoH * 0.45);
    ctx.lineTo(-unit * 0.04, shY + torsoH * 0.62);
    ctx.stroke();
  }

  // Neck + Sculpted Head / Helmet / Hood
  ctx.fillStyle = shadeHex(isDoom ? '#334155' : isIron ? p.primary : (SKIN_TONES[id] ?? p.primary), -0.2);
  ctx.fillRect(-unit * 0.08, shY - unit * 0.10, unit * 0.18, unit * 0.18);

  ctx.save();
  ctx.translate(unit * 0.04, shY - build.headR * unit * 0.78);
  ctx.rotate(pose.headTilt);
  drawAnimeHead(ctx, s.spec, s.skin, p, build.headR * unit, s.zoneWounded.head, s.time);
  ctx.restore();

  ctx.restore(); // pop torso

  // 6. Front Leg + Sculpted Knee Guard + Heavy Articulated Boot
  const fKneeX = Math.sin(pose.frontLegA) * thighLen;
  const fKneeY = hipY + Math.cos(pose.frontLegA) * thighLen;
  const fFootX = fKneeX + Math.sin(pose.frontLegA - pose.frontKneeA) * shinLen;
  const fFootY = fKneeY + Math.cos(pose.frontLegA - pose.frontKneeA) * shinLen;

  // Character-specific flight thrusters & arcane hover rings locked right beneath moving boots!
  if (s.isFlying || s.y > 0.12) {
    const midFX = (bFootX + fFootX) * 0.5;
    const maxFY = Math.max(bFootY, fFootY) + unit * 0.04;
    const pulse = 0.72 + Math.sin(s.time * 16) * 0.28;
    ctx.save();
    if (id === 'captain_marvel') {
      for (const [fx, fy] of [[bFootX, bFootY], [fFootX, fFootY]]) {
        const jg = ctx.createRadialGradient(fx, fy + unit * 0.12, 2, fx, fy + unit * 0.22, unit * 0.36 * pulse);
        jg.addColorStop(0, 'rgba(254,249,195,0.95)');
        jg.addColorStop(0.45, 'rgba(250,204,21,0.72)');
        jg.addColorStop(1, 'rgba(234,88,12,0)');
        ctx.fillStyle = jg;
        ctx.beginPath();
        ctx.moveTo(fx - unit * 0.08, fy);
        ctx.lineTo(fx, fy + unit * 0.48 * pulse);
        ctx.lineTo(fx + unit * 0.08, fy);
        ctx.closePath();
        ctx.fill();
      }
    } else if (id === 'thunderclad') {
      ctx.strokeStyle = `rgba(125,211,252,${(0.85 * pulse).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(midFX, maxFY + unit * 0.05, unit * 0.48, unit * 0.10, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(midFX - unit * 0.38, maxFY + unit * 0.02);
      ctx.lineTo(midFX - unit * 0.14, maxFY + unit * 0.13);
      ctx.lineTo(midFX + unit * 0.08, maxFY);
      ctx.lineTo(midFX + unit * 0.36, maxFY + unit * 0.11);
      ctx.stroke();
    } else if (id === 'doctor_strange' || id === 'scarlet_mystic' || id === 'loki' || id === 'magneto' || id === 'vision') {
      const ringCol =
        id === 'doctor_strange'
          ? '#fb923c'
          : id === 'scarlet_mystic'
            ? '#ef4444'
            : id === 'loki'
              ? '#22c55e'
              : id === 'magneto'
                ? '#c084fc'
                : '#facc15';
      ctx.strokeStyle = ringCol;
      ctx.globalAlpha = 0.8 * pulse;
      ctx.lineWidth = 2.8;
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -s.time * 42;
      ctx.beginPath();
      ctx.ellipse(midFX, maxFY + unit * 0.05, unit * 0.46, unit * 0.10, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.55 * pulse;
      ctx.beginPath();
      ctx.ellipse(midFX, maxFY + unit * 0.05, unit * 0.30, unit * 0.065, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (s.spec.canFly) {
      ctx.strokeStyle = p.emissive;
      ctx.globalAlpha = 0.65 * pulse;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(midFX, maxFY + unit * 0.05, unit * 0.42, unit * 0.09, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawSculptedLimb(ctx, unit * 0.04, hipY, fKneeX, fKneeY, legW * 1.12, legW * 0.80, thighCol, armored, false, isIron ? p.secondary : undefined);
  drawSculptedLimb(ctx, fKneeX, fKneeY, fFootX, fFootY, legW * 0.84, legW * 0.62, shinCol, armored, false);
  drawKneeGuard(ctx, fKneeX, fKneeY, legW * 0.62, isIron ? p.secondary : isDoom ? '#cbd5e1' : p.secondary, armored);
  drawArticulatedBoot(ctx, fFootX, fFootY, unit * 0.28, isDoom ? '#cbd5e1' : isIron ? p.primary : p.secondary, p.accent, armored, false);

  // 7. Front Arm + Gauntlet + Fist / Weapon + Sleek Comic Motion Smear!
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(pose.lean);
  const fShoulderX = build.shoulderW * unit * 0.18;
  const fShoulderY = shY + unit * 0.16;
  const fElbowX = fShoulderX + Math.sin(pose.frontArmA) * armLen;
  const fElbowY = fShoulderY + Math.cos(pose.frontArmA) * armLen;
  const fHandX = fElbowX + Math.sin(pose.frontArmA + pose.frontForeA) * foreLen;
  const fHandY = fElbowY + Math.cos(pose.frontArmA + pose.frontForeA) * foreLen;

  drawSculptedLimb(ctx, fShoulderX, fShoulderY, fElbowX, fElbowY, armW * 1.05, armW * 0.78, isIron ? p.primary : isDoom ? '#94a3b8' : p.primary, armored, false, isIron ? p.secondary : undefined);
  drawSculptedLimb(ctx, fElbowX, fElbowY, fHandX, fHandY, armW * 0.90, armW * 0.74, isIron ? p.primary : isDoom ? '#cbd5e1' : p.secondary, armored, false);

  if (pose.smearAlpha > 0.05) {
    ctx.save();
    ctx.globalAlpha = pose.smearAlpha * 0.72;
    ctx.strokeStyle = p.emissive;
    ctx.lineWidth = unit * 0.22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(unit * 0.12, shY + unit * 0.16, unit * 0.84, -0.62, 0.52);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = unit * 0.06;
    ctx.beginPath();
    ctx.arc(unit * 0.12, shY + unit * 0.16, unit * 0.88, -0.45, 0.40);
    ctx.stroke();
    ctx.restore();
  }

  drawHeroHand(ctx, fHandX, fHandY, armW * 0.88, isDoom ? '#cbd5e1' : isIron ? p.primary : p.primary, isCaster && !isIron, pose.frontArmA + pose.frontForeA, pose.castGlow > 0.2 ? p.emissive : undefined);
  drawHeldWeaponOrProp(ctx, s.spec, p, fHandX, fHandY, pose.frontArmA + pose.frontForeA + Math.PI * 0.5, unit, s.heldPickup);
  ctx.restore();

  // Sleek electric/web/mystic restraint bind arcs tightly hugging torso
  if (s.restraintKind) {
    ctx.save();
    const rc =
      s.restraintKind === 'web'
        ? '#f8fafc'
        : s.restraintKind === 'symbiote'
          ? '#a855f7'
          : s.restraintKind === 'lightning'
            ? '#7dd3fc'
            : '#f59e0b';
    ctx.strokeStyle = rc;
    ctx.lineWidth = 2.0;
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < 3; i++) {
      const ry = hipY - torsoH * (0.2 + i * 0.28);
      ctx.beginPath();
      ctx.ellipse(0, ry, unit * 0.24, unit * 0.06, 0.18 * (i % 2 ? 1 : -1), 0.1, Math.PI * 1.15);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Hit-flash white rim burst
  if (s.hitFlash > 0.05) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.45, s.hitFlash * 0.48);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, -unit * 0.88, unit * 0.42, unit * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

const portraitCache = new Map<string, string>();

/**
 * Generates a high-contrast 160x160 comic-inked hero bust portrait matching the
 * white-rimmed square portrait boxes in the reference arcade layout.
 */
export function generateAnime2DPortrait(
  spec: FighterSpec,
  skin: AnimeSkinVariant = 'classic',
): string {
  const hdPort = getHdPortraitUrl(spec.id, skin);
  if (hdPort) return hdPort;

  const key = `${spec.id}:${skin}`;
  const cached = portraitCache.get(key);
  if (cached) return cached;

  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const p = resolveAnimeSkinPalette(spec, skin);
  const isDoom = spec.id === 'doctor_doomsday';
  const isIron = spec.id === 'iron_vanguard';

  // High-contrast dramatic Capcom/MvC2 arcade bust background
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#070b18');
  bg.addColorStop(0.45, isDoom ? '#14532d' : isIron ? '#7f1d1d' : shadeHex(p.primary, -0.18));
  bg.addColorStop(0.85, shadeHex(p.secondary, -0.35));
  bg.addColorStop(1, '#02040a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle retro comic halftone dots shading inside portrait background
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let gy = 10; gy < size; gy += 14) {
    for (let gx = (gy % 28 === 0 ? 7 : 0); gx < size; gx += 14) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Diagonal fierce energy glow beam behind head
  ctx.save();
  ctx.globalAlpha = 0.52;
  ctx.fillStyle = p.emissive;
  ctx.beginPath();
  ctx.moveTo(-20, size * 0.96);
  ctx.lineTo(size + 20, size * 0.02);
  ctx.lineTo(size + 20, size * 0.32);
  ctx.lineTo(-20, size * 1.18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Sharp white comic speedline accents
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, size * 0.72);
  ctx.lineTo(size * 0.78, 8);
  ctx.moveTo(size * 0.25, size - 4);
  ctx.lineTo(size - 4, size * 0.24);
  ctx.stroke();

  // Sculpted armored shoulders, cape collar & chest bevels
  const shGrad = ctx.createLinearGradient(0, 96, size, size);
  shGrad.addColorStop(0, shadeHex(isDoom ? (p.capeColor ?? '#15803d') : p.primary, -0.25));
  shGrad.addColorStop(0.5, isDoom ? (p.capeColor ?? '#15803d') : p.primary);
  shGrad.addColorStop(1, shadeHex(p.secondary, -0.2));
  ctx.fillStyle = shGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(-8, size + 10);
  ctx.quadraticCurveTo(18, 98, 80, 94);
  ctx.quadraticCurveTo(142, 98, size + 8, size + 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cool moonlight rim highlight on upper shoulder crest
  ctx.strokeStyle = 'rgba(186,230,253,0.45)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(18, 118);
  ctx.quadraticCurveTo(80, 96, 142, 118);
  ctx.stroke();

  // Iconic shoulder strap / collar / crest peek per hero
  if (p.capeColor) {
    ctx.fillStyle = p.capeColor;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(8, size + 4);
    ctx.lineTo(36, 98);
    ctx.lineTo(54, 128);
    ctx.lineTo(38, size + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(size - 8, size + 4);
    ctx.lineTo(size - 36, 98);
    ctx.lineTo(size - 54, 128);
    ctx.lineTo(size - 38, size + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  if (isIron) {
    ctx.fillStyle = p.secondary;
    ctx.beginPath();
    ctx.moveTo(22, size + 6);
    ctx.lineTo(44, 114);
    ctx.lineTo(58, 134);
    ctx.lineTo(42, size + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.moveTo(70, 140);
    ctx.lineTo(94, 140);
    ctx.lineTo(82, 156);
    ctx.closePath();
    ctx.fill();
  } else if (isDoom) {
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(44, 132, 10, 0, Math.PI * 2);
    ctx.arc(116, 132, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Bold metallic chest seam chevron + glowing emblem core
    ctx.fillStyle = p.secondary;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(54, 136);
    ctx.lineTo(80, 154);
    ctx.lineTo(106, 136);
    ctx.lineTo(94, 128);
    ctx.lineTo(80, 138);
    ctx.lineTo(66, 128);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Heroic close-up bust head (slightly larger & lower for dramatic arcade framing!)
  ctx.save();
  ctx.translate(78, 74);
  drawAnimeHead(ctx, spec, skin, p, 48, false, 0);
  ctx.restore();

  // Crisp inner comic frame rim vignette + subtle bevel border
  const v = ctx.createRadialGradient(80, 62, 32, 80, 80, 96);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(2,4,10,0.68)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const url = canvas.toDataURL('image/png');
  portraitCache.set(key, url);
  return url;
}
