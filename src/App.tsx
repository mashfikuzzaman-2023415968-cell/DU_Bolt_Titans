import { useState } from 'react';
import Scene3D from './components/Scene3D';
import Dashboard from './components/Dashboard';
import LogPanel from './components/LogPanel';
import JoystickPad from './components/JoystickPad';
import VoiceControl from './components/VoiceControl';
import PinEntryPanel from './components/PinEntryPanel';
import AgentControl from './components/AgentControl';
import { useKeyboardJog } from './hooks/useKeyboardJog';
import { useArmStore } from './store/armStore';
import './App.css';

type Tab = 'manual' | 'voice' | 'autopilot' | 'agent';

function App() {
  const [tab, setTab] = useState<Tab>('manual');
  const [keyboardEnabled, setKeyboardEnabled] = useState(true);
  const executeCommand = useArmStore((s) => s.executeCommand);
  useKeyboardJog(keyboardEnabled);

  return (
    <div className="app-root">
      <header className="app-header">
        <h1>Vantage Arm — Simulation &amp; Control Suite</h1>
        <p className="app-subtitle">
          One motion pipeline, five triggers: dashboard, joystick, keyboard, voice, autopilot
          — plus an optional agentic layer (bonus).
        </p>
      </header>

      <main className="app-main">
        <div className="viewer-column">
          <Scene3D />
          <div className="viewer-caption">
            Drag to orbit · scroll to zoom · axes shown at base origin
          </div>
        </div>

        <div className="control-column">
          <Dashboard />

          <div className="panel">
            <div className="panel-header tab-header">
              <button className={tab === 'manual' ? 'tab-active' : ''} onClick={() => setTab('manual')}>
                Manual
              </button>
              <button className={tab === 'voice' ? 'tab-active' : ''} onClick={() => setTab('voice')}>
                Voice
              </button>
              <button className={tab === 'autopilot' ? 'tab-active' : ''} onClick={() => setTab('autopilot')}>
                Autopilot
              </button>
              <button className={tab === 'agent' ? 'tab-active' : ''} onClick={() => setTab('agent')}>
                Agent
              </button>
            </div>

            {tab === 'manual' && (
              <div className="manual-tab">
                <h3>Joystick</h3>
                <JoystickPad />
                <h3>Keyboard</h3>
                <label className="keyboard-toggle">
                  <input
                    type="checkbox"
                    checked={keyboardEnabled}
                    onChange={(e) => setKeyboardEnabled(e.target.checked)}
                  />
                  Keyboard jog enabled
                </label>
                <div className="keyboard-hint">
                  Arrows / WASD = X/Y jog · Q/E = Z up/down · [ / ] = rotate base
                </div>
                <h3>Home</h3>
                <button
                  className="home-btn"
                  onClick={() => executeCommand({ type: 'home', source: 'dashboard' })}
                >
                  Return to home pose
                </button>
              </div>
            )}

            {tab === 'voice' && <VoiceControl />}
            {tab === 'autopilot' && <PinEntryPanel />}
            {tab === 'agent' && <AgentControl />}
          </div>

          <LogPanel />
        </div>
      </main>
    </div>
  );
}

export default App;
