/**
 * @format
 */

import { AppRegistry } from 'react-native';
import notifee from '@notifee/react-native';
import App from './App';
import { name as appName } from './app.json';

// The OS delivers scheduled reminders. Recallix refreshes its badge and handles
// notification taps when the app opens, so background events need no UI work.
notifee.onBackgroundEvent(async () => {});

AppRegistry.registerComponent(appName, () => App);
