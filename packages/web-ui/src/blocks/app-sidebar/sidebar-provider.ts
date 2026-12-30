// Hosts may not import web-ui primitives (lint boundary), so the
// block re-exports the provider/trigger its own composition
// requires; AppSidebar throws without SidebarProvider.
export {
  SidebarProvider,
  SidebarTrigger,
} from "@avuny/web-ui/components/sidebar"
