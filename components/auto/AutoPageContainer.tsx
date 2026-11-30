"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bridgeUrl } from "../../lib/bridgeBase";
import { deriveStreamExecutionDescriptor, type StreamAutomationConfig, type StreamExecutionDescriptor, type StreamRatingRule } from "../stream/streamEngine";
import ARBFadeScanner from "../scanner/ARBFadeScanner";

type AutoTabKey = "active" | "episodes" | "analytics";
// ARB’s own bands (2026-11-26): the overnight five. GLOBAL stays as the "no band chosen" value
// this page falls back to.
type AutoRuleBand =
  | "PRE_ACT" | "PRE_PAS" | "BLUE_ACT" | "BLUE_PAS" | "ARK_ACT" | "ARK_PAS" | "GLOBAL";

const AUTO_TAB_LS_KEY = "auto.arbitrage.tab";
const AUTO_RULE_BAND_LS_KEY = "auto.arbitrage.rule-band";
const AUTO_AUTOMATION_LS_KEY = "auto.arbitrage.automation";
const LEGACY_STREAM_AUTOMATION_LS_KEY = "stream.arbitrage.automation";

function defaultAutomationConfig(): StreamAutomationConfig {
  return {
    strategyModeEnabled: true,
    minNetEdge: 0.05,
    endSignalThreshold: 0.25,
    maxOpenPositions: 20,
    maxAdds: 3,
    queueDelayMinSeconds: 0,
    queueDelayMaxSeconds: 0,
    exitExecutionMode: "active",
    hedgeMode: "hedged",
    scaleMode: "single",
    sizingMode: "USD",
    sizeValue: 1000,
    dilutionStep: 0.3,
    addDelayMinutes: 0,
    minHoldMinutes: 5,
    exitMode: "normalize",
    printStartTime: "09:20",
    printCloseTime: "09:30",
    noSpreadExit: true,
    betaMode: false,
    startCutoffTime: "09:20",
    preStartTime: "21:00",
  };
}

function readInitialAutoTab(): AutoTabKey {
  if (typeof window === "undefined") return "active";
  try {
    const raw = window.localStorage.getItem(AUTO_TAB_LS_KEY);
    if (raw === "active" || raw === "episodes" || raw === "analytics") return raw;
  } catch {
    // ignore storage issues
  }
  return "active";
}

function isAutoRuleBand(raw: unknown): raw is AutoRuleBand {
  return raw === "PRE_ACT" || raw === "PRE_PAS" || raw === "BLUE_ACT" || raw === "BLUE_PAS"
    || raw === "ARK_ACT" || raw === "ARK_PAS" || raw === "GLOBAL";
}

function readInitialAutoRuleBand(): AutoRuleBand {
  if (typeof window === "undefined") return "GLOBAL";
  try {
    const raw = window.localStorage.getItem(AUTO_RULE_BAND_LS_KEY);
    if (isAutoRuleBand(raw)) {
      return raw;
    }
  } catch {
    // ignore storage issues
  }
  return "GLOBAL";
}

