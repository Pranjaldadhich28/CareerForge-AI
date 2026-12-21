interface ScoreBarProps {
  score: number;
  title?: string;
  subtitle?: string;
}

export function ScoreBar({
  score,
  title = 'Estimated alignment',
  subtitle = 'This is an estimate based on visible resume evidence, not a guaranteed ATS score.',
}: ScoreBarProps) {
  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));

  let barColorClass = 'bg-amber-500';
  let textColorClass = 'text-amber-700';

  if (clampedScore >= 75) {
    barColorClass = 'bg-emerald-600';
    textColorClass = 'text-emerald-700';
  } else if (clampedScore >= 50) {
    barColorClass = 'bg-indigo-600';
    textColorClass = 'text-indigo-700';
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">{title}</p>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
        <div className="flex items-baseline gap-1">
          <span className={`text-3xl font-bold tracking-tight ${textColorClass}`}>
            {clampedScore}
          </span>
          <span className="text-sm font-medium text-slate-500">/ 100</span>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Estimated alignment score"
        aria-valuenow={clampedScore}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
          style={{ width: `${clampedScore}%` }}
        />
      </div>
    </div>
  );
}
