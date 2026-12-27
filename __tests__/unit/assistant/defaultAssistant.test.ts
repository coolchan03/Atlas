import fs from 'fs';
import path from 'path';
import { openDefaultAppsSettings } from '../../../src/assistant/DefaultAssistantCard';

describe('Atlas as the phone assistant', () => {
  it('opens the assistant settings page first', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const settings = jest.fn().mockResolvedValue(undefined);
    await openDefaultAppsSettings(send, settings);
    expect(send).toHaveBeenCalledWith('android.settings.VOICE_INPUT_SETTINGS');
    expect(send).toHaveBeenCalledTimes(1);
    expect(settings).not.toHaveBeenCalled();
  });

  it('falls back to Default apps, and then the app page, when a page is missing', async () => {
    const send = jest.fn()
      .mockRejectedValueOnce(new Error('no assistant page'))
      .mockResolvedValueOnce(undefined);
    const settings = jest.fn().mockResolvedValue(undefined);
    await openDefaultAppsSettings(send, settings);
    expect(send).toHaveBeenNthCalledWith(1, 'android.settings.VOICE_INPUT_SETTINGS');
    expect(send).toHaveBeenNthCalledWith(2, 'android.settings.MANAGE_DEFAULT_APPS_SETTINGS');
    expect(settings).not.toHaveBeenCalled();

    const bothFail = jest.fn().mockRejectedValue(new Error('missing'));
    const appSettings = jest.fn().mockResolvedValue(undefined);
    await openDefaultAppsSettings(bothFail, appSettings);
    expect(appSettings).toHaveBeenCalled();
  });

  it('declares an activity for the assist action that opens a new chat', () => {
    const manifest = fs.readFileSync(path.join(__dirname, '../../../android/app/src/main/AndroidManifest.xml'), 'utf8');
    expect(manifest).toMatch(/AssistActivity[\s\S]{0,600}android\.intent\.action\.ASSIST/);
    const activity = fs.readFileSync(path.join(__dirname, '../../../android/app/src/main/java/ai/offgridmobile/AssistActivity.kt'), 'utf8');
    expect(activity).toContain('atlas://app/assist');
    expect(activity).toContain('Intent.ACTION_VIEW');
    // An assist activity gets no AssistStructure from Android (that comes only to a voice interaction session), so it reads
    // nothing from the screen and must not call the missing Intent.EXTRA_ASSIST_STRUCTURE constant.
    expect(activity).not.toContain('EXTRA_ASSIST_STRUCTURE');
    expect(activity).not.toContain('AssistStructure');
  });
});
