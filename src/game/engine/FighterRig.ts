import * as THREE from 'three';
import { LoopSubdivision } from 'three-subdivide';
import type {
  AnimeSkinVariant,
  ArmorProtection,
  ArmorZone,
  AttackId,
  CombatState,
  FighterSpec,
  GroundPickupKind,
  WeaponStyle,
} from '../types';
import { resolveAnimeSkinPalette } from '../roster';
import { attachAnimeOutline, attachSkinnedAnimeOutline } from './AnimeShader';
import { enhanceHeroRimMaterial, enhanceSubsurfaceSkinMaterial } from './PBRBaker';
import {
  createShieldTexture,
  getArmorDetailTextures,
  getCharacterSkinTextures,
} from './ProceduralTextures';
import {
  buildUniqueEntranceClip,
  buildUniqueExitClip,
  createCharacterAuraRig,
  type AuraRigController,
  type IronArmorPiece,
} from './CharacterAuraChoreography';

function smoothGeo(geo: THREE.BufferGeometry, iterations = 1): THREE.BufferGeometry {
  const out = LoopSubdivision.modify(geo, iterations, {
    split: true,
    uvSmooth: true,
    preserveEdges: true,
    maxTriangles: 14000,
  });
  geo.dispose();
  return out;
}

export type BoneMap = {
  root: THREE.Bone;
  pelvis: THREE.Bone;
  spine: THREE.Bone;
  chest: THREE.Bone;
  neck: THREE.Bone;
  head: THREE.Bone;
  leftShoulder: THREE.Bone;
  leftUpperArm: THREE.Bone;
  leftForearm: THREE.Bone;
  leftHand: THREE.Bone;
  rightShoulder: THREE.Bone;
  rightUpperArm: THREE.Bone;
  rightForearm: THREE.Bone;
  rightHand: THREE.Bone;
  leftThigh: THREE.Bone;
  leftShin: THREE.Bone;
  leftFoot: THREE.Bone;
  rightThigh: THREE.Bone;
  rightShin: THREE.Bone;
  rightFoot: THREE.Bone;
};

const BONE_INDEX = {
  root: 0,
  pelvis: 1,
  spine: 2,
  chest: 3,
  neck: 4,
  head: 5,
  leftShoulder: 6,
  leftUpperArm: 7,
  leftForearm: 8,
  leftHand: 9,
  rightShoulder: 10,
  rightUpperArm: 11,
  rightForearm: 12,
  rightHand: 13,
  leftThigh: 14,
  leftShin: 15,
  leftFoot: 16,
  rightThigh: 17,
  rightShin: 18,
  rightFoot: 19,
} as const;

type ClipKey =
  | 'entrance'
  | 'idle'
  | 'move'
  | 'jump'
  | 'fly'
  | 'block'
  | 'dodge'
  | 'hitstun'
  | 'stunned'
  | 'groggy'
  | 'finisher'
  | 'knockdown'
  | 'victory'
  | AttackId;

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _trailCenter = new THREE.Vector3();

function quatArray(keyframes: Array<[number, number, number]>): number[] {
  const out: number[] = [];
  for (const [rx, ry, rz] of keyframes) {
    _e.set(rx, ry, rz, 'XYZ');
    _q.setFromEuler(_e);
    out.push(_q.x, _q.y, _q.z, _q.w);
  }
  return out;
}

type ClipTrackSpec = {
  bone: keyof BoneMap;
  times: number[];
  rotations?: Array<[number, number, number]>;
  positions?: Array<[number, number, number]>;
};

function makeClip(name: string, duration: number, tracks: ClipTrackSpec[]): THREE.AnimationClip {
  const keyTracks: THREE.KeyframeTrack[] = [];
  for (const t of tracks) {
    if (t.rotations) {
      keyTracks.push(
        new THREE.QuaternionKeyframeTrack(`${t.bone}.quaternion`, t.times, quatArray(t.rotations)),
      );
    }
    if (t.positions) {
      const flat: number[] = [];
      for (const p of t.positions) flat.push(p[0], p[1], p[2]);
      keyTracks.push(new THREE.VectorKeyframeTrack(`${t.bone}.position`, t.times, flat));
    }
  }
  return new THREE.AnimationClip(name, duration, keyTracks);
}

/**
 * High-resolution sculpted anatomical SkinnedMesh undersuit with athletic muscular taper.
 */
function buildSkinnedBodyGeometry(): THREE.BufferGeometry {
  const posArr: number[] = [];
  const normArr: number[] = [];
  const uvArr: number[] = [];
  const skinIdxArr: number[] = [];
  const skinWtArr: number[] = [];

  type RingDef = {
    center: [number, number, number];
    rx: number;
    rz: number;
    bones: [number, number, number, number];
    weights: [number, number, number, number];
  };

  const addLoftedTube = (rings: RingDef[], radialSegs: number, capStart = true, capEnd = true) => {
    const ringVerts: Array<
      Array<{
        p: THREE.Vector3;
        n: THREE.Vector3;
        uv: [number, number];
        b: [number, number, number, number];
        w: [number, number, number, number];
      }>
    > = [];

    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      const prev = rings[Math.max(0, r - 1)];
      const next = rings[Math.min(rings.length - 1, r + 1)];
      const tangent = new THREE.Vector3(
        next.center[0] - prev.center[0],
        next.center[1] - prev.center[1],
        next.center[2] - prev.center[2],
      ).normalize();
      if (tangent.lengthSq() < 0.0001) tangent.set(0, 1, 0);

      const ref = Math.abs(tangent.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
      const binorm = new THREE.Vector3().crossVectors(ref, tangent).normalize();
      const normAxis = new THREE.Vector3().crossVectors(tangent, binorm).normalize();

      const row: Array<{
        p: THREE.Vector3;
        n: THREE.Vector3;
        uv: [number, number];
        b: [number, number, number, number];
        w: [number, number, number, number];
      }> = [];
      for (let s = 0; s <= radialSegs; s++) {
        const u = s / radialSegs;
        const theta = u * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        const offset = new THREE.Vector3()
          .addScaledVector(binorm, cosT * ring.rx)
          .addScaledVector(normAxis, sinT * ring.rz);

        const p = new THREE.Vector3(ring.center[0], ring.center[1], ring.center[2]).add(offset);
        const n = offset.clone().normalize();
        row.push({ p, n, uv: [u, r / Math.max(1, rings.length - 1)], b: ring.bones, w: ring.weights });
      }
      ringVerts.push(row);
    }

    const pushTri = (
      a: (typeof ringVerts)[0][0],
      b: (typeof ringVerts)[0][0],
      c: (typeof ringVerts)[0][0],
    ) => {
      for (const v of [a, b, c]) {
        posArr.push(v.p.x, v.p.y, v.p.z);
        normArr.push(v.n.x, v.n.y, v.n.z);
        uvArr.push(v.uv[0], v.uv[1]);
        skinIdxArr.push(v.b[0], v.b[1], v.b[2], v.b[3]);
        skinWtArr.push(v.w[0], v.w[1], v.w[2], v.w[3]);
      }
    };

    for (let r = 0; r < ringVerts.length - 1; r++) {
      for (let s = 0; s < radialSegs; s++) {
        const v00 = ringVerts[r][s];
        const v10 = ringVerts[r][s + 1];
        const v01 = ringVerts[r + 1][s];
        const v11 = ringVerts[r + 1][s + 1];
        pushTri(v00, v01, v10);
        pushTri(v10, v01, v11);
      }
    }

    if (capStart && rings.length > 0) {
      const r0 = rings[0];
      const centerVert = {
        p: new THREE.Vector3(...r0.center),
        n: new THREE.Vector3(0, -1, 0),
        uv: [0.5, 0] as [number, number],
        b: r0.bones,
        w: r0.weights,
      };
      for (let s = 0; s < radialSegs; s++) {
        pushTri(centerVert, ringVerts[0][s], ringVerts[0][s + 1]);
      }
    }
    if (capEnd && rings.length > 0) {
      const rl = rings[rings.length - 1];
      const lastRow = ringVerts[ringVerts.length - 1];
      const centerVert = {
        p: new THREE.Vector3(...rl.center),
        n: new THREE.Vector3(0, 1, 0),
        uv: [0.5, 1] as [number, number],
        b: rl.bones,
        w: rl.weights,
      };
      for (let s = 0; s < radialSegs; s++) {
        pushTri(centerVert, lastRow[s + 1], lastRow[s]);
      }
    }
  };

  // Sculpted Heroic Torso V-Taper (1:8.2 superhero proportions)
  addLoftedTube(
    [
      { center: [0, 0.94, 0], rx: 0.148, rz: 0.112, bones: [BONE_INDEX.pelvis, 0, 0, 0], weights: [1, 0, 0, 0] },
      { center: [0, 1.05, 0], rx: 0.154, rz: 0.12, bones: [BONE_INDEX.pelvis, BONE_INDEX.spine, 0, 0], weights: [0.75, 0.25, 0, 0] },
      { center: [0, 1.18, 0], rx: 0.136, rz: 0.112, bones: [BONE_INDEX.spine, BONE_INDEX.pelvis, 0, 0], weights: [0.75, 0.25, 0, 0] },
      { center: [0, 1.33, 0], rx: 0.188, rz: 0.132, bones: [BONE_INDEX.spine, BONE_INDEX.chest, 0, 0], weights: [0.5, 0.5, 0, 0] },
      { center: [0, 1.48, 0], rx: 0.246, rz: 0.148, bones: [BONE_INDEX.chest, BONE_INDEX.spine, 0, 0], weights: [0.85, 0.15, 0, 0] },
      { center: [0, 1.6, 0], rx: 0.226, rz: 0.134, bones: [BONE_INDEX.chest, BONE_INDEX.neck, 0, 0], weights: [0.85, 0.15, 0, 0] },
      { center: [0, 1.68, 0], rx: 0.068, rz: 0.068, bones: [BONE_INDEX.neck, BONE_INDEX.chest, 0, 0], weights: [0.75, 0.25, 0, 0] },
      { center: [0, 1.76, 0], rx: 0.056, rz: 0.056, bones: [BONE_INDEX.neck, BONE_INDEX.head, 0, 0], weights: [0.5, 0.5, 0, 0] },
    ],
    22,
  );

  // Sculpted Athletic Arms
  const buildArm = (side: 1 | -1) => {
    const sx = side * 0.225;
    const ux = side * 0.3;
    const bSh = side === 1 ? BONE_INDEX.leftShoulder : BONE_INDEX.rightShoulder;
    const bUp = side === 1 ? BONE_INDEX.leftUpperArm : BONE_INDEX.rightUpperArm;
    const bFo = side === 1 ? BONE_INDEX.leftForearm : BONE_INDEX.rightForearm;
    const bHa = side === 1 ? BONE_INDEX.leftHand : BONE_INDEX.rightHand;

    addLoftedTube(
      [
        { center: [sx, 1.56, 0], rx: 0.072, rz: 0.074, bones: [BONE_INDEX.chest, bSh, 0, 0], weights: [0.6, 0.4, 0, 0] },
        { center: [ux, 1.53, 0], rx: 0.074, rz: 0.074, bones: [bSh, bUp, 0, 0], weights: [0.4, 0.6, 0, 0] },
        { center: [ux, 1.4, 0], rx: 0.066, rz: 0.07, bones: [bUp, 0, 0, 0], weights: [1, 0, 0, 0] },
        { center: [ux, 1.24, 0], rx: 0.054, rz: 0.054, bones: [bUp, bFo, 0, 0], weights: [0.5, 0.5, 0, 0] },
        { center: [ux, 1.11, 0], rx: 0.056, rz: 0.058, bones: [bFo, 0, 0, 0], weights: [1, 0, 0, 0] },
        { center: [ux, 0.96, 0], rx: 0.038, rz: 0.038, bones: [bFo, bHa, 0, 0], weights: [0.65, 0.35, 0, 0] },
      ],
      16,
    );
  };
  buildArm(1);
  buildArm(-1);

  // Sculpted Athletic Legs
  const buildLeg = (side: 1 | -1) => {
    const lx = side * 0.125;
    const bTh = side === 1 ? BONE_INDEX.leftThigh : BONE_INDEX.rightThigh;
    const bSn = side === 1 ? BONE_INDEX.leftShin : BONE_INDEX.rightShin;
    const bFt = side === 1 ? BONE_INDEX.leftFoot : BONE_INDEX.rightFoot;

    addLoftedTube(
      [
        { center: [lx, 0.98, 0], rx: 0.104, rz: 0.106, bones: [BONE_INDEX.pelvis, bTh, 0, 0], weights: [0.55, 0.45, 0, 0] },
        { center: [lx, 0.78, 0], rx: 0.096, rz: 0.1, bones: [bTh, 0, 0, 0], weights: [1, 0, 0, 0] },
        { center: [lx, 0.52, 0], rx: 0.068, rz: 0.07, bones: [bTh, bSn, 0, 0], weights: [0.5, 0.5, 0, 0] },
        { center: [lx, 0.34, 0], rx: 0.07, rz: 0.074, bones: [bSn, 0, 0, 0], weights: [1, 0, 0, 0] },
        { center: [lx, 0.08, 0.01], rx: 0.046, rz: 0.048, bones: [bSn, bFt, 0, 0], weights: [0.7, 0.3, 0, 0] },
      ],
      16,
    );
  };
  buildLeg(1);
  buildLeg(-1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdxArr, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWtArr, 4));
  geo.computeBoundingSphere();
  return geo;
}

function buildSkinnedCapeGeometry(): THREE.BufferGeometry {
  // Dramatic sweeping superhero cape flaring to 1.44m hem with 5 deep 3D cloth pleats
  const geo = new THREE.PlaneGeometry(0.84, 1.38, 16, 14);
  geo.translate(0, -0.69, 0);

  const pos = geo.attributes.position;
  const count = pos.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = Math.min(1, Math.max(0, -y / 1.38));
    const u = x / 0.42; // -1..1
    pos.setX(i, x * (0.58 + t * 1.12));
    // Deep organic multi-wave cloth pleats & swept-back lower hem
    const pleat = Math.sin(u * Math.PI * 2.5) * 0.048 * t;
    const sweepBack = -Math.pow(t, 1.5) * 0.18 - Math.abs(u) * 0.04 * t;
    pos.setZ(i, pleat + sweepBack);
    // Ragged/tapered center-V cape hem silhouette
    pos.setY(i, y - Math.abs(u) * 0.06 * t);

    let b0 = 0;
    let b1 = 1;
    let w0 = 1;
    let w1 = 0;
    if (t < 0.5) {
      b0 = 0;
      b1 = 1;
      w1 = t * 2;
      w0 = 1 - w1;
    } else {
      b0 = 1;
      b1 = 2;
      w1 = (t - 0.5) * 2;
      w0 = 1 - w1;
    }

    skinIndices[i * 4] = b0;
    skinIndices[i * 4 + 1] = b1;
    skinWeights[i * 4] = w0;
    skinWeights[i * 4 + 1] = w1;
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Heroic 1:8.2 proportion anatomical head mesh with sculpted brow ridge, zygomatic cheekbones,
 * sharp jawline, chin cleft, nose bridge, and recessed eye sockets.
 */
function createSculptedHeadGeo(jawTaper = 0.72, heightScale = 1.0): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.102, 32, 26);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    y *= 1.2 * heightScale;
    z *= 1.08;

    // Zygomatic cheekbone shelf & temple narrowing
    if (z > 0.015 && y > -0.025 && y < 0.04) {
      const cheek = Math.exp(-Math.pow((y - 0.006) / 0.024, 2));
      if (Math.abs(x) > 0.038) {
        z += cheek * 0.01;
      }
    }

    // Chiseled athletic jawline & forward chin
    if (y < 0.01) {
      const jawT = Math.min(1, -y / 0.115);
      x *= 1 - jawT * (1 - jawTaper) * 0.66;
      z *= 1 - jawT * 0.12;
      if (z > 0.018) {
        z += 0.019 * (1 - jawT * 0.28);
      }
    }

    // Deep-set brow ridge & orbital sockets
    if (z > 0.048 && y > 0.004 && y < 0.044) {
      const eyeDist = Math.min(Math.abs(x - 0.032), Math.abs(x + 0.032));
      if (eyeDist < 0.024 && y < 0.028) {
        z -= (1 - eyeDist / 0.024) * 0.01;
      }
      if (y >= 0.025) {
        z += 0.009;
      }
    }

    // Sculpted nose bridge
    if (z > 0.048 && y > -0.024 && y < 0.034) {
      const noseProx = Math.max(0, 1 - Math.abs(x) / 0.022);
      z += noseProx * 0.017;
    }

    pos.setXYZ(i, x, y + 0.084, z);

    if (z >= -0.01) {
      const u = THREE.MathUtils.clamp(0.5 + x / 0.215, 0.05, 0.95);
      const v = THREE.MathUtils.clamp(0.5 + y / 0.245, 0.05, 0.95);
      uv.setXY(i, u, v);
    } else {
      uv.setXY(i, 0.04, 0.5);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** Dramatic overhanging Doctor Doom cowl hood with deep brow peak, side shawl & pleated folds */
function createDrapedHoodGeo(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.012, 0.228),
    new THREE.Vector2(0.112, 0.214),
    new THREE.Vector2(0.148, 0.158),
    new THREE.Vector2(0.154, 0.075),
    new THREE.Vector2(0.166, -0.02),
    new THREE.Vector2(0.215, -0.088),
  ];
  // Opening spans around phi = 0 (+Z front face) so mask & eyes are cleanly visible
  const geo = new THREE.LatheGeometry(pts, 24, Math.PI * 0.26, Math.PI * 1.48);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Project subtle pointed cowl peak over brow & drape pleats along sides
    if (y > 0.14 && z > 0) {
      const topBias = Math.min(1, (y - 0.14) / 0.08);
      const center = Math.max(0, 1 - Math.abs(x) / 0.13);
      z += (0.024 + center * 0.034) * topBias;
      y -= center * 0.022 * topBias;
    }
    if (z > -0.05 && y < 0.14) {
      z += Math.sin(y * 34) * 0.008;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return smoothGeo(geo, 1);
}

/** Parametric Sculpted Pectoral & Clavicle Chest Armor (replaces flat hexagon blocks!) */
function createSculptedChestArmorGeo(chestScale = 1.0): THREE.BufferGeometry {
  const radialSegs = 32;
  const heightSegs = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const t = iy / heightSegs; // 0 bottom (-0.15) -> 1 top (+0.20)
    const y = -0.15 + t * 0.35;
    // Broad V-taper shoulder width & torso depth
    const baseRx = (0.148 + Math.sin(Math.pow(t, 0.72) * Math.PI * 0.65) * 0.098) * chestScale;
    const baseRz = (0.105 + Math.sin(Math.pow(t, 0.8) * Math.PI * 0.72) * 0.042) * chestScale;

    for (let ix = 0; ix <= radialSegs; ix++) {
      const s = ix / radialSegs;
      const theta = s * Math.PI * 2;
      const sinT = Math.sin(theta); // +1 front (+Z), -1 back (-Z)
      const cosT = Math.cos(theta); // +1 right, -1 left

      let rScale = 1.0;
      if (sinT > 0) {
        // Sculpted left & right pectoral shelf with clean sternum crease at cosT ≈ 0
        const pecZone = Math.exp(-Math.pow((t - 0.62) / 0.28, 2));
        const pecLobe = Math.sin(Math.min(1, Math.abs(cosT) * 1.4) * Math.PI);
        const sternumValley = Math.exp(-Math.pow(cosT / 0.14, 2)) * 0.09;
        rScale += pecZone * (pecLobe * 0.14 - sternumValley) * sinT;
        // Rib & armor plate contour near lower edge
        if (t < 0.28) {
          rScale += Math.sin(t * 24) * 0.015 * sinT;
        }
      } else {
        // Sculpted back trapezius & spine channel
        const trapZone = Math.exp(-Math.pow((t - 0.74) / 0.24, 2));
        const spineValley = Math.exp(-Math.pow(cosT / 0.16, 2)) * 0.07;
        rScale += trapZone * (0.07 - spineValley) * (-sinT);
      }

      const px = cosT * baseRx * rScale;
      const pz = sinT * baseRz * rScale;
      positions.push(px, y, pz);

      // Clean frontal planar UVs for chest emblems, reactors, and plates
      const u = THREE.MathUtils.clamp(0.5 + px / (0.48 * chestScale), 0.04, 0.96);
      const v = THREE.MathUtils.clamp(t * 0.9 + 0.05, 0.04, 0.96);
      uvs.push(u, v);
    }
  }

  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * (radialSegs + 1) + ix;
      const b = a + 1;
      const c = a + (radialSegs + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return smoothGeo(geo, 1);
}

/** Sculpted 6-Pack Abdominal & Oblique Armor Segment with clean frontal planar UVs */
function createSculptedAbsGeo(scale = 1.0): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.152 * scale, 0.136 * scale, 0.23, 24, 10);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    z *= 0.84;
    if (z > 0.02) {
      const normX = Math.abs(x) / (0.152 * scale);
      const abBands = Math.abs(Math.sin((y + 0.11) * 32)) * 0.011;
      const lineaAlba = Math.exp(-Math.pow(normX / 0.18, 2)) * 0.008;
      if (normX < 0.58) {
        z += abBands - lineaAlba;
      }
    }
    pos.setXYZ(i, x, y, z);
    uv.setXY(
      i,
      THREE.MathUtils.clamp(0.5 + x / (0.34 * scale), 0.04, 0.96),
      THREE.MathUtils.clamp((y + 0.11) / 0.22, 0.04, 0.96),
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/** Contoured Multi-Tier Layered Shoulder Pauldron Armor */
function createLayeredPauldronGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.118, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Flare outer rim outward & flatten underside into sleek contoured armor plate
    const rim = 1 - Math.min(1, y / 0.11);
    x *= 1 + rim * 0.28;
    z *= 1.1 + rim * 0.16;
    if (y < 0.025) y -= 0.014 * rim;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return smoothGeo(geo, 1);
}

/** Articulated Beveled Patella Knee Shield (zero round balls!) */
function createKneeShieldGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.042, -0.055);
  shape.lineTo(0.042, -0.055);
  shape.lineTo(0.054, 0.01);
  shape.lineTo(0.028, 0.062);
  shape.lineTo(-0.028, 0.062);
  shape.lineTo(-0.054, 0.01);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.center();
  return smoothGeo(geo, 1);
}

