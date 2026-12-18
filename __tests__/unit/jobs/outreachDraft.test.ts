import { buildIntroDraft } from '../../../src/jobs/outreachDraft';

it('writes a draft that needs the person to approve it, and keeps where the address came from', () => {
  const d = buildIntroDraft({ yourName: 'Sam', role: 'Nurse', company: 'Acme Care', contactName: 'Jo', addressSource: 'Listed on the job post' });
  expect(d.needsApproval).toBe(true);
  expect(d.addressSource).toBe('Listed on the job post');
  expect(d.subject).toBe('Nurse application: Sam');
  expect(d.body.startsWith('Hello Jo,')).toBe(true);
  expect(d.body.endsWith('Sam')).toBe(true);
});

it('uses a plain greeting when no contact name is known', () => {
  expect(buildIntroDraft({ yourName: 'Sam', role: 'Nurse', company: 'Acme Care' }).body.startsWith('Hello,')).toBe(true);
});
