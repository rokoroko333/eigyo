import type { Business, Locale } from './index.js';

/**
 * <eigyo-hours> カスタム要素。import するだけで登録されます。
 * 属性: text（営業時間の文章）, locale（"ja" | "en"）, show（"status next table closed" から選ぶ）
 */
export class EigyoHoursElement extends HTMLElement {
  business: Business | null;
  error: unknown;
}

/** 別の名前で登録したいとき。読み込んだ時点で "eigyo-hours" は登録済みです */
export function defineElement(tagName?: string): void;

/** 文章（text 属性）と JSON（中の <script type="application/json">）から店舗情報を作る */
export function businessFromSource(source: { text?: string | null; json?: string | null }): {
  business: Business;
  /** JSON の "jsonld" キー（toJsonLd のオプション） */
  jsonld: Record<string, unknown> | null;
  warnings: string[];
};

/** 要素に描く内容 */
export function viewModel(business: Business, options?: { locale?: Locale; at?: Date | number }): {
  open: boolean;
  label: string;
  nextLabel: string | null;
  rows: { weekday: string; label: string; open: boolean; text: string; note: string | null }[];
  closedText: string;
};

declare global {
  interface HTMLElementTagNameMap {
    'eigyo-hours': EigyoHoursElement;
  }
}
