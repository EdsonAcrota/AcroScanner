import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function IconBase({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export function CameraIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 8a2 2 0 0 1 2-2h2.2l1.4-2h4.8l1.4 2H18a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <circle cx="12" cy="12.5" r="3.2" />
    </IconBase>
  );
}

export function ImagePlusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9" r="1.4" />
      <path d="m4 17 4.5-4.5 3.5 3 2.5-2.5L20 18" />
      <path d="M18 7v4M16 9h4" />
    </IconBase>
  );
}

export function ScanIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 9V6a2 2 0 0 1 2-2h3M20 9V6a2 2 0 0 0-2-2h-3M4 15v3a2 2 0 0 0 2 2h3M20 15v3a2 2 0 0 1-2 2h-3" />
      <path d="M4 12h16" />
    </IconBase>
  );
}

export function CropIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 3v13a2 2 0 0 0 2 2h13" />
      <path d="M3 6h13a2 2 0 0 1 2 2v13" />
    </IconBase>
  );
}

export function SlidersIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 6h6M14 6h6M4 12h10M18 12h2M4 18h3M11 18h9" />
      <circle cx="12" cy="6" r="2" />
      <circle cx="16" cy="12" r="2" />
      <circle cx="9" cy="18" r="2" />
    </IconBase>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3 5 6v5.5c0 4.2 2.9 7.4 7 8.5 4.1-1.1 7-4.3 7-8.5V6z" />
      <path d="m9 12 2 2 4-4" />
    </IconBase>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19 12H5m6-6-6 6 6 6" />
    </IconBase>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </IconBase>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3v12m0 0 4-4m-4 4-4-4" />
      <path d="M4 19h16" />
    </IconBase>
  );
}

export function RotateIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3 12a9 9 0 1 0 2.7-6.4" />
      <path d="M3 4v5h5" />
    </IconBase>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m5 13 4 4L19 7" />
    </IconBase>
  );
}

export function SparklesIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m12 3 1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7z" />
      <path d="m18.5 15 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </IconBase>
  );
}

export function LoaderIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M21 12a9 9 0 1 1-6.2-8.6" />
    </IconBase>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m6 6 12 12M18 6 6 18" />
    </IconBase>
  );
}

export function MoveIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3v18M3 12h18" />
      <path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" />
    </IconBase>
  );
}

export function ZoomInIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.4-4.4M11 8.2v5.6M8.2 11h5.6" />
    </IconBase>
  );
}

export function ZoomOutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.4-4.4M8.2 11h5.6" />
    </IconBase>
  );
}

export function FitScreenIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
      <rect x="8.5" y="8.5" width="7" height="7" rx="1" />
    </IconBase>
  );
}

export function RotateLeftIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 9.5A8 8 0 1 1 4 14" />
      <path d="M4 4.5v5h5" />
      <rect x="9.5" y="9.5" width="6" height="6" rx="1" />
    </IconBase>
  );
}

export function RotateRightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19.5 9.5A8 8 0 1 0 20 14" />
      <path d="M20 4.5v5h-5" />
      <rect x="8.5" y="9.5" width="6" height="6" rx="1" />
    </IconBase>
  );
}

export function PortraitIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="6.5" y="3.5" width="11" height="17" rx="1.5" />
      <path d="M9.5 8h5M9.5 11h5M9.5 14h3" />
    </IconBase>
  );
}

export function LandscapeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="6.5" width="17" height="11" rx="1.5" />
      <path d="M7 10h7M7 13h10" />
    </IconBase>
  );
}

export function AutoOrientIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="8.5" width="10" height="12" rx="1.3" />
      <path d="M17 4.5a4 4 0 0 1 3.5 3.5M20.5 4.5V8H17" />
      <path d="M6.5 17.5 8.5 12l2 5.5M7.2 15.7h2.6" />
    </IconBase>
  );
}

export function GridIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="4" width="16" height="16" rx="1.5" />
      <path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16" />
    </IconBase>
  );
}

export function UndoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </IconBase>
  );
}

export function CompareIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="5" width="17" height="14" rx="1.5" />
      <path d="M12 3v18" />
      <path d="M12 5h7a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 19 19h-7z" fill="currentColor" fillOpacity="0.25" />
    </IconBase>
  );
}

export function PipetteIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m14.5 5.5 4 4M12.5 7.5l4 4-7.8 7.8a2 2 0 0 1-1.4.6H5v-2.3a2 2 0 0 1 .6-1.4z" />
      <path d="m15 4 1-1a2.1 2.1 0 0 1 3 3l-1 1" />
    </IconBase>
  );
}

export function FileTextIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </IconBase>
  );
}

export function PageIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="5.5" y="3" width="13" height="18" rx="1.5" />
      <rect x="8" y="6" width="8" height="12" rx="0.5" strokeDasharray="2 1.6" />
    </IconBase>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m6 9 6 6 6-6" />
    </IconBase>
  );
}

export function GuidesIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3 9c4-2 14-2 18 0M3 15c4 2 14 2 18 0" />
      <circle cx="12" cy="7.5" r="1.6" />
      <circle cx="12" cy="16.5" r="1.6" />
    </IconBase>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </IconBase>
  );
}

export function TextIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 6V4h14v2M12 4v16M9 20h6" />
    </IconBase>
  );
}
