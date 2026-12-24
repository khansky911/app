export function formatPKR(amount: number): string {
  return `Rs ${amount.toLocaleString('en-PK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

// Adds thousand separators to a numeric string while preserving typing state
// (trailing dots, partial decimals). Strips non-digits first.
export function formatAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  const intPart = parts[0] ?? '';
  const decimals = parts.length > 1 ? parts.slice(1).join('.') : null;
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (decimals !== null) {
    return decimals === ''
      ? `${withCommas}.`
      : `${withCommas}.${decimals}`;
  }
  return withCommas;
}

// Converts a comma-formatted input string back to a plain number string
// (e.g. "123,500.50" -> "123500.50") for parsing and storage.
export function parseAmountInput(formatted: string): string {
  return formatted.replace(/,/g, '');
}

// Short readable ID (e.g. "T-4F8K2A") derived from a random UUID, used for
// thaan and worker codes shown on cards and QR labels.
export function shortId(prefix: string, uuid: string): string {
  const hex = uuid.replace(/-/g, '');
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[parseInt(hex.slice(i * 2, i * 2 + 2), 16) % 36];
  }
  return `${prefix}-${code}`;
}

export function formatMeters(m: number): string {
  return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(2)} m`;
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-PK', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTime(ts: number): string {
  return `${formatDate(ts)} · ${formatTime(ts)}`;
}

export function formatDuration(fromMs: number, toMs: number | null): string {
  const end = toMs ?? Date.now();
  const diff = Math.max(0, end - fromMs);
  const hours = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function todayLabel(): string {
  return new Date().toLocaleDateString('en-PK', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}
