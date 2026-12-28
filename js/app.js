import opening from '../data/opening.js';
import presentIllness from '../data/present-illness.js';
import moodAndSleep from '../data/mood-and-sleep.js';
import {
  NO_VOICE, getSelected, getVoices, micMessage, play, say, sayMine, selectVoice, stopAll, watchVoices,
} from './player.js';
import {
  canRecord, discardRecording, getRecording, hasRecording, isRecording, startRecording, stopRecording,
} from './recorder.js';
import {
  FeedbackError, feedbackEnabled, forgetPassword, hasPassword, requestFeedback, savePassword,
} from './feedback.js';
import { getLast, isDone, markDone, setLast } from './progress.js';

const units = Object.fromEntries(
  [opening, presentIllness, moodAndSleep].map((unit) => [unit.id, unit]));

// 진료 흐름. id가 있는 단원만 열립니다.
const flow = [
  opening,
  presentIllness,
  moodAndSleep,
  { title: '과거력, 가족력, 복용 약, 음주와 약물' },
  { title: '정신상태검사, 자살 및 자해 위험 평가' },
  { title: '공감, 침묵, 말이 많거나 화난 환자' },
  { title: '진단, 약물 효과와 부작용, 치료 계획' },
  { title: '질문 확인, 다음 예약, 마무리 인사' },
];

const steps = [
  { name: '듣기', guide: '뜻을 떠올리며 들어 보세요.' },
  { name: '따라 하기', guide: '듣고 따라 말해 보세요. 작은 목소리도 괜찮습니다.' },
  { name: '떠올려 말하기', guide: '한국어만 보고 영어로 말해 보세요. 똑같지 않아도 됩니다.' },
  { name: '답하기', guide: '환자의 말을 듣고 의사로서 답해 보세요.' },
];

const view = document.getElementById('view');
const notice = document.getElementById('notice');
const $ = (selector) => view.querySelector(selector);

let waitingForMic = false;
let previousPlace = '';
let feedbackRequest = null;

function show(message, isError = false) {
  const status = $('#status');
  if (!status) return;
  status.textContent = message;
  status.classList.toggle('error', isError);
}

// data-needs에 적힌 조건이 갖춰진 버튼만 누를 수 있습니다.
function refresh() {
  const busy = isRecording() || waitingForMic;
  const ready = { voice: getVoices().length > 0, recording: hasRecording() };
  view.querySelectorAll('[data-needs]').forEach((element) => {
    element.disabled = busy || element.dataset.needs.split(' ').some((need) => !ready[need]);
  });
  const record = $('#record');
  if (!record) return;
  record.disabled = waitingForMic || !canRecord();
  record.classList.toggle('active', isRecording());
  record.textContent = isRecording() ? '녹음 끝내기' : hasRecording() ? '다시 녹음' : '녹음 시작';
}

/* 홈 */

function renderHome() {
  const last = getLast();
  const unit = units[last?.unit];
  const index = unit ? unit.phrases.findIndex((phrase) => phrase.id === last.phrase) : -1;
  const resume = index >= 0;
  const phrase = resume ? unit.phrases[index] : opening.phrases[0];
  const step = steps[last?.step - 1] ? last.step : 1;
  const href = resume ? `#/${unit.id}/${index + 1}/${step}` : '#/opening/1/1';

  view.innerHTML = `
    <h1 tabindex="-1">진료실 영어</h1>
    <section class="resume">
      <p class="resume-ko">${phrase.ko}</p>
      <p>${resume ? `${index + 1}번째 표현, ${steps[step - 1].name}` : '첫 표현부터 한 문장씩 해 보세요.'}</p>
      <a class="button primary" href="${href}">${resume ? '이어하기' : '시작하기'}</a>
    </section>
    <h2>진료 흐름</h2>
    <ol class="flow">
      ${flow.map(({ id, title }) => id
        ? `<li><a href="#/${id}"><span>${title}</span><small>${countDone(units[id])}</small></a></li>`
        : `<li class="later"><span>${title}</span><small>준비 중</small></li>`).join('')}
    </ol>
    <p class="privacy"><strong>실제 환자 정보를 입력하거나 녹음하지 마세요.</strong> 앱에 나오는 상황은 모두 가상입니다. ${feedbackEnabled
      ? '녹음은 "피드백 받기"를 누를 때만 Google AI로 전송됩니다. 이 앱은 녹음을 저장하지 않으며,'
      : '녹음은 저장하거나 전송하지 않으며,'} 다음 표현이나 과정으로 넘어가면 지워집니다.</p>`;
}

