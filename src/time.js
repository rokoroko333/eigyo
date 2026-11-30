// 営業時間の文字列 "10:00-18:00" / "17:00〜26:00" / "18:00-翌2:00" を分に変換する

const RANGE_RE = /^\s*(\d{1,2}):(\d{2})\s*[-~〜～–—]\s*(翌)?\s*(\d{1,2}):(\d{2})\s*$/;

export function parsePeriod(input) {
  if (input && typeof input === 'object') {
    return parsePeriod(`${input.start}-${input.end}`);
  }
  const m = RANGE_RE.exec(String(input));
  if (!m) {
    throw new TypeError(`営業時間は "10:00-18:00" の形式で指定してください: ${input}`);
  }
  const [, sh, sm, next, eh, em] = m;
  const start = +sh * 60 + +sm;
  let end = +eh * 60 + +em;
  if (next) end += 1440;
  if (+sm > 59 || +em > 59 || start >= 1440) {
    throw new RangeError(`開始時刻が正しくありません: ${input}`);
  }
  if (end <= start) {
    throw new RangeError(
      `終了時刻は開始時刻より後にしてください（深夜営業は "18:00-26:00" または "18:00-翌2:00"）: ${input}`,
    );
  }
  if (end > 2880 || end - start > 1440) throw new RangeError(`営業時間が長すぎます（24時間まで）: ${input}`);
  return { start, end };
}

/** "10:00-18:00" | ["10:00-14:00", "17:00-22:00"] | null を正規化 */
export function parsePeriods(value) {
  if (value == null || value === false || value === 'closed') return [];
  const list = Array.isArray(value) ? value : [value];
  const periods = list.map(parsePeriod).sort((a, b) => a.start - b.start);
  for (let i = 1; i < periods.length; i++) {
    if (periods[i].start < periods[i - 1].end) {
      throw new RangeError(`営業時間が重なっています: ${JSON.stringify(value)}`);
    }
  }
  return periods;
}

const pad = (n) => String(n).padStart(2, '0');

/**
 * 分を時刻文字列に。
 * style: "next"（翌2:00）| "extended"（26:00）| "clock"（02:00、JSON-LD 用）
 */
export function formatMinutes(min, style = 'next') {
  if (style === 'clock') {
    const m = min % 1440;
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  }
  // 表示用は日本のサイトで一般的な "9:00" 形式（時は0埋めしない）
  if (style === 'extended' || min < 1440) return `${Math.floor(min / 60)}:${pad(min % 60)}`;
  const m = min - 1440;
  return `翌${Math.floor(m / 60)}:${pad(m % 60)}`;
}
