import React from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from './Button';
import { answerToolApproval, useToolApprovalRequests } from '../services/tools/toolApprovalRequests';
import type { ToolRiskClass } from '../services/tools/toolPolicy';
import { explainPendingApproval } from '../workcenter/approvals';

const RISK_COPY: Record<Exclude<ToolRiskClass, 'read' | 'edit' | 'network'>, string> = {
  write: 'It can change files or saved data on this phone.',
  execute: 'It runs code or commands on this phone.',
  'sensitive-read': 'It reads private information from this phone, such as your location.',
  send: 'It can send or post something outside this phone.',
};

/** The warning line for a risk class that asks first, or nothing for a class that runs without a prompt. */
const riskCopyFor = (risk: ToolRiskClass): string | undefined =>
  (risk === 'read' || risk === 'edit' || risk === 'network' ? undefined : RISK_COPY[risk]);

/**
 * Shows the first tool call waiting for the person's yes. The tool does not run until one of the buttons is pressed.
 * It sits above the screen content, so it is seen on every screen.
 */
export const ToolApprovalHost: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const pending = useToolApprovalRequests((s) => s.pending);
  const request = pending[0];
  if (!request) return null;
  const waitingMore = pending.length - 1;
  const items = request.items ?? [];
  const risks = [...new Set(items.map((item) => riskCopyFor(item.risk)).filter((copy): copy is string => !!copy))];
  const singleRisk = riskCopyFor(request.risk);
  const explanation = explainPendingApproval({
    tool: request.tool, risk: request.risk, inputSummary: request.inputSummary, chatId: request.chatId,
    items: items.map((item) => ({ tool: item.tool, inputSummary: item.inputSummary })),
  });
  return (
    <View style={[styles.wrap, { bottom: insets.bottom + SPACING.md }]} pointerEvents="box-none">
      <View style={styles.card} accessibilityRole="alert" testID="tool-approval">
        <Text style={styles.title} testID="tool-approval-title">
          {items.length ? `Allow these ${items.length} tools?` : `Allow the "${request.tool}" tool?`}
        </Text>
        {items.length ? (
          <View style={styles.list}>
            {items.map((item, i) => (
              <View key={`${item.tool}-${i}`} style={styles.item} testID={`tool-approval-item-${i}`}>
                <Text style={styles.body} numberOfLines={1}>{item.tool}</Text>
                {!!item.inputSummary && <Text style={styles.meta} numberOfLines={1}>{item.inputSummary}</Text>}
              </View>
            ))}
          </View>
        ) : (
          <>
            {!!singleRisk && <Text style={styles.body}>{singleRisk}</Text>}
            {!!request.inputSummary && <Text style={styles.meta} numberOfLines={3}>{request.inputSummary}</Text>}
          </>
        )}
        {risks.map((copy) => <Text key={copy} style={styles.meta}>{copy}</Text>)}
        <Text style={styles.meta} testID="tool-approval-resource">{`What: ${explanation.resource}`}</Text>
        <Text style={styles.meta}>{`Side effect: ${explanation.sideEffect}`}</Text>
        <Text style={styles.meta}>{`Scope: ${explanation.scope}`}</Text>
        <Text style={styles.meta}>{`Duration: ${explanation.duration}`}</Text>
        {request.allowRun && <Text style={styles.meta}>One tap lets the Coder build, edit files, run code, tests and commands in this chat without asking again. Sending, GitHub changes and token MCP servers still ask. Turn it off in Chat settings or Tools.</Text>}
        {waitingMore > 0 && <Text style={styles.meta}>{`${waitingMore} more waiting`}</Text>}
        <View style={styles.row}>
          <Button title="Deny" variant="outline" onPress={() => answerToolApproval(request.id, 'deny')} testID="tool-approval-deny" />
          <Button title="Allow once" variant="outline" onPress={() => answerToolApproval(request.id, 'once')} testID="tool-approval-once" />
          {request.allowRun && (
            <Button title="Allow all in this chat" onPress={() => answerToolApproval(request.id, 'run')} testID="tool-approval-run" />
          )}
          {request.allowAlways && (
            <Button title="Always allow" variant="outline" onPress={() => answerToolApproval(request.id, 'always')} testID="tool-approval-always" />
          )}
          {!!request.chatId && (
            <Button title="Allow for this chat" onPress={() => answerToolApproval(request.id, 'chat')} testID="tool-approval-chat" />
          )}
        </View>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  wrap: { position: 'absolute' as const, left: SPACING.md, right: SPACING.md, zIndex: 50 },
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  body: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  list: { gap: SPACING.xs },
  item: { gap: 1 },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, justifyContent: 'flex-end' as const, gap: SPACING.sm },
});
