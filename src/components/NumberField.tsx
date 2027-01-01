/**
 * A number box that does not fight the person typing into it. A box bound straight to the saved number cannot be emptied,
 * loses a decimal point as it is typed, and glues a new figure onto the old one ("3" then "5" reads as 35 and is cut to the
 * maximum). This one keeps what is typed while the box is in use and hands the number on.
 */
import React, { useEffect, useRef, useState } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

export interface NumberFieldProps extends Omit<TextInputProps, 'value' | 'onChangeText' | 'onChange'> {
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  decimals?: boolean;
  /** Empties the box when it is tapped, so typing replaces the number instead of adding digits to it. */
  replaceOnFocus?: boolean;
  /** What an emptied box means: null clears the value. Left out, the old number stays. */
  emptyValue?: null;
  /** Hands the number on only when the box is left, for numbers that change other numbers as they are set. */
  commitOnBlur?: boolean;
}

const text = (n: number | null): string => (n === null ? '' : String(n));

export const NumberField: React.FC<NumberFieldProps> = ({
  value, onChange, min, max, decimals, replaceOnFocus, emptyValue, commitOnBlur, onFocus, onBlur, onSubmitEditing, placeholder, keyboardType, ...rest
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const clamp = (n: number) => Math.min(max ?? n, Math.max(min ?? n, n));
  const commit = (typed: string) => {
    if (!typed) { if (emptyValue === null) onChange(null); return; }
    const n = Number(typed);
    if (Number.isFinite(n)) onChange(clamp(n));
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;
  // A screen closed with the box still in use must not lose what was typed.
  useEffect(() => () => { if (pending.current !== null) commitRef.current(pending.current); }, []);

  const type = (raw: string) => {
    const kept = decimals ? raw.replace(/,/g, '.').replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1') : raw.replace(/[^0-9]/g, '');
    setDraft(kept);
    if (commitOnBlur) pending.current = kept; else commit(kept);
  };
  const finish = () => {
    if (pending.current !== null) { commit(pending.current); pending.current = null; }
    setDraft(null);
  };

  return (
    <TextInput
      {...rest}
      value={draft ?? text(value)}
      onChangeText={type}
      onFocus={(e) => { setDraft(replaceOnFocus ? '' : text(value)); onFocus?.(e); }}
      onBlur={(e) => { finish(); onBlur?.(e); }}
      onSubmitEditing={(event) => { finish(); onSubmitEditing?.(event); }}
      placeholder={draft === '' && replaceOnFocus ? text(value) : placeholder}
      keyboardType={keyboardType ?? (decimals ? 'decimal-pad' : 'number-pad')}
     accessibilityLabel={rest.accessibilityLabel ?? placeholder ?? "Number value"} />
  );
};
