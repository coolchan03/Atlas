/**
 * Explicit capability registry (audit F22). Every operation that is not plain UI is listed here with its state on
 * each build: 'available' works now, 'needs-setup' is shown but needs a model, permission or hardware first, and
 * 'unavailable' is hidden from menus and refused at execution. Screens and tools declare the operations they need,
 * so nothing falls back to "works everywhere" by accident.
 */
export type BuildTarget = 'android' | 'web' | 'windows';
export type SupportLevel = 'full' | 'partial' | 'none';
export type AvailabilityStatus = 'available' | 'needs-setup' | 'unavailable';

export type OperationId =
  | 'camera' | 'microphone' | 'documents-picker' | 'file-save' | 'clipboard'
  | 'location' | 'motion-sensors' | 'compass' | 'magnetometer' | 'barometer' | 'pedometer'
  | 'device-calendar' | 'speech-to-text' | 'text-to-speech' | 'voice-clone' | 'voice-lab'
  | 'browser-webview' | 'screen-control' | 'shell' | 'database' | 'desktop-tools'
  | 'desktop-local-api' | 'telegram-bridge' | 'home-widgets' | 'in-app-widgets' | 'widget-designer'
  | 'android-agent-mode' | 'binary-file-write' | 'nearby-sync' | 'background-tasks' | 'ocr-engine' | 'offline-emergency';

export interface CapabilityEntry {
  status: AvailabilityStatus;
  reason?: string;
  action?: string;
}

export interface Capability extends CapabilityEntry {
  operation: OperationId;
  target: BuildTarget;
  status: AvailabilityStatus;
  reason: string;
  action: string;
}

export const BUILD_TARGETS: readonly BuildTarget[] = ['android', 'web', 'windows'];

export const OPERATION_IDS: readonly OperationId[] = [
  'camera', 'microphone', 'documents-picker', 'file-save', 'clipboard',
  'location', 'motion-sensors', 'compass', 'magnetometer', 'barometer', 'pedometer',
  'device-calendar', 'speech-to-text', 'text-to-speech', 'voice-clone', 'voice-lab',
  'browser-webview', 'screen-control', 'shell', 'database', 'desktop-tools',
  'desktop-local-api', 'telegram-bridge', 'home-widgets', 'in-app-widgets', 'widget-designer',
  'android-agent-mode', 'binary-file-write', 'nearby-sync', 'background-tasks', 'ocr-engine', 'offline-emergency',
];

const OK: CapabilityEntry = Object.freeze({ status: 'available', reason: 'Works on this build.', action: '' });
const ns = (reason: string, action: string): CapabilityEntry => Object.freeze({ status: 'needs-setup', reason, action });
const no = (reason: string, action: string): CapabilityEntry => Object.freeze({ status: 'unavailable', reason, action });
const perTarget = (
  android: CapabilityEntry, web: CapabilityEntry, windows: CapabilityEntry,
): Record<BuildTarget, CapabilityEntry> => Object.freeze({ android, web, windows });

const WINDOWS_APP = 'Use Atlantis for Windows.';
const ANDROID_APP = 'Use the Android app.';
const SPEECH = ns('Speech recognition needs a downloaded speech model on this device.', 'Download a speech model in Models > Discover.');
const OCR = ns(
  'No OCR engine is bundled. Image text needs a vision model, or the Windows OCR package on a PC.',
  'Attach a vision model, or set up OCR on Windows.',
);

