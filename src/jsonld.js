// schema.org LocalBusiness の構造化データ（JSON-LD）を生成する
import { WEEKDAY_KEYS, WEEKDAY_EN, zonedParts } from './date.js';
import { formatMinutes } from './time.js';
import { getSchedules } from './business.js';

function hm(min, isEnd) {
  if (isEnd && min === 1440) return '23:59';
  return formatMinutes(min, 'clock');
}

function spec(period) {
  return { opens: hm(period.start, false), closes: hm(period.end, true) };
}

const key = (periods) => periods.map((p) => `${p.start}-${p.end}`).join(',');

/** 曜日ごとの営業時間を、同じ時間帯の曜日でまとめる */
function weeklySpecs(biz) {
  const groups = new Map();
  WEEKDAY_KEYS.forEach((k, i) => {
    const everyWeekClosed = biz.closedDays.some((r) => r.weekday === i && r.nth === null);
    if (everyWeekClosed) return;
    for (const p of biz.weekly[k]) {
      const g = `${p.start}-${p.end}`;
      if (!groups.has(g)) groups.set(g, { period: p, days: [] });
      groups.get(g).days.push(WEEKDAY_EN[i]);
    }
  });
  return [...groups.values()].map(({ period, days }) => ({
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: days,
    ...spec(period),
  }));
}

function cleanAddress(a) {
  if (!a) return undefined;
  if (typeof a === 'string') return a;
  return prune({
    '@type': 'PostalAddress',
    postalCode: a.postalCode,
    addressRegion: a.region,
    addressLocality: a.locality,
    streetAddress: a.street,
    addressCountry: a.country ?? 'JP',
  });
}

function prune(obj) {
  for (const k of Object.keys(obj)) {
    if (obj[k] === undefined || obj[k] === null || (Array.isArray(obj[k]) && !obj[k].length)) delete obj[k];
  }
  return obj;
}

/**
 * @param {import('../index').Business} biz
 * @param {import('../index').JsonLdOptions} [options]
 */
export function toJsonLd(biz, options = {}) {
  const {
    type = 'LocalBusiness', from, days = 60, at, extra = {},
  } = options;
  const start = from ?? zonedParts(at ?? new Date(), biz.timeZone).date;

  // 祝日・定休日の第n週・臨時営業など、毎週の営業時間と違う日を special に出す
  const special = [];
  for (const day of getSchedules(biz, start, days)) {
    const idx = WEEKDAY_KEYS.indexOf(day.weekday);
    const everyWeekClosed = biz.closedDays.some((r) => r.weekday === idx && r.nth === null);
    const usual = everyWeekClosed ? [] : biz.weekly[day.weekday];
    if (key(usual) === key(day.periods)) continue;
    const range = { validFrom: day.date, validThrough: day.date };
    if (!day.periods.length) {
      special.push({ '@type': 'OpeningHoursSpecification', opens: '00:00', closes: '00:00', ...range });
    } else {
      for (const p of day.periods) {
        special.push({ '@type': 'OpeningHoursSpecification', ...spec(p), ...range });
      }
    }
  }

  return prune({
    '@context': 'https://schema.org',
    '@type': type,
    name: options.name ?? biz.name,
    url: options.url,
    telephone: options.telephone,
    image: options.image,
    priceRange: options.priceRange,
    address: cleanAddress(options.address),
    geo: options.geo
      ? { '@type': 'GeoCoordinates', latitude: options.geo.latitude, longitude: options.geo.longitude }
      : undefined,
    openingHoursSpecification: weeklySpecs(biz),
    specialOpeningHoursSpecification: special,
    ...extra,
  });
}

/** <script type="application/ld+json"> タグとして出力（HTML に埋め込んでも安全なようにエスケープ） */
export function toJsonLdScript(biz, options = {}) {
  const json = JSON.stringify(toJsonLd(biz, options), null, options.pretty ? 2 : 0)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `<script type="application/ld+json">${json}</script>`;
}
