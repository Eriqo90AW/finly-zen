import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import {
  refreshTransactions,
  transactions,
  updateRecurringTransactions,
} from "../../../store/transactionStore";
import { getLocalYmd } from "../../../utils/date";
import { findRecurringMatches } from "../model/recurringMatches";
import { actionClass, currency, focusClass, formatBillDate } from "./PlannerCharts";

export default function RecurringMatchDialog(props: {
  userId: string;
  removeName?: string;
  onClose: () => void;
}) {
  const [reviewRows, setReviewRows] = createSignal(transactions());
  const [name, setName] = createSignal(props.removeName ?? "");
  const [query, setQuery] = createSignal("");
  const [overrides, setOverrides] = createSignal<Record<string, boolean>>({});
  const [busy, setBusy] = createSignal(false);
  const [needsRefresh, setNeedsRefresh] = createSignal(false);
  const [saved, setSaved] = createSignal(false);
  const [error, setError] = createSignal<string>();
  const removing = () => props.removeName !== undefined;
  const groups = createMemo(() =>
    findRecurringMatches(reviewRows(), name(), query(), removing()),
  );
  const selected = (id: string, exact: boolean) => removing() || (overrides()[id] ?? exact);
  const affected = createMemo(() => groups().flatMap(group =>
    group.rows.filter(row => selected(row.id, group.exact)),
  ));
  let dialog!: HTMLDialogElement;
  let initialFocus: HTMLInputElement | HTMLButtonElement | undefined;

  onMount(() => {
    dialog.showModal();
    initialFocus?.focus();
  });

  function close() {
    if (busy()) return;
    dialog.close();
    props.onClose();
  }

  async function submit() {
    if (busy()) return;
    setBusy(true);
    if (needsRefresh()) {
      const refreshed = await refreshTransactions();
      if (refreshed) setReviewRows(transactions());
      setNeedsRefresh(!refreshed);
      setBusy(false);
      if (refreshed && saved()) close();
      return;
    }

    const result = await updateRecurringTransactions(
      props.userId, affected(), removing() ? null : name().trim(),
    );
    if (result.refreshed && result.failure) setReviewRows(transactions());
    setSaved(!result.failure);
    setNeedsRefresh(!result.refreshed);
    setError(result.failure);
    setBusy(false);
    if (!result.failure && result.refreshed) close();
  }

  const fieldClass = `min-h-11 w-full rounded-lg border border-forest/20 px-3 ${focusClass}`;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="recurring-review-title"
      class="m-auto max-h-[90dvh] w-[min(95vw,42rem)] overflow-auto rounded-2xl bg-white p-5 text-forest shadow-xl backdrop:bg-forest/40 sm:p-6"
      onCancel={event => { event.preventDefault(); close(); }}
    >
      <form class="grid gap-4" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <h2 id="recurring-review-title" class="text-xl font-semibold">
          {removing() ? "Remove recurring bill" : "Add bill from transactions"}
        </h2>
        <Show when={!removing()}>
          <label class="grid gap-1 text-sm font-semibold">
            Bill name
            <input
              ref={element => { initialFocus = element; }}
              required
              maxlength={80}
              class={fieldClass}
              value={name()}
              disabled={busy() || saved()}
              onInput={event => {
                setName(event.currentTarget.value);
                setOverrides({});
              }}
            />
          </label>
          <label class="grid gap-1 text-sm font-semibold">
            Search additional names
            <input
              type="search"
              class={fieldClass}
              disabled={!name().trim() || busy() || saved()}
              value={query()}
              onInput={event => setQuery(event.currentTarget.value)}
            />
          </label>
        </Show>

        <p aria-live="polite" class="text-sm">
          {removing()
            ? `${affected().length} matching recurring transactions for ${name()}. Their names will be kept.`
            : `${affected().length} selected${name().trim() ? ` · Save as ${name().trim()}` : ""}`}
        </p>
        <div class="max-h-[42dvh] overflow-y-auto">
          <For each={groups()} fallback={<p class="text-sm text-earth">No matching expenses to review.</p>}>
            {group => (
              <section class="border-t border-forest/15 py-2">
                <h3 class="text-sm font-semibold">
                  {group.name} · {group.rows.length} · {currency(group.total)}
                </h3>
                <ul>
                  <For each={group.rows}>
                    {row => (
                      <li>
                        <label class="flex min-h-11 items-center gap-2 px-1 text-sm">
                          <Show when={!removing()}>
                            <input
                              type="checkbox"
                              class={`size-4 shrink-0 accent-forest ${focusClass}`}
                              disabled={busy() || saved()}
                              checked={selected(row.id, group.exact)}
                              onChange={event => {
                                const checked = event.currentTarget.checked;
                                setOverrides(previous => ({ ...previous, [row.id]: checked }));
                              }}
                            />
                          </Show>
                          <span class="min-w-0 flex-1 break-words">
                            <span class="block whitespace-pre-wrap">{row.name}</span>
                            <span class="text-xs text-earth">{formatBillDate(getLocalYmd(row.date))} · {row.accountName || "Unknown account"}</span>
                          </span>
                          <span class="shrink-0 tabular-nums">{currency(row.amount)}</span>
                        </label>
                      </li>
                    )}
                  </For>
                </ul>
              </section>
            )}
          </For>
        </div>
        <Show when={error()}><p role="alert" class="rounded-lg bg-sand p-3">{error()}</p></Show>
        <Show when={needsRefresh()}>
          <p role="alert" class="rounded-lg bg-sand p-3">
            {saved() ? "Changes saved. Refresh to see the updated ledger." : "Refresh the ledger before retrying."}
          </p>
        </Show>
        <footer class="flex flex-wrap justify-end gap-2">
          <button
            ref={element => { if (removing()) initialFocus = element; }}
            type="button"
            class={actionClass}
            disabled={busy()}
            onClick={close}
          >
            {saved() ? "Close" : "Cancel"}
          </button>
          <button
            type="submit"
            class={actionClass}
            disabled={busy() || (!needsRefresh() && affected().length === 0)}
          >
            {busy() ? "Working…" : needsRefresh() ? "Refresh ledger" : removing() ? "Remove recurring bill" : "Save recurring bill"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
