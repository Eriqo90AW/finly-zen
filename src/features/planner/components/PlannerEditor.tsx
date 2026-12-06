import { createMemo, createSignal, For, Match, onMount, Show, Switch, type ParentProps } from "solid-js";
import { formatRupiah } from "../../../utils/format";
import type { CashFlowPlan, CashFlowPlanEdits, PlannedAsset, PortfolioPlan, Scenario, ScenarioEdits } from "../../../utils/planner";
import CashFlowBreakdownList from "./CashFlowBreakdownList";
import { EditorRow, Field, NumberField, TextField, editorButton, editorFocus, editorInput, type FieldDraft } from "./EditorFields";
import { formatBillDate } from "./PlannerCharts";

export const editorLabels = {
  cashFlow: "Edit income & expenses",
  allocation: "Edit monthly surplus",
  portfolio: "Edit baskets & assets",
  returns: "Edit return assumptions",
};

export type PlannerEditorKind = keyof typeof editorLabels;

export function getEditorLabel(kind: PlannerEditorKind, isLedgerCashFlow = false): string {
  if (kind === "cashFlow" && isLedgerCashFlow) return "Edit cash flow";
  return editorLabels[kind];
}
type View = { kind: "income" | "expenses" | "basket" | "asset"; id: string; basketId?: string };
type FieldEntry = { raw: string; error?: string; view?: View };
const descriptions = {
  cashFlow: "Set what comes in, what goes out, and how much to hold in reserve.",
  allocation: "Set how much to invest each month and what to keep in savings.",
  portfolio: "Set starting capital and divide it between baskets and assets.",
  returns: "Set the annual rates used in the illustrative return.",
};

const pluralize = (count: number, singular: string, plural = `${singular}s`) => `${count} ${count === 1 ? singular : plural}`;

function ItemList(props: ParentProps<{ title: string; detail?: string; addLabel: string; addId: string; add: () => void }>) {
  return (
    <section class="grid min-w-0 gap-2">
      <header class="flex flex-wrap items-center justify-between gap-x-2">
        <div>
          <h3 class="font-semibold text-forest">{props.title}</h3>
          <Show when={props.detail}><p class="text-sm tabular-nums text-earth">{props.detail}</p></Show>
        </div>
        <button id={props.addId} type="button" class={editorButton} onClick={props.add}>{props.addLabel}</button>
      </header>
      <ul class="min-w-0 rounded-xl border border-forest/15">{props.children}</ul>
    </section>
  );
}

