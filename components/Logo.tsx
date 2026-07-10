/**
 * Small inline mark — a stylized 3-link arm, echoing the actual 6-DOF chain
 * (alternating Z/Y joints) rendered in Scene3D. No external image asset, so
 * it stays crisp at any size and themes automatically via currentColor.
 */
export default function Logo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="7" cy="25" r="3" fill="rgb(var(--color-accent))" />
      <path
        d="M7 25 L7 18 L18 13 L18 7"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
      <circle cx="18" cy="13" r="2.4" fill="none" stroke="rgb(var(--color-accent2))" strokeWidth="2" />
      <circle cx="18" cy="7" r="2.2" fill="rgb(var(--color-accent))" />
    </svg>
  );
}
