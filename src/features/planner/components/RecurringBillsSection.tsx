import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { applyMoneyInput, formatMoneyValue } from "../../../utils/format";
import {
  parseNextPaymentDay,
  resolveNextPaymentDate,
  type RecurringBill,
} from "../../../utils/planner";
import type { getEffectiveBill } from "../../../utils/plannerLedger";
import { persistBillChecklistOpen, readBillChecklistOpen } from "../model/plannerStorage";
import RecurringMatchDialog from "./RecurringMatchDialog";
import { editorFocus } from "./EditorFields";
import {
  currency,
  focusClass,
  formatBillDate,
  sectionClass,
  subsectionHeadingClass,
} from "./PlannerCharts";

export interface RecurringBillsSectionProps {
  userId: string;
  bills: RecurringBill[];
  period: { start: string; end: string };
  isLedgerCashFlow: boolean;
  billPaid: (bill: RecurringBill) => boolean;
  effectiveBill: (bill: RecurringBill) => ReturnType<typeof getEffectiveBill>;
  onTogglePause: (bill: RecurringBill) => boolean;
  onTogglePaid: (bill: RecurringBill, checked: boolean) => boolean;
  onToggleCardEligible: (bill: RecurringBill, cardEligible: boolean) => boolean;
  onSaveBill: (
    bill: RecurringBill,
    isNew: boolean,
    paidInPeriod: boolean,
    period: RecurringBillsSectionProps["period"],
  ) => boolean;
  onRemoveBill: (id: string) => boolean;
}

interface RowDraft {
  id: string;
  isNew: boolean;
  isSynced: boolean;
  label: string;
  amountRaw: string;
  amount: number;
  lastPaid: string | null;
  nextPaymentRaw: string;
  cardEligible: boolean;
  paidInPeriod: boolean;
  period: RecurringBillsSectionProps["period"];
  baseBill?: RecurringBill;
}

interface RowErrors {
  label?: string;
  amount?: string;
  nextPayment?: string;
}

function parseNextPaymentInput(raw: string): { value: string | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null };
  if (!/^\d+$/.test(trimmed)) {
    return { value: null, error: "Enter a day from 1 to 31." };
  }
  const day = Number(trimmed);
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    return { value: null, error: "Enter a day from 1 to 31." };
  }
  return { value: String(day) };
}

const inlineInput =
  "min-h-11 w-full min-w-0 rounded-lg border border-[#78877c] bg-white px-2.5 py-1.5 text-sm text-forest aria-invalid:border-[#991b1b] " +
  editorFocus;
const inlineButton =
  "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg px-2.5 py-1.5 text-xs font-semibold text-forest hover:bg-sage disabled:cursor-default disabled:opacity-50 " +
  editorFocus;
const rowActionButton =
  "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-current/15 disabled:cursor-default disabled:opacity-50 " +
  editorFocus;

function parseWholeRupiah(raw: string): { value?: number; error?: string } {
  const trimmed = raw.trim().replace(/^Rp\s*/i, "");
  if (!trimmed) return { error: "Enter an amount." };
  if (!/^-?\d[\d.]*$/.test(trimmed) || trimmed.includes("..")) {
    return { error: "Enter a whole rupiah amount, e.g. 150.000." };
  }
  const value = Number(trimmed.replaceAll(".", ""));
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    return { error: "Enter a whole rupiah amount, e.g. 150.000." };
  }
  if (value < 0 || value > 1e12) {
    return { error: "Enter a value from Rp0 to Rp1.000.000.000.000." };
  }
  return { value: value === 0 ? 0 : value };
}

