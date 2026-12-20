import type { GroundPickupKind, WeaponStyle } from '../types';

export interface FloorMark {
  x: number; // world X (-9..9)
  radius: number;
  kind: 'blood' | 'scorch' | 'crack';
  color: string;
  alpha: number;
  seed: number;
}

export interface Projectile2D {
  active: boolean;
  ownerSide: 'p1' | 'p2';
  style: WeaponStyle;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  damage: number;
  chipDamage: number;
  guardDamage: number;
  hitstun: number;
  blockstun: number;
  knockbackX: number;
  knockbackY: number;
  knocksDown: boolean;
  isUltimate: boolean;
  life: number;
  maxLife: number;
  spin: number;
  returning?: boolean;
  kind: 'energy' | 'shield' | 'web' | 'hammer' | 'beam' | 'orb' | 'blade' | 'rocket' | 'plasma';
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  kind: 'spark' | 'blood' | 'dust' | 'shard' | 'ring_dot' | 'ki';
  rot: number;
  vrot: number;
}

interface SlashArc {
  x: number;
  y: number;
  facing: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  tilt: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  flat: boolean;
}

interface LightningBolt {
  x: number;
  topY: number;
  bottomY: number;
  color: string;
  life: number;
  maxLife: number;
  seed: number;
}

interface PortalFx {
  x: number;
  y: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  spin: number;
}

