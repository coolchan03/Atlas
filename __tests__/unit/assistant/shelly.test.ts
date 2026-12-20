import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { APP_CONFIG, ONBOARDING_SLIDES } from '../../../src/constants';
import { DEFAULT_SETTINGS } from '../../../src/stores/appStore';
import { SHELLY_NAME, SHELLY_VARIANTS, shellyVariantFor } from '../../../src/assistant/ShellyArt';
import {
  SHELLY_DESCRIPTION,
  SHELLY_GREETING,
  SHELLY_SHORT_PROMPT,
  SHELLY_SYSTEM_PROMPT,
  SHELLY_TAGLINE,
} from '../../../src/assistant/shellyIdentity';

const root = path.join(__dirname, '../../..');
const sha = (file: string) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

describe('Shelly is the identity of the app and the assistant', () => {
  it('uses the name Shelly in the assistant prompts and shared identity text', () => {
    expect(SHELLY_NAME).toBe('Shelly');
    expect(SHELLY_TAGLINE).toBe('Your private, on-device assistant.');
    expect(SHELLY_GREETING).toBe("Hi, I'm Shelly.");
    expect(SHELLY_DESCRIPTION).toContain(SHELLY_NAME);
    expect(APP_CONFIG.defaultSystemPrompt).toContain('You are Shelly');
    expect(APP_CONFIG.defaultSystemPrompt).toBe(SHELLY_SYSTEM_PROMPT);
    expect(DEFAULT_SETTINGS.systemPrompt).toContain('You are Shelly');
    expect(DEFAULT_SETTINGS.systemPrompt).toBe(SHELLY_SHORT_PROMPT);
  });

  it('tells the onboarding story with Shelly and one of her poses on every slide', () => {
    expect(ONBOARDING_SLIDES.length).toBeGreaterThanOrEqual(3);
    for (const slide of ONBOARDING_SLIDES) {
      expect(`${slide.title} ${slide.description}`).toContain('Shelly');
      expect(SHELLY_VARIANTS).toContain(slide.variant);
    }
    expect(ONBOARDING_SLIDES[0].variant).toBe('mascot');
  });

  it('has a picture for the base pose and each activity', () => {
    expect(SHELLY_VARIANTS).toEqual(['mascot', 'research', 'coding', 'learning', 'planning', 'celebrate']);
    for (const variant of SHELLY_VARIANTS) {
      const file = path.join(root, 'src/assets/shelly', `${variant}.png`);
      expect(fs.existsSync(file)).toBe(true);
      expect(fs.statSync(file).size).toBeGreaterThan(1000);
    }
  });

  it('picks the drawing that matches the chat mode', () => {
    expect(shellyVariantFor({})).toBe('mascot');
    expect(shellyVariantFor({ research: true })).toBe('research');
    expect(shellyVariantFor({ isCoding: true })).toBe('coding');
    expect(shellyVariantFor({ agentId: 'coder' })).toBe('coding');
    expect(shellyVariantFor({ agentId: 'writer', research: true })).toBe('research');
  });

  it('ships the Shelly launcher icon, adaptive layers and one splash/launcher image', () => {
    const brand = path.join(root, 'branding/shelly-app-icon.png');
    expect(fs.existsSync(brand)).toBe(true);
    const res = path.join(root, 'android/app/src/main/res');
    expect(fs.existsSync(path.join(res, 'drawable-xxxhdpi/ic_launcher_foreground.png'))).toBe(true);
    expect(fs.existsSync(path.join(res, 'drawable-xxxhdpi/ic_launcher_monochrome.png'))).toBe(true);
    expect(sha(path.join(res, 'mipmap-xxxhdpi/ic_launcher.png'))).toBe(sha(path.join(res, 'drawable/splash_logo.png')));
  });
});
