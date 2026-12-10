import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { useLayoutClass } from '../hooks/useLayoutClass';

/** Widest a reading column gets on a wide screen. Text stays a comfortable line length instead of stretching edge to edge. */
export const READABLE_COLUMN_WIDTH = 760;

/** Holds content in one column. On expanded screens the column is capped and centred; on phones it fills the width. */
export const ReadableColumn: React.FC<{ children: React.ReactNode; style?: ViewStyle }> = ({ children, style }) => {
  const { layoutClass } = useLayoutClass();
  const capped = layoutClass === 'expanded' ? styles.capped : null;
  return <View style={[styles.fill, capped, style]}>{children}</View>;
};

const styles = StyleSheet.create({
  fill: { flex: 1, width: '100%' },
  capped: { maxWidth: READABLE_COLUMN_WIDTH, alignSelf: 'center' },
});
