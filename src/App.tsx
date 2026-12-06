import { useCallback, useEffect, useState } from "react";
import AppShell from "./components/AppShell";
import AuthView from "./components/AuthView";
import DashboardHome from "./components/DashboardHome";
import MarketplaceView from "./components/MarketplaceView";
import PublishOfferView from "./components/PublishOfferView";
import MyOffersView from "./components/MyOffersView";
import TransactionsView from "./components/TransactionsView";
import MessagingView from "./components/MessagingView";
import ProfileVerificationView from "./components/ProfileVerificationView";
import IntermediariesView from "./components/IntermediariesView";
import SupportDisputesView from "./components/SupportDisputesView";
import AdminDashboardView from "./components/AdminDashboardView";
import {
  corisRequest,
  getSupabaseClient,
  initSupabaseFromConfig,
  setAuthToken,
} from "./lib/api";
import type {
  ActiveModule,
  CorisConfig,
  CorisDispute,
  CorisIntermediary,
  CorisMessage,
  CorisOffer,
  CorisProfile,
  CorisStartup,
  CorisTransaction,
} from "./types/coris";

interface ToastItem {
  id: number;
  text: string;
  type: "success" | "error";
}

export default function App() {
  const [config, setConfig] = useState<CorisConfig | null>(null);
  const [user, setUser] = useState<CorisProfile | null>(null);
  const [activeModule, setActiveModule] = useState<ActiveModule>("dashboard");
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [startups, setStartups] = useState<CorisStartup[]>([]);
  const [offers, setOffers] = useState<CorisOffer[]>([]);
  const [myOffers, setMyOffers] = useState<CorisOffer[]>([]);
  const [transactions, setTransactions] = useState<CorisTransaction[]>([]);
  const [messages, setMessages] = useState<CorisMessage[]>([]);
  const [intermediaries, setIntermediaries] = useState<CorisIntermediary[]>([]);
  const [thresholds, setThresholds] = useState({
    amount_threshold: 1000,
    min_tx_threshold: 3,
  });
  const [disputes, setDisputes] = useState<CorisDispute[]>([]);
  const [summary, setSummary] = useState({
    activeStartupsCount: 2,
    activeOffersCount: 0,
    completedTransactionsCount: 0,
    activeIntermediariesCount: 0,
    commissionsEnabled: false,
    commissionRatePercent: 0,
  });

  const [chatInitialTxId, setChatInitialTxId] = useState<string | undefined>(undefined);
  const [disputeInitialTxId, setDisputeInitialTxId] = useState<string | undefined>(undefined);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((text: string, type: "success" | "error" = "success") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const loadPublicData = useCallback(async () => {
    try {
      const cfg = await corisRequest<CorisConfig>("/config");
      setConfig(cfg);
      initSupabaseFromConfig(cfg);

      if (!cfg.supabaseConfigured || !cfg.supabaseSchemaReady) {
        return cfg;
      }

      const [stRes, offRes, intRes, sumRes] = await Promise.all([
        corisRequest<{ startups: CorisStartup[] }>("/startups"),
        corisRequest<{ offers: CorisOffer[] }>("/offers"),
        corisRequest<{
          intermediaries: CorisIntermediary[];
          thresholds: { amount_threshold: number; min_tx_threshold: number };
        }>("/intermediaries"),
        corisRequest<typeof summary>("/dashboard-summary"),
      ]);
      setStartups(stRes.startups || []);
      setOffers(offRes.offers || []);
      setIntermediaries(intRes.intermediaries || []);
      if (intRes.thresholds) setThresholds(intRes.thresholds);
      setSummary(sumRes);
      return cfg;
    } catch {
      return null;
    }
  }, []);

  const loadAuthenticatedData = useCallback(async () => {
    try {
      const [myOffRes, txRes, msgRes, dispRes] = await Promise.all([
        corisRequest<{ offers: CorisOffer[] }>("/my-offers"),
        corisRequest<{ transactions: CorisTransaction[] }>("/transactions"),
        corisRequest<{ messages: CorisMessage[] }>("/messages"),
        corisRequest<{ disputes: CorisDispute[] }>("/disputes"),
      ]);
      setMyOffers(myOffRes.offers || []);
      setTransactions(txRes.transactions || []);
      setMessages(msgRes.messages || []);
      setDisputes(dispRes.disputes || []);
    } catch {
      // Silencieux si déconnecté
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    let subscription: { unsubscribe: () => void } | null = null;

    (async () => {
      const cfg = await loadPublicData();
      if (!mounted || !cfg) return;
      const sb = getSupabaseClient();
      if (sb) {
        const { data: authListener } = sb.auth.onAuthStateChange(
          (_event, session) => {
            setAuthToken(session?.access_token || null);
          }
        );
        subscription = authListener.subscription;

        const { data } = await sb.auth.getSession();
        if (data?.session?.access_token) {
          setAuthToken(data.session.access_token);
          try {
            const me = await corisRequest<{ user: CorisProfile }>("/auth/me");
            if (mounted) {
              setUser(me.user);
              await loadAuthenticatedData();
            }
          } catch {
            // Session expirée
          }
        }
      }
    })();
    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [loadPublicData, loadAuthenticatedData]);

  async function refreshAll() {
    await loadPublicData();
    if (user) {
      await loadAuthenticatedData();
    }
  }

  async function handleAuthenticated(loggedInUser: CorisProfile) {
    setUser(loggedInUser);
    setShowAuthModal(false);
    await loadPublicData();
    await loadAuthenticatedData();
    notify(`Bienvenue sur CORIS REACTOR, ${loggedInUser.full_name}.`, "success");
  }

  async function handleLogout() {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut().catch(() => {});
    }
    setAuthToken(null);
    setUser(null);
    setMyOffers([]);
    setTransactions([]);
    setMessages([]);
    setDisputes([]);
    if (
      activeModule === "admin" ||
      activeModule === "publish" ||
      activeModule === "my-offers" ||
      activeModule === "transactions" ||
      activeModule === "messaging" ||
      activeModule === "profile"
    ) {
      setActiveModule("dashboard");
    }
    notify("Vous êtes déconnecté.", "success");
  }

  const activeTxCount = transactions.filter(
    (t) => t.status !== "Terminée" && t.status !== "Annulée"
  ).length;

  return (
    <>
      <AppShell
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        user={user}
        onOpenAuth={() => setShowAuthModal(true)}
        onLogout={handleLogout}
        unreadTransactionsCount={activeTxCount}
      >
        {activeModule === "dashboard" && (
          <DashboardHome
            config={config}
            startups={startups}
            offers={offers}
            summary={summary}
            onNavigate={setActiveModule}
            onPublishOrAuth={() => {
              if (!user) setShowAuthModal(true);
              else setActiveModule("publish");
            }}
          />
        )}

        {activeModule === "marketplace" && (
          <MarketplaceView
            offers={offers}
            startups={startups}
            user={user}
            onRequireAuth={() => setShowAuthModal(true)}
            onTransactionCreated={async () => {
              await refreshAll();
              setActiveModule("transactions");
            }}
            onNotify={notify}
          />
        )}

        {activeModule === "publish" && user && (
          <PublishOfferView
            startups={startups}
            user={user}
            maxUnverifiedAmount={config?.settings.max_unverified_amount ?? 300}
            onOfferCreated={async () => {
              await refreshAll();
              setActiveModule("my-offers");
            }}
            onNotify={notify}
          />
        )}

        {activeModule === "my-offers" && user && (
          <MyOffersView
            offers={myOffers}
            onRefresh={refreshAll}
            onPublishClick={() => setActiveModule("publish")}
            onNotify={notify}
          />
        )}

        {activeModule === "transactions" && user && (
          <TransactionsView
            transactions={transactions}
            user={user}
            onRefresh={refreshAll}
            onOpenChat={(tx) => {
              setChatInitialTxId(tx.id);
              setActiveModule("messaging");
            }}
            onOpenDispute={(tx) => {
              setDisputeInitialTxId(tx.id);
              setActiveModule("disputes");
            }}
            onNotify={notify}
          />
        )}

        {activeModule === "messaging" && user && (
          <MessagingView
            messages={messages}
            transactions={transactions}
            user={user}
            initialTxId={chatInitialTxId}
            onRefresh={loadAuthenticatedData}
            onNotify={notify}
          />
        )}

        {activeModule === "profile" && user && (
          <ProfileVerificationView
            user={user}
            onUserUpdated={setUser}
            onNotify={notify}
          />
        )}

        {activeModule === "intermediaries" && (
          <IntermediariesView
            intermediaries={intermediaries}
            thresholds={thresholds}
          />
        )}

        {activeModule === "disputes" && (
          <SupportDisputesView
            user={user}
            disputes={disputes}
            transactions={transactions}
            initialTxId={disputeInitialTxId}
            onRequireAuth={() => setShowAuthModal(true)}
            onRefresh={refreshAll}
            onNotify={notify}
          />
        )}

        {activeModule === "admin" &&
          user &&
          (user.role === "admin" || user.role === "super_admin") && (
            <AdminDashboardView
              onBackToPublic={() => setActiveModule("dashboard")}
              onRefreshPublic={loadPublicData}
              onNotify={notify}
            />
          )}
      </AppShell>

      {showAuthModal && config && (
        <AuthView
          config={config}
          onAuthenticated={handleAuthenticated}
          onClose={() => setShowAuthModal(false)}
        />
      )}

      {/* Toasts non bloquants */}
      <div className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-lg border px-4 py-3 text-xs font-semibold shadow-xl ${
              t.type === "error"
                ? "border-red-500/40 bg-red-950/95 text-red-100"
                : "border-[#D4AF37]/40 bg-[#0B132B]/95 text-[#FDE68A]"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}
