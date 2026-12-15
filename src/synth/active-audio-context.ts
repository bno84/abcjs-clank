import registerAudioContext from './register-audio-context.ts';

function activeAudioContext(): AudioContext {
	if (!window.abcjsAudioContext)
		registerAudioContext();
	// registerAudioContext leaves it unset when the browser has no AudioContext; callers then fail as before.
	return window.abcjsAudioContext as AudioContext;
}

export default activeAudioContext;
