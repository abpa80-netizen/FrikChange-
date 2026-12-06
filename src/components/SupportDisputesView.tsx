import { useState, type FormEvent } from "react";
import { LifeBuoy, AlertTriangle, ShieldAlert } from "lucide-react";
import { corisRequest } from "../lib/api";
import type { CorisDispute, CorisProfile, CorisTransaction } from "../types/coris";

interface SupportDisputesViewProps {
  user: CorisProfile | null;
  disputes: CorisDispute[];
  transactions: CorisTransaction[];
  initialTxId?: string;
  onRequireAuth: () => void;
  onRefresh: () => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}

export default function SupportDisputesView({
  user,
  disputes,
  transactions,
  initialTxId,
  onRequireAuth,
  onRefresh,
  onNotify,
}: SupportDisputesViewProps) {
  const [kind, setKind] = useState<"dispute" | "report">("dispute");
  const [transactionId, setTransactionId] = useState(initialTxId || "");
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    try {
      const tx = transactions.find((t) => t.id === transactionId);
      const targetUserId = tx
        ? tx.seller_id === user.id
          ? tx.buyer_id
          : tx.seller_id
        : null;

      await corisRequest("/disputes", {
        method: "POST",
        body: JSON.stringify({
          transaction_id: transactionId || null,
          target_user_id: targetUserId,
          kind,
          reason,
          details,
        }),
      });
      setReason("");
      setDetails("");
      onNotify("Dossier enregistré et transmis à l'équipe de modération.", "success");
      onRefresh();
    } catch (err: any) {
      onNotify(err?.message || "Envoi impossible.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
          Assistance, signalements & médiation
        </p>
        <h1 className="mt-1 text-2xl font-bold text-white">
          Assistance et litiges
        </h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Formulaire de soumission */}
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-800/80 bg-[#0B132B] p-6"
        >
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <LifeBuoy className="h-4 w-4 text-[#D4AF37]" />
            Ouvrir un litige ou signaler un comportement
          </h2>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setKind("dispute")}
              className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                kind === "dispute"
                  ? "border-[#D4AF37] bg-[#111C3A] text-[#D4AF37]"
                  : "border-slate-800 bg-[#070D1D] text-slate-400"
              }`}
            >
              Litige sur transaction
            </button>
            <button
              type="button"
              onClick={() => setKind("report")}
              className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                kind === "report"
                  ? "border-[#D4AF37] bg-[#111C3A] text-[#D4AF37]"
                  : "border-slate-800 bg-[#070D1D] text-slate-400"
              }`}
            >
              Signalement / Fraude
            </button>
          </div>

          {transactions.length > 0 && (
            <div>
              <label className="mb-1 block text-xs text-slate-300">
                Transaction concernée (optionnel)
              </label>
              <select
                value={transactionId}
                onChange={(e) => setTransactionId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white"
              >
                <option value="">Aucune transaction sélectionnée</option>
                {transactions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.source_amount} $ {t.source_startup_name} ↔ {t.target_amount}{" "}
                    {t.target_asset} ({t.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs text-slate-300">Motif principal</label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex: Transfert déclaré non reçu après délai convenu"
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">
              Description factuelle & références (TXID, email start-up...)
            </label>
            <textarea
              rows={4}
              required
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Décrivez chronologiquement les faits..."
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-xs font-bold text-[#070D1D] hover:bg-[#E5C158] cursor-pointer"
          >
            <AlertTriangle className="h-4 w-4" />
            {user ? "Transmettre le dossier" : "Se connecter pour soumettre"}
          </button>
        </form>

        {/* Rappel sécurité + Historique */}
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-6 space-y-3 text-xs text-slate-300">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <ShieldAlert className="h-4 w-4 text-[#D4AF37]" />
              Rappels essentiels anti-fraude
            </h2>
            <p>
              1. <strong>Ne validez jamais</strong> une réception sur la seule base
              d&apos;une capture d&apos;écran : vérifiez votre compte Reactor / MLC,
              l&apos;explorateur blockchain (TXID) ou votre solde bancaire réel.
            </p>
            <p>
              2. <strong>Aucun séquestre :</strong> CORIS REACTOR met en relation,
              enregistre les engagements mutuels et arbitre la réputation, sans jamais
              encaisser de fonds.
            </p>
            <p>
              3. <strong>Recharges externes :</strong> une recharge USDT/USDC sur une
              start-up n&apos;est jamais automatiquement considérée comme crédit interne
              transférable.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-6">
            <h3 className="text-sm font-bold text-white">Vos dossiers ouverts</h3>
            {disputes.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Aucun litige ni signalement enregistré.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {disputes.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-slate-800 bg-[#070D1D] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#D4AF37]">
                        {d.kind === "report" ? "Signalement" : "Litige"} · {d.status}
                      </span>
                      <span className="text-slate-500">
                        {new Date(d.created_at).toLocaleDateString("fr-FR")}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-white">{d.reason}</p>
                    <p className="mt-1 text-slate-400">{d.details}</p>
                    {d.admin_resolution && (
                      <p className="mt-2 rounded bg-slate-900 p-2 text-emerald-300">
                        Décision administration : {d.admin_resolution}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
