/**
 * When paired devices sync. Every device used to poll on a fixed 60-second timer started when sync started, so two devices
 * opened together kept the same rhythm: each sent its snapshot while busy sending its own, each refused the other
 * ("Another synchronization is in progress"), and they failed again every minute. Pure.
 */

/** About a minute, with this device's own random part, so two devices' timers drift apart instead of colliding each time. */
export const pollInterval = (random: () => number = Math.random): number => 50_000 + Math.floor(random() * 20_000);

/** What a device answers when a request arrives while it is already syncing. */
export const BUSY_REFUSAL = 'Another synchronization is in progress';

export const isBusyRefusal = (error: unknown): boolean => error instanceof Error && error.message === BUSY_REFUSAL;

/** A short random wait before trying again after that answer, so the two devices do not collide a second time. */
export const collisionRetryDelay = (random: () => number = Math.random): number => 1_000 + Math.floor(random() * 5_000);
