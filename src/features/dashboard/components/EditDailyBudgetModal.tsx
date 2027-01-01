import { createSignal, onMount, Show } from "solid-js";
import { applyMoneyInput, formatMoneyValue, formatRupiah } from "../../../utils/format";

export function EditDailyBudgetModal(props: {
  currentBudget: number;
  periodDays: number;
  onClose: () => void;
  onSave: (budget: number) => Promise<boolean>;
}) {
  const [budgetInput, setBudgetInput] = createSignal(String(Math.round(props.currentBudget)));
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal(false);
  let dialog!: HTMLDialogElement;
  let input!: HTMLInputElement;
  const amount = () => Number(budgetInput());
  const valid = () => budgetInput() !== "" && Number.isSafeInteger(amount()) && amount() >= 0;

  onMount(() => {
    dialog.showModal();
    input.select();
    input.focus();
  });

  function close() {
    if (saving()) return;
    dialog.close();
    props.onClose();
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!valid() || saving()) return;
    setSaving(true);
    const saved = await props.onSave(amount());
    setSaving(false);
    setSaveError(!saved);
    if (saved) close();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="edit-period-budget-title"
      class="m-auto max-h-[90dvh] w-[min(92vw,28rem)] overflow-auto rounded-3xl border border-forest/10 bg-white p-6 shadow-2xl backdrop:bg-forest/40 sm:p-8"
      onCancel={event => { event.preventDefault(); close(); }}
    >
      <h2 id="edit-period-budget-title" class="mb-4 font-cormorant text-2xl font-bold text-forest">
        Edit period budget
      </h2>
      <form onSubmit={event => void handleSubmit(event)} class="space-y-4">
        <label class="block font-outfit text-sm font-semibold text-forest">
          Period amount (Rp)
          <input
            ref={input}
            type="text"
            inputmode="numeric"
            value={formatMoneyValue(budgetInput(), "IDR")}
            onInput={event => setBudgetInput(applyMoneyInput(event.currentTarget, "IDR").raw)}
            class="mt-1 w-full rounded-xl border border-forest/20 px-3 py-3 font-outfit text-lg text-forest focus-visible:ring-2 focus-visible:ring-forest"
            required
            disabled={saving()}
          />
        </label>
        <p class="rounded-xl bg-sage px-3 py-2 text-sm text-forest" aria-live="polite">
          {valid() ? formatRupiah(amount() / props.periodDays) : "—"} per day over {props.periodDays} days
        </p>
        <Show when={saveError()}>
          <p role="alert" class="rounded-lg bg-sand px-3 py-2 text-sm text-earth">
            Budget updated on this device. Retry to sync it to your account.
          </p>
        </Show>
        <div class="flex justify-end gap-3">
          <button
            type="button"
            onClick={close}
            disabled={saving()}
            class="min-h-11 rounded-xl border border-forest/20 px-4 font-semibold text-earth hover:bg-sage"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!valid() || saving()}
            class="min-h-11 rounded-xl bg-forest px-4 font-semibold text-white hover:bg-forest/90 disabled:opacity-60"
          >
            {saving() ? "Saving…" : saveError() ? "Retry sync" : "Save budget"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
