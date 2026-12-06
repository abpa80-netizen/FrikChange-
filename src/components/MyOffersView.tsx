import { PauseCircle, PlayCircle, XCircle, PlusCircle } from "lucide-react";
import { corisRequest } from "../lib/api";
import type { CorisOffer } from "../types/coris";

interface MyOffersViewProps {
  offers: CorisOffer[];
  onRefresh: () => void;
  onPublishClick: () => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}

export default function MyOffersView({
  offers,
  onRefresh,
  onPublishClick,
  onNotify,
}: MyOffersViewProps) {
  async function updateOfferStatus(
    offerId: string,
    status: "active" | "paused" | "closed"
  ) {
    try {
      await corisRequest(`/offers/${offerId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      onNotify("Statut de l'offre mis à jour.", "success");
      onRefresh();
    } catch (err: any) {
      onNotify(err?.message || "Mise à jour impossible.", "error");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
            Gestion personnelle
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">Mes offres</h1>
        </div>
        <button
          type="button"
          onClick={onPublishClick}
          className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#070D1D] hover:bg-[#E5C158] cursor-pointer"
        >
          <PlusCircle className="h-4 w-4" />
          Nouvelle offre
        </button>
      </div>

      {offers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0B132B] p-10 text-center">
          <p className="text-sm font-medium text-slate-300">
            Vous n&apos;avez publié aucune offre pour le moment.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {offers.map((offer) => {
            const targetLabel =
              offer.sought_asset_type === "STARTUP"
                ? offer.sought_startup?.name
                : offer.sought_asset_type === "FIAT"
                ? offer.sought_fiat_currency
                : offer.sought_asset_type;

            return (
              <div
                key={offer.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800/80 bg-[#0B132B] p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="text-xs font-semibold text-[#D4AF37]">
                    Statut : {offer.status.toUpperCase()} · {offer.country}
                  </p>
                  <h2 className="mt-1 text-base font-bold text-white">
                    <span className="font-mono-num">{offer.available_amount} $</span>{" "}
                    {offer.source_startup?.name} →{" "}
                    <span className="font-mono-num">{offer.desired_amount}</span>{" "}
                    {targetLabel}
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Taux : {offer.exchange_rate} · Publiée le{" "}
                    {new Date(offer.created_at).toLocaleDateString("fr-FR")}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {offer.status === "active" && (
                    <button
                      type="button"
                      onClick={() => updateOfferStatus(offer.id, "paused")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400 cursor-pointer"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      Mettre en pause
                    </button>
                  )}
                  {offer.status === "paused" && (
                    <button
                      type="button"
                      onClick={() => updateOfferStatus(offer.id, "active")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/30 cursor-pointer"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      Réactiver
                    </button>
                  )}
                  {offer.status !== "closed" && offer.status !== "matched" && (
                    <button
                      type="button"
                      onClick={() => updateOfferStatus(offer.id, "closed")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-950/30 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Clôturer
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
