import { z } from "zod";
import { supabase } from "../lib/supabase";
import {
  CachedPriceAlertsSchema,
  PriceAlertRowsSchema,
  mapPriceAlertRow,
} from "../lib/preferencesValidation";
import type { PriceAlert } from "../types/priceAlert";

const PRICE_ALERTS_CACHE_PREFIX = "finly_price_alerts_v2_";
const LEGACY_PRICE_ALERTS_KEY = "finly_price_alerts_v1";

const LegacyPriceAlertItemSchema = z.object({
  ticker: z.string().trim().min(1),
  companyName: z.string().optional(),
  targetPrice: z.number().finite().positive(),
  condition: z.enum(["above", "below"]),
  createdAt: z.string().optional(),
  triggered: z.boolean().optional(),
  triggeredAt: z.string().optional(),
  dismissed: z.boolean().optional(),
});

interface LegacyPriceAlertPayload {
  ticker: string;
  company_name: string;
  target_price: number;
  condition: "above" | "below";
  triggered: boolean;
  triggered_at: string | null;
  dismissed: boolean;
  created_at: string | null;
}

function cacheKey(userId: string): string {
  return `${PRICE_ALERTS_CACHE_PREFIX}${userId}`;
}

export function readPriceAlertsCache(userId: string): PriceAlert[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    if (!raw) return [];
    const parsedJson: unknown = JSON.parse(raw);
    const checked = CachedPriceAlertsSchema.safeParse(parsedJson);
    return checked.success ? checked.data : [];
  } catch {
    return [];
  }
}

export function writePriceAlertsCache(userId: string, alerts: PriceAlert[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(alerts));
  } catch {
    // Cache is optional
  }
}

export function collectLegacyPriceAlerts(): LegacyPriceAlertPayload[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(LEGACY_PRICE_ALERTS_KEY);
    if (!raw) return [];
    const parsedJson: unknown = JSON.parse(raw);
    const list: unknown[] = Array.isArray(parsedJson)
      ? parsedJson
      : parsedJson &&
          typeof parsedJson === "object" &&
          "alerts" in parsedJson &&
          Array.isArray(parsedJson.alerts)
        ? parsedJson.alerts
        : [];

    const validItems: LegacyPriceAlertPayload[] = [];
    for (const entry of list) {
      const checked = LegacyPriceAlertItemSchema.safeParse(entry);
      if (!checked.success) continue;
      validItems.push({
        ticker: checked.data.ticker.toUpperCase(),
        company_name: checked.data.companyName ?? "",
        target_price: checked.data.targetPrice,
        condition: checked.data.condition,
        triggered: checked.data.triggered ?? false,
        triggered_at: checked.data.triggeredAt ?? null,
        dismissed: checked.data.dismissed ?? false,
        created_at: checked.data.createdAt ?? null,
      });
    }
    return validItems;
  } catch {
    return [];
  }
}

export function clearLegacyPriceAlerts(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(LEGACY_PRICE_ALERTS_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export async function importAndLoadPriceAlerts(userId: string): Promise<PriceAlert[]> {
  const legacyAlerts = collectLegacyPriceAlerts();
  const { error: importError } = await supabase.rpc("import_price_alerts", {
    p_alerts: legacyAlerts,
  });
  if (importError) throw importError;

  clearLegacyPriceAlerts();

  const { data, error } = await supabase
    .from("price_alerts")
    .select("id,ticker,company_name,target_price,condition,triggered,triggered_at,dismissed,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (error) throw error;

  const parsed = PriceAlertRowsSchema.safeParse(data ?? []);
  const alerts = parsed.success ? parsed.data.map(mapPriceAlertRow) : [];
  writePriceAlertsCache(userId, alerts);
  return alerts;
}

export async function insertPriceAlertRow(userId: string, alert: PriceAlert): Promise<void> {
  const { error } = await supabase.from("price_alerts").insert({
    id: alert.id,
    user_id: userId,
    ticker: alert.ticker.toUpperCase(),
    company_name: alert.companyName,
    target_price: alert.targetPrice,
    condition: alert.condition,
    triggered: alert.triggered,
    triggered_at: alert.triggeredAt ?? null,
    dismissed: alert.dismissed,
    created_at: alert.createdAt,
  });
  if (error) throw error;
}

export async function updatePriceAlertRow(
  userId: string,
  id: string,
  patch: Partial<Pick<PriceAlert, "triggered" | "triggeredAt" | "dismissed">>,
): Promise<void> {
  const dbPatch: Record<string, unknown> = {};
  if (patch.triggered !== undefined) dbPatch.triggered = patch.triggered;
  if (patch.triggeredAt !== undefined) dbPatch.triggered_at = patch.triggeredAt;
  if (patch.dismissed !== undefined) dbPatch.dismissed = patch.dismissed;
  if (Object.keys(dbPatch).length === 0) return;

  const { error } = await supabase
    .from("price_alerts")
    .update(dbPatch)
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function deletePriceAlertRow(userId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from("price_alerts")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw error;
}
