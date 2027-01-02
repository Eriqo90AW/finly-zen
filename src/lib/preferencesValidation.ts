import { z } from "zod";
import { DEFAULT_CONFIG } from "../config/defaults";
import type { PriceAlert } from "../types/priceAlert";
import type {
  UiPreferences,
  UiPreferencesPatch,
  UserPreferences,
} from "../types/preferences";

export const PortfolioAssetSortKeySchema = z.enum([
  "ticker",
  "value",
  "price",
  "gain",
  "allocation",
]);

export const QuickPortfolioSortKeySchema = z.enum([
  "asset",
  "qty",
  "avgPrice",
  "fxRate",
  "currentPrice",
  "value",
  "gain",
  "allocation",
]);

export const SortOrderSchema = z.enum(["asc", "desc"]);
export const ChartPeriodSchema = z.enum(["annual", "quarterly"]);
export const DcfPresetKeySchema = z.enum([
  "conservative",
  "standard",
  "aggressive",
]);
export const DatePeriodSchema = z.enum(["1-30", "21-20", "25-25"]);
export const CurrencyViewSchema = z.enum(["IDR", "USD"]);

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  dailySpendTargetMode: "remaining-balance",
  portfolioAssetsSort: {
    by: "value",
    order: "desc",
  },
  quickPortfolio: {
    hideFxRate: false,
    sortBy: "value",
    sortOrder: "desc",
    assetTypeFilter: "ALL",
  },
  markets: {
    earningsChartPeriod: "quarterly",
    performanceChartPeriod: "annual",
    dcfPresets: {},
  },
  activeHermesProfile: "finly",
};

export function createDefaultUserPreferences(): UserPreferences {
  return {
    monthlyLimit: DEFAULT_CONFIG.monthlyLimit,
    userName: DEFAULT_CONFIG.userName,
    datePeriod: DEFAULT_CONFIG.datePeriod,
    currencyView: "IDR",
    activePortfolioId: null,
    uiPrefs: {
      dailySpendTargetMode: DEFAULT_UI_PREFERENCES.dailySpendTargetMode,
      portfolioAssetsSort: { ...DEFAULT_UI_PREFERENCES.portfolioAssetsSort },
      quickPortfolio: { ...DEFAULT_UI_PREFERENCES.quickPortfolio },
      markets: {
        ...DEFAULT_UI_PREFERENCES.markets,
        dcfPresets: {},
      },
      activeHermesProfile: DEFAULT_UI_PREFERENCES.activeHermesProfile,
    },
    updatedAt: null,
  };
}

function sanitizeDcfPresets(
  raw: unknown,
): Record<string, z.infer<typeof DcfPresetKeySchema>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, z.infer<typeof DcfPresetKeySchema>> = {};
  for (const [ticker, preset] of Object.entries(raw)) {
    const normalizedTicker = ticker.trim().toLowerCase();
    if (!normalizedTicker) continue;
    const parsed = DcfPresetKeySchema.safeParse(preset);
    if (parsed.success) {
      result[normalizedTicker] = parsed.data;
    }
  }
  return result;
}

