// 마지막 위치와 연습한 표현만 이 휴대폰에 저장합니다.
const KEY = 'clinic-english-progress';

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return {
      last: typeof saved?.last?.phrase === 'string' ? saved.last : null,
      done: Array.isArray(saved?.done) ? saved.done : [],
    };
  } catch {
    return { last: null, done: [] };
  }
}

const progress = load();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // 저장이 막혀 있어도 연습은 계속할 수 있습니다.
  }
}

export const getLast = () => progress.last;
export const isDone = (unit, phrase) => progress.done.includes(`${unit}/${phrase}`);

export function setLast(unit, phrase, step) {
  progress.last = { unit, phrase, step };
  save();
}

export function markDone(unit, phrase) {
  if (isDone(unit, phrase)) return;
  progress.done.push(`${unit}/${phrase}`);
  save();
}