interface AfterImage {
  x: number;
  y: number;
  facing: number;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export class AnimeVFX {
  public floorMarks: FloorMark[] = [];
  public projectiles: Projectile2D[] = [];
  private particles: Particle[] = [];
  private slashes: SlashArc[] = [];
  private shockwaves: Shockwave[] = [];
  private bolts: LightningBolt[] = [];
  private portals: PortalFx[] = [];
  private afterImages: AfterImage[] = [];
  private density = 1.0;

  constructor() {
    for (let i = 0; i < 16; i++) {
      this.projectiles.push({
        active: false,
        ownerSide: 'p1',
        style: 'repulsors',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 0.55,
        color: '#38bdf8',
        damage: 0,
        chipDamage: 0,
        guardDamage: 0,
        hitstun: 0.4,
        blockstun: 0.2,
        knockbackX: 5,
        knockbackY: 2,
        knocksDown: false,
        isUltimate: false,
        life: 0,
        maxLife: 1.5,
        spin: 0,
        kind: 'energy',
      });
    }
  }

  public setDensity(multiplier: number): void {
    this.density = Math.max(0.45, Math.min(1.4, multiplier));
  }

  public clearMatchPersistent(): void {
    this.floorMarks.length = 0;
    this.clearTransients();
  }

  public clearProjectiles(): void {
    for (const p of this.projectiles) p.active = false;
  }

  public clearTransients(): void {
    this.clearProjectiles();
    this.particles.length = 0;
    this.slashes.length = 0;
    this.shockwaves.length = 0;
    this.bolts.length = 0;
    this.portals.length = 0;
    this.afterImages.length = 0;
  }

  public addFloorMark(
    x: number,
    kind: FloorMark['kind'],
    color: string,
    radius = 0.45,
  ): void {
    if (this.floorMarks.length > 90) {
      this.floorMarks.shift();
    }
    this.floorMarks.push({
      x: Math.max(-8.8, Math.min(8.8, x)),
      kind,
      color,
      radius,
      alpha: kind === 'blood' ? 0.88 : kind === 'scorch' ? 0.65 : 0.78,
      seed: Math.random() * 1000,
    });
  }

  public spawnImpactBurst(
    x: number,
    y: number,
    color: string,
    count = 14,
    speed = 7.5,
    life = 0.36,
  ): void {
    const n = Math.max(4, Math.round(count * this.density));
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 220) break;
      const angle = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.45;
      const spd = speed * (0.45 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd + 1.2,
        size: 0.06 + Math.random() * 0.09,
        color: i % 3 === 0 ? '#ffffff' : color,
        life: life * (0.7 + Math.random() * 0.45),
        maxLife: life,
        gravity: 9.5,
        kind: 'spark',
        rot: angle,
        vrot: (Math.random() - 0.5) * 14,
      });
    }
  }

  public spawnBloodSpray(
    x: number,
    y: number,
    dirX: number,
    count = 10,
    color = '#dc2626',
  ): void {
    const n = Math.max(3, Math.round(count * this.density));
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 220) break;
      const angle = (dirX >= 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.1;
      const spd = 3.2 + Math.random() * 6.5;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd + 2.4,
        size: 0.055 + Math.random() * 0.065,
        color: i % 4 === 0 ? '#7f1d1d' : color,
        life: 0.65 + Math.random() * 0.45,
        maxLife: 1.0,
        gravity: 17,
        kind: 'blood',
        rot: 0,
        vrot: 0,
      });
    }
    this.addFloorMark(x + dirX * (0.25 + Math.random() * 0.6), 'blood', color, 0.28 + Math.random() * 0.34);
  }

  public spawnDebrisShards(x: number, y: number, color: string, count = 12): void {
    const n = Math.max(4, Math.round(count * this.density));
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 220) break;
      const angle = Math.random() * Math.PI;
      const spd = 2.8 + Math.random() * 6.8;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd * (Math.random() < 0.5 ? -1 : 1),
        vy: Math.sin(angle) * spd + 2.0,
        size: 0.09 + Math.random() * 0.14,
        color,
        life: 0.55 + Math.random() * 0.45,
        maxLife: 0.9,
        gravity: 16,
        kind: 'shard',
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 12,
      });
    }
  }

  public spawnKiAuraMote(x: number, y: number, color: string): void {
    if (this.particles.length > 210) return;
    this.particles.push({
      x: x + (Math.random() - 0.5) * 1.1,
      y: y + Math.random() * 1.4,
      vx: (Math.random() - 0.5) * 0.8,
      vy: 2.2 + Math.random() * 2.5,
      size: 0.05 + Math.random() * 0.07,
      color: Math.random() < 0.3 ? '#fef08a' : color,
      life: 0.35 + Math.random() * 0.2,
      maxLife: 0.5,
      gravity: -2.0,
      kind: 'ki',
      rot: 0,
      vrot: 0,
    });
  }

  public spawnDustPuff(x: number, y: number, color = '#cbd5e1', count = 6): void {
    const n = Math.max(2, Math.round(count * this.density));
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 220) break;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.6,
        y: Math.max(0.05, y),
        vx: (Math.random() - 0.5) * 3.8,
        vy: 0.8 + Math.random() * 1.8,
        size: 0.14 + Math.random() * 0.16,
        color,
        life: 0.32 + Math.random() * 0.2,
        maxLife: 0.5,
        gravity: -0.6,
        kind: 'dust',
        rot: 0,
        vrot: 0,
      });
    }
  }

  public spawnSlashArc(
    x: number,
    y: number,
    facing: number,
    color: string,
    radius = 1.25,
    tilt = 0,
  ): void {
    this.slashes.push({
      x,
      y,
      facing,
      radius,
      color,
      life: 0.18,
      maxLife: 0.18,
      tilt,
    });
  }

  public spawnShockwave(
    x: number,
    y: number,
    color: string,
    maxRadius = 2.8,
    flat = false,
  ): void {
    this.shockwaves.push({
      x,
      y,
      radius: 0.22,
      maxRadius,
      color,
      life: 0.32,
      maxLife: 0.32,
      flat,
    });
    if (flat) {
      this.addFloorMark(x, 'crack', color, Math.min(1.6, maxRadius * 0.35));
    }
  }

  public spawnLightning(x: number, color = '#7dd3fc', bottomY = 0): void {
    this.bolts.push({
      x,
      topY: 8.5,
      bottomY,
      color,
      life: 0.24,
      maxLife: 0.24,
      seed: Math.random() * 999,
    });
  }

  public spawnPortal(x: number, y: number, color = '#f97316', radius = 1.25): void {
    this.portals.push({
      x,
      y,
      radius,
      color,
      life: 0.85,
      maxLife: 0.85,
      spin: 0,
    });
  }

  public spawnAfterImage(x: number, y: number, facing: number, color: string, scale = 1): void {
    if (this.afterImages.length > 10) this.afterImages.shift();
    this.afterImages.push({
      x,
      y,
      facing,
      color,
      life: 0.2,
      maxLife: 0.2,
      scale,
    });
  }

  public spawnProjectile(cfg: Omit<Projectile2D, 'active' | 'life' | 'spin'>): void {
    const slot = this.projectiles.find((p) => !p.active);
    if (!slot) return;
    Object.assign(slot, cfg, {
      active: true,
      life: cfg.maxLife,
      spin: 0,
      returning: false,
    });
  }

  public spawnExplosion(x: number, y: number, color: string, big = false): void {
    const isGreen = color.toLowerCase().includes('22c55e') || color.toLowerCase().includes('4ade80');
    const core = isGreen ? '#4ade80' : '#f97316';
    const outer = isGreen ? '#22c55e' : '#facc15';
    this.spawnShockwave(x, y, core, big ? 2.6 : 1.7, false);
    this.spawnShockwave(x, y, outer, big ? 1.85 : 1.2, false);
    this.spawnImpactBurst(x, y, core, big ? 18 : 11, big ? 10 : 7.5, big ? 0.44 : 0.34);
    this.spawnDustPuff(x, Math.max(0.08, y * 0.25), '#475569', big ? 7 : 4);
    this.addFloorMark(x, 'scorch', isGreen ? '#052e16' : '#0f172a', big ? 0.85 : 0.55);
  }

  public getNearestIncomingDist(targetSide: 'p1' | 'p2', targetX: number): number {
    let best = -1;
    for (const p of this.projectiles) {
      if (!p.active || p.ownerSide === targetSide) continue;
      const d = Math.abs(p.x - targetX);
      if (best < 0 || d < best) best = d;
    }
    return best;
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      if (p.y <= 0.02) {
        p.y = 0.02;
        if (p.kind === 'blood') {
          this.addFloorMark(p.x, 'blood', p.color, 0.14 + Math.random() * 0.12);
          this.particles.splice(i, 1);
        } else if (p.kind === 'shard') {
          p.vy *= -0.35;
          p.vx *= 0.65;
        }
      }
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const prog = 1 - s.life / s.maxLife;
      s.radius = 0.22 + (s.maxRadius - 0.22) * (1 - Math.pow(1 - prog, 2.4));
    }

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      this.bolts[i].life -= dt;
      if (this.bolts[i].life <= 0) this.bolts.splice(i, 1);
    }

    for (let i = this.portals.length - 1; i >= 0; i--) {
      const p = this.portals[i];
      p.life -= dt;
      p.spin += dt * 7.5;
      if (p.life <= 0) this.portals.splice(i, 1);
    }

    for (let i = this.afterImages.length - 1; i >= 0; i--) {
      this.afterImages[i].life -= dt;
      if (this.afterImages[i].life <= 0) this.afterImages.splice(i, 1);
    }
  }

  public drawFloorMarks(
    ctx: CanvasRenderingContext2D,
    w2sx: (x: number) => number,
    floorY: number,
    pxPerUnit: number,
  ): void {
    for (const m of this.floorMarks) {
      const sx = w2sx(m.x);
      const r = m.radius * pxPerUnit;
      ctx.save();
      ctx.translate(sx, floorY + 2);
      ctx.globalAlpha = m.alpha;

      if (m.kind === 'blood') {
        ctx.fillStyle = '#4c0519';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (Math.PI * 2 * i) / 10;
          const wob = 0.72 + Math.sin(m.seed * 1.7 + i * 2.9) * 0.34;
          const px = Math.cos(a) * r * 1.05 * wob;
          const py = Math.sin(a) * Math.max(2.5, r * 0.22) * wob;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#7f1d1d';
        ctx.beginPath();
        ctx.ellipse(r * 0.08, -0.5, r * 0.56, Math.max(1.8, r * 0.11), 0, 0, Math.PI * 2);
        ctx.fill();
        // Tiny satellite droplets
        ctx.fillStyle = '#581c1c';
        for (let d = 0; d < 4; d++) {
          const da = m.seed + d * 1.9;
          const dx = Math.cos(da) * r * (1.05 + (d % 2) * 0.35);
          const dy = Math.sin(da) * Math.max(2.5, r * 0.24);
          ctx.beginPath();
          ctx.ellipse(dx, dy, Math.max(1.5, r * 0.11), Math.max(1, r * 0.045), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (m.kind === 'crack') {
        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 2.4;
        for (let k = 0; k < 6; k++) {
          const ang = (Math.PI * 2 * k) / 6 + (m.seed % 1);
          const len = r * (0.65 + ((m.seed * (k + 1)) % 0.5));
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(ang) * len * 0.5, Math.sin(ang) * len * 0.14);
          ctx.lineTo(Math.cos(ang + 0.18) * len, Math.sin(ang + 0.18) * len * 0.24);
          ctx.stroke();
        }
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 1.2;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.9, Math.max(3, r * 0.2), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.1, Math.max(3, r * 0.24), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  public drawBehind(
    ctx: CanvasRenderingContext2D,
    w2sx: (x: number) => number,
    w2sy: (y: number) => number,
    pxPerUnit: number,
  ): void {
    // After-image speed silhouettes
    for (const a of this.afterImages) {
      const alpha = (a.life / a.maxLife) * 0.42;
      const sx = w2sx(a.x);
      const sy = w2sy(a.y);
      const h = 1.9 * a.scale * pxPerUnit;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(a.facing, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.moveTo(-h * 0.2, 0);
      ctx.lineTo(-h * 0.1, -h * 0.65);
      ctx.lineTo(h * 0.08, -h * 0.96);
      ctx.lineTo(h * 0.22, -h * 0.52);
      ctx.lineTo(h * 0.18, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Mystic sling-ring portals
    for (const p of this.portals) {
      const sx = w2sx(p.x);
      const sy = w2sy(p.y);
      const t = p.life / p.maxLife;
      const scale = Math.min(1, (1 - t) * 5.2) * Math.min(1, t * 2.4);
      const rx = p.radius * pxPerUnit * 0.52 * scale;
      const ry = p.radius * pxPerUnit * 0.98 * scale;
      if (rx < 2) continue;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = '#090617';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.86, ry * 0.86, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(2, pxPerUnit * 0.09);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating arcane sparks ring
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -p.spin * 14;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 1.12, ry * 1.1, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  public drawForeground(
    ctx: CanvasRenderingContext2D,
    w2sx: (x: number) => number,
    w2sy: (y: number) => number,
    pxPerUnit: number,
  ): void {
    // 1. Anime Lightning Bolts
    for (const b of this.bolts) {
      const sx = w2sx(b.x);
      const top = w2sy(b.topY);
      const bot = w2sy(b.bottomY);
      const alpha = b.life / b.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 10 * alpha + 3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, top);
      const segs = 7;
      for (let i = 1; i < segs; i++) {
        const py = top + ((bot - top) * i) / segs;
        const jx = Math.sin(b.seed + i * 3.7) * pxPerUnit * 0.65;
        ctx.lineTo(sx + jx, py);
      }
      ctx.lineTo(sx, bot);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3 * alpha + 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Shockwaves
    for (const s of this.shockwaves) {
      const sx = w2sx(s.x);
      const sy = w2sy(s.y);
      const alpha = s.life / s.maxLife;
      const r = s.radius * pxPerUnit;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = '#060910';
      ctx.lineWidth = Math.max(2, 9 * alpha);
      ctx.beginPath();
      ctx.ellipse(0, 0, r, s.flat ? r * 0.24 : r, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1.5, 5.5 * alpha);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Projectiles
    for (const p of this.projectiles) {
      if (!p.active) continue;
      const sx = w2sx(p.x);
      const sy = w2sy(p.y);
      const r = p.radius * pxPerUnit;
      const dir = p.vx >= 0 ? 1 : -1;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(dir, 1);

      if (p.kind === 'shield') {
        ctx.rotate(p.spin * 12);
        ctx.fillStyle = '#b91c1c';
        ctx.strokeStyle = '#060910';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = r * 0.22;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#1d4ed8';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'hammer') {
        ctx.rotate(p.spin * 14);
        ctx.fillStyle = '#78350f';
        ctx.strokeStyle = '#060910';
        ctx.lineWidth = 2.5;
        ctx.fillRect(-r * 0.9, -r * 0.14, r * 0.9, r * 0.28);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(0, -r * 0.55, r * 0.72, r * 1.1);
        ctx.strokeRect(0, -r * 0.55, r * 0.72, r * 1.1);
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(r * 0.35, 0, r * 0.85, -0.8, 0.8);
        ctx.stroke();
      } else if (p.kind === 'web') {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-r * 2.1, 0);
        ctx.lineTo(r * 0.6, 0);
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.strokeStyle = '#060910';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(r * 0.35, 0, r * 0.6, r * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'beam' || p.isUltimate) {
        // Bold anime Kamehameha / Unibeam lance
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#060910';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-r * 2.8, -r * 0.42);
        ctx.lineTo(r * 0.95, -r * 0.26);
        ctx.lineTo(r * 1.55, 0);
        ctx.lineTo(r * 0.95, r * 0.26);
        ctx.lineTo(-r * 2.8, r * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(r * 0.45, 0, r * 0.9, r * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'rocket') {
        // Sleek Iron Man mini explosive wrist-rocket with blazing exhaust plume & smoke trail!
        const flick = 0.72 + Math.sin(p.spin * 46) * 0.28;
        // Flame plume behind rocket
        ctx.fillStyle = 'rgba(249,115,22,0.85)';
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, -r * 0.22);
        ctx.lineTo(-r * (1.85 + flick * 0.9), 0);
        ctx.lineTo(-r * 0.55, r * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, -r * 0.12);
        ctx.lineTo(-r * (1.25 + flick * 0.45), 0);
        ctx.lineTo(-r * 0.55, r * 0.12);
        ctx.closePath();
        ctx.fill();
        // Metallic crimson/gold warhead body & stabilizer fins
        ctx.strokeStyle = '#060910';
        ctx.lineWidth = 2.4;
        ctx.fillStyle = '#b91c1c';
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, -r * 0.24);
        ctx.lineTo(r * 0.48, -r * 0.24);
        ctx.quadraticCurveTo(r * 1.15, 0, r * 0.48, r * 0.24);
        ctx.lineTo(-r * 0.55, r * 0.24);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Gold noseband & tail fins
        ctx.fillStyle = '#facc15';
        ctx.fillRect(r * 0.12, -r * 0.22, r * 0.34, r * 0.44);
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, -r * 0.24);
        ctx.lineTo(-r * 0.85, -r * 0.48);
        ctx.lineTo(-r * 0.22, -r * 0.24);
        ctx.closePath();
        ctx.moveTo(-r * 0.55, r * 0.24);
        ctx.lineTo(-r * 0.85, r * 0.48);
        ctx.lineTo(-r * 0.22, r * 0.24);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'plasma') {
        // Crackling Doctor Doom emerald plasma bolt
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#060910';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-r * 1.75, -r * 0.22);
        ctx.lineTo(r * 0.2, -r * 0.52);
        ctx.lineTo(r * 1.15, 0);
        ctx.lineTo(r * 0.2, r * 0.52);
        ctx.lineTo(-r * 1.75, r * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#dcfce7';
        ctx.beginPath();
        ctx.ellipse(r * 0.28, 0, r * 0.58, r * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Stylized cel energy blast orb with tail
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#060910';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-r * 1.65, -r * 0.28);
        ctx.lineTo(0, -r * 0.72);
        ctx.arc(0, 0, r * 0.72, -Math.PI / 2, Math.PI / 2);
        ctx.lineTo(-r * 1.65, r * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r * 0.12, -r * 0.08, r * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // 4. Anime Slash Crescents
    for (const s of this.slashes) {
      const sx = w2sx(s.x);
      const sy = w2sy(s.y);
      const t = s.life / s.maxLife;
      const r = s.radius * pxPerUnit;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(s.facing, 1);
      ctx.rotate(s.tilt);
      ctx.globalAlpha = t;
      ctx.fillStyle = s.color;
      ctx.strokeStyle = '#060910';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, -1.15, 0.95, false);
      ctx.arc(-r * 0.24, 0, r * 0.88, 0.95, -1.15, true);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r * 0.05, 0, r * 0.94, -0.7, 0.5, false);
      ctx.arc(-r * 0.14, 0, r * 0.88, 0.5, -0.7, true);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 5. Particles
    for (const p of this.particles) {
      const sx = w2sx(p.x);
      const sy = w2sy(p.y);
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      const sz = Math.max(2, p.size * pxPerUnit);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      ctx.globalAlpha = p.kind === 'dust' ? alpha * 0.52 : alpha;

      if (p.kind === 'spark') {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#060910';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-sz * 2.1, 0);
        ctx.lineTo(0, -sz * 0.45);
        ctx.lineTo(sz * 2.1, 0);
        ctx.lineTo(0, sz * 0.45);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'shard') {
        const s = sz * 0.52;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-s * 1.4, -s * 0.15);
        ctx.lineTo(s * 0.25, -s * 0.55);
        ctx.lineTo(s * 1.45, s * 0.1);
        ctx.lineTo(-s * 0.15, s * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, sz, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

export function drawPickupIcon(
  ctx: CanvasRenderingContext2D,
  kind: GroundPickupKind,
  sx: number,
  sy: number,
  size: number,
  highlighted: boolean,
  time: number,
): void {
  ctx.save();
  ctx.translate(sx, sy);
  if (highlighted) {
    const pulse = 1 + Math.sin(time * 8) * 0.14;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -size * 0.45, size * 0.85 * pulse, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = '#04060d';
  ctx.lineWidth = 2;

  if (kind === 'steel_beam') {
    ctx.fillStyle = '#2d3b52';
    ctx.fillRect(-size * 0.85, -size * 0.28, size * 1.7, size * 0.28);
    ctx.strokeRect(-size * 0.85, -size * 0.28, size * 1.7, size * 0.28);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-size * 0.85, -size * 0.28, size * 1.7, size * 0.08);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-size * 0.82, -size * 0.28, size * 1.64, size * 0.03);
  } else if (kind === 'crystal_shard') {
    ctx.fillStyle = '#0891b2';
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.92);
    ctx.lineTo(size * 0.32, -size * 0.32);
    ctx.lineTo(size * 0.18, 0);
    ctx.lineTo(-size * 0.18, 0);
    ctx.lineTo(-size * 0.32, -size * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#a5f3fc';
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.82);
    ctx.lineTo(size * 0.1, -size * 0.38);
    ctx.lineTo(-size * 0.08, -size * 0.34);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'metal_crate') {
    ctx.fillStyle = '#1f2a3d';
    ctx.fillRect(-size * 0.48, -size * 0.66, size * 0.96, size * 0.66);
    ctx.strokeRect(-size * 0.48, -size * 0.66, size * 0.96, size * 0.66);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-size * 0.46, -size * 0.64, size * 0.92, size * 0.14);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-size * 0.36, -size * 0.52);
    ctx.lineTo(size * 0.36, -size * 0.1);
    ctx.stroke();
  } else {
    // Faceted moonlit stone chunk
    ctx.fillStyle = '#273147';
    ctx.beginPath();
    ctx.moveTo(-size * 0.52, 0);
    ctx.lineTo(-size * 0.42, -size * 0.5);
    ctx.lineTo(0, -size * 0.68);
    ctx.lineTo(size * 0.48, -size * 0.38);
    ctx.lineTo(size * 0.48, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(-size * 0.4, -size * 0.48);
    ctx.lineTo(0, -size * 0.65);
    ctx.lineTo(-size * 0.06, -size * 0.25);
    ctx.lineTo(-size * 0.46, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
