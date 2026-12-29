/**
 * Documents & data in one screen: the file library (open files, preview versions and history), the document editor
 * with the spreadsheet editor inside it, Presentation Studio, PDF forms and the database browser (Windows only). Each
 * tab is the existing tool, so nothing is copied.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES, radius } from '../design/tokens';
import { HubScreen, type HubTab } from './HubScreen';
import { EditorPane } from './EditorPane';
import { PresentationScreen } from '../screens/PresentationScreen';
import { PdfFormScreen } from '../pdfForms/PdfFormScreen';
import { DatabaseScreen } from '../database/DatabaseScreen';
import { databaseBrowserAvailable } from '../database/dbClient';

type EditorKind = 'document' | 'sheet';

/** The document editor with a Spreadsheet subtab, sharing the same spreadsheet instance as the CSV tab. */
function DocumentEditorWithSheet() {
  const { colors, shape } = useTheme();
  const [kind, setKind] = useState<EditorKind>('document');
  const tabs: Array<{ id: EditorKind; label: string; icon: string }> = [
    { id: 'document', label: 'Document', icon: 'edit-3' },
    { id: 'sheet', label: 'Spreadsheet', icon: 'grid' },
  ];
  return (
    <View style={styles.embed}>
      <View style={[styles.subTabs, { borderBottomColor: colors.border }]} accessibilityRole="tablist" testID="document-editor-switcher">
        {tabs.map((t) => {
          const on = kind === t.id;
          return (
            <TouchableOpacity key={t.id} testID={`document-editor-tab-${t.id}`} accessibilityRole="tab" accessibilityState={{ selected: on }}
              accessibilityLabel={t.label} onPress={() => setKind(t.id)}
              style={[styles.subTab, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.surfaceHover : colors.surface, borderRadius: radius('pill', shape.radius) }]}>
              <Icon name={t.icon} size={SIZES.icon.sm} color={on ? colors.primary : colors.textSecondary} />
              <Text style={[styles.subTabText, { color: on ? colors.primary : colors.text }]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={styles.pane} testID="document-editor-pane">
        <EditorPane kind={kind} />
      </View>
    </View>
  );
}

export const documentsTabs = (withDatabase = databaseBrowserAvailable()): HubTab[] => [
  { id: 'slides', label: 'Presentations', icon: 'monitor', render: () => <PresentationScreen embedded /> },
  { id: 'files', label: 'Files & versions', icon: 'folder', render: () => <EditorPane kind="files" /> },
  { id: 'document', label: 'Document editor', icon: 'edit-3', render: () => <DocumentEditorWithSheet /> },
  { id: 'sheet', label: 'CSV editor', icon: 'grid', render: () => <EditorPane kind="sheet" /> },
  { id: 'pdf', label: 'PDF forms', icon: 'file-text', render: () => <PdfFormScreen embedded /> },
  ...(withDatabase ? [{ id: 'database', label: 'Database', icon: 'database', render: () => <DatabaseScreen embedded /> }] : []),
];

export const DocumentsWorkspaceScreen: React.FC = () => (
  <HubScreen title="Documents & data" testID="documents-workspace" tabs={documentsTabs()} />
);

/** Documents & Data hub: the old Documents route and this route show the same tabs over the existing editors. */
export { DocumentsWorkspaceScreen as DocumentsDataHubScreen };

const styles = StyleSheet.create({
  embed: { flex: 1, minHeight: 0 },
  subTabs: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderBottomWidth: StyleSheet.hairlineWidth, flexShrink: 0 },
  subTab: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  subTabText: { ...TYPOGRAPHY.bodySmall },
  pane: { flex: 1, minHeight: 0 },
});
