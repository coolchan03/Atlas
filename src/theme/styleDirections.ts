/**
 * The eleven visual style directions offered by the appearance system. Each direction names a skin and lists its
 * non-colour traits (shape, type, effect and surface treatment), so a direction stays recognisable even when the person
 * changes the accent colour or switches between light and dark.
 */
import type { SkinId } from './appearance';

export type DirectionGeometry = 'soft' | 'rounded' | 'grouped' | 'panel' | 'beveled' | 'square' | 'editorial' | 'dense' | 'translucent' | 'glass' | 'cockpit' | 'clean';
export type DirectionType = 'sans' | 'book' | 'classic' | 'pixel' | 'narrow';
export type DirectionEffect = 'none' | 'soft' | 'glow' | 'translucent' | 'layered';

export interface StyleDirection {
  id: string;
  name: string;
  /** The skin that carries this direction. */
  skin: SkinId;
  geometry: DirectionGeometry;
  type: DirectionType;
  effect: DirectionEffect;
  /** Short non-colour description shown in tests and docs. */
  traits: string;
}

export const STYLE_DIRECTIONS: StyleDirection[] = [
  { id: 'atlantis', name: 'Atlantis', skin: 'atlantis', geometry: 'soft', type: 'sans', effect: 'none', traits: 'Restrained panels, modern type, quiet borders and one calm accent.' },
  { id: 'terminal', name: '80s Terminal', skin: 'terminal', geometry: 'square', type: 'pixel', effect: 'none', traits: 'Monospaced pixel text, square corners and a flat screen.' },
  { id: 'win95', name: 'Win95', skin: 'retro', geometry: 'beveled', type: 'sans', effect: 'none', traits: 'Heavy square borders, beveled controls and compact menus.' },
  { id: 'modern-windows', name: 'Modern Windows', skin: 'fluent', geometry: 'panel', type: 'sans', effect: 'layered', traits: 'Compact layered panels, light rounding and soft depth.' },
  { id: 'material-you', name: 'Material You', skin: 'material', geometry: 'rounded', type: 'sans', effect: 'none', traits: 'Very round cards, tonal surfaces and roomy touch targets.' },
  { id: 'imessage', name: 'iMessage', skin: 'ios', geometry: 'grouped', type: 'sans', effect: 'none', traits: 'Large rounded cards, grouped lists and bubble messages.' },
  { id: 'oled', name: 'Minimalist / OLED', skin: 'oled', geometry: 'clean', type: 'sans', effect: 'none', traits: 'True black surfaces, thin separators and restrained monochrome controls.' },
  { id: 'paper', name: 'Paper', skin: 'paper', geometry: 'editorial', type: 'book', effect: 'none', traits: 'Warm paper pages, serif reading text and thin rules.' },
  { id: 'glass', name: 'Glass', skin: 'aero', geometry: 'glass', type: 'sans', effect: 'soft', traits: 'Glossy blue panels, soft shadows and translucent surfaces.' },
  { id: 'cyberpunk', name: 'Cyberpunk', skin: 'neon', geometry: 'cockpit', type: 'narrow', effect: 'glow', traits: 'Dense narrow type, angular panels and glowing edges.' },
  { id: 'professional', name: 'Professional', skin: 'professional', geometry: 'dense', type: 'sans', effect: 'none', traits: 'Dense neutral tables, compact rows and subtle selection.' },
];

export const styleDirectionFor = (skin: SkinId): StyleDirection | undefined =>
  STYLE_DIRECTIONS.find((direction) => direction.skin === skin);
