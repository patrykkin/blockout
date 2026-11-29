import { describe, expect, it } from 'vitest';
import { DEG, cropToAspect, depthOfField, fovDiag, fovH, fovV, frameSizeAt, shotSize } from './optics';
import { crossingCameras, goodSide, sideOfAxis } from './axis';
import { dialogueCoverage } from './coverage';
import { formatName, setupLabel } from './naming';
import { HIERARCHIES } from './defaults';

const S35_W = 27.99;
const S35_H = 19.22;

describe('optics', () => {
  it('matches the values used in the phase-0 design (ALEXA 35 open gate)', () => {
    expect(fovH(S35_W, 50) * DEG).toBeCloseTo(31.3, 1);
    expect(fovH(S35_W, 24) * DEG).toBeCloseTo(60.5, 1);
    expect(fovH(S35_W, 85) * DEG).toBeCloseTo(18.7, 1);
  });

  it('computes vertical and diagonal FOV', () => {
    expect(fovV(S35_H, 50) * DEG).toBeCloseTo(21.8, 1);
    expect(fovDiag(S35_W, S35_H, 50) * DEG).toBeGreaterThan(fovH(S35_W, 50) * DEG);
  });

  it('widens horizontal FOV with anamorphic squeeze', () => {
    expect(fovH(S35_W, 50, 2)).toBeGreaterThan(fovH(S35_W, 50));
  });

  it('classifies shot size from frame width at subject', () => {
    const w = frameSizeAt(2.73, fovH(S35_W, 50)); // OTS 1B from the design: ~1.53 m
    expect(shotSize(w)).toBe('MS');
    expect(shotSize(0.3)).toBe('ECU');
    expect(shotSize(10)).toBe('EWS');
  });

  it('computes depth of field', () => {
    const dof = depthOfField(50, 2.8, 3, 0.022);
    expect(dof.near).toBeLessThan(3);
    expect(dof.far).toBeGreaterThan(3);
    expect(Number.isFinite(dof.total)).toBe(true);
    const beyond = depthOfField(18, 8, 50, 0.022);
    expect(beyond.far).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('axis', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 2, y: 0 };
  it('tells sides apart', () => {
    expect(sideOfAxis(a, b, { x: 1, y: 1 })).not.toBe(sideOfAxis(a, b, { x: 1, y: -1 }));
  });
  it('flags the camera that crosses the line', () => {
    const cams = [{ x: 1, y: 2 }, { x: 0, y: 1 }, { x: 1, y: -2 }];
    expect(goodSide(a, b, cams)).toBe(sideOfAxis(a, b, { x: 1, y: 2 }));
    expect(crossingCameras(a, b, cams)).toEqual([2]);
  });
});

describe('coverage', () => {
  it('puts master, both OTS and both clean singles on one side of the axis', () => {
    const a = { x: 3.1, y: 3 };
    const b = { x: 4.9, y: 3 };
    const cams = dialogueCoverage(a, b, [], { w: 8, h: 6 });
    expect(cams).toHaveLength(5);
    const sides = new Set(cams.map((c) => sideOfAxis(a, b, c.pos)));
    expect(sides.size).toBe(1);
    expect(cams.every((c) => c.pos.y > 3)).toBe(true); // faces the viewer by default
  });
});

describe('naming', () => {
  it('builds game names from the hierarchy template', () => {
    const g = HIERARCHIES.game;
    expect(
      formatName(g.template, g.levels, { act: 2, level: 3, sublevel: 1, quest: 12, cin: 10, shot: 20 }),
    ).toBe('A02_L03_SL01_Q12_CIN010_SH020');
  });
  it('labels setups 1A…1Z, 1AA', () => {
    expect(setupLabel(1, 0)).toBe('1A');
    expect(setupLabel(1, 25)).toBe('1Z');
    expect(setupLabel(1, 26)).toBe('1AA');
  });
});

describe('delivery aspect', () => {
  it('crops the sensor to the frame: wider cuts height, narrower cuts width', () => {
    expect(cropToAspect(S35_W, S35_H, 2.39)).toEqual({ w: S35_W, h: S35_W / 2.39 });
    expect(cropToAspect(S35_W, S35_H, 1)).toEqual({ w: S35_H, h: S35_H });
    expect(cropToAspect(S35_W, S35_H)).toEqual({ w: S35_W, h: S35_H });
  });

  it('narrows the camera FOV only where the frame is cropped', async () => {
    const { cameraFov } = await import('./camera');
    const cam = { sensorId: 'alexa35', sensorModeId: 'og32', lens: { kind: 'prime', focal: 50, squeeze: 1 } } as Parameters<typeof cameraFov>[0];
    expect(cameraFov(cam, { aspect: 2.39 }).h).toBeCloseTo(cameraFov(cam).h);
    expect(cameraFov(cam, { aspect: 2.39 }).v).toBeLessThan(cameraFov(cam).v);
    expect(cameraFov(cam, { aspect: 9 / 16 }).h).toBeLessThan(cameraFov(cam).h);
  });
});
