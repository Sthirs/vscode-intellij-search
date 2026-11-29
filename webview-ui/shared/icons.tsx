/** Small inline SVG icons (no external icon font needed). */
const s = { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3 } as const;

export const SearchIcon = () => (
  <svg {...s} class="icon" aria-hidden="true">
    <circle cx="6.5" cy="6.5" r="4.3" />
    <path d="M9.7 9.7 14 14" stroke-linecap="round" />
  </svg>
);
export const CloseIcon = () => (
  <svg {...s} class="icon" aria-hidden="true">
    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke-linecap="round" />
  </svg>
);
export const NewlineIcon = () => (
  <svg {...s} class="icon" aria-hidden="true">
    <path d="M13 3.5v4.5a1.5 1.5 0 0 1-1.5 1.5H3.5M6 7l-2.5 2.5L6 12" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
export const PinIcon = () => (
  <svg {...s} class="icon" aria-hidden="true">
    <path d="M6 2.5h4M7 2.5v4l-2.5 2.5h7L9 6.5v-4M8 9v4.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
export const RecursiveIcon = () => (
  <svg {...s} class="icon" aria-hidden="true">
    <rect x="2.5" y="2.5" width="5" height="4" rx="0.5" />
    <rect x="8.5" y="9.5" width="5" height="4" rx="0.5" />
    <path d="M5 6.5v5h3.5" />
  </svg>
);
export const ChevronDown = () => (
  <svg {...s} class="icon chevron" aria-hidden="true">
    <path d="M4.5 6.5 8 10l3.5-3.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
export const FileIcon = () => (
  <svg {...s} class="icon" aria-hidden="true">
    <path d="M4 1.5h5l3 3v10H4z" stroke-linejoin="round" />
    <path d="M9 1.5v3h3" stroke-linejoin="round" />
  </svg>
);
export const FolderIcon = () => (
  <svg {...s} class="icon" aria-hidden="true">
    <path d="M1.5 3.5h4.5l1.5 1.5h7v8h-13z" stroke-linejoin="round" />
  </svg>
);
export const RootFolderIcon = () => (
  <svg {...s} class="icon" aria-hidden="true">
    <path d="M1.5 3.5h4.5l1.5 1.5h7v8h-13z" stroke-linejoin="round" />
    <rect x="9" y="8.5" width="3.5" height="3" rx="0.5" />
  </svg>
);
export const SplitIcon = () => (
  <svg {...s} class="icon" aria-hidden="true">
    <rect x="1.5" y="2.5" width="13" height="11" rx="1" />
    <path d="M8 2.5v11" />
  </svg>
);
