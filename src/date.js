// 日付ユーティリティ。日付は "YYYY-MM-DD" 文字列で扱い、内部計算は UTC で行う
// （実行環境のタイムゾーンに左右されないようにするため）。

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86400000;

export const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const WEEKDAY_JA = ['日', '月', '火', '水', '木', '金', '土'];
export const WEEKDAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function parseDate(str) {
  const m = DATE_RE.exec(String(str));
  if (!m) throw new TypeError(`日付は "YYYY-MM-DD" 形式で指定してください: ${str}`);
  const y = +m[1], mo = +m[2], d = +m[3];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw new RangeError(`存在しない日付です: ${str}`);
  }
  return { year: y, month: mo, day: d };
}

const pad = (n, w = 2) => String(n).padStart(w, '0');

export function formatDate(y, m, d) {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

function toMs(str) {
  const { year, month, day } = parseDate(str);
  return Date.UTC(year, month - 1, day);
}

function fromMs(ms) {
  const dt = new Date(ms);
  return formatDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(str, n) {
  return fromMs(toMs(str) + n * DAY_MS);
}

/** 0 = 日曜 … 6 = 土曜 */
export function weekdayOf(str) {
  return new Date(toMs(str)).getUTCDay();
}

/** その月の何回目の曜日か（1〜5） */
export function nthOfMonth(str) {
  return Math.ceil(parseDate(str).day / 7);
}

/** その曜日が月の最後の出現かどうか */
export function isLastOfMonth(str) {
  return parseDate(addDays(str, 7)).month !== parseDate(str).month;
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

const formatters = new Map();

function formatterFor(timeZone) {
  let fmt = formatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    formatters.set(timeZone, fmt);
  }
  return fmt;
}

/** タイムゾーン名が正しいか確かめる。正しくなければ RangeError */
export function assertTimeZone(timeZone) {
  try {
    formatterFor(timeZone);
  } catch {
    throw new RangeError(`timeZone が正しくありません（例: "Asia/Tokyo"）: ${timeZone}`);
  }
}

/**
 * 日時を、指定タイムゾーンでの日付と 0時からの分数に変換する。
 * at: Date かエポックミリ秒（省略時は現在時刻）。文字列は解釈が実行環境に左右されるため受け付けない
 */
export function zonedParts(at, timeZone) {
  if (at != null && !(at instanceof Date) && typeof at !== 'number') {
    throw new TypeError(
      `日時は Date かエポックミリ秒で指定してください（文字列は不可。例: new Date('2026-12-01T10:30:00+09:00')）: ${at}`,
    );
  }
  const date = at instanceof Date ? at : new Date(at ?? Date.now());
  if (Number.isNaN(date.getTime())) throw new TypeError(`無効な日時です: ${at}`);
  const p = Object.fromEntries(formatterFor(timeZone).formatToParts(date).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    minutes: (+p.hour % 24) * 60 + +p.minute,
  };
}

/** "12月1日(火)" 形式 */
export function formatDateJa(str) {
  const { month, day } = parseDate(str);
  return `${month}月${day}日(${WEEKDAY_JA[weekdayOf(str)]})`;
}
