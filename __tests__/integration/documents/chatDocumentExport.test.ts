import RNFS from 'react-native-fs';
import { chatDocumentMarkdown, chooseAndWriteWordDocument, projectDocumentMarkdown } from '../../../src/services/chatDocument';
import * as documentLook from '../../../src/services/documentLook';
import type { Conversation, Message } from '../../../src/types';

const reply = (timestamp: number): Message => ({
  id: 'a',
  role: 'assistant',
  content: 'The lease renews on 1 March.',
  timestamp,
  generationMeta: {
    gpu: false,
    sources: [
      { title: 'Lease agreement 2026', quote: 'renews on 1 March', file: { path: '/d/lease.pdf', name: 'lease.pdf', size: 10 } },
      { title: 'Landlord email', quote: 'confirmed' },
    ],
  },
});

const chat: Pick<Conversation, 'title' | 'messages' | 'createdAt'> = {
  title: 'Flat search',
  createdAt: '2026-11-02T09:00:00.000Z',
  messages: [
    { id: 'u', role: 'user', content: 'When does the lease renew?', timestamp: Date.parse('2026-11-02T09:01:00Z') },
    reply(Date.parse('2026-11-02T09:02:00Z')),
  ],
};

describe('exporting a chat as a Word document', () => {
  it('writes a document whose text includes the sources and their dates', async () => {
    jest.spyOn(documentLook, 'chooseDocumentLook').mockResolvedValue('plain');
    const writeFile = RNFS.writeFile as jest.Mock;
    writeFile.mockClear();

    const path = await chooseAndWriteWordDocument(chat.title, chatDocumentMarkdown(chat));
    expect(path).toMatch(/Flat search\.docx$/);

    const xml = writeFile.mock.calls.map((c) => String(c[1])).find((c) => c.includes('<w:document'));
    expect(xml).toBeDefined();
    const text = (xml as string).replace(/<[^>]+>/g, '');
    expect(text).toContain('Lease agreement 2026 (lease.pdf)');
    expect(text).toContain('Landlord email');
    expect(text).toContain('2026-11-02');
    expect(text).toContain('When does the lease renew?');
    expect(text).toContain('Shelly');
  });

  it('the Markdown copy of a chat carries the sources line and the date', () => {
    const md = chatDocumentMarkdown(chat);
    expect(md).toContain('- [1] Lease agreement 2026 (lease.pdf)');
    expect(md).toContain('2026-11-02');
  });

  it('puts every chat of a project under the project heading', () => {
    const md = projectDocumentMarkdown('Home', [chat]);
    expect(md.startsWith('# Home\n')).toBe(true);
    expect(md).toContain('## Flat search');
    expect(md).toContain('- [1] Lease agreement 2026 (lease.pdf)');
  });
});
