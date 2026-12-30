/**
 * Business Profile and social calendar CSV through the real tool dispatcher, the chat prompt and
 * project skill specialisation: project scope is respected, private chats get no profile, and the
 * Business project offers the built-in business-growth and social-media-calendar skills.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

function setup() {
  installNativeBoundary({ fs: true });
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { useAppStore } = require('../../../src/stores/appStore');
  const { executeToolCall } = require('../../../src/services/tools/handlers');
  const { resolveAgentPrompt } = require('../../../src/services/agentPrompt');
  const { chatSkillNames } = require('../../../src/skills/agentSkills');
  const { findCatalogSkill } = require('../../../src/skills/catalog');
  const { projectType } = require('../../../src/projects/projectTypes');
  const { useBusinessProfiles, getBusinessProfile } = require('../../../src/business/businessProfile');
  useAppStore.setState({ activeModelId: 'test-model' });
  useSkills.setState({ skills: [] });
  useBusinessProfiles.setState({ byProject: {} });
  useProjectStore.setState({ projects: [] });
  const business = useProjectStore.getState().createProject({ name: 'Example Advisory', description: '', systemPrompt: '', kind: 'business' });
  const coding = useProjectStore.getState().createProject({ name: 'App', description: '', systemPrompt: '', kind: 'coding' });
  useChatStore.setState({
    conversations: [
      { id: 'biz-chat', agentId: null, projectId: business.id, messages: [] },
      { id: 'biz-private', agentId: null, projectId: business.id, isPrivate: true, messages: [] },
      { id: 'coding-chat', agentId: null, projectId: coding.id, messages: [] },
    ],
    activeConversationId: 'biz-chat',
  } as any);
  return { executeToolCall, resolveAgentPrompt, chatSkillNames, findCatalogSkill, projectType, useChatStore, useBusinessProfiles, getBusinessProfile, business, coding };
}

it('lets a Business project chat save and read its profile through the real tool dispatcher', async () => {
  const { executeToolCall, getBusinessProfile, business } = setup();
  const saved = await executeToolCall({
    id: 's1', name: 'business_playbook',
    arguments: {
      action: 'save_profile',
      profile: JSON.stringify({ businessName: 'Example Advisory', services: ['Tax planning'], idealClients: ['Restaurants'], cannotClaim: 'No guaranteed refunds.' }),
      timezone: 'America/Chicago', platforms: 'LinkedIn',
    },
    context: { conversationId: 'biz-chat', projectId: business.id },
  } as any);
  expect(saved.error).toBeUndefined();
  expect(saved.content).toContain('Saved the Business Profile');
  expect(getBusinessProfile(business.id).businessName).toBe('Example Advisory');

  const read = await executeToolCall({ id: 'r1', name: 'business_playbook', arguments: { action: 'profile' }, context: { projectId: business.id } } as any);
  expect(read.error).toBeUndefined();
  expect(read.content).toContain('- Business name: Example Advisory');
  expect(read.content).toContain('Never fabricate business history');

  const csv = await executeToolCall({
    id: 'c1', name: 'business_playbook',
    arguments: { action: 'calendar_csv', start_date: '2026-04-01', weeks: '1', posts_per_week: '1', pillars: 'Tax tips' },
    context: { conversationId: 'biz-chat', projectId: business.id },
  } as any);
  expect(csv.error).toBeUndefined();
  expect(csv.content.split('\r\n')[0]).toContain('date,day,local_time,timezone,platform');
  expect(csv.content).toContain('LinkedIn');
  expect(csv.content).toContain('Tax planning');
  expect(csv.content).toContain('No guaranteed refunds.');

  const noProject = await executeToolCall({ id: 'n1', name: 'business_playbook', arguments: { action: 'profile' } } as any);
  expect(noProject.content).toContain('No project is active');
});

it('adds the saved Business Profile to Business project chats only, never to private chats or other projects', async () => {
  const { executeToolCall, resolveAgentPrompt, useChatStore, business, coding } = setup();
  await executeToolCall({
    id: 's2', name: 'business_playbook',
    arguments: { action: 'save_profile', profile: JSON.stringify({ businessName: 'Example Advisory', brandVoice: 'Plain English', approvalActions: ['Sending outreach'] }) },
    context: { projectId: business.id },
  } as any);

  useChatStore.setState({ activeConversationId: 'biz-chat' });
  const bizPrompt = resolveAgentPrompt(undefined, 'Base prompt.');
  expect(bizPrompt).toContain('BUSINESS PROFILE (saved source of truth for this Business project):');
  expect(bizPrompt).toContain('- Business name: Example Advisory');
  expect(bizPrompt).toContain('- Actions that require explicit approval: Sending outreach');

  useChatStore.setState({ activeConversationId: 'biz-private' });
  expect(resolveAgentPrompt(undefined, 'Base prompt.')).not.toContain('BUSINESS PROFILE');

  useChatStore.setState({ activeConversationId: 'coding-chat' });
  const codingPrompt = resolveAgentPrompt(undefined, 'Base prompt.');
  expect(codingPrompt).not.toContain('BUSINESS PROFILE');
  expect(coding.id).toBeTruthy();
});

it('attaches the built-in business skills and profile instructions to Business projects', () => {
  const { chatSkillNames, findCatalogSkill, projectType, useChatStore } = setup();
  const def = projectType('business');
  expect(def.skills).toEqual(expect.arrayContaining(['lead-finder', 'sales-outreach', 'business-growth', 'social-media-calendar']));
  expect(def.instructions).toContain('saved Business Profile is the source of truth');
  expect(def.instructions).toMatch(/Never fabricate business history, client outcomes, pricing, credentials, statistics, testimonials or service claims/);
  expect(def.instructions).toContain('calendar_csv');
  expect(def.starts.map((s: { label: string }) => s.label)).toContain('Social calendar');
  for (const name of ['business-growth', 'social-media-calendar']) {
    const skill = findCatalogSkill(name);
    expect(skill).toBeDefined();
    expect(skill.name).toBe(name);
  }
  expect(findCatalogSkill('social-media-calendar').body).toContain('date,day,local_time,timezone,platform,audience_segment');
  expect(findCatalogSkill('social-media-calendar').body).toMatch(/valid downloadable UTF-8 CSV/);
  expect(findCatalogSkill('social-media-calendar').body).not.toMatch(/present the calendar as a clean table \(date/);
  useChatStore.setState({ activeConversationId: 'biz-chat' });
  const chat = useChatStore.getState().conversations.find((c: { id: string }) => c.id === 'biz-chat');
  expect(chatSkillNames(chat)).toEqual(expect.arrayContaining(['business-growth', 'social-media-calendar']));
});
