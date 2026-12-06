export const formatRupiah = (amount: number | null | undefined): string => {
  if (amount == null) return "Rp0";
  const absAmount = Math.abs(amount);
  const formatted = new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(absAmount);
  return (amount < 0 ? "-" : "") + "Rp" + formatted;
};

export const formatRupiahShort = (amount: number | null | undefined): string => {
  if (amount == null) return "Rp0";
  const absAmount = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (absAmount >= 1000000) {
    const value = absAmount / 1000000;
    const formatted = value % 1 === 0 ? value.toString() : value.toFixed(2);
    return sign + "Rp" + formatted.replace(".", ",") + "jt";
  }
  if (absAmount >= 1000) {
    const value = absAmount / 1000;
    const formatted = value % 1 === 0 ? value.toString() : value.toFixed(2);
    return sign + "Rp" + formatted.replace(".", ",") + "rb";
  }
  return sign + "Rp" + absAmount.toString();
};

export const formatMonth = (date: Date): string => {
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
  }).format(date);
};

export const formatDateDetail = (date: string | Date): string => {
  const d = typeof date === "string" ? new Date(date) : date;
  const dateStr = d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    timeZone: "Asia/Jakarta",
  });
  const timeStr = d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  });
  return `${dateStr} ${timeStr} WIB`;
};

export const formatIconName = (name: string | undefined): string => {
  if (!name) return "";
  // Removes "Rounded", "Outlined", "Sharp" etc. if you want generic icons
  // or converts PascalCase to snake_case for the Material Icons font
  return name
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/Rounded|Outlined|Sharp/g, "")
    .toLowerCase();
};

export const formatUSD = (amount: number | null | undefined, decimals = 2): string => {
  if (amount == null) return "$0";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
};

export const formatUSDCompact = (amount: number | null | undefined): string => {
  if (amount == null) return "$0";
  const absAmount = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (absAmount >= 1000000000) {
    return sign + "$" + (absAmount / 1000000000).toFixed(2) + "B";
  }
  if (absAmount >= 1000000) {
    return sign + "$" + (absAmount / 1000000).toFixed(2) + "M";
  }
  if (absAmount >= 1000) {
    return sign + "$" + (absAmount / 1000).toFixed(2) + "K";
  }
  return formatUSD(amount);
};

export const formatPercent = (amount: number | null | undefined, decimals = 2): string => {
  if (amount == null) return "0%";
  const value = amount * 100;
  return (value > 0 ? "+" : "") + value.toFixed(decimals) + "%";
};

export const formatMultiple = (amount: number | null | undefined): string => {
  if (amount == null) return "0.00x";
  return amount.toFixed(2) + "x";
};

export type MoneyCurrency = "IDR" | "USD";

export interface MoneyInputOptions {
  allowDecimal?: boolean;
  maxDecimals?: number;
  allowNegative?: boolean;
}

const getMoneyOptions = (currency: MoneyCurrency, options?: MoneyInputOptions) => ({
  allowDecimal: options?.allowDecimal ?? currency === "USD",
  maxDecimals: options?.maxDecimals ?? 2,
  allowNegative: options?.allowNegative ?? false,
});

const normalizeIntegerDigits = (digits: string): string => {
  if (!digits) return "";
  return digits.replace(/^0+(?=\d)/, "");
};

const formatIntegerGroup = (digits: string, separator: "." | ","): string => {
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
};

export const formatMoneyValue = (
  value: number | string | null | undefined,
  currency: MoneyCurrency,
  options?: MoneyInputOptions,
): string => {
  if (value === null || value === undefined || value === "") return "";
  const { allowDecimal, maxDecimals, allowNegative } = getMoneyOptions(currency, options);
  const thousandsSep: "." | "," = currency === "USD" ? "," : ".";
  const decimalSep: "." | "," = currency === "USD" ? "." : ",";

  let raw: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    const normalized = value === 0 ? 0 : value;
    if (!allowDecimal) {
      raw = String(Math.round(normalized));
    } else {
      raw = String(normalized);
      if (raw.includes("e") || raw.includes("E")) {
        raw = normalized.toFixed(maxDecimals).replace(/\.?0+$/, "");
      }
    }
  } else {
    raw = value.trim();
  }

  if (!raw) return "";
  const negative = allowNegative && raw.startsWith("-");
  const unsigned = raw.replace(/^-/, "");
  if (!unsigned) return negative ? "-" : "";

  const dotIndex = unsigned.indexOf(".");
  const hasDecimal = allowDecimal && dotIndex !== -1;
  const intDigits = normalizeIntegerDigits(
    (hasDecimal ? unsigned.slice(0, dotIndex) : unsigned).replace(/\D/g, ""),
  );
  const fracDigits = hasDecimal
    ? unsigned.slice(dotIndex + 1).replace(/\D/g, "").slice(0, maxDecimals)
    : "";

  if (!intDigits && !hasDecimal) return negative ? "-" : "";

  const formattedInt = intDigits
    ? formatIntegerGroup(intDigits, thousandsSep)
    : hasDecimal
      ? "0"
      : "";
  const prefix = negative ? "-" : "";
  return hasDecimal ? `${prefix}${formattedInt}${decimalSep}${fracDigits}` : `${prefix}${formattedInt}`;
};

