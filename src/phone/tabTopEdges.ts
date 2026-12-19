import type { Edge } from 'react-native-safe-area-context';

/**
 * Top safe-area edges for a main tab page. On a phone the tab's top bar already keeps clear of the status bar,
 * so the page adds no top inset of its own (a second inset was the empty band under the bar).
 * On wider windows there is no tab top bar, so the page keeps its own top inset.
 */
export const tabTopEdges = (kind: string): Edge[] => (kind === 'phone' ? [] : ['top']);
