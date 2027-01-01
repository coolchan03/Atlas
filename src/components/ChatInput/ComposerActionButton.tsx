import React from 'react';
import { TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useThemedStyles } from '../../theme';
import { VoiceRecordButton } from '../VoiceRecordButton';
import { createStyles } from './styles';

export interface ComposerActionButtonProps {
  colors: { background: string };
  canSend: boolean;
  isGenerating?: boolean;
  disabled?: boolean;
  onSend: () => void;
  onStop?: () => void;
  onLongPressSend?: () => void;
  isRecording: boolean;
  voiceAvailable: boolean;
  isModelLoading: boolean;
  isTranscribing: boolean;
  partialResult?: string;
  error?: string | null;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onCancelRecording: () => void;
}

/** Send, Stop or voice button in the composer's send position. Stop keeps the same footprint as Send. */
export const ComposerActionButton: React.FC<ComposerActionButtonProps> = (props) => {
  const styles = useThemedStyles(createStyles);
  const {
    colors, canSend, isGenerating, disabled, onSend, onStop, onLongPressSend,
    isRecording, voiceAvailable, isModelLoading, isTranscribing, partialResult, error,
    onStartRecording, onStopRecording, onCancelRecording,
  } = props;
  if (canSend) {
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Send"
        accessibilityHint="Long press to switch between queueing and interrupting a reply that is still being written"
        testID="send-button"
        hitSlop={4}
        style={styles.circleButton}
        onPress={onSend}
        onLongPress={onLongPressSend}
      >
        <Icon name="send" size={18} color={colors.background} />
      </TouchableOpacity>
    );
  }
  if (isGenerating && onStop) {
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Stop"
        testID="stop-button"
        hitSlop={4}
        style={[styles.circleButton, styles.circleButtonStop]}
        onPress={onStop}
      >
        <Icon name="square" size={18} color={colors.background} />
      </TouchableOpacity>
    );
  }
  return (
    <VoiceRecordButton
      isRecording={isRecording}
      isAvailable={voiceAvailable}
      isModelLoading={isModelLoading}
      isTranscribing={isTranscribing}
      asSendButton
      partialResult={partialResult ?? ''}
      error={error ?? ''}
      disabled={disabled}
      onStartRecording={onStartRecording}
      onStopRecording={onStopRecording}
      onCancelRecording={onCancelRecording}
    />
  );
};
