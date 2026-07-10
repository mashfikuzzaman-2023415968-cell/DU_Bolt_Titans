"use client";

import { useState } from "react";
import Scene3D from "@/components/Scene3D";
import Dashboard from "@/components/Dashboard";
import JoystickControl from "@/components/JoystickControl";
import KeyboardControl from "@/components/KeyboardControl";
import VoiceControl from "@/components/VoiceControl";
import PinAutopilot from "@/components/PinAutopilot";
import AgentPanel from "@/components/AgentPanel";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import ControlRail, { RailTab } from "@/components/ControlRail";
import { JoystickIcon, KeyboardIcon, MicIcon, KeypadIcon, BotIcon } from "@/components/icons";

const TABS: RailTab[] = [
  { id: "joystick", icon: JoystickIcon, label: "Joystick" },
  { id: "keyboard", icon: KeyboardIcon, label: "Keyboard" },
  { id: "voice", icon: MicIcon, label: "Voice" },
  { id: "autopilot", icon: KeypadIcon, label: "PIN" },
  { id: "agent", icon: BotIcon, label: "Agent" },
];

const PANEL_TITLES: Record<string, string> = {
  joystick: "Joystick — jog X/Y/Z",
  keyboard: "Keyboard — WASD / arrows",
  voice: "Voice — deterministic phrases",
  autopilot: "Autonomous PIN entry",
  agent: "Agent — free-form language (bonus)",
};

export default function AppShell() {
  const [active, setActive] = useState<string | null>("joystick");

  function handleSelect(id: string) {
    setActive((current) => (current === id ? null : id));
  }

  return (
    <main className="flex h-screen w-screen flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-hairline px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <Logo />
          <div>
            <h1 className="text-sm font-semibold leading-tight text-ink">Dry Run — Vantage Arm Simulator</h1>
            <p className="text-[11px] leading-tight text-muted">
              Phase 1–4 + Phase 3B (Agent, bonus) — DU_Bolt_Titans
            </p>
          </div>
        </div>
        <ThemeToggle />
      </header>

      <div className="flex flex-1 gap-3 overflow-hidden p-3">
        <ControlRail tabs={TABS} active={active} onSelect={handleSelect} />

        {active && (
          <div className="flex w-[300px] flex-shrink-0 flex-col overflow-hidden rounded-2xl border border-hairline bg-surface">
            <div className="flex items-center justify-between border-b border-hairline px-3 py-2">
              <span className="text-xs font-medium text-ink">{PANEL_TITLES[active]}</span>
              <button
                onClick={() => setActive(null)}
                aria-label="Close panel"
                className="flex h-6 w-6 items-center justify-center rounded-md text-muted hover:bg-surface2 hover:text-ink"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M5 5l14 14M19 5L5 19" />
                </svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {active === "joystick" && <JoystickControl />}
              {active === "keyboard" && <KeyboardControl />}
              {active === "voice" && <VoiceControl />}
              {active === "autopilot" && <PinAutopilot />}
              {active === "agent" && <AgentPanel />}
            </div>
          </div>
        )}

        <div className="relative flex-1 overflow-hidden rounded-2xl border border-hairline">
          <Scene3D />
        </div>

        <aside className="w-80 flex-shrink-0 overflow-hidden rounded-2xl border border-hairline bg-surface">
          <Dashboard />
        </aside>
      </div>
    </main>
  );
}
