import * as THREE from 'three';
import skyBifrostUrl from '../../assets/images/skybox_bifrost_1797431967809.jpg';
import skyCitadelUrl from '../../assets/images/skybox_citadel_1797431968454.jpg';
import skyHelicarrierUrl from '../../assets/images/skybox_helicarrier_1797431968155.jpg';
import type { ArenaId, ArenaSpec, GraphicsPreset, GroundPickupKind } from '../types';
import {
  attachAnimeOutline,
  createAnimeSanctumSkyboxTexture,
  getAnimeToonGradientMap,
} from './AnimeShader';
import { createArenaTextures } from './ProceduralTextures';

export interface DestructibleProp {
  id: number;
  x: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  intactGroup: THREE.Group;
  ruinGroup: THREE.Group;
  dropKind: GroundPickupKind;
}

export interface GroundPickupItem {
  id: number;
  kind: GroundPickupKind;
  x: number;
  active: boolean;
  mesh: THREE.Group;
}

export interface BuiltArena {
  group: THREE.Group;
  keyLight: THREE.DirectionalLight;
  flashLight: THREE.PointLight;
  setShadowQuality: (preset: GraphicsPreset, isSoftwareGl: boolean) => void;
  updateShadowFocus: (midX: number) => void;
  damagePropNear: (x: number, damage: number) => { broke: boolean; propX: number; dropKind: GroundPickupKind } | null;
  findNearestPickup: (x: number, maxDist: number) => GroundPickupKind | null;
  collectNearestPickup: (x: number, maxDist: number) => { kind: GroundPickupKind; x: number } | null;
  update: (elapsed: number) => void;
  dispose: () => void;
}

const SKY_URLS: Record<Exclude<ArenaId, 'neo_sanctum'>, string> = {
  citadel: skyCitadelUrl,
  helicarrier: skyHelicarrierUrl,
  bifrost: skyBifrostUrl,
};

const skyLoader = new THREE.TextureLoader();
const cachedSkyTextures = new Map<ArenaId, THREE.Texture>();

function getSkyboxTexture(id: ArenaId, maxAnisotropy: number): THREE.Texture {
  const existing = cachedSkyTextures.get(id);
  if (existing) return existing;
  const tex =
    id === 'neo_sanctum'
      ? createAnimeSanctumSkyboxTexture(maxAnisotropy)
      : skyLoader.load(SKY_URLS[id]);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  cachedSkyTextures.set(id, tex);
  return tex;
}

/** Craggy sharp obsidian shard silhouette matching dark Citadel atmosphere */
function createWeatheredBoulderGeo(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n =
      Math.sin(vx * 3.8 + seed) * 0.28 +
      Math.cos(vy * 3.1 - seed * 1.4) * 0.24 +
      Math.sin(vz * 4.2 + seed * 0.7) * 0.18;
    const scale = 0.92 + n;
    pos.setXYZ(i, vx * scale * 0.72, vy * scale * 1.45, vz * scale * 0.65);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Circular fighting dais top mesh with centered planar UVs [0..1] for radial arena runes */
function createCircularDaisGeo(radius: number, thickness: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius, radius + 0.85, thickness, 64, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    if (y > 0) {
      uv.setXY(i, 0.5 + x / (radius * 2), 0.5 + z / (radius * 2));
    }
  }
  return geo;
}

