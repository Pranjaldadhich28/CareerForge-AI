export function formatScore(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isoDate) {
    return '—';
  }
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  try {
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '—';
  }
}

export function formatShortDateTime(isoDate: string | null | undefined): string {
  if (!isoDate) {
    return '—';
  }
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  try {
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export interface ScoreChangeDisplay {
  arrow: string;
  text: string;
  srText: string;
  classes: string;
}

export function getScoreChangeDisplay(change: number | null): ScoreChangeDisplay {
  if (change === null) {
    return {
      arrow: '—',
      text: 'No prior score',
      srText: 'No previous interview score to compare.',
      classes: 'text-slate-500',
    };
  }
  if (change === 0) {
    return {
      arrow: '—',
      text: 'No change',
      srText: 'No change from previous interview.',
      classes: 'text-slate-600',
    };
  }
  const abs = formatScore(Math.abs(change));
  const unit = Math.abs(change) === 1 ? 'point' : 'points';
  if (change > 0) {
    return {
      arrow: '↑',
      text: `${abs} ${unit}`,
      srText: `up ${abs} ${unit} from previous interview`,
      classes: 'text-emerald-700',
    };
  }
  return {
    arrow: '↓',
    text: `${abs} ${unit}`,
    srText: `down ${abs} ${unit} from previous interview`,
    classes: 'text-amber-700',
  };
}
