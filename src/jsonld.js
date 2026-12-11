// schema.org LocalBusiness の構造化データ（JSON-LD）を生成する
import { WEEKDAY_KEYS, WEEKDAY_EN, zonedParts, addDays } from './date.js';
import { formatMinutes } from './time.js';
import { getSchedules, rulesFor } from './business.js';

function hm(min, isEnd) {
  if (isEnd && min === 1440) return '23:59';
  return formatMinutes(min, 'clock');
}

function spec(period) {
  return { opens: hm(period.start, false), closes: hm(period.end, true) };
}

const key = (periods) => periods.map((p) => `${p.start}-${p.end}`).join(',');

/** 曜日ごとの営業時間を、同じ時間帯の曜日でまとめる */
function weeklySpecs({ weekly, closedDays }) {
  const groups = new Map();
  WEEKDAY_KEYS.forEach((k, i) => {
    const everyWeekClosed = closedDays.some((r) => r.weekday === i && r.nth === null);
    if (everyWeekClosed) return;
    for (const p of weekly[k]) {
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
    const v = obj[k];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) delete obj[k];
  }
  return obj;
}

const SPECIAL_PROPS = ['openingHoursSpecification', 'specialOpeningHoursSpecification'];

/**
 * @param {import('../index').Business} biz
 * @param {import('../index').JsonLdOptions} [options]
 */
export function toJsonLd(biz, options = {}) {
  const {
    type = 'LocalBusiness', from, days = 60, at, extra = {},
    specialHoursProperty = 'openingHoursSpecification',
  } = options;
  if (!SPECIAL_PROPS.includes(specialHoursProperty)) {
    throw new TypeError(`specialHoursProperty は ${SPECIAL_PROPS.join(' / ')} のいずれかです`);
  }
  const start = from ?? zonedParts(at ?? new Date(), biz.timeZone).date;
  // 毎週の営業時間は、出し始める日に有効なもの（季節営業中ならその季節の時間）
  const regular = rulesFor(biz, start);

  // 祝日・第n曜日の定休日・臨時営業など、毎週の営業時間と違う日。
  // 同じ時間の日が続くときは1つの期間にまとめる（例: 年末年始 12/29〜1/3）
  const runs = [];
  for (const day of getSchedules(biz, start, days)) {
    const idx = WEEKDAY_KEYS.indexOf(day.weekday);
    const everyWeekClosed = regular.closedDays.some((r) => r.weekday === idx && r.nth === null);
    const usual = everyWeekClosed ? [] : regular.weekly[day.weekday];
    if (key(usual) === key(day.periods)) continue;
    const last = runs[runs.length - 1];
    if (last && last.key === key(day.periods) && addDays(last.to, 1) === day.date) {
      last.to = day.date;
    } else {
      runs.push({ key: key(day.periods), periods: day.periods, from: day.date, to: day.date });
    }
  }
  const special = runs.flatMap((r) => {
    const range = { validFrom: r.from, validThrough: r.to };
    if (!r.periods.length) return [{ '@type': 'OpeningHoursSpecification', opens: '00:00', closes: '00:00', ...range }];
    return r.periods.map((p) => ({ '@type': 'OpeningHoursSpecification', ...spec(p), ...range }));
  });

  const name = options.name ?? biz.name;
  if (!name || !options.address) {
    console.warn('[eigyo] Google の LocalBusiness では name と address が必須です（toJsonLd の options で指定してください）');
  }

  // Google のガイドラインでは、特別営業日も openingHoursSpecification に validFrom / validThrough 付きで入れる
  const weekly = weeklySpecs(regular);
  const asOpening = specialHoursProperty === 'openingHoursSpecification';

  return prune({
    '@context': 'https://schema.org',
    '@type': type,
    '@id': options.id,
    name,
    description: options.description,
    url: options.url,
    telephone: options.telephone,
    email: options.email,
    image: options.image,
    logo: options.logo,
    priceRange: options.priceRange,
    address: cleanAddress(options.address),
    geo: options.geo
      ? { '@type': 'GeoCoordinates', latitude: options.geo.latitude, longitude: options.geo.longitude }
      : undefined,
    sameAs: options.sameAs,
    openingHoursSpecification: asOpening ? [...weekly, ...special] : weekly,
    specialOpeningHoursSpecification: asOpening ? undefined : special,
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