const countDone = (unit) =>
  `${unit.phrases.length}개 중 ${unit.phrases.filter((phrase) => isDone(unit.id, phrase.id)).length}개 연습`;

/* 표현 목록 */

function renderUnit(unit) {
  view.innerHTML = `
    <nav class="top"><a href="#/">처음으로</a></nav>
    <h1 tabindex="-1">${unit.title}</h1>
    <p>${countDone(unit)}</p>
    <ol class="phrases">
      ${unit.phrases.map((phrase, index) => `
        <li><a href="#/${unit.id}/${index + 1}/1">
          <span>${phrase.ko}</span>
          <small>${isDone(unit.id, phrase.id) ? '연습함' : ''}${phrase.review ? ' <b>검토 필요</b>' : ''}</small>
        </a></li>`).join('')}
    </ol>
    <label for="voice">영어 음성</label>
    <select id="voice" data-needs="voice"></select>
    <button type="button" id="try-voice" data-needs="voice">음성 들어보기</button>
    <p id="status" class="status" role="status"></p>`;

  fillVoices();
  $('#voice').onchange = (event) => {
    selectVoice(Number(event.target.value));
    show('');
  };
  $('#try-voice').onclick = (event) =>
    play(event.currentTarget, [['영어 음성을 재생합니다.', say(unit.phrases[0].en)]], show);
}

function fillVoices() {
  const select = $('#voice');
  if (!select) return;
  const voices = getVoices();
  select.replaceChildren(...(voices.length
    ? voices.map((voice, index) => new Option(`${voice.name} (${voice.lang.replace('_', '-')})`, index))
    : [new Option('영어 음성을 찾는 중')]));
  if (voices.length) select.value = getSelected();
}

/* 연습 */

// 영어를 가리면 '떠올려 말하기'까지는 단어 자리만, '답하기'에서는 빈자리만 남습니다.
function blanks(text, step) {
  if (step === 4) return '<span class="empty">내 답을 말할 차례입니다.</span>';
  return `<span class="visually-hidden">영어를 가렸습니다.</span><span aria-hidden="true">${
    text.split(' ').map((word) => `<i style="width:${word.length * 0.52}em"></i>`).join(' ')}</span>`;
}

