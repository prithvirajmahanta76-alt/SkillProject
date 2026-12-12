import api from './api';

let currentAudioInstance = null;

/**
 * Plays an audio stream from a Base64 encoded string at configurable speed.
 * @param {string} base64Data - Raw or data-URI base64 audio
 * @param {string} mimeType - e.g. 'audio/mp3'
 * @param {number} rate - Playback speed multiplier (e.g. 0.8, 1.0, 1.2)
 * @returns {Promise<boolean>}
 */
export const playBase64Audio = async (base64Data, mimeType = 'audio/mp3', rate = 1.0) => {
  if (!base64Data) return false;

  try {
    if (currentAudioInstance) {
      currentAudioInstance.pause();
      currentAudioInstance.currentTime = 0;
    }

    const cleanBase64 = base64Data.startsWith('data:')
      ? base64Data
      : `data:${mimeType};base64,${base64Data}`;

    const audio = new Audio(cleanBase64);
    audio.playbackRate = Math.min(2.0, Math.max(0.5, Number(rate) || 1.0));
    currentAudioInstance = audio;

    await audio.play();
    return new Promise((resolve) => {
      audio.onended = () => {
        currentAudioInstance = null;
        resolve(true);
      };
      audio.onerror = () => {
        currentAudioInstance = null;
        resolve(false);
      };
    });
  } catch (err) {
    console.warn('Audio playback notice:', err.message);
    return false;
  }
};

/**
 * Requests live MP3 TTS from backend and plays through speakers (with playback speed control),
 * falling back cleanly to browser Web Speech API when offline.
 * @param {string} text - Clinical text to synthesize
 * @param {string} language - Regional language code ('hi-IN', 'te-IN', 'or-IN', 'en-IN')
 * @param {{ rate?: number, phoneticText?: string|null }} options
 * @returns {Promise<{ success: boolean, voiceUsed: string }>}
 */
export const speakTextAloud = async (text, language = 'hi-IN', options = {}) => {
  if (!text || text.trim() === '') return { success: false, voiceUsed: null };
  const rate = Math.min(2.0, Math.max(0.5, Number(options?.rate) || 1.0));
  const phoneticText = options?.phoneticText || null;

  try {
    const res = await api.synthesizeTTS(text, language, rate, phoneticText);
    if (
      res &&
      res.audio_base64 &&
      res.is_live_audio === true &&
      res.voice_used !== 'browser_speech_synthesis_recommended'
    ) {
      const played = await playBase64Audio(res.audio_base64, res.audio_format || 'audio/mp3', rate);
      if (played) {
        return { success: true, voiceUsed: res.voice_used };
      }
    }
  } catch (err) {
    console.warn('Backend TTS offline or fallback:', err.message);
  }

  // Browser Web Speech API fallback (uses phoneticText if speaking Odia/Hindi on English OS voices)
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const voices = window.speechSynthesis.getVoices();
      const langPrefix = language.split('-')[0].toLowerCase();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === language.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));

      // If browser has no voice for non-English script, speak phonetic pronunciation on local voice
      const speakableText = !matchedVoice && phoneticText && langPrefix !== 'en' ? phoneticText : text;
      const utterance = new SpeechSynthesisUtterance(speakableText);
      utterance.lang = matchedVoice ? matchedVoice.lang : language;
      utterance.rate = rate;
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }
      await new Promise((resolve) => {
        utterance.onend = () => resolve(true);
        utterance.onerror = () => resolve(false);
        window.speechSynthesis.speak(utterance);
      });
      return { success: true, voiceUsed: matchedVoice ? matchedVoice.name : 'browser_native_synth' };
    }
  } catch (synthErr) {
    console.warn('Browser SpeechSynthesis fallback unavailable:', synthErr);
  }

  return { success: false, voiceUsed: null };
};

export const stopAudioPlayback = () => {
  if (currentAudioInstance) {
    currentAudioInstance.pause();
    currentAudioInstance.currentTime = 0;
    currentAudioInstance = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
};

export const blobToDataUri = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

/**
 * Records a short microphone clip via MediaRecorder and transcribes it using /api/speech/stt.
 * Provides cross-browser fallback when Web Speech API SpeechRecognition is unavailable.
 */
export const recordAndTranscribeSpeech = async (language = 'en-IN', durationMs = 3500) => {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    return null;
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const chunks = [];
  const recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  try {
    await new Promise((resolve) => {
      recorder.onstop = resolve;
      recorder.start();
      setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, durationMs);
    });
    const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
    const dataUri = await blobToDataUri(blob);
    const res = await api.transcribeSTT(dataUri, language);
    return res?.transcript || null;
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
};

export default {
  playBase64Audio,
  speakTextAloud,
  stopAudioPlayback,
  blobToDataUri,
  recordAndTranscribeSpeech,
};
