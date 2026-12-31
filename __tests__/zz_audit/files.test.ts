import { installNativeBoundary } from '../harness/nativeBoundary';
it('file tools', async () => {
  const out: string[] = [];
  installNativeBoundary({ fs: true });
  const RNFS = require('react-native-fs');
  out.push(`dir ${RNFS.DocumentDirectoryPath} ${RNFS.default?.DocumentDirectoryPath}`);
  RNFS.ExternalDirectoryPath = '/docs'; if (RNFS.default) RNFS.default.ExternalDirectoryPath = '/docs';
  const { executeToolCall } = require('../../src/services/tools/handlers');
  for (const [name, args] of [['write_file', { path: 'notes.txt', content: 'hi' }], ['read_file', { path: 'notes.txt' }], ['list_files', {}], ['list_files', { path: 42 }], ['create_web_page', { name: 'a', html: '<p>x</p>' }], ['export_trajectory', {}]] as const) {
    const r: any = await Promise.race([executeToolCall({ name, arguments: args }), new Promise((res) => setTimeout(() => res({ error: 'TIMEOUT' }), 6000))]);
    out.push(`${name} ${JSON.stringify(args)} -> ${r.error ?? r.content.slice(0, 200)}`);
  }
  require('fs').writeFileSync('/tmp/claude-0/s/036401422451/scratchpad/audit/files.txt', out.join('\n'));
}, 100000);
