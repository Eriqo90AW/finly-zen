import { A } from "@solidjs/router";
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show, untrack } from "solid-js";
import { Portal } from "solid-js/web";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../components/ui/tabs";
import { useAuth } from "../../../context/authContext";
import { useTopBarPeriodSlot } from "../../../context/topBarPeriodSlot";
import {
  benchmarkRows,
  benchmarkSymbols,
  defaultBenchmarkIndex,
  referencePeriod,
  referencePortfolioId,
  type ScenarioReaders,
} from "../../../data/plannerData";
import { state } from "../../../store";
import { initializeTransactions, setupTransactionListener } from "../../../store/transactionStore";
import { getDateRange, getLocalYmd } from "../../../utils/date";
import {
  applyScenarioEdits,
  calculateScenario,
  type CashFlowPlanEdits,
  type MoneyLine,
  type RecurringBill,
  type Scenario,
  type ScenarioEdits,
} from "../../../utils/planner";
import { getEffectiveBill, isLedgerBillPaid } from "../../../utils/plannerLedger";
import AnnualReturnCard from "../components/AnnualReturnCard";
import MonthlySurplusCard from "../components/MonthlySurplusCard";
import {
  actionClass,
  BarRows,
  BenchmarkColumns,
  BenchmarkPeriodList,
  benchmarkPercent,
  CashFlowAlluvial,
  cryptoColor,
  currency,
  focusClass,
  formatBillDate,
  numberClass,
  palette,
  percent,
  SectionGroup,
  sectionClass,
  subsectionHeadingClass,
  textLinkClass,
} from "../components/PlannerCharts";
import PlannerEditor, {
  getEditorLabel,
  type PlannerEditorKind,
} from "../components/PlannerEditor";
import YearlyPlanner from "../components/YearlyPlanner";
import RecurringBillsSection from "../components/RecurringBillsSection";
import { ledgerScenarioReaders } from "../data/plannerLedgerReaders";
import { defaultPlannerScenarioSync, type PlannerScenarioSync } from "../data/plannerScenarioData";
import { persistPlannerEdits, readPlannerEdits } from "../model/plannerStorage";

