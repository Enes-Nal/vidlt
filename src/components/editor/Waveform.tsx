"use client";

function fallbackWaveform(seed: string, length: number) {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 997;
  }

  return Array.from({ length }, (_, index) => {
    const phase = hash / 31;
    const value = Math.sin(index * 0.39 + phase) * 0.5 + Math.sin(index * 0.13 + phase * 0.4) * 0.32;
    return Math.max(0.08, Math.min(1, Math.abs(value)));
  });
}

export function Waveform({
  values,
  seed = "waveform",
  bars = 80,
  className = "",
  barClassName = "bg-sky-300",
}: {
  values?: number[];
  seed?: string;
  bars?: number;
  className?: string;
  barClassName?: string;
}) {
  const source = values?.length ? values : fallbackWaveform(seed, bars);
  const stride = Math.max(1, Math.floor(source.length / bars));
  const sampled = Array.from({ length: Math.min(bars, source.length) }, (_, index) => {
    const start = index * stride;
    const slice = source.slice(start, start + stride);
    return Math.max(...(slice.length ? slice : [source[index] ?? 0.1]));
  });

  return (
    <div className={`flex h-full min-w-0 items-center gap-[2px] ${className}`}>
      {sampled.map((value, index) => (
        <span
          key={index}
          className={`w-[3px] shrink-0 rounded-full ${barClassName}`}
          style={{
            height: `${Math.max(12, value * 92)}%`,
            opacity: 0.24 + value * 0.62,
          }}
        />
      ))}
    </div>
  );
}
