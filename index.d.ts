export type WeekdayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

/**
 * "10:00-18:00" / "10:00〜18:00" / "17:00-26:00" / "17:00-翌2:00"
 * ラストオーダー付き: "17:00-22:00 LO21:30" / "17:00-22:00 L.O. 21:30"
 */
export type PeriodInput = string | { start: string; end: string; lastOrder?: string };
export type HoursInput = PeriodInput | PeriodInput[] | null | false | 'closed';

type DayOfMonth =
  | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16
  | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31;

/** "wed"（毎週）/ "3rd-tue"（第3火曜）/ "last-mon"（最終月曜）/ "day-15"（毎月15日）/ "day-last"（毎月末日） */
export type ClosedDayRule =
  | WeekdayKey
  | `${'1st' | '2nd' | '3rd' | '4th' | '5th' | 'last'}-${WeekdayKey}`
  | `day-${DayOfMonth | 'last'}`;

interface SpecialDayBase {
  /** 省略するか closed: true で休業（hours を書き忘れると休業になります） */
  hours?: HoursInput;
  closed?: boolean;
  /** 例: "年末年始休業"、"短縮営業" */
  note?: string;
  /** 英語表示（locale: "en"）用。例: "New Year holidays" */
  noteEn?: string;
}

/**
 * 季節ごとの営業時間（夏季営業・冬季休業日など）。
 * from / to は "MM-DD"（毎年。"11-01"〜"02-28" のように年をまたいでもよい。"02-28" はうるう年の 2/29 も含む）
 * か "YYYY-MM-DD"（その年だけ）。
 * weekly は書いた曜日だけ置き換わります（季節中に休む曜日は null）。closedDays は書くと全体が置き換わります。
 * 複数当てはまるときは後に書いたものが優先。special（臨時休業など）はこれより優先。
 */
export interface Season {
  from: string;
  to: string;
  /** 例: "夏季営業" */
  name?: string;
  nameEn?: string;
  weekly?: Partial<Record<WeekdayKey, HoursInput>>;
  closedDays?: ClosedDayRule[];
}

/** 1日だけ（date）か、期間（from〜to。to を省くと from の1日だけ） */
export type SpecialDay =
  | (SpecialDayBase & { date: string; from?: never; to?: never })
  | (SpecialDayBase & { from: string; to?: string; date?: never });

export interface BusinessConfig {
  name?: string;
  /** 既定: "Asia/Tokyo"。夏時間のある地域は想定していません */
  timeZone?: string;
  /** 書かなかった曜日は休み */
  weekly?: Partial<Record<WeekdayKey, HoursInput>>;
  closedDays?: ClosedDayRule[];
  /**
   * 祝日の営業
   * - "weekly"（既定）: 曜日どおり
   * - "closed": 祝日休み
   * - "sunday" / "saturday": 日曜・土曜と同じ時間
   *   （その曜日が closedDays の毎週の定休日なら、祝日も休み）
   * - 営業時間: 祝日だけの時間（"10:00-15:00" / ["10:00-12:00", "13:00-15:00"] / { hours: … }）
   */
  onHoliday?: 'weekly' | 'closed' | 'sunday' | 'saturday' | PeriodInput | PeriodInput[] | { hours: PeriodInput | PeriodInput[] };
  /**
   * 定休日が祝日に当たったとき
   * - "closed"（既定）: 休み
   * - "open": 営業
   * - "next-day": 営業して、祝日明けの最初の日を休みにする（その日がもともと休みなら振替はなし）
   * onHoliday: "closed" とは同時に指定できません。
   * 振替の対象は closedDays に書いた定休日だけです（weekly に書かなかった曜日は対象外）。
   */
  closedDayOnHoliday?: 'closed' | 'open' | 'next-day';
  /** 臨時休業・臨時営業。後に書いたものが優先 */
  special?: SpecialDay[];
  /** 季節ごとの営業時間 */
  seasons?: Season[];
  /**
   * ラストオーダー（閉店の何分前か）。例: 30。
   * 営業時間に "LO21:30" と書いたものはそちらが優先です
   */
  lastOrder?: number;
}

