// 휴대폰에 들어 있는 영어 음성으로 문장을 읽습니다.
const synth = window.speechSynthesis;
let finishCurrent = null;

// 안드로이드는 'en_US'처럼 밑줄을 쓰기도 합니다.
const language = (voice) => voice.lang.replace('_', '-').toLowerCase();

export function englishVoices() {
  if (!synth) return [];
  return synth.getVoices()
    .filter((voice) => /^en(-|$)/.test(language(voice)))
    .sort((a, b) => (language(b) === 'en-us') - (language(a) === 'en-us'));
}

export function onVoicesChanged(callback) {
  synth?.addEventListener('voiceschanged', callback);
}

export function stopSpeaking() {
  finishCurrent?.();
  synth?.cancel();
}

export function speak(text, { voice, rate = 1 }) {
  stopSpeaking();
  return new Promise((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang.replace('_', '-');
    utterance.rate = rate;

    let timer;
    const settle = (error) => {
      clearTimeout(timer);
      if (finishCurrent === settle) finishCurrent = null;
      error ? reject(error) : resolve();
    };
    // 일부 기기는 시작이나 끝 신호를 보내지 않으므로 무한정 기다리지 않습니다.
    const fail = () => {
      settle(new Error('speech'));
      synth.cancel();
    };
    timer = setTimeout(fail, 5000);
    utterance.onstart = () => {
      clearTimeout(timer);
      timer = setTimeout(fail, 20000);
    };
    utterance.onend = () => settle();
    utterance.onerror = () => settle(new Error('speech'));
    finishCurrent = settle;
    synth.speak(utterance);
  });
}
