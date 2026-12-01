import { describe, expect, it } from 'vitest';
import appJson from '../app.json';

/**
 * Apple rejects a binary (ITMS-90683) when a linked library references a
 * protected API and Info.plist lacks its purpose string, even if STACKED never
 * calls it. Turning one of these off in app.json must fail here, not at upload.
 */
type PluginEntry = string | [string, Record<string, unknown>];
const plugins = appJson.expo.plugins as PluginEntry[];
const options = (name: string) => {
  const entry = plugins.find((p) => (Array.isArray(p) ? p[0] : p) === name);
  return Array.isArray(entry) ? entry[1] : {};
};
const purpose = (value: unknown) => typeof value === 'string' && value.length > 20;

describe('iOS purpose strings', () => {
  it('location: while-in-use and motion (expo-location links CoreMotion)', () => {
    expect(purpose(options('expo-location').locationWhenInUsePermission)).toBe(true);
    expect(purpose(options('expo-location').motionUsagePermission)).toBe(true);
  });
  it('camera', () => {
    expect(purpose(options('expo-camera').cameraPermission)).toBe(true);
  });
  it('never asks for background location', () => {
    expect(options('expo-location').isIosBackgroundLocationEnabled).toBe(false);
    expect(options('expo-location').locationAlwaysPermission).toBe(false);
  });
});
