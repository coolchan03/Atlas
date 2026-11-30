import { useWindowDimensions } from 'react-native';
import { isDesktopWindow } from './useLayoutClass';

/**
 * Atlas: tablet / unfolded-phone layout. On wide screens content is kept in a centered,
 * readable column instead of stretching edge to edge (13" tablet, Razr inner screen in landscape).
 */
const WIDE_MIN_WIDTH = 720;
const READABLE_MAX_WIDTH = 920;
/** A desktop window has room for a wider column (screens that ask for their own width keep it). */
const DESKTOP_MAX_WIDTH = 1180;

export function useWideLayout(requested?: number): { isWide: boolean; width: number; column: object } {
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_MIN_WIDTH;
  const maxWidth = requested ?? (isDesktopWindow(width) ? DESKTOP_MAX_WIDTH : READABLE_MAX_WIDTH);
  return {
    isWide,
    width,
    column: isWide ? { width: '100%', maxWidth, alignSelf: 'center' } : {},
  };
}
