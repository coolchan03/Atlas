/** Runs the project setup-file write after a project is saved, keeping the project when it fails so Retry setup can run. */
import { useRef, useState } from 'react';
import { writeProjectSetupFiles } from '../projects/projectSetupWriter';

export function useProjectSetupRetry(kind: string | undefined, leaveNow: () => void) {
  const [setupState, setSetupState] = useState<{ projectId: string; error: string } | null>(null);
  const [setupBusy, setSetupBusy] = useState(false);
  const createdProjectIdRef = useRef<string | null>(null);

  const finishSetup = async (projectId: string) => {
    setSetupBusy(true);
    try {
      await writeProjectSetupFiles({ id: projectId, kind });
      setSetupState(null);
      createdProjectIdRef.current = null;
      leaveNow();
    } catch (e: any) {
      // The project stays saved. The screen keeps the person here and shows Retry setup.
      setSetupState({ projectId, error: String(e?.message || e) });
    } finally { setSetupBusy(false); }
  };

  return { setupState, setupBusy, finishSetup, createdProjectIdRef };
}
