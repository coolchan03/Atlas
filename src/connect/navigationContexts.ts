/** The navigator and route around a component, or nothing when there is none (a widget or a screen rendered on its own). */
import { createContext, useContext } from 'react';
import * as Navigation from '@react-navigation/native';

const NONE = createContext<unknown>(undefined);

export function useNearbyNavigation(): { navigate: (name: string, params?: object) => void } | undefined {
  const context = (Navigation.NavigationContext ?? NONE) as React.Context<unknown>;
  return useContext(context) as { navigate: (name: string, params?: object) => void } | undefined;
}

export function useNearbyRouteParams<T>(): T | undefined {
  const context = (Navigation.NavigationRouteContext ?? NONE) as React.Context<unknown>;
  return (useContext(context) as { params?: T } | undefined)?.params;
}

export function useNearbyRouteName(): string | undefined {
  const context = (Navigation.NavigationRouteContext ?? NONE) as React.Context<unknown>;
  return (useContext(context) as { name?: string } | undefined)?.name;
}
