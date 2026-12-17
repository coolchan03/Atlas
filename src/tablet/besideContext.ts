import { createContext, useContext } from 'react';

/** True inside the tablet side panel, so a preview there does not offer to open itself beside the chat again. */
export const InBesidePane = createContext(false);
export const useInBesidePane = (): boolean => useContext(InBesidePane);
