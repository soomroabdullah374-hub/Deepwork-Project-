/** The audio library's own stand-in, with the calls it leaves out. */
export const audio = jest.requireActual<Record<'AudioManager' | 'RecordingNotificationManager', object>>('react-native-audio-api/mock');
Object.assign(audio.AudioManager, {
  setSystemOptions() {}, observeAudioInterruptions() {}, setAudioSessionActivity: async () => true,
  checkRecordingPermissions: async () => 'Undetermined', requestRecordingPermissions: async () => 'Granted',
});
Object.assign(audio.RecordingNotificationManager, { show: async () => {}, hide: async () => {}, addEventListener: () => ({ remove() {} }) });
