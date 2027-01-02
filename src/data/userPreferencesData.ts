import { z } from "zod";
import { supabase } from "../lib/supabase";
import {
  ChartPeriodSchema,
  CurrencyViewSchema,
  DatePeriodSchema,
  DcfPresetKeySchema,
  PortfolioAssetSortKeySchema,
  QuickPortfolioSortKeySchema,
  SortOrderSchema,
  createDefaultUserPreferences,
  parseCachedUserPreferences,
  parseUserPreferencesRow,
} from "../lib/preferencesValidation";
import type { DailySpendTargetMode, UserPreferences, UserPreferencesPatch } from "../types/preferences";

const PREFS_CACHE_PREFIX = "finly_user_prefs_v1_";
const LEGACY_STATE_PREFIX = "finly_zen_state_";
const LEGACY_ACTIVE_PORTFOLIO_KEY = "finly_zen_active_portfolio_id";
const LEGACY_CURRENCY_VIEW_KEY = "finly_zen_currency_view";
const LEGACY_ASSETS_SORT_BY_KEY = "finly_zen_assets_sort_by";
const LEGACY_ASSETS_SORT_ORDER_KEY = "finly_zen_assets_sort_order";
const LEGACY_QP_HIDE_FX_KEY = "finly_zen_quick_portfolio_hide_fx_rate";
const LEGACY_QP_SORT_BY_KEY = "finly_zen_quick_portfolio_sort_by";
const LEGACY_QP_SORT_ORDER_KEY = "finly_zen_quick_portfolio_sort_order";
const LEGACY_QP_ASSET_TYPE_KEY = "finly_zen_quick_portfolio_asset_type_filter";
const LEGACY_EARNINGS_PERIOD_KEY = "finly_earnings_chart_period";
const LEGACY_PERFORMANCE_PERIOD_KEY = "finly_performance_chart_period";
const LEGACY_DCF_PREFIX = "dcf_preset_";
const LEGACY_HERMES_CHAT_KEY = "finly_zen_hermes_chat_v2";

const UNSCOPED_LEGACY_PREF_KEYS = [
  LEGACY_ACTIVE_PORTFOLIO_KEY,
  LEGACY_CURRENCY_VIEW_KEY,
  LEGACY_ASSETS_SORT_BY_KEY,
  LEGACY_ASSETS_SORT_ORDER_KEY,
  LEGACY_QP_HIDE_FX_KEY,
  LEGACY_QP_SORT_BY_KEY,
  LEGACY_QP_SORT_ORDER_KEY,
  LEGACY_QP_ASSET_TYPE_KEY,
  LEGACY_EARNINGS_PERIOD_KEY,
  LEGACY_PERFORMANCE_PERIOD_KEY,
] as const;

const LegacyStateSnapshotSchema = z.object({
  settings: z
    .object({
      monthlyLimit: z.number().finite().nonnegative().optional(),
      userName: z.string().optional(),
    })
    .optional(),
  ui: z
    .object({
      datePeriod: DatePeriodSchema.optional(),
    })
    .optional(),
});

type CapturedLegacyAppPrefs = {
  monthlyLimit?: number;
  userName?: string;
  datePeriod?: UserPreferences["datePeriod"];
};

const capturedLegacyStateByUserId = new Map<string, CapturedLegacyAppPrefs>();

function parseLegacyStateSnapshot(rawJson: string | null): CapturedLegacyAppPrefs | null {
  if (!rawJson) return null;
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    return null;
  }
  const checked = LegacyStateSnapshotSchema.safeParse(parsedJson);
  if (!checked.success) return null;

  const extracted: CapturedLegacyAppPrefs = {};
  if (checked.data.settings?.monthlyLimit !== undefined) {
    extracted.monthlyLimit = checked.data.settings.monthlyLimit;
  }
  if (checked.data.settings?.userName !== undefined) {
    extracted.userName = checked.data.settings.userName;
  }
  if (checked.data.ui?.datePeriod !== undefined) {
    extracted.datePeriod = checked.data.ui.datePeriod;
  }
  return extracted;
}

