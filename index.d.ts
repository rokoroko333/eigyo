export type WeekdayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

/** "10:00-18:00" / "10:00〜18:00" / "17:00-26:00" / "17:00-翌2:00" */
export type PeriodInput = string | { start: string; end: string };
export type HoursInput = PeriodInput | PeriodInput[] | null | false | 'closed';

/** "wed"（毎週）/ "3rd-tue"（第3火曜）/ "last-mon"（最終月曜） */
export type ClosedDayRule =
  | WeekdayKey
  | `${'1st' | '2nd' | '3rd' | '4th' | '5th' | 'last'}-${WeekdayKey}`;

export interface SpecialDay {
  /** 1日だけのとき */
  date?: string;
  /** 期間のとき */
  from?: string;
  to?: string;
  /** 省略するか closed: true で休業 */
  hours?: HoursInput;
  closed?: boolean;
  /** 例: "年末年始休業"、"短縮営業" */
  note?: string;
}

export interface BusinessConfig {
  name?: string;
  /** 既定: "Asia/Tokyo" */
  timeZone?: string;
  /** 書かなかった曜日は休み */
  weekly?: Partial<Record<WeekdayKey, HoursInput>>;
  closedDays?: ClosedDayRule[];
  /**
   * 祝日の営業
   * - "weekly"（既定）: 曜日どおり
   * - "closed": 祝日休み
   * - "sunday" / "saturday": 日曜・土曜と同じ時間
   * - 営業時間: 祝日だけの時間
   */
  onHoliday?: 'weekly' | 'closed' | 'sunday' | 'saturday' | HoursInput | { hours: HoursInput };
  /**
   * 定休日が祝日に当たったとき
   * - "closed"（既定）: 休み
   * - "open": 営業
   * - "next-day": 営業して、祝日明けの最初の日を休みにする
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

export interface Business {
  readonly name: string;
  readonly timeZone: string;
  readonly weekly: Readonly<Record<WeekdayKey, Period[]>>;
  readonly [key: string]: unknown;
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
  /** そのまま追加する項目 */
  extra?: Record<string, unknown>;
  /** toJsonLdScript のみ: 整形して出力 */
  pretty?: boolean;
}

export function defineBusiness(config: BusinessConfig): Business;
export function getDaySchedule(biz: Business, date: string): DaySchedule;
export function getMonthSchedule(biz: Business, year: number, month: number): DaySchedule[];
export function getSchedules(biz: Business, from: string, days: number): DaySchedule[];
export function getStatus(biz: Business, at?: Date | number | string, options?: { searchDays?: number }): Status;

export function describeStatus(
  biz: Business, at?: Date | number | string, options?: { timeStyle?: TimeStyle },
): { label: string; nextLabel: string | null; status: Status };
export function formatPeriods(
  periods: Period[], options?: { separator?: string; timeStyle?: TimeStyle; dash?: string },
): string;
export function formatClosedDays(biz: Business): string;
export function weeklyTable(
  biz: Business, options?: { startOn?: WeekdayKey; closedLabel?: string; timeStyle?: TimeStyle },
): { weekday: WeekdayKey; label: string; open: boolean; text: string }[];

export function toJsonLd(biz: Business, options?: JsonLdOptions): Record<string, unknown>;
export function toJsonLdScript(biz: Business, options?: JsonLdOptions): string;

export const SUPPORTED_YEARS: { readonly min: number; readonly max: number };
export function getHolidays(year: number): { date: string; name: string }[];
export function getHolidayName(date: string): string | null;
export function isHoliday(date: string): boolean;

export function parsePeriod(input: PeriodInput): Period;
export function parsePeriods(input: HoursInput): Period[];
export function formatMinutes(minutes: number, style?: TimeStyle): string;
export function formatDateJa(date: string): string;
