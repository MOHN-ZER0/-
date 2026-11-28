import type { BreathingState, ControlMode } from './types';

export interface StaminaStepInput {
  dt: number;
  moving: boolean;
  sprintingRequested: boolean;
  crouching: boolean;
  slope: number;
  jumpedThisFrame: boolean;
}

export interface StaminaState {
  stamina: number; // 0 .. 100
  exhausted: boolean;
  fatigueDebt: number; // 0 .. 1, rises during prolonged sprinting for panting/recovery
  breathingState: BreathingState;
  breathingIntensity: number; // 0 .. 1
  breathingIntervalSec: number; // target seconds between breath sounds
}

export class StaminaAndBreathingController {
  public stamina = 100;
  public exhausted = false;
  public fatigueDebt = 0;
  public breathingState: BreathingState = 'rest';
  private restRecoveryTimer = 0;

  public reset(initialStamina = 100): void {
    this.stamina = clamp(initialStamina, 0, 100);
    this.exhausted = this.stamina < 8;
    this.fatigueDebt = 0;
    this.breathingState = 'rest';
    this.restRecoveryTimer = 0;
  }

  public canJump(): boolean {
    return this.stamina >= 6;
  }

  public canSprint(): boolean {
    return !this.exhausted && this.stamina > 4;
  }

  public step(input: StaminaStepInput): StaminaState {
    const { dt, moving, sprintingRequested, crouching, slope, jumpedThisFrame } = input;

    if (jumpedThisFrame) {
      this.stamina = Math.max(0, this.stamina - 9.5);
      this.fatigueDebt = Math.min(1, this.fatigueDebt + 0.08);
      if (this.stamina < 5) {
        this.exhausted = true;
      }
    }

    const actuallySprinting =
      sprintingRequested && moving && !crouching && this.canSprint();

    if (actuallySprinting) {
      const slopeCost = Math.max(0, slope) * 5;
      this.stamina = Math.max(0, this.stamina - (16.5 + slopeCost) * dt);
      this.fatigueDebt = Math.min(1, this.fatigueDebt + 0.24 * dt);
      this.restRecoveryTimer = 0;
      if (this.stamina <= 3.5) {
        this.exhausted = true;
      }
    } else if (moving) {
      // Normal walking preserves stamina (tiny drain only on steep uphill)
      const uphillDrain = slope > 0.28 ? (slope - 0.28) * 3.5 : 0;
      if (uphillDrain > 0) {
        this.stamina = Math.max(0, this.stamina - uphillDrain * dt);
      } else {
        this.stamina = Math.min(100, this.stamina + 6.5 * dt);
      }
      this.fatigueDebt = Math.max(0, this.fatigueDebt - 0.09 * dt);
      this.restRecoveryTimer = Math.max(0, this.restRecoveryTimer - dt);
    } else {
      // Standing & resting restores stamina smoothly
      const rate = this.exhausted ? 12.5 : 15.5;
      this.stamina = Math.min(100, this.stamina + rate * dt);
      this.fatigueDebt = Math.max(0, this.fatigueDebt - 0.16 * dt);
      this.restRecoveryTimer += dt;
    }

    if (this.exhausted && this.stamina >= 24) {
      this.exhausted = false;
    }

    // Determine distinct breathing state & acoustic cadence
    let state: BreathingState = 'rest';
    let intensity = 0.14;
    let interval = 3.2;

    if (actuallySprinting && (this.stamina < 45 || this.fatigueDebt > 0.48)) {
      state = 'panting';
      intensity = 0.72 + (1 - this.stamina / 100) * 0.28;
      interval = 0.95;
    } else if (actuallySprinting) {
      state = 'run';
      intensity = 0.48 + this.fatigueDebt * 0.25;
      interval = 1.25;
    } else if (this.stamina < 38 || this.fatigueDebt > 0.35 || this.exhausted) {
      state = moving ? 'panting' : 'recovery';
      // When stamina is very low, breaths become heavier & slightly slower/deeper
      const lowPenalty = this.stamina < 20 ? 0.35 : 0;
      intensity = clamp(0.55 + (1 - this.stamina / 100) * 0.4, 0.45, 1);
      interval = (moving ? 1.15 : 1.45) + lowPenalty;
    } else if (moving) {
      state = 'walk';
      intensity = crouching ? 0.18 : 0.26;
      interval = 2.15;
    } else {
      state = 'rest';
      intensity = 0.12;
      interval = 3.4;
    }

    this.breathingState = state;
    return {
      stamina: this.stamina,
      exhausted: this.exhausted,
      fatigueDebt: this.fatigueDebt,
      breathingState: state,
      breathingIntensity: intensity,
      breathingIntervalSec: interval,
    };
  }
}

export function resolveControlMode(mode: ControlMode): 'pc' | 'mobile' {
  if (mode === 'pc' || mode === 'mobile') return mode;
  if (typeof window === 'undefined') return 'pc';

  const hasCoarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const maxTouch = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const narrowScreen = window.innerWidth <= 900;

  if (hasCoarse || (maxTouch > 0 && narrowScreen)) {
    return 'mobile';
  }
  return 'pc';
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
