import fs from 'fs';
import path from 'path';
import { APP_CONFIG, ONBOARDING_SLIDES } from '../../../src/constants';
import { DEFAULT_SETTINGS } from '../../../src/stores/appStore';
import { SHELLY_NAME, SHELLY_VARIANTS, shellyVariantFor } from '../../../src/assistant/ShellyArt';

describe('Shelly is the assistant; Atlantis stays the app', () => {
  it('uses the name Shelly in the assistant prompts', () => {
    expect(SHELLY_NAME).toBe('Shelly');
    expect(APP_CONFIG.defaultSystemPrompt).toContain('You are Shelly');
    expect(DEFAULT_SETTINGS.systemPrompt).toContain('You are Shelly');
  });

  it('introduces Shelly on the first onboarding slide and keeps Atlantis as the app', () => {
    expect(ONBOARDING_SLIDES[0]).toMatchObject({ id: 'shelly', keyword: 'SHELLY' });
    expect(ONBOARDING_SLIDES[0].title).toContain('Shelly');
    expect(ONBOARDING_SLIDES[0].description).toContain('The app is Atlantis. The assistant is Shelly.');
  });

  it('has a picture for the base pose and each activity', () => {
    expect(SHELLY_VARIANTS).toEqual(['mascot', 'research', 'coding', 'learning', 'planning', 'celebrate', 'review', 'writing', 'alert', 'warning', 'urgent', 'approved', 'settings', 'desk', 'sleeping', 'joyful']);
    for (const variant of SHELLY_VARIANTS) {
      const file = path.join(__dirname, '../../../src/assets/shelly', `${variant}.png`);
      expect(fs.existsSync(file)).toBe(true);
      expect(fs.statSync(file).size).toBeGreaterThan(1000);
    }
  });

  it('picks the drawing that matches the chat mode', () => {
    expect(shellyVariantFor({})).toBe('mascot');
    expect(shellyVariantFor({ research: true })).toBe('research');
    expect(shellyVariantFor({ isCoding: true })).toBe('coding');
    expect(shellyVariantFor({ agentId: 'coder' })).toBe('coding');
    expect(shellyVariantFor({ agentId: 'writer' })).toBe('writing');
    expect(shellyVariantFor({ agentId: 'writer', research: true })).toBe('research');
  });
});
