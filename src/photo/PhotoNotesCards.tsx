import React from 'react';
import { View, Text } from 'react-native';
import { useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { LookalikeCompareCard } from '../components/LookalikeCompareCard';
import { CloseupRequestCard } from './CloseupRequestCard';
import type { CloseupRequest } from './closeupRequest';
import type { PhotoResult } from './service';

interface Props {
  result: PhotoResult | null;
  closeupRequest: CloseupRequest | null;
  closeupResult: PhotoResult | null;
  onTakeCloseup: () => void;
  onSkipCloseup: () => void;
}

/** The look-alike comparison and the closeup request the model raised about the photo on screen, and the closeup's own result. */
export const PhotoNotesCards: React.FC<Props> = ({ result, closeupRequest, closeupResult, onTakeCloseup, onSkipCloseup }) => {
  const styles = useThemedStyles(createStyles);
  const notes = result?.notes;
  return (
    <>
      {!!notes?.identified && notes.lookalikes.length > 0 && (
        <LookalikeCompareCard identifiedName={notes.identified} lookalikes={notes.lookalikes} />
      )}
      {!!closeupRequest && <CloseupRequestCard request={closeupRequest} onTakeSecondPhoto={onTakeCloseup} onSkip={onSkipCloseup} />}
      {!!closeupResult && (
        <View style={styles.card} testID="photo-closeup-result">
          <Text style={styles.text}>{closeupResult.text || closeupResult.seen}</Text>
        </View>
      )}
    </>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  text: { ...TYPOGRAPHY.body, color: colors.text },
});