export interface Period {
  /** 0時からの分。例: 600 = 10:00 */
  start: number;
  /** 0時からの分。日付をまたぐ場合は 1440 を超える。例: 1560 = 翌2:00 */
  end: number;
  /** ラストオーダー（0時からの分）。ないときはキー自体がありません */
  lastOrder?: number;
}

export interface ClosedDayRuleParsed {
  /** 0 = 日曜 … 6 = 土曜。毎月◯日のルールは null */
  weekday: number | null;
  nth: number | 'last' | null;
  /** 毎月◯日（1〜31 か "last"）。曜日のルールは null */
  day: number | 'last' | null;
  raw: ClosedDayRule;
}

declare const businessBrand: unique symbol;

/** defineBusiness() の戻り値。中身は変更できません */
export interface Business {
  readonly [businessBrand]: true;
  readonly name: string;
  readonly timeZone: string;
  readonly weekly: Readonly<Record<WeekdayKey, readonly Period[]>>;
  readonly closedDays: readonly ClosedDayRuleParsed[];
  readonly onHoliday: 'weekly' | 'closed' | 'sunday' | 'saturday' | 'custom';
  readonly holidayPeriods: readonly Period[] | null;
  readonly closedDayOnHoliday: 'closed' | 'open' | 'next-day';
  readonly special: readonly {
    from: string; to: string; closed: boolean; periods: readonly Period[]; note: string | null; noteEn: string | null;
  }[];
  readonly lastOrder: number | null;
  readonly seasons: readonly {
    index: number; annual: boolean; from: string; to: string; name: string | null; nameEn: string | null;
    weekly: Readonly<Record<WeekdayKey, readonly Period[]>> | null;
    closedDays: readonly ClosedDayRuleParsed[] | null;
  }[];
}

export type ScheduleReason =
  | 'weekly' | 'weeklyClosed' | 'closedDay' | 'closedDayShifted' | 'holiday' | 'special';

export interface DaySchedule {
  date: string;
  weekday: WeekdayKey;
  holidayName: string | null;
  open: boolean;
  periods: Period[];
  reason: ScheduleReason;
  note: string | null;
  noteEn: string | null;
  /** その日に当てはまる季節（seasons） */
  season: { index: number; name: string | null; nameEn: string | null } | null;
}

export interface Status {
  open: boolean;
  now: { date: string; minutes: number };
  today: DaySchedule;
  /** 営業中の時間帯（前日からの深夜営業なら date は前日） */
  current: {
    date: string; period: Period; minutesLeft: number;
    /** ラストオーダーの時刻を過ぎたか（ラストオーダーがなければ false） */
    lastOrderPassed: boolean;
  } | null;
  /** 次に開店する日時 */
  next: { date: string; period: Period } | null;
  /** 今日このあと開店するか */
  laterToday: boolean;
}

export type TimeStyle = 'next' | 'extended' | 'clock';
/** 表示の言語。英語は訪日客向けの表示に */
export type Locale = 'ja' | 'en';

export interface JsonLdOptions {
  /** 既定: "LocalBusiness"。"Restaurant" "CafeOrCoffeeShop" "Electrician" "HomeAndConstructionBusiness" など */
  type?: string;
  name?: string;
  /** "@id"。例: "https://example.com/#shop" */
  id?: string;
  description?: string;
  url?: string;
  telephone?: string;
  email?: string;
  image?: string | string[];
  logo?: string;
  /** SNS などのページ */
  sameAs?: string[];
  priceRange?: string;
  address?: string | {
    postalCode?: string;
    /** 都道府県 */
    region?: string;
    /** 市区町村 */
    locality?: string;
    /** 町名・番地・建物名 */
    street?: string;
    country?: string;
  };
  geo?: { latitude: number; longitude: number };
  /** 特別営業日を出し始める日。既定: 今日 */
  from?: string;
  /** 何日先まで出すか。既定: 60 */
  days?: number;
  at?: Date;
  /**
   * 祝日・臨時休業など特別な日をどこに出すか。
   * - "openingHoursSpecification"（既定）: validFrom / validThrough 付きで毎週の営業時間と同じ配列に入れる（Google のガイドラインの書き方）
   * - "specialOpeningHoursSpecification": schema.org の専用プロパティに出す
   */
  specialHoursProperty?: 'openingHoursSpecification' | 'specialOpeningHoursSpecification';
  /** そのまま追加する項目 */
  extra?: Record<string, unknown>;
  /** toJsonLdScript のみ: 整形して出力 */
  pretty?: boolean;
}

