// 녹음은 메모리에만 둡니다. 전송은 '피드백 받기'를 누를 때 feedback.js가 합니다.
let recorder = null;
let recording = null;
let recordingUrl = null;
let player = null;
let finishPlaying = null;
let session = 0; // 화면을 옮기면 바뀌어, 이전 화면의 녹음을 무효로 만듭니다.

export const canRecord = () =>
  Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

export const isRecording = () => recorder?.state === 'recording';
export const hasRecording = () => recording !== null;
export const getRecording = () => recording;

// 녹음을 시작하면 true, 그 사이 화면을 옮겼으면 false를 돌려줍니다.
// onStop(true)는 새 녹음이 준비됐다는 뜻입니다.
export async function startRecording(onStop) {
  const mine = ++session;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    .catch((error) => {
      if (mine === session) throw error;
      return null;
    });
  if (!stream) return false;
  const release = () => stream.getTracks().forEach((track) => track.stop());
  if (mine !== session) {
    release();
    return false;
  }
  const chunks = [];
  try {
    const current = new MediaRecorder(stream);
    current.ondataavailable = (event) => event.data.size && chunks.push(event.data);
    current.onstop = () => {
      release();
      if (mine !== session) return;
      if (chunks.length) {
        if (recordingUrl) URL.revokeObjectURL(recordingUrl);
        recording = new Blob(chunks, { type: current.mimeType });
        recordingUrl = URL.createObjectURL(recording);
      }
      onStop(chunks.length > 0);
    };
    current.start();
    recorder = current;
  } catch (error) {
    release();
    throw error;
  }
  return true;
}

export function stopRecording() {
  if (isRecording()) recorder.stop();
}

export function discardRecording() {
  session += 1;
  stopPlaying();
  stopRecording();
  if (recordingUrl) URL.revokeObjectURL(recordingUrl);
  recording = null;
  recordingUrl = null;
}

export function stopPlaying() {
  player?.pause();
  finishPlaying?.();
}

export function playRecording() {
  stopPlaying();
  return new Promise((resolve, reject) => {
    player = new Audio(recordingUrl);
    finishPlaying = resolve;
    player.onended = resolve;
    player.onerror = () => reject(new Error('playback'));
    player.play().catch(reject);
  });
}
