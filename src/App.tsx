import { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";

import { MasterShell } from "./components/layout/MasterShell";
import { SessionProvider } from "./context/session";
import { Login } from "./pages/Login";
import { Dashboard as MasterDashboard } from "./pages/master/Dashboard";
import { ProjectGate } from "./pages/ProjectGate";
import { EnvBanner } from "./components/layout/TestMode";
import { EnvTransition } from "./components/layout/EnvTransition";
import { RequireMaster, RequireModule, RequireSarvi, RequireSession, RequireSuper } from "./pages/RequireSession";

// Pages vegle chunks — pahila load halka, page ughadlyavar ch download.
// Navin deploy nantar junya tab cha chunk hash 404 hoto (hosting tyala index.html deto) —
// page kayam "load hot ahe" rahto. Ashya veli ekda reload karun navin index.html ghyaycha.
const RELOAD_KEY = "ms-chunk-reload";
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() =>
    load().then(
      (m) => {
        sessionStorage.removeItem(RELOAD_KEY);
        return { default: m[name] };
      },
      (err) => {
        if (!sessionStorage.getItem(RELOAD_KEY)) {
          sessionStorage.setItem(RELOAD_KEY, "1");
          window.location.reload();
          return new Promise<never>(() => {}); // reload hoyparyant spinner
        }
        throw err;
      },
    ),
  );

const Dashboard = page(() => import("./pages/Dashboard"), "Dashboard");
const Users = page(() => import("./pages/Users"), "Users");
const Kyc = page(() => import("./pages/Kyc"), "Kyc");
const Tasks = page(() => import("./pages/Tasks"), "Tasks");
const Disputes = page(() => import("./pages/Disputes"), "Disputes");
const Payouts = page(() => import("./pages/Payouts"), "Payouts");
const Ledger = page(() => import("./pages/Ledger"), "Ledger");
const Catalog = page(() => import("./pages/Catalog"), "Catalog");
const Notifications = page(() => import("./pages/Notifications"), "Notifications");

// SocietySarv sarkhe projects (`/s/:projectId`)
const SocietyDashboard = page(() => import("./pages/society/SocietyDashboard"), "SocietyDashboard");
const Residents = page(() => import("./pages/society/Residents"), "Residents");
const Bills = page(() => import("./pages/society/Bills"), "Bills");
const SocietyFinance = page(() => import("./pages/society/Finance"), "Finance");
const Visitors = page(() => import("./pages/society/Visitors"), "Visitors");
const Notices = page(() => import("./pages/society/Notices"), "Notices");
const Complaints = page(() => import("./pages/society/Complaints"), "Complaints");
const Contacts = page(() => import("./pages/society/Contacts"), "Contacts");
// EverMind sarkhe projects (`/e/:projectId`)
const EverMindDashboard = page(() => import("./pages/evermind/EverMindDashboard"), "EverMindDashboard");
const EmCompanies = page(() => import("./pages/evermind/Companies"), "Companies");
const EmUsers = page(() => import("./pages/evermind/EmUsers"), "EmUsers");
const EmUpgrades = page(() => import("./pages/evermind/Upgrades"), "Upgrades");
// Garage Guru sarkhe projects (`/g/:projectId`)
const GarageDashboard = page(() => import("./pages/garage/GarageDashboard"), "GarageDashboard");
const Garages = page(() => import("./pages/garage/Garages"), "Garages");
const GgUsers = page(() => import("./pages/garage/GgUsers"), "GgUsers");
const SocietyRoles = page(() => import("./pages/society/Roles"), "SocietyRoles");
const Subscription = page(() => import("./pages/society/Subscription"), "Subscription");

