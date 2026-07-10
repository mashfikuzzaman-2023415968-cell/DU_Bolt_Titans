import Scene3D from "@/components/Scene3D";
import Dashboard from "@/components/Dashboard";
import JoystickControl from "@/components/JoystickControl";
import KeyboardControl from "@/components/KeyboardControl";
import VoiceControl from "@/components/VoiceControl";
import PinAutopilot from "@/components/PinAutopilot";

export default function Home() {
  return (
    <main className="flex h-screen w-screen flex-col">
      <header className="border-b border-neutral-800 px-4 py-2">
        <h1 className="text-sm font-semibold text-neutral-200">
          Dry Run — Vantage Arm Simulator
        </h1>
        <p className="text-xs text-neutral-500">
          Phase 1 (Visualization &amp; Dashboard) + Phase 2 (IK, Joystick &amp; Keyboard) + Phase 3 (Voice) + Phase 4 (PIN Autopilot)
        </p>
      </header>
      <div className="flex flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col">
          <div className="flex-1">
            <Scene3D />
          </div>
          <div className="flex justify-center gap-4 border-t border-neutral-800 bg-neutral-950">
            <JoystickControl />
            <KeyboardControl />
            <VoiceControl />
            <PinAutopilot />
          </div>
        </div>
        <aside className="w-80 flex-shrink-0 border-l border-neutral-800">
          <Dashboard />
        </aside>
      </div>
    </main>
  );
}
