/**
 * Small line-icon set (24x24, stroke = currentColor), studied from a
 * teammate's (taeen) branch — replaces emoji glyphs, which render
 * inconsistently across OS/font stacks and read as placeholder-ish rather
 * than designed. These stay crisp at any size, inherit theme color
 * automatically, and give the rail/dashboard a consistent visual weight.
 */
interface IconProps {
  className?: string;
}

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export function JoystickIcon({ className = 'h-[18px] w-[18px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <circle cx="12" cy="9" r="3.2" />
      <path d="M12 12.2V16" />
      <path d="M7 20.5h10" />
      <path d="M9 20.5c0-1.7.6-2.6 3-2.6s3 .9 3 2.6" />
    </svg>
  );
}

export function KeyboardIcon({ className = 'h-[18px] w-[18px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01" />
      <path d="M6 14h9" />
    </svg>
  );
}

export function MicIcon({ className = 'h-[18px] w-[18px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <rect x="9" y="2.5" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21" />
      <path d="M8.5 21h7" />
    </svg>
  );
}

export function KeypadIcon({ className = 'h-[18px] w-[18px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <circle cx="7" cy="6.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="6.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="17" cy="6.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="7" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="17" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="7" cy="17.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="17.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="17" cy="17.5" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function BotIcon({ className = 'h-[18px] w-[18px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <path d="M12 2.5V5" />
      <rect x="4.5" y="5" width="15" height="13" rx="3" />
      <circle cx="9" cy="11" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="15" cy="11" r="1.3" fill="currentColor" stroke="none" />
      <path d="M9 14.5h6" />
      <path d="M2.5 10v4M21.5 10v4" />
    </svg>
  );
}

export function MonitorIcon({ className = 'h-[18px] w-[18px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <rect x="3" y="4.5" width="18" height="12" rx="2" />
      <path d="M8 20.5h8" />
      <path d="M12 16.5v4" />
    </svg>
  );
}

export function BrainIcon({ className = 'h-[18px] w-[18px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <path d="M9.5 3.5A2.8 2.8 0 0 0 7 7c-1.4.3-2.5 1.5-2.5 3 0 .6.15 1.2.4 1.7A2.7 2.7 0 0 0 6 16.5c0 1.6 1.3 2.8 3 3 .2 1 1.1 1.7 2 1.7s1.8-.7 2-1.7c1.7-.2 3-1.4 3-3a2.7 2.7 0 0 0 1.1-4.8c.25-.5.4-1.1.4-1.7 0-1.5-1.1-2.7-2.5-3a2.8 2.8 0 0 0-2.5-3.5c-.9 0-1.7.4-2.25 1.05A2.77 2.77 0 0 0 9.5 3.5Z" />
      <path d="M12 4.5V19.5" />
    </svg>
  );
}

export function SunIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.55 1.55M17.85 17.85l1.55 1.55M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.55-1.55M17.85 6.15l1.55-1.55" />
    </svg>
  );
}

export function MoonIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <path d="M20 14.2A8.2 8.2 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2Z" />
    </svg>
  );
}

export function RotateIcon({ className = 'h-[14px] w-[14px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <path d="M4 12a8 8 0 1 1 2.6 5.9" />
      <path d="M4 17.5V13h4.5" />
    </svg>
  );
}

export function TrashIcon({ className = 'h-[14px] w-[14px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...base}>
      <path d="M4.5 7h15" />
      <path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2" />
      <path d="M6.5 7l.7 12a2 2 0 0 0 2 1.9h5.6a2 2 0 0 0 2-1.9L17.5 7" />
      <path d="M10.2 11v6M13.8 11v6" />
    </svg>
  );
}

export function CloseIcon({ className = 'h-3.5 w-3.5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M5 5l14 14M19 5L5 19" />
    </svg>
  );
}