/** Articulated 5-Fingered Hero Fist (replaces brick BoxGeometry hands!) */
function addSculptedHandGroup(
  parent: THREE.Object3D,
  palmMat: THREE.Material,
  fingerMat: THREE.Material,
  cuffMat: THREE.Material,
  side: 1 | -1,
  disposables: Array<{ dispose: () => void }>,
  scale = 1.0,
): THREE.Group {
  const handGrp = new THREE.Group();
  handGrp.scale.setScalar(scale);

  // Tapered beveled palm
  const palmShape = new THREE.Shape();
  palmShape.moveTo(-0.032, 0.03);
  palmShape.lineTo(0.032, 0.03);
  palmShape.lineTo(0.038, -0.036);
  palmShape.lineTo(-0.038, -0.036);
  palmShape.closePath();
  const palmGeo = new THREE.ExtrudeGeometry(palmShape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  palmGeo.center();
  const palm = new THREE.Mesh(palmGeo, palmMat);
  palm.position.set(0, -0.036, 0.006);
  palm.castShadow = true;
  handGrp.add(palm);

  // 4 individually articulated curved fingers curled into a fighting fist
  const fingerGeo = new THREE.CapsuleGeometry(0.009, 0.026, 4, 8);
  for (let f = 0; f < 4; f++) {
    const fx = (f - 1.5) * 0.0185;
    const fLenScale = f === 0 || f === 3 ? 0.9 : 1.05;
    const finger = new THREE.Mesh(fingerGeo, fingerMat);
    finger.scale.set(1, fLenScale, 1);
    finger.position.set(fx, -0.074, 0.014);
    finger.rotation.x = 0.72;
    finger.castShadow = true;
    handGrp.add(finger);
  }

  // Opposable wrapped thumb
  const thumbGeo = new THREE.CapsuleGeometry(0.0105, 0.026, 4, 8);
  const thumb = new THREE.Mesh(thumbGeo, fingerMat);
  thumb.position.set(-side * 0.032, -0.052, 0.028);
  thumb.rotation.set(0.52, 0, side * 0.58);
  thumb.castShadow = true;
  handGrp.add(thumb);

  // Tapered wrist gauntlet cuff
  const cuffGeo = new THREE.CylinderGeometry(0.044, 0.039, 0.032, 16);
  const cuff = new THREE.Mesh(cuffGeo, cuffMat);
  cuff.position.set(0, 0.002, 0);
  cuff.castShadow = true;
  handGrp.add(cuff);

  disposables.push(palmGeo, fingerGeo, thumbGeo, cuffGeo);
  parent.add(handGrp);
  return handGrp;
}

/** Armored Tactical Combat Boot with sculpted toe cap, tread & shin tongue */
function createSculptedBootGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.062, -0.044);
  shape.lineTo(0.138, -0.044);
  shape.quadraticCurveTo(0.172, -0.032, 0.164, 0.004);
  shape.quadraticCurveTo(0.136, 0.038, 0.048, 0.05);
  shape.lineTo(-0.042, 0.068);
  shape.quadraticCurveTo(-0.074, 0.02, -0.062, -0.044);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.096,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateY(-Math.PI / 2); // toe points toward +Z
  return smoothGeo(geo, 1);
}

/** Sleek tapered flowing hair lock / weapon spline */
function createHairLockGeo(points: Array<[number, number, number]>, radius = 0.018): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return new THREE.TubeGeometry(curve, 12, radius, 8, false);
}

/** Non-axisymmetric sculpted anatomical limb & armor builder without pinched sausage ends */
function createSculptedLimb(
  topRadius: number,
  midRadius: number,
  botRadius: number,
  length: number,
  segments = 22,
  kind: 'upperArm' | 'forearm' | 'thigh' | 'shin' | 'tunic' = 'thigh',
): THREE.BufferGeometry {
  const rings = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= rings; iy++) {
    const t = iy / rings; // 0 top -> 1 bottom
    const y = -t * length;
    let baseR =
      t < 0.35
        ? THREE.MathUtils.lerp(topRadius, midRadius, t / 0.35)
        : THREE.MathUtils.lerp(midRadius, botRadius, (t - 0.35) / 0.65);
    // Subtle beveled cuff lip instead of needle-pinching so limbs seat flush into joints
    if (t === 0) baseR = topRadius * 0.94;
    else if (t === 1) baseR = botRadius * 0.94;

    for (let ix = 0; ix <= segments; ix++) {
      const s = ix / segments;
      const theta = s * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      let rx = baseR;
      let rz = baseR;
      if (kind === 'thigh' && sinT > 0) {
        rz *= 1 + Math.sin(t * Math.PI) * 0.16;
      } else if (kind === 'shin') {
        if (sinT < 0) rz *= 1 + Math.exp(-Math.pow((t - 0.32) / 0.2, 2)) * 0.24;
        else rz *= 1 + 0.08 * Math.pow(sinT, 2);
      } else if (kind === 'forearm') {
        if (sinT < 0) rz *= 1 + Math.sin(t * Math.PI) * 0.14;
      } else if (kind === 'upperArm') {
        rz *= 1 + Math.sin(t * Math.PI) * 0.14;
      }

      positions.push(cosT * rx, y, sinT * rz);
      uvs.push(s, 1 - t);
    }
  }

  for (let iy = 0; iy < rings; iy++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iy * (segments + 1) + ix;
      const b = a + 1;
      const c = a + (segments + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Fitted cranial hair cap to bridge skull & hairline smoothly without gaps */
function createHairCapGeo(scale = 1.0): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.11 * scale, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.68);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    y *= 1.18;
    z *= 1.12;
    // Slight parting lift across crown & temples
    if (y > 0.03 && z > -0.02) {
      y += Math.abs(x) * 0.06;
    }
    pos.setXYZ(i, x, y + 0.095, z - 0.014);
  }
  geo.computeVertexNormals();
  return geo;
}

function createFivePointStarGeo(outerR: number, innerR: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 + Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 1 });
  geo.center();
  return geo;
}

function createEightPointStarGeo(outerR: number, innerR: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8 + Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 1 });
  geo.center();
  return geo;
}

function createScarletTiaraGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.1, 0.01);
  shape.lineTo(-0.088, 0.075);
  shape.lineTo(-0.068, 0.168);
  shape.lineTo(-0.036, 0.068);
  shape.lineTo(0, 0.115);
  shape.lineTo(0.036, 0.068);
  shape.lineTo(0.068, 0.168);
  shape.lineTo(0.088, 0.075);
  shape.lineTo(0.1, 0.01);
  shape.lineTo(0.068, 0.025);
  shape.lineTo(0, 0.048);
  shape.lineTo(-0.068, 0.025);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
  });
  geo.center();
  // Bend tiara around brow curvature
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setZ(i, z - x * x * 3.4);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Curved convex Vibranium shield via LatheGeometry */
function createVibraniumShieldGeo(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.055),
    new THREE.Vector2(0.14, 0.048),
    new THREE.Vector2(0.28, 0.028),
    new THREE.Vector2(0.41, 0.0),
    new THREE.Vector2(0.41, -0.014),
    new THREE.Vector2(0.0, 0.032),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  // Top-down planar UV mapping onto front dome
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv.setXY(i, 0.5 + x / 0.84, 0.5 + z / 0.84);
  }
  return geo;
}

// Deep, wide, coiled Shadow Fight Arena martial arts stance
const DEFAULT_STANCE = {
  pelvisRot: [0.06, -0.56, 0] as [number, number, number],
  spine: [0.16, 0.18, 0] as [number, number, number],
  chest: [0.08, 0.14, 0] as [number, number, number],
  head: [-0.14, 0.28, 0] as [number, number, number],
  leftUpperArm: [-0.94, 0.36, 0.34] as [number, number, number],
  leftForearm: [-1.42, 0.12, -0.18] as [number, number, number],
  rightUpperArm: [-0.76, -0.28, -0.38] as [number, number, number],
  rightForearm: [-1.58, -0.1, 0.24] as [number, number, number],
  leftThigh: [-0.62, 0.24, 0.16] as [number, number, number],
  leftShin: [0.82, 0, 0] as [number, number, number],
  rightThigh: [0.46, -0.22, -0.18] as [number, number, number],
  rightShin: [0.34, 0, 0] as [number, number, number],
};

function buildBaseClips(): Record<ClipKey, THREE.AnimationClip> {
  const stance = DEFAULT_STANCE;
  return {
    entrance: makeClip('entrance', 1.15, [
      {
        bone: 'pelvis',
        times: [0, 0.35, 0.72, 1.15],
        positions: [[0, 0.74, 0], [0, 0.74, 0], [0, 1.04, 0], [0, 1.0, 0]],
        rotations: [[0.24, -0.3, 0], [0.18, -0.25, 0], [-0.04, -0.38, 0], stance.pelvisRot],
      },
      { bone: 'spine', times: [0, 0.35, 0.75, 1.15], rotations: [[0.52, 0.25, 0], [0.42, 0.2, 0], [-0.08, 0.1, 0], stance.spine] },
      { bone: 'head', times: [0, 0.4, 0.85, 1.15], rotations: [[0.25, 0, 0], [-0.15, 0.15, 0], stance.head, stance.head] },
      { bone: 'rightUpperArm', times: [0, 0.35, 0.78, 1.15], rotations: [[-1.5, 0, -0.2], [-1.5, 0, -0.2], [-0.5, -0.25, -0.45], stance.rightUpperArm] },
      { bone: 'leftUpperArm', times: [0, 0.35, 0.78, 1.15], rotations: [[0.55, 0.2, 0.55], [0.45, 0.2, 0.55], [-0.85, 0.35, 0.35], stance.leftUpperArm] },
      { bone: 'leftThigh', times: [0, 0.45, 0.85, 1.15], rotations: [[-1.15, 0, 0.15], [-1.15, 0, 0.15], stance.leftThigh, stance.leftThigh] },
      { bone: 'leftShin', times: [0, 0.45, 0.85, 1.15], rotations: [[1.35, 0, 0], [1.35, 0, 0], stance.leftShin, stance.leftShin] },
    ]),

    idle: makeClip('idle', 1.35, [
      {
        bone: 'pelvis',
        times: [0, 0.68, 1.35],
        positions: [[0, 1.0, 0], [0, 1.035, 0], [0, 1.0, 0]],
        rotations: [stance.pelvisRot, [0, -0.38, 0], stance.pelvisRot],
      },
      { bone: 'spine', times: [0, 0.68, 1.35], rotations: [stance.spine, [0.14, 0.14, 0], stance.spine] },
      { bone: 'chest', times: [0, 0.68, 1.35], rotations: [stance.chest, [0.1, 0.12, 0], stance.chest] },
      { bone: 'head', times: [0, 1.35], rotations: [stance.head, stance.head] },
      { bone: 'leftUpperArm', times: [0, 0.68, 1.35], rotations: [stance.leftUpperArm, [-0.98, 0.35, 0.32], stance.leftUpperArm] },
      { bone: 'leftForearm', times: [0, 1.35], rotations: [stance.leftForearm, stance.leftForearm] },
      { bone: 'rightUpperArm', times: [0, 0.68, 1.35], rotations: [stance.rightUpperArm, [-0.82, -0.25, -0.35], stance.rightUpperArm] },
      { bone: 'rightForearm', times: [0, 1.35], rotations: [stance.rightForearm, stance.rightForearm] },
      { bone: 'leftThigh', times: [0, 1.35], rotations: [stance.leftThigh, stance.leftThigh] },
      { bone: 'leftShin', times: [0, 1.35], rotations: [stance.leftShin, stance.leftShin] },
      { bone: 'rightThigh', times: [0, 1.35], rotations: [stance.rightThigh, stance.rightThigh] },
      { bone: 'rightShin', times: [0, 1.35], rotations: [stance.rightShin, stance.rightShin] },
    ]),

    move: makeClip('move', 0.48, [
      {
        bone: 'pelvis',
        times: [0, 0.12, 0.24, 0.36, 0.48],
        positions: [[0, 0.99, 0], [0, 1.05, 0], [0, 0.99, 0], [0, 1.05, 0], [0, 0.99, 0]],
        rotations: [[0, -0.2, 0], [0, -0.1, 0], [0, -0.2, 0], [0, -0.3, 0], [0, -0.2, 0]],
      },
      { bone: 'spine', times: [0, 0.24, 0.48], rotations: [[0.24, 0.16, 0], [0.24, -0.16, 0], [0.24, 0.16, 0]] },
      { bone: 'leftThigh', times: [0, 0.24, 0.48], rotations: [[-0.75, 0, 0], [0.58, 0, 0], [-0.75, 0, 0]] },
      { bone: 'leftShin', times: [0, 0.24, 0.48], rotations: [[0.52, 0, 0], [0.22, 0, 0], [0.52, 0, 0]] },
      { bone: 'rightThigh', times: [0, 0.24, 0.48], rotations: [[0.58, 0, 0], [-0.75, 0, 0], [0.58, 0, 0]] },
      { bone: 'rightShin', times: [0, 0.24, 0.48], rotations: [[0.22, 0, 0], [0.52, 0, 0], [0.22, 0, 0]] },
      { bone: 'leftUpperArm', times: [0, 0.24, 0.48], rotations: [[-0.5, 0.1, 0.25], [-1.05, 0.1, 0.25], [-0.5, 0.1, 0.25]] },
      { bone: 'rightUpperArm', times: [0, 0.24, 0.48], rotations: [[-1.05, -0.1, -0.25], [-0.5, -0.1, -0.25], [-1.05, -0.1, -0.25]] },
    ]),

    jump: makeClip('jump', 0.42, [
      { bone: 'pelvis', times: [0, 0.42], positions: [[0, 1.04, 0], [0, 1.04, 0]], rotations: [stance.pelvisRot, stance.pelvisRot] },
      { bone: 'leftThigh', times: [0, 0.42], rotations: [[-0.95, 0, 0.14], [-0.95, 0, 0.14]] },
      { bone: 'leftShin', times: [0, 0.42], rotations: [[1.35, 0, 0], [1.35, 0, 0]] },
      { bone: 'rightThigh', times: [0, 0.42], rotations: [[-0.35, 0, -0.14], [-0.35, 0, -0.14]] },
      { bone: 'leftUpperArm', times: [0, 0.42], rotations: [[-1.45, 0.2, 0.55], [-1.45, 0.2, 0.55]] },
      { bone: 'rightUpperArm', times: [0, 0.42], rotations: [[-1.45, -0.2, -0.55], [-1.45, -0.2, -0.55]] },
    ]),

    fly: makeClip('fly', 1.4, [
      { bone: 'pelvis', times: [0, 0.7, 1.4], positions: [[0, 1.06, 0], [0, 1.13, 0], [0, 1.06, 0]], rotations: [[0.14, -0.22, 0], [0.16, -0.18, 0], [0.14, -0.22, 0]] },
      { bone: 'spine', times: [0, 0.7, 1.4], rotations: [[-0.08, 0.1, 0], [-0.04, 0.1, 0], [-0.08, 0.1, 0]] },
      { bone: 'head', times: [0, 1.4], rotations: [[-0.12, 0.16, 0], [-0.12, 0.16, 0]] },
      { bone: 'leftUpperArm', times: [0, 0.7, 1.4], rotations: [[-0.35, 0.2, 0.42], [-0.45, 0.2, 0.5], [-0.35, 0.2, 0.42]] },
      { bone: 'leftForearm', times: [0, 1.4], rotations: [[-0.68, 0, -0.15], [-0.68, 0, -0.15]] },
      { bone: 'rightUpperArm', times: [0, 0.7, 1.4], rotations: [[-0.45, -0.2, -0.44], [-0.55, -0.2, -0.52], [-0.45, -0.2, -0.44]] },
      { bone: 'rightForearm', times: [0, 1.4], rotations: [[-0.75, 0, 0.15], [-0.75, 0, 0.15]] },
      { bone: 'leftThigh', times: [0, 0.7, 1.4], rotations: [[0.12, 0.08, 0.12], [0.18, 0.08, 0.14], [0.12, 0.08, 0.12]] },
      { bone: 'leftShin', times: [0, 1.4], rotations: [[0.22, 0, 0], [0.22, 0, 0]] },
      { bone: 'rightThigh', times: [0, 0.7, 1.4], rotations: [[-0.24, -0.06, -0.12], [-0.18, -0.06, -0.14], [-0.24, -0.06, -0.12]] },
      { bone: 'rightShin', times: [0, 1.4], rotations: [[0.52, 0, 0], [0.52, 0, 0]] },
    ]),

    block: makeClip('block', 0.35, [
      { bone: 'pelvis', times: [0, 0.35], positions: [[0, 0.94, 0], [0, 0.94, 0]], rotations: [[0, -0.2, 0], [0, -0.2, 0]] },
      { bone: 'spine', times: [0, 0.35], rotations: [[0.2, 0, 0], [0.2, 0, 0]] },
      { bone: 'leftUpperArm', times: [0, 0.35], rotations: [[-1.35, -0.55, 0.25], [-1.35, -0.55, 0.25]] },
      { bone: 'leftForearm', times: [0, 0.35], rotations: [[-1.65, 0, -0.4], [-1.65, 0, -0.4]] },
      { bone: 'rightUpperArm', times: [0, 0.35], rotations: [[-1.35, 0.55, -0.25], [-1.35, 0.55, -0.25]] },
      { bone: 'rightForearm', times: [0, 0.35], rotations: [[-1.65, 0, 0.4], [-1.65, 0, 0.4]] },
    ]),

    dodge: makeClip('dodge', 0.3, [
      { bone: 'pelvis', times: [0, 0.15, 0.3], positions: [[0, 0.96, 0], [0, 0.78, 0], [0, 1.0, 0]] },
      { bone: 'spine', times: [0, 0.15, 0.3], rotations: [[0.35, 0, 0], [0.92, 0.5, 0], [0.12, 0, 0]] },
      { bone: 'leftThigh', times: [0, 0.15, 0.3], rotations: [[-0.6, 0, 0], [-1.05, 0, 0], stance.leftThigh] },
      { bone: 'rightThigh', times: [0, 0.15, 0.3], rotations: [[0.3, 0, 0], [0.7, 0, 0], stance.rightThigh] },
    ]),

    light_1: makeClip('light_1', 0.31, [
      { bone: 'pelvis', times: [0, 0.09, 0.18, 0.31], rotations: [stance.pelvisRot, [0, 0.35, 0], [0, 0.2, 0], stance.pelvisRot] },
      { bone: 'spine', times: [0, 0.09, 0.18, 0.31], rotations: [[0.1, -0.45, 0], [0.2, 0.65, 0], [0.14, 0.45, 0], stance.spine] },
      { bone: 'rightUpperArm', times: [0, 0.09, 0.18, 0.31], rotations: [[-0.25, -0.35, -0.3], [-1.58, 0.12, -0.04], [-1.4, 0.12, -0.1], stance.rightUpperArm] },
      { bone: 'rightForearm', times: [0, 0.09, 0.31], rotations: [[-1.5, 0, 0], [-0.05, 0, 0], stance.rightForearm] },
    ]),

    light_2: makeClip('light_2', 0.35, [
      { bone: 'pelvis', times: [0, 0.11, 0.21, 0.35], rotations: [stance.pelvisRot, [0, -0.6, 0], [0, -0.45, 0], stance.pelvisRot] },
      { bone: 'spine', times: [0, 0.11, 0.21, 0.35], rotations: [[0.12, 0.45, 0], [0.24, -0.7, 0], [0.18, -0.5, 0], stance.spine] },
      { bone: 'leftUpperArm', times: [0, 0.11, 0.21, 0.35], rotations: [[-0.35, 0.35, 0.35], [-1.58, -0.12, 0.05], [-1.4, -0.12, 0.1], stance.leftUpperArm] },
      { bone: 'leftForearm', times: [0, 0.11, 0.35], rotations: [[-1.5, 0, 0], [-0.05, 0, 0], stance.leftForearm] },
    ]),

    light_3: makeClip('light_3', 0.48, [
      { bone: 'pelvis', times: [0, 0.15, 0.32, 0.48], rotations: [stance.pelvisRot, [-0.22, -Math.PI * 0.9, -0.15], [-0.14, -Math.PI * 1.95, 0], stance.pelvisRot] },
      { bone: 'rightThigh', times: [0, 0.15, 0.32, 0.48], rotations: [[0.2, 0, 0], [-1.55, 0, -0.55], [-1.15, 0, -0.2], stance.rightThigh] },
      { bone: 'rightShin', times: [0, 0.15, 0.32, 0.48], rotations: [[0.35, 0, 0], [0.04, 0, 0], [0.25, 0, 0], stance.rightShin] },
    ]),

    heavy: makeClip('heavy', 0.6, [
      { bone: 'pelvis', times: [0, 0.18, 0.34, 0.6], positions: [[0, 0.88, 0], [0, 1.14, 0], [0, 1.06, 0], [0, 1.0, 0]] },
      { bone: 'spine', times: [0, 0.18, 0.34, 0.6], rotations: [[0.35, -0.55, 0], [-0.25, 0.48, 0], [-0.1, 0.35, 0], stance.spine] },
      { bone: 'rightUpperArm', times: [0, 0.18, 0.34, 0.6], rotations: [[0.45, -0.25, -0.55], [-2.65, 0.25, -0.08], [-2.2, 0.25, -0.2], stance.rightUpperArm] },
      { bone: 'rightForearm', times: [0, 0.18, 0.6], rotations: [[-1.4, 0, 0], [-0.12, 0, 0], stance.rightForearm] },
    ]),

    combo_finisher: makeClip('combo_finisher', 0.59, [
      { bone: 'spine', times: [0, 0.16, 0.32, 0.59], rotations: [[-0.22, -0.75, 0], [0.44, 0.8, 0], [0.32, 0.55, 0], stance.spine] },
      { bone: 'rightUpperArm', times: [0, 0.16, 0.32, 0.59], rotations: [[-2.65, -0.45, -0.45], [-0.95, 0.35, -0.15], [-1.1, 0.2, -0.25], stance.rightUpperArm] },
      { bone: 'leftUpperArm', times: [0, 0.16, 0.32, 0.59], rotations: [[-2.35, 0.45, 0.45], [-0.95, -0.35, 0.15], [-1.1, -0.2, 0.25], stance.leftUpperArm] },
    ]),

    air_kick: makeClip('air_kick', 0.46, [
      { bone: 'spine', times: [0, 0.14, 0.46], rotations: [[-0.25, 0, 0], [-0.46, 0.25, 0], stance.spine] },
      { bone: 'rightThigh', times: [0, 0.14, 0.34, 0.46], rotations: [[-0.85, 0, 0], [-1.62, 0, 0], [-1.4, 0, 0], stance.rightThigh] },
      { bone: 'rightShin', times: [0, 0.14, 0.46], rotations: [[1.25, 0, 0], [0.06, 0, 0], stance.rightShin] },
    ]),

    special: makeClip('special', 0.6, [
      { bone: 'pelvis', times: [0, 0.16, 0.36, 0.6], rotations: [stance.pelvisRot, [0, 0.05, 0], [0, 0, 0], stance.pelvisRot] },
      { bone: 'spine', times: [0, 0.16, 0.36, 0.6], rotations: [[-0.18, 0, 0], [0.24, 0, 0], [0.18, 0, 0], stance.spine] },
      { bone: 'leftUpperArm', times: [0, 0.16, 0.36, 0.6], rotations: [[-0.5, 0.6, 0.7], [-1.56, -0.15, 0.1], [-1.45, -0.15, 0.15], stance.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.16, 0.36, 0.6], rotations: [[-0.5, -0.6, -0.7], [-1.56, 0.15, -0.1], [-1.45, 0.15, -0.15], stance.rightUpperArm] },
      { bone: 'leftForearm', times: [0, 0.16, 0.6], rotations: [[-1.2, 0, 0], [-0.06, 0, 0], stance.leftForearm] },
      { bone: 'rightForearm', times: [0, 0.16, 0.6], rotations: [[-1.2, 0, 0], [-0.06, 0, 0], stance.rightForearm] },
    ]),

    ultimate: makeClip('ultimate', 1.02, [
      { bone: 'pelvis', times: [0, 0.25, 0.6, 1.02], positions: [[0, 0.94, 0], [0, 1.42, 0], [0, 1.2, 0], [0, 1.0, 0]], rotations: [stance.pelvisRot, [0, 0, 0], [0, 0, 0], stance.pelvisRot] },
      { bone: 'spine', times: [0, 0.25, 0.55, 1.02], rotations: [[-0.3, 0, 0], [-0.42, 0, 0], [0.38, 0, 0], stance.spine] },
      { bone: 'leftUpperArm', times: [0, 0.25, 0.55, 1.02], rotations: [[-2.6, 0, 0.85], [-2.85, 0, 0.6], [-1.56, 0, 0.08], stance.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.25, 0.55, 1.02], rotations: [[-2.6, 0, -0.85], [-2.85, 0, -0.6], [-1.56, 0, -0.08], stance.rightUpperArm] },
      { bone: 'leftForearm', times: [0, 0.55, 1.02], rotations: [[-0.4, 0, 0], [-0.05, 0, 0], stance.leftForearm] },
      { bone: 'rightForearm', times: [0, 0.55, 1.02], rotations: [[-0.4, 0, 0], [-0.05, 0, 0], stance.rightForearm] },
    ]),

    hitstun: makeClip('hitstun', 0.35, [
      { bone: 'spine', times: [0, 0.14, 0.35], rotations: [[-0.48, 0.25, 0], [-0.35, 0.1, 0], stance.spine] },
      { bone: 'head', times: [0, 0.14, 0.35], rotations: [[-0.42, 0, 0], [-0.2, 0, 0], stance.head] },
    ]),

    stunned: makeClip('stunned', 0.72, [
      { bone: 'pelvis', times: [0, 0.36, 0.72], positions: [[0, 0.94, 0], [0, 0.91, 0], [0, 0.94, 0]], rotations: [[0.08, -0.15, 0.06], [0.08, 0.15, -0.06], [0.08, -0.15, 0.06]] },
      { bone: 'spine', times: [0, 0.36, 0.72], rotations: [[0.28, -0.12, 0], [0.34, 0.12, 0], [0.28, -0.12, 0]] },
      { bone: 'leftUpperArm', times: [0, 0.36, 0.72], rotations: [[-0.55, 0.65, 0.12], [-0.65, 0.75, 0.15], [-0.55, 0.65, 0.12]] },
      { bone: 'rightUpperArm', times: [0, 0.36, 0.72], rotations: [[-0.55, -0.65, -0.12], [-0.65, -0.75, -0.15], [-0.55, -0.65, -0.12]] },
    ]),

    groggy: makeClip('groggy', 1.15, [
      { bone: 'pelvis', times: [0, 0.58, 1.15], positions: [[0, 0.58, 0], [0, 0.54, 0], [0, 0.58, 0]], rotations: [[0.22, -0.12, 0.08], [0.25, 0.12, -0.08], [0.22, -0.12, 0.08]] },
      { bone: 'spine', times: [0, 0.58, 1.15], rotations: [[0.62, -0.14, 0], [0.68, 0.14, 0], [0.62, -0.14, 0]] },
      { bone: 'head', times: [0, 0.58, 1.15], rotations: [[0.45, -0.2, 0], [0.5, 0.2, 0], [0.45, -0.2, 0]] },
      { bone: 'leftThigh', times: [0, 1.15], rotations: [[-1.35, 0.15, 0.2], [-1.35, 0.15, 0.2]] },
      { bone: 'leftShin', times: [0, 1.15], rotations: [[1.65, 0, 0], [1.65, 0, 0]] },
      { bone: 'rightThigh', times: [0, 1.15], rotations: [[0.18, -0.15, -0.2], [0.18, -0.15, -0.2]] },
      { bone: 'rightShin', times: [0, 1.15], rotations: [[1.45, 0, 0], [1.45, 0, 0]] },
      { bone: 'leftUpperArm', times: [0, 1.15], rotations: [[-0.25, 0, 0.35], [-0.25, 0, 0.35]] },
      { bone: 'rightUpperArm', times: [0, 1.15], rotations: [[-0.25, 0, -0.35], [-0.25, 0, -0.35]] },
    ]),

    finisher: makeClip('finisher', 1.45, [
      { bone: 'pelvis', times: [0, 0.32, 0.72, 1.12, 1.45], positions: [[0, 0.9, 0], [0, 1.48, 0], [0, 1.12, 0], [0, 0.96, 0], [0, 1.0, 0]], rotations: [[0, -0.3, 0], [-0.25, 0.45, 0], [0.15, -0.55, 0], [0, 0.2, 0], stance.pelvisRot] },
      { bone: 'spine', times: [0, 0.32, 0.72, 1.12, 1.45], rotations: [[0.35, -0.45, 0], [-0.45, 0.2, 0], [0.58, 0.75, 0], [0.35, 0, 0], stance.spine] },
      { bone: 'leftUpperArm', times: [0, 0.32, 0.72, 1.12, 1.45], rotations: [[-2.4, 0.2, 0.5], [-2.9, 0, 0.9], [-1.35, -0.4, 0.12], [-1.45, 0, 0.2], stance.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.32, 0.72, 1.12, 1.45], rotations: [[-2.6, -0.2, -0.5], [-3.0, 0, -0.9], [-1.45, 0.4, -0.12], [-1.55, 0, -0.2], stance.rightUpperArm] },
      { bone: 'rightForearm', times: [0, 0.72, 1.45], rotations: [[-1.3, 0, 0], [-0.06, 0, 0], stance.rightForearm] },
      { bone: 'leftForearm', times: [0, 0.72, 1.45], rotations: [[-1.3, 0, 0], [-0.06, 0, 0], stance.leftForearm] },
    ]),

    knockdown: makeClip('knockdown', 0.85, [
      { bone: 'pelvis', times: [0, 0.28, 0.65, 0.85], positions: [[0, 0.96, 0], [0, 0.3, 0], [0, 0.22, 0], [0, 0.22, 0]], rotations: [[-0.5, 0, 0], [-1.48, 0, 0], [-1.54, 0, 0], [-1.54, 0, 0]] },
      { bone: 'leftUpperArm', times: [0, 0.3, 0.85], rotations: [[-1.2, 0, 0.8], [-0.4, 0, 1.15], [-0.4, 0, 1.15]] },
      { bone: 'rightUpperArm', times: [0, 0.3, 0.85], rotations: [[-1.2, 0, -0.8], [-0.4, 0, -1.15], [-0.4, 0, -1.15]] },
    ]),

    victory: makeClip('victory', 1.4, [
      { bone: 'pelvis', times: [0, 0.7, 1.4], positions: [[0, 1.0, 0], [0, 1.04, 0], [0, 1.0, 0]], rotations: [[0, 0.15, 0], [0, 0.15, 0], [0, 0.15, 0]] },
      { bone: 'spine', times: [0, 1.4], rotations: [[-0.08, 0, 0], [-0.08, 0, 0]] },
      { bone: 'rightUpperArm', times: [0, 0.5, 1.4], rotations: [[-1.2, 0, -0.3], [-2.85, 0, -0.25], [-2.75, 0, -0.25]] },
      { bone: 'rightForearm', times: [0, 0.5, 1.4], rotations: [[-0.5, 0, 0], [-0.08, 0, 0], [-0.08, 0, 0]] },
    ]),
  };
}

