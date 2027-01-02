import React from 'react';
import { View, Text, ViewStyle, TextStyle } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from './Button';
import logger from '../utils/logger';
import { shareErrorReport } from '../atlasTools/supportReport';

interface Props {
  children: React.ReactNode;
  /** Set when the boundary wraps one screen: the fallback offers Go back, so one broken screen does not take down the app. */
  onBack?: () => void;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Fallback UI shown when a descendant throws during render. Kept as its own
 * function component so it can use the theme hooks (a class boundary can't).
 * Uses only design tokens + the shared Button — nothing here may itself throw.
 */
function ErrorFallback({ onReset, onBack, errorMessage }: { onReset: () => void; onBack?: () => void; errorMessage: string }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.container} testID="error-boundary-fallback">
      <Icon name="alert-triangle" size={40} color={colors.textSecondary} />
      <Text style={styles.title}>{onBack ? 'This screen could not open' : 'Something went wrong'}</Text>
      <Text style={styles.body}>
        {onBack
          ? 'It hit an unexpected error. The rest of Atlantis still works, and your chats and models are saved on your device.'
          : 'The app hit an unexpected error. Your chats and models are saved on your device.'}
      </Text>
      <Button title="Try Again" onPress={onReset} variant="primary" testID="error-boundary-retry" />
      <Button title="Share details" onPress={() => { void shareErrorReport('Atlantis screen error', new Error(errorMessage || 'Unknown error')); }} variant="ghost" testID="error-boundary-share" />
      {onBack ? <Button title="Go back" onPress={onBack} variant="ghost" testID="error-boundary-back" /> : null}
    </View>
  );
}

/**
 * Top-level error boundary. Converts an otherwise-fatal JS render error (a bad
 * message, a Markdown parse failure, a corrupt attachment) into a recoverable
 * screen instead of a white screen that forces a reinstall. Purely additive: it
 * only renders the fallback when a child has already thrown, so it can never
 * change the behavior of a working path.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: String(error?.message ?? 'Unknown error') };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    logger.error('[ErrorBoundary] Caught render error:', error?.message, info?.componentStack);
  }

  reset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return <ErrorFallback onReset={this.reset} onBack={this.props.onBack} errorMessage={this.state.errorMessage} />;
    }
    return this.props.children;
  }
}

/**
 * Stack `screenLayout`: each screen gets its own boundary, so a screen that throws (for example, opened without the
 * item it needs) shows Go back instead of replacing the whole app with the error screen.
 */
export function screenErrorLayout({ children, navigation }: {
  children: React.ReactElement;
  navigation: { canGoBack: () => boolean; goBack: () => void; navigate: (name: string) => void };
}): React.ReactElement {
  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Main'));
  return <ErrorBoundary onBack={back}>{children}</ErrorBoundary>;
}

const createStyles = (colors: ThemeColors): { container: ViewStyle; title: TextStyle; body: TextStyle } =>
  ({
    container: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: SPACING.xl,
      backgroundColor: colors.background,
    },
    title: {
      ...TYPOGRAPHY.h2,
      color: colors.text,
      marginTop: SPACING.lg,
      marginBottom: SPACING.sm,
      textAlign: 'center',
    },
    body: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      textAlign: 'center',
      marginBottom: SPACING.xl,
    },
  });