export const UiPreferencesSchema = z
  .object({
    dailySpendTargetMode: z.enum(["fixed-budget", "remaining-balance"]).catch(DEFAULT_UI_PREFERENCES.dailySpendTargetMode).optional(),
    portfolioAssetsSort: z
      .object({
        by: PortfolioAssetSortKeySchema.catch("value").optional(),
        order: SortOrderSchema.catch("desc").optional(),
      })
      .optional(),
    quickPortfolio: z
      .object({
        hideFxRate: z.boolean().catch(false).optional(),
        sortBy: QuickPortfolioSortKeySchema.catch("value").optional(),
        sortOrder: SortOrderSchema.catch("desc").optional(),
        assetTypeFilter: z.string().trim().min(1).catch("ALL").optional(),
      })
      .optional(),
    markets: z
      .object({
        earningsChartPeriod: ChartPeriodSchema.catch("quarterly").optional(),
        performanceChartPeriod: ChartPeriodSchema.catch("annual").optional(),
        dcfPresets: z.unknown().optional(),
      })
      .optional(),
    activeHermesProfile: z.string().trim().min(1).catch("finly").optional(),
  })
  .transform((parsed): UiPreferences => {
    const defaults = DEFAULT_UI_PREFERENCES;
    return {
      dailySpendTargetMode: parsed.dailySpendTargetMode ?? defaults.dailySpendTargetMode,
      portfolioAssetsSort: {
        by: parsed.portfolioAssetsSort?.by ?? defaults.portfolioAssetsSort.by,
        order:
          parsed.portfolioAssetsSort?.order ??
          defaults.portfolioAssetsSort.order,
      },
      quickPortfolio: {
        hideFxRate:
          parsed.quickPortfolio?.hideFxRate ??
          defaults.quickPortfolio.hideFxRate,
        sortBy: parsed.quickPortfolio?.sortBy ?? defaults.quickPortfolio.sortBy,
        sortOrder:
          parsed.quickPortfolio?.sortOrder ?? defaults.quickPortfolio.sortOrder,
        assetTypeFilter:
          parsed.quickPortfolio?.assetTypeFilter ??
          defaults.quickPortfolio.assetTypeFilter,
      },
      markets: {
        earningsChartPeriod:
          parsed.markets?.earningsChartPeriod ??
          defaults.markets.earningsChartPeriod,
        performanceChartPeriod:
          parsed.markets?.performanceChartPeriod ??
          defaults.markets.performanceChartPeriod,
        dcfPresets: sanitizeDcfPresets(parsed.markets?.dcfPresets),
      },
      activeHermesProfile:
        parsed.activeHermesProfile ?? defaults.activeHermesProfile,
    };
  });

export const UserPreferencesRowSchema = z.object({
  monthly_limit: z.coerce.number().finite().nonnegative().optional(),
  user_name: z.string().optional(),
  date_period: DatePeriodSchema.optional(),
  currency_view: CurrencyViewSchema.optional(),
  active_portfolio_id: z.string().uuid().nullable().optional(),
  ui_prefs: z.unknown().optional(),
  updated_at: z.string().nullable().optional(),
});

const CachedUserPreferencesSchema = z.object({
  monthlyLimit: z.number().finite().nonnegative(),
  userName: z.string(),
  datePeriod: DatePeriodSchema,
  currencyView: CurrencyViewSchema,
  activePortfolioId: z.string().nullable(),
  uiPrefs: z.unknown(),
  updatedAt: z.string().nullable().optional(),
});

export function parseUserPreferencesRow(raw: unknown): UserPreferences {
  const defaults = createDefaultUserPreferences();
  const parsed = UserPreferencesRowSchema.safeParse(raw);
  if (!parsed.success) return defaults;

  const uiParsed = UiPreferencesSchema.safeParse(parsed.data.ui_prefs ?? {});
  return {
    monthlyLimit: parsed.data.monthly_limit ?? defaults.monthlyLimit,
    userName: parsed.data.user_name ?? defaults.userName,
    datePeriod: parsed.data.date_period ?? defaults.datePeriod,
    currencyView: parsed.data.currency_view ?? defaults.currencyView,
    activePortfolioId:
      parsed.data.active_portfolio_id !== undefined
        ? parsed.data.active_portfolio_id
        : defaults.activePortfolioId,
    uiPrefs: uiParsed.success ? uiParsed.data : defaults.uiPrefs,
    updatedAt: parsed.data.updated_at ?? null,
  };
}

export function parseCachedUserPreferences(
  rawJson: string | null,
): UserPreferences | null {
  if (!rawJson) return null;
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    return null;
  }

  const checked = CachedUserPreferencesSchema.safeParse(parsedJson);
  if (!checked.success) return null;

  const uiParsed = UiPreferencesSchema.safeParse(checked.data.uiPrefs ?? {});
  return {
    monthlyLimit: checked.data.monthlyLimit,
    userName: checked.data.userName,
    datePeriod: checked.data.datePeriod,
    currencyView: checked.data.currencyView,
    activePortfolioId: checked.data.activePortfolioId,
    uiPrefs: uiParsed.success
      ? uiParsed.data
      : createDefaultUserPreferences().uiPrefs,
    updatedAt: checked.data.updatedAt ?? null,
  };
}

