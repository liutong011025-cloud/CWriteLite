'use client';

import type { SVGProps } from 'react';
import type { TemplateCategory } from '@/lib/character-templates';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function baseProps(size: number, props: SVGProps<SVGSVGElement>): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    ...props,
  };
}

export function ArrowLeftIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M19 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </svg>
  );
}

export function ArrowRightIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </svg>
  );
}

export function CheckIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, { strokeWidth: 2.8, ...props })}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

export function CharactersPickIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="9.5" cy="9" r="3.5" fill="currentColor" fillOpacity="0.16" />
      <path d="M3.5 19c.7-3.1 3-4.8 6-4.8s5.3 1.7 6 4.8" />
      <path d="M16 5.5c1.8.4 3 1.8 3 3.6 0 1.4-.7 2.6-1.9 3.2" />
      <path d="M17.2 14.8c2 .5 3.3 1.9 3.8 4.2" />
    </svg>
  );
}

export function PencilDrawIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path
        d="M15.8 4.4l3.8 3.8-10.2 10.2L4.5 19.5l1.1-4.9L15.8 4.4z"
        fill="currentColor"
        fillOpacity="0.15"
      />
      <path d="M13.4 6.8l3.8 3.8" />
      <path d="M5.6 14.6l3.8 3.8" />
    </svg>
  );
}

export function StarPopularIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path
        d="M12 3.4l2.55 5.16 5.7.83-4.12 4.02.97 5.68L12 16.4l-5.1 2.69.97-5.68-4.12-4.02 5.7-.83L12 3.4z"
        fill="currentColor"
        fillOpacity="0.2"
      />
    </svg>
  );
}

export function PeopleCategoryIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="8.5" r="4" fill="currentColor" fillOpacity="0.18" />
      <path d="M4.8 19.5c.9-3.6 3.7-5.5 7.2-5.5s6.3 1.9 7.2 5.5" />
    </svg>
  );
}

export function PawAnimalsIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <ellipse cx="12" cy="15.5" rx="4.2" ry="3.4" fill="currentColor" fillOpacity="0.2" />
      <circle cx="6.4" cy="11.2" r="1.6" fill="currentColor" fillOpacity="0.2" />
      <circle cx="10" cy="8.2" r="1.7" fill="currentColor" fillOpacity="0.2" />
      <circle cx="14" cy="8.2" r="1.7" fill="currentColor" fillOpacity="0.2" />
      <circle cx="17.6" cy="11.2" r="1.6" fill="currentColor" fillOpacity="0.2" />
    </svg>
  );
}

export function SparkleMagicIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path
        d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
    </svg>
  );
}

export function DiceRandomIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="currentColor" fillOpacity="0.14" />
      <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function EraserToolIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path
        d="M14.5 5.2l4.3 4.3a2 2 0 010 2.8l-5.9 5.9a2 2 0 01-1.4.6H7.4a2 2 0 01-1.4-.6l-1.8-1.8a2 2 0 010-2.8l7.5-7.6a2 2 0 012.8 0z"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M9 10.7l4.8 4.8" />
      <path d="M13 18.8h7" />
    </svg>
  );
}

export function UndoToolIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M9 7L4.5 11.5 9 16" />
      <path d="M5 11.5h9a5 5 0 010 10h-2" />
    </svg>
  );
}

export function TrashClearIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M4.5 7h15" />
      <path d="M9.5 4h5" />
      <path
        d="M6.5 7l.9 11.2a2 2 0 002 1.8h5.2a2 2 0 002-1.8L17.5 7"
        fill="currentColor"
        fillOpacity="0.12"
      />
      <path d="M10 11v5" />
      <path d="M14 11v5" />
    </svg>
  );
}

export function ArtworkFrameIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3.2" fill="currentColor" fillOpacity="0.12" />
      <circle cx="9" cy="9.5" r="1.5" fill="currentColor" stroke="none" />
      <path d="M4.5 16.5l4.4-4.2 3.2 3 2.5-2.3 4.9 3.8" />
    </svg>
  );
}

export function RefreshPolishIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M20 11a8 8 0 00-14.3-4.9L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0014.3 4.9L20 16" />
      <path d="M20 20v-4h-4" />
    </svg>
  );
}

export function SpinnerIcon({ size = 15, className, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, { ...props, className: `cw-spin ${className || ''}`.trim() })}>
      <circle cx="12" cy="12" r="8.5" strokeOpacity="0.25" />
      <path d="M12 3.5a8.5 8.5 0 018.5 8.5" />
    </svg>
  );
}

export function WarningBadgeIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path
        d="M10.4 4.4L3.2 17a1.8 1.8 0 001.6 2.7h14.4a1.8 1.8 0 001.6-2.7L13.6 4.4a1.8 1.8 0 00-3.2 0z"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path d="M12 9.5v4" />
      <circle cx="12" cy="16.2" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function GridAllIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.8" fill="currentColor" fillOpacity="0.18" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8" fill="currentColor" fillOpacity="0.18" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" fill="currentColor" fillOpacity="0.18" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" fill="currentColor" fillOpacity="0.18" />
    </svg>
  );
}

export function CategoryIcon({ category, size = 15 }: { category: TemplateCategory; size?: number }) {
  switch (category) {
    case 'all':
      return <GridAllIcon size={size} />;
    case 'popular':
      return <StarPopularIcon size={size} />;
    case 'kids':
      return <PeopleCategoryIcon size={size} />;
    case 'animals':
      return <PawAnimalsIcon size={size} />;
    case 'fantasy':
      return <SparkleMagicIcon size={size} />;
  }
}
