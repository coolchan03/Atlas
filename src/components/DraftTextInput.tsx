/**
 * A text box for a value the owner tidies up as it is saved (trims it, or falls back to a default when it is not yet
 * valid). Bound straight to the saved value such a box cannot be cleared and loses spaces as they are typed, so this one
 * keeps what was typed while the box is in use.
 */
import React, { useState } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

export interface DraftTextInputProps extends Omit<TextInputProps, 'value' | 'onChangeText' | 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  /** Hands the words on only when they pass this, for a value that must be whole before it means anything. */
  accepts?: (value: string) => boolean;
}

export const DraftTextInput: React.FC<DraftTextInputProps> = ({ value, onChange, accepts, onBlur, ...rest }) => {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextInput
      {...rest}
      value={draft ?? value}
      onChangeText={(typed) => { setDraft(typed); if (!accepts || accepts(typed)) onChange(typed); }}
      onBlur={(e) => { setDraft(null); onBlur?.(e); }}
     accessibilityLabel={rest.accessibilityLabel ?? rest.placeholder ?? "Text field"} />
  );
};
