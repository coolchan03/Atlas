/**
 * One widget, three presentations. A widget is defined once (its component and its state) and shown inline (in a chat,
 * document, dashboard or Home), in a workspace tab or panel, or as a standalone utility screen. Every presentation of the
 * same instance reads and writes the same state, so expanding, moving or reopening it never copies or loses anything.
 * Widgets work through their own controls; AI is optional (agents can open them through the open_widget tool).
 */
import type React from 'react';

export type Presentation = 'inline' | 'workspace' | 'standalone';

/** The Tools library categories (addendum part 3). */
export type ToolCategory = 'productivity' | 'coding' | 'finance' | 'research' | 'learning' | 'outdoors' | 'files' | 'media' | 'system';

export const TOOL_CATEGORIES: Array<{ id: ToolCategory; label: string }> = [
  { id: 'productivity', label: 'Productivity and documents' },
  { id: 'coding', label: 'Coding and development' },
  { id: 'finance', label: 'Finance and calculations' },
  { id: 'research', label: 'Research and information' },
  { id: 'learning', label: 'Learning and languages' },
  { id: 'outdoors', label: 'Outdoors and sensors' },
  { id: 'files', label: 'Files and data' },
  { id: 'media', label: 'Media and games' },
  { id: 'system', label: 'System utilities' },
];

/** What a widget's component receives in every presentation. */
export interface WidgetViewProps<S = unknown> {
  instanceId: string;
  state: S;
  /** Replace or patch the state. Pass dirty: true for edits that are not saved anywhere else yet. */
  setState: (next: S | ((prev: S) => S), opts?: { dirty?: boolean }) => void;
  /** Mark the instance saved (clears the unsaved-change warning). */
  markSaved: () => void;
  presentation: Presentation;
  /** Room the widget has: compact inline, roomy in a tab or on its own screen. */
  compact: boolean;
}

export interface WidgetDefinition<S = unknown> {
  id: string;
  title: string;
  description: string;
  /** Feather icon name. */
  icon: string;
  category: ToolCategory;
  /** Interactive widget, or a full standalone utility (model manager, memory, diagnostics, tasks). */
  kind: 'widget' | 'utility';
  presentations: Presentation[];
  initialState: () => S;
  component: React.ComponentType<WidgetViewProps<S>>;
  /** For a utility that already has its own screen: open that route as the standalone presentation instead. */
  route?: { name: string; params?: object };
  /** Agents may open this widget (with open_widget), and pass a starting state through `fromAgent`. */
  agentInvokable?: boolean;
  /** Turns an agent's arguments into a state patch. Must not run AI; return undefined to ignore them. */
  fromAgent?: (args: Record<string, unknown>) => Partial<S> | undefined;
  /** Runs before a new instance opens (for example to close older files so the saved record stays small). Throwing stops the open with its message. */
  beforeOpen?: (state: Partial<S> | undefined) => void;
  /** Shown when the widget cannot run here (for example needs the Windows app), with the reason. */
  unavailable?: () => string | undefined;
}

export interface WidgetInstance<S = unknown> {
  id: string;
  widgetId: string;
  state: S;
  /** Unsaved edits. Closing a dirty instance asks first. */
  dirty: boolean;
  /** Pinned instances stay on Home or the project until unpinned. */
  pinned: boolean;
  /** Where it was opened: 'home', 'project:<id>', or a conversation 'chat:<id>'. Pinning does not change it. */
  place?: string;
  /** Where it is pinned ('home' or 'project:<id>'), kept apart from `place` so unpinning puts nothing back in the wrong spot. */
  pinnedTo?: string;
  /** Kept in memory only: opened from a temporary private chat, so it is never written to disk. */
  ephemeral?: boolean;
  /** Inline cards remember whether they are folded. */
  collapsed: boolean;
  openedAt: number;
  updatedAt: number;
}