/** The single source of truth for what each build can do. Every target is listed for every operation. */
export const CAPABILITY_MATRIX: Record<OperationId, Record<BuildTarget, CapabilityEntry>> = {
  camera: perTarget(OK, ns('The browser asks for camera access the first time you use it.', 'Allow camera access in the browser.'), ns('A camera must be connected and allowed for the desktop app.', 'Connect a camera and allow access.')),
  microphone: perTarget(OK, ns('The browser asks for microphone access the first time you use it.', 'Allow microphone access in the browser.'), ns('A microphone must be connected and allowed for the desktop app.', 'Connect a microphone and allow access.')),
  'documents-picker': perTarget(OK, OK, OK),
  'file-save': perTarget(OK, OK, OK),
  clipboard: perTarget(OK, OK, OK),
  location: perTarget(OK, ns('The browser asks for location access, and tracking stops when the tab closes.', 'Allow location access and keep the tab open.'), no('A desktop PC has no GPS location.', ANDROID_APP)),
  'motion-sensors': perTarget(OK, ns('Only the motion sensors the browser exposes are available.', 'Allow motion access in the browser.'), no('A desktop PC has no motion sensors.', ANDROID_APP)),
  compass: perTarget(OK, ns('Phones in a browser can report orientation when allowed.', 'Allow motion access in the browser on a phone.'), no('A desktop PC has no compass.', ANDROID_APP)),
  magnetometer: perTarget(OK, no('Browsers do not provide the magnetometer Atlantis uses.', 'Use the Android app for the metal detector.'), no('A desktop PC has no magnetometer.', 'Use the Android app for the metal detector.')),
  barometer: perTarget(OK, no('Browsers do not provide air pressure.', 'Use the Android app for storm watch.'), no('A desktop PC has no air pressure sensor.', 'Use the Android app for storm watch.')),
  pedometer: perTarget(OK, no('Browsers do not count steps.', 'Use the Android app for the pedometer.'), no('A desktop PC does not count steps.', 'Use the Android app for the pedometer.')),
  'device-calendar': perTarget(OK, no('A browser has no phone calendar. add_calendar_event saves an .ics file instead.', 'Open the .ics file in your calendar app.'), no('Windows has no phone calendar. add_calendar_event saves an .ics file instead.', 'Open the .ics file in your calendar app.')),
  'speech-to-text': perTarget(SPEECH, SPEECH, SPEECH),
  'text-to-speech': perTarget(OK, ns('Browser speech voices vary and may need permission.', 'Allow audio and check the browser speech voices.'), ns('Text to speech needs a system voice or a downloaded voice model.', 'Check the Windows speech voices.')),
  'voice-clone': perTarget(OK, no('Voice cloning needs the Android app or Atlantis for Windows.', 'Use the Android app or Atlantis for Windows to clone a voice.'), ns('Voice cloning on Windows uses the desktop Voicebox server. Set it up first.', 'Open Settings, Voice and set up the desktop voice server.')),
  'voice-lab': perTarget(OK, no('The voice measurement lab needs the Android app.', ANDROID_APP), no('The voice measurement lab needs the Android app.', ANDROID_APP)),
  'browser-webview': perTarget(OK, no('The plain web build has no in-app browser for agents to drive.', 'Use web search and read page instead.'), OK),
  'screen-control': perTarget(no('Screen control needs the Windows app.', WINDOWS_APP), no('Screen control needs the Windows app.', WINDOWS_APP), OK),
  shell: perTarget(no('PowerShell commands need the Windows app.', WINDOWS_APP), no('PowerShell commands need the Windows app.', WINDOWS_APP), OK),
  database: perTarget(no('The database browser needs the Windows app.', WINDOWS_APP), no('The database browser needs the Windows app.', WINDOWS_APP), OK),
  'desktop-tools': perTarget(no('This desktop tool needs the Windows app.', WINDOWS_APP), no('This desktop tool needs the Windows app.', WINDOWS_APP), OK),
  'desktop-local-api': perTarget(no('The local API server only runs in the Windows app.', WINDOWS_APP), no('The local API server only runs in the Windows app.', WINDOWS_APP), OK),
  'telegram-bridge': perTarget(no('The Telegram bridge runs only in the Windows app.', WINDOWS_APP), no('The Telegram bridge runs only in the Windows app.', WINDOWS_APP), OK),
  'home-widgets': perTarget(OK, no('Home-screen widgets exist only on Android.', 'Use the Android app for home-screen widgets.'), no('Home-screen widgets exist only on Android.', 'Use the Android app for home-screen widgets.')),
  'in-app-widgets': perTarget(OK, OK, OK),
  'android-agent-mode': perTarget(OK, no('Android Agent Mode needs the Android app.', `${ANDROID_APP} Android Agent Mode is not part of the web build.`), no('Android Agent Mode needs the Android app.', `${ANDROID_APP} Android Agent Mode is not part of the Windows app.`)),
  'widget-designer': perTarget(no('The old widget designer preview is not shipped. Use Widgets on Android.', 'Open Widgets on Android.'), no('The old widget designer preview is not shipped.', 'Open Widgets on Android.'), no('The old widget designer preview is not shipped.', 'Open Widgets on Android.')),
  'binary-file-write': perTarget(OK, no('Filling PDF forms needs binary file access that this build does not have yet.', 'Use the Android app to fill PDF forms.'), no('Filling PDF forms needs binary file access that this build does not have yet.', 'Use the Android app to fill PDF forms.')),
  'nearby-sync': perTarget(OK, no('Nearby sync needs the Android app or the Windows desktop app.', 'Use the Android or Windows app to sync nearby devices.'), OK),
  'background-tasks': perTarget(OK, ns('Scheduled tasks run only while the tab stays open in a browser.', 'Keep the tab open, or use the Android or Windows app.'), OK),
  'ocr-engine': perTarget(OCR, OCR, OCR),
  'offline-emergency': perTarget(OK, OK, no('The offline emergency hub is not part of the Windows app.', 'Use the Android or web app for emergency tools.')),
};

/** One operation's state on a build, with a plain reason and the next step. */
export function capabilityFor(operation: OperationId, target: BuildTarget): Capability {
  const entry = CAPABILITY_MATRIX[operation][target];
  return {
    operation, target, status: entry.status,
    reason: entry.reason ?? 'Works on this build.', action: entry.action ?? '',
  };
}

export function capabilityStatus(operation: OperationId, target: BuildTarget): AvailabilityStatus {
  return CAPABILITY_MATRIX[operation][target].status;
}

/** True only when the operation works now on this build. Use isOperationShown for screens that may need setup. */
export function operationAvailable(operation: OperationId, target: BuildTarget): boolean {
  return capabilityStatus(operation, target) === 'available';
}

/** Operations that are not available now on this build, with the reason and next step. */
export function unavailableOperations(target: BuildTarget): Capability[] {
  return OPERATION_IDS.map((operation) => capabilityFor(operation, target)).filter((cap) => cap.status !== 'available');
}