function readInitialAutomationConfig(): StreamAutomationConfig {
  if (typeof window === "undefined") return defaultAutomationConfig();
  try {
    const raw =
      window.localStorage.getItem(AUTO_AUTOMATION_LS_KEY) ??
      window.localStorage.getItem(LEGACY_STREAM_AUTOMATION_LS_KEY);
    if (!raw) return defaultAutomationConfig();
    const parsed = JSON.parse(raw) as Partial<StreamAutomationConfig>;
    return {
      ...defaultAutomationConfig(),
      ...parsed,
      strategyModeEnabled: parsed.strategyModeEnabled !== false,
      minNetEdge: Math.max(0, Number(parsed.minNetEdge) || defaultAutomationConfig().minNetEdge),
      endSignalThreshold: Math.max(0, Number(parsed.endSignalThreshold) || defaultAutomationConfig().endSignalThreshold),
      maxOpenPositions: Math.max(1, Math.trunc(Number(parsed.maxOpenPositions) || defaultAutomationConfig().maxOpenPositions)),
      maxAdds: Math.max(0, Math.trunc(Number(parsed.maxAdds) || defaultAutomationConfig().maxAdds)),
      queueDelayMinSeconds: Math.max(0, Number(parsed.queueDelayMinSeconds) || 0),
      queueDelayMaxSeconds: Math.max(0, Number(parsed.queueDelayMaxSeconds) || 0),
      sizeValue: Math.max(1, Number(parsed.sizeValue) || defaultAutomationConfig().sizeValue),
      dilutionStep: Math.max(0.1, Number(parsed.dilutionStep) || defaultAutomationConfig().dilutionStep),
      addDelayMinutes: Math.max(0, Math.trunc(Number(parsed.addDelayMinutes) || 0)),
      minHoldMinutes: Math.max(0, Math.trunc(Number(parsed.minHoldMinutes) || defaultAutomationConfig().minHoldMinutes)),
      exitExecutionMode: parsed.exitExecutionMode === "passive" ? "passive" : "active",
      hedgeMode: parsed.hedgeMode === "unhedged" ? "unhedged" : "hedged",
      scaleMode: parsed.scaleMode === "scale_in" ? "scale_in" : "single",
      sizingMode: parsed.sizingMode === "TIER" ? "TIER" : "USD",
      exitMode: parsed.exitMode === "print" ? "print" : "normalize",
      printStartTime: typeof parsed.printStartTime === "string" && parsed.printStartTime ? parsed.printStartTime : defaultAutomationConfig().printStartTime,
      printCloseTime: typeof parsed.printCloseTime === "string" && parsed.printCloseTime ? parsed.printCloseTime : defaultAutomationConfig().printCloseTime,
      noSpreadExit: typeof parsed.noSpreadExit === "boolean" ? parsed.noSpreadExit : defaultAutomationConfig().noSpreadExit,
      betaMode: false,
      startCutoffTime: typeof parsed.startCutoffTime === "string" && parsed.startCutoffTime ? parsed.startCutoffTime : defaultAutomationConfig().startCutoffTime,
      preStartTime: typeof parsed.preStartTime === "string" && parsed.preStartTime ? parsed.preStartTime : defaultAutomationConfig().preStartTime,
    };
  } catch {
    return defaultAutomationConfig();
  }
}