function PlannerScenario(props: {
  userId: string;
  defaults: Scenario;
  period: { start: string; end: string };
  isLedgerCashFlow: boolean;
  incomeBreakdown?: readonly MoneyLine[];
  periodTransactionCount?: number;
  refreshWarning?: string;
  onRetry?: () => void;
  expenseBreakdown?: string;
  scenarioSync?: PlannerScenarioSync;
}) {
  const initialStorage = readPlannerEdits(props.userId);
  const [storageError, setStorageError] = createSignal(initialStorage.storageError);
  const [syncError, setSyncError] = createSignal<string | null>(null);
  const [edits, setEdits] = createSignal<ScenarioEdits>(initialStorage.edits);
  const [selectedBasket, selectBasket] = createSignal<string>();
  const [benchmarkIndex, setBenchmarkIndex] = createSignal(defaultBenchmarkIndex);
  const [editor, setEditor] = createSignal<PlannerEditorKind>();
  let editorTrigger: HTMLButtonElement | undefined;
  let mounted = true;
  let mutationSeq = 0;
  let lastSyncedAt = 0;
  let saveInFlight = false;
  let pendingSave: ScenarioEdits | null = initialStorage.pendingSync ? initialStorage.edits : null;
  const sync = () => props.scenarioSync ?? defaultPlannerScenarioSync;

  async function flushSaveToAccount() {
    if (saveInFlight || pendingSave === null) return;
    saveInFlight = true;
    const targetUserId = props.userId;

    try {
      while (pendingSave !== null) {
        const payload = pendingSave;
        pendingSave = null;
        try {
          await sync().save(targetUserId, payload);
          if (!mounted || props.userId !== targetUserId) return;
          if (pendingSave === null) setStorageError(!persistPlannerEdits(targetUserId, payload));
          setSyncError(null);
          lastSyncedAt = Date.now();
        } catch {
          if (!mounted || props.userId !== targetUserId) return;
          if (pendingSave === null) {
            pendingSave = payload;
          }
          setSyncError("Couldn’t sync your scenario to your account. Changes are saved on this device.");
          break;
        }
      }
    } finally {
      saveInFlight = false;
    }
  }

  async function loadFromAccount(force = false) {
    const targetUserId = props.userId;
    if (!force && Date.now() - lastSyncedAt < 30_000) return;
    if (saveInFlight || pendingSave !== null || untrack(editor)) return;

    const seqAtStart = mutationSeq;
    try {
      const remoteEdits = await sync().load(targetUserId, untrack(edits));
      if (!mounted || props.userId !== targetUserId) return;
      if (mutationSeq !== seqAtStart || saveInFlight || pendingSave !== null) return;

      setEdits(remoteEdits);
      persistPlannerEdits(targetUserId, remoteEdits);
      setSyncError(null);
      lastSyncedAt = Date.now();
    } catch {
      if (!mounted || props.userId !== targetUserId) return;
      setSyncError("Couldn’t sync your scenario from your account. Showing local data.");
    }
  }

  function retrySync() {
    if (pendingSave !== null) {
      void flushSaveToAccount();
    } else {
      void loadFromAccount(true);
    }
  }

  onMount(() => {
    retrySync();

    if (typeof window === "undefined" || typeof document === "undefined") return;
    const handleFocus = () => {
      void loadFromAccount(false);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadFromAccount(false);
      }
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    onCleanup(() => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    });
  });

  onCleanup(() => {
    mounted = false;
  });

  function finishEditing() {
    setEditor(undefined);
    editorTrigger?.focus();
    editorTrigger = undefined;
  }

  const editButton = (section: PlannerEditorKind) => (
    <button
      type="button"
      aria-label={getEditorLabel(section, props.isLedgerCashFlow)}
      aria-haspopup="dialog"
      aria-controls="planner-editor"
      class={`group/edit-button absolute right-1 top-4 z-10 grid size-11 cursor-pointer place-items-center rounded-lg text-earth [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/editor:opacity-100 group-focus-within/editor:opacity-100 ${focusClass}`}
      onClick={(event) => {
        editorTrigger = event.currentTarget;
        setEditor(section);
      }}
    >
      <span
        aria-hidden="true"
        class="grid size-7 place-items-center rounded-md group-hover/edit-button:bg-forest/10 group-hover/edit-button:text-forest"
      >
        <span class="material-icons !text-[15px]">edit</span>
      </span>
    </button>
  );

  const storageWarning = () => (
    <p role="alert" class="rounded-lg bg-[#fff1f2] px-4 py-3 text-sm text-[#991b1b]">
      This browser couldn’t save your scenario. Your edits are still visible here.
    </p>
  );

  const periodKey = () => `${props.period.start}/${props.period.end}`;
  const scenario = createMemo(() =>
    applyScenarioEdits(props.defaults, edits(), {
      isLedgerCashFlow: props.isLedgerCashFlow,
      periodKey: periodKey(),
    }),
  );
  const cash = () => scenario().cashFlow;
  const portfolio = () => scenario().portfolio;
  const result = createMemo(() => calculateScenario(scenario()));
  const activeBasket = () => result().baskets.find((basket) => basket.id === selectedBasket());
  const visibleAssets = () =>
    result().assets.filter((asset) => !activeBasket() || asset.basketId === activeBasket()?.id);
  const basketColors = createMemo(
    () =>
      new Map(
        result().baskets.map(
          (basket, index) =>
            [basket.id, basket.id === "crypto" ? cryptoColor : palette[index % palette.length]] as const,
        ),
      ),
  );
  const totalReturnCapital = () => portfolio().capital + result().target;
  const fundProgress = () =>
    result().target ? Math.round((cash().savingsBalance / result().target) * 1000) / 10 : 0;
  const benchmark = () => benchmarkRows[benchmarkIndex()];
  const donut = () => {
    if (result().overallocated || result().totalWeight === 0) return "#e8f1ea";
    let start = 0;
    const slices = result().baskets.map((basket) => {
      const from = start;
      start += basket.weight;
      return `${basketColors().get(basket.id)} ${from}% ${start}%`;
    });
    slices.push(`#e8f1ea ${start}% 100%`);
    return `conic-gradient(${slices.join(", ")})`;
  };

  function persistEdits(next: ScenarioEdits, requireStorage = false) {
    if (persistPlannerEdits(props.userId, next, true)) {
      setEdits(next);
      setStorageError(false);
      mutationSeq++;
      pendingSave = next;
      void flushSaveToAccount();
      return true;
    }
    if (!requireStorage) {
      setEdits(next);
      mutationSeq++;
      pendingSave = next;
      void flushSaveToAccount();
    }
    setStorageError(true);
    return false;
  }

  function saveEditor(patch: ScenarioEdits) {
    const next = { ...edits() };
    if (patch.cashFlow) {
      next.cashFlow = {
        ...next.cashFlow,
        ...patch.cashFlow,
        ...(patch.cashFlow.ledgerBillMeta
          ? {
              ledgerBillMeta: {
                ...next.cashFlow?.ledgerBillMeta,
                ...patch.cashFlow.ledgerBillMeta,
              },
            }
          : {}),
        ...(patch.cashFlow.savingsBalanceByPeriod
          ? {
              savingsBalanceByPeriod: {
                ...next.cashFlow?.savingsBalanceByPeriod,
                ...patch.cashFlow.savingsBalanceByPeriod,
              },
            }
          : {}),
      };
    }
    if (patch.portfolio) next.portfolio = { ...next.portfolio, ...patch.portfolio };
    return persistEdits(next, true);
  }

  const editCash = (patch: CashFlowPlanEdits) =>
    persistEdits({ ...edits(), cashFlow: { ...edits().cashFlow, ...patch } });

  const editBill = (id: string, patch: Partial<RecurringBill>) => {
    if (props.isLedgerCashFlow) {
      const customBills = (
        edits().cashFlow?.customBills ??
        cash().bills.filter((bill) => bill.source === "custom")
      ).map((bill) => (bill.id === id ? { ...bill, ...patch } : bill));
      return editCash({ customBills });
    }
    return editCash({
      bills: cash().bills.map((bill) => (bill.id === id ? { ...bill, ...patch } : bill)),
    });
  };

  const isReferencePeriod = () =>
    !props.isLedgerCashFlow &&
    props.period.start === referencePeriod.start &&
    props.period.end === referencePeriod.end;
  const billPaid = (bill: RecurringBill) => {
    if (props.isLedgerCashFlow) {
      return isLedgerBillPaid(bill, periodKey());
    }
    return isReferencePeriod() ? bill.checked : !!bill.paidByPeriod?.[periodKey()];
  };
  const effectiveBill = (bill: RecurringBill) => getEffectiveBill(bill, periodKey(), billPaid(bill));
  const toggleBillPause = (bill: RecurringBill) => {
    const status = effectiveBill(bill).status;
    if (status === "paid") return false;
    const pausedByPeriod = { ...bill.pausedByPeriod };
    if (status === "paused") delete pausedByPeriod[periodKey()];
    else pausedByPeriod[periodKey()] = true;

    if (bill.source === "ledger") {
      return saveEditor({ cashFlow: { ledgerBillMeta: {
        [bill.id]: { ...edits().cashFlow?.ledgerBillMeta?.[bill.id], pausedByPeriod },
      } } });
    }
    const updated = (item: RecurringBill) => item.id === bill.id ? { ...item, pausedByPeriod } : item;
    return saveEditor({ cashFlow: props.isLedgerCashFlow
      ? { customBills: cash().bills.filter((item) => item.source === "custom").map(updated) }
      : { bills: cash().bills.map(updated) } });
  };
  const setBillPaid = (bill: RecurringBill, checked: boolean) => {
    if (props.isLedgerCashFlow) {
      if (bill.source === "ledger") return true;
      return editBill(bill.id, { paidByPeriod: { ...bill.paidByPeriod, [periodKey()]: checked } });
    }
    return editBill(
      bill.id,
      isReferencePeriod()
        ? { checked }
        : { paidByPeriod: { ...bill.paidByPeriod, [periodKey()]: checked } },
    );
  };
  const toggleBillCardEligible = (bill: RecurringBill, cardEligible: boolean) => {
    if (props.isLedgerCashFlow && bill.source === "ledger") {
      const existingMeta = edits().cashFlow?.ledgerBillMeta?.[bill.id];
      return saveEditor({
        cashFlow: {
          ledgerBillMeta: {
            [bill.id]: {
              ...existingMeta,
              cardEligible,
              nextPayment: bill.nextPayment ?? null,
            },
          },
        },
      });
    }
    if (props.isLedgerCashFlow) {
      const customBills = (
        edits().cashFlow?.customBills ??
        cash().bills.filter((item) => item.source === "custom")
      ).map((item) => (item.id === bill.id ? { ...item, cardEligible } : item));
      return saveEditor({ cashFlow: { customBills } });
    }
    return saveEditor({
      cashFlow: {
        bills: cash().bills.map((item) =>
          item.id === bill.id ? { ...item, cardEligible } : item,
        ),
      },
    });
  };
  const saveInlineBill = (
    bill: RecurringBill,
    isNew: boolean,
    paidInPeriod: boolean,
    period: { start: string; end: string },
  ) => {
    const savedPeriodKey = `${period.start}/${period.end}`;
    if (props.isLedgerCashFlow && bill.source === "ledger") {
      const existingMeta = edits().cashFlow?.ledgerBillMeta?.[bill.id];
      return saveEditor({
        cashFlow: {
          ledgerBillMeta: {
            [bill.id]: {
              ...existingMeta,
              cardEligible: bill.cardEligible,
              nextPayment: bill.nextPayment ?? null,
            },
          },
        },
      });
    }
    if (props.isLedgerCashFlow) {
      const updatedBill: RecurringBill = {
        ...bill,
        source: "custom",
        paidByPeriod: { ...bill.paidByPeriod, [savedPeriodKey]: paidInPeriod },
      };
      const existingCustom =
        edits().cashFlow?.customBills ??
        cash().bills.filter((item) => item.source === "custom");
      const customBills = isNew
        ? [...existingCustom, updatedBill]
        : existingCustom.map((item) => (item.id === updatedBill.id ? updatedBill : item));
      return saveEditor({ cashFlow: { customBills } });
    }
    const updatedBill: RecurringBill = period.start === referencePeriod.start && period.end === referencePeriod.end
      ? { ...bill, checked: paidInPeriod }
      : { ...bill, paidByPeriod: { ...bill.paidByPeriod, [savedPeriodKey]: paidInPeriod } };
    const bills = isNew
      ? [...cash().bills, updatedBill]
      : cash().bills.map((item) => (item.id === updatedBill.id ? updatedBill : item));
    return saveEditor({ cashFlow: { bills } });
  };
  const removeInlineBill = (id: string) => {
    if (props.isLedgerCashFlow) {
      const existingCustom =
        edits().cashFlow?.customBills ??
        cash().bills.filter((item) => item.source === "custom");
      return saveEditor({
        cashFlow: { customBills: existingCustom.filter((item) => item.id !== id) },
      });
    }
    return saveEditor({
      cashFlow: { bills: cash().bills.filter((item) => item.id !== id) },
    });
  };

  return (
    <div class="grid min-w-0 grid-cols-1 gap-5 pb-16 font-outfit">
      <Show when={storageError() && !editor()}>{storageWarning()}</Show>
      <Show when={!editor() && syncError()}>
        {(message) => (
          <div
            role="alert"
            class="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#fff1f2] px-4 py-3 text-sm text-[#991b1b]"
          >
            <span>{message()}</span>
            <button
              type="button"
              class={`cursor-pointer rounded-md border border-[#991b1b]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#991b1b] hover:bg-[#fee2e2] ${focusClass}`}
              onClick={retrySync}
            >
              Retry
            </button>
          </div>
        )}
      </Show>
      <Show when={props.refreshWarning && !editor()}>
        {(message) => (
          <div
            role="alert"
            class="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#fff1f2] px-4 py-3 text-sm text-[#991b1b]"
          >
            <span>Couldn’t refresh transactions: {message()}</span>
            <Show when={props.onRetry}>
              {(retry) => (
                <button
                  type="button"
                  class={`cursor-pointer rounded-md border border-[#991b1b]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#991b1b] hover:bg-[#fee2e2] ${focusClass}`}
                  onClick={() => retry()()}
                >
                  Retry
                </button>
              )}
            </Show>
          </div>
        )}
      </Show>
      <section aria-labelledby="planner-dashboard" class="grid min-w-0 gap-6">
        <h2 id="planner-dashboard" class="sr-only">
          Dashboard
        </h2>
        <div class="grid min-w-0 items-center gap-6 xl:grid-cols-[minmax(0,1.28fr)_minmax(0,1fr)]">
          <section
            aria-labelledby="scenario-flow"
            class="relative group/editor grid min-w-0 grid-cols-1 content-start gap-4"
          >
            {editButton("cashFlow")}
            <header class="flex flex-wrap items-start justify-between gap-3 pr-10">
              <div>
                <h3 id="scenario-flow" class={subsectionHeadingClass}>
                  Monthly cash flow
                </h3>
                <p class="mt-0.5 text-xs font-medium text-earth">
                  {formatBillDate(props.period.start)} – {formatBillDate(props.period.end)}
                </p>
              </div>
              <A href="/#recent-transactions" class={textLinkClass}>
                See Transactions
              </A>
            </header>
            <Show when={props.isLedgerCashFlow && props.periodTransactionCount === 0}>
              <p
                role="status"
                class="rounded-xl border border-ochre/25 bg-sand/85 px-4 py-2.5 text-sm text-cedar-dark"
              >
                No transactions recorded for this period.
              </p>
            </Show>
            <CashFlowAlluvial
              income={result().income}
              incomeBreakdown={props.incomeBreakdown}
              expense={result().expenses}
              reserve={cash().reserve}
              surplus={result().surplus}
            />
          </section>

          <MonthlySurplusCard
            editButton={editButton("allocation")}
            available={result().available}
            emergencyContribution={result().emergencyContribution}
            contribution={result().contribution}
            requestedContribution={cash().requestedContribution}
            savingsBalance={cash().savingsBalance}
            target={result().target}
            fundProgress={fundProgress()}
          />
        </div>

        <RecurringBillsSection
          userId={props.userId}
          bills={cash().bills}
          period={props.period}
          isLedgerCashFlow={props.isLedgerCashFlow}
          billPaid={billPaid}
          effectiveBill={effectiveBill}
          onTogglePause={toggleBillPause}
          onTogglePaid={setBillPaid}
          onToggleCardEligible={toggleBillCardEligible}
          onSaveBill={saveInlineBill}
          onRemoveBill={removeInlineBill}
        />

        <section
          aria-labelledby="scenario-portfolio"
          class={`${sectionClass} relative group/editor`}
        >
          {editButton("portfolio")}
          <header class="pr-12 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 id="scenario-portfolio" class={subsectionHeadingClass}>
                Portfolio allocation
              </h3>
              <p class="mt-1 text-sm text-earth">
                {currency(portfolio().capital)} starting capital · Pluang
              </p>
            </div>
            <A href="/portfolio#portfolio-list" class={textLinkClass}>
              See Portfolio
            </A>
          </header>
          <div class="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div class="grid min-w-0 content-start items-center gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
              <div
                class="mx-auto grid size-32 shrink-0 place-items-center rounded-full"
                style={{ background: donut() }}
              >
                <div class="grid size-[76%] place-content-center rounded-full bg-white text-center">
                  <span class={`${numberClass} text-3xl text-forest`}>
                    {percent(result().totalWeight)}
                  </span>
                  <span class="text-[10px] text-earth">Target weight</span>
                </div>
              </div>
              <div class="grid divide-y divide-forest/10">
                <For each={result().baskets}>
                  {(basket) => (
                    <button
                      type="button"
                      class={`grid min-h-11 min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 rounded-md px-2 py-2 text-left text-sm text-forest hover:bg-white aria-pressed:bg-sage aria-pressed:font-bold ${focusClass}`}
                      aria-pressed={activeBasket()?.id === basket.id}
                      onClick={() =>
                        selectBasket(activeBasket()?.id === basket.id ? undefined : basket.id)
                      }
                    >
                      <span class="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          class="size-2.5 shrink-0 rounded-full"
                          style={{ background: basketColors().get(basket.id) }}
                        />
                        <span class="wrap-anywhere">{basket.name}</span>
                      </span>
                      <span class="wrap-anywhere text-right font-semibold tabular-nums">
                        {percent(basket.weight)} · {currency(basket.capital)}
                      </span>
                    </button>
                  )}
                </For>
              </div>
            </div>
            <div class="min-w-0 border-t border-forest/15 pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
              <div class="mb-3 flex items-center justify-between gap-2">
                <p class="text-sm font-semibold text-forest">
                  {activeBasket()?.name ?? "Asset contributions"}{" "}
                  <span class="font-normal text-earth">/ month</span>
                </p>
                <Show when={activeBasket()}>
                  <button
                    type="button"
                    class={actionClass}
                    onClick={() => selectBasket(undefined)}
                  >
                    All assets
                  </button>
                </Show>
              </div>
              <Show
                when={visibleAssets().length > 0}
                fallback={<p class="text-sm text-earth">No assets in this view.</p>}
              >
                <BarRows
                  cumulative
                  scaleMax={100}
                  rows={visibleAssets().map((asset) => ({
                    label: `${asset.symbol} · ${percent(asset.weight)}`,
                    value: asset.weight,
                    display: currency(asset.monthly),
                    color: basketColors().get(asset.basketId),
                  }))}
                />
              </Show>
            </div>
          </div>
          <Show when={result().overallocated}>
            <p role="status" class="rounded-lg bg-[#f8ece6] p-3 text-sm text-[#8a4338]">
              Targets total {percent(result().totalWeight)}. Reduce the total to 100% or less to
              calculate allocations.
            </p>
          </Show>
          <Show when={!result().overallocated && result().totalWeight < 100}>
            <p role="status" class="text-sm text-earth">
              Unallocated · {currency(result().unallocatedCapital)} starting capital ·{" "}
              {currency(result().unallocatedMonthly)}/month
            </p>
          </Show>
          <SectionGroup label="Allocation table">
            <div
              class={`overflow-x-auto rounded-xl border border-forest/15 bg-white ${focusClass}`}
              tabindex={0}
              role="region"
              aria-label="Asset allocation table"
            >
              <table class="w-full min-w-[34rem] border-separate border-spacing-0 text-sm tabular-nums">
                <thead class="text-forest">
                  <tr>
                    <th
                      scope="col"
                      class="sticky left-0 z-10 w-32 border-b border-r border-forest/15 bg-sage px-4 py-3 text-left sm:w-44"
                    >
                      Asset
                    </th>
                    <th
                      scope="col"
                      class="border-b border-forest/15 bg-sage px-4 py-3 text-right"
                    >
                      Target
                    </th>
                    <th
                      scope="col"
                      class="border-b border-forest/15 bg-sage px-4 py-3 text-right"
                    >
                      Starting capital
                    </th>
                    <th
                      scope="col"
                      class="border-b border-forest/15 bg-forest px-4 py-3 text-right text-white"
                    >
                      Monthly contribution
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <For each={result().assets}>
                    {(asset) => (
                      <tr class="group">
                        <th
                          scope="row"
                          class="sticky left-0 z-10 max-w-32 wrap-anywhere border-b border-r border-forest/15 bg-white px-4 py-3 text-left font-semibold text-forest group-hover:bg-page-bg"
                        >
                          {asset.symbol}
                        </th>
                        <td class="whitespace-nowrap border-b border-forest/15 px-4 py-3 text-right text-earth group-hover:bg-page-bg">
                          {percent(asset.weight)}
                        </td>
                        <td class="whitespace-nowrap border-b border-forest/15 px-4 py-3 text-right text-forest group-hover:bg-page-bg">
                          {currency(asset.capital)}
                        </td>
                        <td class="whitespace-nowrap border-b border-forest/15 bg-sage/50 px-4 py-3 text-right font-semibold text-forest group-hover:bg-sage">
                          {currency(asset.monthly)}
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
                <tfoot class="bg-sage font-bold text-forest">
                  <tr>
                    <th
                      scope="row"
                      class="sticky left-0 z-10 border-r border-forest/15 bg-sage px-4 py-3 text-left"
                    >
                      Total allocated
                    </th>
                    <td class="whitespace-nowrap px-4 py-3 text-right">
                      {percent(result().totalWeight)}
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right">
                      {currency(portfolio().capital - result().unallocatedCapital)}
                    </td>
                    <td class="whitespace-nowrap bg-[#d4e8d9] px-4 py-3 text-right">
                      {currency(result().contribution - result().unallocatedMonthly)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </SectionGroup>
        </section>

        <div class="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:gap-5">
          <AnnualReturnCard
            editButton={editButton("returns")}
            annualReturn={result().annualReturn}
            totalReturnCapital={totalReturnCapital()}
            savingsRate={cash().savingsRate}
            savingsReturn={result().savingsReturn}
            portfolioReturnRate={portfolio().returnRate}
            portfolioReturn={result().portfolioReturn}
            balanceReturn={result().balanceReturn}
          />
          <section aria-labelledby="scenario-benchmark" class={sectionClass}>
            <h3 id="scenario-benchmark" class={subsectionHeadingClass}>
              Historical benchmark
            </h3>
            <div class="@container min-w-0 overflow-hidden rounded-xl border border-forest/20 bg-[#f8f8f2]">
              <div class="grid min-w-0 @min-[30rem]:grid-cols-[10rem_minmax(0,1fr)]">
                <BenchmarkPeriodList selected={benchmarkIndex()} onSelect={setBenchmarkIndex} />
                <BenchmarkColumns
                  period={benchmark().period}
                  rows={benchmarkSymbols.map((symbol, index) => {
                    const value = benchmark().returns[index];
                    return {
                      label: symbol,
                      value,
                      display: benchmarkPercent(value),
                      color:
                        value === null
                          ? undefined
                          : symbol === "BTC"
                            ? cryptoColor
                            : value >= 0
                              ? palette[index]
                              : undefined,
                    };
                  })}
                />
              </div>
            </div>
          </section>
        </div>

        <section aria-labelledby="scenario-benchmark-table" class={sectionClass}>
          <header>
            <h3 id="scenario-benchmark-table" class={subsectionHeadingClass}>
              Benchmark table
            </h3>
            <p class="mt-1 text-sm text-earth">
              Annual, cumulative, and trailing returns · 2021–2026 YTD
            </p>
          </header>
          <div
            class={`relative overflow-x-auto rounded-xl border border-forest/15 bg-white ${focusClass}`}
            tabindex={0}
            role="region"
            aria-label="Historical benchmark table"
          >
            <table class="w-full min-w-[38rem] border-separate border-spacing-0 text-sm tabular-nums">
              <thead class="text-forest">
                <tr>
                  <th
                    scope="col"
                    class="sticky left-0 z-10 w-40 border-b border-r border-forest/15 bg-sage px-4 py-3 text-left sm:w-52"
                  >
                    Period
                  </th>
                  <For each={benchmarkSymbols}>
                    {(symbol, index) => (
                      <th
                        scope="col"
                        class="border-b border-forest/15 px-4 py-3 text-right"
                        classList={{
                          "bg-forest text-white": index() === 0,
                          "bg-sage": index() !== 0,
                        }}
                      >
                        {symbol}
                      </th>
                    )}
                  </For>
                </tr>
              </thead>
              <tbody>
                <For each={benchmarkRows}>
                  {(row) => {
                    const isSummary = /^(Total|CAGR) /.test(row.period);
                    const numericReturns = row.returns.filter(
                      (value): value is number => value !== null,
                    );
                    const highestReturn =
                      numericReturns.length > 0 ? Math.max(...numericReturns) : null;
                    return (
                      <tr
                        class="group"
                        classList={{ "bg-page-bg font-semibold": isSummary, "bg-white": !isSummary }}
                      >
                        <th
                          scope="row"
                          class="sticky left-0 z-10 border-r border-forest/15 px-4 py-3 text-left leading-snug text-forest group-hover:bg-sage border-b group-last:border-b-0"
                          classList={{
                            "bg-page-bg font-semibold": isSummary,
                            "bg-white font-medium": !isSummary,
                          }}
                        >
                          {row.period}
                        </th>
                        <For each={row.returns}>
                          {(value, index) => {
                            const isHighest =
                              value !== null && highestReturn !== null && value === highestReturn;
                            return (
                              <td
                                class="whitespace-nowrap border-forest/15 px-4 py-3 text-right border-b group-last:border-b-0"
                                classList={{
                                  "bg-[#d4e8d9] font-bold": isHighest,
                                  "group-hover:bg-sage": !isHighest,
                                  "bg-sage/50 font-semibold": index() === 0 && !isHighest,
                                  "text-forest": value !== null && value > 0,
                                  "text-[#991b1b]": value !== null && value < 0,
                                  "text-earth": value === null || value === 0,
                                }}
                              >
                                {benchmarkPercent(value)}
                                <Show when={isHighest}>
                                  <span class="sr-only"> Highest return</span>
                                </Show>
                              </td>
                            );
                          }}
                        </For>
                      </tr>
                    );
                  }}
                </For>
              </tbody>
            </table>
          </div>
        </section>
      </section>

      <Show when={editor()} keyed>
        {(kind) => (
          <PlannerEditor
            kind={kind}
            scenario={scenario()}
            period={props.period}
            isLedgerCashFlow={props.isLedgerCashFlow}
            expenseBreakdown={
              props.isLedgerCashFlow || edits().cashFlow?.expenses
                ? undefined
                : props.expenseBreakdown
            }
            save={saveEditor}
            close={finishEditing}
          />
        )}
      </Show>
    </div>
  );
}

export function PlannerView(props: {
  userId: string;
  readers: ScenarioReaders;
  scenarioSync?: PlannerScenarioSync;
}) {
  const activePeriod = createMemo(() => {
    const { start, end } = getDateRange(state.ui.currentMonth, state.ui.datePeriod);
    return { start: getLocalYmd(start), end: getLocalYmd(end) };
  });
  const cash = createMemo(() => props.readers.cashFlow(props.userId, activePeriod()));
  const portfolio = createMemo(() => props.readers.portfolio(props.userId, referencePortfolioId));
  const ready = createMemo(() => {
    const cashSource = cash();
    const portfolioSource = portfolio();
    if (cashSource.status !== "ready" || portfolioSource.status !== "ready") return;
    return { cashSource, portfolioSource };
  });
  const errorSource = () => {
    const cashSource = cash();
    if (cashSource.status === "error") return cashSource;
    const portfolioSource = portfolio();
    if (portfolioSource.status === "error") return portfolioSource;
    return undefined;
  };
  return (
    <Show
      when={ready()}
      fallback={
        <div class="grid min-w-0 grid-cols-1 gap-4 pt-2 font-outfit">
          <Show
            when={errorSource()}
            fallback={
              <p role="status" class="rounded-xl bg-sage p-4 text-sm text-forest">
                {cash().status === "loading" || portfolio().status === "loading"
                  ? "Loading scenario…"
                  : "Scenario data is unavailable."}
              </p>
            }
          >
            {(err) => (
              <div
                role="alert"
                class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#fff1f2] p-4 text-sm text-[#991b1b]"
              >
                <span>{err().message}</span>
                <Show when={err().retry}>
                  {(retry) => (
                    <button
                      type="button"
                      class={`cursor-pointer rounded-lg border border-[#991b1b]/30 bg-white px-3 py-2 text-sm font-semibold text-[#991b1b] hover:bg-[#fee2e2] ${focusClass}`}
                      onClick={() => retry()()}
                    >
                      Retry
                    </button>
                  )}
                </Show>
              </div>
            )}
          </Show>
        </div>
      }
    >
      {(data) => (
        <PlannerScenario
          userId={props.userId}
          defaults={{
            cashFlow: data().cashSource.data.inputs,
            portfolio: data().portfolioSource.data.inputs,
          }}
          period={activePeriod()}
          isLedgerCashFlow={data().cashSource.source === "ledger"}
          incomeBreakdown={data().cashSource.data.incomeBreakdown}
          periodTransactionCount={data().cashSource.data.periodTransactionCount}
          refreshWarning={data().cashSource.data.warning}
          onRetry={data().cashSource.data.retry}
          expenseBreakdown={data().cashSource.data.referenceExpenseBreakdown}
          scenarioSync={props.scenarioSync}
        />
      )}
    </Show>
  );
}

export function PlannerPage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  createEffect(() => {
    if (isAuthenticated() && !isLoading() && user()?.id) {
      void initializeTransactions();
      setupTransactionListener();
    }
  });
  return (
    <Show when={user()?.id} keyed>
      {(userId) => <PlannerTabs userId={userId} />}
    </Show>
  );
}

function PlannerTabs(props: { userId: string }) {
  const slot = useTopBarPeriodSlot();
  const [tab, setTab] = createSignal("monthly");
  const [yearlyOpened, setYearlyOpened] = createSignal(false);
  const renderTabs = () => (
    <TabsList aria-label="Planner view" class="flex h-7 shrink-0 rounded-lg p-0.5 lg:h-9 lg:rounded-xl lg:p-1">
      <TabsTrigger value="monthly" class="h-full rounded-md px-2 py-0 text-[11px] lg:text-xs">Monthly</TabsTrigger>
      <TabsTrigger value="yearly" class="h-full rounded-md px-2 py-0 text-[11px] lg:text-xs">Yearly</TabsTrigger>
    </TabsList>
  );
  return (
    <div class="w-full min-w-0 font-outfit">
      <Tabs value={tab()} onChange={value => {
        setTab(value);
        if (value === "yearly") setYearlyOpened(true);
      }}>
        {slot ? (
          <Show when={slot.target()}>
            {(target) => <Portal mount={target()}>{renderTabs()}</Portal>}
          </Show>
        ) : renderTabs()}
        <TabsContent class="mt-0" value="monthly" forceMount hidden={tab() !== "monthly"}>
          <PlannerView userId={props.userId} readers={ledgerScenarioReaders} />
        </TabsContent>
        <TabsContent class="mt-0" value="yearly" forceMount hidden={tab() !== "yearly"}>
          <Show when={yearlyOpened()}><YearlyPlanner /></Show>
        </TabsContent>
      </Tabs>
    </div>
  );
}