export function defineBusiness(config: BusinessConfig): Business;
export function getDaySchedule(biz: Business, date: string): DaySchedule;
export function getMonthSchedule(biz: Business, year: number, month: number): DaySchedule[];
export function getSchedules(biz: Business, from: string, days: number): DaySchedule[];
/**
 * 日時は Date かエポックミリ秒。
 * 文字列は実行環境によって解釈が変わるため受け付けません（new Date('2026-12-01T10:30:00+09:00') のように渡してください）。
 */
export type DateTimeInput = Date | number;

export function getStatus(biz: Business, at?: DateTimeInput, options?: { searchDays?: number }): Status;

export function describeStatus(
  biz: Business, at?: DateTimeInput, options?: { timeStyle?: TimeStyle; locale?: Locale },
): { label: string; nextLabel: string | null; status: Status };
export function formatPeriods(
  periods: readonly Period[],
  options?: { separator?: string; timeStyle?: TimeStyle; dash?: string; locale?: Locale; lastOrder?: boolean },
): string;
/** date を渡すと、その日に有効な季節の定休日で作ります */
export function formatClosedDays(biz: Business, options?: { locale?: Locale; date?: string }): string;
/** date を渡すと、その日に有効な季節の営業時間で作ります */
export function weeklyTable(
  biz: Business,
  options?: {
    startOn?: WeekdayKey; closedLabel?: string; timeStyle?: TimeStyle; locale?: Locale; date?: string; lastOrder?: boolean;
  },
): {
  weekday: WeekdayKey; label: string; open: boolean; text: string;
  /** 第n曜日の定休日があるときの注記。例: "第3火曜日は定休日" */
  note: string | null;
}[];

/** 月の営業カレンダーを週ごとの7列の行に。前後の月の日は null */
export function calendarWeeks(
  biz: Business, year: number, month: number, options?: { startOn?: WeekdayKey },
): ((DaySchedule & { day: number }) | null)[][];

export function toJsonLd(biz: Business, options?: JsonLdOptions): Record<string, unknown>;
export function toJsonLdScript(biz: Business, options?: JsonLdOptions): string;

/** 祝日を計算できる年。範囲外の年は getHolidays / getHolidayName が RangeError、営業判定は「祝日なし」として扱う */
export const SUPPORTED_YEARS: { readonly min: number; readonly max: number };
/** 内閣府が発表済みの最後の年。これより後の祝日は計算による予測値 */
export const CONFIRMED_THROUGH: number;
export function getHolidays(year: number, options?: { locale?: Locale }): { date: string; name: string }[];
export function getHolidayName(date: string, options?: { locale?: Locale }): string | null;
/** 祝日の英語名（"元日" → "New Year's Day"） */
export const HOLIDAY_NAMES_EN: Readonly<Record<string, string>>;
export function isHoliday(date: string): boolean;

export function parsePeriod(input: PeriodInput): Period;
export function parsePeriods(input: HoursInput): Period[];
export function formatMinutes(minutes: number, style?: TimeStyle): string;
export function formatDateJa(date: string): string;

/** 設定に変換できる営業時間の文章を読み取った結果 */
export interface ParseHoursTextResult {
  /** 見つかった項目だけが入った設定。そのまま defineBusiness() に渡せます */
  config: Pick<BusinessConfig, 'weekly' | 'closedDays' | 'onHoliday' | 'closedDayOnHoliday' | 'lastOrder'>;
  /** 読み取るときに推測したことや、設定できなかったこと（日本語） */
  warnings: string[];
  /** 読み取れなかった部分（元の文章のまま） */
  unparsed: string[];
}

/**
 * サイトや Google ビジネス プロフィールにある営業時間の文章を設定に変換する。
 * 例: parseHoursText('平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休')
 */
export function parseHoursText(text: string, options?: Record<string, never>): ParseHoursTextResult;