// Master panel
const Projects = page(() => import("./pages/master/Projects"), "Projects");
const ProjectOverview = page(() => import("./pages/master/projects/ProjectOverview"), "ProjectOverview");
const Billing = page(() => import("./pages/master/finance/Billing"), "Billing");
const Invoicing = page(() => import("./pages/master/finance/Invoicing"), "Invoicing");
const Receipts = page(() => import("./pages/master/finance/Receipts"), "Receipts");
const Accounts = page(() => import("./pages/master/finance/Accounts"), "Accounts");
const Services = page(() => import("./pages/master/finance/Services"), "Services");
const RegistryDashboard = page(() => import("./pages/master/registry/Dashboard"), "RegistryDashboard");
const RegistryProjects = page(() => import("./pages/master/registry/Projects"), "RegistryProjects");
const RegistryProject = page(() => import("./pages/master/registry/Project360"), "RegistryProject");
const RegistryPending = page(() => import("./pages/master/registry/Pending"), "RegistryPending");
const RegistryReport = page(() => import("./pages/master/registry/Report"), "RegistryReport");
const RegistryIntegrations = page(() => import("./pages/master/registry/Integrations"), "RegistryIntegrations");
const RegistryHistory = page(() => import("./pages/master/registry/History"), "RegistryHistory");
const InvoicePrint = page(() => import("./pages/master/finance/Print"), "InvoicePrint");
const ReceiptPrint = page(() => import("./pages/master/finance/Print"), "ReceiptPrint");
const AdminUsers = page(() => import("./pages/master/Users"), "Users");
const Chat = page(() => import("./pages/master/Chat"), "Chat");
const Roles = page(() => import("./pages/master/Roles"), "Roles");
const CoreNotifications = page(() => import("./pages/master/Notifications"), "Notifications");
const Ceo = page(() => import("./pages/master/Ceo"), "Ceo");
const SettingsIntegrations = page(() => import("./pages/master/SettingsIntegrations"), "SettingsIntegrations");
const SarviSettings = page(() => import("./pages/master/Ceo"), "SarviSettings");
const GeneralSettings = page(() => import("./pages/master/GeneralSettings"), "GeneralSettings");
const CeoLearned = page(() => import("./pages/master/CeoLearned"), "CeoLearned");
const MarketingAccounts = page(() => import("./pages/master/marketing/Accounts"), "MarketingAccounts");
const MarketingSettings = page(() => import("./pages/master/marketing/Settings"), "MarketingSettingsPage");
const MarketingPosts = page(() => import("./pages/master/marketing/Posts"), "MarketingPosts");
const CorporateOverview= page(() => import("./pages/master/corporate/Overview"), "CorporateOverview");
const CorporateAudit  = page(() => import("./pages/master/corporate/Overview"), "CorporateAudit");
const CorporateSection = page(() => import("./pages/master/corporate/Section"), "CorporateSection");
const Drive = page(() => import("./pages/master/drive/Drive"), "Drive");
const ModuleAccess = page(() => import("./pages/master/ModuleAccess"), "ModuleAccess");
const ProjectAccess = page(() => import("./pages/master/ProjectAccess"), "ProjectAccess");
const ClientTickets = page(() => import("./pages/master/tickets/TicketList"), "ClientTickets");
const DevTickets = page(() => import("./pages/master/tickets/TicketList"), "DevTickets");
const ClientTicketDetail = page(() => import("./pages/master/tickets/TicketDetail"), "ClientTicketDetail");
const DevTicketDetail = page(() => import("./pages/master/tickets/TicketDetail"), "DevTicketDetail");

