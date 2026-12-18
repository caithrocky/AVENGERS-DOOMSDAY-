import type { InputSnapshot } from '../types';

export class InputManager {
  private keys = new Set<string>();

  // Virtual touch state
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchJumpHeld = false;
  private touchFlyHeld = false;
  private touchBlockHeld = false;

  // Edge-triggered action latches (consumed once per simulation tick)
  private latched = {
    light: false,
    heavy: false,
    dodge: false,
    special: false,
    ultimate: false,
    tag: false,
    flyToggle: false,
    pickup: false,
    finisher: false,
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    this.keys.add(e.code);

    if (e.code === 'KeyJ') this.latched.light = true;
    if (e.code === 'KeyK') this.latched.heavy = true;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.latched.dodge = true;
    }
    if (e.code === 'KeyE') this.latched.pickup = true;
    if (e.code === 'KeyR') this.latched.finisher = true;
    if (e.code === 'KeyU') this.latched.special = true;
    if (e.code === 'KeyI') this.latched.ultimate = true;
    if (e.code === 'KeyQ' || e.code === 'KeyT') this.latched.tag = true;
    if (e.code === 'KeyF') this.latched.flyToggle = true;
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = () => {
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchJumpHeld = false;
    this.touchFlyHeld = false;
    this.touchBlockHeld = false;
  };

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  public setTouchStick(x: number, z: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveZ = Math.max(-1, Math.min(1, z));
  }

  public setTouchJump(held: boolean): void {
    this.touchJumpHeld = held;
  }

  public setTouchFly(held: boolean): void {
    this.touchFlyHeld = held;
  }

  public setTouchBlock(held: boolean): void {
    this.touchBlockHeld = held;
  }

  public triggerAction(
    action:
      | 'light'
      | 'heavy'
      | 'dodge'
      | 'special'
      | 'ultimate'
      | 'tag'
      | 'flyToggle'
      | 'pickup'
      | 'finisher',
  ): void {
    this.latched[action] = true;
  }

  public consumeSnapshot(): InputSnapshot {
    let kbX = 0;
    let kbZ = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kbX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kbX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kbZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kbZ += 1;

    const moveX = Math.abs(this.touchMoveX) > 0.05 ? this.touchMoveX : kbX;
    const moveZ = Math.abs(this.touchMoveZ) > 0.05 ? this.touchMoveZ : kbZ;

    const snapshot: InputSnapshot = {
      moveX,
      moveZ,
      jumpHeld: this.touchJumpHeld || this.keys.has('Space'),
      flyHeld: this.touchFlyHeld || this.keys.has('KeyF'),
      flyTogglePressed: this.latched.flyToggle,
      blockHeld: this.touchBlockHeld || this.keys.has('KeyL'),
      lightPressed: this.latched.light,
      heavyPressed: this.latched.heavy,
      dodgePressed: this.latched.dodge,
      specialPressed: this.latched.special,
      ultimatePressed: this.latched.ultimate,
      tagPressed: this.latched.tag,
      pickupPressed: this.latched.pickup,
      finisherPressed: this.latched.finisher,
    };

    this.latched.light = false;
    this.latched.heavy = false;
    this.latched.dodge = false;
    this.latched.special = false;
    this.latched.ultimate = false;
    this.latched.tag = false;
    this.latched.flyToggle = false;
    this.latched.pickup = false;
    this.latched.finisher = false;

    return snapshot;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
