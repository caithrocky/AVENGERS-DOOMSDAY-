import type { AIDifficulty, CombatState, InputSnapshot, NimSettings, WeaponStyle } from '../types';

export type TacticalDirective = 'RUSHDOWN' | 'COUNTER' | 'ZONING' | 'EVADE' | 'TAG';

export interface AIStateSnapshot {
  distance: number;
  dx: number;
  dz: number;
  selfHpRatio: number;
  selfGuardRatio: number;
  selfMeter: number;
  selfState: CombatState;
  selfCanFly: boolean;
  selfIsFlying: boolean;
  selfY: number;
  opponentY: number;
  opponentIsFlying: boolean;
  opponentState: CombatState;
  opponentAttacking: boolean;
  incomingProjectileDist: number;
  canTag: boolean;
  tagCooldown: number;
  is3v3: boolean;
  weaponStyle?: WeaponStyle;
}

export class AIController {
  private decisionTimer = 0;
  private comboStepRemaining = 0;
  private blockHoldTimer = 0;
  private nimDirective: TacticalDirective | null = null;
  private nimLastPoll = 0;
  private nimInFlight = false;

  public getLastDirective(): TacticalDirective | null {
    return this.nimDirective;
  }

  public reset(): void {
    this.decisionTimer = 0;
    this.comboStepRemaining = 0;
    this.blockHoldTimer = 0;
    this.nimDirective = null;
  }