function buildStyleClipMap(): Record<WeaponStyle, Record<ClipKey, THREE.AnimationClip>> {
  const base = buildBaseClips();
  const s = DEFAULT_STANCE;

  const repulsorClips: Record<ClipKey, THREE.AnimationClip> = {
    ...base,
    ultimate: makeClip('ultimate_iron', 1.02, [
      { bone: 'pelvis', times: [0, 0.25, 0.65, 1.02], positions: [[0, 1.0, 0], [0, 1.48, 0], [0, 1.25, 0], [0, 1.0, 0]], rotations: [[0, 0, 0], [-0.15, 0, 0], [0, 0, 0], s.pelvisRot] },
      { bone: 'spine', times: [0, 0.25, 0.6, 1.02], rotations: [[0.2, 0, 0], [-0.28, 0, 0], [0.08, 0, 0], s.spine] },
      { bone: 'leftUpperArm', times: [0, 0.25, 0.6, 1.02], rotations: [[-0.4, 0, 0.4], [-1.5, 0.5, 1.1], [-1.56, 0.2, 0.45], s.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.25, 0.6, 1.02], rotations: [[-0.4, 0, -0.4], [-1.5, -0.5, -1.1], [-1.56, -0.2, -0.45], s.rightUpperArm] },
    ]),
  };

  const hammerClips: Record<ClipKey, THREE.AnimationClip> = {
    ...base,
    idle: makeClip('idle_hammer', 1.4, [
      { bone: 'pelvis', times: [0, 0.7, 1.4], positions: [[0, 0.99, 0], [0, 1.025, 0], [0, 0.99, 0]], rotations: [[0, -0.32, 0], [0, -0.28, 0], [0, -0.32, 0]] },
      { bone: 'spine', times: [0, 0.7, 1.4], rotations: [[0.08, 0.12, 0], [0.12, 0.12, 0], [0.08, 0.12, 0]] },
      { bone: 'rightUpperArm', times: [0, 0.7, 1.4], rotations: [[-0.55, -0.15, -0.58], [-0.62, -0.15, -0.62], [-0.55, -0.15, -0.58]] },
      { bone: 'rightForearm', times: [0, 1.4], rotations: [[-1.72, 0, 0.35], [-1.72, 0, 0.35]] },
      { bone: 'leftUpperArm', times: [0, 0.7, 1.4], rotations: [[-0.78, 0.25, 0.38], [-0.86, 0.25, 0.42], [-0.78, 0.25, 0.38]] },
      { bone: 'leftThigh', times: [0, 1.4], rotations: [[-0.38, 0.22, 0.16], [-0.38, 0.22, 0.16]] },
      { bone: 'rightThigh', times: [0, 1.4], rotations: [[0.38, -0.2, -0.16], [0.38, -0.2, -0.16]] },
    ]),
    heavy: makeClip('heavy_hammer', 0.6, [
      { bone: 'pelvis', times: [0, 0.18, 0.36, 0.6], positions: [[0, 0.92, 0], [0, 1.15, 0], [0, 0.95, 0], [0, 1.0, 0]] },
      { bone: 'spine', times: [0, 0.18, 0.36, 0.6], rotations: [[-0.35, -0.3, 0], [-0.45, 0, 0], [0.52, 0.25, 0], s.spine] },
      { bone: 'rightUpperArm', times: [0, 0.18, 0.36, 0.6], rotations: [[-2.75, 0, -0.25], [-2.9, 0, -0.1], [-0.65, 0.2, -0.1], s.rightUpperArm] },
      { bone: 'leftUpperArm', times: [0, 0.18, 0.36, 0.6], rotations: [[-2.55, 0, 0.3], [-2.75, 0, 0.15], [-0.65, -0.2, 0.1], s.leftUpperArm] },
    ]),
    special: makeClip('special_hammer', 0.6, [
      { bone: 'pelvis', times: [0, 0.2, 0.42, 0.6], positions: [[0, 0.98, 0], [0, 1.24, 0], [0, 0.86, 0], [0, 1.0, 0]] },
      { bone: 'spine', times: [0, 0.2, 0.42, 0.6], rotations: [[-0.4, 0, 0], [0.58, 0.25, 0], [0.42, 0, 0], s.spine] },
      { bone: 'rightUpperArm', times: [0, 0.2, 0.42, 0.6], rotations: [[-2.95, 0, -0.15], [-0.65, 0.25, -0.15], [-0.9, 0.1, -0.2], s.rightUpperArm] },
      { bone: 'leftUpperArm', times: [0, 0.2, 0.42, 0.6], rotations: [[-2.85, 0, 0.15], [-0.65, -0.25, 0.15], [-0.9, -0.1, 0.2], s.leftUpperArm] },
    ]),
    ultimate: makeClip('ultimate_hammer', 1.02, [
      { bone: 'pelvis', times: [0, 0.28, 0.56, 1.02], positions: [[0, 0.9, 0], [0, 1.85, 0], [0, 0.88, 0], [0, 1.0, 0]] },
      { bone: 'spine', times: [0, 0.28, 0.56, 1.02], rotations: [[-0.45, 0, 0], [0.65, 0, 0], [0.45, 0, 0], s.spine] },
      { bone: 'rightUpperArm', times: [0, 0.28, 0.56, 1.02], rotations: [[-3.05, 0, -0.1], [-0.55, 0.2, -0.08], [-0.8, 0, -0.2], s.rightUpperArm] },
      { bone: 'leftUpperArm', times: [0, 0.28, 0.56, 1.02], rotations: [[-2.95, 0, 0.1], [-0.55, -0.2, 0.08], [-0.8, 0, 0.2], s.leftUpperArm] },
    ]),
  };

  const shieldClips: Record<ClipKey, THREE.AnimationClip> = {
    ...base,
    idle: makeClip('idle_shield', 1.3, [
      { bone: 'pelvis', times: [0, 0.65, 1.3], positions: [[0, 0.99, 0], [0, 1.03, 0], [0, 0.99, 0]], rotations: [[0, -0.48, 0], [0, -0.44, 0], [0, -0.48, 0]] },
      { bone: 'leftUpperArm', times: [0, 0.65, 1.3], rotations: [[-1.18, -0.42, 0.18], [-1.25, -0.42, 0.22], [-1.18, -0.42, 0.18]] },
      { bone: 'leftForearm', times: [0, 1.3], rotations: [[-1.55, 0, -0.25], [-1.55, 0, -0.25]] },
      { bone: 'rightUpperArm', times: [0, 0.65, 1.3], rotations: [[-0.85, -0.2, -0.35], [-0.92, -0.2, -0.35], [-0.85, -0.2, -0.35]] },
      { bone: 'rightForearm', times: [0, 1.3], rotations: [[-1.65, 0, 0.22], [-1.65, 0, 0.22]] },
      { bone: 'leftThigh', times: [0, 1.3], rotations: [s.leftThigh, s.leftThigh] },
      { bone: 'rightThigh', times: [0, 1.3], rotations: [s.rightThigh, s.rightThigh] },
    ]),
    light_2: makeClip('light_2_shield', 0.35, [
      { bone: 'pelvis', times: [0, 0.12, 0.24, 0.35], rotations: [s.pelvisRot, [0, -0.78, 0], [0, -0.5, 0], s.pelvisRot] },
      { bone: 'spine', times: [0, 0.12, 0.24, 0.35], rotations: [[0.14, 0.4, 0], [0.28, -0.82, 0], [0.16, -0.5, 0], s.spine] },
      { bone: 'leftUpperArm', times: [0, 0.12, 0.24, 0.35], rotations: [[-1.0, 0.5, 0.5], [-1.52, -0.45, 0.12], [-1.3, -0.3, 0.2], s.leftUpperArm] },
      { bone: 'leftForearm', times: [0, 0.12, 0.35], rotations: [[-1.4, 0, -0.2], [-0.25, 0, -0.15], s.leftForearm] },
    ]),
    special: makeClip('special_shield', 0.6, [
      { bone: 'pelvis', times: [0, 0.16, 0.36, 0.6], rotations: [s.pelvisRot, [0, 0.7, 0], [0, -0.85, 0], s.pelvisRot] },
      { bone: 'spine', times: [0, 0.16, 0.36, 0.6], rotations: [[0.1, 0.5, 0], [0.2, -0.8, 0], [0.15, -0.55, 0], s.spine] },
      { bone: 'leftUpperArm', times: [0, 0.16, 0.36, 0.6], rotations: [[-0.45, 0.8, 1.15], [-1.55, -0.1, 0.1], [-1.4, -0.1, 0.2], s.leftUpperArm] },
      { bone: 'leftForearm', times: [0, 0.16, 0.6], rotations: [[-1.1, 0, 0], [-0.08, 0, 0], s.leftForearm] },
    ]),
  };

  const mysticClips: Record<ClipKey, THREE.AnimationClip> = {
    ...base,
    idle: makeClip('idle_mystic', 1.45, [
      { bone: 'pelvis', times: [0, 0.72, 1.45], positions: [[0, 1.07, 0], [0, 1.15, 0], [0, 1.07, 0]], rotations: [[0, -0.28, 0], [0, -0.22, 0], [0, -0.28, 0]] },
      { bone: 'spine', times: [0, 0.72, 1.45], rotations: [[-0.04, 0.12, 0], [0.02, 0.12, 0], [-0.04, 0.12, 0]] },
      { bone: 'leftUpperArm', times: [0, 0.72, 1.45], rotations: [[-0.65, 0.45, 0.58], [-0.82, 0.45, 0.68], [-0.65, 0.45, 0.58]] },
      { bone: 'rightUpperArm', times: [0, 0.72, 1.45], rotations: [[-0.65, -0.45, -0.58], [-0.82, -0.45, -0.68], [-0.65, -0.45, -0.58]] },
      { bone: 'leftForearm', times: [0, 1.45], rotations: [[-0.95, 0, -0.25], [-0.95, 0, -0.25]] },
      { bone: 'rightForearm', times: [0, 1.45], rotations: [[-0.95, 0, 0.25], [-0.95, 0, 0.25]] },
    ]),
    ultimate: makeClip('ultimate_mystic', 1.02, [
      { bone: 'pelvis', times: [0, 0.3, 0.7, 1.02], positions: [[0, 1.04, 0], [0, 1.7, 0], [0, 1.38, 0], [0, 1.04, 0]] },
      { bone: 'spine', times: [0, 0.3, 0.65, 1.02], rotations: [[-0.45, 0, 0], [-0.25, 0, 0], [0.35, 0, 0], s.spine] },
      { bone: 'leftUpperArm', times: [0, 0.3, 0.65, 1.02], rotations: [[-2.2, 0, 1.15], [-1.56, -0.2, 0.35], [-1.56, 0, 0.1], s.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.3, 0.65, 1.02], rotations: [[-2.2, 0, -1.15], [-1.56, 0.2, -0.35], [-1.56, 0, -0.1], s.rightUpperArm] },
    ]),
  };

  const doomClips: Record<ClipKey, THREE.AnimationClip> = {
    ...base,
    idle: makeClip('idle_doom', 1.5, [
      { bone: 'pelvis', times: [0, 0.75, 1.5], positions: [[0, 1.01, 0], [0, 1.035, 0], [0, 1.01, 0]], rotations: [[0, -0.24, 0], [0, -0.2, 0], [0, -0.24, 0]] },
      { bone: 'spine', times: [0, 0.75, 1.5], rotations: [[0.04, 0.1, 0], [0.08, 0.1, 0], [0.04, 0.1, 0]] },
      { bone: 'leftUpperArm', times: [0, 0.75, 1.5], rotations: [[-0.55, 0.25, 0.42], [-0.62, 0.25, 0.46], [-0.55, 0.25, 0.42]] },
      { bone: 'rightUpperArm', times: [0, 0.75, 1.5], rotations: [[-0.95, -0.15, -0.32], [-1.05, -0.15, -0.35], [-0.95, -0.15, -0.32]] },
      { bone: 'rightForearm', times: [0, 1.5], rotations: [[-1.25, 0, 0.15], [-1.25, 0, 0.15]] },
    ]),
    victory: makeClip('victory_doom', 1.4, [
      { bone: 'pelvis', times: [0, 0.7, 1.4], positions: [[0, 1.01, 0], [0, 1.03, 0], [0, 1.01, 0]], rotations: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] },
      { bone: 'leftUpperArm', times: [0, 0.45, 1.4], rotations: [[-0.3, 0, 0.4], [-1.25, 0.35, 0.35], [-1.25, 0.35, 0.35]] },
      { bone: 'rightUpperArm', times: [0, 0.45, 1.4], rotations: [[-0.5, 0, -0.4], [-1.75, -0.2, -0.35], [-1.75, -0.2, -0.35]] },
    ]),
  };

  const clawClips: Record<ClipKey, THREE.AnimationClip> = {
    ...base,
    entrance: makeClip('entrance_claws', 1.15, [
      { bone: 'pelvis', times: [0, 0.4, 0.8, 1.15], positions: [[0, 0.84, 0], [0, 0.86, 0], [0, 1.0, 0], [0, 1.0, 0]], rotations: [[0.14, -0.3, 0], [0.1, -0.2, 0], s.pelvisRot, s.pelvisRot] },
      { bone: 'spine', times: [0, 0.45, 0.85, 1.15], rotations: [[0.42, 0, 0], [-0.18, 0, 0], s.spine, s.spine] },
      { bone: 'leftUpperArm', times: [0, 0.4, 0.85, 1.15], rotations: [[-1.1, 0.55, 0.4], [-0.4, 0.3, 0.95], s.leftUpperArm, s.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.4, 0.85, 1.15], rotations: [[-1.1, -0.55, -0.4], [-0.4, -0.3, -0.95], s.rightUpperArm, s.rightUpperArm] },
    ]),
    idle: makeClip('idle_claws', 1.25, [
      { bone: 'pelvis', times: [0, 0.62, 1.25], positions: [[0, 0.93, 0], [0, 0.96, 0], [0, 0.93, 0]], rotations: [[0.06, -0.44, 0], [0.06, -0.38, 0], [0.06, -0.44, 0]] },
      { bone: 'spine', times: [0, 0.62, 1.25], rotations: [[0.24, 0.16, 0], [0.28, 0.16, 0], [0.24, 0.16, 0]] },
      { bone: 'leftUpperArm', times: [0, 0.62, 1.25], rotations: [[-0.95, 0.25, 0.42], [-1.05, 0.25, 0.48], [-0.95, 0.25, 0.42]] },
      { bone: 'rightUpperArm', times: [0, 0.62, 1.25], rotations: [[-0.85, -0.25, -0.42], [-0.95, -0.25, -0.48], [-0.85, -0.25, -0.42]] },
      { bone: 'leftThigh', times: [0, 1.25], rotations: [[-0.46, 0.22, 0.15], [-0.46, 0.22, 0.15]] },
      { bone: 'leftShin', times: [0, 1.25], rotations: [[0.58, 0, 0], [0.58, 0, 0]] },
    ]),
    special: makeClip('special_claws', 0.6, [
      { bone: 'spine', times: [0, 0.16, 0.36, 0.6], rotations: [[0.35, -0.5, 0], [0.32, 0.6, 0], [0.2, 0.3, 0], s.spine] },
      { bone: 'leftUpperArm', times: [0, 0.16, 0.36, 0.6], rotations: [[-0.6, 0.5, 0.85], [-1.62, -0.45, 0.1], [-1.35, -0.2, 0.2], s.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.16, 0.36, 0.6], rotations: [[-0.6, -0.5, -0.85], [-1.62, 0.45, -0.1], [-1.35, 0.2, -0.2], s.rightUpperArm] },
    ]),
  };

  const dualBladeClips: Record<ClipKey, THREE.AnimationClip> = {
    ...base,
    entrance: makeClip('entrance_blades', 1.15, [
      { bone: 'pelvis', times: [0, 0.35, 0.78, 1.15], positions: [[0, 0.85, 0], [0, 1.15, 0], [0, 1.0, 0], [0, 1.0, 0]], rotations: [[0, 0, 0], [0, Math.PI, 0], [0, Math.PI * 2 - 0.35, 0], s.pelvisRot] },
      { bone: 'leftUpperArm', times: [0, 0.45, 1.15], rotations: [[-0.8, 0.4, 0.9], [-1.1, 0.3, 0.4], s.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.45, 1.15], rotations: [[-0.8, -0.4, -0.9], [-1.1, -0.3, -0.4], s.rightUpperArm] },
    ]),
    light_1: makeClip('light_1_blades', 0.31, [
      { bone: 'spine', times: [0, 0.09, 0.18, 0.31], rotations: [[0.14, -0.55, 0], [0.24, 0.75, 0], [0.16, 0.45, 0], s.spine] },
      { bone: 'rightUpperArm', times: [0, 0.09, 0.18, 0.31], rotations: [[-0.35, -0.55, -0.65], [-1.52, 0.45, -0.1], [-1.25, 0.2, -0.15], s.rightUpperArm] },
    ]),
  };

  const heavyFistClips: Record<ClipKey, THREE.AnimationClip> = {
    ...base,
    entrance: makeClip('entrance_fist', 1.15, [
      { bone: 'pelvis', times: [0, 0.32, 0.68, 1.15], positions: [[0, 0.78, 0], [0, 0.78, 0], [0, 1.02, 0], [0, 1.02, 0]], rotations: [[0.2, -0.25, 0], [0.1, -0.2, 0], s.pelvisRot, s.pelvisRot] },
      { bone: 'spine', times: [0, 0.35, 0.75, 1.15], rotations: [[0.45, 0, 0], [-0.26, 0, 0], s.spine, s.spine] },
      { bone: 'leftUpperArm', times: [0, 0.35, 0.75, 1.15], rotations: [[-1.5, 0.2, 0.45], [-2.55, 0.2, 0.75], s.leftUpperArm, s.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.35, 0.75, 1.15], rotations: [[-1.5, -0.2, -0.45], [-2.55, -0.2, -0.75], s.rightUpperArm, s.rightUpperArm] },
    ]),
    heavy: makeClip('heavy_fist', 0.6, [
      { bone: 'pelvis', times: [0, 0.18, 0.36, 0.6], positions: [[0, 0.88, 0], [0, 1.12, 0], [0, 0.92, 0], [0, 1.0, 0]] },
      { bone: 'spine', times: [0, 0.18, 0.36, 0.6], rotations: [[-0.35, 0, 0], [0.55, 0, 0], [0.35, 0, 0], s.spine] },
      { bone: 'leftUpperArm', times: [0, 0.18, 0.36, 0.6], rotations: [[-2.85, 0, 0.35], [-0.65, -0.25, 0.15], [-0.9, -0.1, 0.2], s.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.18, 0.36, 0.6], rotations: [[-2.85, 0, -0.35], [-0.65, 0.25, -0.15], [-0.9, 0.1, -0.2], s.rightUpperArm] },
    ]),
    ultimate: makeClip('ultimate_fist', 1.02, [
      { bone: 'pelvis', times: [0, 0.28, 0.56, 1.02], positions: [[0, 0.9, 0], [0, 1.75, 0], [0, 0.85, 0], [0, 1.0, 0]] },
      { bone: 'spine', times: [0, 0.28, 0.56, 1.02], rotations: [[-0.4, 0, 0], [0.65, 0, 0], [0.4, 0, 0], s.spine] },
      { bone: 'leftUpperArm', times: [0, 0.28, 0.56, 1.02], rotations: [[-2.95, 0, 0.35], [-0.55, -0.2, 0.15], [-0.85, 0, 0.25], s.leftUpperArm] },
      { bone: 'rightUpperArm', times: [0, 0.28, 0.56, 1.02], rotations: [[-2.95, 0, -0.35], [-0.55, 0.2, -0.15], [-0.85, 0, -0.25], s.rightUpperArm] },
    ]),
  };

  return {
    repulsors: repulsorClips,
    hammer: hammerClips,
    shield: shieldClips,
    chaos_orbs: mysticClips,
    cosmic_staff: doomClips,
    claws: clawClips,
    dual_blades: dualBladeClips,
    heavy_fist: heavyFistClips,
  };
}

