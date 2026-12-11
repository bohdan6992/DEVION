"use client";

import React from "react";
import clsx from "clsx";
import { MARKET_STATES, type MarketTypeKey } from "../../../lib/marketType";

/** "ALL" = ratings over every day; a state = ratings over that state's days, and only those days shown. */
export type MarketRatingKey = "ALL" | MarketTypeKey;

/** "No day type": a plain circle (the operator's own instruction, 2026-12-11; it used to read ALL). */
const CIRCLE = (
  <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8">
    <circle cx="6" cy="6" r="4.6" />
  </svg>
);

const OPTIONS: ReadonlyArray<{ key: MarketRatingKey; label: React.ReactNode; title: string }> = [
  { key: "ALL", label: CIRCLE, title: "RATE BY DAY: off. RATE / TOTAL / MEAN are counted over every day; the MARKET filter picks the days on its own." },
  ...(
    [
      ["STRONG_DOWN", "↓↓"],
      ["DOWN", "↓"],
      ["FLAT", "="],
      ["UP", "↑"],
      ["STRONG_UP", "↑↑"],
    ] as const
  ).map(([key, label]) => ({
    key,
    label,
    title: `${MARKET_STATES.find((s) => s.key === key)!.hint}  RATE / TOTAL / MEAN are counted over days of this state only, and only such days are shown. Totals are much smaller than in ALL, so lower MINTOTAL.`,
  })),
];

export function parseMarketRating(v: unknown): MarketRatingKey {
  return OPTIONS.find((o) => o.key === v)?.key ?? "ALL";
}

/**
 * Single choice. It sits inside the scanner's control card beside the exit class, LIVE / EXPO and
 * FROZEN, so it takes the card's own button classes and draws no background of its own.
 */
export function MarketRatingSwitch({
  value,
  onChange,
  buttonBase,
  buttonActive,
  buttonInactive,
}: {
  value: MarketRatingKey;
  onChange: (next: MarketRatingKey) => void;
  buttonBase: string;
  buttonActive: string;
  buttonInactive: string;
}) {
  return (
    <div className="flex h-7 items-center gap-2" role="group" aria-label="Rate by day type">
      {OPTIONS.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          aria-pressed={value === o.key}
          aria-label={o.key}
          title={o.title}
          className={clsx(buttonBase, value === o.key ? buttonActive : buttonInactive)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