function renderPractice(unit, index, step) {
  const phrase = unit.phrases[index];
  const total = unit.phrases.length;
  const link = (toIndex, toStep) => `#/${unit.id}/${toIndex + 1}/${toStep}`;
  const lastStep = step === 4;
  const lastPhrase = index === total - 1;
  let revealed = step <= 2;

  setLast(unit.id, phrase.id, step);

  view.innerHTML = `
    <nav class="top"><a href="#/${unit.id}">표현 목록</a><span>${total}개 중 ${index + 1}번째</span></nav>
    <nav class="steps" aria-label="연습 과정">
      ${steps.map(({ name }, i) =>
        `<a href="${link(index, i + 1)}" data-replace${i + 1 === step ? ' aria-current="step"' : ''}>${name}</a>`).join('')}
    </nav>
    <h1 class="guide" tabindex="-1">${steps[step - 1].guide}</h1>

    ${lastStep ? `
    <section class="patient" aria-label="환자의 말">
      <h2>환자</h2>
      <p lang="en" id="patient-text" hidden>${phrase.patient}</p>
      <div class="pair">
        <button type="button" id="patient" data-needs="voice">환자 말 듣기</button>
        <button type="button" id="patient-slow" data-needs="voice">느리게 듣기</button>
      </div>
      <button type="button" class="plain" id="patient-show" aria-expanded="false">글로 보기</button>
    </section>` : ''}

    <section class="doctor" aria-label="의사의 말">
      <h2>의사</h2>
      <p class="english" id="english"></p>
      <p class="korean" id="korean">${phrase.ko}</p>
      <button type="button" class="plain" id="reveal"></button>
      <div class="pair" id="listen-row">
        <button type="button" id="listen" data-needs="voice">듣기</button>
        <button type="button" id="listen-slow" data-needs="voice">느리게 듣기</button>
      </div>
    </section>

    ${step > 1 ? `
    <section class="speak" aria-label="녹음">
      <button type="button" id="record">녹음 시작</button>
      <div class="pair">
        <button type="button" id="mine" data-needs="recording">내 녹음 듣기</button>
        <button type="button" id="compare" data-needs="voice recording">번갈아 듣기</button>
      </div>
      ${feedbackEnabled ? '<button type="button" id="feedback" data-needs="recording">피드백 받기</button>' : ''}
    </section>` : ''}
    <p id="status" class="status" role="status"></p>
    <section id="feedback-box" class="feedback" aria-live="polite" aria-label="피드백" hidden></section>

    <a class="button next" id="next" ${lastStep && lastPhrase ? '' : 'data-replace'}
      href="${lastStep ? (lastPhrase ? `#/${unit.id}` : link(index + 1, 1)) : link(index, step + 1)}">
      ${lastStep ? (lastPhrase ? '단원 마치기' : '다음 표현') : `다음: ${steps[step].name}`}</a>

    <details>
      <summary>표현 설명${phrase.review ? ' <b>검토 필요</b>' : ''}</summary>
      <dl>
        <dt>쓰는 상황</dt><dd>${phrase.when}</dd>
        <dt>더 부드러운 표현</dt>
        <dd><span lang="en">${phrase.softer}</span><button type="button" id="softer" data-needs="voice">듣기</button></dd>
        <dt>피해야 할 표현</dt>
        <dd><span lang="en" class="avoid">${phrase.avoid}</span><br>${phrase.why}</dd>
        <dt>환자의 예상 답변</dt>
        <dd><span lang="en">${phrase.reply}</span>${phrase.replyNote ? `<br>${phrase.replyNote}` : ''}<button type="button" id="reply" data-needs="voice">듣기</button></dd>
        ${phrase.review ? `<dt>검토할 내용</dt><dd>${phrase.review}</dd>` : ''}
      </dl>
    </details>`;

  const drawEnglish = () => {
    const english = $('#english');
    if (revealed) {
      english.lang = 'en';
      english.textContent = phrase.en;
    } else {
      english.removeAttribute('lang');
      english.innerHTML = blanks(phrase.en, step);
    }
    $('#korean').hidden = lastStep && !revealed;
    $('#listen-row').hidden = step > 2 && !revealed;
    $('#reveal').textContent = lastStep
      ? (revealed ? '예시 가리기' : '예시 보기')
      : (revealed ? '영어 가리기' : '영어 보기');
  };
  drawEnglish();
  $('#reveal').onclick = () => {
    revealed = !revealed;
    if (!revealed && step > 2) {
      stopAll();
      show('');
    }
    drawEnglish();
  };

  const playOn = (id, message, run) => {
    const button = $(id);
    if (button) button.onclick = () => play(button, [[message, run]], show);
  };
  playOn('#listen', '영어 음성을 재생합니다.', say(phrase.en));
  playOn('#listen-slow', '느리게 재생합니다.', say(phrase.en, { rate: 0.7 }));
  playOn('#softer', '더 부드러운 표현을 재생합니다.', say(phrase.softer));
  playOn('#reply', '환자의 예상 답변을 재생합니다.', say(phrase.reply, { patient: true }));
  playOn('#patient', '환자가 말합니다.', say(phrase.patient, { patient: true }));
  playOn('#patient-slow', '환자의 말을 느리게 재생합니다.', say(phrase.patient, { patient: true, rate: 0.7 }));
  playOn('#mine', '내 녹음을 재생합니다.', sayMine);

  if (step > 1) {
    $('#compare').onclick = (event) => play(event.currentTarget, [
      ['먼저 영어 음성입니다.', say(phrase.en)],
      ['이번에는 내 녹음입니다.', sayMine],
    ], show);
    if (feedbackEnabled) $('#feedback').onclick = () => getFeedback(phrase, step);
    $('#record').onclick = () => toggleRecording(() => markDone(unit.id, phrase.id));
  }
  if (lastStep) {
    $('#patient-show').onclick = (event) => {
      const text = $('#patient-text');
      text.hidden = !text.hidden;
      event.currentTarget.textContent = text.hidden ? '글로 보기' : '글 가리기';
      event.currentTarget.setAttribute('aria-expanded', String(!text.hidden));
    };
    // 녹음하지 않고 소리 내어 연습했어도 끝까지 오면 연습한 것으로 표시합니다.
    $('#next').addEventListener('click', () => markDone(unit.id, phrase.id));
  }
}

async function toggleRecording(onRecorded) {
  if (isRecording()) {
    stopRecording();
    return;
  }
  stopAll();
  clearFeedback();
  waitingForMic = true;
  refresh();
  show('마이크를 준비하고 있습니다. 허용할지 물으면 "허용"을 눌러 주세요.');
  try {
    const started = await startRecording((ready) => {
      if (ready) onRecorded();
      show(ready ? '녹음했습니다. 이제 들어 보세요.' : '소리가 녹음되지 않았습니다. 다시 시도해 주세요.', !ready);
      refresh();
    });
    if (!started) return; // 기다리는 동안 다른 화면으로 옮겼습니다.
    show('녹음 중입니다. 시간제한은 없으니 천천히 말씀하세요.');
  } catch (error) {
    show(micMessage(error), true);
  }
  waitingForMic = false;
  refresh();
  if (document.hidden) stopRecording();
}

/* 피드백 */

const verdicts = {
  good: '이대로 좋습니다',
  okay: '뜻은 통합니다',
  revise: '고치면 좋습니다',
};

// 답은 AI가 쓴 글이므로 HTML이 아닌 글자로만 넣습니다.
function add(parent, tag, text, props = {}) {
  const element = Object.assign(document.createElement(tag), props);
  element.textContent = text;
  parent.append(element);
  return element;
}

function openFeedbackBox() {
  const box = $('#feedback-box');
  box.replaceChildren();
  box.hidden = false;
  return box;
}

function clearFeedback() {
  feedbackRequest?.abort();
  feedbackRequest = null;
  const box = $('#feedback-box');
  if (box) {
    box.hidden = true;
    box.replaceChildren();
  }
}

async function getFeedback(phrase, step) {
  stopAll();
  show('');
  clearFeedback();
  if (!hasPassword()) {
    askPassword(phrase, step);
    return;
  }
  const request = new AbortController();
  feedbackRequest = request;
  add(openFeedbackBox(), 'p', '내 말을 듣고 있습니다. 몇 초 걸릴 수 있습니다.');
  $('#feedback-box').scrollIntoView({ block: 'nearest' });
  try {
    const result = await requestFeedback(getRecording(), phrase, step, request.signal);
    if (feedbackRequest !== request) return; // 그 사이 다른 화면으로 옮겼습니다.
    drawFeedback(result);
  } catch (error) {
    if (feedbackRequest !== request) return;
    const message = error instanceof FeedbackError
      ? error.message
      : '피드백을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
    if (error.code === 'password') {
      forgetPassword();
      askPassword(phrase, step, message);
    } else {
      add(openFeedbackBox(), 'p', message, { className: 'problem' });
    }
  }
  feedbackRequest = null;
  $('#feedback-box').scrollIntoView({ block: 'nearest' }); // 화면 아래에 가려지지 않게 합니다.
}

function askPassword(phrase, step, problem = '') {
  const box = openFeedbackBox();
  add(box, 'h2', '피드백을 받으려면');
  add(box, 'p', '녹음이 Google AI로 전송됩니다. 실제 환자 정보는 말하지 마세요.');
  if (problem) add(box, 'p', problem, { className: 'problem' });
  const form = add(box, 'form', '');
  add(form, 'label', '서버를 만들 때 정한 개인 암호', { htmlFor: 'password' });
  const input = add(form, 'input', '', {
    id: 'password', type: 'password', required: true, autocomplete: 'current-password',
  });
  add(form, 'button', '저장하고 피드백 받기', { type: 'submit' });
  form.onsubmit = (event) => {
    event.preventDefault();
    savePassword(input.value.trim());
    getFeedback(phrase, step);
  };
  input.focus();
}

function drawFeedback(result) {
  const box = openFeedbackBox();
  if (result.verdict === 'unheard') {
    add(box, 'p', '말소리를 알아듣지 못했습니다. 조용한 곳에서 조금 더 크게 다시 녹음해 주세요.', { className: 'problem' });
    return;
  }
  add(box, 'h2', verdicts[result.verdict]);
  add(box, 'p', result.comment);
  const list = add(box, 'dl', '');
  add(list, 'dt', 'AI가 들은 내 말');
  add(list, 'dd', result.heard, { lang: 'en' });
  if (result.suggestion) {
    add(list, 'dt', '이렇게 말해 보세요');
    const item = add(list, 'dd', '');
    add(item, 'span', result.suggestion, { lang: 'en' });
    const button = add(item, 'button', '듣기', { type: 'button' });
    button.dataset.needs = 'voice';
    button.onclick = () => play(button, [['추천 표현을 재생합니다.', say(result.suggestion)]], show);
  }
  if (result.unclear.length) {
    add(list, 'dt', '잘 안 들린 단어');
    add(list, 'dd', result.unclear.join(', '), { lang: 'en' });
  }
  if (result.clinicalNote) {
    add(list, 'dt', '확인 필요');
    add(list, 'dd', result.clinicalNote);
  }
  add(box, 'small', 'AI 피드백은 틀릴 수 있습니다.');
  refresh();
}

/* 화면 이동 */

function render() {
  stopAll();
  clearFeedback();
  discardRecording();
  waitingForMic = false;

  const [unitId, number, stepNumber = '1'] = location.hash.slice(2).split('/');
  const unit = Object.hasOwn(units, unitId) ? units[unitId] : null;
  const index = Number(number) - 1;
  const step = Number(stepNumber);

  if (unit?.phrases[index] && steps[step - 1]) renderPractice(unit, index, step);
  else if (unit) renderUnit(unit);
  else renderHome();
  refresh();

  // 처음 열 때는 그대로 두고, 화면을 옮기면 새 제목부터 읽게 합니다.
  if (previousPlace) {
    window.scrollTo(0, 0);
    $('h1').focus({ preventScroll: true });
  }
  previousPlace = location.hash || '#/';
}

// 연습 안에서 옮긴 기록은 남기지 않아, 뒤로 가기를 누르면 바로 이전 목록으로 갑니다.
view.addEventListener('click', (event) => {
  const link = event.target.closest('a[data-replace]');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  location.replace(link.getAttribute('href'));
});

window.addEventListener('hashchange', render);

// 다른 앱으로 넘어가면 녹음과 재생을 멈춥니다.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  stopRecording();
  stopAll();
});

function setNotice(message) {
  notice.textContent = message;
  notice.hidden = !message;
}
const recordNotice = canRecord() ? '' : '이 브라우저에서는 녹음할 수 없습니다. Chrome에서 https 주소로 열어 주세요.';
setNotice(recordNotice);

render();
watchVoices(() => {
  fillVoices();
  refresh();
  setNotice(recordNotice);
});
setTimeout(() => {
  if (!getVoices().length) setNotice(`${NO_VOICE} ${recordNotice}`.trim());
}, 4000);
