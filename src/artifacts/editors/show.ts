import { presentWidget } from '../../widgets/host/presenter';
import { useWidgetInstances } from '../../widgets/host/instances';
import { go } from '../../shell/destinations';

/** Shows an open instance larger: a tab or pane on wide screens, its own screen on a phone. */
export function showInstance(instanceId: string): void {
  const inst = useWidgetInstances.getState().instances[instanceId];
  if (inst) presentWidget(inst, go);
}