export const parseMoneyInput = (
  input: string,
  currency: MoneyCurrency,
  options?: MoneyInputOptions,
): { raw: string; display: string; numeric: number } => {
  const { allowDecimal, maxDecimals, allowNegative } = getMoneyOptions(currency, options);
  const trimmed = input.trim().replace(currency === "USD" ? /^\$\s*/ : /^Rp\s*/i, "");
  const negative = allowNegative && trimmed.startsWith("-");
  const unsigned = trimmed.replace(/^-/, "");

  let rawUnsigned = "";
  if (currency === "USD") {
    // In USD, commas are thousands separators and dot is the decimal separator.
    const cleaned = unsigned.replace(/,/g, "").replace(/[^0-9.]/g, "");
    if (allowDecimal) {
      const dotIndex = cleaned.indexOf(".");
      if (dotIndex !== -1) {
        const intPart = normalizeIntegerDigits(cleaned.slice(0, dotIndex).replace(/\D/g, ""));
        const fracPart = cleaned.slice(dotIndex + 1).replace(/\D/g, "").slice(0, maxDecimals);
        rawUnsigned = `${intPart || "0"}.${fracPart}`;
      } else {
        rawUnsigned = normalizeIntegerDigits(cleaned.replace(/\D/g, ""));
      }
    } else {
      rawUnsigned = normalizeIntegerDigits(cleaned.replace(/\D/g, ""));
    }
  } else {
    // In IDR, dots are thousands separators and comma is the decimal separator.
    const cleaned = unsigned.replace(/\./g, "").replace(/[^0-9,]/g, "");
    if (allowDecimal) {
      const commaIndex = cleaned.indexOf(",");
      if (commaIndex !== -1) {
        const intPart = normalizeIntegerDigits(cleaned.slice(0, commaIndex).replace(/\D/g, ""));
        const fracPart = cleaned.slice(commaIndex + 1).replace(/\D/g, "").slice(0, maxDecimals);
        rawUnsigned = `${intPart || "0"}.${fracPart}`;
      } else {
        rawUnsigned = normalizeIntegerDigits(cleaned.replace(/\D/g, ""));
      }
    } else {
      rawUnsigned = normalizeIntegerDigits(cleaned.replace(/\D/g, ""));
    }
  }

  const raw = rawUnsigned ? `${negative ? "-" : ""}${rawUnsigned}` : negative ? "-" : "";
  const display = formatMoneyValue(raw, currency, options);
  const parsed = raw && raw !== "-" ? Number(raw) : 0;
  const numeric = Number.isFinite(parsed) ? (parsed === 0 ? 0 : parsed) : 0;
  return { raw, display, numeric };
};

export const applyMoneyInput = (
  input: HTMLInputElement,
  currency: MoneyCurrency,
  options?: MoneyInputOptions,
): { raw: string; display: string; numeric: number } => {
  const { allowDecimal, allowNegative } = getMoneyOptions(currency, options);
  const decimalChar = currency === "USD" ? "." : ",";
  const isSignificant = (ch: string) =>
    (ch >= "0" && ch <= "9") ||
    (allowDecimal && ch === decimalChar) ||
    (allowNegative && ch === "-");

  const prevValue = input.value;
  const caret = input.selectionStart;
  const sigBeforeCaret =
    typeof caret === "number"
      ? [...prevValue.slice(0, caret)].filter(isSignificant).length
      : null;

  const result = parseMoneyInput(prevValue, currency, options);
  input.value = result.display;

  if (
    sigBeforeCaret !== null &&
    typeof document !== "undefined" &&
    document.activeElement === input
  ) {
    let seen = 0;
    let nextPos = result.display.length;
    for (let i = 0; i < result.display.length; i++) {
      if (seen >= sigBeforeCaret) {
        nextPos = i;
        break;
      }
      if (isSignificant(result.display[i])) seen++;
    }
    try {
      input.setSelectionRange(nextPos, nextPos);
    } catch {
      // Ignore selection errors on unsupported input types.
    }
  }

  return result;
};

