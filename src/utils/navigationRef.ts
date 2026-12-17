import * as Navigation from '@react-navigation/native';

/**
 * Lets code outside a screen (an incoming share, a notification) open a screen. Set on the NavigationContainer in App.tsx.
 * Tests that mock the navigation library without this function get a ref that is never ready, so nothing navigates.
 */
export const navigationRef: Navigation.NavigationContainerRefWithCurrent<any> = typeof Navigation.createNavigationContainerRef === 'function'
  ? Navigation.createNavigationContainerRef<any>()
  : ({ current: null, isReady: () => false } as unknown as Navigation.NavigationContainerRefWithCurrent<any>);
