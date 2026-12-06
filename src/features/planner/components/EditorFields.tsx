import { Show, type JSX, type ParentProps } from "solid-js";
import { formatMoneyValue, formatRupiah } from "../../../utils/format";

export const editorFocus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";
export const editorButton = "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold text-forest hover:bg-sage disabled:cursor-default disabled:opacity-50 " + editorFocus;
export const editorInput = "min-h-11 w-full min-w-0 rounded-lg border border-[#78877c] bg-white px-3 py-2 text-base text-forest aria-invalid:border-[#991b1b] " + editorFocus;

export interface FieldDraft {
  read: (id: string, value: string) => string;
  error: (id: string) => string | undefined;
  write: (id: string, value: string, error?: string) => void;
}

export function Field(props: ParentProps<{ id: string; label: string; hint?: string; error?: string }>) {
  return (
    <div class="grid min-w-0 gap-1.5">
      <label for={props.id} class="text-sm font-semibold text-forest">{props.label}</label>
      {props.children}
      <Show when={props.hint}><p id={props.id + "-hint"} class="text-sm text-earth">{props.hint}</p></Show>
      <Show when={props.error}><p id={props.id + "-error"} class="text-sm text-[#991b1b]">{props.error}</p></Show>
    </div>
  );
}

export function NumberField(props: {
  draft: FieldDraft; id: string; label: string; value: number; change: (value: number) => void;
  unit: "Rp" | "%" | "months"; hint?: string; min?: number; max?: number; step?: number;
}) {
  const error = () => props.draft.error(props.id);
  const limits = (value: string) => props.unit === "Rp"
    ? formatRupiah(Number(value))
    : props.unit === "%"
      ? `${value}%`
      : `${value} ${props.unit}`;
  function update(target: HTMLInputElement) {
    const raw = target.value;
    const min = props.min ?? 0;
    const max = props.max ?? 1e12;
    const step = props.step ?? 1;
    const input = raw.trim().replace(
      props.unit === "Rp" ? /^Rp\s*/i : props.unit === "%" ? /\s*%$/ : /\s*months?$/i,
      "",
    );
    const isRupiah = props.unit === "Rp";
    const normalized = isRupiah ? input.replaceAll(".", "") : input.replace(",", ".");
    const parsed = Number(normalized);
    const value = parsed === 0 ? 0 : parsed;
    const validNumber = (isRupiah
      ? /^-?\d[\d.]*$/.test(input) && !input.includes("..")
      : /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) && Number.isFinite(value);
    const steps = (value - min) / step;
    let message: string | undefined;
    if (!input) message = "Enter a value.";
    else if (!validNumber || (props.unit === "Rp" && !Number.isInteger(value))) {
      message = props.unit === "Rp"
        ? "Enter a whole rupiah amount, for example 150.000."
        : props.unit === "months"
          ? "Enter a number, for example 3,5."
          : "Enter a number, for example 3,25.";
    } else if (value < min || value > max) message = `Enter a value from ${limits(String(min))} to ${limits(String(max))}.`;
    else if (Math.abs(steps - Math.round(steps)) > 1e-7) message = `Use increments of ${step}.`;

    if (!message && isRupiah) {
      const formatted = formatMoneyValue(value, "IDR", { allowDecimal: false, allowNegative: min < 0 });
      const caret = target.selectionStart;
      const digitsBeforeCaret = typeof caret === "number"
        ? [...raw.slice(0, caret)].filter(ch => (ch >= "0" && ch <= "9") || ch === "-").length
        : null;
      target.value = formatted;
      if (digitsBeforeCaret !== null && document.activeElement === target) {
        let seen = 0;
        let nextPos = formatted.length;
        for (let i = 0; i < formatted.length; i++) {
          if (seen >= digitsBeforeCaret) {
            nextPos = i;
            break;
          }
          const ch = formatted[i];
          if ((ch >= "0" && ch <= "9") || ch === "-") seen++;
        }
        try { target.setSelectionRange(nextPos, nextPos); } catch { /* noop */ }
      }
      props.draft.write(props.id, formatted, undefined);
      props.change(value);
      return;
    }

    props.draft.write(props.id, raw, message);
    if (!message) props.change(value);
  }
  const initialDisplay = () => props.unit === "Rp"
    ? formatMoneyValue(props.value, "IDR", { allowDecimal: false, allowNegative: (props.min ?? 0) < 0 })
    : String(props.value);
  return (
    <Field id={props.id} label={props.label} hint={props.hint} error={error()}>
      <div class="relative">
        <input id={props.id} class={editorInput + (props.unit === "Rp" ? " pl-10" : props.unit === "%" ? " pr-9" : " pr-20")}
          inputmode={props.unit === "Rp" ? "numeric" : "decimal"} value={props.draft.read(props.id, initialDisplay())}
          aria-invalid={!!error()} aria-describedby={[props.hint && props.id + "-hint", error() && props.id + "-error"].filter(Boolean).join(" ") || undefined}
          onInput={event => update(event.currentTarget)} />
        <span aria-hidden="true" class={"pointer-events-none absolute top-1/2 -translate-y-1/2 text-sm text-earth " + (props.unit === "Rp" ? "left-3" : "right-3")}>{props.unit}</span>
      </div>
    </Field>
  );
}

export function TextField(props: {
  draft: FieldDraft; id: string; label: string; value: string; change: (value: string) => void; optional?: boolean;
}) {
  const error = () => props.draft.error(props.id);
  return (
    <Field id={props.id} label={props.label} error={error()}>
      <input id={props.id} class={editorInput} maxlength={80} value={props.draft.read(props.id, props.value)}
        aria-invalid={!!error()} aria-describedby={error() ? props.id + "-error" : undefined}
        onInput={event => {
          const raw = event.currentTarget.value;
          const value = raw.trim();
          const message = !value && !props.optional
            ? "Enter a name."
            : raw.length > 80
              ? "Use 80 characters or fewer."
              : undefined;
          props.draft.write(props.id, raw, message);
          if (!message) props.change(value);
        }} />
    </Field>
  );
}

export function EditorRow(props: { name: string; details: JSX.Element; id: string; hasError?: boolean; open: () => void }) {
  return (
    <li class="flex min-w-0 items-center justify-between gap-2 border-b border-forest/10 px-3 py-2 last:border-b-0 hover:bg-page-bg">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <p class="wrap-anywhere text-sm font-semibold text-forest">{props.name}</p>
          <Show when={props.hasError}>
            <span class="rounded-full bg-[#fff1f2] px-2 py-0.5 text-xs font-semibold text-[#991b1b]">Needs attention</span>
          </Show>
        </div>
        <div class="wrap-anywhere text-sm tabular-nums text-earth">{props.details}</div>
      </div>
      <button type="button" class={editorButton + " shrink-0"} id={`edit-${props.id}`} aria-label={`Edit ${props.name}`} onClick={props.open}>Edit</button>
    </li>
  );
}
