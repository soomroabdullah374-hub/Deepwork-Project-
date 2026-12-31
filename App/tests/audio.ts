/** The audio library's own stand-in, with the calls it leaves out. */
const lib = jest.requireActual<Record<'AudioManager' | 'RecordingNotificationManager', object>>('react-native-audio-api/mock');
Object.assign(lib.AudioManager, {
  setSystemOptions() {}, observeAudioInterruptions() {}, setAudioSessionActivity: async () => true,
  checkRecordingPermissions: async () => 'Undetermined', requestRecordingPermissions: async () => 'Granted',
});
Object.assign(lib.RecordingNotificationManager, { show: async () => {}, hide: async () => {}, addEventListener: () => ({ remove() {} }) });
module.exports = lib;