export function buildArena(
  scene: THREE.Scene,
  spec: ArenaSpec,
  maxAnisotropy: number,
  preset: GraphicsPreset,
  isSoftwareGl: boolean,
): BuiltArena {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  scene.background = new THREE.Color(spec.skyTop);
  scene.fog = new THREE.FogExp2(spec.fogColor, spec.fogDensity * 0.36);

  const texSet = createArenaTextures(spec.floorPrimary, spec.floorAccent, maxAnisotropy, spec.id);
  disposables.push(texSet);

  // 1. Razor-Sharp Monumental Skybox Cyclorama (unobstructed center view like Shadow Fight Arena)
  const skyTex = getSkyboxTexture(spec.id, maxAnisotropy);
  const skyCycloramaGeo = new THREE.CylinderGeometry(
    46,
    46,
    34,
    56,
    1,
    true,
    Math.PI * 0.54,
    Math.PI * 0.92,
  );
  const skyUv = skyCycloramaGeo.attributes.uv;
  for (let i = 0; i < skyUv.count; i++) {
    skyUv.setX(i, 1 - skyUv.getX(i));
  }
  const skyCycloramaMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  const skyCyclorama = new THREE.Mesh(skyCycloramaGeo, skyCycloramaMat);
  skyCyclorama.position.set(0, 11.4, 6);
  group.add(skyCyclorama);
  disposables.push(skyCycloramaGeo, skyCycloramaMat);

  // Soft distant atmospheric chasm mist far below deck edge
  const mistGeo = new THREE.PlaneGeometry(140, 44);
  const mistMat = new THREE.MeshBasicMaterial({
    color: spec.fogColor,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const mistPlane = new THREE.Mesh(mistGeo, mistMat);
  mistPlane.rotation.x = -Math.PI / 2;
  mistPlane.position.set(0, -1.6, -24);
  group.add(mistPlane);
  disposables.push(mistGeo, mistMat);

  // 2. Sculpted Circular Carved-Stone & Bronze Fighting Dais (matches reference floor medallions)
  const daisRadius = spec.boundaryRadius + 4.8;
  const deckGeo = createCircularDaisGeo(daisRadius, 0.56);
  const deckMat = new THREE.MeshStandardMaterial({
    map: texSet.floorMap,
    roughnessMap: texSet.floorRoughnessMap,
    bumpMap: texSet.floorBumpMap,
    bumpScale: 0.042,
    roughness: spec.id === 'helicarrier' ? 0.28 : 0.34,
    metalness: spec.id === 'helicarrier' ? 0.65 : 0.46,
    envMapIntensity: 1.35,
  });
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.position.set(0, -0.28, -2.0);
  deckMesh.scale.set(1.08, 1, 0.58);
  deckMesh.receiveShadow = true;
  group.add(deckMesh);
  disposables.push(deckGeo, deckMat);

  // Lower stone foundation apron
  const apronGeo = new THREE.CylinderGeometry(daisRadius + 0.9, daisRadius + 1.4, 2.2, 48);
  const apronMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.7,
    metalness: 0.4,
  });
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.position.set(0, -1.66, -2.0);
  apronMesh.scale.set(1.08, 1, 0.58);
  group.add(apronMesh);
  disposables.push(apronGeo, apronMat);

  const toonGrad = getAnimeToonGradientMap();

  // Beveled outer bronze/steel rim ring framing the combat floor
  const trimGoldMat = new THREE.MeshToonMaterial({
    color:
      spec.id === 'helicarrier'
        ? '#64748b'
        : spec.id === 'neo_sanctum'
          ? '#e11d48'
          : '#d4a334',
    gradientMap: toonGrad,
  });
  const darkStoneMat = new THREE.MeshToonMaterial({
    color: spec.id === 'neo_sanctum' ? '#2e294e' : '#1e2430',
    gradientMap: toonGrad,
  });
  const basaltMat = new THREE.MeshToonMaterial({
    color:
      spec.id === 'citadel'
        ? '#141c24'
        : spec.id === 'neo_sanctum'
          ? '#3b1d45'
          : '#1b1632',
    gradientMap: toonGrad,
  });
  const accentMat = new THREE.MeshBasicMaterial({
    color: spec.accentGlowColor,
    transparent: true,
    opacity: 0.45,
  });
  disposables.push(trimGoldMat, darkStoneMat, basaltMat, accentMat);

  const rimGeo = new THREE.TorusGeometry(daisRadius + 0.08, 0.18, 10, 64);
  const rimMesh = new THREE.Mesh(rimGeo, trimGoldMat);
  rimMesh.rotation.x = Math.PI / 2;
  rimMesh.position.set(0, 0.01, -2.0);
  rimMesh.scale.set(1.08, 0.58, 1);
  group.add(rimMesh);
  disposables.push(rimGeo);

  // Subtle metallic edge markers at arena boundaries (no blinding laser line across center)
  const boundGeo = new THREE.BoxGeometry(0.18, 0.22, 2.8);
  for (const bx of [-spec.boundaryRadius, spec.boundaryRadius]) {
    const marker = new THREE.Mesh(boundGeo, trimGoldMat);
    marker.position.set(bx, 0.06, 0);
    group.add(marker);
  }
  disposables.push(boundGeo);

  // Animated hooks
  const helicarrierRotors: THREE.Group[] = [];
  const bifrostRings: THREE.Mesh[] = [];
  const floatingBoulders: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];

  // 3. CLEAN ENVIRONMENTAL FRAMING (zero toy statues / sticks blocking center skybox)
  if (spec.id === 'citadel') {
    // Low bronze-and-stone outer parapet blocks on far left/right flanks
    const parapetGeo = new THREE.BoxGeometry(3.4, 0.65, 1.3);
    const capGeo = new THREE.BoxGeometry(3.6, 0.18, 1.5);
    const brazierGeo = new THREE.CylinderGeometry(0.55, 0.34, 0.45, 12);
    disposables.push(parapetGeo, capGeo, brazierGeo);

    for (const [px, pz, ry] of [
      [-12.8, -5.2, 0.34],
      [12.8, -5.2, -0.34],
      [-15.5, -1.8, 0.62],
      [15.5, -1.8, -0.62],
    ] as Array<[number, number, number]>) {
      const p = new THREE.Mesh(parapetGeo, darkStoneMat);
      p.position.set(px, 0.32, pz);
      p.rotation.y = ry;
      p.receiveShadow = true;
      group.add(p);

      const c = new THREE.Mesh(capGeo, trimGoldMat);
      c.position.set(px, 0.72, pz);
      c.rotation.y = ry;
      group.add(c);
    }

    // Far-flank carved fire braziers
    for (const [bx, bz] of [
      [-10.2, -6.2],
      [10.2, -6.2],
    ] as Array<[number, number]>) {
      const bowl = new THREE.Mesh(brazierGeo, darkStoneMat);
      bowl.position.set(bx, 0.22, bz);
      group.add(bowl);
    }

    // Craggy obsidian shards flanking far outer chasm edges (keeps central castle skybox unobstructed!)
    const boulderLayouts: Array<[number, number, number, number]> = [
      [-13.5, 4.6, -15, 0.78],
      [-15.8, 2.9, -12, 0.62],
      [13.8, 4.8, -15, 0.8],
      [16.0, 2.8, -12, 0.58],
    ];
    boulderLayouts.forEach(([fx, fy, fz, radius], idx) => {
      const geo = createWeatheredBoulderGeo(radius, idx * 2.1 + 0.7);
      const b = new THREE.Mesh(geo, basaltMat);
      b.position.set(fx, fy, fz);
      group.add(b);
      disposables.push(geo);
      floatingBoulders.push({ mesh: b, baseY: fy, phase: idx * 1.3 });
    });
  } else if (spec.id === 'helicarrier') {
    // Recessed side turbine vents + blast deflectors along outer perimeter
    const shroudGeo = new THREE.TorusGeometry(2.8, 0.32, 12, 36);
    const bladeGeo = new THREE.BoxGeometry(5.1, 0.08, 0.45);
    const barrierGeo = new THREE.BoxGeometry(2.6, 0.56, 0.3);
    disposables.push(shroudGeo, bladeGeo, barrierGeo);

    for (const [tx, tz, idx] of [
      [-12.2, -6.8, 0],
      [12.2, -6.8, 1],
    ] as Array<[number, number, number]>) {
      const shroud = new THREE.Mesh(shroudGeo, darkStoneMat);
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(tx, 0.06, tz);
      group.add(shroud);

      const rotor = new THREE.Group();
      rotor.position.set(tx, 0.08, tz);
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(bladeGeo, trimGoldMat);
        blade.rotation.y = (b * Math.PI) / 4;
        rotor.add(blade);
      }
      group.add(rotor);
      helicarrierRotors.push(rotor);
    }

    for (const bx of [-8.8, -4.4, 4.4, 8.8]) {
      const barrier = new THREE.Mesh(barrierGeo, darkStoneMat);
      barrier.position.set(bx, 0.28, -5.6);
      barrier.rotation.x = -0.25;
      attachAnimeOutline(barrier, 0.025, '#06080f');
      group.add(barrier);
    }
  } else if (spec.id === 'neo_sanctum') {
    // Anime Neo-Tokyo Sanctum: Crimson Torii flank shrines + hovering shrine boulders
    const pillarGeo = new THREE.CylinderGeometry(0.24, 0.3, 4.2, 12);
    const beamGeo = new THREE.BoxGeometry(3.8, 0.34, 0.42);
    const subBeamGeo = new THREE.BoxGeometry(3.2, 0.22, 0.32);
    disposables.push(pillarGeo, beamGeo, subBeamGeo);

    for (const [tx, tz, ry] of [
      [-12.6, -5.8, 0.36],
      [12.6, -5.8, -0.36],
    ] as Array<[number, number, number]>) {
      const torii = new THREE.Group();
      torii.position.set(tx, 0, tz);
      torii.rotation.y = ry;
      const pL = new THREE.Mesh(pillarGeo, trimGoldMat);
      pL.position.set(-1.15, 2.1, 0);
      attachAnimeOutline(pL, 0.03, '#06080f');
      const pR = new THREE.Mesh(pillarGeo, trimGoldMat);
      pR.position.set(1.15, 2.1, 0);
      attachAnimeOutline(pR, 0.03, '#06080f');
      const topB = new THREE.Mesh(beamGeo, trimGoldMat);
      topB.position.set(0, 4.1, 0);
      attachAnimeOutline(topB, 0.03, '#06080f');
      const subB = new THREE.Mesh(subBeamGeo, darkStoneMat);
      subB.position.set(0, 3.35, 0);
      attachAnimeOutline(subB, 0.025, '#06080f');
      torii.add(pL, pR, topB, subB);
      group.add(torii);
    }

    const sakuraBoulders: Array<[number, number, number, number]> = [
      [-11.8, 4.8, -14, 0.72],
      [11.8, 4.8, -14, 0.72],
      [-14.8, 2.6, -11, 0.54],
      [14.8, 2.6, -11, 0.54],
    ];
    sakuraBoulders.forEach(([fx, fy, fz, radius], idx) => {
      const geo = createWeatheredBoulderGeo(radius, idx * 2.3);
      const b = new THREE.Mesh(geo, basaltMat);
      b.position.set(fx, fy, fz);
      attachAnimeOutline(b, 0.028, '#06080f');
      group.add(b);
      disposables.push(geo);
      floatingBoulders.push({ mesh: b, baseY: fy, phase: idx * 1.5 });
    });
  } else {
    // Cosmic Bifrost: Outer golden astrolabe rings + floating Asgardian boulders
    for (const [radius, tube, zOff, mat] of [
      [10.2, 0.14, -22, trimGoldMat],
      [13.4, 0.1, -24, accentMat],
    ] as Array<[number, number, number, THREE.Material]>) {
      const rGeo = new THREE.TorusGeometry(radius, tube, 10, 56);
      disposables.push(rGeo);
      const ring = new THREE.Mesh(rGeo, mat);
      ring.position.set(0, 6.2, zOff);
      group.add(ring);
      bifrostRings.push(ring);
    }

    const boulderLayouts: Array<[number, number, number, number]> = [
      [-11.2, 5.4, -14, 0.82],
      [11.2, 5.4, -14, 0.82],
      [-7.2, 7.2, -17, 0.55],
      [7.2, 7.2, -17, 0.55],
    ];
    boulderLayouts.forEach(([fx, fy, fz, radius], idx) => {
      const geo = createWeatheredBoulderGeo(radius, idx * 1.9);
      const b = new THREE.Mesh(geo, basaltMat);
      b.position.set(fx, fy, fz);
      attachAnimeOutline(b, 0.028, '#06080f');
      group.add(b);
      disposables.push(geo);
      floatingBoulders.push({ mesh: b, baseY: fy, phase: idx * 1.4 });
    });
  }

  // 3B. Destructible Ground Features (stay ruined until match ends!) & Ground Material Pickups
  const destructibleProps: DestructibleProp[] = [];
  const groundPickups: GroundPickupItem[] = [];
  let propSeq = 1;
  let pickupSeq = 1;

  const spawnPickupMesh = (kind: GroundPickupKind, x: number, z = 0.08): void => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    let geo: THREE.BufferGeometry;
    let mat: THREE.Material;
    if (kind === 'steel_beam') {
      geo = new THREE.BoxGeometry(0.95, 0.14, 0.16);
      mat = new THREE.MeshToonMaterial({ color: '#94a3b8', gradientMap: toonGrad });
    } else if (kind === 'crystal_shard') {
      geo = new THREE.OctahedronGeometry(0.28, 0);
      mat = new THREE.MeshToonMaterial({
        color: '#38bdf8',
        emissive: '#0284c7',
        emissiveIntensity: 0.35,
        gradientMap: toonGrad,
      });
    } else if (kind === 'metal_crate') {
      geo = new THREE.BoxGeometry(0.46, 0.38, 0.44);
      mat = new THREE.MeshToonMaterial({ color: '#64748b', gradientMap: toonGrad });
    } else {
      geo = new THREE.DodecahedronGeometry(0.28, 0);
      mat = new THREE.MeshToonMaterial({ color: '#78716c', gradientMap: toonGrad });
    }
    const itemMesh = new THREE.Mesh(geo, mat);
    itemMesh.position.y = kind === 'metal_crate' ? 0.19 : 0.16;
    itemMesh.castShadow = true;
    attachAnimeOutline(itemMesh, 0.018, '#06080f');
    g.add(itemMesh);

    const ringGeo = new THREE.RingGeometry(0.34, 0.42, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    g.add(ring);

    group.add(g);
    disposables.push(geo, mat, ringGeo, ringMat);
    groundPickups.push({ id: pickupSeq++, kind, x, active: true, mesh: g });
  };

  const propPositions = [-5.8, -1.9, 1.9, 5.8];
  const crystalMat = new THREE.MeshToonMaterial({
    color: '#38bdf8',
    emissive: '#0369a1',
    emissiveIntensity: 0.32,
    gradientMap: toonGrad,
  });
  const lanternGlowMat = new THREE.MeshBasicMaterial({
    color: '#fbbf24',
  });
  disposables.push(crystalMat, lanternGlowMat);

  for (let i = 0; i < propPositions.length; i++) {
    const px = propPositions[i];
    const pz = -1.75;
    const intact = new THREE.Group();
    intact.position.set(px, 0, pz);
    const ruin = new THREE.Group();
    ruin.position.set(px, 0, pz);
    ruin.visible = false;

    let dropKind: GroundPickupKind = 'stone_chunk';
    if (spec.id === 'helicarrier') {
      dropKind = i % 2 === 0 ? 'metal_crate' : 'steel_beam';
      const crateGeo = new THREE.BoxGeometry(0.76, 0.72, 0.68);
      const crateMesh = new THREE.Mesh(crateGeo, darkStoneMat);
      crateMesh.position.y = 0.36;
      crateMesh.castShadow = true;
      attachAnimeOutline(crateMesh, 0.022, '#06080f');
      intact.add(crateMesh);
      const capStrip = new THREE.BoxGeometry(0.78, 0.1, 0.7);
      const stripMesh = new THREE.Mesh(capStrip, trimGoldMat);
      stripMesh.position.y = 0.68;
      attachAnimeOutline(stripMesh, 0.016, '#06080f');
      intact.add(stripMesh);

      const crushedGeo = new THREE.BoxGeometry(0.84, 0.18, 0.76);
      const crushed = new THREE.Mesh(crushedGeo, darkStoneMat);
      crushed.position.y = 0.09;
      crushed.rotation.y = 0.3;
      attachAnimeOutline(crushed, 0.018, '#06080f');
      ruin.add(crushed);
      const bentBeamGeo = new THREE.BoxGeometry(0.72, 0.1, 0.12);
      const bentBeam = new THREE.Mesh(bentBeamGeo, trimGoldMat);
      bentBeam.position.set(0.14, 0.16, 0.12);
      bentBeam.rotation.set(0.2, 0.5, -0.25);
      attachAnimeOutline(bentBeam, 0.015, '#06080f');
      ruin.add(bentBeam);
      disposables.push(crateGeo, capStrip, crushedGeo, bentBeamGeo);
    } else if (spec.id === 'neo_sanctum') {
      dropKind = i % 2 === 0 ? 'crystal_shard' : 'stone_chunk';
      const pedGeo = new THREE.CylinderGeometry(0.22, 0.3, 0.72, 6);
      const ped = new THREE.Mesh(pedGeo, darkStoneMat);
      ped.position.y = 0.36;
      ped.castShadow = true;
      attachAnimeOutline(ped, 0.02, '#06080f');
      const boxGeo = new THREE.BoxGeometry(0.42, 0.36, 0.42);
      const lanternBox = new THREE.Mesh(boxGeo, lanternGlowMat);
      lanternBox.position.y = 0.88;
      attachAnimeOutline(lanternBox, 0.018, '#06080f');
      const roofGeo = new THREE.ConeGeometry(0.48, 0.3, 4);
      const roof = new THREE.Mesh(roofGeo, trimGoldMat);
      roof.position.y = 1.18;
      roof.rotation.y = Math.PI / 4;
      attachAnimeOutline(roof, 0.02, '#06080f');
      intact.add(ped, lanternBox, roof);

      const stumpGeo = new THREE.CylinderGeometry(0.26, 0.32, 0.24, 6);
      const stump = new THREE.Mesh(stumpGeo, darkStoneMat);
      stump.position.y = 0.12;
      attachAnimeOutline(stump, 0.018, '#06080f');
      const fallenRoof = new THREE.Mesh(roofGeo.clone(), trimGoldMat);
      fallenRoof.position.set(0.32, 0.14, 0.18);
      fallenRoof.rotation.set(0.4, 0.2, 0.65);
      attachAnimeOutline(fallenRoof, 0.018, '#06080f');
      ruin.add(stump, fallenRoof);
      disposables.push(pedGeo, boxGeo, roofGeo, stumpGeo, fallenRoof.geometry);
    } else if (spec.id === 'bifrost') {
      dropKind = 'crystal_shard';
      const obeliskGeo = new THREE.ConeGeometry(0.36, 1.45, 5);
      const obelisk = new THREE.Mesh(obeliskGeo, crystalMat);
      obelisk.position.y = 0.72;
      obelisk.castShadow = true;
      attachAnimeOutline(obelisk, 0.022, '#06080f');
      intact.add(obelisk);
      const plinthGeo = new THREE.CylinderGeometry(0.42, 0.5, 0.24, 6);
      const plinth = new THREE.Mesh(plinthGeo, trimGoldMat);
      plinth.position.y = 0.12;
      attachAnimeOutline(plinth, 0.018, '#06080f');
      intact.add(plinth);

      const stumpGeo = new THREE.CylinderGeometry(0.34, 0.48, 0.24, 6);
      const stump = new THREE.Mesh(stumpGeo, darkStoneMat);
      stump.position.y = 0.12;
      attachAnimeOutline(stump, 0.018, '#06080f');
      ruin.add(stump);
      const shardGeo = new THREE.OctahedronGeometry(0.18, 0);
      const s1 = new THREE.Mesh(shardGeo, crystalMat);
      s1.position.set(-0.22, 0.12, 0.2);
      const s2 = new THREE.Mesh(shardGeo, crystalMat);
      s2.position.set(0.24, 0.1, -0.14);
      ruin.add(s1, s2);
      disposables.push(obeliskGeo, plinthGeo, stumpGeo, shardGeo);
    } else {
      dropKind = i % 2 === 0 ? 'stone_chunk' : 'steel_beam';
      const colGeo = new THREE.CylinderGeometry(0.28, 0.34, 1.28, 8);
      const col = new THREE.Mesh(colGeo, darkStoneMat);
      col.position.y = 0.64;
      col.castShadow = true;
      attachAnimeOutline(col, 0.022, '#06080f');
      intact.add(col);
      const capRingGeo = new THREE.CylinderGeometry(0.38, 0.32, 0.18, 8);
      const capRing = new THREE.Mesh(capRingGeo, trimGoldMat);
      capRing.position.y = 1.28;
      attachAnimeOutline(capRing, 0.018, '#06080f');
      intact.add(capRing);

      const baseStumpGeo = new THREE.CylinderGeometry(0.3, 0.36, 0.26, 7);
      const stump = new THREE.Mesh(baseStumpGeo, darkStoneMat);
      stump.position.y = 0.13;
      attachAnimeOutline(stump, 0.018, '#06080f');
      ruin.add(stump);
      const rubbleGeo = new THREE.DodecahedronGeometry(0.18, 0);
      const r1 = new THREE.Mesh(rubbleGeo, basaltMat);
      r1.position.set(0.25, 0.12, 0.22);
      const r2 = new THREE.Mesh(rubbleGeo, basaltMat);
      r2.position.set(-0.28, 0.1, 0.15);
      ruin.add(r1, r2);
      disposables.push(colGeo, capRingGeo, baseStumpGeo, rubbleGeo);
    }

    group.add(intact);
    group.add(ruin);
    destructibleProps.push({
      id: propSeq++,
      x: px,
      hp: 85,
      maxHp: 85,
      broken: false,
      intactGroup: intact,
      ruinGroup: ruin,
      dropKind,
    });
  }

  // Initial ground materials already lying ready near combat zones (clear of -3.6/+3.6 spawns)
  spawnPickupMesh(
    spec.id === 'helicarrier'
      ? 'steel_beam'
      : spec.id === 'bifrost' || spec.id === 'neo_sanctum'
        ? 'crystal_shard'
        : 'stone_chunk',
    -5.2,
    0.25,
  );
  spawnPickupMesh(spec.id === 'helicarrier' ? 'metal_crate' : 'stone_chunk', 5.2, 0.25);

  // 4. GPU-Animated Warm Embers, Sparks & Sakura Petals
  const emberCount = 128;
  const emberSeeds = new Float32Array(emberCount * 3);
  const emberPositions = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) {
    emberPositions[i * 3] = (Math.random() - 0.5) * 32;
    emberPositions[i * 3 + 1] = Math.random() * 8.5 + 0.15;
    emberPositions[i * 3 + 2] = -0.8 - Math.random() * 14;
    emberSeeds[i * 3] = Math.random() * 6.283;
    emberSeeds[i * 3 + 1] = 0.65 + Math.random() * 0.95;
    emberSeeds[i * 3 + 2] = 0.7 + Math.random() * 0.95;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
  emberGeo.setAttribute('aSeed', new THREE.BufferAttribute(emberSeeds, 3));

  const emberColor =
    spec.id === 'citadel'
      ? '#fb923c'
      : spec.id === 'neo_sanctum'
        ? '#fda4af'
        : spec.accentGlowColor;
  const emberMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(emberColor) },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float cycle = mod(p.y + uTime * aSeed.y * 0.78, 8.8);
        p.y = 0.15 + cycle;
        p.x += sin(uTime * 1.2 + aSeed.x) * 0.55;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = (26.0 * aSeed.z * uPixelRatio) / max(1.0, -mvPosition.z);
        float fadeIn = smoothstep(0.15, 1.2, p.y);
        float fadeOut = 1.0 - smoothstep(6.2, 8.8, p.y);
        vAlpha = fadeIn * fadeOut * 0.82;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float core = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(uColor * (1.2 + core * 0.55), core * vAlpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  group.add(embers);
  disposables.push(emberGeo, emberMat);

  // 5. Crisp Three-Point + Warm/Cool Contrast Lighting Rig (sculpts muscle & metal bevels)
  const hemiLight = new THREE.HemisphereLight(spec.hemiSkyColor, spec.hemiGroundColor, 0.85);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(spec.keyLightColor, spec.keyLightIntensity * 1.05);
  keyLight.position.set(5.5, 12.0, 11.5);
  keyLight.target.position.set(0, 1.0, 0);
  keyLight.castShadow = !isSoftwareGl && preset !== 'performance';
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 36;
  keyLight.shadow.camera.left = -9.5;
  keyLight.shadow.camera.right = 9.5;
  keyLight.shadow.camera.top = 7.5;
  keyLight.shadow.camera.bottom = -4.5;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.018;
  group.add(keyLight);
  group.add(keyLight.target);

  // Crisp subtle edge rim light (gives clean fighter silhouette separation without glow halo)
  const rimLight = new THREE.DirectionalLight(spec.rimLightColor, 1.35);
  rimLight.position.set(-4.5, 6.5, -12.0);
  group.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0xcbd5e1, 0.72);
  fillLight.position.set(-6.5, 3.8, 9.5);
  group.add(fillLight);

  const flashLight = new THREE.PointLight(spec.accentGlowColor, 0, 22, 2);
  flashLight.position.set(0, 2.5, 1);
  group.add(flashLight);

  scene.add(group);

  const setShadowQuality = (nextPreset: GraphicsPreset, softwareGl: boolean) => {
    embers.visible = nextPreset !== 'performance';
    if (softwareGl || nextPreset === 'performance') {
      keyLight.castShadow = false;
      return;
    }
    keyLight.castShadow = true;
    const res = nextPreset === 'ultra' ? 2048 : 1024;
    if (keyLight.shadow.mapSize.width !== res) {
      keyLight.shadow.mapSize.set(res, res);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
    }
  };

  setShadowQuality(preset, isSoftwareGl);

  return {
    group,
    keyLight,
    flashLight,
    setShadowQuality,
    updateShadowFocus: (midX: number) => {
      keyLight.position.set(midX + 5.5, 12.0, 11.5);
      keyLight.target.position.set(midX, 1.0, 0);
      keyLight.target.updateMatrixWorld();
    },
    damagePropNear: (x: number, damage: number) => {
      for (const prop of destructibleProps) {
        if (prop.broken) continue;
        if (Math.abs(prop.x - x) <= 1.55) {
          prop.hp = Math.max(0, prop.hp - damage);
          if (prop.hp <= 0) {
            prop.broken = true;
            prop.intactGroup.visible = false;
            prop.ruinGroup.visible = true;
            spawnPickupMesh(prop.dropKind, prop.x + (Math.random() - 0.5) * 0.5, 0.12);
            return { broke: true, propX: prop.x, dropKind: prop.dropKind };
          }
          prop.intactGroup.rotation.z = (Math.random() - 0.5) * 0.12;
          return { broke: false, propX: prop.x, dropKind: prop.dropKind };
        }
      }
      return null;
    },
    findNearestPickup: (x: number, maxDist: number) => {
      let best: GroundPickupItem | null = null;
      let bestD = maxDist;
      for (const item of groundPickups) {
        if (!item.active) continue;
        const d = Math.abs(item.x - x);
        if (d <= bestD) {
          bestD = d;
          best = item;
        }
      }
      return best ? best.kind : null;
    },
    collectNearestPickup: (x: number, maxDist: number) => {
      let best: GroundPickupItem | null = null;
      let bestD = maxDist;
      for (const item of groundPickups) {
        if (!item.active) continue;
        const d = Math.abs(item.x - x);
        if (d <= bestD) {
          bestD = d;
          best = item;
        }
      }
      if (!best) return null;
      best.active = false;
      best.mesh.visible = false;
      return { kind: best.kind, x: best.x };
    },
    update: (elapsed: number) => {
      emberMat.uniforms.uTime.value = elapsed;

      for (let i = 0; i < helicarrierRotors.length; i++) {
        helicarrierRotors[i].rotation.y = elapsed * (i % 2 === 0 ? 5.8 : -5.8);
      }
      for (let i = 0; i < bifrostRings.length; i++) {
        bifrostRings[i].rotation.z = elapsed * (i % 2 === 0 ? 0.24 : -0.18);
      }
      for (const b of floatingBoulders) {
        b.mesh.position.y = b.baseY + Math.sin(elapsed * 0.85 + b.phase) * 0.28;
        b.mesh.rotation.y = elapsed * 0.12 + b.phase;
        b.mesh.rotation.x = Math.sin(elapsed * 0.4 + b.phase) * 0.08;
      }
      for (const item of groundPickups) {
        if (!item.active) continue;
        item.mesh.children[1].rotation.z = elapsed * 2.2;
      }

      if (flashLight.intensity > 0.01) {
        flashLight.intensity *= 0.85;
      } else {
        flashLight.intensity = 0;
      }
    },
    dispose: () => {
      scene.remove(group);
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
