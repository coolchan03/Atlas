/**
 * A screen that loads from its own module the first time it opens. This keeps rare and heavy screens out of the
 * startup work: the app parses and runs only the screens a person can see now. The fallback fills the screen so the
 * navigation transition does not jump when the screen arrives.
 */
import React, { Suspense } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

type ScreenComponent = React.ComponentType<any>;
type ScreenModule = { default: ScreenComponent };

export function lazyScreen(load: () => Promise<ScreenModule>): React.FC<any> {
  const Loaded = React.lazy(load);
  const LazyScreen: React.FC<any> = (props) => (
    <Suspense
      fallback={(
        <View style={styles.fill} testID="screen-loading" accessibilityLabel="Loading screen">
          <ActivityIndicator />
        </View>
      )}
    >
      <Loaded {...props} />
    </Suspense>
  );
  LazyScreen.displayName = 'LazyScreen';
  return LazyScreen;
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