  public computeInput(
    dt: number,
    difficulty: AIDifficulty,
    state: AIStateSnapshot,
    nim: NimSettings,
  ): InputSnapshot {
    const input: InputSnapshot = {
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
    };

    const reactionChance = difficulty === 'doomsday' ? 0.88 : difficulty === 'heroic' ? 0.62 : 0.32;
    const aggression = difficulty === 'doomsday' ? 0.86 : difficulty === 'heroic' ? 0.64 : 0.4;
    const decisionInterval = difficulty === 'doomsday' ? 0.09 : difficulty === 'heroic' ? 0.15 : 0.24;

    // Optional NVIDIA NIM Tactical Advisor (non-blocking, offline-safe fallback)
    const now = performance.now();
    if (
      nim.enabled &&
      nim.apiKey.trim().length > 0 &&
      typeof navigator !== 'undefined' &&
      navigator.onLine &&
      !this.nimInFlight &&
      now - this.nimLastPoll > 4500
    ) {
      this.nimLastPoll = now;
      void this.pollNimDirective(state, nim);
    }

    // 1. 3v3 Tag-Out when low HP
    if (
      state.is3v3 &&
      state.canTag &&
      state.tagCooldown <= 0 &&
      (state.selfHpRatio < 0.25 || this.nimDirective === 'TAG') &&
      Math.random() < 0.16
    ) {
      input.tagPressed = true;
      return input;
    }

    const bias = this.nimDirective;
    const isZonerArchetype = state.weaponStyle === 'chaos_orbs' || state.weaponStyle === 'repulsors';
    const preferZoning = bias === 'ZONING' || (!bias && isZonerArchetype && state.selfMeter >= 30);
    const preferEvade = bias === 'EVADE';
    const preferCounter = bias === 'COUNTER';
    const preferRush = bias === 'RUSHDOWN';

    // 2. Reactive Defense & COUNTER Whiff-Punish
    if (this.blockHoldTimer > 0 && !state.selfIsFlying) {
      this.blockHoldTimer -= dt;
      if (
        (preferCounter || difficulty === 'doomsday') &&
        state.opponentState === 'attack_recovery' &&
        state.distance < 2.7
      ) {
        this.blockHoldTimer = 0;
        input.lightPressed = true;
        this.comboStepRemaining = difficulty === 'doomsday' ? 3 : 2;
        return input;
      }
      input.blockHeld = true;
      return input;
    }

    const threatened =
      (state.opponentAttacking && state.distance < 3.0) ||
      (state.incomingProjectileDist > 0 && state.incomingProjectileDist < 4.8);

    const counterDefenseMult = preferCounter ? 1.35 : 1.0;
    if (
      threatened &&
      state.selfGuardRatio > 0.2 &&
      Math.random() < reactionChance * counterDefenseMult * dt * 11
    ) {
      if (state.incomingProjectileDist > 0 && Math.random() < 0.56) {
        if (state.selfCanFly && !state.selfIsFlying && difficulty !== 'recruit') {
          input.flyTogglePressed = true;
        } else if (Math.random() < 0.55) {
          input.jumpHeld = true;
        } else {
          input.dodgePressed = true;
          input.moveX = Math.sign(state.dx || 1);
        }
      } else if (Math.random() < (preferEvade ? 0.45 : 0.25) && difficulty !== 'recruit') {
        input.dodgePressed = true;
        input.moveX = -Math.sign(state.dx || 1);
      } else if (!state.selfIsFlying) {
        this.blockHoldTimer = (preferCounter ? 0.34 : 0.22) + Math.random() * 0.2;
        input.blockHeld = true;
      }
      return input;
    }

    // Immediate whiff punish when opponent whiffs close-range
    if (
      (preferCounter || difficulty !== 'recruit') &&
      (state.opponentState === 'attack_recovery' || state.opponentState === 'guard_break') &&
      state.distance < 2.6 &&
      Math.random() < reactionChance * dt * 10
    ) {
      input.lightPressed = true;
      this.comboStepRemaining = difficulty === 'doomsday' ? 3 : 2;
      return input;
    }

    // 3. Continue buffered combo chain
    if (this.comboStepRemaining > 0 && state.distance < 2.8) {
      this.comboStepRemaining--;
      if (this.comboStepRemaining === 0 && Math.random() < 0.55) {
        input.heavyPressed = true;
      } else {
        input.lightPressed = true;
      }
      return input;
    }

    // 4. Periodic Tactical Decision (including Superhero Flight!)
    this.decisionTimer -= dt;
    const dirX = state.dx >= 0 ? 1 : -1;

    if (this.decisionTimer <= 0) {
      this.decisionTimer = decisionInterval * (0.8 + Math.random() * 0.4);

      // Aerial engagement: take flight when opponent flies or occasionally for aerial supremacy
      if (state.selfCanFly && difficulty !== 'recruit') {
        if (!state.selfIsFlying && (state.opponentIsFlying || state.opponentY > 1.2) && Math.random() < 0.7) {
          input.flyTogglePressed = true;
          return input;
        }
        if (!state.selfIsFlying && Math.random() < (isZonerArchetype ? 0.14 : 0.08)) {
          input.flyTogglePressed = true;
          return input;
        }
        if (state.selfIsFlying && !state.opponentIsFlying && state.distance < 2.2 && Math.random() < 0.12) {
          input.flyTogglePressed = true;
          return input;
        }
      }

      if (state.selfMeter >= 100 && state.distance < 6.5 && Math.random() < aggression) {
        input.ultimatePressed = true;
        return input;
      }

      if (
        state.selfMeter >= 30 &&
        state.distance >= 2.2 &&
        state.distance < 9.5 &&
        Math.random() < (preferZoning || state.selfIsFlying ? 0.72 : aggression * 0.45)
      ) {
        input.specialPressed = true;
        return input;
      }

      if (state.distance < 2.6 && Math.abs(state.selfY - state.opponentY) < 1.35) {
        const roll = Math.random();
        const closeAggression = preferCounter ? aggression * 0.7 : aggression;
        if (roll < closeAggression) {
          input.lightPressed = true;
          this.comboStepRemaining = difficulty === 'doomsday' ? 3 : difficulty === 'heroic' ? 2 : 1;
        } else if (roll < closeAggression + 0.18) {
          input.heavyPressed = true;
        } else if (preferEvade || roll > 0.88) {
          input.dodgePressed = true;
          input.moveX = -dirX;
        }
      } else if (state.distance < 4.5 && !state.selfIsFlying && Math.random() < 0.12 && difficulty !== 'recruit') {
        input.moveX = dirX;
        input.jumpHeld = true;
      }
    }

    // 5. Altitude Tracking while Flying
    if (state.selfIsFlying) {
      const targetY = state.opponentIsFlying
        ? state.opponentY
        : preferZoning
          ? 1.85
          : state.distance < 2.6
            ? 0.65
            : 1.45;
      if (state.selfY < targetY - 0.3) {
        input.moveZ = -0.8;
      } else if (state.selfY > targetY + 0.35) {
        input.moveZ = 0.8;
      }
    }

    // 6. 2.5D Footwork & Aerial Spacing
    if (preferZoning && state.distance < 4.2) {
      input.moveX = -dirX * 0.85;
    } else if (preferCounter && state.distance < 2.8 && state.distance > 1.8) {
      input.moveX = -dirX * 0.35;
    } else if (state.distance > (preferRush ? 1.55 : 2.0)) {
      input.moveX = dirX * (preferRush ? 1.0 : 0.9);
    } else if (state.distance < 1.15) {
      input.moveX = -dirX * 0.55;
    }

    return input;
  }

  private async pollNimDirective(state: AIStateSnapshot, nim: NimSettings): Promise<void> {
    this.nimInFlight = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 1400);

    try {
      const response = await fetch(nim.endpointUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${nim.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: nim.model || 'meta/llama-3.1-8b-instruct',
          max_tokens: 12,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content:
                'You are a fighting game AI tactician. Reply with ONLY ONE WORD from: RUSHDOWN, COUNTER, ZONING, EVADE, TAG.',
            },
            {
              role: 'user',
              content: `dist=${state.distance.toFixed(1)}, hp=${Math.round(state.selfHpRatio * 100)}%, guard=${Math.round(state.selfGuardRatio * 100)}%, meter=${Math.round(state.selfMeter)}, canTag=${state.canTag}`,
            },
          ],
        }),
      });

      if (!response.ok) return;
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const word = data.choices?.[0]?.message?.content?.trim().toUpperCase() ?? '';
      const valid: TacticalDirective[] = ['RUSHDOWN', 'COUNTER', 'ZONING', 'EVADE', 'TAG'];
      const match = valid.find((v) => word.includes(v));
      if (match) {
        this.nimDirective = match;
      }
    } catch {
      // Offline / Timeout -> silent offline AI fallback
    } finally {
      window.clearTimeout(timeoutId);
      this.nimInFlight = false;
    }
  }
}
