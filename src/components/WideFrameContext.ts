import { createContext, useContext } from 'react';

/**
 * True inside the desktop frame. The frame's tab bar already shows the screen's title, so a screen's own header
 * drops its title and back arrow there and keeps only its controls.
 */
export const WideFrameContext = createContext(false);
export const useInWideFrame = (): boolean => useContext(WideFrameContext);
