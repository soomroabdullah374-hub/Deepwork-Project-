/** Android 11 and older: an app cannot choose between loudspeaker and earpiece, and must not ask for it. */
import { Platform } from 'react-native';
import { AudioManager } from 'react-native-audio-api';

const old = Platform.OS === 'android' ? test : test.skip;
old('the switch says that it does not work here', async () => {
  Object.defineProperty(Platform, 'Version', { configurable: true, get: () => 30 });
  const options = jest.spyOn(AudioManager, 'setSystemOptions'), device = jest.spyOn(AudioManager, 'setCommunicationDevice');
  const { openSound, chooses } = require('@/call/sound') as typeof import('@/call/sound');
  expect(chooses).toBe(false);
  const sound = await openSound({ mic() {}, held() {}, mute() {}, stop() {} }, true, 'On a call with Fin');
  expect(options.mock.calls[0]![0].android).toBeUndefined();
  expect(await sound.speaker(false)).toBe(false);
  expect(device).not.toHaveBeenCalled();
  await sound.close();
});