export default function AutoPageContainer() {
  const [tab, setTab] = useState<AutoTabKey>(readInitialAutoTab);
  const [ruleBand, setRuleBand] = useState<AutoRuleBand>(readInitialAutoRuleBand);
  const [automationConfig, setAutomationConfig] = useState<StreamAutomationConfig>(readInitialAutomationConfig);
  const [streamAutoEnabled, setStreamAutoEnabled] = useState(false);
  const localChangeGuardRef = useRef(0);
  const [sharedRatingRules, setSharedRatingRules] = useState<StreamRatingRule[]>([
    { band: "PRE_ACT", minRate: 0, minTotal: 0 },
    { band: "PRE_PAS", minRate: 0, minTotal: 0 },
    { band: "BLUE_ACT", minRate: 0, minTotal: 0 },
    { band: "BLUE_PAS", minRate: 0, minTotal: 0 },
    { band: "ARK_ACT", minRate: 0, minTotal: 0 },
    { band: "ARK_PAS", minRate: 0, minTotal: 0 },
    { band: "GLOBAL", minRate: 0, minTotal: 0 },
  ]);
  const [shellStats, setShellStats] = useState({
    signals: 0,
    ready: 0,
    open: 0,
    autoEnabled: false,
  });

  const applyLocalAutoEnabled = useCallback((enabled: boolean) => {
    localChangeGuardRef.current = Date.now() + 4000;
    setStreamAutoEnabled(enabled);
  }, []);

  const applyLocalAutomationConfigPatch = useCallback((patch: Partial<StreamAutomationConfig>) => {
    localChangeGuardRef.current = Date.now() + 4000;
    setAutomationConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const pullRemoteState = async (source: string) => {
      try {
        const response = await fetch(bridgeUrl("/api/stream/automation/state"), { cache: "no-store" });
        const json = await response.json().catch(() => ({}));
        if (cancelled || !response.ok || json?.ok === false) return;
        const state = json?.state ?? {};
        const remoteAutoEnabled = Boolean(state.autoEnabled);
        const remoteStrategyModeEnabled = Boolean(state.strategyModeEnabled);
        if (Date.now() < localChangeGuardRef.current) return;
        setStreamAutoEnabled((prev) => {
          if (prev === remoteAutoEnabled) return prev;
          // Visible without needing the stream-gate-debug filter — a silent kill-switch if this
          // fires unexpectedly (e.g. the server lost its "enabled" state across a backend
          // restart, and this pull — which on THIS page only runs once, at mount — leaves
          // automation stuck off for the rest of the session with nothing to retry it).
          // eslint-disable-next-line no-console
          console.warn(`[stream-remote-sync] streamAutoEnabled ${prev} -> ${remoteAutoEnabled} (remote state, source=${source})`, { at: new Date().toISOString() });
          return remoteAutoEnabled;
        });
        setAutomationConfig((prev) => {
          const next = { ...prev, strategyModeEnabled: remoteStrategyModeEnabled };
          if (prev.strategyModeEnabled !== remoteStrategyModeEnabled) {
            // eslint-disable-next-line no-console
            console.warn(`[stream-remote-sync] strategyModeEnabled ${prev.strategyModeEnabled} -> ${remoteStrategyModeEnabled} (remote state, source=${source})`, { at: new Date().toISOString() });
          }
          return prev.strategyModeEnabled === remoteStrategyModeEnabled ? prev : next;
        });
      } catch {
        // keep local state if remote sync is unavailable
      }
    };
    void pullRemoteState("mount");
    // Re-sync whenever the tab regains focus/visibility (e.g. after the machine slept or the
    // tab was backgrounded for hours) — mount-only was the one-shot gap: if the backend was
    // flaky exactly at mount time, nothing ever retried for the rest of the session.
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") void pullRemoteState("focus/visibility");
    };
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(AUTO_TAB_LS_KEY, tab);
    } catch {
      // ignore storage issues
    }
  }, [tab]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AUTO_RULE_BAND_LS_KEY, ruleBand);
    } catch {
      // ignore storage issues
    }
  }, [ruleBand]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AUTO_AUTOMATION_LS_KEY, JSON.stringify(automationConfig));
    } catch {
      // ignore storage issues
    }
  }, [automationConfig]);

  const headerBadgeValues = ["AUTOMATION", "SONAR", shellStats.autoEnabled ? "AUTO ON" : "AUTO OFF"];
  const headerMetaLabel = `signals ${shellStats.signals.toLocaleString("en-US")} | ready ${shellStats.ready.toLocaleString("en-US")} | open ${shellStats.open.toLocaleString("en-US")}`;
  const streamExecutionDescriptor: StreamExecutionDescriptor = useMemo(
    () => deriveStreamExecutionDescriptor(ruleBand, sharedRatingRules),
    [ruleBand, sharedRatingRules]
  );

  return (
    <ARBFadeScanner
      initialPrimaryPanel="stream"
      shellMode="streamOnly"
      controlledTab={tab}
      onControlledTabChange={setTab}
      controlledRuleBand={ruleBand}
      // The scanner speaks the full shared band union; this page only stores its own five (plus
      // GLOBAL). Anything else - a dead day class from a stale saved blob - lands on GLOBAL rather
      // than being written back as a band this page cannot render.
      onControlledRuleBandChange={(band) => setRuleBand(isAutoRuleBand(band) ? band : "GLOBAL")}
      streamExecutionDescriptorOverride={streamExecutionDescriptor}
      streamAutomationConfigOverride={automationConfig}
      streamAutoEnabledOverride={streamAutoEnabled}
      streamAutoStartEnabledOverride={true}
      streamViewModeOverride="auto"
      onStreamAutomationConfigChange={applyLocalAutomationConfigPatch}
      onStreamAutoEnabledChange={applyLocalAutoEnabled}
      headerTitleOverride="ARB•FADE AUTO"
      headerBadgeValuesOverride={headerBadgeValues}
      headerMetaLabelOverride={headerMetaLabel}
      activeTabLabelOverride="WINDOW"
      episodesTabLabelOverride="BOOK"
      analyticsTabLabelOverride="ACTIVE"
      onStreamShellStatsChange={setShellStats}
      onSharedRatingRulesChange={(rules) => setSharedRatingRules(rules)}
    />
  );
}
