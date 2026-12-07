import { useState, type FormEvent } from "react";
import { Search, ShieldCheck, ArrowRight, Lock, X } from "lucide-react";
import { corisRequest } from "../lib/api";
import {
  FRANCOPHONE_AFRICA_COUNTRIES,
  type CorisOffer,
  type CorisProfile,
  type CorisStartup,
} from "../types/coris";

interface MarketplaceViewProps {
  offers: CorisOffer[];
  startups: CorisStartup[];
  user: CorisProfile | null;
  onRequireAuth: () => void;
  onTransactionCreated: () => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}

export default function MarketplaceView({
  offers,
  startups,
  user,
  onRequireAuth,
  onTransactionCreated,
  onNotify,
}: MarketplaceViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [startupFilter, setStartupFilter] = useState<string>("");
  const [soughtFilter, setSoughtFilter] = useState<string>("");
  const [countryFilter, setCountryFilter] = useState<string>("");

  const [selectedOffer, setSelectedOffer] = useState<CorisOffer | null>(null);
  const [receivingTarget, setReceivingTarget] = useState("");
  const [receivingNote, setReceivingNote] = useState("");
  const [requestIntermediary, setRequestIntermediary] = useState(false);
  const [transactionMode, setTransactionMode] = useState<"direct" | "escrow">("direct");
  const [submitting, setSubmitting] = useState(false);

  const filtered = offers.filter((o) => {
    if (categoryFilter && o.exchange_category !== categoryFilter) return false;
    if (startupFilter && o.source_startup_id !== startupFilter) return false;
    if (soughtFilter && o.sought_asset_type !== soughtFilter) return false;
    if (countryFilter && o.country !== countryFilter) return false;
    return true;
  });

  async function handleAcceptOffer(e: FormEvent) {
    e.preventDefault();
    if (!selectedOffer) return;
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    try {
      await corisRequest("/transactions", {
        method: "POST",
        body: JSON.stringify({
          offer_id: selectedOffer.id,
          buyer_receiving_target: receivingTarget,
          buyer_receiving_note: receivingNote,
          request_intermediary: requestIntermediary,
          transaction_mode: transactionMode,
        }),
      });
      setSelectedOffer(null);
      setReceivingTarget("");
      setReceivingNote("");
      setRequestIntermediary(false);
      setTransactionMode("direct");
      onNotify(
        "Demande d'échange créée. La transaction attend la confirmation mutuelle des conditions.",
        "success"
      );
      onTransactionCreated();
    } catch (err: any) {
      onNotify(err?.message || "Erreur lors de l'acceptation de l'offre.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
          Marketplace P2P · Crédits internes vérifiés
        </p>
        <h1 className="mt-1 text-2xl font-bold text-white">
          Offres d&apos;échange disponibles
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Les emails des comptes start-up et coordonnées de paiement restent strictement masqués
          jusqu&apos;à l&apos;acceptation et la confirmation mutuelle de l&apos;accord.
        </p>
      </div>

      {/* Barre de filtres */}
      <div className="grid gap-3 rounded-xl border border-slate-800/80 bg-[#0B132B] p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-400">
            Catégorie d&apos;échange
          </label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="">Toutes les catégories</option>
            <option value="internal_to_internal">Crédit interne ↔ Crédit interne</option>
            <option value="internal_to_external">Crédit interne ↔ Liquidité externe</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-400">
            Start-up proposée
          </label>
          <select
            value={startupFilter}
            onChange={(e) => setStartupFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="">Toutes les start-up</option>
            {startups.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-400">
            Actif recherché
          </label>
          <select
            value={soughtFilter}
            onChange={(e) => setSoughtFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="">Tous les actifs</option>
            <option value="STARTUP">Autre Start-up (interne)</option>
            <option value="USDT">USDT</option>
            <option value="USDC">USDC</option>
            <option value="FIAT">Monnaie fiat</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-400">
            Pays
          </label>
          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="">Tous les pays</option>
            {FRANCOPHONE_AFRICA_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Liste des offres */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0B132B] p-12 text-center">
          <Search className="mx-auto h-8 w-8 text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-slate-300">
            Aucune offre ne correspond aux critères sélectionnés.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Modifiez vos filtres ou publiez votre propre offre d&apos;échange de crédits internes.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((offer) => {
            const soughtLabel =
              offer.sought_asset_type === "STARTUP"
                ? offer.sought_startup?.name || "Start-up"
                : offer.sought_asset_type === "FIAT"
                ? offer.sought_fiat_currency || "Fiat"
                : offer.sought_asset_type;

            const rep = offer.creator?.reputation;

            return (
              <article
                key={offer.id}
                className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0B132B] p-5 transition hover:border-[#D4AF37]/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 border-b border-slate-800/80 pb-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                        {offer.exchange_category === "internal_to_internal"
                          ? "Crédit interne ↔ Crédit interne"
                          : "Crédit interne ↔ Liquidité externe"}
                      </p>
                      <h2 className="mt-1 text-base font-bold text-white">
                        {offer.source_startup?.name} → {soughtLabel}
                      </h2>
                    </div>
                    <div className="text-right text-xs text-slate-400">
                      <span className="block font-semibold text-slate-200">
                        {offer.country}
                      </span>
                      <span className="text-[11px]">
                        {new Date(offer.created_at).toLocaleDateString("fr-FR")}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-800 bg-[#070D1D] p-3">
                    <div>
                      <p className="text-[11px] text-slate-400">Disponible (interne)</p>
                      <p className="font-mono-num mt-0.5 text-lg font-bold text-white">
                        {offer.available_amount} $ {offer.source_startup?.name}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Recherché</p>
                      <p className="font-mono-num mt-0.5 text-lg font-bold text-[#D4AF37]">
                        {offer.desired_amount} {soughtLabel}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs text-slate-300">
                    <p>
                      <span className="text-slate-400">Taux :</span>{" "}
                      <span className="font-mono-num text-slate-200">{offer.exchange_rate}</span>
                    </p>
                    {offer.terms && (
                      <p className="line-clamp-2 text-slate-400">
                        <span className="text-slate-300">Conditions :</span> {offer.terms}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
                  <div className="text-xs">
                    <p className="font-semibold text-slate-200">
                      {offer.creator?.full_name || "Membre"}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {rep?.tier || "Nouveau membre"} · Score {rep?.score ?? 40}/100 ·{" "}
                      {rep?.verified_tx_count ?? 0} tx
                    </p>
                  </div>

                  {offer.is_mine ? (
                    <span className="text-xs font-semibold text-slate-400">
                      Votre offre
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (!user) {
                          onRequireAuth();
                          return;
                        }
                        setSelectedOffer(offer);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#070D1D] hover:bg-[#E5C158] cursor-pointer"
                    >
                      Accepter l&apos;offre
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modale d'acceptation sécurisée */}
      {selectedOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-[#0B132B] p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  Ouverture d&apos;échange P2P
                </p>
                <h2 className="mt-1 text-lg font-bold text-white">
                  Accepter : {selectedOffer.available_amount} $ {selectedOffer.source_startup?.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOffer(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 rounded-lg border border-slate-800 bg-[#070D1D] p-3.5 text-xs text-slate-300 space-y-1.5">
              <p className="flex items-center gap-2 font-semibold text-white">
                <Lock className="h-3.5 w-3.5 text-[#D4AF37]" />
                Confidentialité & étape suivante
              </p>
              <p>
                Les coordonnées confidentielles du vendeur seront révélées uniquement après
                confirmation mutuelle de l&apos;accord. CORIS REACTOR ne détient aucun fonds.
              </p>
            </div>

            <form onSubmit={handleAcceptOffer} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200">
                  Votre {selectedOffer.source_startup?.recipient_identifier_label || "email de compte start-up"} (pour recevoir les {selectedOffer.available_amount} $ {selectedOffer.source_startup?.name})
                </label>
                <input
                  type="text"
                  required
                  value={receivingTarget}
                  onChange={(e) => setReceivingTarget(e.target.value)}
                  placeholder={`Ex: mon.compte@${selectedOffer.source_startup?.slug || "startup"}.com`}
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Note de réception ou précision (optionnel, jamais de mot de passe)
                </label>
                <textarea
                  rows={2}
                  value={receivingNote}
                  onChange={(e) => setReceivingNote(e.target.value)}
                  placeholder="Précisez votre disponibilité ou canal de transfert..."
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="space-y-2 rounded-lg border border-[#D4AF37]/30 bg-[#070D1D] p-3">
                <p className="text-xs font-semibold text-white">Mode de transaction</p>
                <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-200">
                  <input
                    type="radio"
                    name="transactionMode"
                    value="direct"
                    checked={transactionMode === "direct"}
                    onChange={() => setTransactionMode("direct")}
                    className="mt-0.5 accent-[#D4AF37]"
                  />
                  <span>
                    <strong className="text-white">P2P direct — mode standard</strong>
                    <span className="mt-1 block text-slate-400">
                      Les deux membres transfèrent directement entre eux, hors de CORIS.
                    </span>
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-200">
                  <input
                    type="radio"
                    name="transactionMode"
                    value="escrow"
                    checked={transactionMode === "escrow"}
                    onChange={() => setTransactionMode("escrow")}
                    className="mt-0.5 accent-[#D4AF37]"
                  />
                  <span>
                    <strong className="text-white">P2P avec séquestre externe — facultatif</strong>
                    <span className="mt-1 block text-slate-400">
                      Pour les montants importants. Le vendeur devra accepter. Le séquestre ne pourra être confié qu'à un représentant dont l'habilitation légale aura été contrôlée et validée. Les fonds seront conservés hors de CORIS.
                    </span>
                  </span>
                </label>
                {transactionMode === "escrow" && (
                  <p className="rounded-md border border-amber-500/30 bg-amber-950/20 p-2 text-[11px] text-amber-200">
                    Si aucun dépositaire légalement habilité n'est disponible dans le pays des deux membres, le transfert avec séquestre restera bloqué. Vous pourrez choisir le P2P direct à la place.
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-slate-700 bg-[#070D1D] p-3">
                <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={requestIntermediary}
                    onChange={(e) => setRequestIntermediary(e.target.checked)}
                    className="mt-0.5 accent-[#D4AF37]"
                  />
                  <span>
                    <strong className="text-white">Demander l'accompagnement d'un représentant CORIS (facultatif)</strong>
                    <span className="mt-1 block text-slate-400">
                      Recommandé pour les montants importants ou les profils récents. Le représentant facilite les échanges et les litiges, mais ne reçoit et ne conserve jamais les fonds. Sa disponibilité doit être confirmée.
                    </span>
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedOffer(null)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#070D1D] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {submitting ? "Création..." : "Soumettre la demande d'échange"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
