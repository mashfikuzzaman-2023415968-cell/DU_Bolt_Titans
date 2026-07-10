import type { ComponentType } from 'react';

export interface RailTab {
  id: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
}

interface ControlRailProps {
  tabs: RailTab[];
  active: string | null;
  onSelect: (id: string) => void;
}

/**
 * Vertical icon rail for the input-control triggers (joystick, keyboard,
 * voice, autopilot, agent). Clicking a tab opens its panel next to the
 * rail; clicking the active tab again collapses it, so the 3D view gets
 * full width by default instead of being permanently squeezed by a fixed
 * side panel — studied from a teammate's (taeen) branch, which made the
 * arm itself the visual focus rather than the control chrome around it.
 */
export default function ControlRail({ tabs, active, onSelect }: ControlRailProps) {
  return (
    <nav className="flex w-[68px] flex-shrink-0 flex-col items-stretch gap-1.5 rounded-2xl border border-hairline bg-surface p-2">
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            onClick={() => onSelect(tab.id)}
            aria-label={tab.label}
            title={tab.label}
            className={`group relative flex flex-col items-center gap-1 rounded-xl px-1 py-2.5 transition-colors ${
              isActive ? 'bg-surface2 text-ink' : 'text-muted hover:bg-surface2 hover:text-ink'
            }`}
          >
            <span
              className={`absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-accent transition-opacity ${
                isActive ? 'opacity-100' : 'opacity-0'
              }`}
            />
            <Icon className="h-[18px] w-[18px]" />
            <span className="text-center text-[9px] font-mono leading-tight">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
