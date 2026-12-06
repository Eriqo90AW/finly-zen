import { supabase } from "../lib/supabase";
import {
  PortfolioTargetAllocationRowsSchema,
  PortfolioTargetsMapSchema,
} from "../lib/preferencesValidation";

const PORTFOLIO_TARGETS_CACHE_PREFIX = "finly_portfolio_targets_v1_";
const LEGACY_TARGET_ALLOCATIONS_PREFIX = "finly_zen_target_allocations_";

export type PortfolioTargetsByPortfolio = Record<string, Record<string, number>>;

interface LegacyPortfolioTargetItem {
  portfolio_id: string;
  asset_ticker: string;
  target_allocation: number;
}

function cacheKey(userId: string): string {
  return `${PORTFOLIO_TARGETS_CACHE_PREFIX}${userId}`;
}

export function readPortfolioTargetsCache(userId: string): PortfolioTargetsByPortfolio {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    if (!raw) return {};
    const parsedJson: unknown = JSON.parse(raw);
    const checked = PortfolioTargetsMapSchema.safeParse(parsedJson);
    return checked.success ? checked.data : {};
  } catch {
    return {};
  }
}

export function writePortfolioTargetsCache(
  userId: string,
  targetsByPortfolio: PortfolioTargetsByPortfolio,
): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(targetsByPortfolio));
  } catch {
    // Cache is optional
  }
}

export function collectLegacyPortfolioTargets(portfolioIds: string[]): LegacyPortfolioTargetItem[] {
  if (typeof localStorage === "undefined") return [];
  const items: LegacyPortfolioTargetItem[] = [];

  for (const portfolioId of portfolioIds) {
    try {
      const saved = localStorage.getItem(`${LEGACY_TARGET_ALLOCATIONS_PREFIX}${portfolioId}`);
      if (!saved) continue;
      const parsed: unknown = JSON.parse(saved);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;

      for (const [ticker, value] of Object.entries(parsed)) {
        const cleanTicker = ticker.trim().toUpperCase();
        if (
          cleanTicker.length > 0 &&
          typeof value === "number" &&
          Number.isFinite(value) &&
          value >= 0 &&
          value <= 100
        ) {
          items.push({
            portfolio_id: portfolioId,
            asset_ticker: cleanTicker,
            target_allocation: value,
          });
        }
      }
    } catch {
      // Ignore malformed legacy entry
    }
  }

  return items;
}

export function clearLegacyPortfolioTargets(portfolioIds: string[]): void {
  if (typeof localStorage === "undefined") return;
  for (const portfolioId of portfolioIds) {
    try {
      localStorage.removeItem(`${LEGACY_TARGET_ALLOCATIONS_PREFIX}${portfolioId}`);
    } catch {
      // Ignore storage removal errors
    }
  }
}

export async function importAndLoadPortfolioTargets(
  userId: string,
  portfolioIds: string[],
): Promise<PortfolioTargetsByPortfolio> {
  try {
    const legacyTargets = collectLegacyPortfolioTargets(portfolioIds);
    const { error: importError } = await supabase.rpc("import_portfolio_target_allocations", {
      p_targets: legacyTargets,
    });
    if (!importError) {
      clearLegacyPortfolioTargets(portfolioIds);
    }

    if (portfolioIds.length === 0) {
      writePortfolioTargetsCache(userId, {});
      return {};
    }

    const { data, error } = await supabase
      .from("portfolio_target_allocations")
      .select("portfolio_id,asset_ticker,target_allocation")
      .in("portfolio_id", portfolioIds);

    if (error) throw error;

    const parsed = PortfolioTargetAllocationRowsSchema.safeParse(data ?? []);
    if (!parsed.success) {
      return readPortfolioTargetsCache(userId);
    }

    const byPortfolio: PortfolioTargetsByPortfolio = {};
    for (const row of parsed.data) {
      if (!byPortfolio[row.portfolio_id]) {
        byPortfolio[row.portfolio_id] = {};
      }
      byPortfolio[row.portfolio_id][row.asset_ticker.toUpperCase()] = row.target_allocation;
    }

    writePortfolioTargetsCache(userId, byPortfolio);
    return byPortfolio;
  } catch (err) {
    console.error("Failed to load synced portfolio target allocations:", err);
    return readPortfolioTargetsCache(userId);
  }
}

export async function loadSinglePortfolioTargets(
  userId: string,
  portfolioId: string,
): Promise<Record<string, number>> {
  const cached = readPortfolioTargetsCache(userId);
  try {
    const { data, error } = await supabase
      .from("portfolio_target_allocations")
      .select("portfolio_id,asset_ticker,target_allocation")
      .eq("portfolio_id", portfolioId);

    if (error) throw error;

    const parsed = PortfolioTargetAllocationRowsSchema.safeParse(data ?? []);
    if (!parsed.success) {
      return cached[portfolioId] ?? {};
    }

    const targets: Record<string, number> = {};
    for (const row of parsed.data) {
      targets[row.asset_ticker.toUpperCase()] = row.target_allocation;
    }

    writePortfolioTargetsCache(userId, {
      ...cached,
      [portfolioId]: targets,
    });
    return targets;
  } catch (err) {
    console.error(`Failed to load target allocations for portfolio ${portfolioId}:`, err);
    return cached[portfolioId] ?? {};
  }
}

export async function upsertPortfolioTargetAllocation(
  userId: string,
  portfolioId: string,
  ticker: string,
  targetAllocation: number,
): Promise<void> {
  const normalizedTicker = ticker.trim().toUpperCase();
  const { error } = await supabase.from("portfolio_target_allocations").upsert(
    {
      portfolio_id: portfolioId,
      asset_ticker: normalizedTicker,
      target_allocation: targetAllocation,
    },
    { onConflict: "portfolio_id,asset_ticker" },
  );
  if (error) throw error;

  const cached = readPortfolioTargetsCache(userId);
  writePortfolioTargetsCache(userId, {
    ...cached,
    [portfolioId]: {
      ...(cached[portfolioId] ?? {}),
      [normalizedTicker]: targetAllocation,
    },
  });
}
