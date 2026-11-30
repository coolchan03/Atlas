import { showAlert, type AlertState } from '../CustomAlert';

/**
 * Alert shown when the user attaches an image to a model without vision support.
 * Remote (server) models have no local vision-projector file to repair, so the
 * Download Manager / eye-icon advice is omitted for them — it can't be acted on.
 */
export const buildNoVisionAlert = (opts: {
  isRemote: boolean;
  /** The active model IS a vision model but its projector (mmproj) isn't installed — repairable. */
  needsRepair?: boolean;
  onRepairVision?: () => void;
  dismiss: () => void;
}): AlertState => {
  if (opts.isRemote) {
    return showAlert(
      'Vision Not Supported',
      'This remote model does not support image input.\n\nSelect a vision-capable model on the server, or switch to a local vision model to send images.',
      [{ text: 'OK', onPress: opts.dismiss }],
    );
  }
  // Distinguish the two states the system can tell apart: a vision model MISSING its projector (repairable)
  // vs a model that simply has no vision. Only offer repair when it can actually be repaired.
  if (opts.needsRepair) {
    return showAlert(
      'Vision File Missing',
      'This model supports vision, but its vision file has not been installed.\n\nOpen Download Manager and tap the wrench next to the model to download it.',
      [
        { text: 'Cancel', onPress: opts.dismiss },
        ...(opts.onRepairVision
          ? [{ text: 'Go to Download Manager', onPress: () => { opts.dismiss(); opts.onRepairVision!(); } }]
          : [{ text: 'OK' }]),
      ],
    );
  }
  return showAlert(
    'Vision Not Supported',
    'This model does not support image input.\n\nSwitch to a vision-capable model to send images.',
    [{ text: 'OK', onPress: opts.dismiss }],
  );
};