export const formatNumericInput = (val: string): string => {
  if (!val) return "";
  return formatMoneyValue(val, "IDR", { allowDecimal: false });
};

export const formatUSDInput = (val: string): string => {
  if (!val) return "";
  return formatMoneyValue(val, "USD", { allowDecimal: true, maxDecimals: 8 });
};
export const formatHexColor = (c: string | null | undefined): string | undefined => {
  if (!c) return undefined;
  if (c.startsWith("0x")) {
    return "#" + c.substring(4); // Skip 0x and Alpha FF
  }
  return c;
};

import { createSignal } from "solid-js";
import { DEFAULT_CONFIG } from "../config/defaults";

const [usdRate, setUsdRate] = createSignal(DEFAULT_CONFIG.usdRate);
export const getUsdRate = () => usdRate();
export const setUsdExchangeRate = (rate: number) => setUsdRate(rate);

let _usdRateReadyResolve: (rate: number) => void;
let _usdRateReadySet = false;
export const usdRateReady = new Promise<number>((resolve) => {
  _usdRateReadyResolve = resolve;
});
export const setUsdRateOnce = (rate: number) => {
  setUsdRate(rate);
  if (!_usdRateReadySet) {
    _usdRateReadySet = true;
    _usdRateReadyResolve(rate);
  }
};

export const formatPortfolioValue = (
  amount: number,
  displayCurrency: 'IDR' | 'USD',
  isShort = false,
  nativeCurrency: 'IDR' | 'USD' = 'IDR',
  customRate?: number,
) => {
  let displayAmount = amount;

  if (nativeCurrency === 'USD' && displayCurrency === 'IDR') {
    // USD Portfolio → display as IDR: multiply by customRate if provided, otherwise live rate
    displayAmount = amount * (customRate !== undefined ? customRate : getUsdRate());
  } else if (nativeCurrency === 'IDR' && displayCurrency === 'USD') {
    // IDR Portfolio → display as USD: divide by customRate if provided, otherwise live rate
    displayAmount = amount / (customRate !== undefined ? customRate : getUsdRate());
  }
  // If displayCurrency === nativeCurrency, no conversion is needed

  if (displayCurrency === 'USD') {
    return isShort ? formatUSDCompact(displayAmount) : formatUSD(displayAmount);
  }
  return isShort ? formatRupiahShort(displayAmount) : formatRupiah(displayAmount);
};

export const getCurrencyPills = (isIDR: boolean) => {
  if (isIDR) {
    return [
      { label: "Rp1.000.000", value: "1000000" },
      { label: "Rp5.000.000", value: "5000000" },
      { label: "Rp10.000.000", value: "10000000" },
    ];
  } else {
    return [
      { label: "$100", value: "100" },
      { label: "$200", value: "200" },
      { label: "$500", value: "500" },
    ];
  }
};

export const calculateDisplayGainAndPercentage = (
  totalValue: number,
  initialCapital: number,
  priceCurrency: number,
  nativeCurrency: 'IDR' | 'USD',
  displayCurrency: 'IDR' | 'USD',
) => {
  // 1. Calculate Total Value in Display Currency
  // Total Value is always converted using the current live rate (getUsdRate())
  let displayTotalValue = totalValue;
  if (nativeCurrency === 'USD' && displayCurrency === 'IDR') {
    displayTotalValue = totalValue * getUsdRate();
  } else if (nativeCurrency === 'IDR' && displayCurrency === 'USD') {
    displayTotalValue = totalValue / getUsdRate();
  }

  // 2. Calculate Initial Capital in Display Currency
  // Initial Capital is converted using the historical rate (priceCurrency)
  let displayInitialCapital = initialCapital;
  if (nativeCurrency === 'USD' && displayCurrency === 'IDR') {
    displayInitialCapital = initialCapital * priceCurrency;
  } else if (nativeCurrency === 'IDR' && displayCurrency === 'USD') {
    displayInitialCapital = initialCapital / priceCurrency;
  }

  // 3. Calculate Gain in Display Currency
  const displayGain = displayTotalValue - displayInitialCapital;

  // 4. Calculate Gain Percentage in Display Currency
  const displayGainPercentage = displayInitialCapital > 0 
    ? (displayGain / displayInitialCapital) * 100 
    : 0;

  return {
    gain: displayGain,
    percentage: displayGainPercentage,
    isPositive: displayGain >= 0,
  };
};
