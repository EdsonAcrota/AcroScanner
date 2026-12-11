interface LogoProps {
  className?: string;
}

export function Logo({ className = "h-10 w-10" }: LogoProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      role="img"
      aria-label="AcroScanner"
    >
      <rect width="48" height="48" rx="13" fill="#0f766e" />
      <path
        d="M14 19v-4h4M34 19v-4h-4M14 29v4h4M34 29v4h-4"
        fill="none"
        stroke="#d9efe9"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M19 31l5-13 5 13M21 26.5h6"
        fill="none"
        stroke="#fbbf24"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
