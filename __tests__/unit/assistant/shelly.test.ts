import fs from 'fs';
import path from 'path';
import { APP_CONFIG } from '../../../src/constants';
import { DEFAULT_SETTINGS } from '../../../src/stores/appStore';
import { SHELLY_NAME, SHELLY_VARIANTS } from '../../../src/assistant/ShellyArt';

describe('Shelly is the assistant; Atlantis stays the app', () => {
  it('uses the name Shelly in the assistant prompts', () => {
    expect(SHELLY_NAME).toBe('Shelly');
    expect(APP_CONFIG.defaultSystemPrompt).toContain('You are Shelly');
    expect(DEFAULT_SETTINGS.systemPrompt).toContain('You are Shelly');
  });

  it('has a picture for the base pose and each activity', () => {
    expect(SHELLY_VARIANTS).toEqual(['mascot', 'research', 'coding', 'learning', 'planning', 'celebrate']);
    for (const variant of SHELLY_VARIANTS) {
      const file = path.join(__dirname, '../../../src/assets/shelly', `${variant}.png`);
      expect(fs.existsSync(file)).toBe(true);
      expect(fs.statSync(file).size).toBeGreaterThan(1000);
    }
  });
});
