import type { DatePeriod } from "./store";

export type CurrencyView = "IDR" | "USD";
export type SortOrder = "asc" | "desc";
export type PortfolioAssetSortKey =
  | "ticker"
  | "value"
  | "price"
  | "gain"
  | "allocation";
export type QuickPortfolioSortKey =
  | "asset"
  | "qty"
  | "avgPrice"
  | "fxRate"
  | "currentPrice"
  | "value"
  | "gain"
  | "allocation";
export type ChartPeriod = "annual" | "quarterly";
export type DcfPresetKey = "conservative" | "standard" | "aggressive";

export interface PortfolioAssetsSortPref {
  by: PortfolioAssetSortKey;
  order: SortOrder;
}

export interface QuickPortfolioPrefs {
  hideFxRate: boolean;
  sortBy: QuickPortfolioSortKey;
  sortOrder: SortOrder;
  assetTypeFilter: string;
}

export interface MarketsPrefs {
  earningsChartPeriod: ChartPeriod;
  performanceChartPeriod: ChartPeriod;
  dcfPresets: Record<string, DcfPresetKey>;
}

export type DailySpendTargetMode = "fixed-budget" | "remaining-balance";

export interface UiPreferences {
  dailySpendTargetMode: DailySpendTargetMode;
  portfolioAssetsSort: PortfolioAssetsSortPref;
  quickPortfolio: QuickPortfolioPrefs;
  markets: MarketsPrefs;
  activeHermesProfile: string;
}

export interface UiPreferencesPatch {
  dailySpendTargetMode?: DailySpendTargetMode;
  portfolioAssetsSort?: Partial<PortfolioAssetsSortPref>;
  quickPortfolio?: Partial<QuickPortfolioPrefs>;
  markets?: {
    earningsChartPeriod?: ChartPeriod;
    performanceChartPeriod?: ChartPeriod;
    dcfPresets?: Record<string, DcfPresetKey>;
  };
  activeHermesProfile?: string;
}

export interface UserPreferences {
  monthlyLimit: number;
  userName: string;
  datePeriod: DatePeriod;
  currencyView: CurrencyView;
  activePortfolioId: string | null;
  uiPrefs: UiPreferences;
  updatedAt?: string | null;
}

export interface UserPreferencesPatch {
  monthlyLimit?: number;
  userName?: string;
  datePeriod?: DatePeriod;
  currencyView?: CurrencyView;
  activePortfolioId?: string | null;
  uiPrefs?: UiPreferencesPatch;
}
