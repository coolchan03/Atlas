/**
 * Action readiness gate (audit A01). A control that runs a declared action gets a live recursive readiness check,
 * shows the missing setup in plain words, and refuses the press with the same reason. Undeclared actions and
 * screens fail closed. `useActionGate` is the hook; `ActionGate` renders the notice below its children.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { assertActionReady, useActionProbe, type ActionAvailability } from '../platform/actionReadiness';
import { currentTarget, type BuildTarget } from '../platform/featureSupport';

export interface ActionGateInput {
  screen: string;
  action: string;
  onPress: () => void | Promise<void>;
  target?: BuildTarget;
  disabled?: boolean;
  onBlocked?: (message: string) => void;
}

export interface ActionGateState {
  screen: string;
  action: string;
  availability: ActionAvailability;
  ready: boolean;
  allowed: boolean;
  blocked: boolean;
  checked: boolean;
  disabled: boolean;
  /** Plain setup message once a check shows the action is not ready, or after a refused press. */
  notice: string;
  onPress: () => void;
  check: () => Promise<boolean>;
}

function sentence(reason: string, setup: string): string {
  return [reason, setup].filter((part) => !!part && !!part.trim()).join(' ');
}

export function useActionGate(input: ActionGateInput): ActionGateState {
  const { screen, action, onPress, target, disabled = false, onBlocked } = input;
  const probe = useActionProbe(screen, action, target);
  const [blockedMessage, setBlockedMessage] = useState('');
  const pendingRef = useRef(false);
  useEffect(() => { setBlockedMessage(''); pendingRef.current = false; }, [screen, action]);

  const check = useCallback(async (): Promise<boolean> => {
    try {
      await assertActionReady(screen, action, target ?? currentTarget());
      setBlockedMessage('');
      return true;
    } catch (error) {
      const message = error instanceof Error && error.message
        ? error.message
        : `The ${action} action on ${screen} is not ready.`;
      setBlockedMessage(message);
      onBlocked?.(message);
      return false;
    }
  }, [screen, action, target, onBlocked]);

  const invoke = useCallback(() => {
    try {
      const result = onPress();
      if (result && typeof (result as Promise<void>).catch === 'function') {
        void (result as Promise<void>).catch(() => undefined);
      }
    } catch {
      // The action's own UI shows its error. The gate only decides readiness before the call.
    }
  }, [onPress]);

  const onPressGuarded = useCallback(() => {
    if (disabled || pendingRef.current) return;
    if (probe.availability.ready && probe.availability.declared) {
      setBlockedMessage('');
      invoke();
      return;
    }
    pendingRef.current = true;
    void (async () => {
      try {
        const ok = await check();
        if (ok) invoke();
      } finally {
        pendingRef.current = false;
      }
    })();
  }, [disabled, probe.availability.ready, probe.availability.declared, check, invoke]);

  const missing = probe.availability.ready ? '' : sentence(probe.availability.reason, probe.availability.setup);
  const notice = blockedMessage || (probe.checked ? missing : '');
  return {
    screen, action, availability: probe.availability,
    ready: probe.availability.ready, allowed: probe.availability.allowed,
    blocked: !probe.availability.allowed, checked: probe.checked, disabled,
    notice, onPress: onPressGuarded, check,
  };
}

export interface ActionGateNoticeProps {
  message: string;
  testID?: string;
}

/** Prominent plain setup message for a missing model, permission, binary, key, host or storage. */
export const ActionGateNotice: React.FC<ActionGateNoticeProps> = ({ message, testID }) => {
  const { colors } = useTheme();
  if (!message.trim()) return null;
  return (
    <View style={styles.notice} testID={testID} accessibilityRole="alert">
      <Icon name="alert-circle" size={16} color={colors.warning} />
      <Text style={[styles.noticeText, { color: colors.warning }]}>{message}</Text>
    </View>
  );
};

export interface ActionGateProps {
  screen: string;
  action: string;
  onPress: () => void | Promise<void>;
  target?: BuildTarget;
  disabled?: boolean;
  testID?: string;
  children: (state: ActionGateState) => React.ReactNode;
}

/** Render-prop wrapper: passes the guarded press state to a control and shows the setup notice below it. */
export const ActionGate: React.FC<ActionGateProps> = ({
  screen, action, onPress, target, disabled, testID, children,
}) => {
  const state = useActionGate({ screen, action, onPress, target, disabled });
  return (
    <>
      {children(state)}
      <ActionGateNotice message={state.notice} testID={testID ?? `action-gate-${screen}-${action}`} />
    </>
  );
};

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.xs, paddingVertical: SPACING.xs },
  noticeText: { ...TYPOGRAPHY.bodySmall, flex: 1 },
});
