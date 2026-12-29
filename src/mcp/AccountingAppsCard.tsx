/** Windows app only: connect the Aera books and Taxora tax programs on this PC, so the Accountant can use them. */
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { useMcpStore, type McpServerInput } from '../stores/mcpStore';
import { desktopStdioAvailable } from './stdio';

const AERA = 'Aera books';
const TAXORA = 'Taxora taxes';
const join = (folder: string, child: string): string => `${folder.replace(/[\\/]+$/, '')}\\${child}`;

export const aeraServer = (python: string, program: string, company: string): McpServerInput => ({
  name: AERA, command: python, args: ['-m', 'aera.mcp_server', company], env: { PYTHONPATH: join(program, 'src') },
});
export const taxoraServer = (python: string, program: string, workspace: string): McpServerInput => ({
  name: TAXORA, command: python, args: ['-m', 'taxora.mcp_server', '--workspace', workspace, '--stdio'], env: { PYTHONPATH: program },
});

async function connect(input: McpServerInput): Promise<string> {
  const { servers, removeServer, addServer } = useMcpStore.getState();
  servers.filter((s) => s.name === input.name).forEach((s) => removeServer(s.id));
  const id = await addServer(input);
  const saved = useMcpStore.getState().servers.find((s) => s.id === id);
  if (saved?.status === 'error') return `${input.name} did not answer. ${saved.error ?? ''}`.trim();
  return `${input.name} is connected. Ask the Accountant about it.`;
}

export const AccountingAppsCard: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [fields, setFields] = useState({ python: 'python', aera: '', company: '', taxora: '', workspace: '' });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const run = async (input: McpServerInput) => {
    setBusy(true); setNote('Connecting.');
    try { setNote(await connect(input)); }
    catch (e) { setNote(e instanceof Error ? e.message : 'Could not connect.'); }
    finally { setBusy(false); }
  };
  const field = (id: keyof typeof fields, label: string) => (
    <TextInput value={fields[id]} onChangeText={(v) => setFields((f) => ({ ...f, [id]: v }))} placeholder={label} accessibilityLabel={label}
      placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={styles.input} testID={`books-${id}`} />
  );
  const button = ({ id, label, ready, input }: { id: string; label: string; ready: boolean; input: () => McpServerInput }) => (
    <TouchableOpacity style={[styles.button, (busy || !ready) && styles.off]} disabled={busy || !ready} onPress={() => { void run(input()); }}
      accessibilityRole="button" accessibilityState={{ disabled: busy || !ready }} testID={`books-connect-${id}`}>
      <Text style={styles.buttonText}>{label}</Text>
    </TouchableOpacity>
  );
  const python = fields.python.trim() || 'python';
  if (!desktopStdioAvailable()) return null;

  return (
    <View style={styles.card} testID="books-card">
      <Text style={styles.title}>Aera and Taxora</Text>
      <Text style={styles.note}>
        The Accountant reads your books and tax returns and proposes changes. You approve them in Aera and Taxora. Neither program files a return.
        With an online model, what it reads is sent to that provider. For a company with a password, set AERA_COMPANY_PASSWORD in your Windows environment variables, then restart Atlantis.
      </Text>
      {field('python', 'Python command')}
      {field('aera', 'Aera program folder')}
      {field('company', 'Company file (.aera)')}
      {button({ id: 'aera', label: 'Connect Aera', ready: !!fields.aera.trim() && !!fields.company.trim(), input: () => aeraServer(python, fields.aera.trim(), fields.company.trim()) })}
      {field('taxora', 'Taxora program folder')}
      {field('workspace', 'Taxora workspace folder')}
      {button({ id: 'taxora', label: 'Connect Taxora', ready: !!fields.taxora.trim() && !!fields.workspace.trim(), input: () => taxoraServer(python, fields.taxora.trim(), fields.workspace.trim()) })}
      {!!note && <Text style={styles.note} testID="books-note">{note}</Text>}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm, marginBottom: SPACING.md },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  button: { borderWidth: 1, borderColor: colors.primary, borderRadius: 8, minHeight: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  buttonText: { ...TYPOGRAPHY.body, color: colors.primary },
  off: { opacity: 0.55 },
});
