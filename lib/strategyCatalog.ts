// lib/strategyCatalog.ts

export type StrategyMeta = {
  key: string;
  name: string;
  description: string;
  icon?: string | null;
};

export const STRATEGY_CATALOG: StrategyMeta[] = [
  { key: "arbitrage", name: "ARB•FADE", icon: "🧮", description: "Арбітражні вікна та повернення до норми." },
  // Key lowercases to the registry/bridge key "arbitrageride". Same сигнал, що й ARB•FADE, але
  // торгуємо за рухом, а не проти нього (див. TapeArbitrageRideEngine.cs).
  { key: "arbitrageRide", name: "ARB•RIDE", icon: "🏄", description: "Те саме арбітражне відхилення, але за рухом, а не проти нього." },
  { key: "pumpAndDump", name: "Pump & Dump", icon: "🚀", description: "Імпульсний зліт і різкий злив." },
  { key: "breakout", name: "Breakout", icon: "📈", description: "Пробій рівня та продовження руху." },
  // Display name only (2026-10-01, the operator's own instruction) — key/bridgeStrategyId/hotkeys/
  // routes/storage are all UNCHANGED ("reversal"/"stream.reversal" etc throughout), only the label
  // shown in the UI picked up the CLO• prefix (CLO = enters at the CLOSE, distinguishing this family
  // from OPG•Reversal/OPG•Continuum, which enter at the OPEN).
  { key: "reversal", name: "CLO•Reversal", icon: "🧭", description: "Розворот після екстремуму (вхід по клоузу)." },
  { key: "continuum", name: "CLO•Continuum", icon: "🌊", description: "Продовження руху після екстремуму (вхід по клоузу)." },
  { key: "opgReversal", name: "OPG•Reversal", icon: "🔔", description: "Розворот навколо відкриття ринку, вхід по ціні оупена." },
  { key: "opgColision", name: "OPG•Colision", icon: "💥", description: "Фейд відхилень перших хвилин після оупена: ліміти в σ, хедж бетою, вихід через 15 хвилин." },
  { key: "opgResist", name: "OPG•Resist", icon: "🧱", description: "Біни Stack% по 2%: вхід проти гепа там, де бін історично відбивався." },
  { key: "opgContinuum", name: "OPG•Continuum", icon: "🌊", description: "Продовження руху навколо відкриття ринку, вхід по ціні оупена." },
  { key: "opgFade", name: "OPG•Fade", icon: "🌅", description: "Фейд відхилення від бенчмарку (ZAP%) навколо відкриття ринку, вхід по ціні оупена." },
  { key: "opgRide", name: "OPG•Ride", icon: "🏄", description: "Проїзд відхилення від бенчмарку (ZAP%) навколо відкриття ринку, вхід по ціні оупена." },
  { key: "opgRootation", name: "OPG•Rootation", icon: "🔄", description: "О 9:30:40 порівнює ціну з ціною на 9:30: вище — бай, нижче — сел, лімітна ціна = ціна на 9:30." },
  // The only OPG-family entry that does NOT fill at the open: the triggering minute inside
  // 09:15-09:21 is the fill and 09:30 is the exit. Its signal is ZAP SIG (dev_sig), in SIGMAS, not
  // ZAP% — see StretchFadeGate.cs. Key lowercases to the registry/bridge key "stretchfade".
  { key: "stretchFade", name: "STRETCH•FADE", icon: "📐", description: "Тікери, що вже стоять більше ніж на 1σ від бенчмарку на 9:15-9:21 (ZAP SIG): плюс — продаємо, мінус — купуємо. Вхід на тій же хвилині, вихід о 9:30." },
  { key: "stretchRide", name: "STRETCH•RIDE", icon: "🏄", description: "Те саме відхилення (ZAP SIG, 9:15-9:21), але за рухом: плюс — купуємо, мінус — продаємо. Вхід на тій же хвилині, вихід о 9:30." },
  { key: "earnings", name: "Earnings", icon: "🧳", description: "Рухи навколо звітності та пост-ефект." },
  { key: "gap", name: "Gap Play", icon: "⛳️", description: "Гепи та їх відпрацювання." },
  { key: "pullback", name: "PullBack", icon: "🪝", description: "Стак, що стоїть задалеко від вчорашнього закриття, розвертаємо о 4:30/5:00/5:30, вихід гепом." },
  { key: "vwapBounce", name: "VWAP•BOUNCE", icon: "〰️", description: "Реакція ціни на VWAP." },
  { key: "uptickRule", name: "Uptick Rule", icon: "🛡️", description: "Падіння 10%+ і поведінка після правила." },
  { key: "quartalDep", name: "Quartal Dep", icon: "📅", description: "Квартальні залежності й події." },
  { key: "dayTwo", name: "DAY•TWO", icon: "2️⃣", description: "Другий день після події." },
  { key: "opendoor", name: "OPEN•DOOR", icon: "🚪", description: "Відкриття ринку: сетапи та статистика." },
  { key: "openfade", name: "OPEN•FADE", icon: "🪞", description: "Фейд відхилення стака в сігмах на відкритті." },
  { key: "openride", name: "OPEN•RIDE", icon: "🏄", description: "Те саме відхилення, але за рухом: мінус — сел, плюс — бай." },
  { key: "pairflux", name: "PairFlux", icon: "⚖️", description: "Пари, що ходять разом: торгівля розходження спреду та його зведення." },
  { key: "rLine", name: "R-Line", icon: "📏", description: "Рівні ризику/нагороди та відпрацювання." },
  { key: "intraDance", name: "Intra Dance", icon: "🩰", description: "Інтра-динаміка: рух/нормалізація." },
  // Key was "morningLounch" (a placeholder, never wired to anything) until 2026-10-17; renamed to
  // "morLaunch" so it lowercases to the registry/bridge key "morlaunch" the way every other live
  // strategy's does (see lib/caesar/schedule.ts's own note on that convention).
  { key: "morLaunch", name: "LAUNCH•MORNING", icon: "🌅", description: "Різкий рух 03:50-04:20 беремо в протилежну сторону, вихід гепом на 9:30." },
  // Evening twin of the entry above (operator, 2026-10-24): the same Sonar with the clock moved to 15:50-16:20. Sonar only so
  // far - no scanner/stream/server strategy. Key lowercases to the registry/bridge key "launchevening".
  { key: "launchEvening", name: "LAUNCH•EVENING", icon: "🌆", description: "Різкий рух 15:50-16:20 беремо в протилежну сторону. Поки що лише Sonar." },
  // A second, unrelated way to run Morning Launch's thesis (operator's own, 2026-10-20): no tape,
  // no signal — a scheduled keystroke macro against TradingApp's own Basket feature (03:58 places
  // resting limits on everything in the basket, 04:01 cancels what's left — MOVED from 04:02,
  // 2026-10-25). A fill is never auto-exited; the card exists purely to show its own P&L. See
  // MorLaunchBasketServerStrategy.cs's own header comment on the bridge for the full spec.
  { key: "morLaunchBasket", name: "LAUNCH•MORNING•BASKET", icon: "🧺", description: "Лімітки на весь баскет о 3:58, скасування о 4:01 — ловимо різкий рух 3:59-4:00. Вихід ручний." },
  // The evening twin of the entry above (operator's own, 2026-10-24): the same basket macro, only the
  // clock moves to the 16:00 transition (15:58 limits, 16:02 Ctrl+Q cancel). Key lowercases to the
  // registry/bridge key "launcheveningbasket". See LaunchEveningBasketServerStrategy.cs.
  { key: "launchEveningBasket", name: "LAUNCH•EVENING•BASKET", icon: "🌇", description: "Лімітки на весь баскет о 15:58, скасування о 16:02 — ловимо різкий рух 15:59-16:00. Вихід ручний." },
  // New strategy (operator, 2026-10-27): weekday signal is the SAME filtered universe mechanism
  // every LAUNCH-family member uses, but the per-ticker rating is read straight off Arbitrage's own
  // published file under its PRE class (SpreadometerSonarLiveParamsService/SpreadometerSonarSnapshotService,
  // renamed from LimiterSonarLiveParamsService/LimiterSonarSnapshotService 2026-11-02),
  // not a strategy-of-its-own notebook file. Sonar only so far — no entry/exit logic defined yet, so
  // Scanner/Stream have no backtest or live dispatch behind them. Key lowercases to the registry/
  // bridge key "limiter".
  { key: "limiter", name: "Limiter", icon: "🚧", description: "Список тікерів, відфільтрований як у LAUNCH-групі; рейтинг — PRE-клас з файлу арбітража. Поки що лише Sonar." },
  // SPREADOMETER — named LIMITER•BASKET until the operator renamed it on 2026-10-30; the strategy,
  // its macro and its window are unchanged. The old id lives on in two places on purpose: the
  // bridge translates it on load (StrategyIdMigrations) and RENAMED_STRATEGY_KEYS below does the
  // same for a Caesar plan saved in this browser, so neither a saved plan nor a saved on/off flag
  // is lost. Note it is NOT the "limiter" entry above — that one is the Sonar/universe surface and
  // keeps its own name.
  //
  // What it does (operator, 2026-10-28, corrected same day: hourly -> every 30 min, plus
  // ticker-reservation priority over ARK): unlike the two basket strategies above, this one repeats
  // every HALF HOUR (21:01-09:00, Ctrl+Q cancel first each cycle, jittered +/-5 min, 04:00 shifted
  // to 04:05-04:10 to stay clear of Launch•Morning's own 03:58-04:01). During the ARK band
  // (04:00-09:30) a ticker it has a resting limit on is off-limits to every other strategy — it has
  // top priority on its own list there. Key lowercases to the registry/bridge key "spreadometer".
  // See SpreadometerServerStrategy.cs.
  { key: "spreadometer", name: "Spreadometer", icon: "⏱️", description: "Щопівгодини (21:01-9:00, джиттер ±5хв): Ctrl+Q, потім лімітки на відфільтрований список — пріоритетний на ARK. Вихід ручний." },
  { key: "coupleDating", name: "Couple Dating", icon: "💞", description: "Парні залежності (SPY/QQQ тощо)." },
  { key: "volumeArrival", name: "Volume Arrival", icon: "📊", description: "Аномальний об’єм як тригер." },
  { key: "latePrint", name: "Late Print", icon: "🕯️", description: "Пізні принти та поведінка ціни." },
  { key: "chrono", name: "ChronoFlow", icon: "⏳", description: "Таймінг-потоки та хронологічні патерни." },
  { key: "powerHour", name: "Power Hour", icon: "⚡️", description: "Фінальна година сесії: сплеск волатильності та закриття позицій." },
];

