/**
 * Optics: field of view, frame size at subject, shot size, depth of field.
 * Pure functions, no state. Distances in metres, sensor/focal in millimetres, angles in radians.
 */
import type { ShotSizeDef } from './types';

export const DEG = 180 / Math.PI;

/** Horizontal FOV. `squeeze` > 1 for anamorphic lenses widens the horizontal angle. */
export function fovH(sensorWidthMm: number, focalMm: number, squeeze = 1): number {
  return 2 * Math.atan((sensorWidthMm * squeeze) / (2 * focalMm));
}

/**
 * The part of a sensor (desqueezed width × height, mm) that a delivery aspect ratio uses:
 * wider than the sensor crops top and bottom, narrower crops the sides.
 */
export function cropToAspect(widthMm: number, heightMm: number, aspect?: number): { w: number; h: number } {
  if (!aspect || aspect <= 0) return { w: widthMm, h: heightMm };
  return aspect > widthMm / heightMm ? { w: widthMm, h: widthMm / aspect } : { w: heightMm * aspect, h: heightMm };
}

export function fovV(sensorHeightMm: number, focalMm: number): number {
  return 2 * Math.atan(sensorHeightMm / (2 * focalMm));
}

export function fovDiag(sensorWidthMm: number, sensorHeightMm: number, focalMm: number, squeeze = 1): number {
  const w = sensorWidthMm * squeeze;
  return 2 * Math.atan(Math.hypot(w, sensorHeightMm) / (2 * focalMm));
}

/** Width (or height) of the frame at a given distance for a given angle of view. */
export function frameSizeAt(distanceM: number, fov: number): number {
  return 2 * distanceM * Math.tan(fov / 2);
}

export const DEFAULT_SHOT_SIZES: ShotSizeDef[] = [
  { code: 'ECU', maxFrameWidth: 0.35 },
  { code: 'CU', maxFrameWidth: 0.7 },
  { code: 'MCU', maxFrameWidth: 1.2 },
  { code: 'MS', maxFrameWidth: 2.0 },
  { code: 'MWS', maxFrameWidth: 3.5 },
  { code: 'WS', maxFrameWidth: 6.0 },
  { code: 'EWS', maxFrameWidth: Number.POSITIVE_INFINITY },
];

/** Classify a shot by the horizontal frame width at the subject. */
export function shotSize(frameWidthM: number, sizes: ShotSizeDef[] = DEFAULT_SHOT_SIZES): string {
  for (const s of sizes) if (frameWidthM < s.maxFrameWidth) return s.code;
  return sizes[sizes.length - 1]?.code ?? 'EWS';
}

/** Circle of confusion from sensor diagonal (common d/1500 rule), mm. */
export function circleOfConfusion(sensorWidthMm: number, sensorHeightMm: number): number {
  return Math.hypot(sensorWidthMm, sensorHeightMm) / 1500;
}

export interface DepthOfField {
  hyperfocal: number; // metres
  near: number; // metres
  far: number; // metres, Infinity beyond hyperfocal
  total: number; // metres
}

/**
 * Depth of field (thin-lens approximation). T-stop is used as the f-number,
 * which is what crews do on set; the transmission loss does not change DOF.
 */
export function depthOfField(focalMm: number, tStop: number, focusM: number, cocMm: number): DepthOfField {
  const f = focalMm;
  const s = focusM * 1000;
  const H = (f * f) / (tStop * cocMm) + f; // mm
  const near = (s * (H - f)) / (H + s - 2 * f);
  const far = s >= H ? Number.POSITIVE_INFINITY : (s * (H - f)) / (H - s);
  return {
    hyperfocal: H / 1000,
    near: near / 1000,
    far: far / 1000,
    total: far === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : (far - near) / 1000,
  };
}
