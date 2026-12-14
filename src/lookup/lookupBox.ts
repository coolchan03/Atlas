/**
 * "Look up part of a picture": the person draws a box over a shared picture or screenshot, and Atlas opens a chat
 * with that part attached and asks what it is. These are the pure pieces: where the picture sits inside its frame,
 * the box in fractions of the picture, and the picture waiting for the chat's message box.
 */

export interface Size { width: number; height: number }
export interface Rect { x: number; y: number; width: number; height: number }
export interface Point { x: number; y: number }
/** A box in fractions (0 to 1) of the picture. */
export interface Box { left: number; top: number; width: number; height: number }

/** A box smaller than this (in screen points) counts as a tap, not a box. */
export const MIN_BOX = 24;

export const LOOKUP_PROMPT =
  'What is in this picture? Name it as exactly as you can, then search the web for it and tell me what you find, with the source of each fact.';

/** Where a picture drawn with "contain" sits inside its frame. */
export function fitted(picture: Size, frame: Size): Rect {
  if (picture.width <= 0 || picture.height <= 0 || frame.width <= 0 || frame.height <= 0) return { x: 0, y: 0, width: 0, height: 0 };
  const scale = Math.min(frame.width / picture.width, frame.height / picture.height);
  const width = picture.width * scale;
  const height = picture.height * scale;
  return { x: (frame.width - width) / 2, y: (frame.height - height) / 2, width, height };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The drawn rectangle on screen, kept inside the picture. */
export function dragRect(from: Point, to: Point, picture: Rect): Rect {
  const x1 = clamp(Math.min(from.x, to.x), picture.x, picture.x + picture.width);
  const y1 = clamp(Math.min(from.y, to.y), picture.y, picture.y + picture.height);
  const x2 = clamp(Math.max(from.x, to.x), picture.x, picture.x + picture.width);
  const y2 = clamp(Math.max(from.y, to.y), picture.y, picture.y + picture.height);
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/** The drawn rectangle as fractions of the picture, or null when it is too small to be a box. */
export function boxOf(rect: Rect, picture: Rect): Box | null {
  if (rect.width < MIN_BOX || rect.height < MIN_BOX || picture.width <= 0 || picture.height <= 0) return null;
  return {
    left: clamp((rect.x - picture.x) / picture.width, 0, 1),
    top: clamp((rect.y - picture.y) / picture.height, 0, 1),
    width: clamp(rect.width / picture.width, 0, 1),
    height: clamp(rect.height / picture.height, 0, 1),
  };
}

export const WHOLE: Box = { left: 0, top: 0, width: 1, height: 1 };

export interface PendingImage { uri: string; width: number; height: number }

let pending: { conversationId: string; image: PendingImage; at: number } | null = null;
const PENDING_MS = 2 * 60 * 1000;

/** Keeps a picture for the next message box of this chat. */
export function holdForChat(conversationId: string, image: PendingImage, now = Date.now()): void {
  pending = { conversationId, image, at: now };
}

/**
 * The picture waiting for this chat's message box, taken once by the box of that chat. The chat screen can show a box
 * before it switches to the new chat; that box gets nothing, so the picture is still there for the right one.
 */
export function takeForChat(conversationId: string | null | undefined, now = Date.now()): PendingImage | null {
  if (!pending || now - pending.at > PENDING_MS) { pending = null; return null; }
  if (conversationId !== pending.conversationId) return null;
  const { image } = pending;
  pending = null;
  return image;
}
