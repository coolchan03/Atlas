/**
 * @format
 */

// Spec-compliant global URL — RN's built-in mangles paths (adds trailing slashes),
// which breaks the MCP SDK's OAuth discovery. Must load before any network/OAuth code.
import 'react-native-url-polyfill/auto';
import './src/theme/patchText';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);

// A single bounded WorkManager job can wake the JS runtime without mounting an Activity.
AppRegistry.registerHeadlessTask('AtlasScheduledWork', () => require('./src/schedule/headless').runHeadlessSchedule);
// About hourly while a canvas widget is placed and the app is closed: reads the widget data again (AtlasCanvasRefresh.kt).
AppRegistry.registerHeadlessTask('AtlasCanvasRefresh', () => require('./src/widgets/canvas/canvasSync').runCanvasRefresh);
