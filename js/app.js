import { englishVoices, onVoicesChanged, speak, stopSpeaking } from './speech.js';
import {
  canRecord, isRecording, playRecording, startRecording, stopPlaying, stopRecording,
} from './recorder.js';

const $ = (id) => document.getElementById(id);
const phrase = $('phrase').textContent;
const voiceSelect = $('voice');
const recordButton = $('record');
const status = $('status');

const NO_VOICE = '영어 음성을 찾지 못했습니다. 휴대폰 설정에서 "텍스트 음성 변환"을 검색해 영어 음성을 설치한 뒤, 이 화면을 새로 열어 주세요.';

let voices = [];
let hasRecording = false;
let waitingForMic = false;
let activeButton = null;
let playId = 0; // 새로 재생하거나 멈추면 이전 재생을 무효로 만듭니다.

function show(message, isError = false) {
  status.textContent = message;
  status.classList.toggle('error', isError);
}

function refreshButtons() {
  const busy = isRecording() || waitingForMic;
  $('listen').disabled = $('listen-slow').disabled = busy || !voices.length;
  $('play-mine').disabled = busy || !hasRecording;
  $('compare').disabled = busy || !hasRecording || !voices.length;
  voiceSelect.disabled = busy || !voices.length;
  recordButton.disabled = waitingForMic || !canRecord();
}

function loadVoices() {
  const found = englishVoices();
  if (!found.length) return;
  const previous = voices[voiceSelect.value]?.voiceURI;
  voices = found;
  voiceSelect.replaceChildren(...voices.map((voice, index) =>
    new Option(`${voice.name} (${voice.lang.replace('_', '-')})`, index)));
  const kept = voices.findIndex((voice) => voice.voiceURI === previous);
  voiceSelect.value = Math.max(kept, 0);
  if (status.textContent === NO_VOICE) show('');
  refreshButtons();
}

function stopAll() {
  playId += 1;
  stopSpeaking();
  stopPlaying();
  if (activeButton) {
    activeButton.textContent = activeButton.dataset.label;
    activeButton.classList.remove('active');
    activeButton = null;
  }
}

// 같은 버튼을 다시 누르면 멈춥니다.
async function play(button, steps) {
  const wasActive = activeButton === button;
  stopAll();
  show('');
  if (wasActive) return;

  const id = playId;
  activeButton = button;
  button.dataset.label = button.textContent;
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
      ? '영어 음성을 재생하지 못했습니다. 다른 영어 음성을 고르거나 인터넷 연결을 확인해 주세요.'
      : '녹음을 재생하지 못했습니다. 다시 녹음해 주세요.', true);
  }
  stopAll();
}

const say = (rate) => () => speak(phrase, { voice: voices[voiceSelect.value], rate });

$('listen').onclick = (e) => play(e.currentTarget, [['영어 음성을 재생합니다.', say(1)]]);
$('listen-slow').onclick = (e) => play(e.currentTarget, [['느리게 재생합니다.', say(0.7)]]);
$('play-mine').onclick = (e) => play(e.currentTarget, [['내 녹음을 재생합니다.', playRecording]]);
$('compare').onclick = (e) => play(e.currentTarget, [
  ['먼저 영어 음성입니다.', say(1)],
  ['이번에는 내 녹음입니다.', playRecording],
]);

function micMessage(error) {
  if (error.name === 'NotAllowedError') {
    return '마이크 사용이 허용되지 않았습니다. 주소창 왼쪽 아이콘을 눌러 권한에서 마이크를 허용한 뒤 다시 시도해 주세요.';
  }
  if (error.name === 'NotFoundError') return '마이크를 찾지 못했습니다. 마이크 연결을 확인해 주세요.';
  return '녹음을 시작하지 못했습니다. 다른 앱이 마이크를 쓰고 있다면 닫고 다시 시도해 주세요.';
}

recordButton.onclick = async () => {
  if (isRecording()) {
    stopRecording();
    return;
  }
  stopAll();
  waitingForMic = true;
  refreshButtons();
  show('마이크를 준비하고 있습니다. 허용할지 물으면 "허용"을 눌러 주세요.');
  try {
    await startRecording((ready) => {
      hasRecording ||= ready;
      recordButton.textContent = hasRecording ? '다시 녹음' : '녹음 시작';
      recordButton.classList.remove('active');
      show(ready ? '녹음했습니다. 이제 들어 보세요.' : '소리가 녹음되지 않았습니다. 다시 시도해 주세요.', !ready);
      refreshButtons();
    });
    recordButton.textContent = '녹음 끝내기';
    recordButton.classList.add('active');
    show('녹음 중입니다. 천천히 말씀하세요.');
  } catch (error) {
    show(micMessage(error), true);
  }
  waitingForMic = false;
  refreshButtons();
  if (document.hidden) stopRecording();
};

voiceSelect.onchange = stopAll;

// 다른 앱으로 넘어가면 녹음과 재생을 멈춥니다.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  stopRecording();
  stopAll();
});

onVoicesChanged(loadVoices);
loadVoices();
refreshButtons();
if (!canRecord()) show('이 브라우저에서는 녹음할 수 없습니다. Chrome에서 https 주소로 열어 주세요.', true);
setTimeout(() => {
  if (voices.length) return;
  voiceSelect.replaceChildren(new Option('영어 음성 없음'));
  show(NO_VOICE, true);
}, 4000);