export function mergeUiPreferences(
  base: UiPreferences,
  patch?: UiPreferencesPatch,
): UiPreferences {
  if (!patch) return base;
  return {
    dailySpendTargetMode: patch.dailySpendTargetMode ?? base.dailySpendTargetMode,
    portfolioAssetsSort: {
      ...base.portfolioAssetsSort,
      ...patch.portfolioAssetsSort,
    },
    quickPortfolio: {
      ...base.quickPortfolio,
      ...patch.quickPortfolio,
    },
    markets: {
      ...base.markets,
      ...patch.markets,
      dcfPresets: {
        ...base.markets.dcfPresets,
        ...(patch.markets?.dcfPresets ?? {}),
      },
    },
    activeHermesProfile:
      patch.activeHermesProfile !== undefined
        ? patch.activeHermesProfile
        : base.activeHermesProfile,
  };
}

export function mergeUiPreferencesPatch(
  a: UiPreferencesPatch | undefined,
  b: UiPreferencesPatch | undefined,
): UiPreferencesPatch | undefined {
  if (!a) return b;
  if (!b) return a;
  return {
    ...((b.dailySpendTargetMode ?? a.dailySpendTargetMode) && {
      dailySpendTargetMode: b.dailySpendTargetMode ?? a.dailySpendTargetMode,
    }),
    ...(a.portfolioAssetsSort || b.portfolioAssetsSort
      ? {
          portfolioAssetsSort: {
            ...a.portfolioAssetsSort,
            ...b.portfolioAssetsSort,
          },
        }
      : {}),
    ...(a.quickPortfolio || b.quickPortfolio
      ? {
          quickPortfolio: {
            ...a.quickPortfolio,
            ...b.quickPortfolio,
          },
        }
      : {}),
    ...(a.markets || b.markets
      ? {
          markets: {
            ...a.markets,
            ...b.markets,
            ...(a.markets?.dcfPresets || b.markets?.dcfPresets
              ? {
                  dcfPresets: {
                    ...(a.markets?.dcfPresets ?? {}),
                    ...(b.markets?.dcfPresets ?? {}),
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(b.activeHermesProfile !== undefined
      ? { activeHermesProfile: b.activeHermesProfile }
      : a.activeHermesProfile !== undefined
        ? { activeHermesProfile: a.activeHermesProfile }
        : {}),
  };
}

export const PortfolioTargetAllocationRowSchema = z.object({
  portfolio_id: z.string().uuid(),
  asset_ticker: z.string().trim().min(1),
  target_allocation: z.coerce.number().finite().min(0).max(100),
});

export const PortfolioTargetAllocationRowsSchema = z.array(
  PortfolioTargetAllocationRowSchema,
);

export const PortfolioTargetsMapSchema = z.record(
  z.string(),
  z.record(z.string(), z.number().finite().min(0).max(100)),
);

const PriceAlertConditionSchema = z.enum(["above", "below"]);

export const PriceAlertRowSchema = z.object({
  id: z.string().min(1),
  ticker: z.string().trim().min(1),
  company_name: z.string().catch(""),
  target_price: z.coerce.number().finite().positive(),
  condition: PriceAlertConditionSchema,
  triggered: z.boolean().catch(false),
  triggered_at: z.string().nullable().optional(),
  dismissed: z.boolean().catch(false),
  created_at: z.string(),
});

export const PriceAlertRowsSchema = z.array(PriceAlertRowSchema);

export const CachedPriceAlertSchema = z.object({
  id: z.string().min(1),
  ticker: z.string().trim().min(1),
  companyName: z.string().catch(""),
  targetPrice: z.number().finite().positive(),
  condition: PriceAlertConditionSchema,
  createdAt: z.string(),
  triggered: z.boolean().catch(false),
  triggeredAt: z.string().optional(),
  dismissed: z.boolean().catch(false),
});

export const CachedPriceAlertsSchema = z.array(CachedPriceAlertSchema);

export function mapPriceAlertRow(
  row: z.infer<typeof PriceAlertRowSchema>,
): PriceAlert {
  return {
    id: row.id,
    ticker: row.ticker.toUpperCase(),
    companyName: row.company_name,
    targetPrice: row.target_price,
    condition: row.condition,
    createdAt: row.created_at,
    triggered: row.triggered,
    ...(row.triggered_at ? { triggeredAt: row.triggered_at } : {}),
    dismissed: row.dismissed,
  };
}
