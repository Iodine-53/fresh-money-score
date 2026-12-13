export function formatUsdCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  if (abs >= 1) return `$${value.toFixed(0)}`;
  return `$${value.toPrecision(2)}`;
}

export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (value >= 1000) return `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.01) return `$${value.toFixed(4)}`;
  if (value >= 0.0001) return `$${value.toFixed(6)}`;
  if (value >= 0.00000001) {
    const fixed = value.toFixed(10).replace(/0+$/, "");
    return `$${fixed}`;
  }
  return `$${value.toExponential(2)}`;
}

/** A share of something (0–100), never signed: "33%", not "+33%". */
export function formatSharePct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)}%`;
}

export function formatPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatSignedPct(value: number, digits = 1): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(digits)}%`;
}

export function formatWindow(hours: number): string {
  if (hours < 1) {
    const minutes = Math.max(1, Math.round(hours * 60));
    return `${minutes} min`;
  }
  if (hours < 48)
    return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
  return `${Math.round(hours / 24)}d`;
}

export function shortAddress(address: string, size = 4): string {
  if (!address) return "";
  if (address.length <= size * 2 + 2) return address;
  return `${address.slice(0, size)}…${address.slice(-size)}`;
}

export const ESTABLISHED_MIN_DAYS = 90;

export function tokenAgeDays(
  oldestPoolCreatedAt: string | null | undefined,
  referenceMs = Date.now(),
): number | null {
  if (!oldestPoolCreatedAt) return null;
  const createdMs = Date.parse(oldestPoolCreatedAt);
  if (!Number.isFinite(createdMs) || createdMs <= 0) return null;
  const days = (referenceMs - createdMs) / 86_400_000;
  return days >= 0 ? days : null;
}

export function isEstablishedToken(
  oldestPoolCreatedAt: string | null | undefined,
  referenceMs = Date.now(),
): boolean {
  const days = tokenAgeDays(oldestPoolCreatedAt, referenceMs);
  return days !== null && days > ESTABLISHED_MIN_DAYS;
}

export function formatEstablishedBadge(
  oldestPoolCreatedAt: string | null | undefined,
  referenceMs = Date.now(),
): string | null {
  const days = tokenAgeDays(oldestPoolCreatedAt, referenceMs);
  if (days === null || days <= ESTABLISHED_MIN_DAYS) return null;
  const months = Math.max(3, Math.floor(days / 30.4375));
  const ageText = months < 24 ? `${months} mo old` : `${Math.floor(months / 12)} yr old`;
  return `Established · ${ageText}`;
}

