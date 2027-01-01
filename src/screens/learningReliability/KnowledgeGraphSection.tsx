import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SIZES } from '../../design/tokens';
import { useTheme } from '../../theme';
import { REVIEW_WINDOWS } from '../../learning/knowledgeFreshness';
import { useKnowledgeReviewPrefs } from '../../learning/knowledgeReviewPrefs';
import { buildKnowledgeGraph } from '../../learning/knowledgeGraph';
import type { KnowledgeCard } from '../../learning/knowledgeCards';
import { sectionStyles as s } from './sectionStyles';
import { FindingEvidencePanel } from './FindingEvidencePanel';

const styles = StyleSheet.create({
  tap: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
});

export function KnowledgeGraphSection({ cards, onReview }: { cards: KnowledgeCard[]; onReview: (id: string) => void }) {
  const { colors } = useTheme();
  const days = useKnowledgeReviewPrefs(v => v.days);
  const [expanded, setExpanded] = useState(false);
  const [topic, setTopic] = useState('');
  const [selected, setSelected] = useState('');
  const topics = useMemo(() => [...new Set(cards.filter(c => c.origin === 'claim' || c.origin === 'finding').map(c => c.topic))].sort(), [cards]);
  const current = topics.includes(topic) ? topic : topics[0] ?? '';
  const graph = useMemo(() => buildKnowledgeGraph(cards, current), [cards, current]);
  const node = graph.nodes.find(c => c.id === selected);
  const connected = node ? graph.links.filter(e => e.from === node.id || e.to === node.id) : [];
  const due = cards.filter(c => c.reviewDue);
  return <View style={[s.card, { borderColor: colors.border }]} testID="learning-knowledge-graph">
    <Text style={[s.title, { color: colors.text }]}>Knowledge review interval</Text>
    <Text style={[s.note, { color: colors.textSecondary }]}>Overdue knowledge is labelled for review and excluded from approved recall. Original claims and historical source dates are preserved.</Text>
    <View style={s.row}>
      {REVIEW_WINDOWS.map(d => <TouchableOpacity key={d} style={[s.chip, { borderColor: d === days ? colors.primary : colors.border }]}
        onPress={() => useKnowledgeReviewPrefs.getState().setDays(d)} accessibilityRole="radio" accessibilityLabel={d ? `${d} days` : 'No age limit'} accessibilityState={{ selected: d === days }} testID={`learning-review-days-${d}`}>
        <Text style={{ color: colors.text }}>{d ? `${d} days` : 'No age limit'}</Text>
      </TouchableOpacity>)}
    </View>
    <Text style={[s.note, { color: colors.textSecondary }]}>{due.length} loaded cards due for review</Text>
    <TouchableOpacity style={styles.tap} onPress={() => setExpanded(v => !v)} accessibilityRole="button"
      accessibilityLabel={expanded ? 'Hide knowledge graph' : 'Show knowledge graph'} accessibilityState={{ expanded }} testID="learning-graph-toggle">
      <Text style={[s.title, { color: colors.primary }]}>Knowledge graph {expanded ? '-' : '+'}</Text>
    </TouchableOpacity>
    {expanded && <>
      <Text style={[s.note, { color: colors.textMuted }]}>Explore related stored claims and findings within one subject. Links show shared words, not verified causal or factual relationships.</Text>
      <View style={s.row}>
        {topics.slice(0, 80).map(t => <TouchableOpacity key={t} onPress={() => { setTopic(t); setSelected(''); }}
          style={[s.chip, { borderColor: t === current ? colors.primary : colors.border }]} accessibilityRole="radio" accessibilityLabel={t} accessibilityState={{ selected: t === current }}>
          <Text style={{ color: colors.text }}>{t}</Text>
        </TouchableOpacity>)}
      </View>
      <Text style={[s.small, { color: colors.textMuted }]}>{graph.nodes.length} nodes, {graph.links.length} links{graph.omitted ? `, ${graph.omitted} additional cards not shown` : ''}</Text>
      {node && <View style={[s.card, { borderColor: colors.primary }]}>
        <Text style={[s.title, { color: colors.text }]}>{node.title}</Text>
        <Text selectable style={[s.note, { color: colors.text }]}>{node.text}</Text>
        <Text style={[s.small, { color: colors.textSecondary }]}>{node.status}{node.source ? ` - ${node.source}` : ''}{node.reviewDue ? ` - ${node.reviewDue}` : ''}</Text>
        {node.origin === 'claim' && <TouchableOpacity style={styles.tap} accessibilityRole="button" onPress={() => onReview(node.deep.id)} testID="learning-graph-review" accessibilityLabel={"Open evidence and review"} >
          <Text style={{ color: colors.primary }}>Open evidence and review</Text>
        </TouchableOpacity>}
        {node.origin === 'finding' && <FindingEvidencePanel key={node.deep.id} id={node.deep.id} />}
        {connected.map(e => {
          const id = e.from === node.id ? e.to : e.from;
          const other = graph.nodes.find(c => c.id === id);
          return <TouchableOpacity key={id} style={styles.tap} accessibilityRole="button" accessibilityLabel={`Shared with ${other?.title ?? id}`} onPress={() => setSelected(id)}>
            <Text style={{ color: colors.primary }}>{other?.title ?? id}</Text>
            <Text style={[s.small, { color: colors.textMuted }]}>Shared: {e.terms.join(', ')}</Text>
          </TouchableOpacity>;
        })}
      </View>}
      {graph.nodes.map(c => <TouchableOpacity key={c.id} onPress={() => setSelected(c.id)} accessibilityRole="button" accessibilityLabel={c.title}
        style={[s.button, { borderColor: selected === c.id ? colors.primary : colors.border }]} testID={`learning-graph-node-${c.id}`}>
        <Text style={{ color: colors.text }}>{c.title}</Text>
        <Text style={[s.small, { color: colors.textMuted }]}>{c.status}{c.reviewDue ? ' - review due' : ''}</Text>
      </TouchableOpacity>)}
    </>}
  </View>;
}
