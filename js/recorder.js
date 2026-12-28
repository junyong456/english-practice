// 녹음은 메모리에만 두며, 저장하거나 전송하지 않습니다.
let recorder = null;
let recordingUrl = null;
let player = null;
let finishPlaying = null;

export const canRecord = () =>
  Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

export const isRecording = () => recorder?.state === 'recording';

// onStop(true)는 새 녹음이 준비됐다는 뜻입니다.
export async function startRecording(onStop) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  const chunks = [];
  try {
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
    recorder.onstop = () => {
      release();
      if (chunks.length) {
        if (recordingUrl) URL.revokeObjectURL(recordingUrl);
        recordingUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
      }
      onStop(chunks.length > 0);
    };
    recorder.start();
  } catch (error) {
    release();
    throw error;
  }
}

export function stopRecording() {
  if (isRecording()) recorder.stop();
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
