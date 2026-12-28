// 영어 음성 고르기, 재생 버튼, 오류 안내를 맡습니다.
import { englishVoices, onVoicesChanged, speak, stopSpeaking } from './speech.js';
import { playRecording, stopPlaying } from './recorder.js';

export const NO_VOICE = '영어 음성을 찾지 못했습니다. 휴대폰 설정에서 "텍스트 음성 변환"을 검색해 영어 음성을 설치한 뒤, 이 화면을 새로 열어 주세요.';

let voices = [];
let selected = 0;
let activeButton = null;
let activeLabel = '';
let playId = 0; // 새로 재생하거나 멈추면 이전 재생을 무효로 만듭니다.

export const getVoices = () => voices;
export const getSelected = () => selected;

export function selectVoice(index) {
  stopAll();
  selected = index;
}

export function watchVoices(onChange) {
  const load = () => {
    const found = englishVoices();
    if (!found.length) return;
    const previous = voices[selected]?.voiceURI;
    voices = found;
    selected = Math.max(voices.findIndex((voice) => voice.voiceURI === previous), 0);
    onChange();
  };
  onVoicesChanged(load);
  load();
}

// 환자 말은 의사와 다른 미국식 음성이 있으면 그것으로 읽습니다.
function patientVoice() {
  const doctor = voices[selected];
  return voices.find((voice) =>
    voice.voiceURI !== doctor.voiceURI && /^en[-_]us$/i.test(voice.lang)) ?? doctor;
}

export const say = (text, { rate = 1, patient = false } = {}) => () =>
  speak(text, { voice: patient ? patientVoice() : voices[selected], rate });

export const sayMine = () => playRecording();

export function stopAll() {
  playId += 1;
  stopSpeaking();
  stopPlaying();
  if (activeButton) {
    activeButton.textContent = activeLabel;
    activeButton.classList.remove('active');
    activeButton = null;
  }
}

// steps는 [안내 문구, 재생 함수]의 목록입니다. 같은 버튼을 다시 누르면 멈춥니다.
export async function play(button, steps, show) {
  const wasActive = activeButton === button;
  stopAll();
  show('');
  if (wasActive) return;

  const id = playId;
  activeButton = button;
  activeLabel = button.textContent;
  button.textContent = '멈추기';
  button.classList.add('active');
  try {
    for (const [message, run] of steps) {
      show(message);
      await run();
      if (id !== playId) return;
    }
    show('');
  } catch (error) {
    if (id !== playId) return;
    show(error.message === 'speech'
      ? '영어 음성을 재생하지 못했습니다. 표현 목록에서 다른 음성을 고르거나 인터넷 연결을 확인해 주세요.'
      : '녹음을 재생하지 못했습니다. 다시 녹음해 주세요.', true);
  }
  stopAll();
}

export function micMessage(error) {
  if (error.name === 'NotAllowedError') {
    return '마이크 사용이 허용되지 않았습니다. 주소창 왼쪽 아이콘을 눌러 권한에서 마이크를 허용한 뒤 다시 시도해 주세요.';
  }
  if (error.name === 'NotFoundError') return '마이크를 찾지 못했습니다. 마이크 연결을 확인해 주세요.';
  return '녹음을 시작하지 못했습니다. 다른 앱이 마이크를 쓰고 있다면 닫고 다시 시도해 주세요.';
}
