/** Audit A01/A02: setup changes must notify mounted action and feature gates. */
import { availabilityRevision } from '../../../src/platform/availabilityEvents';
import { useAppStore } from '../../../src/stores/appStore';
import { useNetworkStatus } from '../../../src/services/networkStatus';
import { useDesktopSettings } from '../../../src/windowsHost/desktopSettings';

it('bumps the availability revision when model, network or screen-control state changes', () => {
  const app = useAppStore.getState();
  const net = useNetworkStatus.getState();
  const desktop = useDesktopSettings.getState();
  try {
    const start = availabilityRevision();
    useAppStore.setState({ activeModelId: 'availability-test-model' });
    expect(availabilityRevision()).toBeGreaterThan(start);

    const afterModel = availabilityRevision();
    useNetworkStatus.setState({ offline: !net.offline });
    expect(availabilityRevision()).toBeGreaterThan(afterModel);

    const afterNetwork = availabilityRevision();
    useDesktopSettings.setState({ screenControl: !desktop.screenControl });
    expect(availabilityRevision()).toBeGreaterThan(afterNetwork);
  } finally {
    useAppStore.setState({ activeModelId: app.activeModelId, loadedTextModelId: app.loadedTextModelId, downloadedModels: app.downloadedModels });
    useNetworkStatus.setState({ offline: net.offline });
    useDesktopSettings.setState({ screenControl: desktop.screenControl });
  }
});
