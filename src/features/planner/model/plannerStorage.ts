import { z } from "zod";
import type { ScenarioEdits } from "../../../utils/planner";

const MoneyLineSchema = z.object({
  id: z.string(),
  label: z.string(),
  amount: z.number(),
});

const PeriodPauseSchema = z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/), z.boolean());

const RecurringBillSchema = z.object({
  id: z.string(),
  label: z.string(),
  amount: z.number(),
  note: z.string(),
  cardEligible: z.boolean(),
  checked: z.boolean(),
  pausedByPeriod: PeriodPauseSchema.optional(),
  paidByPeriod: z.record(z.string(), z.boolean()).optional(),
  lastPaid: z.string().nullable().optional(),
  nextPayment: z.string().nullable().optional(),
  source: z.enum(["ledger", "custom"]).optional(),
});

const LedgerBillMetaSchema = z.object({
  pausedByPeriod: PeriodPauseSchema.optional(),
  cardEligible: z.boolean().optional(),
  nextPayment: z.string().nullable().optional(),
  note: z.string().optional(),
});

const BasketSchema = z.object({
  id: z.string(),
  name: z.string(),
});

const PlannedAssetSchema = z.object({
  id: z.string(),
  basketId: z.string(),
  symbol: z.string(),
  weight: z.number(),
});

const CashFlowPlanPatchSchema = z.object({
  income: z.array(MoneyLineSchema).optional(),
  expenses: z.array(MoneyLineSchema).optional(),
  bills: z.array(RecurringBillSchema).optional(),
  ledgerBillMeta: z.record(z.string(), LedgerBillMetaSchema).optional(),
  customBills: z.array(RecurringBillSchema).optional(),
  reserve: z.number().optional(),
  requestedContribution: z.number().optional(),
  savingsBalance: z.number().optional(),
  savingsBalanceByPeriod: z.record(z.string(), z.number()).optional(),
  savingsRate: z.number().optional(),
});

const PortfolioPlanPatchSchema = z.object({
  baskets: z.array(BasketSchema).optional(),
  assets: z.array(PlannedAssetSchema).optional(),
  capital: z.number().optional(),
  returnRate: z.number().optional(),
  firstUsd: z.number().optional(),
  secondUsd: z.number().optional(),
  adjustmentUsd: z.number().optional(),
  usdRate: z.number().optional(),
});

export const ScenarioEditsSchema = z.object({
  cashFlow: CashFlowPlanPatchSchema.optional(),
  portfolio: PortfolioPlanPatchSchema.optional(),
});

const ScenarioEditsPayloadSchema = z.object({
  version: z.literal(1),
  pendingSync: z.boolean().optional(),
  edits: ScenarioEditsSchema,
});

export function parseScenarioEdits(raw: unknown): ScenarioEdits | null {
  const result = ScenarioEditsSchema.safeParse(raw);
  return result.success ? result.data : null;
}

export const getPlannerStorageKey = (userId: string) => `finly:planner:v1:${userId}`;
const getLegacyStorageKey = (userId: string) => `finly:end-to-end-portfolio:v1:${userId}`;
const getBillChecklistOpenKey = (userId: string) =>
  `finly:planner:bill-checklist-open:v1:${userId}`;

export function readBillChecklistOpen(userId: string): boolean {
  try {
    const raw = localStorage.getItem(getBillChecklistOpenKey(userId));
    if (raw === null) return false;
    const parsed: unknown = JSON.parse(raw);
    const result = z.boolean().safeParse(parsed);
    return result.success ? result.data : false;
  } catch {
    return false;
  }
}

export function persistBillChecklistOpen(userId: string, open: boolean): void {
  try {
    localStorage.setItem(getBillChecklistOpenKey(userId), JSON.stringify(open));
  } catch {
    // Ignore storage write errors (e.g., private browsing or quota limits)
  }
}

export function readPlannerEdits(userId: string): { edits: ScenarioEdits; storageError: boolean; pendingSync?: boolean } {
  const storageKey = getPlannerStorageKey(userId);
  const legacyStorageKey = getLegacyStorageKey(userId);
  try {
    const current = localStorage.getItem(storageKey);
    const legacy = current === null ? localStorage.getItem(legacyStorageKey) : null;
    const rawJson = current ?? legacy;
    if (rawJson === null) return { edits: {}, storageError: false };
    const parsedJson: unknown = JSON.parse(rawJson);
    const result = ScenarioEditsPayloadSchema.safeParse(parsedJson);
    if (!result.success) return { edits: {}, storageError: false };

    let storageError = false;
    if (legacy !== null) {
      try {
        localStorage.setItem(storageKey, legacy);
        localStorage.removeItem(legacyStorageKey);
      } catch {
        storageError = true;
      }
    }
    return { edits: result.data.edits, storageError, pendingSync: result.data.pendingSync };
  } catch {
    return { edits: {}, storageError: false };
  }
}

export function persistPlannerEdits(userId: string, next: ScenarioEdits, pendingSync = false): boolean {
  const storageKey = getPlannerStorageKey(userId);
  const legacyStorageKey = getLegacyStorageKey(userId);
  try {
    if (next.cashFlow || next.portfolio || pendingSync) {
      localStorage.setItem(storageKey, JSON.stringify({ version: 1, edits: next, pendingSync: pendingSync || undefined }));
    } else {
      localStorage.removeItem(legacyStorageKey);
      localStorage.removeItem(storageKey);
    }
    return true;
  } catch {
    return false;
  }
}
