// Theme role contract: role NAMES only, never values. Per-app values
// live in each app global.css (dark and light both authored; light is
// never an inversion). Role set carried from books globals.css, see
// the books-first analysis on issue #38.
export const COLOR_ROLES = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "primary-hover",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "destructive-foreground",
  "destructive-hover",
  "destructive-text",
  "success",
  "success-foreground",
  "warning",
  "warning-foreground",
  "info",
  "info-foreground",
  "border",
  "input",
  "ring",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "sidebar",
  "sidebar-foreground",
  "sidebar-primary",
  "sidebar-primary-foreground",
  "sidebar-accent",
  "sidebar-accent-foreground",
  "sidebar-border",
  "sidebar-ring"
] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

// Non-colour roles a host theme may also declare without tripping
// parity: brand/neutral derivation vars, the radius scale, tracking,
// transition defaults, shadows and fonts (the books globals.css
// host set; anything else unknown still fails parity).
export const HOST_ROLE_PREFIXES = [
  "shadow-",
  "brand-",
  "radius-",
  "default-transition-",
] as const;
export const HOST_ROLES = [
  "radius",
  "font-sans",
  "font-heading",
  "font-app",
  "neutral-h",
  "tracking-heading",
] as const;

// Text pairs that must pass AA contrast in BOTH schemes.
export const CONTRAST_PAIRS = [
  [
    "foreground",
    "background"
  ],
  [
    "card-foreground",
    "card"
  ],
  [
    "popover-foreground",
    "popover"
  ],
  [
    "primary-foreground",
    "primary"
  ],
  [
    "secondary-foreground",
    "secondary"
  ],
  [
    "muted-foreground",
    "muted"
  ],
  [
    "accent-foreground",
    "accent"
  ],
  [
    "destructive-foreground",
    "destructive"
  ],
  [
    "success-foreground",
    "success"
  ],
  [
    "warning-foreground",
    "warning"
  ],
  [
    "info-foreground",
    "info"
  ],
  [
    "sidebar-foreground",
    "sidebar"
  ],
  [
    "sidebar-primary-foreground",
    "sidebar-primary"
  ],
  [
    "sidebar-accent-foreground",
    "sidebar-accent"
  ],
  [
    "primary-foreground",
    "primary-hover"
  ],
  [
    "destructive-text",
    "background"
  ]
] as const;
export const AA_TEXT_RATIO = 4.5;