const STYLE_CLIPS = buildStyleClipMap();
const SHARED_SKINNED_BODY_GEO = buildSkinnedBodyGeometry();
const SHARED_SKINNED_CAPE_GEO = buildSkinnedCapeGeometry();
const TRAIL_SEGMENTS = 10;

export class FighterRig {
  public readonly spec: FighterSpec;
  public readonly skin: AnimeSkinVariant;
  public readonly rootGroup: THREE.Group;
  public readonly rigGroup: THREE.Group;
  public readonly bones: BoneMap;
  public readonly skeleton: THREE.Skeleton;
  public readonly mixer: THREE.AnimationMixer;
  public readonly contactShadow: THREE.Mesh;
  public readonly blockDome: THREE.Mesh;
  public readonly weaponPivot: THREE.Group;

  private readonly actions: Record<ClipKey, THREE.AnimationAction>;
  private activeClip: ClipKey = 'idle';
  private activeAttackBone: 'rightHand' | 'leftHand' | 'rightFoot' | 'chest' | 'weapon' = 'rightHand';
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly flashMeshes: THREE.MeshStandardMaterial[] = [];

  private capeSkeleton: THREE.Skeleton | null = null;
  private capeBones: THREE.Bone[] = [];
  private capeTime = Math.random() * 10;

  // Dynamic character signature elements
  private wingFlaps: THREE.Mesh[] = [];
  private chaosRings: THREE.Mesh[] = [];
  private handGlowProps: THREE.Object3D[] = [];
  private armShieldMesh: THREE.Mesh | null = null;
  private shieldReturnTimer = 0;

  // Per-hero Flight Aura / Thruster VFX
  private readonly flightFxGroup: THREE.Group;
  private flightSpinners: THREE.Object3D[] = [];
  private flightBurners: THREE.Mesh[] = [];

  // Battle Damage, Restraints & Held Ground Weapon Pickups
  private readonly damageVisuals: THREE.Object3D[] = [];
  private readonly zoneDamageSeen = new Set<string>();
  private readonly restraintGroup: THREE.Group;
  private readonly restraintRings: THREE.Mesh[] = [];
  private readonly heldPickupGroup: THREE.Group;
  private activeRestraint: 'web' | 'symbiote' | 'hex' | 'electric' | 'gravity' | null = null;
  private shieldVisualMesh: THREE.Object3D;

  private readonly ribbonMesh: THREE.Mesh;
  private readonly ribbonPositions: Float32Array;
  private readonly ribbonHistory: THREE.Vector3[] = [];
  private ribbonSampled = false;

  private readonly ironArmorPieces: IronArmorPiece[] = [];
  private readonly auraController: AuraRigController;

  private flashTimer = 0;

