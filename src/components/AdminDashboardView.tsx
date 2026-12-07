import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Users,
  Building2,
  Briefcase,
  ArrowLeftRight,
  Shield,
  UserCheck,
  Flag,
  AlertTriangle,
  Lock,
  Percent,
  FileText,
  ArrowLeft,
  CheckCircle2,
  Ban,
  PlusCircle,
} from "lucide-react";
import { corisRequest } from "../lib/api";
import {
  FRANCOPHONE_AFRICA_COUNTRIES,
  type AuditLogEntry,
  type CorisDispute,
  type CorisIntermediary,
  type CorisOffer,
  type CorisProfile,
  type CorisStartup,
  type CorisTransaction,
  type PlatformSettings,
  type TransactionStatus,
} from "../types/coris";

interface AdminDashboardViewProps {
  onBackToPublic: () => void;
  onRefreshPublic: () => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}

type AdminTab =
  | "members"
  | "startups"
  | "offers"
  | "transactions"
  | "intermediaries"
  | "kyc"
  | "reports"
  | "disputes"
  | "security"
  | "commissions"
  | "audit";

const TRANSACTION_STATUSES: TransactionStatus[] = [
  "En attente d'acceptation",
  "Accord confirmé",
  "Transfert en cours",
  "Preuve déposée",
  "Réception confirmée",
  "Vérification indépendante",
  "Terminée",
  "Litige ouvert",
  "Annulée",
];