export default function PlannerEditor(props: {
  kind: PlannerEditorKind;
  scenario: Scenario;
  period: { start: string; end: string };
  isLedgerCashFlow?: boolean;
  expenseBreakdown?: string;
  save: (patch: ScenarioEdits) => boolean;
  close: () => void;
}) {
  const initial = props.scenario;
  const initialPeriod = props.period;
  const initialPeriodKey = `${initialPeriod.start}/${initialPeriod.end}`;
  const isLedger = Boolean(props.isLedgerCashFlow);
  const [draft, setDraft] = createSignal(initial);
  const [view, setView] = createSignal<View>();
  const [fields, setFields] = createSignal<Record<string, FieldEntry>>({});
  const [discard, setDiscard] = createSignal(false);
  const [storageError, setStorageError] = createSignal(false);
  const [validationError, setValidationError] = createSignal<string>();
  let dialog!: HTMLDialogElement;
  let body!: HTMLDivElement;
  let cancelButton!: HTMLButtonElement;

  const cash = () => draft().cashFlow;
  const portfolio = () => draft().portfolio;
  const clearBanners = () => {
    setDiscard(false);
    setValidationError(undefined);
    setStorageError(false);
  };
  const editCash = (patch: Partial<CashFlowPlan>) => {
    clearBanners();
    setDraft(current => ({ ...current, cashFlow: { ...current.cashFlow, ...patch } }));
  };
  const editPortfolio = (patch: Partial<PortfolioPlan>) => {
    clearBanners();
    setDraft(current => ({ ...current, portfolio: { ...current.portfolio, ...patch } }));
  };
  const editAsset = (id: string, patch: Partial<PlannedAsset>) => editPortfolio({ assets: portfolio().assets.map(asset => asset.id === id ? { ...asset, ...patch } : asset) });

  const fieldDraft: FieldDraft = {
    read: (id, value) => fields()[id]?.raw ?? value,
    error: id => fields()[id]?.error,
    write: (id, raw, error) => {
      clearBanners();
      setFields(current => ({ ...current, [id]: { raw, error, view: view() } }));
    },
  };
  const dirty = createMemo(() => JSON.stringify(draft()) !== JSON.stringify(initial) || Object.values(fields()).some(field => field.error));
  const weightSum = (assets: PlannedAsset[]) => assets.reduce((total, asset) => total + Math.round(asset.weight * 100), 0) / 100;
  const targetWeight = () => weightSum(portfolio().assets);
  const percentage = (value: number) => value.toLocaleString("id-ID", { maximumFractionDigits: 2 }) + "%";
  const rowHasError = (kind: View["kind"], id: string) =>
    Object.values(fields()).some(field => field.error && field.view?.kind === kind && field.view.id === id);
  const basketHasError = (basketId: string) =>
    rowHasError("basket", basketId) || portfolio().assets.some(asset => asset.basketId === basketId && rowHasError("asset", asset.id));

  function viewLabel(target?: View): string | undefined {
    if (!target) return undefined;
    if (target.kind === "income" || target.kind === "expenses") {
      return cash()[target.kind].find(item => item.id === target.id)?.label;
    }
    if (target.kind === "basket") {
      return portfolio().baskets.find(item => item.id === target.id)?.name;
    }
    const asset = portfolio().assets.find(item => item.id === target.id);
    if (!asset) return undefined;
    const basket = portfolio().baskets.find(item => item.id === asset.basketId);
    return basket ? `${basket.name} · ${asset.symbol}` : asset.symbol;
  }

  const focusField = (id: string) => queueMicrotask(() => {
    const element = document.getElementById(id);
    if (element && dialog.contains(element)) element.focus();
    else if (dialog.open) body.focus();
  });

  function openItem(next: View) {
    setDiscard(false);
    setView(next);
    body.scrollTop = 0;
    focusField(`planner-${next.kind}-${next.id}-name`);
  }

  function resolveParentView(current?: View): View | undefined {
    if (current?.kind !== "asset") return undefined;
    if (current.basketId && portfolio().baskets.some(item => item.id === current.basketId)) {
      return { kind: "basket", id: current.basketId };
    }
    const asset = portfolio().assets.find(item => item.id === current.id);
    if (asset && portfolio().baskets.some(item => item.id === asset.basketId)) {
      return { kind: "basket", id: asset.basketId };
    }
    return undefined;
  }

  function back(nextFocusId?: string) {
    const current = view();
    setDiscard(false);
    setView(resolveParentView(current));
    const targetId = nextFocusId ?? (current ? `edit-${current.id}` : undefined);
    if (targetId) focusField(targetId);
  }

  function removeItem(id: string, siblingIds: string[], fallbackFocusId: string, remove: () => void) {
    const kind = view()?.kind;
    const index = siblingIds.indexOf(id);
    const nextSibling = siblingIds[index + 1] ?? siblingIds[index - 1];
    setFields(current => Object.fromEntries(Object.entries(current).filter(([, field]) => field.view?.id !== id || field.view.kind !== kind)));
    remove();
    back(nextSibling ? `edit-${nextSibling}` : fallbackFocusId);
  }

  function requestClose() {
    if (!dirty()) dialog.close();
    else {
      setDiscard(true);
      focusField("planner-keep-editing");
    }
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    setStorageError(false);
    const invalid = Object.entries(fields()).find(([, field]) => field.error);
    if (invalid) {
      const [id, field] = invalid;
      let targetView = field.view;
      if (targetView?.kind === "asset") {
        const asset = portfolio().assets.find(item => item.id === targetView?.id);
        if (asset && (!targetView.basketId || !portfolio().baskets.some(item => item.id === targetView?.basketId))) {
          targetView = { kind: "asset", id: asset.id, basketId: asset.basketId };
        }
      }
      const label = viewLabel(targetView);
      setValidationError(label ? `Fix the error in ${label} before saving.` : "Fix the highlighted field before saving.");
      setView(targetView);
      focusField(id);
      return;
    }

    const changes = <T extends object>(previous: T, current: T, keys: (keyof T)[]): Partial<T> =>
      Object.fromEntries(keys.filter(key => JSON.stringify(previous[key]) !== JSON.stringify(current[key]))
        .map(key => [key, current[key]])) as Partial<T>;
    const cashFlow: CashFlowPlanEdits = isLedger
      ? changes(initial.cashFlow, cash(), [
          "reserve",
          "requestedContribution",
          "savingsRate",
        ])
      : changes(initial.cashFlow, cash(), [
          "income",
          "expenses",
          "reserve",
          "requestedContribution",
          "savingsRate",
        ]);
    if (cash().savingsBalance !== initial.cashFlow.savingsBalance) {
      cashFlow.savingsBalanceByPeriod = { [initialPeriodKey]: cash().savingsBalance };
    }
    const portfolioEdits = changes(initial.portfolio, portfolio(), ["capital", "baskets", "assets", "returnRate"]);
    const patch: ScenarioEdits = {};
    if (Object.keys(cashFlow).length) patch.cashFlow = cashFlow;
    if (Object.keys(portfolioEdits).length) patch.portfolio = portfolioEdits;
    if (!Object.keys(patch).length || props.save(patch)) dialog.close();
    else setStorageError(true);
  }

  onMount(() => {
    dialog.showModal();
    cancelButton.focus();
  });

  return (
    <dialog ref={dialog} id="planner-editor" aria-labelledby="planner-editor-title" aria-describedby="planner-editor-description"
      class="fixed inset-0 m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-xl overflow-hidden rounded-2xl border border-forest/15 bg-white p-0 text-forest shadow-premium backdrop:bg-forest/40 sm:max-h-[calc(100dvh-3rem)]"
      onCancel={event => { event.preventDefault(); requestClose(); }} onClose={props.close}>
      <form noValidate onSubmit={save} class="flex max-h-[calc(100dvh-1rem)] flex-col sm:max-h-[calc(100dvh-3rem)]">
        <header class="flex shrink-0 items-start justify-between gap-2 border-b border-forest/15 px-4 py-4 sm:px-6">
          <div>
            <h2 id="planner-editor-title" class="font-cormorant text-2xl font-bold leading-tight sm:text-3xl">{getEditorLabel(props.kind, isLedger)}</h2>
            <p id="planner-editor-description" class="mt-1 text-sm leading-relaxed text-earth">
              {props.kind === "cashFlow" && isLedger
                ? "Income and expenses sync from your transactions for this period. Set how much to hold in reserve."
                : descriptions[props.kind]}
            </p>
          </div>
          <button ref={cancelButton} type="button" class={editorButton + " shrink-0"} aria-label="Close editor" onClick={requestClose}>
            <span class="material-icons !text-xl" aria-hidden="true">close</span>
          </button>
        </header>
        <div ref={body} tabindex={-1} class="grid min-h-0 min-w-0 gap-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          <Show when={view()}>
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-forest/10 pb-2">
              <button type="button" class={editorButton + " justify-self-start"} onClick={() => back()}>
                <span aria-hidden="true" class="material-icons mr-1 !text-base">arrow_back</span> Back
              </button>
              <Show when={viewLabel(view())}>
                {label => <p class="wrap-anywhere text-sm font-semibold text-earth">{label()}</p>}
              </Show>
            </div>
          </Show>
          <Switch>
            <Match when={props.kind === "cashFlow" && !view()}>
              <Show
                when={isLedger}
                fallback={
                  <>
                    <For each={["income", "expenses"] as const}>{kind => {
                      const title = kind === "income" ? "Income" : "Expenses";
                      const singular = kind === "income" ? "income" : "expense";
                      return (
                        <ItemList title={title} detail={formatRupiah(cash()[kind].reduce((sum, row) => sum + row.amount, 0))} addLabel={`Add ${singular}`} addId={`add-${kind}`} add={() => {
                          const id = crypto.randomUUID();
                          editCash({ [kind]: [...cash()[kind], { id, label: `New ${singular}`, amount: 0 }] });
                          openItem({ kind, id });
                        }}>
                          <For each={cash()[kind].map(row => row.id)} fallback={<li class="px-3 py-2 text-sm text-earth">No items yet.</li>}>{id => {
                            const row = () => cash()[kind].find(item => item.id === id)!;
                            return <EditorRow id={id} name={row().label} details={formatRupiah(row().amount)} hasError={rowHasError(kind, id)} open={() => openItem({ kind, id })} />;
                          }}</For>
                        </ItemList>
                      );
                    }}</For>
                    <Show when={props.expenseBreakdown}><p class="text-sm text-earth">Reference expenses · {props.expenseBreakdown}</p></Show>
                  </>
                }
              >
                <CashFlowBreakdownList income={cash().income} expenses={cash().expenses} />
              </Show>
              <div class="border-t border-forest/15 pt-4">
                <NumberField draft={fieldDraft} id="planner-reserve" label="Reserve (Rp)" unit="Rp" value={cash().reserve} change={reserve => editCash({ reserve })} />
              </div>
            </Match>
            <Match when={view()?.kind === "income" || view()?.kind === "expenses"}>
              <Show when={view()} keyed>{current => {
                const kind = current.kind === "income" ? "income" : "expenses";
                const row = () => cash()[kind].find(item => item.id === current.id);
                const update = (key: "label" | "amount", value: string | number) =>
                  editCash({ [kind]: cash()[kind].map(item => item.id === current.id ? { ...item, [key]: value } : item) });
                return (
                  <Show when={row()}>{item => (
                    <>
                      <TextField draft={fieldDraft} id={`planner-${kind}-${current.id}-name`} label="Name" value={item().label} change={value => update("label", value)} />
                      <NumberField draft={fieldDraft} id={`planner-${kind}-${current.id}-amount`} label="Amount (Rp)" unit="Rp" value={item().amount} change={value => update("amount", value)} />
                      <button type="button" class={editorButton + " justify-self-start text-[#991b1b]"} onClick={() => removeItem(
                        current.id,
                        cash()[kind].map(entry => entry.id),
                        `add-${kind}`,
                        () => editCash({ [kind]: cash()[kind].filter(entry => entry.id !== current.id) }),
                      )}>Remove item</button>
                    </>
                  )}</Show>
                );
              }}</Show>
            </Match>
            <Match when={props.kind === "allocation"}>
              <NumberField draft={fieldDraft} id="planner-contribution" label="Portfolio contribution (Rp)" unit="Rp" value={cash().requestedContribution} change={requestedContribution => editCash({ requestedContribution })} />
              <NumberField draft={fieldDraft} id="planner-savings" label="Savings balance (Rp)" unit="Rp" hint={`Saved for ${formatBillDate(initialPeriod.start)} – ${formatBillDate(initialPeriod.end)}.`} value={cash().savingsBalance} change={savingsBalance => editCash({ savingsBalance })} />
            </Match>
            <Match when={props.kind === "portfolio"}>
              <p role="status" class="rounded-lg bg-sage px-3 py-2 text-sm text-forest" classList={{ "!bg-sand !text-[#854d0e]": targetWeight() > 100 }}>
                Target weight <strong>{percentage(targetWeight())}</strong>
                <Show when={targetWeight() > 100}> · Reduce the total to 100% or less to calculate allocations.</Show>
              </p>
              <Switch>
                <Match when={!view()}>
                  <NumberField draft={fieldDraft} id="planner-capital" label="Starting capital (Rp)" unit="Rp" value={portfolio().capital} change={capital => editPortfolio({ capital })} />
                  <ItemList title="Baskets" addLabel="Add basket" addId="add-baskets" add={() => {
                    const id = crypto.randomUUID();
                    editPortfolio({ baskets: [...portfolio().baskets, { id, name: "New basket" }] });
                    openItem({ kind: "basket", id });
                  }}>
                    <For each={portfolio().baskets} fallback={<li class="px-3 py-2 text-sm text-earth">No baskets yet.</li>}>{basket => {
                      const basketAssets = () => portfolio().assets.filter(asset => asset.basketId === basket.id);
                      return <EditorRow id={basket.id} name={basket.name} hasError={basketHasError(basket.id)}
                        details={`${percentage(weightSum(basketAssets()))} · ${pluralize(basketAssets().length, "asset")}`}
                        open={() => openItem({ kind: "basket", id: basket.id })} />;
                    }}</For>
                  </ItemList>
                </Match>
                <Match when={view()?.kind === "basket"}>
                  <Show when={view()?.id} keyed>{id => {
                    const basket = () => portfolio().baskets.find(item => item.id === id);
                    const assets = () => portfolio().assets.filter(asset => asset.basketId === id);
                    return (
                      <Show when={basket()}>{currentBasket => (
                        <>
                          <TextField draft={fieldDraft} id={`planner-basket-${id}-name`} label="Basket name" value={currentBasket().name}
                            change={name => editPortfolio({ baskets: portfolio().baskets.map(item => item.id === id ? { ...item, name } : item) })} />
                          <ItemList title="Assets" detail={`${percentage(weightSum(assets()))} · ${pluralize(assets().length, "asset")}`} addLabel="Add asset" addId={`add-assets-${id}`} add={() => {
                            const assetId = crypto.randomUUID();
                            editPortfolio({ assets: [...portfolio().assets, { id: assetId, basketId: id, symbol: "New asset", weight: 0 }] });
                            openItem({ kind: "asset", id: assetId, basketId: id });
                          }}>
                            <For each={assets()} fallback={<li class="px-3 py-2 text-sm text-earth">No assets in this basket.</li>}>{asset =>
                              <EditorRow id={asset.id} name={asset.symbol} details={percentage(asset.weight)} hasError={rowHasError("asset", asset.id)}
                                open={() => openItem({ kind: "asset", id: asset.id, basketId: id })} />
                            }</For>
                          </ItemList>
                          <div class="grid justify-items-start gap-1">
                            <button type="button" class={editorButton + " text-[#991b1b]"} disabled={assets().length > 0}
                              aria-describedby={assets().length > 0 ? `planner-basket-${id}-remove-hint` : undefined}
                              onClick={() => removeItem(
                                id,
                                portfolio().baskets.map(entry => entry.id),
                                "add-baskets",
                                () => editPortfolio({ baskets: portfolio().baskets.filter(entry => entry.id !== id) }),
                              )}>Remove basket</button>
                            <Show when={assets().length > 0}>
                              <p id={`planner-basket-${id}-remove-hint`} class="text-sm text-earth">Move or remove the assets before removing this basket.</p>
                            </Show>
                          </div>
                        </>
                      )}</Show>
                    );
                  }}</Show>
                </Match>
                <Match when={view()?.kind === "asset"}>
                  <Show when={view()?.id} keyed>{id => {
                    const asset = () => portfolio().assets.find(item => item.id === id);
                    return (
                      <Show when={asset()}>{currentAsset => (
                        <>
                          <TextField draft={fieldDraft} id={`planner-asset-${id}-name`} label="Asset symbol" value={currentAsset().symbol} change={symbol => editAsset(id, { symbol })} />
                          <NumberField draft={fieldDraft} id={`planner-asset-${id}-weight`} label="Target weight (%)" unit="%" max={100} step={0.01}
                            value={currentAsset().weight} change={weight => editAsset(id, { weight })} />
                          <Field id={`planner-asset-${id}-basket`} label="Basket">
                            <select id={`planner-asset-${id}-basket`} class={editorInput + " cursor-pointer"} value={currentAsset().basketId}
                              onChange={event => editAsset(id, { basketId: event.currentTarget.value })}>
                              <For each={portfolio().baskets}>{item => <option value={item.id} selected={currentAsset().basketId === item.id}>{item.name}</option>}</For>
                            </select>
                          </Field>
                          <button type="button" class={editorButton + " justify-self-start text-[#991b1b]"} onClick={() => {
                            const parentBasketId = view()?.basketId ?? currentAsset().basketId;
                            const siblingIds = portfolio().assets.filter(entry => entry.basketId === parentBasketId).map(entry => entry.id);
                            removeItem(
                              id,
                              siblingIds,
                              `add-assets-${parentBasketId}`,
                              () => editPortfolio({ assets: portfolio().assets.filter(entry => entry.id !== id) }),
                            );
                          }}>Remove asset</button>
                        </>
                      )}</Show>
                    );
                  }}</Show>
                </Match>
              </Switch>
            </Match>
            <Match when={props.kind === "returns"}>
              <NumberField draft={fieldDraft} id="planner-savings-rate" label="Savings annual rate (%)" unit="%" min={-100} max={1000} step={0.01}
                hint="Applies to the savings target and current savings balance." value={cash().savingsRate} change={savingsRate => editCash({ savingsRate })} />
              <NumberField draft={fieldDraft} id="planner-portfolio-rate" label="Portfolio annual return (%)" unit="%" min={-100} max={1000} step={0.01}
                hint="Applies to the portfolio’s starting capital." value={portfolio().returnRate} change={returnRate => editPortfolio({ returnRate })} />
            </Match>
          </Switch>
        </div>
        <footer class="shrink-0 space-y-2 border-t border-forest/15 bg-page-bg px-4 py-3 sm:px-6">
          <Show when={validationError()}>{message => <p role="alert" class="text-sm text-[#991b1b]">{message()}</p>}</Show>
          <Show when={storageError()}><p role="alert" class="text-sm text-[#991b1b]">This browser couldn’t save your changes. They’re still here. Try saving again.</p></Show>
          <Show when={discard()} fallback={
            <div class="flex flex-wrap justify-end gap-2">
              <button type="button" class={editorButton} onClick={requestClose}>Cancel</button>
              <button type="submit" class={"min-h-11 cursor-pointer rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white hover:bg-mid-green disabled:cursor-default disabled:opacity-50 " + editorFocus} disabled={!dirty()}>Save changes</button>
            </div>
          }>
            <p class="text-sm font-medium text-forest">Discard unsaved changes?</p>
            <div class="flex flex-wrap justify-end gap-2">
              <button id="planner-keep-editing" type="button" class={editorButton} onClick={() => { setDiscard(false); cancelButton.focus(); }}>Keep editing</button>
              <button type="button" class={editorButton + " text-[#991b1b]"} onClick={() => dialog.close()}>Discard changes</button>
            </div>
          </Show>
        </footer>
      </form>
    </dialog>
  );
}
