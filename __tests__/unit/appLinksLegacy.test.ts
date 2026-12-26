/** Audit A15: old shortcut and hub links still resolve to the current screens without changing existing links. */
import { appLinkTarget, legacyAppLinkDestination, parseAppLink } from '../../src/navigation/appLinks';

describe('legacy app link destinations', () => {
  it('restores old hub and tool links to their current destinations', () => {
    expect(appLinkTarget('atlas://app/skills')).toBe('skills');
    expect(legacyAppLinkDestination('atlas://app/skills')).toEqual({ screen: 'Skills' });
    expect(legacyAppLinkDestination('atlas://app/models')).toEqual({ screen: 'ModelHub' });
    expect(legacyAppLinkDestination('atlas://app/backup')).toEqual({ screen: 'Backup' });
    expect(legacyAppLinkDestination('atlas://app/backup-servers')).toEqual({ screen: 'ModelHub', params: { tab: 'backup' } });
    expect(legacyAppLinkDestination('atlas://app/connections')).toEqual({ screen: 'ConnectionsAutomation' });
    expect(legacyAppLinkDestination('atlas://app/settings')).toEqual({ screen: 'Main', params: { screen: 'SettingsTab' } });
    expect(legacyAppLinkDestination('atlas://app/tools')).toEqual({ screen: 'Tools' });
    expect(legacyAppLinkDestination('atlas://app/workflows')).toEqual({ screen: 'Workflows' });
    expect(legacyAppLinkDestination('atlas://app/statistics')).toEqual({ screen: 'Statistics' });
    expect(legacyAppLinkDestination('atlas://app/hypothesis')).toEqual({ screen: 'HypothesisLab' });
    expect(legacyAppLinkDestination('atlas://app/roundtable')).toEqual({ screen: 'Roundtable' });
    expect(legacyAppLinkDestination('atlas://app/visual-novel')).toEqual({ screen: 'VisualNovel' });
    expect(legacyAppLinkDestination('atlas://app/learn')).toEqual({ screen: 'LearningMemory' });
  });

  it('keeps existing shortcut links and still refuses unknown or dangerous links', () => {
    expect(legacyAppLinkDestination('atlas://app/chat')).toBeNull();
    expect(legacyAppLinkDestination('atlas://app/widgets')).toEqual({ screen: 'WidgetDesigner' });
    expect(legacyAppLinkDestination('atlas://app/delete-everything')).toBeNull();
    expect(legacyAppLinkDestination('atlas://sync?id=abc')).toBeNull();
    expect(parseAppLink('atlas://app/skills?ignored=1')).toEqual({ target: 'skills' });
    expect(parseAppLink('atlas://app/ask?q=hello')).toEqual({ target: 'ask', text: 'hello' });
  });
});