export default function AdminDashboardView({
  onBackToPublic,
  onRefreshPublic,
  onNotify,
}: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>("members");
  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<CorisProfile[]>([]);
  const [startups, setStartups] = useState<CorisStartup[]>([]);
  const [offers, setOffers] = useState<CorisOffer[]>([]);
  const [transactions, setTransactions] = useState<CorisTransaction[]>([]);
  const [intermediaries, setIntermediaries] = useState<CorisIntermediary[]>([]);
  const [disputes, setDisputes] = useState<CorisDispute[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>({
    intermediary_amount_threshold: 1000,
    intermediary_min_tx_threshold: 3,
    max_unverified_amount: 300,
    commissions_enabled: false,
    commission_rate_percent: 0,
    maintenance_mode: false,
  });

  // Form : nouvelle start-up
  const [stName, setStName] = useState("");
  const [stCreditType, setStCreditType] = useState("");
  const [stConditions, setStConditions] = useState("");
  const [stIdentifierLabel, setStIdentifierLabel] = useState("");
  const [stRules, setStRules] = useState("");

  // Form : nouvel intermédiaire
  const [intName, setIntName] = useState("");
  const [intEmail, setIntEmail] = useState("");
  const [intCountry, setIntCountry] = useState("Côte d'Ivoire");
  const [intSpecialty, setIntSpecialty] = useState("Médiation P2P start-up & crypto");
  const [intMaxAmount, setIntMaxAmount] = useState("5000");
  const [intKycVerified, setIntKycVerified] = useState(true);

  // Résolution litige
  const [resolutionMap, setResolutionMap] = useState<Record<string, string>>({});

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await corisRequest<{
        members: CorisProfile[];
        startups: CorisStartup[];
        offers: CorisOffer[];
        transactions: CorisTransaction[];
        intermediaries: CorisIntermediary[];
        disputes: CorisDispute[];
        settings: PlatformSettings;
        audit_logs: AuditLogEntry[];
      }>("/admin/overview");
      setMembers(data.members || []);
      setStartups(data.startups || []);
      setOffers(data.offers || []);
      setTransactions(data.transactions || []);
      setIntermediaries(data.intermediaries || []);
      setDisputes(data.disputes || []);
      setSettings(data.settings);
      setAuditLogs(data.audit_logs || []);
    } catch (err: any) {
      onNotify(err?.message || "Erreur lors du chargement admin.", "error");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function updateMember(id: string, patch: Record<string, unknown>) {
    try {
      await corisRequest(`/admin/members/${id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      onNotify("Membre mis à jour.", "success");
      loadOverview();
    } catch (err: any) {
      onNotify(err?.message || "Erreur.", "error");
    }
  }

  async function createStartup(e: FormEvent) {
    e.preventDefault();
    try {
      await corisRequest("/admin/startups", {
        method: "POST",
        body: JSON.stringify({
          name: stName,
          credit_type: stCreditType,
          transfer_conditions: stConditions,
          recipient_identifier_label: stIdentifierLabel,
          transferability_rules: stRules,
        }),
      });
      setStName("");
      setStCreditType("");
      setStConditions("");
      setStIdentifierLabel("");
      setStRules("");
      onNotify("Nouvelle start-up ajoutée.", "success");
      loadOverview();
      onRefreshPublic();
    } catch (err: any) {
      onNotify(err?.message || "Impossible d'ajouter la start-up.", "error");
    }
  }

  async function toggleStartup(st: CorisStartup) {
    try {
      await corisRequest(`/admin/startups/${st.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !st.is_active }),
      });
      onNotify("Statut start-up mis à jour.", "success");
      loadOverview();
      onRefreshPublic();
    } catch (err: any) {
      onNotify(err?.message || "Erreur.", "error");
    }
  }

  async function moderateOffer(offerId: string, status: string) {
    try {
      await corisRequest(`/admin/offers/${offerId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      onNotify("Offre modérée.", "success");
      loadOverview();
      onRefreshPublic();
    } catch (err: any) {
      onNotify(err?.message || "Erreur.", "error");
    }
  }

  async function updateTransactionAdmin(txId: string, patch: Record<string, unknown>) {
    try {
      await corisRequest(`/admin/transactions/${txId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      onNotify("Transaction mise à jour.", "success");
      loadOverview();
    } catch (err: any) {
      onNotify(err?.message || "Erreur.", "error");
    }
  }

  async function addIntermediary(e: FormEvent) {
    e.preventDefault();
    try {
      await corisRequest("/admin/intermediaries", {
        method: "POST",
        body: JSON.stringify({
          full_name: intName,
          email: intEmail,
          country: intCountry,
          specialty: intSpecialty,
          max_recommended_amount: Number(intMaxAmount),
          kyc_verified: intKycVerified,
        }),
      });
      setIntName("");
      setIntEmail("");
      onNotify("Intermédiaire enregistré.", "success");
      loadOverview();
      onRefreshPublic();
    } catch (err: any) {
      onNotify(err?.message || "Erreur.", "error");
    }
  }

  async function updateIntermediary(id: string, patch: Record<string, unknown>) {
    try {
      await corisRequest(`/admin/intermediaries/${id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      onNotify("Intermédiaire mis à jour.", "success");
      loadOverview();
      onRefreshPublic();
    } catch (err: any) {
      onNotify(err?.message || "Erreur.", "error");
    }
  }

  async function resolveDispute(id: string, status: string) {
    try {
      await corisRequest(`/admin/disputes/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          admin_resolution: resolutionMap[id] || "Traité par l'administration.",
        }),
      });
      onNotify("Dossier mis à jour.", "success");
      loadOverview();
    } catch (err: any) {
      onNotify(err?.message || "Erreur.", "error");
    }
  }

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    try {
      await corisRequest("/admin/settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      onNotify("Paramètres enregistrés et journalisés.", "success");
      loadOverview();
      onRefreshPublic();
    } catch (err: any) {
      onNotify(err?.message || "Erreur.", "error");
    }
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof Users }> = [
    { id: "members", label: "Membres", icon: Users },
    { id: "startups", label: "Start-up", icon: Building2 },
    { id: "offers", label: "Offres", icon: Briefcase },
    { id: "transactions", label: "Transactions", icon: ArrowLeftRight },
    { id: "intermediaries", label: "Intermédiaires", icon: Shield },
    { id: "kyc", label: "Vérifications", icon: UserCheck },
    { id: "reports", label: "Signalements", icon: Flag },
    { id: "disputes", label: "Litiges", icon: AlertTriangle },
    { id: "security", label: "Sécurité", icon: Lock },
    { id: "commissions", label: "Commissions", icon: Percent },
    { id: "audit", label: "Journal d'audit", icon: FileText },
  ];

  const pendingKyc = members.filter((m) => m.kyc_status === "pending");
  const reportsList = disputes.filter((d) => d.kind === "report");
  const disputesList = disputes.filter((d) => d.kind === "dispute");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
            Console de gouvernance · Accès protégé serveur
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">
            Administration CORIS REACTOR
          </h1>
        </div>
        <button
          type="button"
          onClick={onBackToPublic}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0B132B] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#D4AF37] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Retourner au site public
        </button>
      </div>

      {/* Onglets d'administration */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800/80 bg-[#0B132B] p-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                active
                  ? "bg-[#D4AF37] text-[#070D1D]"
                  : "text-slate-300 hover:bg-slate-800/70"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-800 bg-[#0B132B] p-10 text-center text-xs text-slate-400">
          Chargement des données d&apos;administration...
        </div>
      ) : (
        <>
          {/* 1. MEMBRES */}
          {tab === "members" && (
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0B132B]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-[#070D1D] text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Membre</th>
                    <th className="px-4 py-3">Pays</th>
                    <th className="px-4 py-3">Rôle</th>
                    <th className="px-4 py-3">KYC</th>
                    <th className="px-4 py-3">Réputation</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3">
                        <p className="font-bold text-white">{m.full_name}</p>
                        <p className="text-slate-400">{m.email}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-300">{m.country}</td>
                      <td className="px-4 py-3 font-semibold text-[#D4AF37]">{m.role}</td>
                      <td className="px-4 py-3 text-slate-300">{m.kyc_status}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-200">
                        {m.reputation.score}/100 ({m.reputation.verified_tx_count} tx)
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateMember(m.id, { is_suspended: !m.is_suspended })
                            }
                            className="rounded border border-slate-700 px-2 py-1 text-[11px] hover:border-red-400 cursor-pointer"
                          >
                            {m.is_suspended ? "Réactiver" : "Suspendre"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateMember(m.id, {
                                suspicious_flags: (m.suspicious_flags || 0) + 1,
                              })
                            }
                            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-amber-300 hover:border-amber-400 cursor-pointer"
                          >
                            Signaler activité
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 2. START-UP */}
          {tab === "startups" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-3">
                {startups.map((st) => (
                  <div
                    key={st.id}
                    className="rounded-xl border border-slate-800 bg-[#0B132B] p-4"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-white">{st.name}</h3>
                        <p className="text-xs text-[#D4AF37]">{st.credit_type}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleStartup(st)}
                        className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
                      >
                        {st.is_active ? "Active (Désactiver)" : "Inactive (Activer)"}
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-slate-300">{st.transfer_conditions}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Règles : {st.transferability_rules}
                    </p>
                  </div>
                ))}
              </div>

              <form
                onSubmit={createStartup}
                className="space-y-3 rounded-xl border border-slate-800 bg-[#0B132B] p-5"
              >
                <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                  <PlusCircle className="h-4 w-4 text-[#D4AF37]" />
                  Ajouter une nouvelle start-up
                </h2>
                <input
                  type="text"
                  required
                  value={stName}
                  onChange={(e) => setStName(e.target.value)}
                  placeholder="Nom de la start-up"
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={stCreditType}
                  onChange={(e) => setStCreditType(e.target.value)}
                  placeholder="Type de crédit interne (ex: Crédit interne Alpha)"
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={stIdentifierLabel}
                  onChange={(e) => setStIdentifierLabel(e.target.value)}
                  placeholder="Libellé compte destinataire (ex: Email du compte Alpha)"
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
                />
                <textarea
                  rows={2}
                  required
                  value={stConditions}
                  onChange={(e) => setStConditions(e.target.value)}
                  placeholder="Conditions officielles de transfert interne"
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
                />
                <textarea
                  rows={2}
                  required
                  value={stRules}
                  onChange={(e) => setStRules(e.target.value)}
                  placeholder="Règles de transférabilité (ex: recharges externes exclues)"
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#070D1D] cursor-pointer"
                >
                  Enregistrer la start-up
                </button>
              </form>
            </div>
          )}

          {/* 3. OFFRES */}
          {tab === "offers" && (
            <div className="space-y-3">
              {offers.length === 0 ? (
                <p className="text-xs text-slate-400">Aucune offre enregistrée.</p>
              ) : (
                offers.map((o) => (
                  <div
                    key={o.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0B132B] p-4 text-xs"
                  >
                    <div>
                      <p className="font-bold text-white">
                        {o.available_amount} $ {o.source_startup?.name} → {o.desired_amount}{" "}
                        {o.sought_asset_type === "STARTUP"
                          ? o.sought_startup?.name
                          : o.sought_asset_type}
                      </p>
                      <p className="text-slate-400">
                        Par {o.creator?.full_name} · Statut : {o.status}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => moderateOffer(o.id, "active")}
                        className="rounded border border-emerald-500/40 px-2.5 py-1 text-emerald-300 cursor-pointer"
                      >
                        Activer
                      </button>
                      <button
                        type="button"
                        onClick={() => moderateOffer(o.id, "flagged")}
                        className="rounded border border-red-500/40 px-2.5 py-1 text-red-300 cursor-pointer"
                      >
                        Signaler / Masquer
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 4. TRANSACTIONS */}
          {tab === "transactions" && (
            <div className="space-y-3">
              {transactions.length === 0 ? (
                <p className="text-xs text-slate-400">Aucune transaction enregistrée.</p>
              ) : (
                transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="rounded-xl border border-slate-800 bg-[#0B132B] p-4 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-white">
                          {tx.source_amount} $ {tx.source_startup_name} ↔ {tx.target_amount}{" "}
                          {tx.target_asset}
                        </p>
                        <p className="text-slate-400">
                          Cédant : {tx.seller_profile?.full_name} · Contrepartie :{" "}
                          {tx.buyer_profile?.full_name}
                        </p>
                        {tx.transaction_mode === "escrow" && (
                          <p className="text-amber-300">
                            Séquestre externe · {tx.escrow_status} · Dépositaire : {tx.escrow_custodian_id ? "Affecté" : "À désigner"}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {tx.transaction_mode === "escrow" ? (
                          <select
                            value={tx.escrow_custodian_id || ""}
                            onChange={(e) =>
                              updateTransactionAdmin(tx.id, {
                                escrow_custodian_id: e.target.value,
                              })
                            }
                            className="rounded border border-amber-500/40 bg-[#070D1D] px-2 py-1 text-xs text-amber-200"
                          >
                            <option value="">Choisir un dépositaire habilité</option>
                            {intermediaries
                              .filter((i) =>
                                i.status === "active" &&
                                i.kyc_verified &&
                                i.custody_authorized &&
                                i.country === tx.seller_profile?.country &&
                                i.country === tx.buyer_profile?.country &&
                                (!i.custody_authorization_valid_until || i.custody_authorization_valid_until >= new Date().toISOString().slice(0, 10))
                              )
                              .map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.full_name} · {i.country}
                                </option>
                              ))}
                          </select>
                        ) : (
                          <select
                            value={tx.intermediary_id || ""}
                            onChange={(e) =>
                              updateTransactionAdmin(tx.id, {
                                intermediary_id: e.target.value || null,
                              })
                            }
                            className="rounded border border-slate-700 bg-[#070D1D] px-2 py-1 text-xs text-white"
                          >
                            <option value="">Aucun intermédiaire</option>
                            {intermediaries
                              .filter((i) => i.status === "active")
                              .map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.full_name}
                                </option>
                              ))}
                          </select>
                        )}

                        <select
                          value={tx.status}
                          onChange={(e) =>
                            updateTransactionAdmin(tx.id, { status: e.target.value })
                          }
                          className="rounded border border-slate-700 bg-[#070D1D] px-2 py-1 text-xs text-[#D4AF37]"
                        >
                          {TRANSACTION_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 5. INTERMÉDIAIRES */}
          {tab === "intermediaries" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-3">
                {intermediaries.length === 0 ? (
                  <p className="text-xs text-slate-400">Aucun intermédiaire enregistré.</p>
                ) : (
                  intermediaries.map((i) => (
                    <div
                      key={i.id}
                      className="rounded-xl border border-slate-800 bg-[#0B132B] p-4 text-xs space-y-2"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-bold text-white">{i.full_name}</p>
                          <p className="text-slate-400">
                            {i.email} · {i.country}
                          </p>
                          <p className="text-[#D4AF37]">
                            Statut : {i.status} · KYC :{" "}
                            {i.kyc_verified ? "Vérifié" : "En attente"} · Interventions :{" "}
                            {i.completed_interventions}
                          </p>
                          <p className={i.custody_authorized ? "text-emerald-300" : "text-amber-300"}>
                            Habilitation de conservation : {i.custody_authorized ? "Validée par l'administration" : "Non validée — aucune conservation autorisée"}
                          </p>
                          {i.custody_authorized && (
                            <p className="text-slate-400">
                              Autorité : {i.custody_authorization_issuer} · Pays : {i.custody_authorization_country}
                              {i.custody_authorization_valid_until ? ` · Valable jusqu'au ${i.custody_authorization_valid_until}` : " · Sans échéance enregistrée"}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateIntermediary(i.id, {
                                kyc_verified: !i.kyc_verified,
                                status: !i.kyc_verified ? "active" : "pending",
                              })
                            }
                            className="rounded border border-emerald-500/40 px-2 py-1 text-emerald-300 cursor-pointer"
                          >
                            {i.kyc_verified ? "Retirer KYC" : "Valider identité"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateIntermediary(i.id, {
                                status: i.status === "suspended" ? "active" : "suspended",
                              })
                            }
                            className="rounded border border-red-500/40 px-2 py-1 text-red-300 cursor-pointer"
                          >
                            {i.status === "suspended" ? "Réactiver" : "Suspendre"}
                          </button>
                        </div>
                      </div>
                      {!i.custody_authorized ? (
                        <details className="rounded-lg border border-amber-500/30 bg-[#070D1D] p-3">
                          <summary className="cursor-pointer font-semibold text-amber-200">
                            Vérifier et valider l'habilitation légale
                          </summary>
                          <form
                            className="mt-3 grid gap-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              const data = new FormData(e.currentTarget);
                              updateIntermediary(i.id, {
                                custody_authorized: true,
                                custody_authorization_country: String(data.get("auth_country") || ""),
                                custody_authorization_issuer: String(data.get("auth_issuer") || ""),
                                custody_authorization_reference: String(data.get("auth_reference") || ""),
                                custody_authorization_valid_until: String(data.get("auth_expiry") || "") || null,
                              });
                            }}
                          >
                            <input name="auth_country" required defaultValue={i.country} placeholder="Pays de l'habilitation" className="rounded border border-slate-700 bg-[#0B132B] px-2 py-2 text-white" />
                            <input name="auth_issuer" required placeholder="Autorité ou organisme émetteur" className="rounded border border-slate-700 bg-[#0B132B] px-2 py-2 text-white" />
                            <input name="auth_reference" required placeholder="Référence du justificatif contrôlé" className="rounded border border-slate-700 bg-[#0B132B] px-2 py-2 text-white" />
                            <label className="text-slate-400">Date d'expiration (laisser vide si sans échéance)
                              <input name="auth_expiry" type="date" className="mt-1 block w-full rounded border border-slate-700 bg-[#0B132B] px-2 py-2 text-white" />
                            </label>
                            <p className="text-[11px] text-amber-300">
                              Valider uniquement après contrôle réel du document et du droit de conserver des fonds dans ce pays.
                            </p>
                            <button type="submit" className="rounded bg-[#D4AF37] px-3 py-2 font-bold text-[#070D1D]">
                              Confirmer l'habilitation contrôlée
                            </button>
                          </form>
                        </details>
                      ) : (
                        <button
                          type="button"
                          onClick={() => updateIntermediary(i.id, { custody_authorized: false })}
                          className="rounded border border-red-500/40 px-2 py-1 text-red-300"
                        >
                          Retirer l'habilitation
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={addIntermediary}
                className="space-y-3 rounded-xl border border-slate-800 bg-[#0B132B] p-5"
              >
                <h2 className="text-sm font-bold text-white">
                  Ajouter un intermédiaire reconnu
                </h2>
                <input
                  type="text"
                  required
                  value={intName}
                  onChange={(e) => setIntName(e.target.value)}
                  placeholder="Nom complet"
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
                />
                <input
                  type="email"
                  required
                  value={intEmail}
                  onChange={(e) => setIntEmail(e.target.value)}
                  placeholder="Email du compte membre"
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
                />
                <select
                  value={intCountry}
                  onChange={(e) => setIntCountry(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
                >
                  {FRANCOPHONE_AFRICA_COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={intSpecialty}
                  onChange={(e) => setIntSpecialty(e.target.value)}
                  placeholder="Spécialité"
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  value={intMaxAmount}
                  onChange={(e) => setIntMaxAmount(e.target.value)}
                  placeholder="Plafond recommandé ($)"
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
                />
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={intKycVerified}
                    onChange={(e) => setIntKycVerified(e.target.checked)}
                    className="accent-[#D4AF37]"
                  />
                  Identité déjà vérifiée (activer immédiatement)
                </label>
                <button
                  type="submit"
                  className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#070D1D] cursor-pointer"
                >
                  Ajouter l&apos;intermédiaire
                </button>
              </form>
            </div>
          )}

          {/* 6. VÉRIFICATIONS KYC */}
          {tab === "kyc" && (
            <div className="space-y-3">
              {pendingKyc.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Aucune demande KYC en attente.
                </p>
              ) : (
                pendingKyc.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0B132B] p-4 text-xs"
                  >
                    <div>
                      <p className="font-bold text-white">
                        {m.full_name} ({m.email})
                      </p>
                      <p className="text-[#D4AF37]">
                        Document soumis : {m.kyc_document_ref || "Non précisé"}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => updateMember(m.id, { kyc_status: "verified" })}
                        className="inline-flex items-center gap-1 rounded bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Valider KYC
                      </button>
                      <button
                        type="button"
                        onClick={() => updateMember(m.id, { kyc_status: "rejected" })}
                        className="inline-flex items-center gap-1 rounded border border-red-500/40 px-3 py-1.5 text-red-300 cursor-pointer"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Rejeter
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 7 & 8. SIGNALEMENTS & LITIGES */}
          {(tab === "reports" || tab === "disputes") && (
            <div className="space-y-3">
              {(tab === "reports" ? reportsList : disputesList).length === 0 ? (
                <p className="text-xs text-slate-400">Aucun dossier dans cette catégorie.</p>
              ) : (
                (tab === "reports" ? reportsList : disputesList).map((d) => (
                  <div
                    key={d.id}
                    className="rounded-xl border border-slate-800 bg-[#0B132B] p-4 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#D4AF37]">
                        {d.reason} · Statut : {d.status}
                      </span>
                      <span className="text-slate-500">
                        Par {d.reporter_name || d.reporter_id}
                      </span>
                    </div>
                    <p className="text-slate-300">{d.details}</p>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <input
                        type="text"
                        value={resolutionMap[d.id] || ""}
                        onChange={(e) =>
                          setResolutionMap({ ...resolutionMap, [d.id]: e.target.value })
                        }
                        placeholder="Décision / Note de résolution..."
                        className="flex-1 rounded border border-slate-700 bg-[#070D1D] px-3 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => resolveDispute(d.id, "resolved")}
                        className="rounded bg-[#D4AF37] px-3 py-1.5 font-bold text-[#070D1D] cursor-pointer"
                      >
                        Marquer résolu
                      </button>
                      <button
                        type="button"
                        onClick={() => resolveDispute(d.id, "dismissed")}
                        className="rounded border border-slate-700 px-3 py-1.5 text-slate-300 cursor-pointer"
                      >
                        Classer sans suite
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 9. PARAMÈTRES DE SÉCURITÉ */}
          {tab === "security" && (
            <form
              onSubmit={saveSettings}
              className="max-w-xl space-y-4 rounded-xl border border-slate-800 bg-[#0B132B] p-6 text-xs"
            >
              <h2 className="text-sm font-bold text-white">
                Recommandations de sécurité & accompagnement
              </h2>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Ces seuils servent uniquement à afficher une recommandation. Aucun représentant n'est affecté automatiquement : les membres choisissent librement de demander un accompagnement. Le représentant ne reçoit ni ne conserve les fonds.
              </p>
              <div>
                <label className="mb-1 block text-slate-300">
                  Montant à partir duquel CORIS recommande un représentant ($)
                </label>
                <input
                  type="number"
                  value={settings.intermediary_amount_threshold}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      intermediary_amount_threshold: Number(e.target.value),
                    })
                  }
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">
                  Nombre d'échanges vérifiés recommandé avant de considérer un profil comme expérimenté
                </label>
                <input
                  type="number"
                  value={settings.intermediary_min_tx_threshold}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      intermediary_min_tx_threshold: Number(e.target.value),
                    })
                  }
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">
                  Plafond maximal par offre pour membre non vérifié KYC ($)
                </label>
                <input
                  type="number"
                  value={settings.max_unverified_amount}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      max_unverified_amount: Number(e.target.value),
                    })
                  }
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#D4AF37] px-4 py-2 font-bold text-[#070D1D] cursor-pointer"
              >
                Enregistrer les paramètres de sécurité
              </button>
            </form>
          )}

          {/* 10. PARAMÈTRES DES COMMISSIONS */}
          {tab === "commissions" && (
            <form
              onSubmit={saveSettings}
              className="max-w-xl space-y-4 rounded-xl border border-slate-800 bg-[#0B132B] p-6 text-xs"
            >
              <h2 className="text-sm font-bold text-white">
                Modèle économique & configuration des commissions
              </h2>
              <p className="text-slate-400 leading-relaxed">
                Au lancement de CORIS REACTOR, l&apos;inscription, la publication d&apos;offres,
                la mise en relation et les échanges sont gratuits (0% de commission).
                Activez ce module ultérieurement si souhaité.
              </p>
              <label className="flex items-center gap-2.5 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.commissions_enabled}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      commissions_enabled: e.target.checked,
                    })
                  }
                  className="accent-[#D4AF37]"
                />
                Activer la commission CORIS sur les nouvelles transactions
              </label>
              <div>
                <label className="mb-1 block text-slate-300">
                  Taux de commission (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="20"
                  step="0.1"
                  value={settings.commission_rate_percent}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      commission_rate_percent: Number(e.target.value),
                    })
                  }
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#D4AF37] px-4 py-2 font-bold text-[#070D1D] cursor-pointer"
              >
                Enregistrer la configuration tarifaire
              </button>
            </form>
          )}

          {/* 11. JOURNAL D'AUDIT */}
          {tab === "audit" && (
            <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0B132B] p-4">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-400">Aucune entrée d&apos;audit.</p>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 pb-2 text-[11px]"
                  >
                    <div>
                      <span className="font-mono-num font-bold text-[#D4AF37]">
                        {log.action}
                      </span>{" "}
                      <span className="text-slate-300">
                        par {log.actor_email || "Système"} sur {log.target_table} (
                        {log.target_id.slice(0, 14)})
                      </span>
                    </div>
                    <span className="text-slate-500">
                      {new Date(log.created_at).toLocaleString("fr-FR")}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
