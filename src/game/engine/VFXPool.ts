import * as THREE from 'three';
import type { WeaponStyle } from '../types';
import { createShieldTexture } from './ProceduralTextures';

interface SparkItem {
  mesh: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface RingItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface SlashArcItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  spinSpeed: number;
}

interface PillarItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface BloodDropItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface DebrisShardItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

export interface ActiveProjectile {
  active: boolean;
  ownerSide: 'p1' | 'p2';
  style: WeaponStyle;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  damage: number;
  chipDamage: number;
  guardDamage: number;
  hitstun: number;
  blockstun: number;
  hitstop: number;
  knockbackX: number;
  knockbackY: number;
  knocksDown: boolean;
  life: number;
  color: string;
}

export class VFXPool {
  private readonly sparks: SparkItem[] = [];
  private readonly rings: RingItem[] = [];
  private readonly slashArcs: SlashArcItem[] = [];
  private readonly pillars: PillarItem[] = [];
  private readonly bloodDrops: BloodDropItem[] = [];
  private readonly debrisShards: DebrisShardItem[] = [];
  private readonly floorBloodPools: THREE.Mesh[] = [];
  private floorBloodCursor = 0;
  public readonly projectiles: ActiveProjectile[] = [];
  private readonly group = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private densityMultiplier = 1;

  constructor(scene: THREE.Scene, glowSprite: THREE.CanvasTexture) {
    scene.add(this.group);

    // 1. Pre-allocate 140 spark sprites (zero runtime allocations)
    for (let i = 0; i < 140; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glowSprite,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.disposables.push(mat);
      this.sparks.push({
        mesh: sprite,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.3,
        baseScale: 0.4,
      });
    }

    // 2. Pre-allocate 18 shockwave rings
    const ringGeo = new THREE.RingGeometry(0.4, 0.58, 32);
    this.disposables.push(ringGeo);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.disposables.push(mat);
      this.rings.push({
        mesh,
        life: 0,
        maxLife: 0.35,
        maxScale: 3.5,
      });
    }

    // 3. Pre-allocate 12 dynamic curved kinetic slash arcs (Shadow Fight combat feel)
    const arcGeo = new THREE.RingGeometry(0.75, 1.08, 24, 1, -Math.PI * 0.42, Math.PI * 0.84);
    this.disposables.push(arcGeo);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(arcGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.disposables.push(mat);
      this.slashArcs.push({
        mesh,
        life: 0,
        maxLife: 0.22,
        spinSpeed: 8,
      });
    }

    // 4. Pre-allocate 6 lightning / energy pillars (for Thor slams & Ultimates)
    const pillarGeo = new THREE.CylinderGeometry(0.32, 0.62, 9.5, 12, 1, true);
    pillarGeo.translate(0, 4.75, 0);
    this.disposables.push(pillarGeo);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(pillarGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.disposables.push(mat);
      this.pillars.push({ mesh, life: 0, maxLife: 0.38 });
    }

