export type WeekdayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

/** "10:00-18:00" / "10:00〜18:00" / "17:00-26:00" / "17:00-翌2:00" */
export type PeriodInput = string | { start: string; end: string };
export type HoursInput = PeriodInput | PeriodInput[] | null | false | 'closed';

/** "wed"（毎週）/ "3rd-tue"（第3火曜）/ "last-mon"（最終月曜） */
export type ClosedDayRule =
  | WeekdayKey
  | `${'1st' | '2nd' | '3rd' | '4th' | '5th' | 'last'}-${WeekdayKey}`;

interface SpecialDayBase {
  /** 省略するか closed: true で休業（hours を書き忘れると休業になります） */
  hours?: HoursInput;
  closed?: boolean;
  /** 例: "年末年始休業"、"短縮営業" */
  note?: string;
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
}

export interface Period {
  /** 0時からの分。例: 600 = 10:00 */
  start: number;
  /** 0時からの分。日付をまたぐ場合は 1440 を超える。例: 1560 = 翌2:00 */
  end: number;
}

declare const businessBrand: unique symbol;

/** defineBusiness() の戻り値。中身は変更できません */
export interface Business {
  readonly [businessBrand]: true;
  readonly name: string;
  readonly timeZone: string;
  readonly weekly: Readonly<Record<WeekdayKey, readonly Period[]>>;
  readonly closedDays: readonly { weekday: number; nth: number | 'last' | null; raw: ClosedDayRule }[];
  readonly onHoliday: 'weekly' | 'closed' | 'sunday' | 'saturday' | 'custom';
  readonly holidayPeriods: readonly Period[] | null;
  readonly closedDayOnHoliday: 'closed' | 'open' | 'next-day';
  readonly special: readonly { from: string; to: string; closed: boolean; periods: readonly Period[]; note: string | null }[];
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
}

export interface Status {
  open: boolean;
  now: { date: string; minutes: number };
  today: DaySchedule;
  /** 営業中の時間帯（前日からの深夜営業なら date は前日） */
  current: { date: string; period: Period; minutesLeft: number } | null;
  /** 次に開店する日時 */
  next: { date: string; period: Period } | null;
  /** 今日このあと開店するか */
  laterToday: boolean;
}

export type TimeStyle = 'next' | 'extended' | 'clock';

export interface JsonLdOptions {
  /** 既定: "LocalBusiness"。"Restaurant" "CafeOrCoffeeShop" "Electrician" "HomeAndConstructionBusiness" など */
  type?: string;
  name?: string;
  url?: string;
  telephone?: string;
  image?: string | string[];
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
  biz: Business, at?: DateTimeInput, options?: { timeStyle?: TimeStyle },
): { label: string; nextLabel: string | null; status: Status };
export function formatPeriods(
  periods: Period[], options?: { separator?: string; timeStyle?: TimeStyle; dash?: string },
): string;
export function formatClosedDays(biz: Business): string;
export function weeklyTable(
  biz: Business, options?: { startOn?: WeekdayKey; closedLabel?: string; timeStyle?: TimeStyle },
): {
  weekday: WeekdayKey; label: string; open: boolean; text: string;
  /** 第n曜日の定休日があるときの注記。例: "第3火曜日は定休日" */
  note: string | null;
}[];

export function toJsonLd(biz: Business, options?: JsonLdOptions): Record<string, unknown>;
export function toJsonLdScript(biz: Business, options?: JsonLdOptions): string;

/** 祝日を計算できる年。範囲外の年は getHolidays / getHolidayName が RangeError、営業判定は「祝日なし」として扱う */
export const SUPPORTED_YEARS: { readonly min: number; readonly max: number };
/** 内閣府が発表済みの最後の年。これより後の祝日は計算による予測値 */
export const CONFIRMED_THROUGH: number;
export function getHolidays(year: number): { date: string; name: string }[];
export function getHolidayName(date: string): string | null;
export function isHoliday(date: string): boolean;

export function parsePeriod(input: PeriodInput): Period;
export function parsePeriods(input: HoursInput): Period[];
export function formatMinutes(minutes: number, style?: TimeStyle): string;
export function formatDateJa(date: string): string;
