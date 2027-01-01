/** Audit F28 source guards: transparent animal art, 48dp targets, scrollable sheets and size-aware widget padding. */
import fs from 'node:fs';
import path from 'node:path';

const { decodePng } = require('../../scripts/lib/imageDiff.cjs');
const root = path.join(__dirname, '..', '..');

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.toLowerCase().endsWith('.png')) out.push(full);
  }
  return out;
}

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

describe('F28 visual guards', () => {
  it('ships every Shelly and agent portrait as RGBA with transparent corners and visible content', () => {
    const files = [
      ...walk(path.join(root, 'src/assets/shelly')),
      ...walk(path.join(root, 'src/assets/agents')),
    ];
    expect(files.length).toBeGreaterThanOrEqual(60);
    for (const file of files) {
      const png = fs.readFileSync(file);
      expect([file, png[25], png[24]]).toEqual([file, 6, 8]);
      const image = decodePng(png);
      const alphaAt = (x: number, y: number) => image.data[(y * image.width + x) * 4 + 3];
      const corners = [
        alphaAt(0, 0), alphaAt(image.width - 1, 0),
        alphaAt(0, image.height - 1), alphaAt(image.width - 1, image.height - 1),
      ];
      expect([file, corners]).toEqual([file, [0, 0, 0, 0]]);
      let opaque = 0;
      for (let i = 3; i < image.data.length; i += 4 * 97) if (image.data[i] === 255) opaque += 1;
      expect([file, opaque > 0]).toEqual([file, true]);
    }
  });

  it('keeps the main touch targets at 48dp or larger', () => {
    const storage = read('src/screens/StorageSettingsScreen.styles.ts');
    for (const name of ['backButton', 'clearAllButton', 'deleteButton']) {
      const block = storage.slice(storage.indexOf(`  ${name}: {`), storage.indexOf('  },', storage.indexOf(`  ${name}: {`)));
      expect([name, block.includes('minHeight: SIZES.touchTarget')]).toEqual([name, true]);
    }
    const chats = read('src/screens/ChatsListScreen.tsx');
    expect(chats).toContain('h4: { minWidth: 48, minHeight: 48');
    expect(chats).toContain('h14: { minWidth: 48, minHeight: 48');
    expect(read('src/chats/ChatsVaultModal.tsx')).toContain('dialogButton: { minWidth: 64, minHeight: SIZES.touchTarget');
    expect(chats).toContain('fabAnchor: { position: \'absolute\' as const, right: 20, bottom: 20, width: 56, height: 56');
    expect(read('src/components/FloatingAddButton.tsx')).toContain('width: 56, height: 56, minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget');
    expect(read('src/screens/ChatsListScreen.styles.ts')).toContain('minHeight: 48');
    expect(read('src/components/Button.tsx')).toContain('minHeight: 48');
  });

  it('puts the onboarding and model manager sheet content inside a scroll view with 48dp rows', () => {
    const onboarding = read('src/components/onboarding/OnboardingSheet.tsx');
    expect(onboarding).toContain('<ScrollView');
    expect(onboarding).toContain('testID="onboarding-sheet-scroll"');
    expect(onboarding).toContain('nestedScrollEnabled');
    expect(onboarding).toContain('minHeight: 48');
    const manager = read('src/components/models/ModelsManagerSheet.tsx');
    expect(manager).toContain('<ScrollView');
    expect(manager).toContain('testID="models-manager-scroll"');
    expect(manager).toContain('minHeight: SIZES.touchTarget');
    expect(manager).toContain('ejectTarget: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget');
  });

  it('gives Android widgets base padding, 40dp resize limits and size-aware padding code', () => {
    for (const layout of ['atlas_widget.xml', 'atlas_custom_widget.xml', 'atlas_canvas_widget.xml']) {
      expect([layout, read(`android/app/src/main/res/layout/${layout}`).includes('android:padding="8dp"')]).toEqual([layout, true]);
    }
    expect(read('android/app/src/main/res/layout/atlas_widget.xml')).toContain('android:id="@+id/atlas_widget_root"');
    for (const info of ['atlas_widget_info.xml', 'atlas_custom_widget_info.xml', 'atlas_canvas_widget_info.xml', 'atlas_feed_widget_info.xml']) {
      const xml = read(`android/app/src/main/res/xml/${info}`);
      expect([info, xml.includes('android:minResizeWidth="40dp"') && xml.includes('android:minResizeHeight="40dp"')]).toEqual([info, true]);
    }
    const sizing = read('android/app/src/main/java/ai/offgridmobile/atlasdevice/AtlasWidgetSizing.kt');
    expect(sizing).toContain('PADDING_1X1_DP = 8');
    expect(sizing).toContain('PADDING_2X1_DP = 12');
    expect(sizing).toContain('PADDING_2X2_DP = 16');
    expect(sizing).toContain('fun paddingDp(widthDp: Int, heightDp: Int)');
    expect(sizing).toContain('views.setViewPadding(rootId, px, px, px, px)');
    expect(read('android/app/src/main/java/ai/offgridmobile/atlasdevice/AtlasWidgetProvider.kt')).toContain('AtlasWidgetSizing.apply');
    expect(read('android/app/src/main/java/ai/offgridmobile/atlasdevice/AtlasCustomWidgetProvider.kt')).toContain('AtlasWidgetSizing.paddingDp');
    expect(read('android/app/src/main/java/ai/offgridmobile/atlasdevice/AtlasFeedWidgetProvider.kt')).toContain('AtlasWidgetSizing.apply');
    expect(read('android/app/src/main/java/ai/offgridmobile/atlasdevice/AtlasCanvasWidgetProvider.kt')).toContain('AtlasWidgetSizing.apply');
  });
});
