import { useState } from 'react';
import Scene3D from './components/Scene3D';
import Dashboard from './components/Dashboard';
import JoystickPad from './components/JoystickPad';
import VoiceControl from './components/VoiceControl';
import PinEntryPanel from './components/PinEntryPanel';
import RepeatabilityTest from './components/RepeatabilityTest';
import AgentControl from './components/AgentControl';
import Logo from './components/Logo';
import ThemeToggle from './components/ThemeToggle';
import ControlRail, { type RailTab } from './components/ControlRail';
import { JoystickIcon, KeyboardIcon, MicIcon, KeypadIcon, BotIcon, CloseIcon } from './components/icons';
import { useKeyboardJog } from './hooks/useKeyboardJog';

type TabId = 'joystick' | 'keyboard' | 'voice' | 'autopilot' | 'agent';

const TABS: RailTab[] = [
  { id: 'joystick', icon: JoystickIcon, label: 'Joystick' },
  { id: 'keyboard', icon: KeyboardIcon, label: 'Keyboard' },
  { id: 'voice', icon: MicIcon, label: 'Voice' },
  { id: 'autopilot', icon: KeypadIcon, label: 'PIN' },
  { id: 'agent', icon: BotIcon, label: 'Agent' },
];

const PANEL_TITLES: Record<TabId, string> = {
  joystick: 'Joystick — jog X/Y/Z',
  keyboard: 'Keyboard — WASD / arrows',
  voice: 'Voice — deterministic phrases',
  autopilot: 'Autonomous PIN entry',
  agent: 'Agent — free-form language (bonus)',
};

function KeyboardPanel({ enabled, onToggle }: { enabled: boolean; onToggle: (v: boolean) => void }) {
  return (
    <div className="flex flex-col gap-3 p-5">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">Keyboard jog</div>
      <div className="flex flex-col gap-1.5 rounded-md border border-hairline bg-surface2 p-3 font-mono text-xs text-ink">
        <div className="flex justify-between">
          <span className="text-muted">W/S or ↑/↓</span>
          <span>jog X</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">A/D or ←/→</span>
          <span>jog Y</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">Q/E</span>
          <span>jog Z</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">[ / ]</span>
          <span>rotate base</span>
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs text-muted">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} className="accent-accent2" />
        capture keyboard
      </label>
    </div>
  );
}

function App() {
  const [active, setActive] = useState<TabId | null>('joystick');
  const [keyboardEnabled, setKeyboardEnabled] = useState(true);
  useKeyboardJog(keyboardEnabled);

  function handleSelect(id: string) {
    setActive((current) => (current === id ? null : (id as TabId)));
  }

  return (
    <main className="flex h-screen w-screen flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-hairline px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <Logo />
          <div>
            <h1 className="text-sm font-semibold leading-tight text-ink">Vantage Arm — Simulation &amp; Control Suite</h1>
            <p className="text-[11px] leading-tight text-muted">
              One motion pipeline, five triggers — plus an optional agentic layer (bonus). DU_Bolt_Titans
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
                <CloseIcon />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {active === 'joystick' && <JoystickPad />}
              {active === 'keyboard' && <KeyboardPanel enabled={keyboardEnabled} onToggle={setKeyboardEnabled} />}
              {active === 'voice' && <VoiceControl />}
              {active === 'autopilot' && (
                <>
                  <PinEntryPanel />
                  <RepeatabilityTest />
                </>
              )}
              {active === 'agent' && <AgentControl />}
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

export default App;