  constructor(
    spec: FighterSpec,
    shadowSprite: THREE.CanvasTexture,
    skin: AnimeSkinVariant = 'classic',
  ) {
    this.spec = spec;
    this.skin = skin;
    this.rootGroup = new THREE.Group();
    this.rigGroup = new THREE.Group();
    this.rigGroup.scale.setScalar(spec.scale);
    this.rootGroup.add(this.rigGroup);

    // 1. 20-Bone Athletic Superhero Skeleton
    const root = new THREE.Bone();
    root.name = 'root';

    const pelvis = new THREE.Bone();
    pelvis.name = 'pelvis';
    pelvis.position.set(0, 1.0, 0);
    root.add(pelvis);

    const spine = new THREE.Bone();
    spine.name = 'spine';
    spine.position.set(0, 0.14, 0);
    pelvis.add(spine);

    const chest = new THREE.Bone();
    chest.name = 'chest';
    chest.position.set(0, 0.24, 0);
    spine.add(chest);

    const neck = new THREE.Bone();
    neck.name = 'neck';
    neck.position.set(0, 0.25, 0);
    chest.add(neck);

    const head = new THREE.Bone();
    head.name = 'head';
    head.position.set(0, 0.1, 0);
    neck.add(head);

    const leftShoulder = new THREE.Bone();
    leftShoulder.name = 'leftShoulder';
    leftShoulder.position.set(0.25, 0.19, 0);
    chest.add(leftShoulder);

    const leftUpperArm = new THREE.Bone();
    leftUpperArm.name = 'leftUpperArm';
    leftUpperArm.position.set(0.05, -0.02, 0);
    leftShoulder.add(leftUpperArm);

    const leftForearm = new THREE.Bone();
    leftForearm.name = 'leftForearm';
    leftForearm.position.set(0, -0.32, 0);
    leftUpperArm.add(leftForearm);

    const leftHand = new THREE.Bone();
    leftHand.name = 'leftHand';
    leftHand.position.set(0, -0.29, 0);
    leftForearm.add(leftHand);

    const rightShoulder = new THREE.Bone();
    rightShoulder.name = 'rightShoulder';
    rightShoulder.position.set(-0.25, 0.19, 0);
    chest.add(rightShoulder);

    const rightUpperArm = new THREE.Bone();
    rightUpperArm.name = 'rightUpperArm';
    rightUpperArm.position.set(-0.05, -0.02, 0);
    rightShoulder.add(rightUpperArm);

    const rightForearm = new THREE.Bone();
    rightForearm.name = 'rightForearm';
    rightForearm.position.set(0, -0.32, 0);
    rightUpperArm.add(rightForearm);

    const rightHand = new THREE.Bone();
    rightHand.name = 'rightHand';
    rightHand.position.set(0, -0.29, 0);
    rightForearm.add(rightHand);

    const leftThigh = new THREE.Bone();
    leftThigh.name = 'leftThigh';
    leftThigh.position.set(0.125, -0.03, 0);
    pelvis.add(leftThigh);

    const leftShin = new THREE.Bone();
    leftShin.name = 'leftShin';
    leftShin.position.set(0, -0.47, 0);
    leftThigh.add(leftShin);

    const leftFoot = new THREE.Bone();
    leftFoot.name = 'leftFoot';
    leftFoot.position.set(0, -0.46, 0.03);
    leftShin.add(leftFoot);

    const rightThigh = new THREE.Bone();
    rightThigh.name = 'rightThigh';
    rightThigh.position.set(-0.125, -0.03, 0);
    pelvis.add(rightThigh);

    const rightShin = new THREE.Bone();
    rightShin.name = 'rightShin';
    rightShin.position.set(0, -0.47, 0);
    rightThigh.add(rightShin);

    const rightFoot = new THREE.Bone();
    rightFoot.name = 'rightFoot';
    rightFoot.position.set(0, -0.46, 0.03);
    rightShin.add(rightFoot);

    this.rigGroup.add(root);
    this.bones = {
      root,
      pelvis,
      spine,
      chest,
      neck,
      head,
      leftShoulder,
      leftUpperArm,
      leftForearm,
      leftHand,
      rightShoulder,
      rightUpperArm,
      rightForearm,
      rightHand,
      leftThigh,
      leftShin,
      leftFoot,
      rightThigh,
      rightShin,
      rightFoot,
    };

    root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(Object.values(this.bones));

    // 2. Stylized Anime Cel Materials, Crisp Ink Outlines & Selectable Anime Skins
    const detailTex = getArmorDetailTextures();
    const charSkins = getCharacterSkinTextures();
    const palette = resolveAnimeSkinPalette(spec, skin);
    const isDarkHero =
      spec.id === 'black_panther' ||
      spec.id === 'black_widow' ||
      spec.id === 'venom' ||
      spec.id === 'thunderclad' ||
      spec.id === 'winter_soldier' ||
      spec.id === 'doctor_doomsday';

    const primaryNormalMap =
      spec.id === 'iron_vanguard'
        ? charSkins.ironSuitNormal
        : spec.id === 'thunderclad'
          ? charSkins.thorArmorNormal
          : spec.id === 'doctor_doomsday'
            ? charSkins.doomArmorNormal
            : spec.id === 'spider_man'
              ? charSkins.spideySuitNormal
              : spec.id === 'black_panther'
                ? charSkins.pantherSuitNormal
                : spec.id === 'thanos'
                  ? charSkins.thanosArmorNormal
                  : spec.id === 'venom'
                    ? charSkins.venomSuitNormal
                    : detailTex.armorNormalMap;

    const primaryRoughMap =
      spec.id === 'iron_vanguard'
        ? charSkins.ironSuitRough
        : spec.id === 'doctor_doomsday'
          ? charSkins.doomArmorRough
          : detailTex.armorRoughnessMap;

    const hasCustomPrimaryMap =
      spec.id === 'iron_vanguard' ||
      spec.id === 'thunderclad' ||
      spec.id === 'doctor_doomsday' ||
      spec.id === 'spider_man' ||
      spec.id === 'black_panther' ||
      spec.id === 'captain_marvel' ||
      spec.id === 'wolverine' ||
      spec.id === 'deadpool' ||
      spec.id === 'thanos' ||
      spec.id === 'venom' ||
      spec.id === 'doctor_strange' ||
      spec.id === 'black_widow' ||
      spec.id === 'vision' ||
      spec.id === 'star_lord' ||
      spec.id === 'loki' ||
      spec.id === 'magneto' ||
      spec.id === 'winter_soldier';

    const primaryMat = new THREE.MeshStandardMaterial({
      color: !hasCustomPrimaryMap ? palette.primary : '#ffffff',
      map:
        spec.id === 'iron_vanguard'
          ? charSkins.ironSuitMap
          : spec.id === 'thunderclad'
            ? charSkins.thorArmorMap
            : spec.id === 'doctor_doomsday'
              ? charSkins.doomArmorMap
              : spec.id === 'spider_man'
                ? charSkins.spideySuitMap
                : spec.id === 'black_panther'
                  ? charSkins.pantherSuitMap
                  : spec.id === 'captain_marvel'
                    ? charSkins.marvelSuitMap
                    : spec.id === 'wolverine'
                      ? charSkins.wolverineSuitMap
                      : spec.id === 'deadpool'
                        ? charSkins.deadpoolSuitMap
                        : spec.id === 'thanos'
                          ? charSkins.thanosArmorMap
                          : spec.id === 'venom'
                            ? charSkins.venomSuitMap
                            : spec.id === 'doctor_strange'
                              ? charSkins.strangeSuitMap
                              : spec.id === 'black_widow'
                                ? charSkins.widowSuitMap
                                : spec.id === 'vision'
                                  ? charSkins.visionSuitMap
                                  : spec.id === 'star_lord'
                                    ? charSkins.starLordSuitMap
                                    : spec.id === 'loki'
                                      ? charSkins.lokiSuitMap
                                      : spec.id === 'magneto'
                                        ? charSkins.magnetoSuitMap
                                        : spec.id === 'winter_soldier'
                                          ? charSkins.buckySuitMap
                                          : null,
      metalness: Math.min(0.28, palette.metalness * 0.3),
      roughness: Math.max(0.42, palette.roughness),
      normalMap: primaryNormalMap,
      normalScale: new THREE.Vector2(0.76, 0.76),
      roughnessMap: primaryRoughMap,
    });
    enhanceHeroRimMaterial(primaryMat, palette.emissive, isDarkHero ? 0.36 : 0.28, 2.8, skin);

    const secondaryMat = new THREE.MeshStandardMaterial({
      color: palette.secondary,
      metalness: Math.min(0.32, palette.metalness * 0.32 + 0.05),
      roughness: Math.max(0.38, palette.roughness),
      normalMap: detailTex.armorNormalMap,
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughnessMap: detailTex.armorRoughnessMap,
    });
    enhanceHeroRimMaterial(secondaryMat, skin === 'awakened' ? '#fde047' : '#cbd5e1', 0.26, 3.0, skin);

    const undersuitMat = new THREE.MeshStandardMaterial({
      color:
        skin === 'awakened'
          ? '#fde047'
          : skin === 'shadow_ink'
            ? '#e2e8f0'
            : spec.id === 'hulk' || spec.id === 'thunderclad' || spec.id === 'vibra_sentinel'
              ? '#ffffff'
              : '#94a3b8',
      metalness: 0.14,
      roughness: 0.58,
      map:
        spec.id === 'thunderclad'
          ? charSkins.thorChainmailMap
          : spec.id === 'vibra_sentinel'
            ? charSkins.capScaleMap
            : spec.id === 'hulk'
              ? charSkins.hulkSkinMap
              : detailTex.undersuitColorMap,
      normalMap:
        spec.id === 'thunderclad'
          ? charSkins.thorChainmailNormal
          : spec.id === 'vibra_sentinel'
            ? charSkins.capScaleNormal
            : spec.id === 'hulk'
              ? charSkins.hulkSkinNormal
              : detailTex.undersuitNormalMap,
      normalScale: new THREE.Vector2(0.78, 0.78),
    });
    enhanceHeroRimMaterial(undersuitMat, isDarkHero ? '#94a3b8' : palette.emissive, 0.28, 2.8, skin);

    const skinMat = new THREE.MeshStandardMaterial({
      color:
        spec.id === 'hulk'
          ? '#ffffff'
          : spec.id === 'thanos'
            ? '#7e22ce'
            : spec.id === 'vision'
              ? '#881337'
              : '#dca587',
      map: spec.id === 'hulk' ? charSkins.hulkSkinMap : null,
      normalMap: spec.id === 'hulk' ? charSkins.hulkSkinNormal : charSkins.humanSkinNormal,
      normalScale: new THREE.Vector2(0.54, 0.54),
      metalness: spec.id === 'vision' ? 0.28 : 0.01,
      roughness: spec.id === 'vision' ? 0.42 : 0.58,
    });
    if (spec.id !== 'vision') {
      enhanceSubsurfaceSkinMaterial(
        skinMat,
        spec.id === 'hulk' ? '#4d7c0f' : spec.id === 'thanos' ? '#6b21a8' : '#b8422b',
        spec.id === 'hulk' ? 0.2 : 0.3,
      );
    }
    const hairMat = new THREE.MeshStandardMaterial({
      color:
        spec.id === 'thunderclad' || spec.id === 'captain_marvel'
          ? '#d4a34a'
          : spec.id === 'scarlet_mystic' || spec.id === 'black_widow'
            ? '#9a3412'
            : spec.id === 'magneto'
              ? '#e2e8f0'
              : '#18181b',
      roughness: 0.68,
      metalness: 0.06,
    });
    enhanceHeroRimMaterial(hairMat, palette.emissive, 0.16, 3.0);

    const leatherMat = new THREE.MeshStandardMaterial({
      color: spec.id === 'doctor_doomsday' ? '#3d2211' : '#532d14',
      normalMap: detailTex.leatherNormalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: detailTex.leatherRoughnessMap,
      roughness: 0.72,
      metalness: 0.08,
    });
    enhanceHeroRimMaterial(leatherMat, '#94a3b8', 0.14, 3.0);

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: palette.emissive,
      emissive: palette.emissive,
      emissiveIntensity: 0.42,
      roughness: 0.22,
      metalness: 0.12,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: palette.visorColor,
      emissive: palette.visorColor,
      emissiveIntensity: 0.38,
      roughness: 0.18,
      metalness: 0.16,
    });

    this.disposables.push(
      primaryMat,
      secondaryMat,
      undersuitMat,
      skinMat,
      hairMat,
      leatherMat,
      emissiveMat,
      visorMat,
    );
    this.flashMeshes.push(primaryMat, secondaryMat, undersuitMat);

    // 3. Seamless Weight-Painted Skinned Suit Base + Anime Ink Silhouette Contour
    const skinnedSuit = new THREE.SkinnedMesh(SHARED_SKINNED_BODY_GEO, undersuitMat);
    skinnedSuit.castShadow = true;
    skinnedSuit.receiveShadow = true;
    skinnedSuit.frustumCulled = false;
    skinnedSuit.bind(this.skeleton);
    this.rigGroup.add(skinnedSuit);
    attachSkinnedAnimeOutline(skinnedSuit, 0.0068, '#06080f');

    const addMesh = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      pos: [number, number, number] = [0, 0, 0],
      rot: [number, number, number] = [0, 0, 0],
      scale: [number, number, number] = [1, 1, 1],
    ) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.set(rot[0], rot[1], rot[2]);
      m.scale.set(scale[0], scale[1], scale[2]);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      if (mat !== visorMat && mat !== emissiveMat && !(geo instanceof THREE.CapsuleGeometry)) {
        attachAnimeOutline(m, 0.0052, '#06080f');
      }
      this.disposables.push(geo);
      return m;
    };

    // Sculpted Parametric Heroic Armor & Anatomy Geometries
    const chestGeo = createSculptedChestArmorGeo(1.0);
    const absGeo = createSculptedAbsGeo(1.0);
    const pauldronGeo = createLayeredPauldronGeo();
    const upperArmShellGeo = createSculptedLimb(0.074, 0.07, 0.056, 0.27, 22, 'upperArm');
    const forearmGeo = createSculptedLimb(0.062, 0.058, 0.044, 0.28, 22, 'forearm');
    const thighShellGeo = createSculptedLimb(0.106, 0.098, 0.074, 0.39, 22, 'thigh');
    const shinGeo = createSculptedLimb(0.074, 0.07, 0.048, 0.45, 22, 'shin');
    const kneeGeo = createKneeShieldGeo();
    const elbowCapGeo = new THREE.SphereGeometry(0.054, 14, 12);
    const bootGeo = createSculptedBootGeo();

    this.disposables.push(
      chestGeo,
      absGeo,
      pauldronGeo,
      upperArmShellGeo,
      forearmGeo,
      thighShellGeo,
      shinGeo,
      kneeGeo,
      elbowCapGeo,
      bootGeo,
    );

    // 4. SCULPTED AAA CHARACTER BUILDS
    if (spec.id === 'iron_vanguard') {
      // MARK 85 IRON MAN (Anodized Crimson + Champagne Gold Nanotech Armor)
      const ironHeadMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: charSkins.ironFaceMap,
        normalMap: charSkins.ironFaceNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: charSkins.ironSuitRough,
        metalness: 0.26,
        roughness: 0.36,
      });
      enhanceHeroRimMaterial(ironHeadMat, palette.emissive, 0.28, 3.0, skin);
      this.disposables.push(ironHeadMat);
      this.flashMeshes.push(ironHeadMat);

      const regIron = (
        mesh: THREE.Mesh,
        flyOffset: [number, number, number],
        spinOffset: [number, number, number],
        startT: number,
        endT: number,
      ) => {
        this.ironArmorPieces.push({
          mesh,
          restPos: mesh.position.clone(),
          restRot: mesh.rotation.clone(),
          flyOffset: new THREE.Vector3(...flyOffset),
          spinOffset: new THREE.Euler(...spinOffset),
          startT,
          endT,
        });
        return mesh;
      };

      regIron(addMesh(chest, chestGeo.clone(), primaryMat, [0, 0.06, 0.01]), [0, 0.9, -1.2], [0.4, 0, 0], 0.24, 0.56);
      // Gold Collarbone Frame + Sculpted Crimson/Titanium Abdominal Segments
      regIron(addMesh(chest, new THREE.CylinderGeometry(0.132, 0.146, 0.048, 20), secondaryMat, [0, 0.21, 0.008], [0, 0, 0], [1.14, 1, 0.86]), [0, 1.1, 0.6], [0, 1.2, 0], 0.28, 0.58);
      regIron(addMesh(spine, absGeo.clone(), primaryMat, [0, 0.105, 0.004]), [0, -0.4, 1.1], [-0.4, 0, 0], 0.18, 0.48);
      regIron(addMesh(chest, new THREE.BoxGeometry(0.022, 0.095, 0.04), undersuitMat, [-0.155, 0.01, 0.095], [0, 0, 0.22]), [-0.8, 0.4, 0.4], [0, 0, 0.5], 0.3, 0.6);
      regIron(addMesh(chest, new THREE.BoxGeometry(0.022, 0.095, 0.04), undersuitMat, [0.155, 0.01, 0.095], [0, 0, -0.22]), [0.8, 0.4, 0.4], [0, 0, -0.5], 0.3, 0.6);
      regIron(addMesh(pelvis, new THREE.CylinderGeometry(0.15, 0.154, 0.15, 20), primaryMat, [0, 0.03, 0], [0, 0, 0], [1.14, 1, 0.84]), [0, -0.6, -0.9], [0.5, 0, 0], 0.1, 0.42);
      regIron(addMesh(pelvis, new THREE.CylinderGeometry(0.162, 0.16, 0.038, 20), secondaryMat, [0, 0.095, 0], [0, 0, 0], [1.15, 1, 0.85]), [0, -0.4, 0.9], [0, 1.5, 0], 0.14, 0.46);

      // Inner Tony Stark head + hair visible underneath the helmet before suit-up seals shut
      addMesh(head, createSculptedHeadGeo(0.7, 0.98), skinMat, [0, 0, 0], [0, 0, 0], [0.91, 0.92, 0.91]);
      addMesh(head, createHairCapGeo(0.92), hairMat, [0, 0, 0], [-0.1, 0, 0]);

      // Sculpted Iron Man Mark 85 Helmet + Subtle Emissive Eye Slits (flies in last for dramatic reveal!)
      regIron(addMesh(head, createSculptedHeadGeo(0.7, 1.0), ironHeadMat), [0, 1.15, 0.72], [-0.4, Math.PI, 0], 0.56, 0.88);
      regIron(addMesh(head, new THREE.CapsuleGeometry(0.007, 0.026, 4, 8), visorMat, [-0.034, 0.095, 0.106], [0, 0, Math.PI / 2 - 0.18]), [0, 1.15, 0.72], [-0.4, Math.PI, 0], 0.56, 0.88);
      regIron(addMesh(head, new THREE.CapsuleGeometry(0.007, 0.026, 4, 8), visorMat, [0.034, 0.095, 0.106], [0, 0, Math.PI / 2 + 0.18]), [0, 1.15, 0.72], [-0.4, Math.PI, 0], 0.56, 0.88);

      // Hexagonal Mark-85 Arc Reactor + Inner Glow Core
      regIron(addMesh(chest, new THREE.CylinderGeometry(0.072, 0.05, 0.04, 6), secondaryMat, [0, 0.1, 0.144], [Math.PI / 2, 0, 0]), [0, 0.35, 1.35], [0, 0, Math.PI], 0.36, 0.68);
      regIron(addMesh(chest, new THREE.CylinderGeometry(0.046, 0.03, 0.046, 6), emissiveMat, [0, 0.1, 0.151], [Math.PI / 2, 0, 0]), [0, 0.35, 1.35], [0, 0, Math.PI], 0.36, 0.68);

      // 4 Articulated Nanotech Dorsal Flight Wings
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0);
      wingShape.lineTo(0.13, 0.26);
      wingShape.lineTo(0.06, 0.36);
      wingShape.lineTo(-0.02, 0.19);
      wingShape.closePath();
      const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006 });
      this.disposables.push(wingGeo);

      for (const [wx, wy, wz, rz] of [
        [-0.08, 0.16, -0.13, 0.35],
        [0.08, 0.16, -0.13, -0.35],
        [-0.07, 0.05, -0.13, 0.55],
        [0.07, 0.05, -0.13, -0.55],
      ] as Array<[number, number, number, number]>) {
        const w = regIron(addMesh(chest, wingGeo.clone(), primaryMat, [wx, wy, wz], [-0.25, wx < 0 ? 0.3 : -0.3, rz]), [wx * 8, 0.9, -1.3], [0, 0, rz * 2], 0.52, 0.84);
        this.wingFlaps.push(w);
      }

      // Crimson shoulder bells with champagne-gold bicep sleeves & articulated elbows
      regIron(addMesh(leftShoulder, pauldronGeo.clone(), primaryMat, [0.02, 0.01, 0], [0, 0, -0.35], [1.14, 0.92, 1.05]), [0.95, 0.85, 0.4], [0, 0, 1.1], 0.42, 0.72);
      regIron(addMesh(rightShoulder, pauldronGeo.clone(), primaryMat, [-0.02, 0.01, 0], [0, 0, 0.35], [1.14, 0.92, 1.05]), [-0.95, 0.85, 0.4], [0, 0, -1.1], 0.42, 0.72);
      regIron(addMesh(leftUpperArm, upperArmShellGeo.clone(), secondaryMat, [0, -0.02, 0]), [1.1, 0.4, -0.3], [0.4, 0.9, 0], 0.46, 0.76);
      regIron(addMesh(rightUpperArm, upperArmShellGeo.clone(), secondaryMat, [0, -0.02, 0]), [-1.1, 0.4, -0.3], [0.4, -0.9, 0], 0.46, 0.76);
      regIron(addMesh(leftForearm, elbowCapGeo.clone(), undersuitMat, [0, 0.01, 0]), [1.0, 0.2, 0.5], [0, 0, 0], 0.5, 0.78);
      regIron(addMesh(rightForearm, elbowCapGeo.clone(), undersuitMat, [0, 0.01, 0]), [-1.0, 0.2, 0.5], [0, 0, 0], 0.5, 0.78);
      regIron(addMesh(leftForearm, forearmGeo.clone(), primaryMat), [1.2, 0.1, 0.7], [0, 1.2, 0.5], 0.52, 0.82);
      regIron(addMesh(rightForearm, forearmGeo.clone(), primaryMat), [-1.2, 0.1, 0.7], [0, -1.2, -0.5], 0.52, 0.82);
      regIron(addMesh(leftForearm, new THREE.CylinderGeometry(0.05, 0.048, 0.036, 16), secondaryMat, [0, -0.18, 0]), [1.2, -0.1, 0.7], [0, 0, 0], 0.54, 0.84);
      regIron(addMesh(rightForearm, new THREE.CylinderGeometry(0.05, 0.048, 0.036, 16), secondaryMat, [0, -0.18, 0]), [-1.2, -0.1, 0.7], [0, 0, 0], 0.54, 0.84);
      addSculptedHandGroup(leftHand, primaryMat, secondaryMat, secondaryMat, 1, this.disposables);
      addSculptedHandGroup(rightHand, primaryMat, secondaryMat, secondaryMat, -1, this.disposables);

      // Crimson Mark-85 thighs & shins with gold kneecaps and hip accent trim
      regIron(addMesh(leftThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0]), [0.85, -0.45, 0.45], [0.4, 0.8, 0], 0.04, 0.34);
      regIron(addMesh(rightThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0]), [-0.85, -0.45, 0.45], [0.4, -0.8, 0], 0.04, 0.34);
      regIron(addMesh(leftThigh, new THREE.CylinderGeometry(0.095, 0.092, 0.045, 16), secondaryMat, [0, -0.16, 0]), [0.85, -0.45, 0.45], [0, 0, 0], 0.08, 0.36);
      regIron(addMesh(rightThigh, new THREE.CylinderGeometry(0.095, 0.092, 0.045, 16), secondaryMat, [0, -0.16, 0]), [-0.85, -0.45, 0.45], [0, 0, 0], 0.08, 0.36);
      regIron(addMesh(leftShin, shinGeo.clone(), primaryMat), [0.95, -0.6, -0.5], [-0.4, 0, 0.3], 0.0, 0.3);
      regIron(addMesh(rightShin, shinGeo.clone(), primaryMat), [-0.95, -0.6, -0.5], [-0.4, 0, -0.3], 0.0, 0.3);
      regIron(addMesh(leftShin, kneeGeo.clone(), secondaryMat, [0, -0.01, 0.062]), [0.95, -0.5, 0.6], [0, 0, 0], 0.06, 0.35);
      regIron(addMesh(rightShin, kneeGeo.clone(), secondaryMat, [0, -0.01, 0.062]), [-0.95, -0.5, 0.6], [0, 0, 0], 0.06, 0.35);
      regIron(addMesh(leftFoot, bootGeo.clone(), primaryMat, [0, -0.03, 0.04]), [0.75, -0.75, 0.4], [0, 0, 0], 0.0, 0.26);
      regIron(addMesh(rightFoot, bootGeo.clone(), primaryMat, [0, -0.03, 0.04]), [-0.75, -0.75, 0.4], [0, 0, 0], 0.0, 0.26);
      regIron(addMesh(leftFoot, new THREE.CylinderGeometry(0.03, 0.04, 0.028, 12), secondaryMat, [0, -0.075, 0.03]), [0.75, -0.75, 0.4], [0, 0, 0], 0.0, 0.28);
      regIron(addMesh(rightFoot, new THREE.CylinderGeometry(0.03, 0.04, 0.028, 12), secondaryMat, [0, -0.075, 0.03]), [-0.75, -0.75, 0.4], [0, 0, 0], 0.0, 0.28);
    } else if (spec.id === 'thunderclad') {
      // THOR (Infinity War / Endgame)
      const thorHeadMat = new THREE.MeshStandardMaterial({
        map: charSkins.thorFaceMap,
        normalMap: charSkins.thorFaceNormal,
        normalScale: new THREE.Vector2(0.76, 0.76),
        roughness: 0.54,
        metalness: 0.02,
      });
      enhanceSubsurfaceSkinMaterial(thorHeadMat, '#b8422b', 0.24);
      this.disposables.push(thorHeadMat);
      this.flashMeshes.push(thorHeadMat);

      addMesh(chest, chestGeo.clone(), primaryMat, [0, 0.06, 0.01]);
      addMesh(spine, absGeo.clone(), primaryMat, [0, 0.105, 0.004]);
      addMesh(chest, new THREE.CylinderGeometry(0.132, 0.146, 0.048, 20), secondaryMat, [0, 0.21, 0.008], [0, 0, 0], [1.12, 1, 0.86]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.146, 0.156, 0.16, 20), primaryMat, [0, 0.03, 0], [0, 0, 0], [1.14, 1, 0.84]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.158, 0.16, 0.056, 20), leatherMat, [0, 0.095, 0], [0, 0, 0], [1.14, 1, 0.84]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.044, 0.044, 0.03, 8), secondaryMat, [0, 0.095, 0.14], [Math.PI / 2, 0, 0]);

      // 6 Recessed Beveled Machined Silver Uru Chest Discs
      for (const sx of [-0.094, 0.094]) {
        for (const sy of [0.16, 0.065, -0.03]) {
          addMesh(chest, new THREE.CylinderGeometry(0.04, 0.043, 0.026, 16), secondaryMat, [sx, sy, 0.138], [Math.PI / 2, 0, 0]);
        }
      }

      addMesh(head, createSculptedHeadGeo(0.76, 1.02), thorHeadMat);
      addMesh(head, createHairCapGeo(1.0), hairMat, [0, 0, 0], [-0.14, 0, 0]);
      addMesh(head, new THREE.CapsuleGeometry(0.005, 0.02, 4, 8), visorMat, [-0.031, 0.092, 0.106], [0, 0, Math.PI / 2]);
      addMesh(head, new THREE.CapsuleGeometry(0.005, 0.02, 4, 8), visorMat, [0.031, 0.092, 0.106], [0, 0, Math.PI / 2]);

      const thorHairCurves: Array<Array<[number, number, number]>> = [
        [[-0.072, 0.165, 0.01], [-0.094, 0.06, -0.04], [-0.092, -0.06, -0.08]],
        [[0.072, 0.165, 0.01], [0.094, 0.06, -0.04], [0.092, -0.06, -0.08]],
        [[-0.045, 0.175, -0.04], [-0.06, 0.06, -0.1], [-0.07, -0.08, -0.12]],
        [[0.045, 0.175, -0.04], [0.06, 0.06, -0.1], [0.07, -0.08, -0.12]],
        [[0, 0.185, -0.045], [0, 0.06, -0.11], [0, -0.09, -0.13]],
      ];
      for (const pts of thorHairCurves) {
        addMesh(head, createHairLockGeo(pts, 0.017), hairMat);
      }

      addMesh(leftShoulder, pauldronGeo.clone(), primaryMat, [0.01, 0.01, 0], [0, 0, -0.35], [1.06, 0.86, 1.0]);
      addMesh(rightShoulder, pauldronGeo.clone(), primaryMat, [-0.01, 0.01, 0], [0, 0, 0.35], [1.06, 0.86, 1.0]);
      addMesh(leftShoulder, new THREE.CylinderGeometry(0.05, 0.05, 0.032, 16), secondaryMat, [0.01, 0.04, 0.06], [Math.PI / 2, 0, 0]);
      addMesh(rightShoulder, new THREE.CylinderGeometry(0.05, 0.05, 0.032, 16), secondaryMat, [-0.01, 0.04, 0.06], [Math.PI / 2, 0, 0]);
      addMesh(leftForearm, forearmGeo.clone(), leatherMat, [0, -0.06, 0], [0, 0, 0], [1, 0.72, 1]);
      addMesh(rightForearm, forearmGeo.clone(), leatherMat, [0, -0.06, 0], [0, 0, 0], [1, 0.72, 1]);
      addSculptedHandGroup(leftHand, skinMat, skinMat, leatherMat, 1, this.disposables, 1.04);
      addSculptedHandGroup(rightHand, skinMat, skinMat, leatherMat, -1, this.disposables, 1.04);

      addMesh(leftThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0]);
      addMesh(rightThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0]);
      addMesh(leftShin, shinGeo.clone(), primaryMat);
      addMesh(rightShin, shinGeo.clone(), primaryMat);
      addMesh(leftShin, kneeGeo.clone(), secondaryMat, [0, -0.01, 0.056]);
      addMesh(rightShin, kneeGeo.clone(), secondaryMat, [0, -0.01, 0.056]);
      addMesh(leftFoot, bootGeo.clone(), primaryMat, [0, -0.03, 0.04]);
      addMesh(rightFoot, bootGeo.clone(), primaryMat, [0, -0.03, 0.04]);
    } else if (spec.id === 'vibra_sentinel') {
      // CAPTAIN AMERICA (Endgame)
      const scaleChestMat = new THREE.MeshStandardMaterial({
        color: skin === 'awakened' ? '#fde047' : skin === 'shadow_ink' ? '#991b1b' : '#ffffff',
        map: charSkins.capScaleMap,
        normalMap: charSkins.capScaleNormal,
        normalScale: new THREE.Vector2(0.82, 0.82),
        metalness: 0.38,
        roughness: 0.42,
      });
      enhanceHeroRimMaterial(scaleChestMat, palette.emissive, 0.24, 3.0);
      const absStripeMat = new THREE.MeshStandardMaterial({
        map: charSkins.capAbdomenMap,
        normalMap: detailTex.leatherNormalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughness: 0.54,
        metalness: 0.14,
      });
      const capHeadMat = new THREE.MeshStandardMaterial({
        map: charSkins.capFaceMap,
        normalMap: charSkins.capFaceNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.52,
        metalness: 0.04,
      });
      enhanceSubsurfaceSkinMaterial(capHeadMat, '#b8422b', 0.18);
      const capRedMat = new THREE.MeshStandardMaterial({
        color: '#881313',
        normalMap: detailTex.leatherNormalMap,
        normalScale: new THREE.Vector2(0.72, 0.72),
        roughnessMap: detailTex.leatherRoughnessMap,
        roughness: 0.48,
        metalness: 0.18,
      });
      this.disposables.push(scaleChestMat, absStripeMat, capHeadMat, capRedMat);
      this.flashMeshes.push(scaleChestMat, capRedMat, capHeadMat);

      addMesh(chest, chestGeo.clone(), scaleChestMat, [0, 0.06, 0.01]);
      addMesh(chest, createFivePointStarGeo(0.084, 0.034, 0.024), secondaryMat, [0, 0.1, 0.152]);

      // Contoured Shoulder Harness Straps & Sculpted Striped Abdomen
      addMesh(chest, createHairLockGeo([[-0.11, 0.22, -0.09], [-0.11, 0.18, 0.12], [-0.09, -0.1, 0.12]], 0.02), leatherMat);
      addMesh(chest, createHairLockGeo([[0.11, 0.22, -0.09], [0.11, 0.18, 0.12], [0.09, -0.1, 0.12]], 0.02), leatherMat);
      addMesh(spine, absGeo.clone(), absStripeMat, [0, 0.105, 0.004]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.148, 0.154, 0.15, 20), primaryMat, [0, 0.03, 0], [0, 0, 0], [1.14, 1, 0.84]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.16, 0.162, 0.062, 20), leatherMat, [0, 0.095, 0], [0, 0, 0], [1.14, 1, 0.84]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.042, 0.042, 0.03, 8), secondaryMat, [0, 0.095, 0.14], [Math.PI / 2, 0, 0]);
      for (const px of [-0.152, -0.084, 0.084, 0.152]) {
        addMesh(pelvis, new THREE.BoxGeometry(0.05, 0.062, 0.046), leatherMat, [px, 0.09, Math.abs(px) > 0.1 ? 0.06 : 0.122]);
      }

      addMesh(head, createSculptedHeadGeo(0.75, 1.0), capHeadMat);
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0);
      wingShape.lineTo(-0.038, 0.055);
      wingShape.lineTo(-0.01, 0.065);
      wingShape.lineTo(0.018, 0.01);
      wingShape.closePath();
      const helmetWingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.008, bevelEnabled: false });
      this.disposables.push(helmetWingGeo);
      addMesh(head, helmetWingGeo.clone(), secondaryMat, [-0.102, 0.122, 0], [0, Math.PI / 2, 0]);
      addMesh(head, helmetWingGeo.clone(), secondaryMat, [0.102, 0.122, 0], [0, -Math.PI / 2, 0]);

      addMesh(leftShoulder, pauldronGeo.clone(), scaleChestMat, [0.02, 0.01, 0], [0, 0, -0.35], [1.08, 0.88, 1.0]);
      addMesh(rightShoulder, pauldronGeo.clone(), scaleChestMat, [-0.02, 0.01, 0], [0, 0, 0.35], [1.08, 0.88, 1.0]);
      addMesh(leftUpperArm, upperArmShellGeo.clone(), primaryMat, [0, -0.02, 0]);
      addMesh(rightUpperArm, upperArmShellGeo.clone(), primaryMat, [0, -0.02, 0]);
      addMesh(leftForearm, forearmGeo.clone(), capRedMat);
      addMesh(rightForearm, forearmGeo.clone(), capRedMat);
      addSculptedHandGroup(leftHand, capRedMat, capRedMat, leatherMat, 1, this.disposables);
      addSculptedHandGroup(rightHand, capRedMat, capRedMat, leatherMat, -1, this.disposables);

      addMesh(leftThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0]);
      addMesh(rightThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0]);
      addMesh(leftShin, shinGeo.clone(), primaryMat);
      addMesh(rightShin, shinGeo.clone(), primaryMat);
      addMesh(leftShin, kneeGeo.clone(), primaryMat, [0, -0.01, 0.056]);
      addMesh(rightShin, kneeGeo.clone(), primaryMat, [0, -0.01, 0.056]);
      addMesh(leftFoot, bootGeo.clone(), capRedMat, [0, -0.03, 0.04]);
      addMesh(rightFoot, bootGeo.clone(), capRedMat, [0, -0.03, 0.04]);
    } else if (spec.id === 'scarlet_mystic') {
      // SCARLET WITCH (WandaVision / Multiverse of Madness)
      const corsetMat = new THREE.MeshStandardMaterial({
        map: charSkins.scarletCorsetMap,
        normalMap: charSkins.scarletCorsetNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.42,
        metalness: 0.24,
      });
      const wandaHeadMat = new THREE.MeshStandardMaterial({
        map: charSkins.wandaFaceMap,
        normalMap: charSkins.wandaFaceNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughness: 0.5,
        metalness: 0.01,
      });
      enhanceSubsurfaceSkinMaterial(wandaHeadMat, '#b8422b', 0.26);
      const darkFingerMat = new THREE.MeshStandardMaterial({
        color: '#20242f',
        roughness: 0.58,
      });
      this.disposables.push(corsetMat, wandaHeadMat, darkFingerMat);
      this.flashMeshes.push(corsetMat, wandaHeadMat);

      addMesh(chest, chestGeo.clone(), corsetMat, [0, 0.05, 0.01], [0, 0, 0], [0.86, 0.9, 0.86]);
      addMesh(chest, new THREE.CylinderGeometry(0.112, 0.142, 0.09, 16), skinMat, [0, 0.19, 0.012], [0, 0, 0], [1.12, 1, 0.8]);
      addMesh(neck, new THREE.CylinderGeometry(0.048, 0.056, 0.12, 14), skinMat, [0, 0.04, 0]);
      addMesh(chest, createHairLockGeo([[-0.115, 0.22, -0.05], [-0.135, 0.13, 0.09], [-0.085, -0.08, 0.11]], 0.022), primaryMat);
      addMesh(chest, createHairLockGeo([[0.115, 0.22, -0.05], [0.135, 0.13, 0.09], [0.085, -0.08, 0.11]], 0.022), primaryMat);

      addMesh(spine, absGeo.clone(), corsetMat, [0, 0.095, 0.004], [0, 0, 0], [0.86, 1.05, 0.84]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.132, 0.142, 0.16, 16), primaryMat, [0, 0.03, 0], [0, 0, 0], [1.08, 1, 0.82]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.144, 0.146, 0.04, 16), darkFingerMat, [0, 0.095, 0], [0, 0, 0], [1.1, 1, 0.84]);
      addMesh(pelvis, new THREE.BoxGeometry(0.06, 0.44, 0.18), primaryMat, [-0.15, -0.14, -0.04], [0.08, 0, 0.14]);
      addMesh(pelvis, new THREE.BoxGeometry(0.06, 0.44, 0.18), primaryMat, [0.15, -0.14, -0.04], [0.08, 0, -0.14]);

      addMesh(head, createSculptedHeadGeo(0.66, 0.98), wandaHeadMat);
      addMesh(head, createHairCapGeo(0.98), hairMat, [0, 0, 0], [-0.12, 0, 0]);
      addMesh(head, new THREE.CapsuleGeometry(0.005, 0.018, 4, 8), visorMat, [-0.03, 0.092, 0.098], [0, 0, Math.PI / 2]);
      addMesh(head, new THREE.CapsuleGeometry(0.005, 0.018, 4, 8), visorMat, [0.03, 0.092, 0.098], [0, 0, Math.PI / 2]);
      addMesh(head, createScarletTiaraGeo(), primaryMat, [0, 0.165, 0.094], [0.12, 0, 0]);

      const wandaHairLocks: Array<Array<[number, number, number]>> = [
        [[-0.075, 0.14, 0.03], [-0.096, 0.02, 0.055], [-0.082, -0.11, 0.035]],
        [[0.075, 0.14, 0.03], [0.096, 0.02, 0.055], [0.082, -0.11, 0.035]],
        [[-0.07, 0.16, -0.02], [-0.105, 0.02, -0.08], [-0.09, -0.18, -0.11]],
        [[0.07, 0.16, -0.02], [0.105, 0.02, -0.08], [0.09, -0.18, -0.11]],
        [[-0.038, 0.18, -0.04], [-0.045, 0.03, -0.1], [-0.055, -0.2, -0.12]],
        [[0.038, 0.18, -0.04], [0.045, 0.03, -0.1], [0.055, -0.2, -0.12]],
        [[0, 0.19, -0.048], [0, 0.03, -0.11], [0, -0.22, -0.13]],
      ];
      for (const pts of wandaHairLocks) {
        addMesh(head, createHairLockGeo(pts, 0.015), hairMat);
      }

      addMesh(leftUpperArm, upperArmShellGeo.clone(), primaryMat, [0, -0.02, 0], [0, 0, 0], [0.88, 1, 0.88]);
      addMesh(rightUpperArm, upperArmShellGeo.clone(), primaryMat, [0, -0.02, 0], [0, 0, 0], [0.88, 1, 0.88]);
      addMesh(leftForearm, forearmGeo.clone(), primaryMat, [0, 0, 0], [0, 0, 0], [0.88, 1, 0.88]);
      addMesh(rightForearm, forearmGeo.clone(), primaryMat, [0, 0, 0], [0, 0, 0], [0.88, 1, 0.88]);
      addSculptedHandGroup(leftHand, skinMat, darkFingerMat, primaryMat, 1, this.disposables, 0.86);
      addSculptedHandGroup(rightHand, skinMat, darkFingerMat, primaryMat, -1, this.disposables, 0.86);
      addMesh(leftThigh, thighShellGeo.clone(), darkFingerMat, [0, -0.03, 0], [0, 0, 0], [0.88, 1, 0.88]);
      addMesh(rightThigh, thighShellGeo.clone(), darkFingerMat, [0, -0.03, 0], [0, 0, 0], [0.88, 1, 0.88]);
      addMesh(leftShin, shinGeo.clone(), primaryMat, [0, 0, 0], [0, 0, 0], [0.9, 1, 0.9]);
      addMesh(rightShin, shinGeo.clone(), primaryMat, [0, 0, 0], [0, 0, 0], [0.9, 1, 0.9]);
      addMesh(leftFoot, bootGeo.clone(), darkFingerMat, [0, -0.03, 0.04], [0, 0, 0], [0.9, 0.95, 0.95]);
      addMesh(rightFoot, bootGeo.clone(), darkFingerMat, [0, -0.03, 0.04], [0, 0, 0], [0.9, 0.95, 0.95]);

      const hexRingGeo = new THREE.TorusGeometry(0.105, 0.009, 8, 24);
      this.disposables.push(hexRingGeo);
      const lRing = addMesh(leftHand, hexRingGeo.clone(), emissiveMat, [0, -0.05, 0.06]);
      const rRing = addMesh(rightHand, hexRingGeo.clone(), emissiveMat, [0, -0.05, 0.06]);
      this.chaosRings.push(lRing, rRing);
      this.handGlowProps.push(lRing, rRing);
    } else if (spec.id === 'doctor_doomsday') {
      // DOCTOR DOOM (Reference Artwork: Forged Steel Mask, Draped Emerald Cowl Shawl, Gunmetal Cuirass, 8-Point Star Buckle & Split Emerald Tabard)
      const doomMaskMat = new THREE.MeshStandardMaterial({
        color: skin === 'awakened' ? '#fde047' : skin === 'shadow_ink' ? '#cbd5e1' : '#ffffff',
        map: charSkins.doomMaskMap,
        normalMap: charSkins.doomMaskNormal,
        normalScale: new THREE.Vector2(0.82, 0.82),
        roughnessMap: charSkins.doomArmorRough,
        metalness: 0.68,
        roughness: 0.28,
      });
      enhanceHeroRimMaterial(doomMaskMat, palette.emissive, 0.28, 2.8);

      const doomGreenMat = new THREE.MeshStandardMaterial({
        color: skin === 'awakened' ? '#fbbf24' : skin === 'shadow_ink' ? '#991b1b' : '#ffffff',
        map: charSkins.doomCloakMap,
        normalMap: charSkins.doomCloakNormal,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughness: 0.72,
        metalness: 0.06,
      });
      enhanceHeroRimMaterial(doomGreenMat, palette.emissive, 0.22, 3.2);

      const goldClaspMat = new THREE.MeshStandardMaterial({
        color: '#c99b34',
        normalMap: detailTex.armorNormalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        metalness: 0.72,
        roughness: 0.3,
      });
      enhanceHeroRimMaterial(goldClaspMat, '#fef08a', 0.22, 3.0);
      this.disposables.push(doomMaskMat, doomGreenMat, goldClaspMat);
      this.flashMeshes.push(doomMaskMat, doomGreenMat);

      // Gunmetal Steel Cuirass Chest & Emerald Ribbed Tunic Abdomen
      addMesh(chest, chestGeo.clone(), primaryMat, [0, 0.06, 0.01]);
      addMesh(spine, absGeo.clone(), doomGreenMat, [0, 0.105, 0.004]);
      addMesh(chest, new THREE.CylinderGeometry(0.136, 0.15, 0.052, 20), primaryMat, [0, 0.21, 0.01], [0, 0, 0], [1.14, 1, 0.86]);

      // Sculpted Draped Emerald Shawl Collar + Subtle Recessed Antique-Gold Mantle Clasps & Chain (no yellow headlights!)
      const shawlGeo = new THREE.TorusGeometry(0.165, 0.054, 12, 28, Math.PI * 1.48);
      shawlGeo.rotateX(Math.PI / 2);
      shawlGeo.rotateZ(Math.PI * 0.74);
      addMesh(chest, shawlGeo, doomGreenMat, [0, 0.195, -0.012], [0.22, 0, 0], [1.22, 0.82, 1.05]);

      addMesh(chest, new THREE.CylinderGeometry(0.028, 0.03, 0.018, 16), goldClaspMat, [-0.146, 0.175, 0.112], [Math.PI / 2 - 0.18, 0.34, 0]);
      addMesh(chest, new THREE.CylinderGeometry(0.028, 0.03, 0.018, 16), goldClaspMat, [0.146, 0.175, 0.112], [Math.PI / 2 - 0.18, -0.34, 0]);
      addMesh(chest, createHairLockGeo([[-0.14, 0.17, 0.122], [0, 0.125, 0.145], [0.14, 0.17, 0.122]], 0.008), goldClaspMat);

      // Leather Utility Belt + Iconic 8-Point Gold Starburst Buckle + Split Emerald Loin Tabard & Steel Tassets
      addMesh(pelvis, new THREE.CylinderGeometry(0.15, 0.156, 0.13, 20), primaryMat, [0, 0.04, 0], [0, 0, 0], [1.14, 1, 0.86]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.164, 0.166, 0.072, 20), leatherMat, [0, 0.095, 0], [0, 0, 0], [1.14, 1, 0.86]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.056, 0.056, 0.026, 20), leatherMat, [0, 0.095, 0.138], [Math.PI / 2, 0, 0]);
      addMesh(pelvis, createEightPointStarGeo(0.044, 0.016, 0.014), goldClaspMat, [0, 0.095, 0.15]);

      const tabardShape = new THREE.Shape();
      tabardShape.moveTo(-0.078, 0.21);
      tabardShape.lineTo(0.078, 0.21);
      tabardShape.lineTo(0.125, -0.2);
      tabardShape.lineTo(0.02, -0.24);
      tabardShape.lineTo(0, -0.14);
      tabardShape.lineTo(-0.02, -0.24);
      tabardShape.lineTo(-0.125, -0.2);
      tabardShape.closePath();
      const tabardGeo = smoothGeo(
        new THREE.ExtrudeGeometry(tabardShape, {
          depth: 0.022,
          bevelEnabled: true,
          bevelThickness: 0.008,
          bevelSize: 0.006,
          bevelSegments: 2,
        }),
        1,
      );
      tabardGeo.center();
      this.disposables.push(tabardGeo);
      addMesh(pelvis, tabardGeo.clone(), doomGreenMat, [0, -0.16, 0.13], [-0.1, 0, 0]);
      addMesh(pelvis, tabardGeo.clone(), doomGreenMat, [0, -0.16, -0.12], [0.12, 0, 0], [1.15, 1, 1]);
      addMesh(pelvis, kneeGeo.clone(), primaryMat, [-0.174, -0.05, 0.01], [0, -Math.PI / 2, 0.18], [1.35, 1.9, 1.1]);
      addMesh(pelvis, kneeGeo.clone(), primaryMat, [0.174, -0.05, 0.01], [0, Math.PI / 2, -0.18], [1.35, 1.9, 1.1]);

      // Sculpted Forged Steel Mask + Shadowed Pointed Emerald Hood
      addMesh(head, createSculptedHeadGeo(0.72, 1.04), doomMaskMat);
      addMesh(head, new THREE.CapsuleGeometry(0.0065, 0.025, 4, 8), visorMat, [-0.034, 0.093, 0.106], [0, 0, Math.PI / 2 - 0.14]);
      addMesh(head, new THREE.CapsuleGeometry(0.0065, 0.025, 4, 8), visorMat, [0.034, 0.093, 0.106], [0, 0, Math.PI / 2 + 0.14]);
      addMesh(head, createDrapedHoodGeo(), doomGreenMat, [0, 0.02, -0.008]);

      addMesh(leftShoulder, pauldronGeo.clone(), primaryMat, [0.02, 0.01, 0], [0, 0, -0.35], [1.22, 0.96, 1.08]);
      addMesh(rightShoulder, pauldronGeo.clone(), primaryMat, [-0.02, 0.01, 0], [0, 0, 0.35], [1.22, 0.96, 1.08]);
      addMesh(leftUpperArm, upperArmShellGeo.clone(), primaryMat, [0, -0.02, 0]);
      addMesh(rightUpperArm, upperArmShellGeo.clone(), primaryMat, [0, -0.02, 0]);
      addMesh(leftForearm, elbowCapGeo.clone(), primaryMat, [0, 0.01, 0]);
      addMesh(rightForearm, elbowCapGeo.clone(), primaryMat, [0, 0.01, 0]);
      addMesh(leftForearm, forearmGeo.clone(), primaryMat);
      addMesh(rightForearm, forearmGeo.clone(), primaryMat);
      addSculptedHandGroup(leftHand, primaryMat, secondaryMat, goldClaspMat, 1, this.disposables, 1.06);
      addSculptedHandGroup(rightHand, primaryMat, secondaryMat, goldClaspMat, -1, this.disposables, 1.06);
      addMesh(leftThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0]);
      addMesh(rightThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0]);
      addMesh(leftShin, shinGeo.clone(), primaryMat);
      addMesh(rightShin, shinGeo.clone(), primaryMat);
      addMesh(leftShin, kneeGeo.clone(), secondaryMat, [0, -0.01, 0.062]);
      addMesh(rightShin, kneeGeo.clone(), secondaryMat, [0, -0.01, 0.062]);
      addMesh(leftFoot, bootGeo.clone(), primaryMat, [0, -0.03, 0.04]);
      addMesh(rightFoot, bootGeo.clone(), primaryMat, [0, -0.03, 0.04]);
    } else if (spec.id === 'hulk' || spec.id === 'venom') {
      // HULK & VENOM (Colossal Muscular Titan Builds)
      const isVenom = spec.id === 'venom';
      const headMat = new THREE.MeshStandardMaterial({
        map: isVenom ? charSkins.venomFaceMap : charSkins.hulkFaceMap,
        normalMap: isVenom ? charSkins.venomSuitNormal : charSkins.humanSkinNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: isVenom ? 0.2 : 0.56,
        metalness: isVenom ? 0.28 : 0.02,
      });
      enhanceHeroRimMaterial(headMat, isVenom ? '#94a3b8' : '#a3e635', isVenom ? 0.3 : 0.14, 2.8);
      const shortMat = new THREE.MeshStandardMaterial({
        color: isVenom ? '#161c28' : '#4c1d95',
        normalMap: detailTex.clothNormalMap,
        roughness: isVenom ? 0.24 : 0.85,
      });
      this.disposables.push(headMat, shortMat);
      this.flashMeshes.push(headMat, shortMat);

      addMesh(chest, chestGeo.clone(), isVenom ? primaryMat : skinMat, [0, 0.075, 0.015], [0, 0, 0], [1.18, 1.12, 1.14]);
      addMesh(spine, absGeo.clone(), isVenom ? primaryMat : skinMat, [0, 0.105, 0.006], [0, 0, 0], [1.16, 1.04, 1.12]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.165, 0.18, 0.25, 20), shortMat, [0, -0.01, 0], [0, 0, 0], [1.2, 1, 0.92]);
      addMesh(head, createSculptedHeadGeo(0.84, 1.04), headMat);

      if (!isVenom) {
        addMesh(head, createHairCapGeo(1.02), hairMat, [0, 0, 0], [-0.14, 0, 0]);
        for (const hx of [-0.04, 0, 0.04]) {
          addMesh(head, createHairLockGeo([[hx, 0.175, 0.055], [hx * 1.1, 0.205, -0.01], [hx, 0.13, -0.095]], 0.022), hairMat);
        }
      }

      const limbMat = isVenom ? primaryMat : skinMat;
      addMesh(leftShoulder, pauldronGeo.clone(), limbMat, [0.02, 0.02, 0], [0, 0, -0.35], [1.28, 1.04, 1.16]);
      addMesh(rightShoulder, pauldronGeo.clone(), limbMat, [-0.02, 0.02, 0], [0, 0, 0.35], [1.28, 1.04, 1.16]);
      addMesh(leftUpperArm, upperArmShellGeo.clone(), limbMat, [0, -0.02, 0], [0, 0, 0], [1.24, 1, 1.2]);
      addMesh(rightUpperArm, upperArmShellGeo.clone(), limbMat, [0, -0.02, 0], [0, 0, 0], [1.24, 1, 1.2]);
      addMesh(leftForearm, forearmGeo.clone(), limbMat, [0, 0, 0], [0, 0, 0], [1.22, 1, 1.2]);
      addMesh(rightForearm, forearmGeo.clone(), limbMat, [0, 0, 0], [0, 0, 0], [1.22, 1, 1.2]);
      addSculptedHandGroup(leftHand, limbMat, limbMat, limbMat, 1, this.disposables, 1.26);
      addSculptedHandGroup(rightHand, limbMat, limbMat, limbMat, -1, this.disposables, 1.26);
      addMesh(leftThigh, thighShellGeo.clone(), shortMat, [0, -0.03, 0], [0, 0, 0], [1.18, 0.92, 1.15]);
      addMesh(rightThigh, thighShellGeo.clone(), shortMat, [0, -0.03, 0], [0, 0, 0], [1.18, 0.92, 1.15]);
      addMesh(leftShin, shinGeo.clone(), limbMat, [0, 0, 0], [0, 0, 0], [1.16, 1, 1.14]);
      addMesh(rightShin, shinGeo.clone(), limbMat, [0, 0, 0], [0, 0, 0], [1.16, 1, 1.14]);
      addMesh(leftFoot, bootGeo.clone(), limbMat, [0, -0.03, 0.04], [0, 0, 0], [1.2, 1.08, 1.16]);
      addMesh(rightFoot, bootGeo.clone(), limbMat, [0, -0.03, 0.04], [0, 0, 0], [1.2, 1.08, 1.16]);
    } else if (spec.id === 'thanos') {
      // THANOS (Endgame Armored Mad Titan + Infinity Gauntlet)
      const thanosHeadMat = new THREE.MeshStandardMaterial({
        map: charSkins.thanosFaceMap,
        normalMap: charSkins.humanSkinNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.44,
        metalness: 0.25,
      });
      const goldGauntletMat = new THREE.MeshStandardMaterial({
        color: '#c99b34',
        normalMap: detailTex.armorNormalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: detailTex.armorRoughnessMap,
        metalness: 0.72,
        roughness: 0.28,
      });
      enhanceHeroRimMaterial(goldGauntletMat, '#fef08a', 0.24, 3.0);
      this.disposables.push(thanosHeadMat, goldGauntletMat);
      this.flashMeshes.push(thanosHeadMat, goldGauntletMat);

      addMesh(chest, chestGeo.clone(), primaryMat, [0, 0.075, 0.015], [0, 0, 0], [1.16, 1.1, 1.12]);
      addMesh(spine, absGeo.clone(), primaryMat, [0, 0.105, 0.005], [0, 0, 0], [1.14, 1.04, 1.1]);
      addMesh(chest, new THREE.CylinderGeometry(0.145, 0.16, 0.056, 20), goldGauntletMat, [0, 0.22, 0.01], [0, 0, 0], [1.18, 1, 0.88]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.162, 0.175, 0.18, 20), primaryMat, [0, 0.02, 0], [0, 0, 0], [1.16, 1, 0.88]);
      addMesh(head, createSculptedHeadGeo(0.86, 1.04), thanosHeadMat);
      addMesh(head, new THREE.BoxGeometry(0.038, 0.095, 0.085), goldGauntletMat, [0, 0.18, 0.078]);
      addMesh(leftShoulder, pauldronGeo.clone(), goldGauntletMat, [0.02, 0.01, 0], [0, 0, -0.35], [1.28, 1.04, 1.14]);
      addMesh(rightShoulder, pauldronGeo.clone(), goldGauntletMat, [-0.02, 0.01, 0], [0, 0, 0.35], [1.28, 1.04, 1.14]);
      addMesh(leftUpperArm, upperArmShellGeo.clone(), skinMat, [0, -0.02, 0], [0, 0, 0], [1.18, 1, 1.18]);
      addMesh(rightUpperArm, upperArmShellGeo.clone(), skinMat, [0, -0.02, 0], [0, 0, 0], [1.18, 1, 1.18]);
      addMesh(leftForearm, forearmGeo.clone(), goldGauntletMat, [0, 0, 0], [0, 0, 0], [1.22, 1, 1.22]);
      addMesh(rightForearm, forearmGeo.clone(), goldGauntletMat, [0, 0, 0], [0, 0, 0], [1.14, 1, 1.14]);
      addSculptedHandGroup(leftHand, goldGauntletMat, goldGauntletMat, goldGauntletMat, 1, this.disposables, 1.26);
      const stoneColors = ['#22c55e', '#3b82f6', '#ef4444', '#a855f7', '#f97316', '#eab308'];
      stoneColors.forEach((col, sIdx) => {
        const stMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.55 });
        this.disposables.push(stMat);
        const sx = sIdx < 4 ? (sIdx - 1.5) * 0.016 : sIdx === 4 ? 0 : 0.032;
        const sy = sIdx < 4 ? -0.068 : -0.042;
        addMesh(leftHand, new THREE.SphereGeometry(0.0085, 8, 6), stMat, [sx, sy, 0.036]);
      });
      addSculptedHandGroup(rightHand, skinMat, skinMat, goldGauntletMat, -1, this.disposables, 1.2);
      addMesh(leftThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0], [0, 0, 0], [1.14, 1, 1.12]);
      addMesh(rightThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0], [0, 0, 0], [1.14, 1, 1.12]);
      addMesh(leftShin, shinGeo.clone(), goldGauntletMat, [0, 0, 0], [0, 0, 0], [1.16, 1, 1.14]);
      addMesh(rightShin, shinGeo.clone(), goldGauntletMat, [0, 0, 0], [0, 0, 0], [1.16, 1, 1.14]);
      addMesh(leftShin, kneeGeo.clone(), goldGauntletMat, [0, -0.01, 0.065]);
      addMesh(rightShin, kneeGeo.clone(), goldGauntletMat, [0, -0.01, 0.065]);
      addMesh(leftFoot, bootGeo.clone(), goldGauntletMat, [0, -0.03, 0.04], [0, 0, 0], [1.18, 1.05, 1.15]);
      addMesh(rightFoot, bootGeo.clone(), goldGauntletMat, [0, -0.03, 0.04], [0, 0, 0], [1.18, 1.05, 1.15]);
    } else {
      // DEDICATED HIGH-DETAIL BUILDS FOR THE REMAINING 12 HEROES & VILLAINS
      const headTexMap: Partial<Record<typeof spec.id, THREE.CanvasTexture>> = {
        spider_man: charSkins.spideyFaceMap,
        black_panther: charSkins.pantherFaceMap,
        doctor_strange: charSkins.strangeFaceMap,
        captain_marvel: charSkins.marvelFaceMap,
        black_widow: charSkins.widowFaceMap,
        vision: charSkins.visionFaceMap,
        wolverine: charSkins.wolverineFaceMap,
        deadpool: charSkins.deadpoolFaceMap,
        star_lord: charSkins.starLordMaskMap,
        loki: charSkins.lokiFaceMap,
        magneto: charSkins.magnetoFaceMap,
        winter_soldier: charSkins.buckyFaceMap,
      };
      const headTex = headTexMap[spec.id] ?? charSkins.capFaceMap;
      const customHeadMat = new THREE.MeshStandardMaterial({
        map: headTex,
        normalMap:
          spec.id === 'spider_man'
            ? charSkins.spideyFaceNormal
            : spec.id === 'black_panther'
              ? charSkins.pantherSuitNormal
              : charSkins.humanSkinNormal,
        normalScale: new THREE.Vector2(0.74, 0.74),
        roughness: spec.id === 'star_lord' || spec.id === 'vision' ? 0.34 : 0.52,
        metalness: spec.id === 'star_lord' ? 0.72 : spec.id === 'vision' ? 0.38 : 0.04,
      });
      const hasExposedFaceSkin =
        spec.id === 'doctor_strange' ||
        spec.id === 'captain_marvel' ||
        spec.id === 'black_widow' ||
        spec.id === 'wolverine' ||
        spec.id === 'loki' ||
        spec.id === 'magneto' ||
        spec.id === 'winter_soldier';
      if (hasExposedFaceSkin) {
        enhanceSubsurfaceSkinMaterial(customHeadMat, '#b8422b', 0.28);
      } else {
        enhanceHeroRimMaterial(customHeadMat, isDarkHero ? '#94a3b8' : palette.emissive, isDarkHero ? 0.3 : 0.22, 2.8);
      }
      this.disposables.push(customHeadMat);
      this.flashMeshes.push(customHeadMat);

      const slimWoman = spec.id === 'captain_marvel' || spec.id === 'black_widow';
      const chestScale: [number, number, number] = slimWoman ? [0.9, 0.92, 0.9] : [1, 1, 1];
      addMesh(chest, chestGeo.clone(), primaryMat, [0, 0.06, 0.01], [0, 0, 0], chestScale);
      addMesh(spine, absGeo.clone(), primaryMat, [0, 0.105, 0.004], [0, 0, 0], slimWoman ? [0.88, 1, 0.88] : [1, 1, 1]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.144, 0.15, 0.15, 20), primaryMat, [0, 0.03, 0], [0, 0, 0], [1.12, 1, 0.84]);
      addMesh(pelvis, new THREE.CylinderGeometry(0.154, 0.156, 0.052, 20), leatherMat, [0, 0.095, 0], [0, 0, 0], [1.12, 1, 0.84]);
      addMesh(head, createSculptedHeadGeo(slimWoman ? 0.68 : 0.74, 1.0), customHeadMat);

      if (spec.id === 'spider_man') {
        for (const [wx, wy, rz] of [
          [-0.08, 0.16, 0.55],
          [0.08, 0.16, -0.55],
          [-0.07, 0.07, 0.88],
          [0.07, 0.07, -0.88],
        ] as Array<[number, number, number]>) {
          addMesh(chest, createHairLockGeo([[wx, wy, -0.11], [wx * 3.8, wy + 0.22, -0.22], [wx * 5.2, wy - 0.15, -0.14]], 0.016), secondaryMat);
        }
      } else if (spec.id === 'black_panther') {
        addMesh(head, new THREE.ConeGeometry(0.022, 0.05, 6), primaryMat, [-0.074, 0.205, 0.01], [0, 0, 0.25]);
        addMesh(head, new THREE.ConeGeometry(0.022, 0.05, 6), primaryMat, [0.074, 0.205, 0.01], [0, 0, -0.25]);
        for (let i = -3; i <= 3; i++) {
          const ang = i * 0.26;
          addMesh(chest, new THREE.ConeGeometry(0.009, 0.036, 6), secondaryMat, [Math.sin(ang) * 0.105, 0.175 - Math.cos(ang) * 0.03, 0.128], [Math.PI, 0, ang * 0.4]);
        }
      } else if (spec.id === 'doctor_strange') {
        addMesh(chest, new THREE.CylinderGeometry(0.042, 0.042, 0.02, 16), secondaryMat, [0, 0.135, 0.146], [Math.PI / 2, 0, 0]);
        addMesh(chest, new THREE.SphereGeometry(0.014, 10, 8), emissiveMat, [0, 0.135, 0.156]);
        addMesh(chest, createDrapedHoodGeo(), new THREE.MeshStandardMaterial({ color: '#8f1d1d', normalMap: detailTex.clothNormalMap, roughness: 0.78 }), [0, -0.04, -0.02], [-0.2, 0, 0]);
        addMesh(head, createHairCapGeo(1.0), hairMat, [0, 0, 0], [-0.14, 0, 0]);
        for (const hx of [-0.048, 0, 0.048]) {
          addMesh(head, createHairLockGeo([[hx, 0.17, 0.04], [hx, 0.11, -0.08], [hx, 0.02, -0.1]], 0.015), hairMat);
        }
        const mRingGeo = new THREE.TorusGeometry(0.115, 0.01, 6, 20);
        this.disposables.push(mRingGeo);
        const lM = addMesh(leftHand, mRingGeo.clone(), emissiveMat, [0, -0.05, 0.06]);
        const rM = addMesh(rightHand, mRingGeo.clone(), emissiveMat, [0, -0.05, 0.06]);
        this.chaosRings.push(lM, rM);
        this.handGlowProps.push(lM, rM);
      } else if (spec.id === 'captain_marvel') {
        addMesh(chest, createEightPointStarGeo(0.072, 0.028, 0.02), secondaryMat, [0, 0.11, 0.142]);
        addMesh(head, createHairCapGeo(0.98), hairMat, [0, 0, 0], [-0.12, 0, 0]);
        for (const pts of [
          [[-0.072, 0.16, 0.02], [-0.098, 0.02, -0.07], [-0.082, -0.14, -0.11]],
          [[0.072, 0.16, 0.02], [0.098, 0.02, -0.07], [0.082, -0.14, -0.11]],
          [[0, 0.18, -0.04], [0, 0.02, -0.11], [0, -0.16, -0.13]],
        ] as Array<Array<[number, number, number]>>) {
          addMesh(head, createHairLockGeo(pts, 0.016), hairMat);
        }
      } else if (spec.id === 'black_widow') {
        addMesh(head, createHairCapGeo(0.98), hairMat, [0, 0, 0], [-0.12, 0, 0]);
        for (const pts of [
          [[-0.072, 0.16, 0.02], [-0.094, 0.03, -0.065], [-0.082, -0.12, -0.095]],
          [[0.072, 0.16, 0.02], [0.094, 0.03, -0.065], [0.082, -0.12, -0.095]],
          [[0, 0.18, -0.04], [0, 0.03, -0.1], [0, -0.14, -0.12]],
        ] as Array<Array<[number, number, number]>>) {
          addMesh(head, createHairLockGeo(pts, 0.015), hairMat);
        }
        addMesh(leftForearm, new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12), secondaryMat, [0, -0.19, 0]);
        addMesh(rightForearm, new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12), secondaryMat, [0, -0.19, 0]);
      } else if (spec.id === 'vision') {
        addMesh(head, new THREE.OctahedronGeometry(0.016, 0), emissiveMat, [0, 0.158, 0.102]);
        addMesh(chest, new THREE.OctahedronGeometry(0.04, 0), secondaryMat, [0, 0.11, 0.142]);
      } else if (spec.id === 'wolverine') {
        const finShape = new THREE.Shape();
        finShape.moveTo(0, 0);
        finShape.lineTo(0.046, 0.165);
        finShape.lineTo(-0.022, 0.13);
        finShape.lineTo(-0.036, 0.01);
        finShape.closePath();
        const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.014, bevelEnabled: false });
        this.disposables.push(finGeo);
        const blackMat = new THREE.MeshStandardMaterial({ color: '#111622', roughness: 0.55 });
        this.disposables.push(blackMat);
        addMesh(head, finGeo.clone(), blackMat, [-0.094, 0.13, 0.025], [0, 0.3, 0.38]);
        addMesh(head, finGeo.clone(), blackMat, [0.094, 0.13, 0.025], [0, -0.3, -0.38], [-1, 1, 1]);
      } else if (spec.id === 'deadpool') {
        const scabbardMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.5 });
        this.disposables.push(scabbardMat);
        addMesh(chest, new THREE.CylinderGeometry(0.014, 0.014, 0.72, 8), scabbardMat, [0, 0.14, -0.15], [0, 0, 0.58]);
        addMesh(chest, new THREE.CylinderGeometry(0.014, 0.014, 0.72, 8), scabbardMat, [0, 0.14, -0.16], [0, 0, -0.58]);
      } else if (spec.id === 'loki') {
        const goldHornMat = new THREE.MeshStandardMaterial({ color: '#d4a334', metalness: 0.68, roughness: 0.26 });
        enhanceHeroRimMaterial(goldHornMat, '#fef08a', 0.22, 3.0);
        this.disposables.push(goldHornMat);
        addMesh(head, createHairCapGeo(1.0), hairMat, [0, 0, 0], [-0.14, 0, 0]);
        addMesh(head, createHairLockGeo([[-0.072, 0.175, 0.05], [-0.115, 0.32, 0.08], [-0.075, 0.42, -0.04]], 0.015), goldHornMat);
        addMesh(head, createHairLockGeo([[0.072, 0.175, 0.05], [0.115, 0.32, 0.08], [0.075, 0.42, -0.04]], 0.015), goldHornMat);
      } else if (spec.id === 'magneto') {
        const magHornMat = new THREE.MeshStandardMaterial({ color: '#991b1b', metalness: 0.62, roughness: 0.28 });
        enhanceHeroRimMaterial(magHornMat, palette.emissive, 0.24, 3.0);
        this.disposables.push(magHornMat);
        addMesh(head, new THREE.TorusGeometry(0.11, 0.016, 8, 20, Math.PI * 1.15), magHornMat, [0, 0.13, 0.015], [0.3, 0, -0.22]);
      } else if (spec.id === 'winter_soldier') {
        addMesh(head, createHairCapGeo(1.0), hairMat, [0, 0, 0], [-0.14, 0, 0]);
        for (const hx of [-0.048, 0, 0.048]) {
          addMesh(head, createHairLockGeo([[hx, 0.17, 0.035], [hx, 0.07, -0.085], [hx, -0.04, -0.11]], 0.016), hairMat);
        }
      }

      const leftArmMat =
        spec.id === 'winter_soldier'
          ? secondaryMat
          : spec.id === 'wolverine'
            ? skinMat
            : primaryMat;
      const rightArmMat = spec.id === 'wolverine' ? skinMat : primaryMat;

      addMesh(leftShoulder, pauldronGeo.clone(), spec.id === 'wolverine' ? new THREE.MeshStandardMaterial({ color: '#1e3a8a' }) : spec.id === 'winter_soldier' ? secondaryMat : primaryMat, [0.02, 0.01, 0], [0, 0, -0.35], [1.1, 0.9, 1.0]);
      addMesh(rightShoulder, pauldronGeo.clone(), spec.id === 'wolverine' ? new THREE.MeshStandardMaterial({ color: '#1e3a8a' }) : primaryMat, [-0.02, 0.01, 0], [0, 0, 0.35], [1.1, 0.9, 1.0]);
      if (spec.id === 'winter_soldier') {
        addMesh(leftShoulder, createFivePointStarGeo(0.036, 0.015, 0.012), new THREE.MeshStandardMaterial({ color: '#dc2626' }), [0.075, 0.03, 0.03], [0, Math.PI / 2, 0]);
      }
      addMesh(leftUpperArm, upperArmShellGeo.clone(), leftArmMat, [0, -0.02, 0], [0, 0, 0], slimWoman ? [0.88, 1, 0.88] : [1, 1, 1]);
      addMesh(rightUpperArm, upperArmShellGeo.clone(), rightArmMat, [0, -0.02, 0], [0, 0, 0], slimWoman ? [0.88, 1, 0.88] : [1, 1, 1]);
      addMesh(leftForearm, forearmGeo.clone(), leftArmMat, [0, 0, 0], [0, 0, 0], slimWoman ? [0.88, 1, 0.88] : [1, 1, 1]);
      addMesh(rightForearm, forearmGeo.clone(), rightArmMat, [0, 0, 0], [0, 0, 0], slimWoman ? [0.88, 1, 0.88] : [1, 1, 1]);
      addSculptedHandGroup(leftHand, leftArmMat, secondaryMat, leatherMat, 1, this.disposables, slimWoman ? 0.88 : 1.0);
      addSculptedHandGroup(rightHand, rightArmMat, secondaryMat, leatherMat, -1, this.disposables, slimWoman ? 0.88 : 1.0);
      addMesh(leftThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0], [0, 0, 0], slimWoman ? [0.9, 1, 0.9] : [1, 1, 1]);
      addMesh(rightThigh, thighShellGeo.clone(), primaryMat, [0, -0.03, 0], [0, 0, 0], slimWoman ? [0.9, 1, 0.9] : [1, 1, 1]);
      addMesh(leftShin, shinGeo.clone(), primaryMat, [0, 0, 0], [0, 0, 0], slimWoman ? [0.9, 1, 0.9] : [1, 1, 1]);
      addMesh(rightShin, shinGeo.clone(), primaryMat, [0, 0, 0], [0, 0, 0], slimWoman ? [0.9, 1, 0.9] : [1, 1, 1]);
      addMesh(leftShin, kneeGeo.clone(), secondaryMat, [0, -0.01, 0.056]);
      addMesh(rightShin, kneeGeo.clone(), secondaryMat, [0, -0.01, 0.056]);
      addMesh(leftFoot, bootGeo.clone(), leatherMat, [0, -0.03, 0.04], [0, 0, 0], slimWoman ? [0.9, 0.95, 0.95] : [1, 1, 1]);
      addMesh(rightFoot, bootGeo.clone(), leatherMat, [0, -0.03, 0.04], [0, 0, 0], slimWoman ? [0.9, 0.95, 0.95] : [1, 1, 1]);
    }

    // 5. Skinned 3-Bone Flowing Cloak / Coat
    if (palette.capeColor) {
      const capeMat = new THREE.MeshStandardMaterial({
        color:
          spec.id === 'doctor_doomsday'
            ? skin === 'classic'
              ? '#ffffff'
              : palette.capeColor
            : palette.capeColor,
        map: spec.id === 'doctor_doomsday' ? charSkins.doomCloakMap : null,
        normalMap: spec.id === 'doctor_doomsday' ? charSkins.doomCloakNormal : detailTex.clothNormalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.72,
        metalness: 0.06,
        side: THREE.DoubleSide,
      });
      enhanceHeroRimMaterial(capeMat, palette.emissive, 0.24, 3.2);
      this.disposables.push(capeMat);

      const capeRoot = new THREE.Bone();
      capeRoot.position.set(0, 0.21, -0.14);
      const capeMid = new THREE.Bone();
      capeMid.position.set(0, -0.66, 0);
      const capeTip = new THREE.Bone();
      capeTip.position.set(0, -0.66, 0);
      capeRoot.add(capeMid);
      capeMid.add(capeTip);
      chest.add(capeRoot);

      capeRoot.updateMatrixWorld(true);
      this.capeBones = [capeRoot, capeMid, capeTip];
      this.capeSkeleton = new THREE.Skeleton(this.capeBones);

      const capeMesh = new THREE.SkinnedMesh(SHARED_SKINNED_CAPE_GEO, capeMat);
      capeMesh.position.set(0, 0.21, -0.14);
      capeMesh.castShadow = true;
      capeMesh.frustumCulled = false;
      chest.add(capeMesh);
      capeMesh.bind(this.capeSkeleton);
    }

    // 6. Sculpted Weapons
    this.weaponPivot = new THREE.Group();
    rightHand.add(this.weaponPivot);
    if (spec.weapon === 'hammer') {
      if (spec.id === 'thanos') {
        // Thanos Double-Edged Helicopter War Blade
        addMesh(this.weaponPivot, new THREE.CylinderGeometry(0.022, 0.022, 1.38, 10), secondaryMat, [0, -0.04, 0.12], [Math.PI / 2, 0, 0]);
        addMesh(this.weaponPivot, new THREE.BoxGeometry(0.018, 0.14, 0.56), secondaryMat, [0, -0.04, 0.56]);
        addMesh(this.weaponPivot, new THREE.BoxGeometry(0.018, 0.14, 0.56), secondaryMat, [0, -0.04, -0.32]);
      } else {
        // Stormbreaker: Curved Gnarled Groot-Wood Handle + Sculpted Bearded Axe Blade
        const grootWoodMat = new THREE.MeshStandardMaterial({
          color: '#5c3a21',
          normalMap: detailTex.leatherNormalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: detailTex.leatherRoughnessMap,
          roughness: 0.82,
          metalness: 0.04,
        });
        this.disposables.push(grootWoodMat);
        const handleGeo = createHairLockGeo([[0, -0.04, -0.05], [0.02, -0.03, 0.35], [-0.015, -0.04, 0.76]], 0.024);
        addMesh(this.weaponPivot, handleGeo, grootWoodMat);

        const axeShape = new THREE.Shape();
        axeShape.moveTo(0, -0.06);
        axeShape.lineTo(0.14, -0.16);
        axeShape.quadraticCurveTo(0.2, 0, 0.14, 0.17);
        axeShape.lineTo(0, 0.07);
        axeShape.lineTo(-0.09, 0.07);
        axeShape.lineTo(-0.09, -0.06);
        axeShape.closePath();
        const axeHeadGeo = new THREE.ExtrudeGeometry(axeShape, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012 });
        axeHeadGeo.center();
        axeHeadGeo.rotateY(Math.PI / 2);
        addMesh(this.weaponPivot, axeHeadGeo, secondaryMat, [-0.015, -0.04, 0.74]);
      }
    } else if (spec.weapon === 'shield') {
      const shieldTex = createShieldTexture();
      const shieldMat = new THREE.MeshStandardMaterial({
        map: shieldTex,
        metalness: 0.65,
        roughness: 0.24,
      });
      enhanceHeroRimMaterial(shieldMat, palette.emissive, 0.24, 3.0);
      this.disposables.push(shieldMat);
      this.armShieldMesh = addMesh(
        leftForearm,
        createVibraniumShieldGeo(),
        shieldMat,
        [0.095, -0.15, 0.04],
        [0, 0, -Math.PI / 2],
      );
    } else if (spec.weapon === 'claws') {
      // 3 Gleaming Adamantium / Vibranium / Symbiote Claws on each hand!
      const clawMat = spec.id === 'venom' ? primaryMat : secondaryMat;
      for (const ox of [-0.022, 0, 0.022]) {
        const clawGeo = new THREE.ConeGeometry(0.0085, spec.id === 'wolverine' ? 0.28 : 0.16, 6);
        clawGeo.rotateX(Math.PI / 2);
        addMesh(leftHand, clawGeo.clone(), clawMat, [ox, -0.065, 0.12]);
        addMesh(rightHand, clawGeo.clone(), clawMat, [ox, -0.065, 0.12]);
      }
    } else if (spec.weapon === 'dual_blades') {
      const bladeLen = spec.id === 'deadpool' ? 0.62 : spec.id === 'loki' ? 0.42 : 0.38;
      const bladeMat = secondaryMat;
      addMesh(leftHand, new THREE.BoxGeometry(0.016, 0.032, bladeLen), bladeMat, [0, -0.06, bladeLen * 0.48]);
      addMesh(rightHand, new THREE.BoxGeometry(0.016, 0.032, bladeLen), bladeMat, [0, -0.06, bladeLen * 0.48]);
    } else if (spec.id === 'star_lord') {
      // Star-Lord Dual Element Blasters
      addMesh(leftHand, new THREE.BoxGeometry(0.038, 0.065, 0.24), secondaryMat, [0, -0.055, 0.11]);
      addMesh(rightHand, new THREE.BoxGeometry(0.038, 0.065, 0.24), secondaryMat, [0, -0.055, 0.11]);
    } else if (spec.weapon === 'repulsors') {
      const lEmit = addMesh(leftHand, new THREE.CylinderGeometry(0.026, 0.026, 0.02, 12), emissiveMat, [0, -0.055, 0.045], [Math.PI / 2, 0, 0]);
      const rEmit = addMesh(rightHand, new THREE.CylinderGeometry(0.026, 0.026, 0.02, 12), emissiveMat, [0, -0.055, 0.045], [Math.PI / 2, 0, 0]);
      this.handGlowProps.push(lEmit, rEmit);
    } else if (spec.weapon === 'chaos_orbs' || spec.weapon === 'cosmic_staff') {
      const lOrb = addMesh(leftHand, new THREE.IcosahedronGeometry(0.045, 1), emissiveMat, [0, -0.055, 0.05]);
      const rOrb = addMesh(rightHand, new THREE.IcosahedronGeometry(0.045, 1), emissiveMat, [0, -0.055, 0.05]);
      this.handGlowProps.push(lOrb, rOrb);
    }

    // 7. Swept Energy Weapon Trail Ribbon
    const vertCount = TRAIL_SEGMENTS * 2;
    this.ribbonPositions = new Float32Array(vertCount * 3);
    const ribbonIndices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      ribbonIndices.push(a, b, c, b, d, c);
    }
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(this.ribbonPositions, 3));
    ribbonGeo.setIndex(ribbonIndices);

    const ribbonMat = new THREE.MeshBasicMaterial({
      color: spec.palette.emissive,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    this.ribbonMesh.frustumCulled = false;
    this.ribbonMesh.visible = false;
    this.rootGroup.add(this.ribbonMesh);
    this.disposables.push(ribbonGeo, ribbonMat);

    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      this.ribbonHistory.push(new THREE.Vector3());
    }

    // 8. Ground Contact Shadow Plane
    const shadowGeo = new THREE.PlaneGeometry(1.85, 1.85);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowSprite,
      transparent: true,
      depthWrite: false,
      opacity: 0.56,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.02;
    this.rootGroup.add(this.contactShadow);
    this.disposables.push(shadowGeo, shadowMat);

    // 9. Character-Specific Block Shield Visual (Mystic Mandalas, Vibranium Barriers, Tech Shields)
    const domeGeo =
      spec.powerArchetype === 'mystic'
        ? new THREE.TorusGeometry(0.68, 0.036, 8, 28)
        : new THREE.SphereGeometry(1.02, 18, 14);
    const shieldColor =
      spec.id === 'doctor_strange'
        ? '#f59e0b'
        : spec.id === 'scarlet_mystic'
          ? '#fb7185'
          : spec.id === 'doctor_doomsday'
            ? '#22c55e'
            : spec.id === 'magneto'
              ? '#c084fc'
              : spec.palette.emissive;
    const domeMat = new THREE.MeshBasicMaterial({
      color: shieldColor,
      transparent: true,
      opacity: spec.powerArchetype === 'mystic' ? 0.65 : 0.24,
      wireframe: spec.powerArchetype !== 'mystic',
      depthWrite: false,
    });
    this.blockDome = new THREE.Mesh(domeGeo, domeMat);
    this.blockDome.position.set(0, 1.15, spec.powerArchetype === 'mystic' ? 0.45 : 0);
    this.blockDome.visible = false;
    this.rootGroup.add(this.blockDome);
    this.disposables.push(domeGeo, domeMat);
    this.shieldVisualMesh = this.blockDome;

    if (spec.powerArchetype === 'mystic') {
      const innerMandalaGeo = new THREE.RingGeometry(0.32, 0.42, 6);
      const innerMat = new THREE.MeshBasicMaterial({
        color: shieldColor,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const innerMandala = new THREE.Mesh(innerMandalaGeo, innerMat);
      this.blockDome.add(innerMandala);
      this.disposables.push(innerMandalaGeo, innerMat);
    }

    // 9B. Hero-Specific Flight Thruster / Aura VFX Group
    this.flightFxGroup = new THREE.Group();
    this.flightFxGroup.visible = false;
    this.rigGroup.add(this.flightFxGroup);

    if (spec.flightStyle === 'repulsors') {
      const coneGeo = new THREE.ConeGeometry(0.068, 0.42, 10, 1, true);
      coneGeo.translate(0, -0.21, 0);
      const coneMat = new THREE.MeshBasicMaterial({
        color: spec.palette.emissive,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposables.push(coneGeo, coneMat);
      for (const foot of [leftFoot, rightFoot]) {
        const jet = new THREE.Mesh(coneGeo, coneMat);
        jet.position.set(0, -0.08, 0.03);
        jet.visible = false;
        foot.add(jet);
        this.flightBurners.push(jet);
      }
      for (const hand of [leftHand, rightHand]) {
        const palmJet = new THREE.Mesh(coneGeo, coneMat);
        palmJet.scale.set(0.45, 0.4, 0.45);
        palmJet.position.set(0, -0.06, 0.02);
        palmJet.visible = false;
        hand.add(palmJet);
        this.flightBurners.push(palmJet);
      }
    } else if (spec.flightStyle === 'lightning' || spec.flightStyle === 'chaos' || spec.flightStyle === 'grav') {
      const auraColor =
        spec.flightStyle === 'lightning'
          ? '#60a5fa'
          : spec.flightStyle === 'chaos'
            ? spec.palette.emissive
            : '#4ade80';
      const ringGeo1 = new THREE.TorusGeometry(0.5, 0.015, 8, 28);
      const ringGeo2 = new THREE.TorusGeometry(0.34, 0.012, 8, 24);
      const auraMat = new THREE.MeshBasicMaterial({
        color: auraColor,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposables.push(ringGeo1, ringGeo2, auraMat);
      const r1 = new THREE.Mesh(ringGeo1, auraMat);
      r1.rotation.x = Math.PI / 2;
      r1.position.y = 0.08;
      const r2 = new THREE.Mesh(ringGeo2, auraMat);
      r2.rotation.x = Math.PI / 2;
      r2.position.y = 0.24;
      this.flightFxGroup.add(r1, r2);
      this.flightSpinners.push(r1, r2);
    }

    // 9C. Tactical Restraint Group (Spider-Man Web Snare, Symbiote Bind, Strange Portal Lock, Gravity Cage)
    this.restraintGroup = new THREE.Group();
    this.restraintGroup.visible = false;
    chest.add(this.restraintGroup);
    const bandGeo = new THREE.TorusGeometry(0.31, 0.016, 6, 20);
    this.disposables.push(bandGeo);
    for (let b = 0; b < 5; b++) {
      const bMat = new THREE.MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.9 });
      const ring = new THREE.Mesh(bandGeo, bMat);
      ring.position.set(0, -0.08 + b * 0.075, 0);
      ring.rotation.set(Math.PI / 2 + (b % 2 === 0 ? 0.38 : -0.38), (b - 2) * 0.22, 0);
      this.restraintGroup.add(ring);
      this.restraintRings.push(ring);
      this.disposables.push(bMat);
    }

    // 9D. Held Ground Pickup Group (attached to rightHand when player/AI grabs arena debris)
    this.heldPickupGroup = new THREE.Group();
    this.heldPickupGroup.visible = false;
    this.heldPickupGroup.position.set(0, -0.07, 0.14);
    rightHand.add(this.heldPickupGroup);

    // 9E. Character-Exclusive 3D Entrance & Exit Aura Props
    this.auraController = createCharacterAuraRig(
      spec,
      this.bones,
      this.rootGroup,
      this.disposables,
      this.ironArmorPieces,
      this.armShieldMesh,
    );

    // 10. Weapon-Style AnimationMixer & Character-Unique Entrance/Exit Clips
    const clipSet = {
      ...STYLE_CLIPS[spec.weapon],
      entrance: buildUniqueEntranceClip(spec.id),
      victory: buildUniqueExitClip(spec.id),
    };
    this.mixer = new THREE.AnimationMixer(this.rigGroup);
    this.actions = {} as Record<ClipKey, THREE.AnimationAction>;
    (Object.keys(clipSet) as ClipKey[]).forEach((key) => {
      const action = this.mixer.clipAction(clipSet[key]);
      if (
        key === 'idle' ||
        key === 'move' ||
        key === 'fly' ||
        key === 'block' ||
        key === 'stunned' ||
        key === 'groggy'
      ) {
        action.loop = THREE.LoopRepeat;
      } else {
        action.loop = THREE.LoopOnce;
        action.clampWhenFinished = true;
      }
      this.actions[key] = action;
    });
    this.actions.idle.play();
  }

  public setEntranceProgress(t: number, timeSec: number): void {
    this.auraController.setEntranceProgress(t, timeSec);
  }

  public setExitProgress(t: number, timeSec: number): void {
    this.auraController.setExitProgress(t, timeSec);
  }

  public clearAuraProps(): void {
    this.auraController.clearAuraProps();
  }

  /**
   * Renders persistent battle damage onto a hit body zone:
   * - Metal armor: dark fracture shards; once broken (severity 2), crimson blood drips & stains the wound.
   * - Tactical suit: torn/ripped fabric gashes; once ripped (severity 2), bleeding wound streaks appear.
   * - Unarmored flesh ('none'): immediate bleeding lacerations & dripping blood streaks stay on the hit bone.
   */
  public applyZoneDamage(zone: ArmorZone, protection: ArmorProtection, severity: 1 | 2): void {
    const key = `${zone}-${severity}`;
    if (this.zoneDamageSeen.has(key)) return;
    this.zoneDamageSeen.add(key);

    const bone =
      zone === 'head' ? this.bones.head : zone === 'chest' ? this.bones.chest : this.bones.pelvis;
    const zOffset = zone === 'head' ? 0.108 : zone === 'chest' ? 0.156 : 0.144;
    const yBase = zone === 'head' ? 0.08 : zone === 'chest' ? 0.08 : 0.02;

    if (protection !== 'none' && severity === 1) {
      // Torn suit gash or cracked metal fracture plate
      const breakGeo = new THREE.BoxGeometry(0.11, 0.032, 0.022);
      const breakMat = new THREE.MeshStandardMaterial({
        color: protection === 'metal_armor' ? '#1e293b' : '#0f172a',
        metalness: protection === 'metal_armor' ? 0.85 : 0.1,
        roughness: protection === 'metal_armor' ? 0.3 : 0.85,
      });
      const gash = new THREE.Mesh(breakGeo, breakMat);
      gash.position.set(zone === 'chest' ? 0.05 : -0.02, yBase, zOffset);
      gash.rotation.z = 0.42;
      bone.add(gash);
      this.damageVisuals.push(gash);
      this.disposables.push(breakGeo, breakMat);
      return;
    }

    // Bleeding wound + dripping crimson blood streaks stuck to hit bone
    const bloodMat = new THREE.MeshStandardMaterial({
      color: '#7f1d1d',
      emissive: '#3b0505',
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.12,
    });
    const woundGeo = new THREE.CapsuleGeometry(0.018, 0.075, 4, 6);
    const wound = new THREE.Mesh(woundGeo, bloodMat);
    wound.position.set(zone === 'head' ? 0.035 : -0.04, yBase, zOffset);
    wound.rotation.z = -0.35;
    bone.add(wound);
    this.damageVisuals.push(wound);

    const dripGeo = new THREE.CapsuleGeometry(0.008, 0.095, 4, 6);
    const drip = new THREE.Mesh(dripGeo, bloodMat);
    drip.position.set(zone === 'head' ? 0.042 : -0.045, yBase - 0.065, zOffset - 0.004);
    bone.add(drip);
    this.damageVisuals.push(drip);
    this.disposables.push(woundGeo, dripGeo, bloodMat);
  }

  public resetBattleDamage(): void {
    this.zoneDamageSeen.clear();
    for (const m of this.damageVisuals) {
      m.parent?.remove(m);
    }
    this.damageVisuals.length = 0;
  }

  public setRestraintVisual(kind: 'web' | 'symbiote' | 'hex' | 'electric' | 'gravity' | null): void {
    this.activeRestraint = kind;
    this.restraintGroup.visible = kind !== null;
    if (!kind) return;
    const col =
      kind === 'web'
        ? '#f8fafc'
        : kind === 'symbiote'
          ? '#1e1b4b'
          : kind === 'hex'
            ? '#f43f5e'
            : kind === 'electric'
              ? '#38bdf8'
              : '#a855f7';
    for (const r of this.restraintRings) {
      (r.material as THREE.MeshBasicMaterial).color.set(col);
    }
  }

  public setHeldPickup(kind: GroundPickupKind | null): void {
    while (this.heldPickupGroup.children.length > 0) {
      const child = this.heldPickupGroup.children[0];
      this.heldPickupGroup.remove(child);
    }
    if (!kind) {
      this.heldPickupGroup.visible = false;
      return;
    }
    this.heldPickupGroup.visible = true;
    let geo: THREE.BufferGeometry;
    let mat: THREE.Material;
    if (kind === 'steel_beam') {
      geo = new THREE.BoxGeometry(0.95, 0.14, 0.16);
      mat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.7, roughness: 0.32 });
    } else if (kind === 'crystal_shard') {
      geo = new THREE.OctahedronGeometry(0.28, 0);
      mat = new THREE.MeshStandardMaterial({ color: '#38bdf8', metalness: 0.25, roughness: 0.22, emissive: '#0284c7', emissiveIntensity: 0.38 });
    } else if (kind === 'metal_crate') {
      geo = new THREE.BoxGeometry(0.46, 0.38, 0.44);
      mat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.65, roughness: 0.4 });
    } else {
      geo = new THREE.DodecahedronGeometry(0.28, 0);
      mat = new THREE.MeshStandardMaterial({ color: '#57534e', roughness: 0.85, metalness: 0.1 });
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    this.heldPickupGroup.add(mesh);
    this.disposables.push(geo, mat);
  }

  public setShieldTemporarilyThrown(duration: number): void {
    if (!this.armShieldMesh) return;
    this.armShieldMesh.visible = false;
    this.shieldReturnTimer = duration;
  }

  public setAnimationState(
    state: CombatState,
    attackId: AttackId | null,
    timeScale = 1,
    hitboxBone: 'rightHand' | 'leftHand' | 'rightFoot' | 'chest' | 'weapon' = 'rightHand',
    isFlying = false,
  ): void {
    let desired: ClipKey = 'idle';
    if (state === 'entrance') desired = 'entrance';
    else if (isFlying && (state === 'idle' || state === 'move' || state === 'jump')) desired = 'fly';
    else if (state === 'move') desired = 'move';
    else if (state === 'jump') desired = 'jump';
    else if (state === 'block' || state === 'blockstun') desired = 'block';
    else if (state === 'dodge' || state === 'tag_in' || state === 'tag_out') desired = 'dodge';
    else if (state === 'stunned') desired = 'stunned';
    else if (state === 'groggy') desired = 'groggy';
    else if (state === 'finisher') desired = 'finisher';
    else if (state === 'hitstun' || state === 'guard_break') desired = 'hitstun';
    else if (state === 'knockdown' || state === 'ko') desired = 'knockdown';
    else if (state === 'victory') desired = 'victory';
    else if (
      (state === 'attack_startup' || state === 'attack_active' || state === 'attack_recovery') &&
      attackId
    ) {
      desired = attackId;
    }

    this.activeAttackBone = hitboxBone;

    const showHandGlow =
      state === 'attack_startup' ||
      state === 'attack_active';
    for (const prop of this.handGlowProps) {
      prop.visible = showHandGlow;
    }

    if (desired !== this.activeClip) {
      const prev = this.actions[this.activeClip];
      const next = this.actions[desired];
      next.reset();
      next.setEffectiveTimeScale(timeScale);
      next.setEffectiveWeight(1);
      next.play();
      prev.crossFadeTo(next, 0.075, false);
      this.activeClip = desired;
    } else {
      this.actions[this.activeClip].setEffectiveTimeScale(timeScale);
    }

    const showTrail = state === 'attack_active';
    if (!showTrail) {
      this.ribbonMesh.visible = false;
      this.ribbonSampled = false;
    } else {
      this.ribbonMesh.visible = true;
    }
  }

  public triggerHitFlash(): void {
    this.flashTimer = 0.11;
    for (const mat of this.flashMeshes) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveIntensity = 0.9;
    }
  }

  public update(
    dt: number,
    facingYaw: number,
    airborneHeight: number,
    isBlocking: boolean,
    horizontalSpeed = 0,
    isFlying = false,
  ): void {
    this.mixer.update(dt);
    this.rigGroup.rotation.y = THREE.MathUtils.damp(this.rigGroup.rotation.y, facingYaw, 20, dt);

    // Aerodynamic forward tilt while flying
    const targetPitch = isFlying ? Math.min(0.32, 0.08 + Math.abs(horizontalSpeed) * 0.032) : 0;
    this.rigGroup.rotation.x = THREE.MathUtils.damp(this.rigGroup.rotation.x, targetPitch, 10, dt);

    // Flight Thruster Cones & Hover Aura Rings
    this.flightFxGroup.visible = isFlying;
    for (let i = 0; i < this.flightBurners.length; i++) {
      const b = this.flightBurners[i];
      b.visible = isFlying;
      if (isFlying) {
        const flicker = 0.85 + Math.sin(performance.now() * 0.04 + i * 2.1) * 0.25;
        const baseScale = i >= 2 ? 0.48 : 1.0;
        b.scale.set(baseScale, baseScale * flicker, baseScale);
      }
    }
    if (isFlying) {
      for (let i = 0; i < this.flightSpinners.length; i++) {
        this.flightSpinners[i].rotation.z += dt * (i === 0 ? 4.2 : -5.6);
      }
    }

    // Return Captain America's physical shield after throw completes
    if (this.shieldReturnTimer > 0) {
      this.shieldReturnTimer = Math.max(0, this.shieldReturnTimer - dt);
      if (this.shieldReturnTimer === 0 && this.armShieldMesh) {
        this.armShieldMesh.visible = true;
      }
    }

    // Iron Man dorsal nanotech wing flare during flight, jumps, dashes, or beams
    if (this.wingFlaps.length > 0) {
      const flare =
        isFlying ||
        airborneHeight > 0.1 ||
        this.activeClip === 'dodge' ||
        this.activeClip === 'special' ||
        this.activeClip === 'ultimate'
          ? 0.92
          : 0.25;
      for (let i = 0; i < this.wingFlaps.length; i++) {
        const sign = i % 2 === 0 ? 1 : -1;
        this.wingFlaps[i].rotation.z = THREE.MathUtils.damp(
          this.wingFlaps[i].rotation.z,
          sign * flare,
          14,
          dt,
        );
      }
    }

    // Scarlet Witch orbiting Chaos Magic hex rings
    for (let i = 0; i < this.chaosRings.length; i++) {
      this.chaosRings[i].rotation.z += dt * (i === 0 ? 5.5 : -5.5);
      this.chaosRings[i].rotation.x += dt * 3.2;
    }

    if (this.capeBones.length === 3) {
      this.capeTime += dt * (2.6 + Math.abs(horizontalSpeed) * 0.45 + (isFlying ? 1.8 : 0));
      const speedLift = Math.min(
        0.85,
        0.12 + Math.abs(horizontalSpeed) * 0.075 + airborneHeight * 0.2 + (isFlying ? 0.22 : 0),
      );
      const wave0 = Math.sin(this.capeTime) * 0.08;
      const wave1 = Math.sin(this.capeTime - 1.15) * (0.14 + Math.abs(horizontalSpeed) * 0.02);
      const wave2 = Math.sin(this.capeTime - 2.3) * (0.18 + Math.abs(horizontalSpeed) * 0.025);

      this.capeBones[0].rotation.x = THREE.MathUtils.damp(this.capeBones[0].rotation.x, speedLift + wave0, 10, dt);
      this.capeBones[1].rotation.x = THREE.MathUtils.damp(this.capeBones[1].rotation.x, wave1, 12, dt);
      this.capeBones[2].rotation.x = THREE.MathUtils.damp(this.capeBones[2].rotation.x, wave2, 12, dt);
    }

    if (this.ribbonMesh.visible) {
      this.getBoneWorldPosition(this.activeAttackBone, _v);
      this.rootGroup.worldToLocal(_v);
      this.bones.chest.getWorldPosition(_trailCenter);
      this.rootGroup.worldToLocal(_trailCenter);

      if (!this.ribbonSampled) {
        for (let i = 0; i < TRAIL_SEGMENTS; i++) {
          this.ribbonHistory[i].copy(_v);
        }
        this.ribbonSampled = true;
      } else {
        for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
          this.ribbonHistory[i].copy(this.ribbonHistory[i - 1]);
        }
        this.ribbonHistory[0].copy(_v);
      }

      for (let i = 0; i < TRAIL_SEGMENTS; i++) {
        const pt = this.ribbonHistory[i];
        const ageT = 1 - i / (TRAIL_SEGMENTS - 1);
        _v2.subVectors(pt, _trailCenter).normalize();
        const outerIdx = i * 6;
        const innerIdx = outerIdx + 3;
        const width = 0.26 * ageT;
        this.ribbonPositions[outerIdx] = pt.x + _v2.x * width;
        this.ribbonPositions[outerIdx + 1] = pt.y + _v2.y * width;
        this.ribbonPositions[outerIdx + 2] = pt.z + _v2.z * width;
        this.ribbonPositions[innerIdx] = pt.x - _v2.x * width * 0.7;
        this.ribbonPositions[innerIdx + 1] = pt.y - _v2.y * width * 0.7;
        this.ribbonPositions[innerIdx + 2] = pt.z - _v2.z * width * 0.7;
      }
      (this.ribbonMesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    this.contactShadow.position.y = Math.max(0.02, 0.02 - airborneHeight);
    const shadowScale = Math.max(0.45, 1 - airborneHeight * 0.14);
    this.contactShadow.scale.setScalar(shadowScale);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.56 * shadowScale;

    this.blockDome.visible = isBlocking;
    if (isBlocking) {
      if (this.spec.powerArchetype === 'mystic') {
        this.shieldVisualMesh.rotation.z += dt * 3.8;
      } else {
        this.blockDome.rotation.y += dt * 2.5;
      }
    }

    if (this.restraintGroup.visible && this.activeRestraint) {
      if (this.activeRestraint === 'hex' || this.activeRestraint === 'gravity' || this.activeRestraint === 'electric') {
        this.restraintGroup.rotation.y += dt * 5.2;
      } else {
        this.restraintGroup.rotation.y = Math.sin(performance.now() * 0.008) * 0.14;
      }
    }

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      if (this.flashTimer === 0) {
        for (const mat of this.flashMeshes) {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
    }
  }

  public getBoneWorldPosition(
    boneKey: 'rightHand' | 'leftHand' | 'rightFoot' | 'chest' | 'weapon' | 'head',
    out: THREE.Vector3,
  ): THREE.Vector3 {
    if (boneKey === 'weapon') {
      this.weaponPivot.getWorldPosition(out);
    } else {
      this.bones[boneKey].getWorldPosition(out);
    }
    return out;
  }

  public getHurtCenter(out: THREE.Vector3): THREE.Vector3 {
    this.bones.chest.getWorldPosition(_v);
    out.copy(_v);
    return out;
  }

  public getHurtZones(headOut: THREE.Vector3, chestOut: THREE.Vector3, pelvisOut: THREE.Vector3): void {
    this.bones.head.getWorldPosition(headOut);
    this.bones.chest.getWorldPosition(chestOut);
    this.bones.pelvis.getWorldPosition(pelvisOut);
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
