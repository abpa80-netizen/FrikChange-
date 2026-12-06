import { useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Store,
  PlusCircle,
  Briefcase,
  ArrowLeftRight,
  MessageSquare,
  UserCheck,
  Shield,
  LifeBuoy,
  Sliders,
  LogOut,
  LogIn,
  Menu,
  X,
} from "lucide-react";
import type { ActiveModule, CorisProfile } from "../types/coris";

interface AppShellProps {
  activeModule: ActiveModule;
  onSelectModule: (mod: ActiveModule) => void;
  user: CorisProfile | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  unreadTransactionsCount?: number;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: ActiveModule;
  label: string;
  icon: typeof LayoutDashboard;
  requiresAuth?: boolean;
  adminOnly?: boolean;
}> = [
  { id: "dashboard", label: "Accueil / Tableau de bord", icon: LayoutDashboard },
  { id: "marketplace", label: "Marketplace P2P", icon: Store },
  { id: "publish", label: "Publier une offre", icon: PlusCircle, requiresAuth: true },
  { id: "my-offers", label: "Mes offres", icon: Briefcase, requiresAuth: true },
  { id: "transactions", label: "Mes transactions", icon: ArrowLeftRight, requiresAuth: true },
  { id: "messaging", label: "Messagerie membres", icon: MessageSquare, requiresAuth: true },
  { id: "profile", label: "Profil & vérification", icon: UserCheck, requiresAuth: true },
  { id: "intermediaries", label: "Intermédiaires reconnus", icon: Shield },
  { id: "disputes", label: "Assistance & litiges", icon: LifeBuoy },
  { id: "admin", label: "Administration", icon: Sliders, adminOnly: true },
];

export default function AppShell({
  activeModule,
  onSelectModule,
  user,
  onOpenAuth,
  onLogout,
  unreadTransactionsCount = 0,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isAdmin =
    user && !user.is_suspended && (user.role === "admin" || user.role === "super_admin");

  const visibleItems = NAV_ITEMS.filter((item) => {
    if (item.adminOnly) return Boolean(isAdmin);
    return true;
  });

  function handleNavClick(item: (typeof NAV_ITEMS)[number]) {
    if (item.requiresAuth && !user) {
      onOpenAuth();
      setMobileMenuOpen(false);
      return;
    }
    onSelectModule(item.id);
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen bg-[#070D1D] text-slate-100 flex flex-col">
      {/* Top Bar fixe - Architecture à 3 zones */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070D1D]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          {/* Zone 1 : Marque CORIS REACTOR */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="rounded-lg border border-slate-800 p-2 text-slate-300 hover:border-slate-700 hover:text-white lg:hidden cursor-pointer"
              aria-label="Menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => onSelectModule("dashboard")}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
              <svg
                viewBox="0 0 36 36"
                className="h-8 w-8 shrink-0"
                aria-hidden="true"
              >
                <rect
                  x="2"
                  y="2"
                  width="32"
                  height="32"
                  rx="8"
                  fill="#0B132B"
                  stroke="#D4AF37"
                  strokeWidth="1.75"
                />
                <path
                  d="M23.5 12.2A7 7 0 1 0 23.5 23.8"
                  fill="none"
                  stroke="#F8FAFC"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <circle cx="23.5" cy="18" r="2.6" fill="#D4AF37" />
              </svg>
              <span className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                CORIS <span className="text-[#D4AF37]">REACTOR</span>
              </span>
            </button>
          </div>

          {/* Zone 2 : Navigation rapide desktop */}
          <nav className="hidden items-center gap-1 lg:flex">
            {(
              [
                { id: "dashboard", label: "Accueil" },
                { id: "marketplace", label: "Marketplace P2P" },
                { id: "transactions", label: "Transactions" },
                { id: "intermediaries", label: "Intermédiaires" },
              ] as const
            ).map((quick) => {
              const active = activeModule === quick.id;
              return (
                <button
                  key={quick.id}
                  type="button"
                  onClick={() => {
                    if (quick.id === "transactions" && !user) {
                      onOpenAuth();
                    } else {
                      onSelectModule(quick.id);
                    }
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-[#111C3A] text-[#D4AF37] border border-[#D4AF37]/30"
                      : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
                  }`}
                >
                  {quick.label}
                </button>
              );
            })}
            {isAdmin && (
              <button
                type="button"
                onClick={() => onSelectModule("admin")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  activeModule === "admin"
                    ? "bg-[#D4AF37] text-[#070D1D]"
                    : "border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37]/10"
                }`}
              >
                Administration
              </button>
            )}
          </nav>

          {/* Zone 3 : Compte & Action */}
          <div className="flex items-center gap-2.5">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => onSelectModule("profile")}
                  className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0B132B] px-3 py-1.5 text-xs hover:border-slate-700 cursor-pointer"
                >
                  <span className="font-semibold text-white">{user.full_name}</span>
                  <span className="text-slate-500">·</span>
                  <span className="font-mono-num text-[#D4AF37]">
                    {user.kyc_status === "verified" ? "KYC Vérifié" : "Standard"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0B132B] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-red-500/40 hover:text-red-200 cursor-pointer"
                  title="Se déconnecter"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Déconnexion</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#070D1D] transition hover:bg-[#E5C158] cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                Connexion / Inscription
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Corps Principal : Sidebar + Espace de Travail */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 py-6 sm:px-6">
        {/* Sidebar Desktop */}
        <aside className="hidden w-64 shrink-0 lg:block">
          <div className="sticky top-22 space-y-1.5 rounded-xl border border-slate-800/80 bg-[#0B132B] p-3">
            <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Modules CORIS REACTOR
            </p>
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? "bg-[#111C3A] text-[#D4AF37] border border-[#D4AF37]/30"
                      : "text-slate-300 hover:bg-slate-800/50 hover:text-white border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === "transactions" && unreadTransactionsCount > 0 && (
                    <span className="font-mono-num text-[11px] font-bold text-[#D4AF37]">
                      {unreadTransactionsCount}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="mt-4 border-t border-slate-800/80 pt-3 px-2">
              <p className="text-[11px] leading-relaxed text-slate-400">
                Plateforme P2P sans dépôt de fonds. Chaque transfert s&apos;exécute directement entre membres.
              </p>
            </div>
          </div>
        </aside>

        {/* Drawer Mobile */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/80"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 w-72 max-w-[85vw] border-r border-slate-800 bg-[#0B132B] p-4 overflow-y-auto">
              <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="text-sm font-extrabold text-white">
                  CORIS <span className="text-[#D4AF37]">REACTOR</span>
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition ${
                        isActive
                          ? "bg-[#111C3A] text-[#D4AF37] border border-[#D4AF37]/30"
                          : "text-slate-300 hover:bg-slate-800/60"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Contenu Principal */}
        <main className="min-w-0 flex-1">{children}</main>
      </div>

      <footer className="border-t border-slate-800/80 bg-[#070D1D] py-5 text-center text-xs text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <p>
            <strong className="text-slate-200">CORIS REACTOR</strong> — « Connecter les investisseurs. Faciliter les échanges. »
          </p>
          <p className="text-[11px] text-slate-500">
            Afrique francophone · Mise en relation P2P non dépositaire · 0% commission au lancement
          </p>
        </div>
      </footer>
    </div>
  );
}
