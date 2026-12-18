import * as THREE from 'three';
import type { FighterId, FighterSpec } from '../types';

export interface AuraBoneRefs {
  pelvis: THREE.Bone;
  spine: THREE.Bone;
  chest: THREE.Bone;
  head: THREE.Bone;
  leftUpperArm: THREE.Bone;
  leftForearm: THREE.Bone;
  leftHand: THREE.Bone;
  rightUpperArm: THREE.Bone;
  rightForearm: THREE.Bone;
  rightHand: THREE.Bone;
  leftThigh: THREE.Bone;
  leftShin: THREE.Bone;
  rightThigh: THREE.Bone;
  rightShin: THREE.Bone;
}

export interface IronArmorPiece {
  mesh: THREE.Object3D;
  restPos: THREE.Vector3;
  restRot: THREE.Euler;
  flyOffset: THREE.Vector3;
  spinOffset: THREE.Euler;
  startT: number;
  endT: number;
}

export interface AuraRigController {
  setEntranceProgress: (t: number, timeSec: number) => void;
  setExitProgress: (t: number, timeSec: number) => void;
  clearAuraProps: () => void;
}

type ClipTrackSpec = {
  bone: keyof AuraBoneRefs;
  times: number[];
  rotations?: Array<[number, number, number]>;
  positions?: Array<[number, number, number]>;
};

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

function quatArray(keyframes: Array<[number, number, number]>): number[] {
  const out: number[] = [];
  for (const [rx, ry, rz] of keyframes) {
    _e.set(rx, ry, rz, 'XYZ');
    _q.setFromEuler(_e);
    out.push(_q.x, _q.y, _q.z, _q.w);
  }
  return out;
}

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

const STANCE_PELVIS: [number, number, number] = [0.06, -0.56, 0];
const STANCE_SPINE: [number, number, number] = [0.16, 0.18, 0];
const STANCE_L_ARM: [number, number, number] = [-0.94, 0.36, 0.34];
const STANCE_R_ARM: [number, number, number] = [-0.76, -0.28, -0.38];

/**
 * 20 completely distinct, non-repeated entrance skeletal animations.
 */
