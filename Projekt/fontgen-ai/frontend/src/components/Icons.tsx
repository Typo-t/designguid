import { SVGProps } from 'react';

export interface IconProps {
  className?: string;
}

const baseProps: SVGProps<SVGSVGElement> = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

export function ChevronRightIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export function CloseIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M18 6L6 18" />
      <path d="M6 6l12 12" />
    </svg>
  );
}

export function EditIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 113 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

export function DownloadIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M12 3v12" />
      <path d="M7 10l5 5 5-5" />
      <path d="M4 19h16" />
    </svg>
  );
}

export function ArchiveIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8" />
      <path d="M10 12h4" />
    </svg>
  );
}

export function ShareIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7" />
      <path d="M16 6l-4-4-4 4" />
      <path d="M12 2v13" />
    </svg>
  );
}

export function SparkIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z" />
      <path d="M19 3v3" />
      <path d="M20.5 4.5h-3" />
    </svg>
  );
}

export function CheckIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
}

export function UndoIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M9 14L4 9l5-5" />
      <path d="M20 20v-7a4 4 0 00-4-4H4" />
    </svg>
  );
}

export function RedoIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M15 14l5-5-5-5" />
      <path d="M4 20v-7a4 4 0 014-4h12" />
    </svg>
  );
}

export function EyeIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function EyeOffIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M17.94 17.94A10.94 10.94 0 0112 19c-6.5 0-10-7-10-7a18.4 18.4 0 015.06-5.94" />
      <path d="M9.9 4.24A10.94 10.94 0 0112 5c6.5 0 10 7 10 7a18.45 18.45 0 01-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 01-4.24-4.24" />
      <path d="M3 3l18 18" />
    </svg>
  );
}

export function SearchIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.35-4.35" />
    </svg>
  );
}

export function ArrowLeftIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M19 12H5" />
      <path d="M12 19l-7-7 7-7" />
    </svg>
  );
}

export function ArrowRightIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M5 12h14" />
      <path d="M12 5l7 7-7 7" />
    </svg>
  );
}

export function ScissorsIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M20 4L8.12 15.88" />
      <path d="M14.47 14.48L20 20" />
      <path d="M8.12 8.12L12 12" />
    </svg>
  );
}

export function LinkIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M10 13a5 5 0 007.54.54l2.92-2.92a5 5 0 00-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 00-7.54-.54l-2.92 2.92a5 5 0 007.07 7.07l1.71-1.71" />
    </svg>
  );
}

export function RefreshIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M21 12a9 9 0 11-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

export function AlertIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function SendIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M22 2L11 13" />
      <path d="M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  );
}

export function SlidersIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M4 21v-7" />
      <path d="M4 10V3" />
      <path d="M12 21v-9" />
      <path d="M12 8V3" />
      <path d="M20 21v-5" />
      <path d="M20 12V3" />
      <path d="M2 14h4" />
      <path d="M10 8h4" />
      <path d="M18 16h4" />
    </svg>
  );
}

export function LibraryIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M4 19.5V4.5A1.5 1.5 0 015.5 3H9v18H5.5A1.5 1.5 0 014 19.5z" />
      <path d="M9 3h5v18H9" />
      <path d="M14 5l5.5 1.5A1.5 1.5 0 0120.5 8v11.5a1.5 1.5 0 01-1.9 1.45L14 19.5" />
    </svg>
  );
}

export function TypeStudioIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M4 6h16" />
      <path d="M12 6v14" />
      <path d="M8 20h8" />
      <path d="M4 6v2" />
      <path d="M20 6v2" />
    </svg>
  );
}

export function ResetIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function CopyIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
    </svg>
  );
}

export function SmoothCurveIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M4 18C6 9 18 9 20 18" />
      <path d="M5 10h14" />
      <circle cx="12" cy="10" r="2.25" fill="currentColor" stroke="none" />
      <circle cx="5" cy="10" r="1.5" />
      <circle cx="19" cy="10" r="1.5" />
    </svg>
  );
}

export function MindmapIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <circle cx="5" cy="12" r="2.5" />
      <circle cx="19" cy="5.5" r="2" />
      <circle cx="19" cy="12" r="2" />
      <circle cx="19" cy="18.5" r="2" />
      <path d="M7.5 12h9.5" />
      <path d="M7.5 12c3.5 0 3.5-6.5 9.5-6.5" />
      <path d="M7.5 12c3.5 0 3.5 6.5 9.5 6.5" />
    </svg>
  );
}

export function FolderIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M3 6.5A1.5 1.5 0 014.5 5h4.3a1.5 1.5 0 011.2.6l1.2 1.6a1.5 1.5 0 001.2.6h7.1A1.5 1.5 0 0121 9.3v8.2a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 17.5v-11z" />
    </svg>
  );
}

export function FileTextIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z" />
      <path d="M14 3v5h5" />
      <path d="M9 13h6" />
      <path d="M9 17h4" />
    </svg>
  );
}

export function ZoomInIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.35-4.35" />
      <path d="M11 8v6" />
      <path d="M8 11h6" />
    </svg>
  );
}

