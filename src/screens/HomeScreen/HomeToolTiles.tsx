import React from 'react';
import { Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { AnimatedPressable } from '../../components/AnimatedPressable';
import { useTheme, useThemedStyles } from '../../theme';
import { createStyles } from './styles';

/** Home tiles for the offline tools: the feed, the coding rules, a learning path and resume tools. */
const TOOLS = [
  { screen: 'OfflineFeed', icon: 'rss', title: 'Offline feed', meta: 'Posts the on-device model writes on a theme you name', id: 'home-offline-feed' },
  { screen: 'CodingRules', icon: 'code', title: 'Coding rules', meta: 'The rules every coding task in a project follows', id: 'home-coding-rules' },
  { screen: 'LearningPath', icon: 'map', title: 'Learning path', meta: 'A week-by-week plan for a goal, with checkpoints', id: 'home-learning-path' },
  { screen: 'ResumeTools', icon: 'file-text', title: 'Resume tools', meta: 'Check a resume and see keywords a posting asks for', id: 'home-resume-tools' },
] as const;

export const HomeToolTiles: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View>
      {TOOLS.map((t) => (
        <AnimatedPressable
          key={t.id}
          style={styles.galleryCard}
          onPress={() => navigation.getParent()?.navigate(t.screen)}
          hapticType="selection"
          testID={t.id}
        >
          <Icon name={t.icon} size={18} color={colors.primary} />
          <View style={styles.galleryCardInfo}>
            <Text style={styles.galleryCardTitle}>{t.title}</Text>
            <Text style={styles.galleryCardMeta}>{t.meta}</Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.textMuted} />
        </AnimatedPressable>
      ))}
    </View>
  );
};
