import { AppSidebar } from "@avuny/web-ui/blocks/app-sidebar/app-sidebar";
import {
  SidebarProvider,
  SidebarTrigger,
} from "@avuny/web-ui/blocks/app-sidebar/sidebar-provider";
import type {
  NavLinkComponent,
  NavSection,
} from "@avuny/web-ui/blocks/app-sidebar/types";
import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useLocation,
} from "@tanstack/react-router";
import { LayoutDashboard } from "lucide-react";
import { useTranslation } from "react-i18next";
import { resolveGuard } from "../lib/guard.js";
import { directionForLocale } from "../lib/language.js";
import { hasSession } from "../lib/session.js";
import { useLanguage } from "../providers/index.js";

// TanStack adapter for the block's router-agnostic nav links. Nav
// hrefs are host-owned route paths from the sections below; the
// route-path cast is confined to this adapter boundary.
const RouterNavLink: NavLinkComponent = ({ href, ref, ...props }) => (
  <Link ref={ref} to={href as "/dashboard"} {...props} />
);

// Authenticated shell (#324 support slice): org sidebar/layout from
// the web-ui block (direct block-file imports, the host pattern for
// form blocks; the block index pulls switcher/user-menu/search
// chains this host does not consume), nav labels from i18n keys only, dir from the
// language provider, current path from the router. Used-only: the
// dashboard is the only authenticated route today, so it is the
// only nav item; no org switcher until membership data exists
// (selected-org context holds the id only), and no admin area
// while Khaled's shape decision is open. The sidebar is contained
// in this layout (relative wrapper) so its desktop panel cannot
// cover the root header; a full-bleed shell replaces the root
// container with the auth proof/captures.
const AuthenticatedLayout = () => {
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const { pathname } = useLocation();

  const sections: NavSection[] = [
    {
      id: "main",
      items: [
        {
          id: "dashboard",
          label: t("shell.dashboard"),
          href: "/dashboard",
          icon: <LayoutDashboard aria-hidden className="size-4" />,
        },
      ],
    },
  ];

  return (
    <SidebarProvider className="relative min-h-0">
      <AppSidebar
        contained
        sections={sections}
        currentPath={pathname}
        linkComponent={RouterNavLink}
        dir={directionForLocale(locale)}
        navLabel={t("shell.mainNavigation")}
        header={
          <span className="px-2 py-1 font-semibold ltr:tracking-tight">
            {t("shell.appName")}
          </span>
        }
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 pb-4">
          <SidebarTrigger aria-label={t("shell.toggleSidebar")} />
          <span className="text-sm text-muted-foreground">
            {t("shell.dashboard")}
          </span>
        </div>
        <Outlet />
      </div>
    </SidebarProvider>
  );
};

// beforeLoad guard with return-to (frontend-standards §3.2); no
// session exists until the auth contracts merge, so protected
// routes honestly redirect to sign-in today.
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: ({ location }) => {
    const decision = resolveGuard(hasSession(), location.pathname);
    if (!decision.allow) {
      throw redirect({
        to: decision.redirectTo,
        search: { returnTo: decision.returnTo },
      });
    }
  },
  component: AuthenticatedLayout,
});