// Capture legacy app settings eagerly before local session persistence rewrites finly_zen_state_*.
if (typeof localStorage !== "undefined") {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(LEGACY_STATE_PREFIX)) continue;
      const userId = key.slice(LEGACY_STATE_PREFIX.length);
      if (!userId) continue;
      const extracted = parseLegacyStateSnapshot(localStorage.getItem(key));
      if (extracted) {
        capturedLegacyStateByUserId.set(userId, extracted);
      }
    }
  } catch {
    // Ignore storage access errors during startup
  }
}

export function getPreferencesCacheKey(userId: string): string {
  return `${PREFS_CACHE_PREFIX}${userId}`;
}

export function readPreferencesCache(userId: string): UserPreferences | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return parseCachedUserPreferences(localStorage.getItem(getPreferencesCacheKey(userId)));
  } catch {
    return null;
  }
}

export function writePreferencesCache(userId: string, prefs: UserPreferences): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(getPreferencesCacheKey(userId), JSON.stringify(prefs));
  } catch {
    // Cache is optional
  }
}

export function clearPreferencesCache(userId: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(getPreferencesCacheKey(userId));
  } catch {
    // Cache is optional
  }
}

function safeGetItem(key: string): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

const DAILY_SPEND_MODE_PREFIX = "finly_pending_daily_spend_mode_";
const DailySpendModeSchema = z.enum(["fixed-budget", "remaining-balance"]);

export function readPendingDailySpendMode(userId: string): DailySpendTargetMode | undefined {
  const parsed = DailySpendModeSchema.safeParse(safeGetItem(DAILY_SPEND_MODE_PREFIX + userId));
  return parsed.success ? parsed.data : undefined;
}

export function writePendingDailySpendMode(userId: string, mode?: DailySpendTargetMode): void {
  try {
    const key = DAILY_SPEND_MODE_PREFIX + userId;
    if (mode) localStorage.setItem(key, mode);
    else localStorage.removeItem(key);
  } catch {
    // Keep using the in-memory preference if browser storage is unavailable.
  }
}

const UuidSchema = z.string().uuid();