const router = createBrowserRouter([
  { path: "/login", element: <Login /> },
  {
    element: <RequireSession />,
    children: [
      // Print / PDF — shell nako (fakt kagad).
      { path: "/invoicing/:id/print", element: <Suspense fallback={null}><InvoicePrint /></Suspense> },
      { path: "/receipts/:id/print", element: <Suspense fallback={null}><ReceiptPrint /></Suspense> },
      {
        element: <MasterShell />,
        children: [
          { path: "/", element: <MasterDashboard /> },
          { path: "/projects", element: <Projects /> },
          { path: "/projects/:projectId", element: <ProjectOverview /> },
          { path: "/chat", element: <Chat /> },
          {
            element: <RequireModule module="clientTickets" />,
            children: [
              { path: "/client-tickets", element: <ClientTickets /> },
              { path: "/client-tickets/:ticketId", element: <ClientTicketDetail /> },
            ],
          },
          // Company group — direct URL is checked too (server callables check again).
          {
            element: <RequireModule module="companyProfile" />,
            children: [{ path: "/corporate/company", element: <CorporateSection /> }],
          },
          {
            element: <RequireModule module="directors" />,
            children: [{ path: "/corporate/directors", element: <CorporateSection /> }],
          },
          // SarvDrive — direct URL is checked too (server callables + Storage rules check again).
          {
            element: <RequireModule module="drive" />,
            children: [{ path: "/drive", element: <Drive /> }],
          },
          {
            element: <RequireModule module="devTickets" />,
            children: [
              { path: "/dev-tickets", element: <DevTickets /> },
              { path: "/dev-tickets/:ticketId", element: <DevTicketDetail /> },
            ],
          },
          {
            element: <RequireModule module="projectRegistry" />,
            children: [
              { path: "/registry", element: <RegistryDashboard /> },
              { path: "/registry/projects", element: <RegistryProjects /> },
              { path: "/registry/projects/:id", element: <RegistryProject /> },
              { path: "/registry/pending", element: <RegistryPending /> },
              { path: "/registry/report", element: <RegistryReport /> },
              { path: "/registry/integrations", element: <RegistryIntegrations /> },
              { path: "/registry/history", element: <RegistryHistory /> },
            ],
          },
          {
            element: <RequireSarvi />,
            children: [
              { path: "/ceo", element: <Ceo /> },
              { path: "/ceo/learned", element: <CeoLearned /> },
            ],
          },
          {
            element: <RequireSuper />,
            children: [
              { path: "/billing", element: <Billing /> },
              { path: "/invoicing", element: <Invoicing /> },
              { path: "/receipts", element: <Receipts /> },
              { path: "/accounts", element: <Accounts /> },
              { path: "/services", element: <Services /> },
              { path: "/settings", element: <Navigate to="/settings/general" replace /> },
              { path: "/settings/general", element: <GeneralSettings /> },
              { path: "/settings/marketing", element: <MarketingSettings /> },
              // DEV-000268: the company has one page, Founder Hub → Company Profile.
              { path: "/settings/company", element: <Navigate to="/corporate/company" replace /> },
              { path: "/settings/users", element: <AdminUsers /> },
              { path: "/settings/access", element: <ModuleAccess /> },
              {
                element: <RequireMaster />,
                children: [
                  { path: "/settings/project-access", element: <ProjectAccess /> },
                  { path: "/settings/sarvi", element: <SarviSettings /> },
                  { path: "/settings/integrations", element: <SettingsIntegrations /> },
                ],
              },
              { path: "/settings/roles", element: <Roles /> },
              { path: "/notifications", element: <CoreNotifications /> },
              { path: "/marketing", element: <Navigate to="/marketing/posts" replace /> },
              { path: "/marketing/accounts", element: <MarketingAccounts /> },
              { path: "/marketing/settings", element: <MarketingSettings /> },
              { path: "/marketing/posts", element: <MarketingPosts /> },
              { path: "/corporate", element: <CorporateOverview /> },
              { path: "/corporate/audit", element: <CorporateAudit /> },
              { path: "/corporate/:section", element: <CorporateSection /> },
              { path: "/corporate/*", element: <CorporateSection /> },
            ],
          },
        ],
      },
      // Juna link.
      { path: "/admins", element: <Navigate to="/settings/users" replace /> },
      {
        path: "/p/:projectId",
        element: <ProjectGate />,
        children: [
          { index: true, element: <Dashboard /> },
          { path: "users", element: <Users /> },
          { path: "kyc", element: <Kyc /> },
          { path: "tasks", element: <Tasks /> },
          { path: "disputes", element: <Disputes /> },
          { path: "payouts", element: <Payouts /> },
          { path: "ledger", element: <Ledger /> },
          { path: "notifications", element: <Notifications /> },
          { path: "catalog", element: <Catalog /> },
          { path: "*", element: <Navigate to="." replace /> },
        ],
      },
      {
        path: "/s/:projectId",
        element: <ProjectGate template="society" />,
        children: [
          { index: true, element: <SocietyDashboard /> },
          { path: "residents", element: <Residents /> },
          { path: "complaints", element: <Complaints /> },
          { path: "visitors", element: <Visitors /> },
          { path: "bills", element: <Bills /> },
          { path: "finance", element: <SocietyFinance /> },
          { path: "notices", element: <Notices /> },
          { path: "contacts", element: <Contacts /> },
          { path: "roles", element: <SocietyRoles /> },
          { path: "subscription", element: <Subscription /> },
          { path: "*", element: <Navigate to="." replace /> },
        ],
      },
      {
        path: "/e/:projectId",
        element: <ProjectGate template="evermind" />,
        children: [
          { index: true, element: <EverMindDashboard /> },
          { path: "companies", element: <EmCompanies /> },
          { path: "users", element: <EmUsers /> },
          { path: "upgrades", element: <EmUpgrades /> },
          { path: "*", element: <Navigate to="." replace /> },
        ],
      },
      {
        path: "/g/:projectId",
        element: <ProjectGate template="garage" />,
        children: [
          { index: true, element: <GarageDashboard /> },
          { path: "garages", element: <Garages /> },
          { path: "garages/:garageId", element: <Garages /> },
          { path: "users", element: <GgUsers /> },
          { path: "*", element: <Navigate to="." replace /> },
        ],
      },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, "") || "/" });

export function App() {
  return (
    <SessionProvider>
      <EnvBanner />
      <RouterProvider router={router} />
      <EnvTransition />
    </SessionProvider>
  );
}