export function ZoomOutIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.35-4.35" />
      <path d="M8 11h6" />
    </svg>
  );
}

export function MaximizeIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M4 9V5a1 1 0 011-1h4" />
      <path d="M20 9V5a1 1 0 00-1-1h-4" />
      <path d="M4 15v4a1 1 0 001 1h4" />
      <path d="M20 15v4a1 1 0 01-1 1h-4" />
    </svg>
  );
}

export function ListTreeIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M3 6h6" />
      <path d="M12 12h9" />
      <path d="M12 18h9" />
      <path d="M6 6v12h3" />
      <path d="M6 12h3" />
    </svg>
  );
}

export function LockIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 018 0v4" />
    </svg>
  );
}

export function LogoStudioIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <circle cx="12" cy="12" r="4.25" />
      <path d="M12 3.5v4.25" />
      <path d="M12 16.25v4.25" />
    </svg>
  );
}

export function PointerIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M5 3l14 8-6.5 1.8L10 19.5 5 3z" />
    </svg>
  );
}

export function CircleIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <circle cx="12" cy="12" r="8" />
    </svg>
  );
}

export function SquareIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <rect x="4" y="4" width="16" height="16" rx="4" />
    </svg>
  );
}

export function TriangleIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M12 4l8 15H4L12 4z" />
    </svg>
  );
}

export function PenLineIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M4 18l5.5-10 5 6L20 6" />
      <circle cx="4" cy="18" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="9.5" cy="8" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="14" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="20" cy="6" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ImageIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M21 16l-5-5-4 4-2.5-2.5L3 19" />
    </svg>
  );
}

export function TrashIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M3 6h18" />
      <path d="M8 6V4a1.5 1.5 0 011.5-1.5h5A1.5 1.5 0 0116 4v2" />
      <path d="M6 6l1 14a1.5 1.5 0 001.5 1.5h7A1.5 1.5 0 0017 20l1-14" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

export function SymmetryIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M12 3v18" strokeDasharray="2.5 2.5" />
      <path d="M8 7L4 12l4 5V7z" />
      <path d="M16 7l4 5-4 5V7z" />
    </svg>
  );
}

export function PlusIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

export function SubtractIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M5 12h14" />
    </svg>
  );
}

export function GridIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M9 3v18" />
      <path d="M15 3v18" />
      <path d="M3 9h18" />
      <path d="M3 15h18" />
    </svg>
  );
}

export function BrandKitIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <rect x="6.5" y="7.5" width="4.5" height="4.5" rx="1" />
      <path d="M14 8.5h3.5" />
      <path d="M14 11.5h2.5" />
      <path d="M6.5 16h11" />
    </svg>
  );
}

export function IntersectIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <rect x="4" y="4" width="11" height="11" rx="2" />
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" fillOpacity="0.2" />
    </svg>
  );
}

export function ArrowUpIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M12 19V5" />
      <path d="M5 12l7-7 7 7" />
    </svg>
  );
}

export function ArrowDownIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M12 5v14" />
      <path d="M19 12l-7 7-7-7" />
    </svg>
  );
}

export function SaveIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" />
      <path d="M17 21v-8H7v8" />
      <path d="M7 3v5h8" />
    </svg>
  );
}

export function CameraIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M14.5 4h-5L7.5 7H4a2 2 0 00-2 2v9a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2h-3.5l-2-3z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

export function CameraOffIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M3 3l18 18" />
      <path d="M10.5 4h4l2 3H20a2 2 0 012 2v8.5" />
      <path d="M19.5 20H4a2 2 0 01-2-2V9a2 2 0 012-2h2" />
      <path d="M14.95 14.95A3.5 3.5 0 019.05 9.05" />
    </svg>
  );
}

export function PaletteIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M12 21a9 9 0 110-18c4.97 0 9 3.58 9 8 0 2.21-1.79 4-4 4h-1.5a1.5 1.5 0 00-1.5 1.5c0 .39.15.74.4 1.01.25.27.4.62.4 1.01A2.48 2.48 0 0112 21z" />
      <circle cx="8" cy="10.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="11.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="9" r="1" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function LayersIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z" />
      <path d="M3 12l9 4.5 9-4.5" />
      <path d="M3 16.5L12 21l9-4.5" />
    </svg>
  );
}

export function GuideCircleIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <circle cx="12" cy="12" r="8.5" strokeDasharray="3 3" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function GuideLineIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M3 19L21 5" strokeDasharray="3 3" />
      <circle cx="6" cy="16.3" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="18" cy="7.7" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Fill pen: a pen nib over a filled lens (region between two circles). */
export function FillPenIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path d="M4 14.5a5 5 0 0 1 8-2.2 5 5 0 0 1 0 5.4 5 5 0 0 1-8-3.2z" fill="currentColor" fillOpacity="0.25" />
      <path d="M14 10l5.5-5.5a1.8 1.8 0 0 1 2.5 2.5L16.5 12.5 13 13.5z" />
    </svg>
  );
}