export default function RecurringBillsSection(props: RecurringBillsSectionProps) {
  const [editing, setEditing] = createSignal<RowDraft>();
  const [errors, setErrors] = createSignal<RowErrors>({});
  const [storageError, setStorageError] = createSignal(false);
  const [checklistOpen, setChecklistOpen] = createSignal(readBillChecklistOpen(props.userId));
  let checklistDetails!: HTMLDetailsElement;

  createEffect(() => {
    setChecklistOpen(readBillChecklistOpen(props.userId));
  });

  function updateChecklistOpen(open: boolean) {
    setChecklistOpen(open);
    persistBillChecklistOpen(props.userId, open);
  }

  const [choosingAdd, setChoosingAdd] = createSignal(false);
  const [review, setReview] = createSignal<{ removeName?: string }>();
  let reviewTrigger: HTMLButtonElement | undefined;

  function closeReview() {
    setReview(undefined);
    if (reviewTrigger?.isConnected) reviewTrigger.focus();
    else focusId("add-recurring-bill");
    reviewTrigger = undefined;
  }

  const billColumns = {
    name: { label: "Bill", descending: false, value: (bill: RecurringBill) => bill.label },
    amount: { label: "Amount", descending: true, value: (bill: RecurringBill) => props.effectiveBill(bill).amount },
    lastPaid: {
      label: "Last paid",
      descending: true,
      value: (bill: RecurringBill) => bill.lastPaid ?? null,
    },
    nextPayment: {
      label: "Next payment",
      descending: false,
      value: (bill: RecurringBill) =>
        resolveNextPaymentDate(bill.nextPayment, props.period, props.billPaid(bill)),
    },
    card: {
      label: "Card",
      descending: true,
      value: (bill: RecurringBill) => Number(bill.cardEligible),
    },
    status: {
      label: "Paid this period",
      descending: false,
      value: (bill: RecurringBill) => Number(props.effectiveBill(bill).status !== "unpaid"),
    },
  };
  type BillColumn = keyof typeof billColumns;

  const [billSort, setBillSort] = createSignal<{ column: BillColumn; descending: boolean }>({
    column: "amount",
    descending: true,
  });

  const sortBillsBy = (column: BillColumn) =>
    setBillSort((current) => ({
      column,
      descending: current.column === column ? !current.descending : billColumns[column].descending,
    }));

  const sortedBillIds = createMemo(() => {
    const { column, descending } = billSort();
    const { value } = billColumns[column];
    return [...props.bills]
      .sort((a, b) => {
        const left = value(a);
        const right = value(b);
        if (left === null) return right === null ? 0 : 1;
        if (right === null) return -1;
        const order =
          typeof left === "number" && typeof right === "number"
            ? left - right
            : String(left).localeCompare(String(right));
        return descending ? -order : order;
      })
      .map((bill) => bill.id);
  });

  const billTotals = createMemo(() => {
    let eligible = 0;
    let ineligible = 0;
    let paidCount = 0;
    let remaining = 0;
    for (const bill of props.bills) {
      const { status, amount } = props.effectiveBill(bill);
      if (bill.cardEligible) eligible += amount;
      else ineligible += amount;
      if (status === "unpaid") remaining += amount;
      else paidCount += 1;
    }
    return { eligible, ineligible, total: eligible + ineligible, paidCount, remaining };
  });

  const focusId = (id: string) =>
    queueMicrotask(() => {
      document.getElementById(id)?.focus();
    });

  function startAdd() {
    updateChecklistOpen(true);
    if (checklistDetails) checklistDetails.open = true;
    setErrors({});
    setStorageError(false);
    setEditing({
      id: crypto.randomUUID(),
      isNew: true,
      isSynced: false,
      label: "",
      amountRaw: "0",
      amount: 0,
      lastPaid: null,
      nextPaymentRaw: "",
      cardEligible: false,
      paidInPeriod: false,
      period: props.period,
    });
    focusId("bill-inline-name");
  }

  function startEdit(bill: RecurringBill) {
    const isSynced = props.isLedgerCashFlow && bill.source === "ledger";
    const nextDay = parseNextPaymentDay(bill.nextPayment);
    updateChecklistOpen(true);
    if (checklistDetails) checklistDetails.open = true;
    setErrors({});
    setStorageError(false);
    setEditing({
      id: bill.id,
      isNew: false,
      isSynced,
      label: bill.label,
      amountRaw: formatMoneyValue(bill.amount, "IDR", { allowDecimal: false }),
      amount: bill.amount,
      lastPaid: bill.lastPaid ?? null,
      nextPaymentRaw: nextDay !== null ? String(nextDay) : "",
      cardEligible: bill.cardEligible,
      paidInPeriod: props.billPaid(bill),
      period: props.period,
      baseBill: bill,
    });
    focusId(isSynced ? "bill-inline-next" : "bill-inline-name");
  }

  function cancelEdit() {
    const current = editing();
    setEditing(undefined);
    setErrors({});
    setStorageError(false);
    if (current) {
      focusId(current.isNew ? "add-recurring-bill" : `bill-edit-${current.id}`);
    }
  }

  function patchDraft(patch: Partial<RowDraft>) {
    setStorageError(false);
    setEditing((current) => (current ? { ...current, ...patch } : current));
  }

  function handleAmountInput(target: HTMLInputElement) {
    const raw = target.value;
    const parsed = parseWholeRupiah(raw);
    setStorageError(false);
    if (parsed.error) {
      setErrors((prev) => ({ ...prev, amount: parsed.error }));
      patchDraft({ amountRaw: raw });
      return;
    }
    const { display, numeric } = applyMoneyInput(target, "IDR", { allowDecimal: false });
    setErrors((prev) => ({ ...prev, amount: undefined }));
    patchDraft({ amountRaw: display, amount: numeric });
  }

  function saveDraft() {
    const current = editing();
    if (!current) return;
    setStorageError(false);
    const nextErrors: RowErrors = {};
    if (!current.isSynced) {
      const trimmedLabel = current.label.trim();
      if (!trimmedLabel) nextErrors.label = "Enter a name.";
      else if (current.label.length > 80) nextErrors.label = "Use 80 characters or fewer.";
      const amountCheck = parseWholeRupiah(current.amountRaw);
      if (amountCheck.error) nextErrors.amount = amountCheck.error;
    }
    const nextPaymentCheck = parseNextPaymentInput(current.nextPaymentRaw);
    if (nextPaymentCheck.error) nextErrors.nextPayment = nextPaymentCheck.error;

    setErrors(nextErrors);
    if (nextErrors.label) {
      focusId("bill-inline-name");
      return;
    }
    if (nextErrors.amount) {
      focusId("bill-inline-amount");
      return;
    }
    if (nextErrors.nextPayment) {
      focusId("bill-inline-next");
      return;
    }

    const base = current.baseBill;
    const savedBill: RecurringBill = {
      ...(base ?? {
        id: current.id,
        label: "",
        amount: 0,
        note: "",
        cardEligible: false,
        checked: false,
        ...(props.isLedgerCashFlow ? { source: "custom" as const } : {}),
      }),
      id: current.id,
      label: current.isSynced ? base!.label : current.label.trim(),
      amount: current.isSynced ? base!.amount : current.amount,
      lastPaid: current.isSynced ? base!.lastPaid : current.lastPaid,
      nextPayment: nextPaymentCheck.value,
      note: base?.note ?? "",
      cardEligible: current.cardEligible,
    };

    if (props.onSaveBill(savedBill, current.isNew, current.paidInPeriod, current.period)) {
      setEditing(undefined);
      setErrors({});
      setStorageError(false);
      focusId(`bill-edit-${savedBill.id}`);
    } else {
      setStorageError(true);
    }
  }

  function removeDraft() {
    const current = editing();
    if (!current || current.isSynced || current.isNew) return;
    const ids = sortedBillIds();
    const index = ids.indexOf(current.id);
    const nextId = ids[index + 1] ?? ids[index - 1];
    if (props.onRemoveBill(current.id)) {
      setEditing(undefined);
      setErrors({});
      setStorageError(false);
      focusId(nextId ? `bill-edit-${nextId}` : "add-recurring-bill");
    } else {
      setStorageError(true);
    }
  }

  function onRowKeyDown(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === "Enter" && event.target instanceof HTMLInputElement && event.target.type === "text") {
      event.preventDefault();
      saveDraft();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
    }
  }

  function renderEditRow(draft: () => RowDraft) {
    return (
      <tr class="bg-sage/25" onKeyDown={onRowKeyDown}>
        <th
          scope="row"
          class="min-w-44 border-b border-r border-forest/15 bg-sage/25 px-3 py-2.5 text-left align-top font-normal"
        >
          <div class="grid gap-1.5">
            <Show
              when={!draft().isSynced}
              fallback={<span class="block py-2 font-semibold whitespace-nowrap text-forest">{draft().label}</span>}
            >
              <div>
                <input
                  id="bill-inline-name"
                  type="text"
                  maxlength={80}
                  aria-label="Bill name"
                  aria-invalid={!!errors().label}
                  aria-describedby={errors().label ? "bill-inline-name-error" : undefined}
                  placeholder="Bill name"
                  class={inlineInput}
                  value={draft().label}
                  onInput={(event) => {
                    const value = event.currentTarget.value;
                    patchDraft({ label: value });
                    setErrors((prev) => ({
                      ...prev,
                      label: !value.trim()
                        ? "Enter a name."
                        : value.length > 80
                          ? "Use 80 characters or fewer."
                          : undefined,
                    }));
                  }}
                />
                <Show when={errors().label}>
                  {(msg) => (
                    <p id="bill-inline-name-error" class="mt-1 text-xs text-[#991b1b]">
                      {msg()}
                    </p>
                  )}
                </Show>
              </div>
            </Show>
          </div>
        </th>
        <td class="min-w-36 border-b border-forest/15 px-3 py-2.5 align-top">
          <Show
            when={!draft().isSynced}
            fallback={
              <span class="block py-2 text-right font-medium text-forest">
                {currency(draft().amount)}
              </span>
            }
          >
            <div class="relative">
              <span
                aria-hidden="true"
                class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-earth"
              >
                Rp
              </span>
              <input
                id="bill-inline-amount"
                type="text"
                inputmode="numeric"
                autocomplete="off"
                aria-label="Amount (Rp)"
                aria-invalid={!!errors().amount}
                aria-describedby={errors().amount ? "bill-inline-amount-error" : undefined}
                class={inlineInput + " pl-8 text-right font-medium tabular-nums"}
                value={draft().amountRaw}
                onInput={(event) => handleAmountInput(event.currentTarget)}
              />
            </div>
            <Show when={errors().amount}>
              {(msg) => (
                <p id="bill-inline-amount-error" class="mt-1 text-xs text-[#991b1b]">
                  {msg()}
                </p>
              )}
            </Show>
          </Show>
        </td>
        <td class="min-w-36 border-b border-forest/15 px-3 py-2.5 align-top">
          <Show
            when={!draft().isSynced}
            fallback={
              <span class="block py-2 text-earth">
                <Show when={draft().lastPaid} fallback="Not recorded">
                  {(date) => <time datetime={date()}>{formatBillDate(date())}</time>}
                </Show>
              </span>
            }
          >
            <input
              id="bill-inline-last"
              type="date"
              aria-label="Last paid"
              class={inlineInput}
              value={draft().lastPaid ?? ""}
              onChange={(event) => patchDraft({ lastPaid: event.currentTarget.value || null })}
            />
          </Show>
        </td>
        <td class="min-w-28 border-b border-forest/15 px-3 py-2.5 align-top">
          <input
            id="bill-inline-next"
            type="text"
            inputmode="numeric"
            maxlength={2}
            autocomplete="off"
            aria-label="Next payment"
            aria-invalid={!!errors().nextPayment}
            aria-describedby={errors().nextPayment ? "bill-inline-next-error" : undefined}
            placeholder="1–31"
            class={inlineInput + " tabular-nums"}
            value={draft().nextPaymentRaw}
            onInput={(event) => {
              const value = event.currentTarget.value;
              patchDraft({ nextPaymentRaw: value });
              setErrors((prev) => ({
                ...prev,
                nextPayment: parseNextPaymentInput(value).error,
              }));
            }}
          />
          <Show when={errors().nextPayment}>
            {(msg) => (
              <p id="bill-inline-next-error" class="mt-1 text-xs text-[#991b1b]">
                {msg()}
              </p>
            )}
          </Show>
        </td>
        <td class="border-b border-forest/15 px-3 py-2.5 align-top">
          <label class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-forest/15 bg-white px-2.5 text-xs font-semibold text-forest">
            <input
              type="checkbox"
              aria-label="Can pay by card"
              class={`size-4 cursor-pointer accent-forest ${focusClass}`}
              checked={draft().cardEligible}
              onChange={(event) => patchDraft({ cardEligible: event.currentTarget.checked })}
            />
            Card
          </label>
        </td>
        <td class="border-b border-forest/15 bg-sage/50 px-3 py-2.5 align-top">
          <Show
            when={!draft().isSynced}
            fallback={
              <span
                class="inline-flex min-h-11 min-w-24 items-center gap-2 rounded-lg px-3 text-sm font-semibold"
                classList={{
                  "bg-sage text-forest": draft().paidInPeriod,
                  "bg-sand text-[#854d0e]": !draft().paidInPeriod,
                }}
              >
                <span aria-hidden="true" class="material-icons !text-base">
                  {draft().paidInPeriod ? "check_circle" : "schedule"}
                </span>
                {draft().paidInPeriod ? "Paid" : "Unpaid"}
              </span>
            }
          >
            <label
              class="inline-flex min-h-11 min-w-24 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-semibold"
              classList={{
                "bg-sage text-forest": draft().paidInPeriod,
                "bg-sand text-[#854d0e]": !draft().paidInPeriod,
              }}
            >
              <input
                type="checkbox"
                aria-label="Paid this period"
                aria-describedby="bill-inline-paid-dates"
                class={`size-4 cursor-pointer accent-forest ${focusClass}`}
                checked={draft().paidInPeriod}
                onChange={(event) => patchDraft({ paidInPeriod: event.currentTarget.checked })}
              />
              {draft().paidInPeriod ? "Paid" : "Unpaid"}
            </label>
            <p id="bill-inline-paid-dates" class="mt-1 text-xs text-earth">
              {formatBillDate(draft().period.start)} – {formatBillDate(draft().period.end)}
            </p>
          </Show>
        </td>
        <td class="border-b border-forest/15 px-3 py-2.5 align-top">
          <div class="flex flex-wrap items-center gap-1">
            <button
              type="button"
              class={`inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg bg-forest px-3 py-1.5 text-xs font-semibold text-white hover:bg-mid-green ${editorFocus}`}
              onClick={saveDraft}
            >
              Save
            </button>
            <button type="button" class={inlineButton} onClick={cancelEdit}>
              Cancel
            </button>
            <Show when={!draft().isSynced && !draft().isNew}>
              <button
                type="button"
                class={inlineButton + " text-[#991b1b]"}
                onClick={removeDraft}
              >
                Remove
              </button>
            </Show>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <section aria-labelledby="scenario-bills" class={sectionClass}>
      <header class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 id="scenario-bills" class={subsectionHeadingClass}>
            Recurring bills
          </h3>
          <p class="mt-1 text-sm text-earth">
            {formatBillDate(props.period.start)} – {formatBillDate(props.period.end)}
          </p>
        </div>
        <button
          id="add-recurring-bill"
          type="button"
          class={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-forest/20 bg-white px-3.5 py-2 text-sm font-semibold text-forest hover:bg-sage disabled:cursor-default disabled:opacity-50 ${focusClass}`}
          disabled={!!editing()}
          aria-expanded={props.isLedgerCashFlow ? choosingAdd() : undefined}
          onClick={() => props.isLedgerCashFlow ? setChoosingAdd(open => !open) : startAdd()}
        >
          <span aria-hidden="true" class="material-icons !text-base">
            add
          </span>
          Add bill
        </button>
        <Show when={choosingAdd()}>
          <div class="flex w-full flex-wrap justify-end gap-2">
            <button type="button" class={inlineButton} onClick={() => {
              setChoosingAdd(false);
              setReview({});
            }}>From transactions</button>
            <button type="button" class={inlineButton} onClick={() => {
              setChoosingAdd(false);
              startAdd();
            }}>Manual bill</button>
          </div>
        </Show>
      </header>
      <Show when={review()} keyed>
        {request => <RecurringMatchDialog userId={props.userId} removeName={request.removeName} onClose={closeReview} />}
      </Show>
      <dl class="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div class="min-w-0 rounded-lg border border-forest/10 bg-sage px-3 py-2 text-forest">
          <dt>Card eligible</dt>
          <dd class="wrap-anywhere text-base font-semibold tabular-nums">
            {currency(billTotals().eligible)}
          </dd>
        </div>
        <div class="min-w-0 rounded-lg border border-[#854d0e]/15 bg-sand px-3 py-2 text-[#854d0e]">
          <dt>Card ineligible</dt>
          <dd class="wrap-anywhere text-base font-semibold tabular-nums">
            {currency(billTotals().ineligible)}
          </dd>
        </div>
        <div class="min-w-0 rounded-lg border border-[#365375]/15 bg-[#e8eff7] px-3 py-2 text-[#294461]">
          <dt>Total bills</dt>
          <dd class="wrap-anywhere text-base font-semibold tabular-nums">
            {currency(billTotals().total)}
          </dd>
        </div>
        <div class="min-w-0 rounded-lg border border-terracotta/25 bg-terracotta/10 px-3 py-2 text-terracotta-dark">
          <dt>Left to pay</dt>
          <dd class="wrap-anywhere text-base font-semibold tabular-nums">
            {currency(billTotals().remaining)}
          </dd>
        </div>
      </dl>
      <details
        ref={checklistDetails}
        open={checklistOpen()}
        onToggle={(event) => updateChecklistOpen(event.currentTarget.open)}
        class="group/bills min-w-0 rounded-xl border border-forest/15 bg-white"
      >
        <summary
          class={`flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-3 text-sm font-semibold text-forest hover:bg-sage/70 [&::-webkit-details-marker]:hidden ${focusClass}`}
        >
          <span>Bill checklist</span>
          <span class="ml-auto rounded-full bg-sage px-2.5 py-1 text-xs">
            {billTotals().paidCount} of {props.bills.length} paid
          </span>
          <span
            aria-hidden="true"
            class="material-icons !text-lg text-earth group-open/bills:rotate-180"
          >
            expand_more
          </span>
        </summary>
        <Show when={storageError()}>
          <p
            role="alert"
            class="border-t border-forest/15 bg-[#fff1f2] px-4 py-2.5 text-sm text-[#991b1b]"
          >
            This browser couldn’t save your bill changes. They’re still here. Try saving again.
          </p>
        </Show>
        <div
          class={`relative min-w-0 overflow-x-auto rounded-b-xl border-t border-forest/15 ${focusClass}`}
          tabindex={0}
          role="region"
          aria-label="Bill checklist table"
        >
          <table class="w-full min-w-[48rem] border-separate border-spacing-0 text-sm tabular-nums">
            <thead class="text-forest">
              <tr>
                <For each={Object.keys(billColumns) as BillColumn[]}>
                  {(column) => {
                    const active = () => billSort().column === column;
                    return (
                      <th
                        scope="col"
                        aria-sort={
                          active()
                            ? billSort().descending
                              ? "descending"
                              : "ascending"
                            : undefined
                        }
                        class="border-b border-forest/15"
                        classList={{
                          "min-w-48 border-r sm:sticky sm:left-0 sm:z-10 sm:w-48": column === "name",
                          "bg-sage": column !== "status",
                          "bg-forest text-white": column === "status",
                        }}
                      >
                        <button
                          type="button"
                          class="flex min-h-11 w-full cursor-pointer items-center gap-1 whitespace-nowrap px-4 py-3 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
                          classList={{
                            "justify-end": column === "amount",
                            "hover:bg-white/10 focus-visible:outline-white": column === "status",
                            "hover:bg-forest/10 focus-visible:outline-forest":
                              column !== "status",
                          }}
                          onClick={() => sortBillsBy(column)}
                        >
                          {billColumns[column].label}
                          <span
                            aria-hidden="true"
                            class="material-icons !text-base"
                            classList={{ "opacity-60": !active() }}
                          >
                            {active()
                              ? billSort().descending
                                ? "arrow_downward"
                                : "arrow_upward"
                              : "unfold_more"}
                          </span>
                        </button>
                      </th>
                    );
                  }}
                </For>
                <th
                  scope="col"
                  class="w-px border-b border-forest/15 bg-sage px-2 py-3 text-right text-sm font-semibold"
                >
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              <Show when={editing()?.isNew ? editing() : undefined}>
                {(newDraft) => renderEditRow(newDraft)}
              </Show>
              <For
                each={sortedBillIds()}
                fallback={
                  <Show when={!editing()?.isNew}>
                    <tr>
                      <td colspan={7} class="p-4 text-sm text-earth">
                        {props.isLedgerCashFlow
                          ? "No recurring bills yet. Mark an expense transaction as recurring or click Add bill."
                          : "No recurring bills yet. Click Add bill to add one."}
                      </td>
                    </tr>
                  </Show>
                }
              >
                {(id) => {
                  const bill = () => props.bills.find((item) => item.id === id);
                  const billStatus = () => {
                    const item = bill();
                    return item && props.effectiveBill(item).status;
                  };
                  const pauseActionLabel = () => billStatus() === "paused" ? "Resume" : "Pause this period";
                  const activeDraft = () => {
                    const current = editing();
                    return current && !current.isNew && current.id === id ? current : undefined;
                  };
                  return (
                    <Show when={bill()}>
                      {(item) => (
                        <Show
                          when={activeDraft()}
                          fallback={
                            <tr class="group">
                              <th
                                scope="row"
                                aria-label={item().label}
                                class="border-b border-r border-forest/15 bg-white px-4 py-3 text-left font-semibold whitespace-nowrap text-forest group-hover:bg-page-bg sm:sticky sm:left-0 sm:z-10"
                              >
                                <span class="block">{item().label}</span>
                                <Show when={item().note}>
                                  <span class="mt-0.5 block max-w-48 text-xs font-normal wrap-anywhere whitespace-normal text-earth">
                                    {item().note}
                                  </span>
                                </Show>
                              </th>
                              <td class="whitespace-nowrap border-b border-forest/15 px-4 py-3 text-right font-medium text-forest group-hover:bg-page-bg">
                                {currency(props.effectiveBill(item()).amount)}
                              </td>
                              <td class="whitespace-nowrap border-b border-forest/15 px-4 py-3 text-earth group-hover:bg-page-bg">
                                <Show when={item().lastPaid} fallback="Not recorded">
                                  {(date) => <time datetime={date()}>{formatBillDate(date())}</time>}
                                </Show>
                              </td>
                              <td class="whitespace-nowrap border-b border-forest/15 px-4 py-3 text-earth group-hover:bg-page-bg">
                                <Show
                                  when={resolveNextPaymentDate(
                                    item().nextPayment,
                                    props.period,
                                    props.billPaid(item()),
                                  )}
                                  fallback="Not scheduled"
                                >
                                  {(date) => <time datetime={date()}>{formatBillDate(date())}</time>}
                                </Show>
                              </td>
                              <td class="border-b border-forest/15 px-4 py-2 group-hover:bg-page-bg">
                                <button
                                  type="button"
                                  aria-pressed={item().cardEligible}
                                  aria-label={`Can pay by card: ${item().label}`}
                                  class={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold ${focusClass}`}
                                  classList={{
                                    "bg-sage text-forest hover:bg-forest/15": item().cardEligible,
                                    "bg-sand text-[#854d0e] hover:bg-[#f3e3c3]":
                                      !item().cardEligible,
                                  }}
                                  onClick={() => {
                                    if (!props.onToggleCardEligible(item(), !item().cardEligible)) {
                                      setStorageError(true);
                                    } else {
                                      setStorageError(false);
                                    }
                                  }}
                                >
                                  <span aria-hidden="true" class="material-icons !text-sm">
                                    {item().cardEligible ? "credit_card" : "payments"}
                                  </span>
                                  {item().cardEligible ? "Card" : "Cash"}
                                </button>
                              </td>
                              <td class="whitespace-nowrap border-b border-forest/15 bg-sage/50 px-4 py-2 group-hover:bg-sage">
                                <Show
                                  when={item().source !== "ledger" && props.effectiveBill(item()).status !== "paused"}
                                  fallback={
                                    <span
                                      class="inline-flex min-h-11 min-w-24 items-center gap-2 rounded-lg px-3 text-sm font-semibold"
                                      classList={{
                                        "bg-sage text-forest": props.effectiveBill(item()).status !== "unpaid",
                                        "bg-sand text-[#854d0e]": props.effectiveBill(item()).status === "unpaid",
                                      }}
                                    >
                                      <span aria-hidden="true" class="material-icons !text-base">
                                        {props.effectiveBill(item()).status === "unpaid" ? "schedule" : "check_circle"}
                                      </span>
                                      {props.effectiveBill(item()).status === "paused" ? "Paid · Paused" : props.billPaid(item()) ? "Paid" : "Unpaid"}
                                    </span>
                                  }
                                >
                                  <label
                                    class="inline-flex min-h-11 min-w-24 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-semibold"
                                    classList={{
                                      "bg-sage text-forest": props.effectiveBill(item()).status !== "unpaid",
                                      "bg-sand text-[#854d0e]": props.effectiveBill(item()).status === "unpaid",
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      class={`size-4 cursor-pointer accent-forest ${focusClass}`}
                                      checked={props.billPaid(item())}
                                      aria-label={`Paid this period: ${item().label}`}
                                      onChange={(event) => {
                                        if (!props.onTogglePaid(item(), event.currentTarget.checked)) {
                                          setStorageError(true);
                                        } else {
                                          setStorageError(false);
                                        }
                                      }}
                                    />
                                    {props.billPaid(item()) ? "Paid" : "Unpaid"}
                                  </label>
                                </Show>
                              </td>
                              <td class="border-b border-forest/15 px-2 py-2 group-hover:bg-page-bg">
                                <div class="flex justify-end gap-1">
                                  <button
                                    id={`bill-edit-${item().id}`}
                                    type="button"
                                    aria-label={`Edit ${item().label}`}
                                    title={`Edit ${item().label}`}
                                    class={`${rowActionButton} bg-sage text-forest hover:bg-forest/15`}
                                    disabled={!!editing()}
                                    onClick={() => startEdit(item())}
                                  >
                                    <span aria-hidden="true" class="material-icons !text-xl">edit</span>
                                  </button>
                                  <Show when={item().source === "ledger"}>
                                    <button
                                      type="button"
                                      aria-label="Remove recurring bill"
                                      title="Remove recurring bill"
                                      class={`${rowActionButton} bg-terracotta/15 text-terracotta-dark hover:bg-terracotta/25`}
                                      disabled={!!editing()}
                                      onClick={event => {
                                        reviewTrigger = event.currentTarget;
                                        setReview({ removeName: item().label });
                                      }}
                                    >
                                      <span aria-hidden="true" class="material-icons !text-xl">delete_outline</span>
                                    </button>
                                  </Show>
                                  <Show when={billStatus() !== "paid"}>
                                    <button
                                      type="button"
                                      aria-label={pauseActionLabel()}
                                      title={pauseActionLabel()}
                                      class={rowActionButton}
                                      classList={{
                                        "bg-forest text-white hover:bg-mid-green": billStatus() === "paused",
                                        "bg-sand text-cedar-dark hover:bg-ochre/20": billStatus() === "unpaid",
                                      }}
                                      disabled={!!editing()}
                                      onClick={() => setStorageError(!props.onTogglePause(item()))}
                                    >
                                      <span aria-hidden="true" class="material-icons !text-xl">
                                        {billStatus() === "paused" ? "play_arrow" : "pause"}
                                      </span>
                                    </button>
                                  </Show>
                                </div>
                              </td>
                            </tr>
                          }
                        >
                          {(rowDraft) => renderEditRow(rowDraft)}
                        </Show>
                      )}
                    </Show>
                  );
                }}
              </For>
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
