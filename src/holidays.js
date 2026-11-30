// 日本の祝日（「国民の祝日に関する法律」に基づく）。
// 対応範囲は 2020〜2099 年。春分・秋分の日は天文計算による近似式で求めた予測値で、
// 正式には前年2月の官報で確定します。将来の法改正は反映されません。

import { formatDate, weekdayOf, addDays, parseDate } from './date.js';

export const SUPPORTED_YEARS = Object.freeze({ min: 2020, max: 2099 });

const cache = new Map();

function nthMonday(year, month, n) {
  const first = weekdayOf(formatDate(year, month, 1));
  return 1 + ((8 - first) % 7) + (n - 1) * 7;
}

function equinoxDay(year, base) {
  const d = year - 1980;
  return Math.floor(base + 0.242194 * d - Math.floor(d / 4));
}

function buildYear(year) {
  /** @type {Map<string, string>} */
  const map = new Map();
  const add = (m, d, name) => map.set(formatDate(year, m, d), name);

  add(1, 1, '元日');
  add(1, nthMonday(year, 1, 2), '成人の日');
  add(2, 11, '建国記念の日');
  add(2, 23, '天皇誕生日');
  add(3, equinoxDay(year, 20.8431), '春分の日');
  add(4, 29, '昭和の日');
  add(5, 3, '憲法記念日');
  add(5, 4, 'みどりの日');
  add(5, 5, 'こどもの日');

  // 東京オリンピック・パラリンピック特措法による 2020・2021 年の移動
  if (year === 2020) {
    add(7, 23, '海の日');
    add(7, 24, 'スポーツの日');
    add(8, 10, '山の日');
  } else if (year === 2021) {
    add(7, 22, '海の日');
    add(7, 23, 'スポーツの日');
    add(8, 8, '山の日');
  } else {
    add(7, nthMonday(year, 7, 3), '海の日');
    add(8, 11, '山の日');
    add(10, nthMonday(year, 10, 2), 'スポーツの日');
  }

  add(9, nthMonday(year, 9, 3), '敬老の日');
  add(9, equinoxDay(year, 23.2488), '秋分の日');
  add(11, 3, '文化の日');
  add(11, 23, '勤労感謝の日');

  const national = [...map.keys()].sort();

  // 国民の休日：前日と翌日が祝日に挟まれた平日
  for (const date of national) {
    const next = addDays(date, 1);
    const after = addDays(date, 2);
    if (!map.has(next) && map.has(after) && weekdayOf(next) !== 0) {
      map.set(next, '国民の休日');
    }
  }

  // 振替休日：祝日が日曜なら、その後の最初の「祝日でない日」が休日
  for (const date of national) {
    if (weekdayOf(date) !== 0) continue;
    let d = addDays(date, 1);
    while (map.has(d)) d = addDays(d, 1);
    if (parseDate(d).year === year) map.set(d, '振替休日');
  }

  return new Map([...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
}

function assertYear(year) {
  if (!Number.isInteger(year) || year < SUPPORTED_YEARS.min || year > SUPPORTED_YEARS.max) {
    throw new RangeError(
      `祝日の計算は ${SUPPORTED_YEARS.min}〜${SUPPORTED_YEARS.max} 年に対応しています: ${year}`,
    );
  }
}

/** その年の祝日一覧（日付順）: [{ date, name }] */
export function getHolidays(year) {
  assertYear(year);
  if (!cache.has(year)) cache.set(year, buildYear(year));
  return [...cache.get(year)].map(([date, name]) => ({ date, name }));
}

/** 祝日名を返す。祝日でなければ null */
export function getHolidayName(date) {
  const { year } = parseDate(date);
  assertYear(year);
  if (!cache.has(year)) cache.set(year, buildYear(year));
  return cache.get(year).get(date) ?? null;
}

export function isHoliday(date) {
  return getHolidayName(date) !== null;
}