export const STRATEGY_BY_KEY = Object.fromEntries(
  STRATEGY_CATALOG.map((s) => [s.key, s])
) as Record<string, StrategyMeta>;

/**
 * Catalog keys that have been RENAMED: old key -> current key.
 *
 * A catalog key is what a saved Caesar plan stores its rows under (CAESAR_PLAN_LS_KEY, in THIS
 * browser's localStorage — the bridge only holds the enabled flag, the assignments are pushed from
 * here). sanitizeCaesarPlan drops a row whose key is no longer in the catalog, which is right for a
 * strategy that genuinely left and quietly wrong for one that was merely renamed: the row would
 * disappear from the schedule, and the next push would delete the assignment on the bridge too. So
 * renames are translated on load instead, and the plan rewrites itself into the new spelling.
 *
 * The bridge keeps its own twin of this for the ids it persists — see StrategyIdMigrations.cs.
 * Entries are kept forever: a browser that has not been opened since before the rename still has
 * the old plan in its localStorage.
 */
export const RENAMED_STRATEGY_KEYS: Record<string, string> = {
  // LIMITER•BASKET -> Spreadometer (the operator's own rename, 2026-10-30).
  limiterBasket: "spreadometer",
};

/** The catalog key this one is known by today; unknown and already-current keys pass through. */
export function currentStrategyKey(key: string): string {
  return RENAMED_STRATEGY_KEYS[key] ?? key;
}