    // 5. Pre-allocate 12 character-styled projectile rigs
    const coreGeo = new THREE.SphereGeometry(0.24, 14, 10);
    const haloGeo = new THREE.SphereGeometry(0.48, 14, 10);
    const beamGeo = new THREE.CylinderGeometry(0.14, 0.28, 1.85, 12);
    beamGeo.rotateZ(Math.PI / 2);
    const shieldGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.055, 28);
    shieldGeo.rotateX(Math.PI / 2);
    const orbitRingGeo = new THREE.TorusGeometry(0.44, 0.055, 8, 24);
    const shieldTex = createShieldTexture();

    this.disposables.push(coreGeo, haloGeo, beamGeo, shieldGeo, orbitRingGeo, shieldTex);

    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const shieldMat = new THREE.MeshPhysicalMaterial({
        map: shieldTex,
        metalness: 0.9,
        roughness: 0.16,
        clearcoat: 0.92,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfb7185,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const orbCore = new THREE.Mesh(coreGeo, coreMat);
      const orbHalo = new THREE.Mesh(haloGeo, haloMat);
      const beamMesh = new THREE.Mesh(beamGeo, haloMat);
      const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
      const orbitRing = new THREE.Mesh(orbitRingGeo, ringMat);

      g.add(orbCore, orbHalo, beamMesh, shieldMesh, orbitRing);
      g.visible = false;
      this.group.add(g);
      this.disposables.push(coreMat, haloMat, shieldMat, ringMat);

      this.projectiles.push({
        active: false,
        ownerSide: 'p1',
        style: 'repulsors',
        mesh: g,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        radius: 0.55,
        damage: 100,
        chipDamage: 20,
        guardDamage: 25,
        hitstun: 0.45,
        blockstun: 0.25,
        hitstop: 0.05,
        knockbackX: 7,
        knockbackY: 3,
        knocksDown: true,
        life: 0,
        color: '#38bdf8',
      });
    }

    // 6. Pre-allocate 48 animated crimson blood droplets (splash & drip to floor)
    const bloodDropGeo = new THREE.SphereGeometry(0.036, 6, 5);
    const bloodDropMat = new THREE.MeshStandardMaterial({
      color: '#7f1d1d',
      emissive: '#3b0505',
      emissiveIntensity: 0.22,
      roughness: 0.16,
      metalness: 0.1,
    });
    this.disposables.push(bloodDropGeo, bloodDropMat);
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(bloodDropGeo, bloodDropMat);
      m.visible = false;
      this.group.add(m);
      this.bloodDrops.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 0.65 });
    }

    // 7. Pre-allocate 40 persistent match-long arena floor blood splatters (never clear until match ends!)
    const floorBloodGeo = new THREE.CircleGeometry(0.32, 16);
    const fbPos = floorBloodGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 1; vi < fbPos.count; vi++) {
      const vx = fbPos.getX(vi);
      const vy = fbPos.getY(vi);
      const ang = Math.atan2(vy, vx);
      const warp = 0.72 + 0.36 * Math.abs(Math.sin(ang * 3.0 + 0.9)) + 0.16 * Math.cos(ang * 5.0);
      fbPos.setXY(vi, vx * warp, vy * warp);
    }
    floorBloodGeo.rotateX(-Math.PI / 2);
    this.disposables.push(floorBloodGeo);
    for (let i = 0; i < 40; i++) {
      const mMat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? '#5c0508' : '#3a0305',
        roughness: 0.44,
        metalness: 0.0,
        envMapIntensity: 0.22,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      });
      const m = new THREE.Mesh(floorBloodGeo, mMat);
      m.visible = false;
      this.group.add(m);
      this.floorBloodPools.push(m);
      this.disposables.push(mMat);
    }

    // 8. Pre-allocate 36 flying metal/stone debris shards
    const shardGeo = new THREE.DodecahedronGeometry(0.07, 0);
    this.disposables.push(shardGeo);
    for (let i = 0; i < 36; i++) {
      const sMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.45, metalness: 0.7 });
      const m = new THREE.Mesh(shardGeo, sMat);
      m.visible = false;
      this.group.add(m);
      this.debrisShards.push({
        mesh: m,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
      });
      this.disposables.push(sMat);
    }
  }

  public setDensityMultiplier(mult: number): void {
    this.densityMultiplier = mult;
  }

  public spawnImpactBurst(
    origin: THREE.Vector3,
    colorHex: string,
    count = 14,
    speed = 7.5,
    scale = 0.45,
  ): void {
    const actualCount = Math.max(4, Math.round(count * this.densityMultiplier));
    let spawned = 0;
    for (let i = 0; i < this.sparks.length && spawned < actualCount; i++) {
      const s = this.sparks[i];
      if (s.life > 0) continue;
      s.life = 0.22 + Math.random() * 0.22;
      s.maxLife = s.life;
      s.baseScale = scale * (0.65 + Math.random() * 0.7);
      s.mesh.position.copy(origin);
      s.mesh.visible = true;
      const mat = s.mesh.material as THREE.SpriteMaterial;
      mat.color.set(colorHex);
      mat.opacity = 1;

      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI;
      const mag = speed * (0.45 + Math.random() * 0.75);
      s.vel.set(
        Math.cos(theta) * Math.cos(phi) * mag,
        Math.abs(Math.sin(phi)) * mag + 1.2,
        Math.sin(theta) * Math.cos(phi) * mag,
      );
      spawned++;
    }
  }

  public spawnSlashArc(
    origin: THREE.Vector3,
    facing: number,
    colorHex: string,
    scale = 1.2,
    tilt = 0.35,
  ): void {
    for (let i = 0; i < this.slashArcs.length; i++) {
      const a = this.slashArcs[i];
      if (a.life > 0) continue;
      a.life = 0.2;
      a.maxLife = 0.2;
      a.spinSpeed = facing * 6.5;
      a.mesh.position.copy(origin);
      a.mesh.rotation.set(tilt, facing > 0 ? 0 : Math.PI, -0.35);
      a.mesh.scale.setScalar(scale);
      a.mesh.visible = true;
      const mat = a.mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(colorHex);
      mat.opacity = 0.92;
      break;
    }
  }

  public spawnShockwave(
    origin: THREE.Vector3,
    colorHex: string,
    maxScale = 3.6,
    horizontal = true,
  ): void {
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.life > 0) continue;
      r.life = 0.36;
      r.maxLife = 0.36;
      r.maxScale = maxScale;
      r.mesh.position.copy(origin);
      if (horizontal) {
        r.mesh.rotation.set(-Math.PI / 2, 0, 0);
        r.mesh.position.y = Math.max(0.06, origin.y);
      } else {
        r.mesh.rotation.set(0, 0, 0);
      }
      r.mesh.scale.setScalar(0.35);
      r.mesh.visible = true;
      const mat = r.mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(colorHex);
      mat.opacity = 0.95;
      break;
    }
  }

  public spawnLightningStrike(origin: THREE.Vector3, colorHex: string, widthScale = 1.0): void {
    for (let i = 0; i < this.pillars.length; i++) {
      const p = this.pillars[i];
      if (p.life > 0) continue;
      p.life = 0.38;
      p.maxLife = 0.38;
      p.mesh.position.set(origin.x, 0, 0);
      p.mesh.scale.set(widthScale, 1, widthScale);
      p.mesh.visible = true;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(colorHex);
      mat.opacity = 0.95;
      break;
    }
    this.spawnShockwave(origin, colorHex, 4.4 * widthScale, true);
    this.spawnImpactBurst(origin, colorHex, 24, 11, 0.54);
  }

  public spawnPortalEffect(origin: THREE.Vector3, colorHex: string): void {
    this.spawnShockwave(origin, colorHex, 3.2, false);
    this.spawnImpactBurst(origin, colorHex, 20, 7.5, 0.48);
  }

  public spawnTwinPortals(x1: number, x2: number, colorHex = '#f59e0b'): void {
    this.spawnPortalEffect(new THREE.Vector3(x1, 1.25, 0), colorHex);
    this.spawnPortalEffect(new THREE.Vector3(x2, 1.25, 0), colorHex);
  }

  public spawnFloorBlood(x: number, scale = 1.0): void {
    const pool = this.floorBloodPools[this.floorBloodCursor];
    this.floorBloodCursor = (this.floorBloodCursor + 1) % this.floorBloodPools.length;
    pool.position.set(
      x + (Math.random() - 0.5) * 0.6,
      0.024 + (this.floorBloodCursor % 5) * 0.001,
      (Math.random() - 0.5) * 0.42,
    );
    pool.scale.set(
      scale * (0.75 + Math.random() * 0.65),
      1,
      scale * (0.55 + Math.random() * 0.45),
    );
    pool.rotation.y = Math.random() * Math.PI * 2;
    pool.visible = true;
  }

  public spawnBloodSpray(origin: THREE.Vector3, count = 10, dirX = 1): void {
    const actualCount = Math.max(4, Math.round(count * this.densityMultiplier));
    let spawned = 0;
    for (let i = 0; i < this.bloodDrops.length && spawned < actualCount; i++) {
      const b = this.bloodDrops[i];
      if (b.life > 0) continue;
      b.life = 0.55 + Math.random() * 0.35;
      b.maxLife = b.life;
      b.mesh.position.copy(origin);
      b.mesh.scale.setScalar(0.75 + Math.random() * 0.75);
      b.mesh.visible = true;
      b.vel.set(
        dirX * (1.8 + Math.random() * 3.8) + (Math.random() - 0.5) * 1.6,
        1.4 + Math.random() * 3.2,
        (Math.random() - 0.5) * 2.1,
      );
      spawned++;
    }
    this.spawnFloorBlood(origin.x + dirX * 0.28, 0.95);
  }

  public spawnDebrisShatter(origin: THREE.Vector3, colorHex: string, count = 12): void {
    const actualCount = Math.max(5, Math.round(count * this.densityMultiplier));
    let spawned = 0;
    for (let i = 0; i < this.debrisShards.length && spawned < actualCount; i++) {
      const d = this.debrisShards[i];
      if (d.life > 0) continue;
      d.life = 0.7 + Math.random() * 0.35;
      d.mesh.position.copy(origin);
      d.mesh.scale.set(0.8 + Math.random() * 1.1, 0.7 + Math.random() * 0.8, 0.8 + Math.random() * 1.1);
      (d.mesh.material as THREE.MeshStandardMaterial).color.set(colorHex);
      d.mesh.visible = true;
      d.vel.set((Math.random() - 0.5) * 7.5, 2.5 + Math.random() * 4.5, (Math.random() - 0.5) * 3.5);
      d.rotVel.set(Math.random() * 12, Math.random() * 12, Math.random() * 12);
      spawned++;
    }
  }

  public clearMatchPersistentEffects(): void {
    for (const pool of this.floorBloodPools) {
      pool.visible = false;
    }
    this.floorBloodCursor = 0;
    for (const s of this.sparks) {
      s.life = 0;
      s.mesh.visible = false;
    }
    for (const b of this.bloodDrops) {
      b.life = 0;
      b.mesh.visible = false;
    }
    for (const d of this.debrisShards) {
      d.life = 0;
      d.mesh.visible = false;
    }
    for (const r of this.rings) {
      r.life = 0;
      r.mesh.visible = false;
    }
    for (const a of this.slashArcs) {
      a.life = 0;
      a.mesh.visible = false;
    }
    for (const p of this.pillars) {
      p.life = 0;
      p.mesh.visible = false;
    }
  }

  public spawnProjectile(params: {
    ownerSide: 'p1' | 'p2';
    style: WeaponStyle;
    origin: THREE.Vector3;
    direction: THREE.Vector3;
    speed: number;
    radius: number;
    damage: number;
    chipDamage: number;
    guardDamage: number;
    hitstun: number;
    blockstun: number;
    hitstop: number;
    knockbackX: number;
    knockbackY: number;
    knocksDown: boolean;
    color: string;
    isUltimate?: boolean;
  }): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (p.active) continue;
      p.active = true;
      p.ownerSide = params.ownerSide;
      p.style = params.style;
      p.pos.copy(params.origin);
      p.vel.copy(params.direction).normalize().multiplyScalar(params.speed);
      p.radius = params.radius;
      p.damage = params.damage;
      p.chipDamage = params.chipDamage;
      p.guardDamage = params.guardDamage;
      p.hitstun = params.hitstun;
      p.blockstun = params.blockstun;
      p.hitstop = params.hitstop;
      p.knockbackX = params.knockbackX;
      p.knockbackY = params.knockbackY;
      p.knocksDown = params.knocksDown;
      p.life = 1.65;
      p.color = params.color;

      p.mesh.position.copy(p.pos);
      p.mesh.rotation.set(0, 0, 0);
      p.mesh.scale.setScalar(params.isUltimate ? 2.15 : 1.05);

      const [orbCore, orbHalo, beamMesh, shieldMesh, orbitRing] = p.mesh.children as THREE.Mesh[];
      const haloMat = orbHalo.material as THREE.MeshBasicMaterial;
      const ringMat = orbitRing.material as THREE.MeshBasicMaterial;
      haloMat.color.set(params.color);
      ringMat.color.set(params.color);

      if (params.style === 'shield') {
        orbCore.visible = false;
        orbHalo.visible = true;
        beamMesh.visible = false;
        shieldMesh.visible = true;
        orbitRing.visible = true;
      } else if (params.style === 'repulsors' || params.isUltimate) {
        orbCore.visible = true;
        orbHalo.visible = true;
        beamMesh.visible = true;
        shieldMesh.visible = false;
        orbitRing.visible = Boolean(params.isUltimate);
      } else {
        orbCore.visible = true;
        orbHalo.visible = true;
        beamMesh.visible = false;
        shieldMesh.visible = false;
        orbitRing.visible = true;
      }

      p.mesh.visible = true;
      break;
    }
  }

  public clearProjectiles(): void {
    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.mesh.visible = false;
        continue;
      }
      s.vel.y -= 12 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      const t = s.life / s.maxLife;
      const mat = s.mesh.material as THREE.SpriteMaterial;
      mat.opacity = t;
      s.mesh.scale.setScalar(s.baseScale * (0.4 + 0.6 * t));
    }

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      const scale = THREE.MathUtils.lerp(0.35, r.maxScale, progress);
      r.mesh.scale.setScalar(scale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.9;
    }

    for (let i = 0; i < this.slashArcs.length; i++) {
      const a = this.slashArcs[i];
      if (a.life <= 0) continue;
      a.life -= dt;
      if (a.life <= 0) {
        a.mesh.visible = false;
        continue;
      }
      const t = a.life / a.maxLife;
      a.mesh.rotation.z += a.spinSpeed * dt;
      (a.mesh.material as THREE.MeshBasicMaterial).opacity = t * 0.9;
    }

    for (let i = 0; i < this.pillars.length; i++) {
      const p = this.pillars[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      const t = p.life / p.maxLife;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = t * 0.92;
      p.mesh.rotation.y += dt * 15;
    }

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      if (p.style === 'shield') {
        p.mesh.rotation.z += dt * 20;
      } else {
        p.mesh.children[4].rotation.x += dt * 9;
        p.mesh.children[4].rotation.y += dt * 11;
      }
    }

    for (let i = 0; i < this.bloodDrops.length; i++) {
      const b = this.bloodDrops[i];
      if (b.life <= 0) continue;
      b.life -= dt;
      b.vel.y -= 16 * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      if (b.mesh.position.y <= 0.03) {
        b.life = 0;
        b.mesh.visible = false;
        this.spawnFloorBlood(b.mesh.position.x, 0.55);
      } else if (b.life <= 0) {
        b.mesh.visible = false;
      }
    }

    for (let i = 0; i < this.debrisShards.length; i++) {
      const d = this.debrisShards[i];
      if (d.life <= 0) continue;
      d.life -= dt;
      d.vel.y -= 18 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.rotVel.x * dt;
      d.mesh.rotation.y += d.rotVel.y * dt;
      if (d.mesh.position.y <= 0.04) {
        d.mesh.position.y = 0.04;
        d.vel.y *= -0.25;
        d.vel.x *= 0.6;
      }
      if (d.life <= 0) {
        d.mesh.visible = false;
      }
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