export function collectLegacyPreferences(userId: string): UserPreferences {
  const prefs = createDefaultUserPreferences();
  const captured = capturedLegacyStateByUserId.get(userId);
  const liveState = parseLegacyStateSnapshot(safeGetItem(`${LEGACY_STATE_PREFIX}${userId}`));

  prefs.monthlyLimit = liveState?.monthlyLimit ?? captured?.monthlyLimit ?? prefs.monthlyLimit;
  prefs.userName = liveState?.userName ?? captured?.userName ?? prefs.userName;
  prefs.datePeriod = liveState?.datePeriod ?? captured?.datePeriod ?? prefs.datePeriod;

  const activePortfolio = UuidSchema.safeParse(safeGetItem(LEGACY_ACTIVE_PORTFOLIO_KEY));
  if (activePortfolio.success) {
    prefs.activePortfolioId = activePortfolio.data;
  }

  const currency = CurrencyViewSchema.safeParse(safeGetItem(LEGACY_CURRENCY_VIEW_KEY));
  if (currency.success) {
    prefs.currencyView = currency.data;
  }

  const assetsSortBy = PortfolioAssetSortKeySchema.safeParse(safeGetItem(LEGACY_ASSETS_SORT_BY_KEY));
  if (assetsSortBy.success) {
    prefs.uiPrefs.portfolioAssetsSort.by = assetsSortBy.data;
  }

  const assetsSortOrder = SortOrderSchema.safeParse(safeGetItem(LEGACY_ASSETS_SORT_ORDER_KEY));
  if (assetsSortOrder.success) {
    prefs.uiPrefs.portfolioAssetsSort.order = assetsSortOrder.data;
  }

  const hideFx = safeGetItem(LEGACY_QP_HIDE_FX_KEY);
  if (hideFx === "true" || hideFx === "false") {
    prefs.uiPrefs.quickPortfolio.hideFxRate = hideFx === "true";
  }

  const qpSortBy = QuickPortfolioSortKeySchema.safeParse(safeGetItem(LEGACY_QP_SORT_BY_KEY));
  if (qpSortBy.success) {
    prefs.uiPrefs.quickPortfolio.sortBy = qpSortBy.data;
  }

  const qpSortOrder = SortOrderSchema.safeParse(safeGetItem(LEGACY_QP_SORT_ORDER_KEY));
  if (qpSortOrder.success) {
    prefs.uiPrefs.quickPortfolio.sortOrder = qpSortOrder.data;
  }

  const qpAssetType = safeGetItem(LEGACY_QP_ASSET_TYPE_KEY);
  if (qpAssetType && qpAssetType.trim().length > 0) {
    prefs.uiPrefs.quickPortfolio.assetTypeFilter = qpAssetType.trim();
  }

  const earningsPeriod = ChartPeriodSchema.safeParse(safeGetItem(LEGACY_EARNINGS_PERIOD_KEY));
  if (earningsPeriod.success) {
    prefs.uiPrefs.markets.earningsChartPeriod = earningsPeriod.data;
  }

  const performancePeriod = ChartPeriodSchema.safeParse(safeGetItem(LEGACY_PERFORMANCE_PERIOD_KEY));
  if (performancePeriod.success) {
    prefs.uiPrefs.markets.performanceChartPeriod = performancePeriod.data;
  }

  if (typeof localStorage !== "undefined") {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(LEGACY_DCF_PREFIX)) continue;
        const ticker = key.slice(LEGACY_DCF_PREFIX.length).trim().toLowerCase();
        if (!ticker) continue;
        const preset = DcfPresetKeySchema.safeParse(localStorage.getItem(key));
        if (preset.success) {
          prefs.uiPrefs.markets.dcfPresets[ticker] = preset.data;
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }

  const hermesRaw = safeGetItem(LEGACY_HERMES_CHAT_KEY);
  if (hermesRaw) {
    try {
      const parsed: unknown = JSON.parse(hermesRaw);
      if (
        parsed &&
        typeof parsed === "object" &&
        "activeProfile" in parsed &&
        typeof parsed.activeProfile === "string" &&
        parsed.activeProfile.trim().length > 0
      ) {
        prefs.uiPrefs.activeHermesProfile = parsed.activeProfile.trim();
      }
    } catch {
      // Ignore corrupt legacy Hermes JSON
    }
  }

  return prefs;
}

export function clearLegacyUnscopedPreferenceKeys(): void {
  if (typeof localStorage === "undefined") return;
  try {
    for (const key of UNSCOPED_LEGACY_PREF_KEYS) {
      localStorage.removeItem(key);
    }
    const dcfKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(LEGACY_DCF_PREFIX)) {
        dcfKeys.push(key);
      }
    }
    for (const key of dcfKeys) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage removal errors
  }
}

export async function fetchUserPreferences(userId: string): Promise<UserPreferences> {
  const { data, error } = await supabase
    .from("user_preferences")
    .select(
      "monthly_limit,user_name,date_period,currency_view,active_portfolio_id,ui_prefs,updated_at",
    )
    .eq("user_id", userId)
    .single();
  if (error) throw error;

  return parseUserPreferencesRow(data);
}

export async function initializeAndLoadUserPreferences(
  userId: string,
  seed: UserPreferences,
): Promise<UserPreferences> {
  const { error: initError } = await supabase.rpc("initialize_user_preferences", {
    p_monthly_limit: seed.monthlyLimit,
    p_user_name: seed.userName,
    p_date_period: seed.datePeriod,
    p_currency_view: seed.currencyView,
    p_active_portfolio_id: seed.activePortfolioId,
    p_ui_prefs: seed.uiPrefs,
  });
  if (initError) throw initError;

  return fetchUserPreferences(userId);
}

export async function patchUserPreferences(patch: UserPreferencesPatch): Promise<UserPreferences> {
  const { data, error } = await supabase.rpc("patch_user_preferences", {
    p_patch: patch,
  });
  if (error) throw error;
  return parseUserPreferencesRow(data);
}