export function buildUniqueEntranceClip(id: FighterId): THREE.AnimationClip {
  switch (id) {
    case 'iron_vanguard':
      // Arms spread wide & chest thrust forward as Mark-85 armor plates snap onto Stark undersuit
      return makeClip('ent_iron_vanguard', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.45, 1.15, 1.5, 1.75],
          positions: [[0, 1.04, 0], [0, 1.12, 0], [0, 1.06, 0], [0, 0.96, 0], [0, 1.0, 0]],
          rotations: [[0, 0, 0], [-0.06, 0, 0], [0, 0, 0], [0.08, -0.35, 0], STANCE_PELVIS],
        },
        {
          bone: 'spine',
          times: [0, 0.55, 1.2, 1.75],
          rotations: [[0.08, 0, 0], [-0.24, 0, 0], [-0.1, 0, 0], STANCE_SPINE],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.55, 1.2, 1.75],
          rotations: [[-0.2, 0, 0.3], [-0.35, 0, 1.15], [-0.95, 0.25, 0.65], STANCE_L_ARM],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.55, 1.2, 1.75],
          rotations: [[-0.2, 0, -0.3], [-0.35, 0, -1.15], [-0.95, -0.25, -0.65], STANCE_R_ARM],
        },
        {
          bone: 'head',
          times: [0, 0.9, 1.35, 1.75],
          rotations: [[0.18, 0, 0], [0.05, 0, 0], [-0.18, 0.2, 0], [-0.14, 0.28, 0]],
        },
      ]);

    case 'doctor_doomsday':
      // Majestic levitated sky-descent with arms crossed imperiously while Doombots bow
      return makeClip('ent_doctor_doomsday', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.9, 1.4, 1.75],
          positions: [[0, 1.06, 0], [0, 1.03, 0], [0, 1.01, 0], [0, 1.01, 0]],
          rotations: [[0, 0.12, 0], [0, 0.08, 0], [0, -0.14, 0], [0, -0.24, 0]],
        },
        {
          bone: 'spine',
          times: [0, 1.0, 1.75],
          rotations: [[-0.08, 0, 0], [-0.04, 0, 0], [0.05, 0.1, 0]],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.95, 1.45, 1.75],
          rotations: [[-0.95, -0.55, 0.15], [-0.95, -0.55, 0.15], [-0.65, 0.2, 0.45], [-0.55, 0.25, 0.42]],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.95, 1.45, 1.75],
          rotations: [[-0.95, 0.55, -0.15], [-0.95, 0.55, -0.15], [-0.85, -0.15, -0.35], [-0.95, -0.15, -0.32]],
        },
        {
          bone: 'leftForearm',
          times: [0, 1.05, 1.75],
          rotations: [[-1.6, 0, -0.4], [-1.6, 0, -0.4], [-1.35, 0, -0.15]],
        },
        {
          bone: 'rightForearm',
          times: [0, 1.05, 1.75],
          rotations: [[-1.6, 0, 0.4], [-1.6, 0, 0.4], [-1.25, 0, 0.15]],
        },
      ]);

    case 'spider_man':
      // Swings in hanging on web-line -> mid-air tuck flip -> signature 3-point spider perch crouch!
      return makeClip('ent_spider_man', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.55, 0.95, 1.38, 1.75],
          positions: [[0, 1.02, 0], [0, 1.15, 0], [0, 0.62, 0], [0, 0.72, 0], [0, 0.98, 0]],
          rotations: [[0.35, 0, 0], [0.1, -Math.PI, 0], [0.32, -Math.PI * 2 - 0.25, 0], [0.22, -Math.PI * 2 - 0.45, 0], STANCE_PELVIS],
        },
        {
          bone: 'spine',
          times: [0, 0.75, 1.3, 1.75],
          rotations: [[-0.2, 0, 0], [0.78, 0.15, 0], [0.65, 0.2, 0], STANCE_SPINE],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.65, 1.3, 1.75],
          rotations: [[-2.75, 0, -0.15], [-0.4, -0.3, -0.4], [-0.35, -0.35, -0.45], STANCE_R_ARM],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.75, 1.3, 1.75],
          rotations: [[-0.6, 0.2, 0.85], [-1.15, 0.2, 0.55], [-0.95, 0.3, 0.45], STANCE_L_ARM],
        },
        {
          bone: 'leftThigh',
          times: [0, 0.8, 1.38, 1.75],
          rotations: [[-1.1, 0, 0.3], [-1.35, 0.35, 0.4], [-1.15, 0.3, 0.3], [-0.62, 0.24, 0.16]],
        },
        {
          bone: 'leftShin',
          times: [0, 0.8, 1.38, 1.75],
          rotations: [[1.6, 0, 0], [1.85, 0, 0], [1.5, 0, 0], [0.82, 0, 0]],
        },
      ]);

    case 'thunderclad':
      // Two-handed Stormbreaker overhead sky-drop smash
      return makeClip('ent_thunderclad', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.55, 0.95, 1.45, 1.75],
          positions: [[0, 1.06, 0], [0, 0.72, 0], [0, 0.82, 0], [0, 1.0, 0], [0, 0.99, 0]],
          rotations: [[0.1, 0, 0], [0.22, -0.2, 0], [0.04, -0.28, 0], [0, -0.32, 0], [0, -0.32, 0]],
        },
        {
          bone: 'spine',
          times: [0, 0.5, 0.95, 1.75],
          rotations: [[-0.35, 0, 0], [0.62, 0.18, 0], [-0.15, 0.1, 0], [0.08, 0.12, 0]],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.45, 0.85, 1.4, 1.75],
          rotations: [[-2.9, 0, -0.2], [-0.75, 0.2, -0.2], [-1.35, -0.1, -0.4], [-0.6, -0.15, -0.58], [-0.55, -0.15, -0.58]],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.45, 0.85, 1.75],
          rotations: [[-2.7, 0, 0.25], [-0.75, -0.2, 0.25], [-1.15, 0.2, 0.45], [-0.78, 0.25, 0.38]],
        },
      ]);

    case 'vibra_sentinel':
      // Combat vault -> catches flying Vibranium shield mid-air -> tightens strap!
      return makeClip('ent_vibra_sentinel', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.55, 1.05, 1.75],
          positions: [[0, 1.12, 0], [0, 0.88, 0], [0, 1.0, 0], [0, 0.99, 0]],
          rotations: [[0.2, 0.35, 0], [0.08, -0.5, 0], [0, -0.48, 0], [0, -0.48, 0]],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.55, 0.95, 1.35, 1.75],
          rotations: [[-1.7, -0.2, 0.9], [-1.45, -0.5, 0.2], [-1.05, -0.65, 0.15], [-1.18, -0.42, 0.18], [-1.18, -0.42, 0.18]],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.65, 1.15, 1.75],
          rotations: [[-0.4, 0, -0.5], [-1.15, 0.45, -0.15], [-0.95, -0.1, -0.35], [-0.85, -0.2, -0.35]],
        },
      ]);

    case 'scarlet_mystic':
      // Darkhold levitation hover with hands swirling crimson chaos spheres overhead
      return makeClip('ent_scarlet_mystic', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.85, 1.4, 1.75],
          positions: [[0, 1.18, 0], [0, 1.14, 0], [0, 1.08, 0], [0, 1.07, 0]],
          rotations: [[-0.12, 0, 0], [0, -0.15, 0], [0, -0.28, 0], [0, -0.28, 0]],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.6, 1.2, 1.75],
          rotations: [[-2.1, 0.2, 0.8], [-1.3, 0.6, 0.75], [-0.8, 0.45, 0.6], [-0.65, 0.45, 0.58]],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.6, 1.2, 1.75],
          rotations: [[-2.1, -0.2, -0.8], [-1.3, -0.6, -0.75], [-0.8, -0.45, -0.6], [-0.65, -0.45, -0.58]],
        },
        {
          bone: 'head',
          times: [0, 0.85, 1.75],
          rotations: [[-0.25, 0, 0], [0.08, 0.12, 0], [-0.14, 0.24, 0]],
        },
      ]);

    case 'hulk':
      // Meteoric ground crater smash -> chest-beating Gamma roar!
      return makeClip('ent_hulk', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.45, 0.95, 1.45, 1.75],
          positions: [[0, 0.72, 0], [0, 0.68, 0], [0, 1.04, 0], [0, 1.02, 0], [0, 1.01, 0]],
          rotations: [[0.25, 0, 0], [0.2, 0, 0], [-0.1, 0, 0], [0, -0.2, 0], STANCE_PELVIS],
        },
        {
          bone: 'spine',
          times: [0, 0.5, 1.05, 1.45, 1.75],
          rotations: [[0.65, 0, 0], [0.55, 0, 0], [-0.35, 0, 0], [-0.18, 0.1, 0], STANCE_SPINE],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.5, 0.95, 1.35, 1.75],
          rotations: [[-1.65, 0.1, 0.4], [-1.1, 0.8, 0.2], [-2.55, 0.1, 0.95], [-1.2, 0.3, 0.5], STANCE_L_ARM],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.5, 0.95, 1.35, 1.75],
          rotations: [[-1.65, -0.1, -0.4], [-1.1, -0.8, -0.2], [-2.55, -0.1, -0.95], [-1.2, -0.3, -0.5], STANCE_R_ARM],
        },
      ]);

    case 'black_panther':
      // Panther prowl crouch -> crosses gauntlets across chest ("Wakanda Forever") -> kinetic burst!
      return makeClip('ent_black_panther', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.55, 1.15, 1.75],
          positions: [[0, 0.78, 0], [0, 0.96, 0], [0, 0.96, 0], [0, 0.93, 0]],
          rotations: [[0.2, -0.2, 0], [0, 0, 0], [0, -0.25, 0], [0.06, -0.44, 0]],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.55, 1.05, 1.4, 1.75],
          rotations: [[-0.8, 0.2, 0.5], [-1.25, -0.75, 0.1], [-1.25, -0.75, 0.1], [-0.55, 0.4, 0.85], [-0.95, 0.25, 0.42]],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.55, 1.05, 1.4, 1.75],
          rotations: [[-0.8, -0.2, -0.5], [-1.25, 0.75, -0.1], [-1.25, 0.75, -0.1], [-0.55, -0.4, -0.85], [-0.85, -0.25, -0.42]],
        },
      ]);

    case 'doctor_strange':
      // Lotus-meditation float out of golden portal -> snaps twin Eldritch spell wrists!
      return makeClip('ent_doctor_strange', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.75, 1.3, 1.75],
          positions: [[0, 1.24, 0], [0, 1.18, 0], [0, 1.08, 0], [0, 1.07, 0]],
          rotations: [[0, 0.1, 0], [0, 0, 0], [0, -0.2, 0], [0, -0.28, 0]],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.75, 1.25, 1.75],
          rotations: [[-0.55, 0.65, 0.55], [-1.15, 0.55, 0.9], [-0.75, 0.45, 0.6], [-0.65, 0.45, 0.58]],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.75, 1.25, 1.75],
          rotations: [[-0.55, -0.65, -0.55], [-1.15, -0.55, -0.9], [-0.75, -0.45, -0.6], [-0.65, -0.45, -0.58]],
        },
        {
          bone: 'leftThigh',
          times: [0, 0.95, 1.75],
          rotations: [[-0.9, 0.5, 0.4], [-0.5, 0.2, 0.2], [-0.3, 0.1, 0.1]],
        },
      ]);

    case 'captain_marvel':
      // Supersonic photon dive -> hovers fists blazing in Binary Star ignition!
      return makeClip('ent_captain_marvel', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.55, 1.15, 1.75],
          positions: [[0, 1.12, 0], [0, 1.14, 0], [0, 1.08, 0], [0, 1.06, 0]],
          rotations: [[0.35, 0, 0], [0.04, 0, 0], [0.1, -0.18, 0], [0.14, -0.22, 0]],
        },
        {
          bone: 'spine',
          times: [0, 0.65, 1.15, 1.75],
          rotations: [[0.2, 0, 0], [-0.25, 0, 0], [-0.1, 0.1, 0], [-0.08, 0.1, 0]],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.65, 1.2, 1.75],
          rotations: [[0.25, 0, 0.4], [-1.3, 0.3, 0.8], [-0.55, 0.2, 0.45], [-0.35, 0.2, 0.42]],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.65, 1.2, 1.75],
          rotations: [[0.25, 0, -0.4], [-1.3, -0.3, -0.8], [-0.55, -0.2, -0.45], [-0.45, -0.2, -0.44]],
        },
      ]);

    case 'black_widow':
      // Tactical zip-line descent -> split flip -> twin Widow's Bite baton strike pose!
      return makeClip('ent_black_widow', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.55, 0.95, 1.4, 1.75],
          positions: [[0, 1.02, 0], [0, 0.72, 0], [0, 1.08, 0], [0, 0.92, 0], [0, 1.0, 0]],
          rotations: [[0, 0, 0], [0.15, Math.PI, 0], [0, Math.PI * 2 - 0.3, 0], [0.1, Math.PI * 2 - 0.45, 0], STANCE_PELVIS],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.55, 1.25, 1.75],
          rotations: [[-2.4, 0, 0.2], [-0.8, 0.4, 0.9], [-1.2, 0.3, 0.5], STANCE_L_ARM],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.55, 1.25, 1.75],
          rotations: [[-0.5, -0.2, -0.4], [-0.8, -0.4, -0.9], [-1.3, -0.3, -0.5], STANCE_R_ARM],
        },
      ]);

    case 'vision':
      // Serene vertical density-phase rise through solid arena stone, arms gently open
      return makeClip('ent_vision', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.9, 1.4, 1.75],
          positions: [[0, 1.06, 0], [0, 1.12, 0], [0, 1.08, 0], [0, 1.07, 0]],
          rotations: [[0, 0, 0], [0, 0, 0], [0, -0.18, 0], [0, -0.28, 0]],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.9, 1.75],
          rotations: [[-0.15, 0.1, 0.35], [-0.35, 0.25, 0.65], [-0.65, 0.45, 0.58]],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.9, 1.75],
          rotations: [[-0.15, -0.1, -0.35], [-0.35, -0.25, -0.65], [-0.65, -0.45, -0.58]],
        },
      ]);

    case 'wolverine':
      // Feral low prowl -> violent upward X-cross SNIKT! claw extension
      return makeClip('ent_wolverine', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.5, 1.05, 1.75],
          positions: [[0, 0.78, 0], [0, 0.74, 0], [0, 0.96, 0], [0, 0.93, 0]],
          rotations: [[0.18, -0.2, 0], [0.22, -0.2, 0], [0.05, -0.35, 0], [0.06, -0.44, 0]],
        },
        {
          bone: 'spine',
          times: [0, 0.6, 1.05, 1.75],
          rotations: [[0.48, 0, 0], [0.52, 0, 0], [-0.25, 0, 0], [0.24, 0.16, 0]],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.55, 1.05, 1.75],
          rotations: [[-0.95, 0.65, 0.2], [-0.45, 0.35, 0.95], [-1.35, 0.1, 0.55], [-0.95, 0.25, 0.42]],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.55, 1.05, 1.75],
          rotations: [[-0.95, -0.65, -0.2], [-0.45, -0.35, -0.95], [-1.35, -0.1, -0.55], [-0.85, -0.25, -0.42]],
        },
      ]);

    case 'deadpool':
      // Glitch teleport hop -> cheeky wave at camera -> dual katana twirl!
      return makeClip('ent_deadpool', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.4, 0.95, 1.45, 1.75],
          positions: [[0, 1.06, 0], [0, 0.98, 0], [0, 1.02, 0], [0, 1.0, 0], [0, 1.0, 0]],
          rotations: [[0, 0.4, 0], [0, 0.05, 0], [0, Math.PI * 2 + 0.1, 0], [0, Math.PI * 2 - 0.35, 0], STANCE_PELVIS],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.45, 0.85, 1.35, 1.75],
          rotations: [[-2.4, 0, -0.4], [-2.55, 0, -0.75], [-2.25, 0, -0.25], [-0.95, -0.2, -0.5], STANCE_R_ARM],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.5, 1.15, 1.75],
          rotations: [[-0.3, 0.2, 0.65], [-0.45, 0.2, 0.8], [-1.15, 0.3, 0.4], STANCE_L_ARM],
        },
      ]);

    case 'star_lord':
      // Low ankle-jet skim -> 360 spin drawing dual Element Blasters!
      return makeClip('ent_star_lord', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.6, 1.15, 1.75],
          positions: [[0, 1.06, 0], [0, 1.08, 0], [0, 1.0, 0], [0, 1.0, 0]],
          rotations: [[0.18, 0, 0], [0.05, Math.PI, 0], [0, Math.PI * 2 - 0.4, 0], STANCE_PELVIS],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.6, 1.2, 1.75],
          rotations: [[-0.3, 0.2, 0.6], [-1.35, 0.25, 0.45], [-1.15, 0.3, 0.35], STANCE_L_ARM],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.6, 1.2, 1.75],
          rotations: [[-0.3, -0.2, -0.6], [-1.35, -0.25, -0.45], [-1.05, -0.3, -0.35], STANCE_R_ARM],
        },
      ]);

    case 'thanos':
      // Heavy slow warlord stride out of Space Stone gate -> raises Infinity Gauntlet high!
      return makeClip('ent_thanos', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.65, 1.25, 1.75],
          positions: [[0, 1.0, 0], [0, 1.03, 0], [0, 1.01, 0], [0, 1.0, 0]],
          rotations: [[0, -0.15, 0], [0, -0.1, 0], [0, -0.25, 0], STANCE_PELVIS],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.55, 1.15, 1.75],
          rotations: [[-0.4, 0.1, 0.3], [-2.55, 0.15, 0.35], [-2.15, 0.2, 0.4], STANCE_L_ARM],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.7, 1.35, 1.75],
          rotations: [[-0.3, -0.1, -0.25], [-0.45, -0.15, -0.4], [-0.65, -0.2, -0.38], STANCE_R_ARM],
        },
      ]);

    case 'loki':
      // Emerges from emerald illusion mirror -> sweeps both daggers out with royal smirk
      return makeClip('ent_loki', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.75, 1.35, 1.75],
          positions: [[0, 1.02, 0], [0, 1.04, 0], [0, 1.0, 0], [0, 1.0, 0]],
          rotations: [[0, 0.2, 0], [0, 0.05, 0], [0, -0.35, 0], STANCE_PELVIS],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.65, 1.25, 1.75],
          rotations: [[-0.4, 0.1, 0.35], [-0.65, 0.3, 0.95], [-0.9, 0.3, 0.45], STANCE_L_ARM],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.65, 1.25, 1.75],
          rotations: [[-0.4, -0.1, -0.35], [-0.65, -0.3, -0.95], [-0.9, -0.3, -0.45], STANCE_R_ARM],
        },
      ]);

    case 'magneto':
      // Levitates arms raised symmetrically controlling orbiting metal shards
      return makeClip('ent_magneto', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.85, 1.4, 1.75],
          positions: [[0, 1.15, 0], [0, 1.14, 0], [0, 1.08, 0], [0, 1.07, 0]],
          rotations: [[0, 0, 0], [0, -0.1, 0], [0, -0.25, 0], [0, -0.28, 0]],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.75, 1.35, 1.75],
          rotations: [[-1.55, 0.2, 0.95], [-1.35, 0.45, 0.65], [-0.8, 0.45, 0.6], [-0.65, 0.45, 0.58]],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.75, 1.35, 1.75],
          rotations: [[-1.55, -0.2, -0.95], [-1.35, -0.45, -0.65], [-0.8, -0.45, -0.6], [-0.65, -0.45, -0.58]],
        },
      ]);

    case 'venom':
      // Rises violently out of symbiote pool -> arches back & slashes claws wide in savage shriek!
      return makeClip('ent_venom', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.45, 1.05, 1.75],
          positions: [[0, 0.55, 0], [0, 0.82, 0], [0, 1.04, 0], [0, 1.01, 0]],
          rotations: [[0.3, 0, 0], [0.15, -0.1, 0], [-0.05, -0.3, 0], STANCE_PELVIS],
        },
        {
          bone: 'spine',
          times: [0, 0.45, 1.0, 1.45, 1.75],
          rotations: [[0.7, 0, 0], [-0.42, 0, 0], [-0.28, 0, 0], [0.15, 0.15, 0], STANCE_SPINE],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.5, 1.05, 1.75],
          rotations: [[-0.6, 0.2, 0.3], [-1.65, 0.1, 1.15], [-1.35, 0.3, 0.65], STANCE_L_ARM],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.5, 1.05, 1.75],
          rotations: [[-0.6, -0.2, -0.3], [-1.65, -0.1, -1.15], [-1.35, -0.3, -0.65], STANCE_R_ARM],
        },
      ]);

    case 'winter_soldier':
      // Tactical stride -> cocks cybernetic left arm & punches fist into palm with EMP spark!
      return makeClip('ent_winter_soldier', 1.75, [
        {
          bone: 'pelvis',
          times: [0, 0.65, 1.25, 1.75],
          positions: [[0, 0.98, 0], [0, 1.0, 0], [0, 0.98, 0], [0, 1.0, 0]],
          rotations: [[0, -0.15, 0], [0, -0.35, 0], [0, -0.5, 0], STANCE_PELVIS],
        },
        {
          bone: 'leftUpperArm',
          times: [0, 0.55, 0.95, 1.35, 1.75],
          rotations: [[-0.5, 0.2, 0.45], [-1.45, -0.45, 0.1], [-1.15, -0.55, 0.1], [-1.0, 0.25, 0.4], STANCE_L_ARM],
        },
        {
          bone: 'rightUpperArm',
          times: [0, 0.55, 0.95, 1.35, 1.75],
          rotations: [[-0.4, -0.1, -0.35], [-1.25, 0.45, -0.1], [-1.1, 0.5, -0.1], [-0.85, -0.2, -0.35], STANCE_R_ARM],
        },
      ]);
  }
}

