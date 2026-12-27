import { useEffect } from 'react';
import { prepareAhead, stopPrepareAhead } from '../topics/prepare';

type BoardCourse = { difficulty?: string; prepareAhead?: number };

/** Keeps the board's ahead writing tied to the board: it starts on open and stops when the board is left. */
export function usePrepareAheadOnBoard(courseId: string, course: BoardCourse | undefined, progress: number): void {
  const open = !!course;
  const difficulty = course?.difficulty;
  const ahead = course?.prepareAhead;
  // Leaving the board stops ahead writing that nobody has asked for yet; an opened square keeps its own lesson.
  useEffect(() => {
    if (!open) return undefined;
    void prepareAhead(courseId);
    return () => stopPrepareAhead(courseId);
  }, [courseId, open]);
  // Write ahead more when a square is finished, or when the setting or difficulty changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) void prepareAhead(courseId); }, [progress, difficulty, ahead]);
}
