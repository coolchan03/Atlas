/** Keeps the Windows Quick Ask shortcut in step with the saved setting and opens results in the main chat window. */
import React, { useEffect } from 'react';
import { useDesktopSettings } from '../windowsHost/desktopSettings';
import { configureDesktopQuickAsk, desktopQuickAskAvailable, onQuickAskOpenInWorkspace } from '../windowsHost/host';
import { navigationRef } from '../utils/navigationRef';

export const QuickAskHost: React.FC = () => {
  const quickAsk = useDesktopSettings((s) => s.quickAsk);
  useEffect(() => {
    if (!desktopQuickAskAvailable()) return undefined;
    void configureDesktopQuickAsk(quickAsk).catch(() => undefined);
    return undefined;
  }, [quickAsk]);
  useEffect(() => onQuickAskOpenInWorkspace((text) => {
    const clean = text.trim();
    if (!clean) return;
    try { navigationRef.navigate('Chat', { starter: clean }); } catch { /* navigator is not ready yet */ }
  }), []);
  return null;
};
