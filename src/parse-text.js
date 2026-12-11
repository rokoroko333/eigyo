// お店のサイトや Google ビジネス プロフィールに書かれている営業時間の文章
// （例: "平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休"）を、
// defineBusiness() にそのまま渡せる設定オブジェクトに変換する。
//
// しくみ:
//   1. 全角英数字などを正規化する（元の文字列での位置は覚えておく）
//   2. 「時刻」「曜日」「定休日」「区切り」などのトークンに分ける（各位置で最長一致）
//   3. トークンを左から読み、「曜日のまとまり＋営業時間」「曜日のまとまり＋定休」などの文にまとめる
//   4. 文を組み合わせて設定を作る（曜日指定のない営業時間は、定休日以外のすべての曜日に使う）
//   5. 使わなかったトークンは unparsed に元の文字列のまま返す（黙って捨てない）

const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const OUTPUT_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_OF = { 日: 'sun', 月: 'mon', 火: 'tue', 水: 'wed', 木: 'thu', 金: 'fri', 土: 'sat' };
const ORDINAL = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th', last: 'last' };
const KANJI_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5 };

// ---------------------------------------------------------------------------
// 1. 正規化
// ---------------------------------------------------------------------------

/**
 * NFKC で正規化する（全角数字・全角コロン・全角スペース・全角括弧・半角カナなど）。
 * 正規化後の各文字が元の文字列のどこから来たかを map / mapEnd に残す。
 */
function normalize(text) {
  let s = '';
  const map = [];
  const mapEnd = [];
  let i = 0;
  while (i < text.length) {
    let len = text.codePointAt(i) > 0xffff ? 2 : 1;
    // 半角カナの濁点・半濁点や結合文字は前の文字とまとめて正規化する（ｶﾞ → ガ）
    while (i + len < text.length && /[ﾞﾟ゙゚]/.test(text[i + len])) len++;
    const chunk = text.slice(i, i + len).normalize('NFKC');
    for (let k = 0; k < chunk.length; k++) {
      map.push(i);
      mapEnd.push(i + len);
    }
    s += chunk;
    i += len;
  }
  return { s, map, mapEnd };
}

// ---------------------------------------------------------------------------
// 2. トークン化
// ---------------------------------------------------------------------------

/** 時刻: "9:00" "9時" "9時半" "10時30分" "午後6時" "翌2:00" "翌朝2時" "深夜2時" "PM6:00" */
const TIME_RE = /(翌朝|翌日の?|翌)?(午前|午後|深夜|夜|朝|[AaPp]\.?[Mm]\.?)?(\d{1,2})(?::(\d{2})(?!\d)|時(?!間)(?:(半)|(\d{1,2})分)?)/y;

function buildTime(m) {
  const [, next, mer, hh, mm, han, fun] = m;
  let h = +hh;
  const min = mm !== undefined ? +mm : han ? 30 : fun !== undefined ? +fun : 0;
  const t = {
    next: Boolean(next), explicit: Boolean(next), pm: false,
    form: mm !== undefined ? 'colon' : 'ji', valid: min <= 59,
  };
  const meridiem = mer ? mer.replace(/\./g, '').toUpperCase() : '';
  if (meridiem === '午後' || meridiem === 'PM' || meridiem === '夜') {
    t.explicit = true;
    if (h < 12) { h += 12; t.pm = true; } else if (h === 12 && meridiem === '夜') h = 24;
  } else if (meridiem === '午前' || meridiem === 'AM' || meridiem === '朝') {
    t.explicit = true;
  } else if (meridiem === '深夜') {
    t.explicit = true;
    if (h < 12) t.next = true;
  }
  if (h >= 13) t.explicit = true;
  if (h > 48) t.valid = false;
  t.value = h * 60 + min;
  return { time: t };
}

const isLatin = (c) => c !== undefined && /[A-Za-z]/.test(c);

/**
 * トークンの定義。各位置で最も長く一致したものを使う（同じ長さなら先に書いたもの）。
 * weak: 単独では意味を持たない語（「は」「です」「営業時間」など）。
 *       隣に意味のあるトークンがあるときだけ「理解した」扱いにする。
 * short: 1文字の曜日など。知らない語にくっついているとき（"月極" "料金"）は曜日とみなさない。
 */
