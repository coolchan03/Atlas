/** Which pictures the gallery shows, and the projects they can be narrowed to. Pure. */
import type { GalleryFilters } from './galleryPrefs';

interface Image { id: string; prompt: string; createdAt: string; conversationId?: string }
interface Chat { id: string; projectId?: string }

export const NO_PROJECT = 'none';

export function imageProjects(images: Image[], chats: Chat[]): string[] {
  const projectOf = new Map(chats.map((c) => [c.id, c.projectId]));
  return [...new Set(images.map((i) => (i.conversationId && projectOf.get(i.conversationId)) || NO_PROJECT))];
}

export function filterImages<T extends Image>(images: T[], chats: Chat[], view: GalleryFilters & { oldestFirst: boolean; favorites: string[] }): T[] {
  const words = view.query.toLowerCase().split(/\s+/).filter(Boolean);
  const projectOf = new Map(chats.map((c) => [c.id, c.projectId]));
  const starred = new Set(view.favorites);
  const kept = images.filter((i) => words.every((w) => (i.prompt ?? '').toLowerCase().includes(w))
    && (!view.favoritesOnly || starred.has(i.id))
    && (!view.project || ((i.conversationId && projectOf.get(i.conversationId)) || NO_PROJECT) === view.project));
  // The list arrives in the order pictures were added, latest first, and stays that way unless asked otherwise.
  return view.oldestFirst ? kept.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))) : kept;
}
