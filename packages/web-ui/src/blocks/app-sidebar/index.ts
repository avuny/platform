export { AppSidebar, type AppSidebarProps } from "./app-sidebar.js"
export {
  NavBadge,
  NavTrailing,
  type NavBadgeProps,
  type NavTrailingProps,
} from "./nav-badge.js"
export { NavGroup, type NavGroupProps } from "./nav-group.js"
export { NavLeafItem, type NavLeafItemProps } from "./nav-leaf-item.js"
export {
  DefaultNavLink,
  getLinkA11yProps,
  NavLink,
  type NavLinkProps,
} from "./nav-link.js"
export { NavParentItem, type NavParentItemProps } from "./nav-parent-item.js"
export { NavSubItem, type NavSubItemProps } from "./nav-sub-item.js"
export {
  filterNavSections,
  flattenNavItems,
  formatBadgeText,
  getInitials,
  hasChildren,
  isNavItemActive,
  isPathActive,
  resolveSides,
  type FlatNavItem,
} from "./nav-utils.js"
export { SidebarBrand, type SidebarBrandProps } from "./sidebar-brand.js"
export {
  SidebarSearchTrigger,
  type SidebarSearchTriggerProps,
} from "./sidebar-search-trigger.js"
export {
  SidebarUserMenu,
  type SidebarUser,
  type SidebarUserMenuProps,
  type UserMenuAction,
} from "./sidebar-user-menu.js"
export {
  WorkspaceSwitcher,
  type Workspace,
  type WorkspaceSwitcherLabels,
  type WorkspaceSwitcherProps,
} from "./workspace-switcher.js"
export type * from "./types.js"

// Hosts may not import web-ui primitives (lint boundary), so the
// block re-exports the provider/trigger its own composition
// requires; AppSidebar throws without SidebarProvider.
export {
  SidebarProvider,
  SidebarTrigger,
} from "@avuny/web-ui/components/sidebar"
