import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import { MasterShell } from "./components/layout/MasterShell";
import { SessionProvider } from "./context/session";
import { Login } from "./pages/Login";
import { Dashboard as MasterDashboard } from "./pages/master/Dashboard";
import { ProjectGate } from "./pages/ProjectGate";
import { EnvBanner } from "./components/layout/TestMode";
import { EnvTransition } from "./components/layout/EnvTransition";
import { RequireModule, RequireSession, RequireSuper } from "./pages/RequireSession";
// Pages vegle chunks — pahila load halka, page ughadlyavar ch download.
const page = (load, name) => lazy(() => load().then((m) => ({ default: m[name] })));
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
const RegistryDashboard = page(() => import("./pages/master/registry/Dashboard"), "RegistryDashboard");
const RegistryProjects = page(() => import("./pages/master/registry/Projects"), "RegistryProjects");
const RegistryProject = page(() => import("./pages/master/registry/Project360"), "RegistryProject");
const RegistryPending = page(() => import("./pages/master/registry/Pending"), "RegistryPending");
const RegistryIntegrations = page(() => import("./pages/master/registry/Integrations"), "RegistryIntegrations");
const RegistryHistory = page(() => import("./pages/master/registry/History"), "RegistryHistory");
const InvoicePrint = page(() => import("./pages/master/finance/Print"), "InvoicePrint");
const ReceiptPrint = page(() => import("./pages/master/finance/Print"), "ReceiptPrint");
const CompanyProfile = page(() => import("./pages/master/CompanyProfile"), "CompanyProfile");
const AdminUsers = page(() => import("./pages/master/Users"), "Users");
const Chat = page(() => import("./pages/master/Chat"), "Chat");
const Roles = page(() => import("./pages/master/Roles"), "Roles");
const CoreNotifications = page(() => import("./pages/master/Notifications"), "Notifications");
const Ceo = page(() => import("./pages/master/Ceo"), "Ceo");
const CorporateOverview = page(() => import("./pages/master/corporate/Overview"), "CorporateOverview");
const CorporateSection = page(() => import("./pages/master/corporate/Section"), "CorporateSection");
const ModuleAccess = page(() => import("./pages/master/ModuleAccess"), "ModuleAccess");
const ClientTickets = page(() => import("./pages/master/tickets/TicketList"), "ClientTickets");
const DevTickets = page(() => import("./pages/master/tickets/TicketList"), "DevTickets");
const ClientTicketDetail = page(() => import("./pages/master/tickets/TicketDetail"), "ClientTicketDetail");
const DevTicketDetail = page(() => import("./pages/master/tickets/TicketDetail"), "DevTicketDetail");
const router = createBrowserRouter([
    { path: "/login", element: _jsx(Login, {}) },
    {
        element: _jsx(RequireSession, {}),
        children: [
            // Print / PDF — shell nako (fakt kagad).
            { path: "/invoicing/:id/print", element: _jsx(Suspense, { fallback: null, children: _jsx(InvoicePrint, {}) }) },
            { path: "/receipts/:id/print", element: _jsx(Suspense, { fallback: null, children: _jsx(ReceiptPrint, {}) }) },
            {
                element: _jsx(MasterShell, {}),
                children: [
                    { path: "/", element: _jsx(MasterDashboard, {}) },
                    { path: "/projects", element: _jsx(Projects, {}) },
                    { path: "/projects/:projectId", element: _jsx(ProjectOverview, {}) },
                    { path: "/chat", element: _jsx(Chat, {}) },
                    {
                        element: _jsx(RequireModule, { module: "clientTickets" }),
                        children: [
                            { path: "/client-tickets", element: _jsx(ClientTickets, {}) },
                            { path: "/client-tickets/:ticketId", element: _jsx(ClientTicketDetail, {}) },
                        ],
                    },
                    {
                        element: _jsx(RequireModule, { module: "devTickets" }),
                        children: [
                            { path: "/dev-tickets", element: _jsx(DevTickets, {}) },
                            { path: "/dev-tickets/:ticketId", element: _jsx(DevTicketDetail, {}) },
                        ],
                    },
                    {
                        element: _jsx(RequireModule, { module: "projectRegistry" }),
                        children: [
                            { path: "/registry", element: _jsx(RegistryDashboard, {}) },
                            { path: "/registry/projects", element: _jsx(RegistryProjects, {}) },
                            { path: "/registry/projects/:id", element: _jsx(RegistryProject, {}) },
                            { path: "/registry/pending", element: _jsx(RegistryPending, {}) },
                            { path: "/registry/integrations", element: _jsx(RegistryIntegrations, {}) },
                            { path: "/registry/history", element: _jsx(RegistryHistory, {}) },
                        ],
                    },
                    {
                        element: _jsx(RequireSuper, {}),
                        children: [
                            { path: "/billing", element: _jsx(Billing, {}) },
                            { path: "/invoicing", element: _jsx(Invoicing, {}) },
                            { path: "/receipts", element: _jsx(Receipts, {}) },
                            { path: "/accounts", element: _jsx(Accounts, {}) },
                            { path: "/settings", element: _jsx(Navigate, { to: "/settings/company", replace: true }) },
                            { path: "/settings/company", element: _jsx(CompanyProfile, {}) },
                            { path: "/settings/users", element: _jsx(AdminUsers, {}) },
                            { path: "/settings/access", element: _jsx(ModuleAccess, {}) },
                            { path: "/settings/roles", element: _jsx(Roles, {}) },
                            { path: "/notifications", element: _jsx(CoreNotifications, {}) },
                            { path: "/ceo", element: _jsx(Ceo, {}) },
                            { path: "/corporate", element: _jsx(CorporateOverview, {}) },
                            { path: "/corporate/:section", element: _jsx(CorporateSection, {}) },
                        ],
                    },
                ],
            },
            // Juna link.
            { path: "/admins", element: _jsx(Navigate, { to: "/settings/users", replace: true }) },
            {
                path: "/p/:projectId",
                element: _jsx(ProjectGate, {}),
                children: [
                    { index: true, element: _jsx(Dashboard, {}) },
                    { path: "users", element: _jsx(Users, {}) },
                    { path: "kyc", element: _jsx(Kyc, {}) },
                    { path: "tasks", element: _jsx(Tasks, {}) },
                    { path: "disputes", element: _jsx(Disputes, {}) },
                    { path: "payouts", element: _jsx(Payouts, {}) },
                    { path: "ledger", element: _jsx(Ledger, {}) },
                    { path: "notifications", element: _jsx(Notifications, {}) },
                    { path: "catalog", element: _jsx(Catalog, {}) },
                    { path: "*", element: _jsx(Navigate, { to: ".", replace: true }) },
                ],
            },
            {
                path: "/s/:projectId",
                element: _jsx(ProjectGate, { template: "society" }),
                children: [
                    { index: true, element: _jsx(SocietyDashboard, {}) },
                    { path: "residents", element: _jsx(Residents, {}) },
                    { path: "complaints", element: _jsx(Complaints, {}) },
                    { path: "visitors", element: _jsx(Visitors, {}) },
                    { path: "bills", element: _jsx(Bills, {}) },
                    { path: "finance", element: _jsx(SocietyFinance, {}) },
                    { path: "notices", element: _jsx(Notices, {}) },
                    { path: "contacts", element: _jsx(Contacts, {}) },
                    { path: "roles", element: _jsx(SocietyRoles, {}) },
                    { path: "subscription", element: _jsx(Subscription, {}) },
                    { path: "*", element: _jsx(Navigate, { to: ".", replace: true }) },
                ],
            },
            {
                path: "/e/:projectId",
                element: _jsx(ProjectGate, { template: "evermind" }),
                children: [
                    { index: true, element: _jsx(EverMindDashboard, {}) },
                    { path: "companies", element: _jsx(EmCompanies, {}) },
                    { path: "users", element: _jsx(EmUsers, {}) },
                    { path: "upgrades", element: _jsx(EmUpgrades, {}) },
                    { path: "*", element: _jsx(Navigate, { to: ".", replace: true }) },
                ],
            },
            {
                path: "/g/:projectId",
                element: _jsx(ProjectGate, { template: "garage" }),
                children: [
                    { index: true, element: _jsx(GarageDashboard, {}) },
                    { path: "garages", element: _jsx(Garages, {}) },
                    { path: "garages/:garageId", element: _jsx(Garages, {}) },
                    { path: "users", element: _jsx(GgUsers, {}) },
                    { path: "*", element: _jsx(Navigate, { to: ".", replace: true }) },
                ],
            },
        ],
    },
    { path: "*", element: _jsx(Navigate, { to: "/", replace: true }) },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, "") || "/" });
export function App() {
    return (_jsxs(SessionProvider, { children: [_jsx(EnvBanner, {}), _jsx(RouterProvider, { router: router }), _jsx(EnvTransition, {})] }));
}