/**
 * 20 completely distinct, non-repeated Victory/Exit Aura poses.
 */
export function buildUniqueExitClip(id: FighterId): THREE.AnimationClip {
  switch (id) {
    case 'iron_vanguard':
      // Palms down thruster hover -> heroic Arc Reactor flight launch pose
      return makeClip('exit_iron_vanguard', 1.8, [
        { bone: 'pelvis', times: [0, 0.6, 1.8], positions: [[0, 1.02, 0], [0, 1.18, 0], [0, 1.26, 0]], rotations: [[0, 0, 0], [-0.08, 0, 0], [-0.12, 0, 0]] },
        { bone: 'spine', times: [0, 0.6, 1.8], rotations: [[-0.1, 0, 0], [-0.18, 0, 0], [-0.22, 0, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.6, 1.8], rotations: [[-0.4, 0, 0.3], [-0.35, 0.1, 0.72], [-0.25, 0.1, 0.82]] },
        { bone: 'rightUpperArm', times: [0, 0.6, 1.8], rotations: [[-0.4, 0, -0.3], [-0.35, -0.1, -0.72], [-0.25, -0.1, -0.82]] },
      ]);
    case 'doctor_doomsday':
      // Arms folded behind/across cape while levitating before kneeling Doombots
      return makeClip('exit_doctor_doomsday', 1.8, [
        { bone: 'pelvis', times: [0, 0.7, 1.8], positions: [[0, 1.02, 0], [0, 1.15, 0], [0, 1.22, 0]], rotations: [[0, 0.08, 0], [0, 0.05, 0], [0, 0.05, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.7, 1.8], rotations: [[-0.85, -0.5, 0.15], [-0.95, -0.55, 0.15], [-0.95, -0.55, 0.15]] },
        { bone: 'rightUpperArm', times: [0, 0.7, 1.8], rotations: [[-0.85, 0.5, -0.15], [-1.35, -0.2, -0.45], [-1.35, -0.2, -0.45]] },
      ]);
    case 'spider_man':
      // Shoots web skyward with right arm & pulls knee up for web-sling exit
      return makeClip('exit_spider_man', 1.8, [
        { bone: 'pelvis', times: [0, 0.5, 1.2, 1.8], positions: [[0, 0.92, 0], [0, 1.02, 0], [0, 1.25, 0], [0, 1.35, 0]], rotations: [[0.1, 0, 0], [-0.1, 0.15, 0], [-0.18, 0.15, 0], [-0.2, 0.15, 0]] },
        { bone: 'rightUpperArm', times: [0, 0.5, 1.8], rotations: [[-0.9, 0, -0.3], [-2.85, 0, -0.18], [-2.95, 0, -0.15]] },
        { bone: 'leftThigh', times: [0, 0.7, 1.8], rotations: [[-0.4, 0, 0.1], [-1.1, 0, 0.2], [-1.25, 0, 0.2]] },
      ]);
    case 'thunderclad':
      // Raises Stormbreaker skyward summoning Bifrost beam
      return makeClip('exit_thunderclad', 1.8, [
        { bone: 'pelvis', times: [0, 0.6, 1.8], positions: [[0, 1.0, 0], [0, 1.12, 0], [0, 1.22, 0]], rotations: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] },
        { bone: 'rightUpperArm', times: [0, 0.55, 1.8], rotations: [[-1.1, 0, -0.3], [-3.02, 0, -0.14], [-3.02, 0, -0.14]] },
        { bone: 'leftUpperArm', times: [0, 0.55, 1.8], rotations: [[-0.5, 0, 0.3], [-0.35, 0.2, 0.65], [-0.35, 0.2, 0.65]] },
      ]);
    case 'vibra_sentinel':
      // Military salute with shield braced forward-left
      return makeClip('exit_vibra_sentinel', 1.8, [
        { bone: 'pelvis', times: [0, 0.6, 1.8], positions: [[0, 1.0, 0], [0, 1.02, 0], [0, 1.02, 0]], rotations: [[0, 0.1, 0], [0, 0.1, 0], [0, 0.1, 0]] },
        { bone: 'rightUpperArm', times: [0, 0.5, 1.8], rotations: [[-0.6, 0, -0.3], [-1.95, 0.35, -0.35], [-1.95, 0.35, -0.35]] },
        { bone: 'rightForearm', times: [0, 0.5, 1.8], rotations: [[-0.8, 0, 0], [-2.15, 0, 0.25], [-2.15, 0, 0.25]] },
        { bone: 'leftUpperArm', times: [0, 0.5, 1.8], rotations: [[-0.8, -0.2, 0.3], [-0.55, -0.25, 0.35], [-0.55, -0.25, 0.35]] },
      ]);
    case 'scarlet_mystic':
      // Levitates regally with both palms angled outward spinning Darkhold runes
      return makeClip('exit_scarlet_mystic', 1.8, [
        { bone: 'pelvis', times: [0, 0.7, 1.8], positions: [[0, 1.08, 0], [0, 1.24, 0], [0, 1.28, 0]], rotations: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.6, 1.8], rotations: [[-0.6, 0.4, 0.6], [-1.55, 0.45, 0.85], [-1.65, 0.45, 0.95]] },
        { bone: 'rightUpperArm', times: [0, 0.6, 1.8], rotations: [[-0.6, -0.4, -0.6], [-1.55, -0.45, -0.85], [-1.65, -0.45, -0.95]] },
      ]);
    case 'hulk':
      // Double-fisted earth slam then titanic arms-wide victory roar
      return makeClip('exit_hulk', 1.8, [
        { bone: 'pelvis', times: [0, 0.45, 0.95, 1.8], positions: [[0, 0.86, 0], [0, 1.04, 0], [0, 1.15, 0], [0, 1.15, 0]], rotations: [[0.15, 0, 0], [-0.15, 0, 0], [-0.1, 0, 0], [-0.1, 0, 0]] },
        { bone: 'spine', times: [0, 0.45, 1.0, 1.8], rotations: [[0.35, 0, 0], [-0.32, 0, 0], [-0.25, 0, 0], [-0.25, 0, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.45, 1.0, 1.8], rotations: [[-1.1, 0.2, 0.5], [-2.5, 0.1, 0.9], [-2.35, 0.1, 0.95], [-2.35, 0.1, 0.95]] },
        { bone: 'rightUpperArm', times: [0, 0.45, 1.0, 1.8], rotations: [[-1.1, -0.2, -0.5], [-2.5, -0.1, -0.9], [-2.35, -0.1, -0.95], [-2.35, -0.1, -0.95]] },
      ]);
    case 'black_panther':
      // Crisp "Wakanda Forever" crossed Vibranium gauntlet salute
      return makeClip('exit_black_panther', 1.8, [
        { bone: 'pelvis', times: [0, 0.6, 1.8], positions: [[0, 1.0, 0], [0, 1.02, 0], [0, 1.02, 0]], rotations: [[0, 0.08, 0], [0, 0.08, 0], [0, 0.08, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.55, 1.8], rotations: [[-0.6, 0.2, 0.4], [-1.32, -0.82, 0.12], [-1.32, -0.82, 0.12]] },
        { bone: 'rightUpperArm', times: [0, 0.55, 1.8], rotations: [[-0.6, -0.2, -0.4], [-1.32, 0.82, -0.12], [-1.32, 0.82, -0.12]] },
        { bone: 'leftForearm', times: [0, 0.55, 1.8], rotations: [[-1.0, 0, 0], [-1.72, 0, -0.35], [-1.72, 0, -0.35]] },
        { bone: 'rightForearm', times: [0, 0.55, 1.8], rotations: [[-1.0, 0, 0], [-1.72, 0, 0.35], [-1.72, 0, 0.35]] },
      ]);
    case 'doctor_strange':
      // Conjures spinning Sling-Ring portal forward with stylized hand-seal gesture
      return makeClip('exit_doctor_strange', 1.8, [
        { bone: 'pelvis', times: [0, 0.7, 1.8], positions: [[0, 1.06, 0], [0, 1.14, 0], [0, 1.14, 0]], rotations: [[0, -0.2, 0], [0, 0.25, 0], [0, 0.25, 0]] },
        { bone: 'rightUpperArm', times: [0, 0.65, 1.8], rotations: [[-0.7, -0.3, -0.4], [-1.45, -0.2, -0.75], [-1.45, -0.2, -0.75]] },
        { bone: 'leftUpperArm', times: [0, 0.65, 1.8], rotations: [[-0.7, 0.3, 0.4], [-1.15, 0.45, 0.3], [-1.15, 0.45, 0.3]] },
      ]);
    case 'captain_marvel':
      // Ascends arms blazing downward into Binary Star supernova flare
      return makeClip('exit_captain_marvel', 1.8, [
        { bone: 'pelvis', times: [0, 0.65, 1.8], positions: [[0, 1.08, 0], [0, 1.24, 0], [0, 1.32, 0]], rotations: [[-0.08, 0, 0], [-0.14, 0, 0], [-0.14, 0, 0]] },
        { bone: 'spine', times: [0, 0.65, 1.8], rotations: [[-0.18, 0, 0], [-0.28, 0, 0], [-0.28, 0, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.65, 1.8], rotations: [[-0.3, 0, 0.5], [-0.25, 0, 1.05], [-0.25, 0, 1.05]] },
        { bone: 'rightUpperArm', times: [0, 0.65, 1.8], rotations: [[-0.3, 0, -0.5], [-0.25, 0, -1.05], [-0.25, 0, -1.05]] },
      ]);
    case 'black_widow':
      // Spins batons outward into sleek spy crouch salute
      return makeClip('exit_black_widow', 1.8, [
        { bone: 'pelvis', times: [0, 0.55, 1.8], positions: [[0, 0.98, 0], [0, 0.94, 0], [0, 0.96, 0]], rotations: [[0, 0, 0], [0, -0.5, 0], [0, -0.5, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.55, 1.8], rotations: [[-0.8, 0.4, 0.4], [-0.55, 0.35, 0.95], [-0.55, 0.35, 0.95]] },
        { bone: 'rightUpperArm', times: [0, 0.55, 1.8], rotations: [[-0.8, -0.4, -0.4], [-1.35, -0.2, -0.35], [-1.35, -0.2, -0.35]] },
      ]);
    case 'vision':
      // Serene floating meditation ascending upward in golden Mind Stone light
      return makeClip('exit_vision', 1.8, [
        { bone: 'pelvis', times: [0, 0.85, 1.8], positions: [[0, 1.1, 0], [0, 1.24, 0], [0, 1.32, 0]], rotations: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.85, 1.8], rotations: [[-0.5, 0.3, 0.4], [-0.8, 0.65, 0.15], [-0.8, 0.65, 0.15]] },
        { bone: 'rightUpperArm', times: [0, 0.85, 1.8], rotations: [[-0.5, -0.3, -0.4], [-0.8, -0.65, -0.15], [-0.8, -0.65, -0.15]] },
      ]);
    case 'wolverine':
      // Sweeps crossed Adamantium claws apart in a violent berserker roar
      return makeClip('exit_wolverine', 1.8, [
        { bone: 'pelvis', times: [0, 0.55, 1.8], positions: [[0, 0.94, 0], [0, 0.96, 0], [0, 0.96, 0]], rotations: [[0.06, 0, 0], [0.04, 0, 0], [0.04, 0, 0]] },
        { bone: 'spine', times: [0, 0.55, 1.8], rotations: [[0.2, 0, 0], [-0.26, 0, 0], [-0.2, 0, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.55, 1.8], rotations: [[-1.1, -0.5, 0.2], [-0.65, 0.4, 1.1], [-0.65, 0.4, 1.1]] },
        { bone: 'rightUpperArm', times: [0, 0.55, 1.8], rotations: [[-1.1, 0.5, -0.2], [-0.65, -0.4, -1.1], [-0.65, -0.4, -1.1]] },
      ]);
    case 'deadpool':
      // Theatrical deep spotlight bow waving to audience
      return makeClip('exit_deadpool', 1.8, [
        { bone: 'pelvis', times: [0, 0.65, 1.8], positions: [[0, 1.0, 0], [0, 0.96, 0], [0, 0.96, 0]], rotations: [[0, 0.2, 0], [0, 0.15, 0], [0, 0.15, 0]] },
        { bone: 'spine', times: [0, 0.65, 1.8], rotations: [[0, 0, 0], [0.68, 0, 0], [0.68, 0, 0]] },
        { bone: 'rightUpperArm', times: [0, 0.65, 1.8], rotations: [[-0.8, 0, -0.4], [-0.3, 0, -1.15], [-0.3, 0, -1.15]] },
        { bone: 'leftUpperArm', times: [0, 0.65, 1.8], rotations: [[-0.8, 0, 0.4], [-1.1, -0.4, 0.15], [-1.1, -0.4, 0.15]] },
      ]);
    case 'star_lord':
      // Dual blasters pointed skyward + sideways jet-boot lean
      return makeClip('exit_star_lord', 1.8, [
        { bone: 'pelvis', times: [0, 0.6, 1.8], positions: [[0, 1.0, 0], [0, 1.12, 0], [0, 1.18, 0]], rotations: [[0, -0.2, 0.08], [0, 0.2, -0.08], [0, 0.2, -0.08]] },
        { bone: 'leftUpperArm', times: [0, 0.6, 1.8], rotations: [[-1.0, 0.2, 0.3], [-2.5, 0.2, 0.5], [-2.5, 0.2, 0.5]] },
        { bone: 'rightUpperArm', times: [0, 0.6, 1.8], rotations: [[-1.0, -0.2, -0.3], [-2.5, -0.2, -0.5], [-2.5, -0.2, -0.5]] },
      ]);
    case 'thanos':
      // Raises Infinity Gauntlet left hand high & SNAPS!
      return makeClip('exit_thanos', 1.8, [
        { bone: 'pelvis', times: [0, 0.65, 1.8], positions: [[0, 1.0, 0], [0, 1.02, 0], [0, 1.02, 0]], rotations: [[0, 0.1, 0], [0, 0.15, 0], [0, 0.15, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.55, 1.1, 1.8], rotations: [[-0.8, 0.2, 0.3], [-2.88, 0.15, 0.28], [-2.95, 0.15, 0.22], [-2.95, 0.15, 0.22]] },
        { bone: 'rightUpperArm', times: [0, 0.6, 1.8], rotations: [[-0.3, 0, -0.25], [-0.25, 0, -0.32], [-0.25, 0, -0.32]] },
      ]);
    case 'loki':
      // Imperial arms-wide boast surrounded by shattering emerald illusions
      return makeClip('exit_loki', 1.8, [
        { bone: 'pelvis', times: [0, 0.65, 1.8], positions: [[0, 1.0, 0], [0, 1.02, 0], [0, 1.02, 0]], rotations: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] },
        { bone: 'spine', times: [0, 0.65, 1.8], rotations: [[0, 0, 0], [-0.22, 0, 0], [-0.22, 0, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.65, 1.8], rotations: [[-0.6, 0.2, 0.5], [-0.95, 0.2, 1.15], [-0.95, 0.2, 1.15]] },
        { bone: 'rightUpperArm', times: [0, 0.65, 1.8], rotations: [[-0.6, -0.2, -0.5], [-0.95, -0.2, -1.15], [-0.95, -0.2, -1.15]] },
      ]);
    case 'magneto':
      // Levitates imperiously with crossed wrists lifting orbiting steel shards
      return makeClip('exit_magneto', 1.8, [
        { bone: 'pelvis', times: [0, 0.75, 1.8], positions: [[0, 1.1, 0], [0, 1.26, 0], [0, 1.32, 0]], rotations: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.65, 1.8], rotations: [[-1.1, 0.3, 0.6], [-1.55, 0.15, 0.85], [-1.55, 0.15, 0.85]] },
        { bone: 'rightUpperArm', times: [0, 0.65, 1.8], rotations: [[-1.1, -0.3, -0.6], [-1.55, -0.15, -0.85], [-1.55, -0.15, -0.85]] },
      ]);
    case 'venom':
      // Arches back roaring skyward with tendrils whipping wide
      return makeClip('exit_venom', 1.8, [
        { bone: 'pelvis', times: [0, 0.5, 1.8], positions: [[0, 0.96, 0], [0, 1.04, 0], [0, 1.02, 0]], rotations: [[0.1, 0, 0], [-0.08, 0, 0], [-0.08, 0, 0]] },
        { bone: 'spine', times: [0, 0.5, 1.8], rotations: [[0.35, 0, 0], [-0.38, 0, 0], [-0.32, 0, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.5, 1.8], rotations: [[-0.8, 0.2, 0.4], [-1.85, 0.15, 1.15], [-1.85, 0.15, 1.15]] },
        { bone: 'rightUpperArm', times: [0, 0.5, 1.8], rotations: [[-0.8, -0.2, -0.4], [-1.85, -0.15, -1.15], [-1.85, -0.15, -1.15]] },
      ]);
    case 'winter_soldier':
      // Cybernetic arm slam & cold over-shoulder stand
      return makeClip('exit_winter_soldier', 1.8, [
        { bone: 'pelvis', times: [0, 0.6, 1.8], positions: [[0, 1.0, 0], [0, 1.0, 0], [0, 1.0, 0]], rotations: [[0, -0.2, 0], [0, 0.45, 0], [0, 0.45, 0]] },
        { bone: 'leftUpperArm', times: [0, 0.6, 1.8], rotations: [[-1.1, 0.3, 0.4], [-0.45, 0.15, 0.35], [-0.45, 0.15, 0.35]] },
        { bone: 'rightUpperArm', times: [0, 0.6, 1.8], rotations: [[-0.6, -0.2, -0.3], [-0.25, -0.1, -0.28], [-0.25, -0.1, -0.28]] },
      ]);
  }
}

function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Builds character-exclusive 3D entrance & exit aura props (Doombot bowing monsters,
 * Iron Man fly-in suit pieces, Spider-Man 3D web-line, Magneto orbiting steel shards,
 * Loki emerald illusion clones, Thanos 6 Infinity Stones, Venom tendrils, etc.).
 */
export function createCharacterAuraRig(
  spec: FighterSpec,
  bones: AuraBoneRefs,
  rootGroup: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
  ironArmorPieces: IronArmorPiece[],
  armShieldMesh: THREE.Mesh | null,
): AuraRigController {
  const auraGroup = new THREE.Group();
  auraGroup.visible = false;
  rootGroup.add(auraGroup);

  const id = spec.id;
  const emColor = spec.palette.emissive;

  // Per-character bespoke prop handles
  const doomMinions: Array<{ group: THREE.Group; torso: THREE.Group; head: THREE.Group; side: number }> = [];
  let webLineMesh: THREE.Mesh | null = null;
  let ziplineMesh: THREE.Mesh | null = null;
  let flyingShieldObj: THREE.Mesh | null = null;
  const orbiters: Array<{ mesh: THREE.Object3D; radius: number; phase: number; baseY: number }> = [];
  const mandalas: THREE.Mesh[] = [];
  const symbioteTendrils: THREE.Mesh[] = [];
  const lokiClones: THREE.Group[] = [];
  let cometCone: THREE.Mesh | null = null;
  let auraFloorRing: THREE.Mesh | null = null;
  const groundBoulders: Array<{ mesh: THREE.Mesh; dirX: number; dirZ: number }> = [];

  // Ground signature aura halo ring (customized per character color)
  {
    const rGeo = new THREE.RingGeometry(0.75, 0.96, 32);
    const rMat = new THREE.MeshBasicMaterial({
      color: emColor,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    auraFloorRing = new THREE.Mesh(rGeo, rMat);
    auraFloorRing.rotation.x = -Math.PI / 2;
    auraFloorRing.position.y = 0.035;
    auraGroup.add(auraFloorRing);
    disposables.push(rGeo, rMat);
  }

  if (id === 'doctor_doomsday') {
    // Two sculpted 3D Doombot Monster Enforcers that materialize, drop to bow deeply to Doom, & vanish!
    const botSteelMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      metalness: 0.84,
      roughness: 0.34,
    });
    const botCloakMat = new THREE.MeshStandardMaterial({
      color: '#14532d',
      roughness: 0.72,
      metalness: 0.14,
    });
    const botEyeMat = new THREE.MeshBasicMaterial({ color: '#4ade80' });
    const legGeo = new THREE.CylinderGeometry(0.08, 0.06, 0.56, 8);
    const torsoGeo = new THREE.CylinderGeometry(0.24, 0.15, 0.52, 8);
    const hornGeo = new THREE.ConeGeometry(0.04, 0.2, 6);
    const headGeo = new THREE.DodecahedronGeometry(0.14, 0);
    const armGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.44, 8);
    const eyeGeo = new THREE.BoxGeometry(0.038, 0.016, 0.03);
    disposables.push(botSteelMat, botCloakMat, botEyeMat, legGeo, torsoGeo, hornGeo, headGeo, armGeo, eyeGeo);

    for (const side of [-1, 1]) {
      const mGroup = new THREE.Group();
      mGroup.position.set(side * 1.38, 0, -0.35);
      mGroup.rotation.y = side > 0 ? -0.45 : 0.45;

      const legL = new THREE.Mesh(legGeo, botSteelMat);
      legL.position.set(-0.1, 0.28, 0);
      const legR = new THREE.Mesh(legGeo, botSteelMat);
      legR.position.set(0.1, 0.28, 0);
      mGroup.add(legL, legR);

      const torsoPivot = new THREE.Group();
      torsoPivot.position.set(0, 0.55, 0);
      const torsoMesh = new THREE.Mesh(torsoGeo, botCloakMat);
      torsoMesh.position.y = 0.24;
      torsoPivot.add(torsoMesh);

      const armL = new THREE.Mesh(armGeo, botSteelMat);
      armL.position.set(-0.27, 0.22, 0.12);
      armL.rotation.x = -0.65;
      const armR = new THREE.Mesh(armGeo, botSteelMat);
      armR.position.set(0.27, 0.22, 0.12);
      armR.rotation.x = -0.65;
      torsoPivot.add(armL, armR);

      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.56, 0.02);
      const skull = new THREE.Mesh(headGeo, botSteelMat);
      const hornL = new THREE.Mesh(hornGeo, botSteelMat);
      hornL.position.set(-0.1, 0.12, 0);
      hornL.rotation.z = 0.45;
      const hornR = new THREE.Mesh(hornGeo, botSteelMat);
      hornR.position.set(0.1, 0.12, 0);
      hornR.rotation.z = -0.45;
      const eyeL = new THREE.Mesh(eyeGeo, botEyeMat);
      eyeL.position.set(-0.045, 0.02, 0.12);
      const eyeR = new THREE.Mesh(eyeGeo, botEyeMat);
      eyeR.position.set(0.045, 0.02, 0.12);
      headGroup.add(skull, hornL, hornR, eyeL, eyeR);
      torsoPivot.add(headGroup);

      mGroup.add(torsoPivot);
      auraGroup.add(mGroup);
      doomMinions.push({ group: mGroup, torso: torsoPivot, head: headGroup, side });
    }
  } else if (id === 'spider_man') {
    const webGeo = new THREE.CylinderGeometry(0.016, 0.016, 6.8, 6);
    webGeo.translate(0, 3.4, 0);
    const webMat = new THREE.MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.92 });
    webLineMesh = new THREE.Mesh(webGeo, webMat);
    webLineMesh.position.set(0.1, 1.45, 0);
    webLineMesh.rotation.z = -0.26;
    auraGroup.add(webLineMesh);
    disposables.push(webGeo, webMat);
  } else if (id === 'black_widow') {
    const cableGeo = new THREE.CylinderGeometry(0.014, 0.014, 7.2, 6);
    cableGeo.translate(0, 3.6, 0);
    const cableMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.85 });
    ziplineMesh = new THREE.Mesh(cableGeo, cableMat);
    ziplineMesh.position.set(0, 1.25, -0.08);
    auraGroup.add(ziplineMesh);
    disposables.push(cableGeo, cableMat);
  } else if (id === 'vibra_sentinel') {
    const sGeo = new THREE.CylinderGeometry(0.41, 0.41, 0.055, 24);
    sGeo.rotateX(Math.PI / 2);
    const sMat = new THREE.MeshPhysicalMaterial({ color: '#b91c1c', metalness: 0.85, roughness: 0.22 });
    flyingShieldObj = new THREE.Mesh(sGeo, sMat);
    const starRing = new THREE.Mesh(
      new THREE.RingGeometry(0.15, 0.28, 20),
      new THREE.MeshBasicMaterial({ color: '#e2e8f0', side: THREE.DoubleSide }),
    );
    starRing.position.z = 0.032;
    flyingShieldObj.add(starRing);
    auraGroup.add(flyingShieldObj);
    disposables.push(sGeo, sMat, starRing.geometry, starRing.material as THREE.Material);
  } else if (id === 'magneto') {
    const girderGeo = new THREE.BoxGeometry(0.12, 0.65, 0.12);
    const girderMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.88, roughness: 0.26 });
    disposables.push(girderGeo, girderMat);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(girderGeo, girderMat);
      auraGroup.add(m);
      orbiters.push({ mesh: m, radius: 1.05, phase: (i * Math.PI * 2) / 6, baseY: 0.9 + (i % 2) * 0.45 });
    }
  } else if (id === 'thanos') {
    const stoneColors = ['#2563eb', '#dc2626', '#9333ea', '#f97316', '#eab308', '#16a34a'];
    const gemGeo = new THREE.OctahedronGeometry(0.085, 0);
    disposables.push(gemGeo);
    for (let i = 0; i < 6; i++) {
      const gMat = new THREE.MeshBasicMaterial({ color: stoneColors[i] });
      const gem = new THREE.Mesh(gemGeo, gMat);
      auraGroup.add(gem);
      orbiters.push({ mesh: gem, radius: 0.72, phase: (i * Math.PI * 2) / 6, baseY: 1.52 });
      disposables.push(gMat);
    }
  } else if (id === 'loki') {
    const cloneGeo = new THREE.CapsuleGeometry(0.24, 1.05, 6, 12);
    const cloneMat = new THREE.MeshBasicMaterial({
      color: '#22c55e',
      transparent: true,
      opacity: 0.44,
      wireframe: true,
    });
    const hornGeo = new THREE.ConeGeometry(0.04, 0.24, 6);
    disposables.push(cloneGeo, cloneMat, hornGeo);
    for (const sx of [-1.25, 1.25]) {
      const cg = new THREE.Group();
      const body = new THREE.Mesh(cloneGeo, cloneMat);
      body.position.y = 0.95;
      const hl = new THREE.Mesh(hornGeo, cloneMat);
      hl.position.set(-0.08, 1.8, 0.04);
      hl.rotation.z = 0.35;
      const hr = new THREE.Mesh(hornGeo, cloneMat);
      hr.position.set(0.08, 1.8, 0.04);
      hr.rotation.z = -0.35;
      cg.add(body, hl, hr);
      cg.position.set(sx, 0, -0.2);
      auraGroup.add(cg);
      lokiClones.push(cg);
    }
  } else if (id === 'venom') {
    const tendrilGeo = new THREE.ConeGeometry(0.09, 1.65, 7);
    tendrilGeo.translate(0, 0.82, 0);
    const tendrilMat = new THREE.MeshStandardMaterial({
      color: '#09090b',
      roughness: 0.16,
      metalness: 0.25,
      emissive: '#4c1d95',
      emissiveIntensity: 0.35,
    });
    disposables.push(tendrilGeo, tendrilMat);
    for (let i = 0; i < 6; i++) {
      const tm = new THREE.Mesh(tendrilGeo, tendrilMat);
      const ang = (i * Math.PI * 2) / 6;
      tm.position.set(Math.cos(ang) * 0.55, 0.02, Math.sin(ang) * 0.4);
      tm.rotation.z = Math.cos(ang) * 0.42;
      tm.rotation.x = Math.sin(ang) * 0.32;
      auraGroup.add(tm);
      symbioteTendrils.push(tm);
    }
  } else if (id === 'doctor_strange' || id === 'scarlet_mystic' || id === 'vision') {
    const mColor = id === 'doctor_strange' ? '#f59e0b' : id === 'scarlet_mystic' ? '#f43f5e' : '#eab308';
    for (let i = 0; i < 3; i++) {
      const mGeo = new THREE.TorusGeometry(0.62 + i * 0.22, 0.022, 6, i === 2 ? 6 : 24);
      const mMat = new THREE.MeshBasicMaterial({
        color: mColor,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(mGeo, mMat);
      ring.position.set(0, 1.18, -0.15 + i * 0.16);
      auraGroup.add(ring);
      mandalas.push(ring);
      disposables.push(mGeo, mMat);
    }
  } else if (id === 'captain_marvel' || id === 'star_lord') {
    const cGeo = new THREE.ConeGeometry(0.68, 2.2, 16, 1, true);
    const cMat = new THREE.MeshBasicMaterial({
      color: emColor,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    cometCone = new THREE.Mesh(cGeo, cMat);
    cometCone.position.y = 1.25;
    auraGroup.add(cometCone);
    disposables.push(cGeo, cMat);
  } else if (id === 'hulk') {
    const rockGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#44403c', roughness: 0.88, metalness: 0.1 });
    disposables.push(rockGeo, rockMat);
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI * 2) / 6;
      const r = new THREE.Mesh(rockGeo, rockMat);
      auraGroup.add(r);
      groundBoulders.push({ mesh: r, dirX: Math.cos(ang), dirZ: Math.sin(ang) });
    }
  }

  const resetIronArmor = () => {
    for (const piece of ironArmorPieces) {
      piece.mesh.position.copy(piece.restPos);
      piece.mesh.rotation.copy(piece.restRot);
      piece.mesh.scale.setScalar(1);
    }
  };

  return {
    setEntranceProgress(t: number, timeSec: number): void {
      const clamped = THREE.MathUtils.clamp(t, 0, 1);
      const groundOffset = -rootGroup.position.y;
      auraGroup.visible = clamped < 0.99;
      if (auraFloorRing) {
        const s = 0.65 + Math.sin(clamped * Math.PI) * 0.65;
        auraFloorRing.scale.setScalar(s);
        auraFloorRing.position.y = 0.035 + groundOffset;
        auraFloorRing.rotation.z = timeSec * 2.4;
      }

      // Iron Man suit-up fly-in assembly onto Stark undersuit
      if (id === 'iron_vanguard') {
        for (const p of ironArmorPieces) {
          const local = THREE.MathUtils.clamp((clamped - p.startT) / Math.max(0.05, p.endT - p.startT), 0, 1);
          const eased = local >= 1 ? 1 : easeOutBack(local);
          const inv = 1 - eased;
          p.mesh.position.set(
            p.restPos.x + p.flyOffset.x * inv,
            p.restPos.y + p.flyOffset.y * inv,
            p.restPos.z + p.flyOffset.z * inv,
          );
          p.mesh.rotation.set(
            p.restRot.x + p.spinOffset.x * inv,
            p.restRot.y + p.spinOffset.y * inv,
            p.restRot.z + p.spinOffset.z * inv,
          );
          p.mesh.scale.setScalar(THREE.MathUtils.lerp(0.25, 1, Math.min(1, local * 1.3)));
        }
      }

      // Doctor Doom's bowing Doombot monsters
      if (doomMinions.length > 0) {
        const appear = THREE.MathUtils.clamp(clamped / 0.25, 0, 1);
        const vanish = clamped > 0.78 ? 1 - (clamped - 0.78) / 0.22 : 1;
        const bowPhase = THREE.MathUtils.clamp((clamped - 0.22) / 0.35, 0, 1);
        const scaleVal = Math.max(0.01, Math.min(appear, vanish));
        for (const bot of doomMinions) {
          bot.group.visible = scaleVal > 0.02;
          bot.group.position.y = groundOffset;
          bot.group.scale.setScalar(scaleVal);
          bot.torso.rotation.x = bowPhase * 0.92;
          bot.head.rotation.x = bowPhase * 0.45;
        }
      }

      if (webLineMesh) {
        webLineMesh.visible = clamped < 0.72;
        webLineMesh.rotation.z = THREE.MathUtils.lerp(-0.65, 0.2, clamped);
      }

      if (ziplineMesh) {
        ziplineMesh.visible = clamped < 0.65;
      }

      if (flyingShieldObj && armShieldMesh) {
        const caught = clamped >= 0.56;
        armShieldMesh.visible = caught;
        flyingShieldObj.visible = !caught;
        if (!caught) {
          const arcT = clamped / 0.56;
          flyingShieldObj.position.set(
            THREE.MathUtils.lerp(-3.4, -0.22, arcT),
            THREE.MathUtils.lerp(2.2, 1.25, arcT) + Math.sin(arcT * Math.PI) * 0.65,
            0.25,
          );
          flyingShieldObj.rotation.z = timeSec * 16;
        }
      }

      for (const orb of orbiters) {
        const spin = orb.phase + timeSec * (id === 'magneto' ? 4.2 : 3.2);
        const r = orb.radius * (1.2 - 0.2 * clamped);
        orb.mesh.position.set(
          Math.cos(spin) * r,
          orb.baseY + Math.sin(spin * 2) * 0.14,
          Math.sin(spin) * r * 0.65,
        );
        orb.mesh.rotation.x += 0.08;
        orb.mesh.rotation.y += 0.1;
      }

      for (let i = 0; i < lokiClones.length; i++) {
        const lc = lokiClones[i];
        const vanish = clamped > 0.72 ? Math.max(0, 1 - (clamped - 0.72) / 0.18) : 1;
        lc.visible = vanish > 0.02;
        lc.scale.setScalar(Math.max(0.01, vanish));
        lc.position.x = (i === 0 ? -1 : 1) * THREE.MathUtils.lerp(1.45, 0.35, clamped);
      }

      for (let i = 0; i < symbioteTendrils.length; i++) {
        const sm = symbioteTendrils[i];
        const wave = Math.sin(clamped * Math.PI);
        sm.scale.set(1, Math.max(0.05, wave * 1.15), 1);
        sm.rotation.z = Math.cos(i + timeSec * 4) * 0.55;
      }

      for (let i = 0; i < mandalas.length; i++) {
        const ring = mandalas[i];
        ring.rotation.z = timeSec * (i % 2 === 0 ? 4.2 : -3.8);
        if (id === 'vision') {
          ring.rotation.x = Math.PI / 2;
          ring.position.y = THREE.MathUtils.lerp(0.1, 1.5, clamped);
        } else {
          ring.rotation.x = 0.25 * Math.sin(timeSec * 2 + i);
        }
      }

      if (cometCone) {
        cometCone.visible = clamped < 0.75;
        cometCone.rotation.y = timeSec * 8;
        cometCone.scale.setScalar(1.25 - clamped * 0.45);
      }

      for (const gb of groundBoulders) {
        const dist = 0.4 + clamped * 1.85;
        const arc = Math.sin(clamped * Math.PI) * 0.85;
        gb.mesh.position.set(gb.dirX * dist, 0.15 + arc + groundOffset, gb.dirZ * dist * 0.6);
        gb.mesh.rotation.x += 0.15;
        gb.mesh.scale.setScalar(Math.max(0.05, 1 - clamped * 0.65));
      }
    },

    setExitProgress(t: number, timeSec: number): void {
      const clamped = THREE.MathUtils.clamp(t, 0, 1);
      const groundOffset = -rootGroup.position.y;
      resetIronArmor();
      auraGroup.visible = true;

      if (auraFloorRing) {
        auraFloorRing.scale.setScalar(1.0 + Math.sin(timeSec * 4) * 0.15);
        auraFloorRing.position.y = 0.035 + groundOffset;
        auraFloorRing.rotation.z = -timeSec * 3.0;
      }

      if (doomMinions.length > 0) {
        const appear = THREE.MathUtils.clamp(clamped / 0.25, 0, 1);
        for (const bot of doomMinions) {
          bot.group.visible = appear > 0.02;
          bot.group.position.y = groundOffset;
          bot.group.scale.setScalar(Math.max(0.01, appear));
          bot.torso.rotation.x = 0.95;
          bot.head.rotation.x = 0.5;
        }
      }

      if (webLineMesh) {
        webLineMesh.visible = true;
        webLineMesh.rotation.z = -0.18;
      }
      if (ziplineMesh) ziplineMesh.visible = false;
      if (flyingShieldObj && armShieldMesh) {
        flyingShieldObj.visible = false;
        armShieldMesh.visible = true;
      }
      for (const orb of orbiters) {
        const spin = orb.phase + timeSec * 5.2;
        orb.mesh.position.set(Math.cos(spin) * orb.radius, orb.baseY + 0.22, Math.sin(spin) * orb.radius * 0.6);
      }
      for (const lc of lokiClones) {
        lc.visible = true;
        lc.scale.setScalar(Math.max(0.1, 1 - clamped * 0.3));
      }
      for (let i = 0; i < symbioteTendrils.length; i++) {
        symbioteTendrils[i].scale.set(1, 0.8 + Math.sin(timeSec * 8 + i) * 0.3, 1);
      }
      for (let i = 0; i < mandalas.length; i++) {
        mandalas[i].rotation.z = timeSec * (i % 2 === 0 ? 5.5 : -4.8);
      }
      if (cometCone) {
        cometCone.visible = true;
        cometCone.rotation.y = timeSec * 10;
        cometCone.scale.setScalar(1.0 + Math.sin(timeSec * 8) * 0.15);
      }
    },

    clearAuraProps(): void {
      auraGroup.visible = false;
      resetIronArmor();
      if (armShieldMesh) armShieldMesh.visible = true;
      if (flyingShieldObj) flyingShieldObj.visible = false;
    },
  };
}
