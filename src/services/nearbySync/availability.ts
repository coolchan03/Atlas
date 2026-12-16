/** Sync transport exists in Android native and the Windows desktop host, but not in an ordinary browser. */
export function nearbyAvailableFor(platformOS: string, hasNativeModule: boolean, hasDesktopHost: boolean): boolean {
  return (platformOS === 'android' && hasNativeModule) || (platformOS === 'web' && hasDesktopHost);
}
