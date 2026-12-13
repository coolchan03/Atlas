import fs from 'fs';
import path from 'path';
import { openDefaultAppsSettings } from '../../../src/assistant/DefaultAssistantCard';

describe('Atlas as the phone assistant', () => {
  it('opens Default apps, and the app page when that page is missing', async () => {
    const send = jest.fn().mockRejectedValueOnce(new Error('no page'));
    const settings = jest.fn().mockResolvedValue(undefined);
    await openDefaultAppsSettings(send, settings);
    expect(send).toHaveBeenCalledWith('android.settings.MANAGE_DEFAULT_APPS_SETTINGS');
    expect(settings).toHaveBeenCalled();
  });

  it('declares an activity for the assist action', () => {
    const manifest = fs.readFileSync(path.join(__dirname, '../../../android/app/src/main/AndroidManifest.xml'), 'utf8');
    expect(manifest).toMatch(/AssistActivity[\s\S]{0,600}android\.intent\.action\.ASSIST/);
  });
});