const MATCHERS = [
  // 区切り
  { type: 'sep', level: 'line', re: /[\n\r\u2028\u2029。/|【[■□◆◇●○◎★☆▼▽▲△▶►※•◼◻♦]/y },
  { type: 'sep', level: 'soft', re: /[、,・:;()】\]「」『』〈〉《》〔〕<>{}!?&.'"*=→+]/y },
  { type: 'sep', level: 'space', re: /[ \t]+/y },
  // 時刻・範囲
  { type: 'time', re: TIME_RE, build: buildTime, guard: (s, p) => !(isLatin(s[p]) && isLatin(s[p - 1])) },
  { type: 'time', re: /正午/y, build: () => ({ time: { value: 720, next: false, explicit: true, pm: false, form: 'ji', valid: true } }) },
  { type: 'dash', re: /[-~〜–—―−‐‑⁓]|から|より/y, build: (m) => ({ kara: m[0] === 'から' || m[0] === 'より' }) },
  {
    // 長音記号「ー」は時刻と時刻の間にあるときだけ範囲の記号とみなす
    type: 'dash', re: /ー/y, build: () => ({ kara: false }),
    guard: (s, p) => {
      let a = p - 1;
      while (a >= 0 && s[a] === ' ') a--;
      let b = p + 1;
      while (b < s.length && s[b] === ' ') b++;
      return a >= 0 && /[\d時分半]/.test(s[a]) && b < s.length && /[\d翌午深夜朝]/.test(s[b]);
    },
  },
  { type: 'until', re: /まで|迄/y, weak: true },
  { type: 'allday', re: /24時間営業|24時間|24[Hh]営業/y },
  { type: 'minBefore', re: /(\d{1,3})分前/y, build: (m) => ({ minutes: +m[1] }) },
  { type: 'minBefore', re: /(\d{1,2})時間前/y, build: (m) => ({ minutes: +m[1] * 60 }) },
  // ラストオーダー・最終受付
  {
    type: 'lo', re: /(?:L\.?O\.?|ラストオーダー|ラストオーダ|オーダーストップ|O\.S\.)(?![A-Za-z])/iy,
    guard: (s, p) => !isLatin(s[p - 1]),
  },
  { type: 'rec', re: /最終受付時間|最終受付|最終受け付け|受付終了|最終入店|最終入場|受付/y },
  // ラベル
  { type: 'label', weak: true, re: /営業時間|受付時間|診療時間|診察時間|開館時間|開店時間|開院時間|営業日|診療日|電話受付|営業案内|営業|時間/y },
  {
    type: 'meal', weak: true,
    re: /ランチタイム|ランチ|ディナータイム|ディナー|モーニング|カフェタイム|カフェ|バータイム|昼の部|夜の部|午前の部|午後の部|第[1-3一二三]部|昼|夜|午前|午後|朝|フード|ドリンク/y,
    short: (m) => m[0].length === 1,
  },
  { type: 'break', re: /休憩時間|昼休憩|休憩|中休み|昼休み/y },
  // 曜日
  { type: 'day', re: /([月火水木金土日])(曜日|曜)?/y, build: (m) => ({ day: DAY_OF[m[1]] }), short: (m) => !m[2] },
  { type: 'weekdays', re: /平日/y, build: () => ({ days: ['mon', 'tue', 'wed', 'thu', 'fri'] }) },
  { type: 'weekdays', re: /週末/y, build: () => ({ days: ['sat', 'sun'] }) },
  { type: 'alldays', re: /毎日|全日|連日|年中/y },
  { type: 'holiday', re: /祝祭日|祝休日|祝日|祭日|祝/y, short: (m) => m[0] === '祝' },
  { type: 'nth', re: /第([1-5一二三四五])(?![\d部])/y, build: (m) => ({ nth: KANJI_NUM[m[1]] ?? +m[1] }) },
  // 第6火曜 のようなありえない回数。曜日ごと読み飛ばす（毎週と誤解しないため）
  { type: 'nth', re: /第(\d+)(?!部)/y, build: () => ({ nth: 'bad' }) },
  { type: 'nth', re: /最終|最後の/y, build: () => ({ nth: 'last' }) },
  { type: 'mday', re: /(\d{1,2})日(?!間)/y, build: (m) => ({ mday: +m[1] }) },
  { type: 'mday', re: /毎月末日|毎月末|月末日|月末|末日|月の最終日|最終日/y, build: () => ({ mday: 'last' }) },
  { type: 'date', re: /(\d{1,2})月(\d{1,2})日/y },
  { type: 'date', re: /(\d{1,2})\/(\d{1,2})(?![\d:])/y },
  { type: 'month', re: /\d{1,2}月(?!曜)/y },
  { type: 'number', re: /\d+/y, build: (m) => ({ num: +m[0] }) },
  { type: 'number', re: /[一二三四五]/y, build: (m) => ({ num: KANJI_NUM[m[0]] }), short: () => true },
  // 定休日など
  { type: 'closed', re: /定休日|定休|休業日|休診日|休館日|店休日|閉店日|休業|休診|休館|お休み|休み|休日|休/y, short: (m) => m[0] === '休' },
  { type: 'except', re: /を除く|を除き|を除いて|除く|除き|以外/y, weak: true },
  { type: 'only', re: /のみ|だけ/y, weak: true },
  { type: 'every', re: /毎週|毎月|毎/y, weak: true, short: (m) => m[0] === '毎' },
  { type: 'biweekly', re: /隔週/y },
  { type: 'yearRound', re: /年中無休|365日営業|365日無休|年中営業|無休営業/y },
  { type: 'noClosed', re: /定休日なし|定休日無し|定休日はありません|定休日はございません|休業日なし|休みなし|無休/y },
  { type: 'irregular', re: /不定休日?|不定期休業?|不定期/y },
  { type: 'seasonal', re: /(?:年末年始|年始年末|年末|年始|お正月|正月|お盆|ゴールデンウィーク|GW|大型連休)(?:休暇|休業|休診|休館|休み)?/y },
  { type: 'seasonal', re: /(?:盆|夏季|夏期|冬季|冬期|夏|冬|春季|臨時)(?:休暇|休業|休診|休館|休み)/y },
  // 祝日の決まり（定休日が祝日のとき）
  {
    type: 'nextDay',
    re: /祝(?:祭|休)?日(?:の場合|と重なる場合|と重なった場合|に当たる場合|にあたる場合|の時|のとき|の際)?(?:は|も)?[、,]?(?:営業(?:し|して|致し|いたし)?[、,]?)?翌(?:営業|平)?日(?:に振替|に振り替え|振替)?(?:の?(?:休業|休診|休館|定休日?|休み|お休み))?(?:と|に)?(?:なります|します|致します|いたします)?/y,
  },
  {
    type: 'holidayOpen',
    re: /祝(?:祭|休)?日(?:の場合|と重なる場合|に当たる場合|にあたる場合|の時|のとき|の際)?(?:は|も)[、,]?(?:通常)?(?:営業|開店|診療|開院)(?:します|いたします|致します|しています|しております)?/y,
  },
  {
    type: 'unsupported', msg: '定休日が祝日のとき前日に振り替える決まりは自動では設定できません。special に休業日を書いてください',
    re: /祝(?:祭|休)?日(?:の場合|と重なる場合|に当たる場合|にあたる場合|の時|のとき)?(?:は|も)?[、,]?(?:営業(?:し|して)?[、,]?)?前(?:営業)?日/y,
  },
  {
    type: 'unsupported', msg: '祝日の翌日だけの休み・営業時間は自動では設定できません。special に書いてください',
    re: /祝(?:祭)?日の翌(?:営業|平)?日/y,
  },
  // 祝前日（"金・土・祝前日は26:00まで"）。曜日のまとまりの一部として読み、祝前日の部分は警告する
  { type: 'holidayEve', re: /祝前日|祝日の前日|祝日前日|休前日/y },
  // つなぎの語
  { type: 'particle', weak: true, re: /及び|および|並びに|ならびに|は|の|が|も|を|と|に|で|や/y },
  {
    type: 'filler', weak: true,
    re: /でございます|となっております|となります|になります|いたします|致します|しております|しています|します|です|ます|あり|有り|各|頃|ごろ|営業中/y,
  },
  { type: 'closeWord', weak: true, re: /閉店|閉院|終了/y },
  { type: 'openWord', weak: true, re: /開店|開院|開始|オープン/y },
];

function tokenize(s) {
  const toks = [];
  let pos = 0;
  while (pos < s.length) {
    let best = null;
    for (const m of MATCHERS) {
      if (m.guard && !m.guard(s, pos)) continue;
      m.re.lastIndex = pos;
      const r = m.re.exec(s);
      if (r && r[0].length > 0 && (!best || r[0].length > best.r[0].length)) best = { m, r };
    }
    if (best) {
      const { m, r } = best;
      toks.push({
        type: m.type, text: r[0], start: pos, end: pos + r[0].length,
        level: m.level, msg: m.msg, weak: Boolean(m.weak),
        short: m.short ? m.short(r) : false,
        ...(m.build ? m.build(r) : {}),
      });
      pos += r[0].length;
    } else {
      const len = s.codePointAt(pos) > 0xffff ? 2 : 1;
      toks.push({ type: 'unknown', text: s.slice(pos, pos + len), start: pos, end: pos + len });
      pos += len;
    }
  }
  // 知らない語にくっついている1文字の曜日などは曜日とみなさない（"月極" "料金" "土地" "お祝い"）
  const isWordUnknown = (t) => t && t.type === 'unknown' && /\p{L}/u.test(t.text);
  for (let changed = true; changed;) {
    changed = false;
    toks.forEach((t, i) => {
      if (t.short && (isWordUnknown(toks[i - 1]) || isWordUnknown(toks[i + 1]))) {
        toks[i] = { type: 'unknown', text: t.text, start: t.start, end: t.end };
        changed = true;
      }
    });
  }
  return toks;
}

// ---------------------------------------------------------------------------
// 時刻の計算・表示
// ---------------------------------------------------------------------------

const pad = (n) => String(n).padStart(2, '0');
const fmt = (min) => `${Math.floor(min / 60)}:${pad(min % 60)}`;
const fmtPeriod = (p) => `${fmt(p.start)}-${fmt(p.end)}${p.lo != null ? ` LO${fmt(p.lo)}` : ''}`;
const fmtList = (periods) => periods.map(fmtPeriod).join(',');

/** 時刻のまま（午前・午後の指定がない）なら、12時間後・24時間後の候補も考える */
function timeCandidates(t) {
  const base = t.value + (t.next ? 1440 : 0);
  const out = [base];
  if (!t.explicit && base < 720) out.push(base + 720);
  if (!t.next && base < 1440) out.push(base + 1440);
  return out;
}

/** ラストオーダーの時刻をその時間帯の中に収まるように解釈する */
function fitInPeriod(p, t) {
  return timeCandidates(t).find((c) => c > p.start && c <= p.end) ?? null;
}

const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const newPeriod = (start, end) => ({ start, end, lo: null });

// ---------------------------------------------------------------------------
// 3. 読み取り
// ---------------------------------------------------------------------------

const GROUP_TYPES = new Set(['day', 'weekdays', 'alldays', 'holiday', 'holidayEve', 'nth', 'mday', 'biweekly']);

const WEEKLY_KEY_SET = new Set(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
const JA_DAY_NAME = { sun: '日曜', mon: '月曜', tue: '火曜', wed: '水曜', thu: '木曜', fri: '金曜', sat: '土曜' };

class Reader {
  constructor(text) {
    this.text = text;
    const { s, map, mapEnd } = normalize(text);
    this.s = s;
    this.map = map;
    this.mapEnd = mapEnd;
    this.toks = tokenize(s);
    this.n = this.toks.length;
    this.warnings = [];
    this.statements = [];
    this.closedWeek = new Set();
    this.closedRules = [];
    this.holidayEvents = [];
    this.policies = [];
    this.lastOrder = null;
    this.openDays = null;
    this.yearRound = false;
    this.deferredLo = [];
    this.recWarned = false;
    // 読み取りの状態
    this.mode = 'hours'; // 'closed': 「定休日：」の後
    this.modeUsed = false;
    this.lastHours = null;
    this.cont = null; // 'soft': 直前が営業時間で、同じまとまりの続き / 'line': 改行などをはさんだ
    this.labelSeen = false; // 「ランチ」「ディナー」などのラベルを見た
  }

  warn(msg) {
    if (!this.warnings.includes(msg)) this.warnings.push(msg);
  }

  use(indices) {
    for (const i of indices) this.toks[i].used = true;
  }

  /** トークン i〜j の元の文字列 */
  orig(i, j = i) {
    const a = this.toks[i].start;
    const b = this.toks[j].end;
    return this.text.slice(this.map[a], this.mapEnd[b - 1]).trim();
  }

  isSpace(i) {
    const t = this.toks[i];
    return t && t.type === 'sep' && t.level === 'space';
  }

  skipSpace(i) {
    while (this.isSpace(i)) i++;
    return i;
  }

  /** i の時刻の後に「〜 時刻」が続くか */
  isRangeAt(i) {
    const d = this.skipSpace(i + 1);
    if (this.toks[d]?.type !== 'dash') return false;
    return this.toks[this.skipSpace(d + 1)]?.type === 'time';
  }

  isGroupStart(i) {
    const t = this.toks[i];
    if (!t) return false;
    if (GROUP_TYPES.has(t.type)) return true;
    return t.type === 'every' && GROUP_TYPES.has(this.toks[this.skipSpace(i + 1)]?.type);
  }

  setLastOrder(minutes) {
    if (this.lastOrder !== null && this.lastOrder !== minutes) {
      this.warn(`ラストオーダーの指定が複数あります。最初の ${this.lastOrder} 分前を使います`);
      return;
    }
    this.lastOrder = minutes;
  }

  run() {
    let i = 0;
    while (i < this.n) i = this.step(i);
    this.resolveDeferredLo();
  }

  step(i) {
    const t = this.toks[i];
    switch (t.type) {
      case 'sep':
        if (t.level === 'line') {
          if (this.modeUsed) this.mode = 'hours';
          if (this.cont === 'soft') this.cont = 'line';
        }
        return i + 1;
      case 'day': case 'weekdays': case 'alldays': case 'holiday': case 'holidayEve': case 'nth': case 'mday': case 'biweekly':
        return this.readGroupClause(i);
      case 'every':
        return this.isGroupStart(i) ? this.readGroupClause(i) : i + 1;
      case 'time': case 'allday':
        return this.readTimeClause(i);
      case 'dash': {
        const e = this.skipSpace(i + 1);
        if (this.toks[e]?.type === 'time' && !this.isRangeAt(e)) {
          this.warn(`"${this.orig(i, e)}" は開始時刻がないため設定できません`);
          return e + 1;
        }
        return i + 1;
      }
      case 'meal':
        this.labelSeen = true;
        return i + 1;
      case 'label':
        this.mode = 'hours';
        return i + 1;
      case 'closed':
        // 前に曜日がない「定休日」は見出し（例: "定休日：水曜日"）
        t.weak = true;
        this.mode = 'closed';
        this.modeUsed = false;
        return i + 1;
      case 'lo': case 'rec':
        return this.readStandaloneLo(i);
      case 'break':
        return this.readBreak(i);
      case 'nextDay': case 'holidayOpen':
        this.policies.push({ value: t.type === 'nextDay' ? 'next-day' : 'open', src: this.orig(i) });
        this.use([i]);
        return i + 1;
      case 'unsupported':
        this.warn(`"${this.orig(i)}": ${t.msg}`);
        this.use([i]);
        return i + 1;
      case 'irregular':
        this.warn(`"${this.orig(i)}" は自動では設定できません。special に休業日を書いてください`);
        this.use([i]);
        return i + 1;
      case 'seasonal':
        this.warn(`"${this.orig(i)}" の休業は自動では設定できません。special に期間を書いてください（例: { from: '2026-12-29', to: '2027-01-03', note: '年末年始休業' }）`);
        this.use([i]);
        return i + 1;
      case 'yearRound':
        this.yearRound = true;
        this.use([i]);
        return i + 1;
      case 'noClosed':
        this.use([i]);
        return i + 1;
      case 'date': {
        let e = i;
        const d = this.skipSpace(i + 1);
        if (this.toks[d]?.type === 'dash' && this.toks[this.skipSpace(d + 1)]?.type === 'date') e = this.skipSpace(d + 1);
        this.warn(`"${this.orig(i, e)}" のような日付を指定した休業・営業は自動では設定できません。special に書いてください`);
        this.use(range(i, e));
        return e + 1;
      }
      default:
        return i + 1;
    }
  }

  // ---- 曜日のまとまり ----------------------------------------------------

  /**
   * "月〜金" "月・水・金" "土日祝" "第2・第4火曜日" "毎月15日・月末" などを読む。
   * @returns {{ g: object, end: number, idx: number[] }}
   */
  readGroup(i) {
    const g = { days: new Set(), holiday: false, rules: [], all: false, biweekly: false, eve: null };
    const idx = [];
    let pendingNth = [];
    let pendingIdx = [];
    let pendingBad = [];
    let lastKind = null;
    let j = i;
    const addRule = (r) => { if (!g.rules.includes(r)) g.rules.push(r); };
    while (j < this.n) {
      const t = this.toks[j];
      if (t.type === 'every') {
        idx.push(j); j++; continue;
      }
      if (t.type === 'biweekly') {
        g.biweekly = true; idx.push(j); j++; continue;
      }
      if (t.type === 'day') {
        const bad = pendingBad;
        idx.push(...(pendingNth.length && pendingNth.every((n) => n === 'bad') ? [] : [j]), ...pendingIdx.filter((x) => !bad.includes(x)));
        j++;
        if (pendingNth.length) {
          if (bad.length) {
            this.warn(`"${bad.map((x) => this.orig(x)).join('・')}": 第1〜第5・最終以外の回数は設定できません`);
          }
          for (const n of pendingNth) if (n !== 'bad') addRule(`${ORDINAL[n]}-${t.day}`);
          pendingNth = [];
          pendingIdx = [];
          pendingBad = [];
          lastKind = 'nthDay';
          continue;
        }
        g.days.add(t.day);
        lastKind = 'day';
        // 範囲 "月〜金" "月曜日から金曜日"（"金〜月" のように週をまたいでもよい）
        const d = this.skipSpace(j);
        const e = this.skipSpace(d + 1);
        if (this.toks[d]?.type === 'dash' && this.toks[e]?.type === 'day') {
          for (const day of dayRange(t.day, this.toks[e].day)) g.days.add(day);
          idx.push(...range(j, e));
          j = e + 1;
        }
        continue;
      }
      if (t.type === 'weekdays' || t.type === 'alldays') {
        for (const day of t.days ?? WEEK) g.days.add(day);
        if (t.type === 'alldays') g.all = true;
        idx.push(j); j++; lastKind = 'day'; continue;
      }
      if (t.type === 'holiday') {
        g.holiday = true; idx.push(j); j++; lastKind = 'holiday'; continue;
      }
      if (t.type === 'holidayEve') {
        g.eve = j; idx.push(j); j++; lastKind = 'holiday'; continue;
      }
      if (t.type === 'nth' || (t.type === 'number' && lastKind === 'nth')) {
        const n = t.nth ?? (t.num >= 1 && t.num <= 5 ? t.num : 'bad');
        pendingNth.push(n); pendingIdx.push(j); if (n === 'bad') pendingBad.push(j); j++; lastKind = 'nth'; continue;
      }
      if (t.type === 'mday') {
        if (t.mday === 'last' || (t.mday >= 1 && t.mday <= 31)) {
          addRule(t.mday === 'last' ? 'day-last' : `day-${t.mday}`);
          idx.push(j);
        }
        j++; lastKind = 'mday'; continue;
      }
      // つなぎ（・ 、 / と および スペース）の後にまた曜日が来るなら続ける
      const joiner = (t.type === 'sep' && (t.level === 'space' || /^[・、,/]$/.test(t.text)))
        || (t.type === 'particle' && /^(と|や|及び|および|並びに|ならびに)$/.test(t.text));
      if (joiner) {
        const k = this.skipSpace(j + 1);
        const next = this.toks[k];
        if (next && (this.isGroupStart(k) || (next.type === 'number' && lastKind === 'nth'))) {
          (pendingNth.length ? pendingIdx : idx).push(...range(j, k - 1));
          j = k;
          continue;
        }
      }
      break;
    }
    // 末尾の空白はまとまりに含めない
    while (j > i && this.isSpace(j - 1)) j--;
    return { g, end: j, idx: idx.filter((x) => x < j) };
  }

  /** まとまりの後ろを見る（「は」「の」、区切り、「営業時間」などのラベルは読み飛ばす） */
  lookahead(j) {
    const gap = [];
    let crossedLine = false;
    while (j < this.n) {
      const t = this.toks[j];
      if (t.type === 'sep') {
        if (t.level === 'line') {
          if (this.mode !== 'hours') break;
          crossedLine = true;
        }
        gap.push(j); j++; continue;
      }
      if (t.type === 'particle' && /^(は|の|が|も)$/.test(t.text)) { gap.push(j); j++; continue; }
      if (t.type === 'meal' || (!crossedLine && t.type === 'label')) { gap.push(j); j++; continue; }
      break;
    }
    return { k: j, gap, crossedLine };
  }

  readGroupClause(i) {
    const { g, end, idx } = this.readGroup(i);
    if (end === i) return i + 1;
    const src = this.orig(i, end - 1);
    if (g.eve !== null) {
      this.warn(`"${this.orig(g.eve)}": 祝前日・休前日だけの営業時間・休みは自動では設定できません。special に書いてください`);
      if (!g.days.size && !g.holiday && !g.rules.length) {
        // 「祝前日 17:00〜25:00」の時刻は使わずに unparsed に残す
        const { k } = this.lookahead(end);
        const t = this.toks[k];
        if (t && (t.type === 'time' || t.type === 'allday')) {
          this.cont = null;
          return this.readRanges(k).end;
        }
        this.use([g.eve]);
        return g.eve + 1;
      }
    }
    const { k, gap, crossedLine } = this.lookahead(end);
    const t = this.toks[k];
    this.labelSeen = false;

    // 「水曜定休」「日祝休み」「土日祝除く」
    if (t && !crossedLine && (t.type === 'closed' || t.type === 'except')) {
      if (this.applyClosed(g, src)) this.use([...idx, ...gap, k]);
      this.cont = null;
      if (this.mode === 'closed') this.modeUsed = true;
      return k + 1;
    }
    // 「土日のみ営業」
    if (t && !crossedLine && t.type === 'only') {
      if (g.days.size && !g.rules.length) {
        this.addOpenDays(g);
        this.use([...idx, ...gap, k]);
      }
      return k + 1;
    }
    const startsHours = t && (t.type === 'time' || t.type === 'allday'
      || (t.type === 'dash' && this.toks[this.skipSpace(k + 1)]?.type === 'time'));
    // 「定休日：水曜 10:00〜18:00」の水曜は定休日（見出しの直後の曜日）
    const firstAfterClosedLabel = this.mode === 'closed' && !this.modeUsed;
    if (startsHours && !firstAfterClosedLabel) {
      const r = this.readRanges(k);
      if (this.addHours(g, r, src)) this.use([...idx, ...gap]);
      this.mode = 'hours';
      return r.end;
    }
    // 時刻が続かない
    this.cont = null;
    const rulesOnly = g.rules.length && !g.days.size && !g.holiday;
    if (this.mode === 'closed' || rulesOnly) {
      if (this.applyClosed(g, src)) this.use(idx);
      this.modeUsed = true;
      return end;
    }
    if (g.days.size && !g.rules.length && !g.biweekly) {
      // 「営業日：月〜金」→ 曜日指定のない営業時間はこの曜日だけに使う
      this.addOpenDays(g);
      this.use(idx);
    }
    return end;
  }

  addOpenDays(g) {
    if (g.all) return;
    this.openDays ??= new Set();
    for (const d of g.days) this.openDays.add(d);
  }

  applyClosed(g, src) {
    if (g.biweekly) {
      this.warn(`"${src}" のような隔週の休みは自動では設定できません。special に休業日を書いてください`);
      return false;
    }
    if (g.all) return false;
    for (const d of OUTPUT_ORDER) {
      if (g.days.has(d) && !this.closedWeek.has(d)) {
        this.closedWeek.add(d);
        this.closedRules.push(d);
      }
    }
    for (const r of g.rules) if (!this.closedRules.includes(r)) this.closedRules.push(r);
    if (g.holiday) this.holidayEvents.push({ type: 'closed', src });
    return true;
  }

  /** 営業時間の文を登録する。g が null なら曜日指定なし（定休日以外の全曜日） */
  addHours(g, r, src) {
    if (r.lastOrder !== null) this.setLastOrder(r.lastOrder);
    if (g && (g.rules.length || g.biweekly)) {
      if (r.periods.length || r.override) {
        this.warn(`"${src}" のような第n曜日・隔週・日付ごとの営業時間は自動では設定できません。special に書いてください`);
      }
      return false;
    }
    if (r.override) {
      if (!g) {
        this.warn(`"${this.orig(r.overrideIdx[0], r.overrideIdx.at(-1))}" は開始時刻と終了時刻の両方が必要です`);
        return false;
      }
      const stmt = { kind: 'override', days: g.all ? null : [...g.days], holiday: g.holiday, ...r.override, src };
      this.statements.push(stmt);
      if (g.holiday) this.holidayEvents.push({ type: 'hours', stmt });
      this.use(r.idx);
      return true;
    }
    if (!r.periods.length) return false;
    const stmt = {
      kind: 'hours', days: g && !g.all ? [...g.days] : null, holiday: Boolean(g?.holiday), periods: r.periods,
    };
    this.statements.push(stmt);
    if (stmt.holiday) this.holidayEvents.push({ type: 'hours', stmt });
    this.lastHours = stmt;
    this.cont = 'soft';
    this.use(r.idx);
    return true;
  }

  // ---- 時刻 --------------------------------------------------------------

  /** 曜日の指定がない時刻（または直前の営業時間の続き） */
  readTimeClause(i) {
    const r = this.readRanges(i);
    if (r.end === i) return i + 1; // 単独の時刻（"10:00" だけ）は理解できない
    if (r.periods.length && this.lastHours && (this.cont === 'soft' || this.labelSeen)) {
      // 「ランチ 11:30〜14:00 / ディナー 17:00〜22:00」の2つ目など：直前の営業時間に追加
      if (r.lastOrder !== null) this.setLastOrder(r.lastOrder);
      const target = this.lastHours.periods;
      const added = r.periods.filter((p) => {
        if (target.some((q) => overlaps(p, q))) {
          this.warn(`営業時間が重なっているため ${fmtPeriod(p)} は使いませんでした`);
          return false;
        }
        return true;
      });
      if (added.length) {
        target.push(...added);
        target.sort((a, b) => a.start - b.start);
        this.use(r.idx);
      }
    } else {
      this.addHours(null, r, '');
    }
    this.mode = 'hours';
    this.labelSeen = false;
    this.cont = 'soft';
    return r.end;
  }

  /**
   * 時刻 i を読む。
   * @returns {{ kind: 'range'|'until'|'from'|'open'|'single', end: number, idx: number[], t1?, t2?, time? }}
   */
  readRange(i) {
    const t1 = this.toks[i].time;
    const d = this.skipSpace(i + 1);
    const td = this.toks[d];
    if (td?.type === 'dash') {
      const e = this.skipSpace(d + 1);
      if (this.toks[e]?.type === 'time') {
        let end = e + 1;
        const u = this.skipSpace(end);
        if (this.toks[u]?.type === 'until') end = u + 1;
        return { kind: 'range', t1, t2: this.toks[e].time, idx: range(i, end - 1), end };
      }
      if (td.kara) return { kind: 'from', time: t1, idx: range(i, d), end: d + 1 };
      return { kind: 'open', idx: range(i, d), end: d + 1 };
    }
    if (td?.type === 'until' || td?.type === 'closeWord') return { kind: 'until', time: t1, idx: range(i, d), end: d + 1 };
    if (td?.type === 'openWord') return { kind: 'from', time: t1, idx: range(i, d), end: d + 1 };
    return { kind: 'single', idx: [i], end: i + 1 };
  }

  /** 開始・終了の時刻から時間帯を作る。解釈できなければ警告して null */
  resolveRange(r, src) {
    const a = r.t1;
    const b = r.t2;
    const fail = () => {
      this.warn(`"${src}" は営業時間として解釈できませんでした`);
      return null;
    };
    if (!a.valid || !b.valid || a.next) return fail();
    const start = a.value;
    let end = b.value + (b.next ? 1440 : 0);
    if (!b.next && end <= start) {
      if (end === 0) {
        end = 1440; // "22:00〜0:00" は 24:00 まで
      } else if (end === start) {
        return fail();
      } else if (!b.explicit && end < 720 && end + 720 > start && (a.pm || start < 720 || b.form === 'ji')) {
        end += 720;
        this.warn(`"${src}" を ${fmt(start)}〜${fmt(end)} と解釈しました（終了時刻を午後とみなしました）`);
      } else {
        end += 1440;
        if (!b.explicit) this.warn(`"${src}" を日をまたぐ営業（${fmt(start)}〜${fmt(end)}）と解釈しました`);
      }
    }
    if (start >= 1440 || end <= start || end > 2880 || end - start > 1440) return fail();
    return newPeriod(start, end);
  }

  /**
   * i から続く時間帯をすべて読む（"9:00〜12:00、15:00〜18:00" "ランチ 11:30〜14:00 ディナー 17:00〜22:00"）。
   * 曜日のまとまりの直後なら "18:00まで" "10:00から" のような片側だけの指定（override）も読む。
   */
  readRanges(i) {
    const res = { end: i, periods: [], override: null, overrideIdx: null, idx: [], lastOrder: null };
    let j = i;
    for (;;) {
      // 時間帯の間の区切り・ラベル（ランチ、ディナー、午前、午後など）
      let k = j;
      const gap = [];
      while (k < this.n) {
        const t = this.toks[k];
        if (t.type === 'sep' || t.type === 'meal' || (t.type === 'particle' && t.text === 'は')) {
          gap.push(k); k++; continue;
        }
        break;
      }
      const t = this.toks[k];
      if (!t) break;
      if (t.type === 'allday') {
        const p = newPeriod(0, 1440);
        if (res.periods.some((q) => overlaps(p, q))) break;
        res.periods.push(p);
        res.idx.push(...gap, k);
        j = k + 1;
        continue;
      }
      if (t.type === 'dash' && j === i) {
        // "土曜は〜15:00"
        const e = this.skipSpace(k + 1);
        if (this.toks[e]?.type === 'time' && !this.isRangeAt(e)) {
          let end = e + 1;
          const u = this.skipSpace(end);
          if (this.toks[u]?.type === 'until') end = u + 1;
          res.override = { end: this.toks[e].time };
          res.overrideIdx = range(k, end - 1);
          res.idx.push(...res.overrideIdx);
          j = end;
        }
        break;
      }
      if (t.type !== 'time') break;
      const r = this.readRange(k);
      if (r.kind === 'range') {
        const src = this.orig(k, r.end - 1);
        const p = this.resolveRange(r, src);
        j = r.end;
        if (!p) continue;
        if (res.periods.some((q) => overlaps(p, q))) {
          this.warn(`営業時間が重なっているため "${src}" は使いませんでした`);
          continue;
        }
        res.periods.push(p);
        res.idx.push(...gap, ...r.idx);
        j = this.attachLo(j, res, p);
        continue;
      }
      if ((r.kind === 'until' || r.kind === 'from') && j === i) {
        res.override = { [r.kind === 'until' ? 'end' : 'start']: r.time };
        res.overrideIdx = r.idx;
        res.idx.push(...r.idx);
        j = r.end;
        break;
      }
      if (r.kind === 'open') {
        this.warn(`"${this.orig(k, r.end - 1)}" は終了時刻がないため設定できません`);
        j = r.end;
      }
      break;
    }
    res.periods.sort((a, b) => a.start - b.start);
    res.end = j;
    return res;
  }

  // ---- ラストオーダー ----------------------------------------------------

  /**
   * L.O. / ラストオーダー / 最終受付 の後ろを読む。
   * @returns {null | { asLabel: true } | { kind: 'minutes', minutes, idx, end } | { kind: 'times', times, idx, end }}
   */
  readLo(m) {
    let p = m + 1;
    const idx = [m];
    while (p < this.n) {
      const t = this.toks[p];
      if ((t.type === 'sep' && t.level !== 'line')
        || (t.type === 'particle' && /^(は|の|が)$/.test(t.text))
        || (t.type === 'filler' && t.text === '各')
        || t.type === 'closeWord' || t.type === 'label') {
        idx.push(p); p++; continue;
      }
      break;
    }
    const t = this.toks[p];
    if (t?.type === 'minBefore') {
      idx.push(p); p++;
      if (this.toks[p]?.type === 'until') { idx.push(p); p++; }
      return { kind: 'minutes', minutes: t.minutes, idx, end: p };
    }
    if (t?.type !== 'time') return null;
    // 「受付 9:00〜17:00」は受付時間のラベル
    if (this.isRangeAt(p)) return { asLabel: true };
    const times = [t.time];
    idx.push(p); p++;
    for (;;) {
      if (this.toks[p]?.type === 'until') { idx.push(p); p++; }
      // "L.O.13:30/21:30"
      let q = p;
      while (q < this.n && this.toks[q].type === 'sep' && (this.toks[q].level === 'space' || /^[・、,/]$/.test(this.toks[q].text))) q++;
      if (q > p && this.toks[q]?.type === 'time' && !this.isRangeAt(q)) {
        times.push(this.toks[q].time);
        idx.push(...range(p, q));
        p = q + 1;
        continue;
      }
      break;
    }
    return { kind: 'times', times, idx, end: p };
  }

  /** ラストオーダーの時刻を候補の時間帯に割り当てる。全部割り当てられたときだけ true */
  assignLo(times, candidates, isRec, src) {
    const done = [];
    for (const t of times) {
      let ok = false;
      for (const p of candidates) {
        if (p.lo != null || done.some((d) => d.p === p)) continue;
        const v = fitInPeriod(p, t);
        if (v !== null) { done.push({ p, v }); ok = true; break; }
      }
      if (!ok) return false;
    }
    for (const { p, v } of done) p.lo = v;
    if (isRec) {
      this.warn(`"${src}" を受付終了の時刻とみなし、ラストオーダー（LO）として設定しました`);
    }
    return true;
  }

  /** 時間帯のすぐ後ろの "（L.O.21:30）" "（最終受付18:30）" "（L.O.各30分前）" */
  attachLo(j, res, p) {
    let m = j;
    while (m < this.n && this.toks[m].type === 'sep' && (this.toks[m].level === 'space' || /^[(:]$/.test(this.toks[m].text))) m++;
    const t = this.toks[m];
    if (!t || (t.type !== 'lo' && t.type !== 'rec')) return j;
    const v = this.readLo(m);
    if (!v || v.asLabel) return j;
    if (v.kind === 'minutes') {
      res.lastOrder = v.minutes;
      res.idx.push(...range(j, v.end - 1));
      return v.end;
    }
    const candidates = [p, ...[...res.periods].reverse().filter((q) => q !== p)];
    if (!this.assignLo(v.times, candidates, t.type === 'rec', this.orig(m, v.end - 1))) return j;
    res.idx.push(...range(j, v.end - 1));
    return v.end;
  }

  /** 時間帯から離れたところにある "ラストオーダー 21:30" "受付は17:30まで" "L.O.は閉店30分前" */
  readStandaloneLo(i) {
    const t = this.toks[i];
    const v = this.readLo(i);
    if (!v) return i + 1;
    if (v.asLabel) {
      t.weak = true;
      return i + 1;
    }
    if (v.kind === 'minutes') {
      this.setLastOrder(v.minutes);
      this.use(v.idx);
      return v.end;
    }
    this.deferredLo.push({ v, isRec: t.type === 'rec', src: this.orig(i, v.end - 1) });
    return v.end;
  }

  /** 離れたラストオーダーは、新しい営業時間から順に収まる時間帯を探して割り当てる */
  resolveDeferredLo() {
    const all = [];
    for (let s = this.statements.length - 1; s >= 0; s--) {
      const st = this.statements[s];
      if (st.kind === 'hours') all.push(...[...st.periods].reverse());
    }
    for (const { v, isRec, src } of this.deferredLo) {
      if (this.assignLo(v.times, all, isRec, src)) this.use(v.idx);
      else this.warn(`"${src}" に当てはまる営業時間が見つからないため、ラストオーダーを設定できませんでした`);
    }
  }

  // ---- 休憩 --------------------------------------------------------------

  /** "（休憩 12:00〜13:00）" "昼休み 12:00〜13:00" → 直前の営業時間を2つに分ける */
  readBreak(i) {
    let k = i + 1;
    while (k < this.n && ((this.toks[k].type === 'sep' && this.toks[k].level !== 'line') || this.toks[k].type === 'particle' || this.toks[k].type === 'label')) k++;
    if (this.toks[k]?.type !== 'time') return i + 1;
    const r = this.readRange(k);
    if (r.kind !== 'range') return i + 1;
    const src = this.orig(i, r.end - 1);
    const b = this.resolveRange(r, src);
    const periods = this.lastHours?.periods;
    const idx = periods && b ? periods.findIndex((p) => p.start < b.start && b.end < p.end) : -1;
    if (idx < 0) {
      if (b) this.warn(`"${src}" の休憩を営業時間に反映できませんでした`);
      return r.end;
    }
    const p = periods[idx];
    periods.splice(idx, 1, newPeriod(p.start, b.start), { ...newPeriod(b.end, p.end), lo: p.lo });
    this.use(range(i, r.end - 1));
    return r.end;
  }

  // ---- 4. 設定を組み立てる ----------------------------------------------

  /** 片側だけの指定（"土日は18:00まで"）を時間帯に当てはめる */
  applyOverride(periods, ov) {
    if (!periods?.length) return null;
    const out = periods.map((p) => ({ ...p }));
    if (ov.end) {
      const last = out.at(-1);
      const v = timeCandidates(ov.end).find((c) => c > last.start && c - out[0].start <= 1440);
      if (v === undefined) return null;
      last.end = v;
      if (last.lo != null && last.lo > v) last.lo = null;
    }
    if (ov.start) {
      const first = out[0];
      const v = timeCandidates(ov.start).find((c) => c < first.end && c < 1440);
      if (v === undefined) return null;
      first.start = v;
    }
    for (let k = 1; k < out.length; k++) if (out[k].start < out[k - 1].end) return null;
    return out;
  }

  merge(existing, add) {
    if (!existing) return add.map((p) => ({ ...p }));
    if (add.some((p) => existing.some((q) => overlaps(p, q)))) {
      this.warn(`同じ曜日に重なる営業時間が複数あります。後に書かれた ${add.map(fmtPeriod).join('、')} を使います`);
      return add.map((p) => ({ ...p }));
    }
    return [...existing, ...add.map((p) => ({ ...p }))].sort((a, b) => a.start - b.start);
  }

  build() {
    let defaultP = null;
    const dayP = {};
    for (const st of this.statements) {
      if (st.kind !== 'hours' || !st.periods.length) continue;
      if (st.days === null) defaultP = this.merge(defaultP, st.periods);
      else for (const d of st.days) dayP[d] = this.merge(dayP[d], st.periods);
    }

    const weekly = {};
    for (const d of OUTPUT_ORDER) {
      if (this.closedWeek.has(d)) continue;
      const p = dayP[d] ?? (this.openDays && !this.openDays.has(d) ? null : defaultP);
      if (p?.length) weekly[d] = p.map((x) => ({ ...x }));
    }

    // 「（土日は18:00まで）」
    const holidayOverride = new Map();
    for (const st of this.statements) {
      if (st.kind !== 'override') continue;
      let ok = true;
      for (const d of st.days ?? OUTPUT_ORDER) {
        if (this.closedWeek.has(d)) continue;
        const out = this.applyOverride(weekly[d], st);
        if (out) weekly[d] = out;
        else ok = false;
      }
      if (st.holiday) {
        const out = this.applyOverride(defaultP, st);
        if (out) holidayOverride.set(st, out);
        else ok = false;
      }
      if (!ok) this.warn(`"${st.src}" の時刻を当てはめる元の営業時間が見つかりませんでした`);
    }

    const config = {};
    if (Object.keys(weekly).length) {
      config.weekly = {};
      for (const [d, periods] of Object.entries(weekly)) {
        const list = periods.map(fmtPeriod);
        config.weekly[d] = list.length === 1 ? list[0] : list;
      }
    }
    if (this.closedRules.length) config.closedDays = [...this.closedRules];

    // 祝日
    let holiday = null;
    for (const ev of this.holidayEvents) {
      const next = ev.type === 'closed' ? { value: 'closed' } : { stmt: ev.stmt };
      if (holiday && (holiday.value === 'closed') !== (next.value === 'closed')) {
        this.warn('祝日の営業について異なる書き方があります。後に書かれたほうを使います');
      }
      holiday = next;
    }
    if (holiday?.value === 'closed') {
      config.onHoliday = 'closed';
    } else if (holiday?.stmt) {
      const st = holiday.stmt;
      const periods = st.kind === 'override' ? holidayOverride.get(st) : st.periods;
      if (periods?.length) {
        const str = fmtList(periods);
        const days = st.days ?? OUTPUT_ORDER;
        if (days.includes('sun') && weekly.sun && fmtList(weekly.sun) === str) config.onHoliday = 'sunday';
        else if (days.includes('sat') && weekly.sat && fmtList(weekly.sat) === str) config.onHoliday = 'saturday';
        else {
          const list = periods.map(fmtPeriod);
          config.onHoliday = list.length === 1 ? list[0] : list;
        }
      }
    }

    // 定休日が祝日のとき
    if (this.policies.length) {
      const values = [...new Set(this.policies.map((p) => p.value))];
      if (values.length > 1) this.warn('定休日が祝日のときの書き方が複数あります。後に書かれたほうを使います');
      const last = this.policies.at(-1);
      if (!this.closedRules.length) {
        this.warn(`定休日が見つからないため "${last.src}" は設定していません`);
      } else if (last.value === 'next-day' && config.onHoliday === 'closed') {
        this.warn(`祝日が休みのため "${last.src}"（定休日が祝日なら翌日休み）は設定できません。必要なら special に休業日を書いてください`);
      } else {
        config.closedDayOnHoliday = last.value;
        this.fillHolidayOpenHours(config);
      }
    }

    if (this.lastOrder !== null) config.lastOrder = this.lastOrder;

    if (this.yearRound && this.closedRules.length) {
      this.warn('"年中無休" と定休日の両方が書かれています。定休日を使います');
    }
    if (!config.weekly && this.s.trim()) {
      this.warn(this.yearRound
        ? '"年中無休" の営業時間（例: 10:00〜18:00）が見つかりませんでした。weekly に書いてください'
        : '営業時間（例: 10:00〜18:00）が見つかりませんでした');
    }
    return config;
  }

  /**
   * 定休日が祝日なら営業する（open / next-day）のに、その曜日の営業時間がないと、
   * eigyo では祝日も休みのままになる。ほかの日でいちばん多い営業時間を入れておく
   * （weeklyTable などの表示は closedDays により定休日のまま）。
   */
  fillHolidayOpenHours(config) {
    if (!config.weekly || (config.onHoliday && config.onHoliday !== 'weekly')) return;
    const counts = new Map();
    for (const v of Object.values(config.weekly)) {
      const k = JSON.stringify(v);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    if (!counts.size) return;
    const [common] = [...counts].sort((a, b) => b[1] - a[1])[0];
    const hours = JSON.parse(common);
    const filled = [];
    for (const rule of config.closedDays ?? []) {
      if (!WEEKLY_KEY_SET.has(rule) || config.weekly[rule]) continue;
      config.weekly[rule] = hours;
      filled.push(rule);
    }
    if (filled.length) {
      const order = OUTPUT_ORDER.filter((d) => config.weekly[d] !== undefined);
      config.weekly = Object.fromEntries(order.map((d) => [d, config.weekly[d]]));
      this.warn(
        `定休日（${filled.map((d) => JA_DAY_NAME[d]).join('・')}）が祝日で営業する日の営業時間は、`
        + `ほかの日と同じ ${[].concat(hours).join(' / ')} としました`,
      );
    }
  }

  // ---- 5. 理解できなかった部分 ------------------------------------------

  unparsed() {
    const { toks } = this;
    const isBarrier = (t, crossLine) => t.type === 'sep' && t.level === 'line' && !crossLine;
    const neighborUsed = (i, dir, crossLine) => {
      for (let k = i + dir; k >= 0 && k < toks.length; k += dir) {
        const t = toks[k];
        if (isBarrier(t, crossLine)) return false;
        if (t.type === 'sep') continue;
        return Boolean(t.used);
      }
      return false;
    };
    // 知らない語に直接くっついている（"承ります" "営業時間外"）なら、その語の一部とみなす
    const glued = (k) => {
      const t = toks[k];
      return Boolean(t) && t.type !== 'sep' && !t.used && !t.weak;
    };
    // 「は」「です」「営業時間：」などは、隣が理解できたトークンなら理解できたものとする
    for (let changed = true; changed;) {
      changed = false;
      toks.forEach((t, i) => {
        if (!t.weak || t.used || glued(i - 1) || glued(i + 1)) return;
        const crossLine = t.type === 'label' || t.type === 'meal' || t.type === 'closed';
        if (neighborUsed(i, -1, crossLine) || neighborUsed(i, 1, crossLine)) {
          t.used = true;
          changed = true;
        }
      });
    }
    const out = [];
    let run = null;
    const flush = () => {
      if (run) {
        const str = this.text.slice(this.map[run.start], this.mapEnd[run.end - 1]).trim();
        if (str) out.push(str);
      }
      run = null;
    };
    for (const t of toks) {
      if (t.type === 'sep') {
        // 空白とコロンをはさんでも、知らない語が続く間は1つの断片とする
        if (t.level === 'space' || t.text === ':') continue;
        flush();
      } else if (t.used) {
        flush();
      } else if (run) {
        run.end = t.end;
      } else {
        run = { start: t.start, end: t.end };
      }
    }
    flush();
    return out;
  }
}

function range(a, b) {
  const out = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

/** "金〜月" のように週をまたぐ範囲にも対応 */
function dayRange(a, b) {
  const out = [];
  let i = WEEK.indexOf(a);
  const end = WEEK.indexOf(b);
  for (let c = 0; c < 7; c++) {
    out.push(WEEK[i]);
    if (i === end) break;
    i = (i + 1) % 7;
  }
  return out;
}

/**
 * お店のサイトなどに書かれている営業時間の文章を、defineBusiness() の設定に変換する。
 *
 * ```js
 * const { config, warnings, unparsed } = parseHoursText('平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休');
 * // config → {
 * //   weekly: { mon: '10:00-19:00', tue: '10:00-19:00', thu: '10:00-19:00', fri: '10:00-19:00',
 * //             sat: '10:00-18:00', sun: '10:00-18:00' },
 * //   closedDays: ['wed'],
 * //   onHoliday: 'sunday',
 * // }
 * const shop = defineBusiness({ name: 'サンプル', ...config });
 * ```
 *
 * 結果は必ず人の目で確認してください。解釈に推測が入ったところは warnings に、
 * 理解できなかった部分は unparsed に元の文字列のまま入ります（黙って捨てることはありません）。
 * "不定休" や "年末年始" のように設定で表せないものは warnings で special の使い方を案内します。
 *
 * @param {string} text 営業時間の文章（改行・全角文字・「〜」「から」「まで」「時」「午後」などを含んでよい）
 * @param {{}} [options] 今後の拡張用（現在指定できる項目はありません）
 * @returns {{ config: import('../index').BusinessConfig, warnings: string[], unparsed: string[] }}
 *   config には見つかった項目（weekly / closedDays / onHoliday / closedDayOnHoliday / lastOrder）だけが入ります
 */
export function parseHoursText(text, options = {}) {
  if (typeof text !== 'string') {
    throw new TypeError(`営業時間の文章は文字列で指定してください: ${text}`);
  }
  if (options === null || typeof options !== 'object') {
    throw new TypeError('options はオブジェクトで指定してください');
  }
  const reader = new Reader(text);
  reader.run();
  const config = reader.build();
  const unparsed = reader.unparsed();
  return { config, warnings: reader.warnings, unparsed };
}
