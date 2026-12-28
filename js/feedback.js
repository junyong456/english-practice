// 녹음을 중간 서버로 보내 피드백을 받습니다.
import { FEEDBACK_URL } from './config.js';

const PASSWORD_KEY = 'clinic-english-password';
const SAMPLE_RATE = 16000;
const MAX_SECONDS = 60;
const TIMEOUT_MS = 40000;

const MESSAGES = {
  password: '개인 암호가 맞지 않습니다. 다시 입력해 주세요.',
  limit: '오늘 받을 수 있는 피드백을 모두 썼습니다. 내일 다시 이용해 주세요.',
  'too-long': '녹음이 너무 깁니다. 60초 안으로 다시 녹음해 주세요.',
  setup: '중간 서버 설정이 끝나지 않았습니다. 서버 주소를 브라우저에서 열어 빠진 설정을 확인해 주세요.',
  silent: '녹음에서 소리를 찾지 못했습니다. 조금 더 크게 다시 녹음해 주세요.',
  offline: '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.',
  timeout: '답이 너무 늦어 멈췄습니다. 잠시 뒤 다시 시도해 주세요.',
  ai: 'AI가 피드백을 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
};

export class FeedbackError extends Error {
  constructor(code) {
    super(MESSAGES[code] ?? MESSAGES.ai);
    this.code = code;
  }
}

export const feedbackEnabled = FEEDBACK_URL !== '';

// 저장이 막힌 브라우저에서는 화면을 닫을 때까지만 기억합니다.
let password = '';
try {
  password = localStorage.getItem(PASSWORD_KEY) ?? '';
} catch { /* 저장이 막혀 있음 */ }

export const hasPassword = () => password !== '';

export function savePassword(value) {
  password = value;
  try {
    localStorage.setItem(PASSWORD_KEY, value);
  } catch { /* 저장이 막혀 있음 */ }
}

export function forgetPassword() {
  password = '';
  try {
    localStorage.removeItem(PASSWORD_KEY);
  } catch { /* 저장이 막혀 있음 */ }
}

// 어느 휴대폰에서 녹음하든 같은 형식(16kHz 모노 WAV)으로 바꿉니다.
async function toWav(recording) {
  const audio = await new OfflineAudioContext(1, 1, SAMPLE_RATE)
    .decodeAudioData(await recording.arrayBuffer());
  if (audio.duration > MAX_SECONDS) throw new FeedbackError('too-long');

  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const view = new DataView(new ArrayBuffer(44 + audio.length * 2));
  const text = (offset, value) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + audio.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // 모노
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, audio.length * 2, true);

  let peak = 0;
  for (let i = 0; i < audio.length; i += 1) {
    const mixed = channels.reduce((sum, channel) => sum + channel[i], 0) / channels.length;
    const sample = Math.max(-1, Math.min(1, mixed));
    peak = Math.max(peak, Math.abs(sample));
    view.setInt16(44 + i * 2, sample * 0x7fff, true);
  }
  if (peak < 0.01) throw new FeedbackError('silent');
  return new Blob([view], { type: 'audio/wav' });
}

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

export async function requestFeedback(recording, phrase, step, signal) {
  const audio = await toBase64(await toWav(recording));
  signal.throwIfAborted();
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let response;
  let body;
  try {
    response = await fetch(FEEDBACK_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-app-password': encodeURIComponent(password) },
      body: JSON.stringify({
        audio, step, patient: phrase.patient, example: phrase.en, meaning: phrase.ko,
      }),
      signal: AbortSignal.any([signal, timeout]),
    });
    body = await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
    if (timeout.aborted) throw new FeedbackError('timeout');
    throw new FeedbackError(response ? 'ai' : 'offline');
  }
  if (!response.ok) throw new FeedbackError(body?.error);
  return body;
}
