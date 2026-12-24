/**
 * One agent's identity art (blueprint addendum U03, T03). Shows custom artwork when set, and falls back to the
 * bundled role illustration if the image cannot load. A name is always present in the surrounding UI, so small
 * decorative uses can be hidden from screen readers.
 */
import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { ShellyArt } from '../assistant/ShellyArt';
import { resolveAgentPortrait, type AgentPortraitLike } from './agentArt';

export interface AgentPortraitProps {
  agent: AgentPortraitLike;
  size?: number;
  decorative?: boolean;
  testID?: string;
}

export const AgentPortrait: React.FC<AgentPortraitProps> = ({
  agent,
  size = 48,
  decorative = false,
  testID = 'agent-portrait',
}) => {
  const resolved = resolveAgentPortrait(agent);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showCustom = resolved.custom && !!resolved.uri && failedUri !== resolved.uri;
  const radius = resolved.style === 'portrait' ? Math.round(size / 3) : 0;

  const art = showCustom
    ? <Image testID={`${testID}-image`} source={{ uri: resolved.uri }} onError={() => setFailedUri(resolved.uri ?? null)} resizeMode={resolved.style === 'portrait' ? 'cover' : 'contain'} style={{ width: size, height: size, borderRadius: radius }} />
    : resolved.bundledSource
      ? <Image testID={`${testID}-art`} source={resolved.bundledSource} resizeMode="contain" style={{ width: size, height: size, borderRadius: radius }} />
      : <ShellyArt size={size} variant={resolved.variant} decorative testID={`${testID}-art`} />;

  if (decorative) {
    return <View testID={testID} style={[styles.box, { width: size, height: size, borderRadius: radius }]}>{art}</View>;
  }
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${agent.name || 'Agent'} portrait`}
      testID={testID}
      style={[styles.box, { width: size, height: size, borderRadius: radius }]}
    >
      {art}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
