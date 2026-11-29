import { describe, expect, it } from 'vitest';
import { SENSORS } from './defaults';

describe('Unreal CineCamera filmback presets', () => {
  it('match FilmbackPresets in UE5 BaseEngine.ini ([/Script/CinematicCamera.CineCameraSettings])', () => {
    const ue = SENSORS.find((s) => s.id === 'ueCine')!;
    expect(ue.modes.map((m) => [m.label, m.widthMm, m.heightMm])).toEqual([
      ['16:9 Digital Film', 23.76, 13.365], // DefaultFilmbackPreset
      ['16:9 Film', 24, 13.5],
      ['16:9 DSLR', 36, 20.25],
      ['Super 8mm', 5.79, 4.01],
      ['Super 16mm', 12.52, 7.58],
      ['Super 35mm', 24.89, 18.66],
      ['35mm Academy', 21.946, 16.002],
      ['35mm Full Aperture', 24.892, 18.9121],
      ['35mm VistaVision', 37.719, 25.146],
      ['IMAX 70mm', 70.41, 56.63],
      ['APS-C (Canon)', 22.2, 14.8],
      ['Full Frame DSLR', 36, 24],
      ['Micro Four Thirds', 17.3, 13],
    ]);
  });
});
