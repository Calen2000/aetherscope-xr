import * as THREE from 'three';

export type HapticPattern = 'uiClick' | 'glassClink' | 'barrelDetent';

export interface XrInteractionState {
  twistDelta: number;
  gravityX: number;
  gravityY: number;
  shakeTriggered: boolean;
  grabbing: boolean;
}

const HAPTIC_SPECS: Record<HapticPattern, { intensity: number; durationMs: number; vibrateMs: number }> = {
  uiClick: { intensity: 0.28, durationMs: 16, vibrateMs: 10 },
  glassClink: { intensity: 0.52, durationMs: 38, vibrateMs: 22 },
  barrelDetent: { intensity: 0.34, durationMs: 20, vibrateMs: 12 },
};

/**
 * Fires subtle tactile haptics across active WebXR controllers (with mobile vibration fallback).
 */
export function triggerHapticPulse(
  session: XRSession | null,
  pattern: HapticPattern,
  handedness?: 'left' | 'right'
): void {
  const spec = HAPTIC_SPECS[pattern];
  let firedXr = false;

  if (session && session.inputSources) {
    for (const source of session.inputSources) {
      if (handedness && source.handedness !== handedness) continue;
      const gp = source.gamepad as (Gamepad & {
        hapticActuators?: Array<{ pulse?: (value: number, duration: number) => Promise<boolean> }>;
      }) | null;
      const actuator = gp?.hapticActuators?.[0];
      if (actuator && typeof actuator.pulse === 'function') {
        try {
          void actuator.pulse(spec.intensity, spec.durationMs);
          firedXr = true;
        } catch {
          // ignore unsupported actuator
        }
      }
    }
  }

  if (!firedXr && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(spec.vibrateMs);
    } catch {
      // ignore vibration block
    }
  }
}

/**
 * Tracks WebXR controller grab-to-twist barrel rotation, tilt-to-gravity shift,
 * and gentle shake-to-scatter impulses with zero per-frame object allocations.
 */
export class XrBarrelInteractionTracker {
  private grabbing = false;
  private lastRoll = 0;
  private hasLastPos = false;
  private lastPos = new THREE.Vector3();
  private prevVel = new THREE.Vector3();
  private curPos = new THREE.Vector3();
  private curVel = new THREE.Vector3();
  private curEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private curQuat = new THREE.Quaternion();
  private lastShakeMs = 0;
  private detentAccum = 0;

  private readonly outState: XrInteractionState = {
    twistDelta: 0,
    gravityX: 0,
    gravityY: 0,
    shakeTriggered: false,
    grabbing: false,
  };

  setGrabbing(active: boolean): void {
    this.grabbing = active;
    if (!active) {
      this.detentAccum = 0;
    }
  }

  reset(): void {
    this.grabbing = false;
    this.hasLastPos = false;
    this.prevVel.set(0, 0, 0);
    this.detentAccum = 0;
  }

  /**
   * Samples the primary WebXR controller pose each frame.
   * Returns a reused mutable state object (zero allocations in XR hot path).
   */
  updateFromController(
    controller: THREE.Object3D | null,
    dtSec: number,
    nowMs: number,
    session: XRSession | null
  ): XrInteractionState {
    this.outState.twistDelta = 0;
    this.outState.shakeTriggered = false;
    this.outState.grabbing = this.grabbing;

    if (!controller || dtSec <= 0.0005) {
      this.outState.gravityX *= 0.92;
      this.outState.gravityY *= 0.92;
      return this.outState;
    }

    controller.getWorldPosition(this.curPos);
    controller.getWorldQuaternion(this.curQuat);
    this.curEuler.setFromQuaternion(this.curQuat, 'YXZ');

    // 1. Tilt-to-gravity: controller roll/pitch smoothly leans the fluid/shard gravity vector
    const targetGx = THREE.MathUtils.clamp(-Math.sin(this.curEuler.z), -1, 1);
    const targetGy = THREE.MathUtils.clamp(Math.sin(this.curEuler.x), -1, 1);
    const gravAlpha = 1 - Math.exp(-6.0 * dtSec);
    this.outState.gravityX += (targetGx - this.outState.gravityX) * gravAlpha;
    this.outState.gravityY += (targetGy - this.outState.gravityY) * gravAlpha;

    // 2. Grab-to-twist barrel rotation with subtle tactile detents
    if (this.grabbing) {
      let dRoll = this.curEuler.z - this.lastRoll;
      if (dRoll > Math.PI) dRoll -= Math.PI * 2;
      if (dRoll < -Math.PI) dRoll += Math.PI * 2;
      if (Math.abs(dRoll) < 0.7) {
        this.outState.twistDelta = dRoll;
        this.detentAccum += Math.abs(dRoll);
        if (this.detentAccum >= 0.22) {
          this.detentAccum = 0;
          triggerHapticPulse(session, 'barrelDetent');
        }
      }
    }
    this.lastRoll = this.curEuler.z;

    // 3. Gentle shake-to-scatter detection via sudden acceleration reversal
    if (this.hasLastPos) {
      this.curVel.copy(this.curPos).sub(this.lastPos).divideScalar(dtSec);
      const accelMag = this.curVel.distanceTo(this.prevVel) / dtSec;
      if (accelMag > 26 && this.curVel.length() > 1.15 && nowMs - this.lastShakeMs > 1100) {
        this.lastShakeMs = nowMs;
        this.outState.shakeTriggered = true;
        triggerHapticPulse(session, 'glassClink');
      }
      this.prevVel.copy(this.curVel);
    } else {
      this.hasLastPos = true;
      this.prevVel.set(0, 0, 0);
    }
    this.lastPos.copy(this.curPos);

    return this.outState;
  }
}
