import {
  ArrowRight,
  Building2,
  CheckCircle2,
  LockKeyhole,
  ShieldAlert,
  Store,
  PlusCircle,
} from "lucide-react";
import type {
  ActiveModule,
  CorisConfig,
  CorisOffer,
  CorisStartup,
} from "../types/coris";

interface DashboardHomeProps {
  config: CorisConfig | null;
  startups: CorisStartup[];
  offers: CorisOffer[];
  summary: {
    activeStartupsCount: number;
    activeOffersCount: number;
    completedTransactionsCount: number;
    activeIntermediariesCount: number;
    commissionsEnabled: boolean;
    commissionRatePercent: number;
  };
  onNavigate: (mod: ActiveModule) => void;
  onPublishOrAuth: () => void;
}

export default function DashboardHome({
  startups,
  offers,
  summary,
  onNavigate,
  onPublishOrAuth,
}: DashboardHomeProps) {
  const recentOffers = offers.slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Hero / Proposition de valeur */}
      <section className="rounded-xl border border-slate-800/90 bg-gradient-to-br from-[#0B132B] via-[#111C3A] to-[#070D1D] p-6 sm:p-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
            Afrique Francophone · Mise en relation P2P Start-up
          </p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
            Connecter les investisseurs. Faciliter les échanges.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
            CORIS REACTOR met en relation directe les détenteurs de crédits internes
            transférables issus de start-up partenaires ({startups.map((s) => s.name).join(", ")})
            et des contreparties vérifiées pour des échanges encadrés, sans dépôt de fonds
            et à <span className="font-semibold text-[#F59E0B]">0% de commission</span> au lancement.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate("marketplace")}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-xs font-bold text-[#070D1D] transition hover:bg-[#E5C158] cursor-pointer sm:text-sm"
            >
              <Store className="h-4 w-4" />
              Explorer le Marketplace P2P
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onPublishOrAuth}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#070D1D]/70 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-[#D4AF37]/60 cursor-pointer sm:text-sm"
            >
              <PlusCircle className="h-4 w-4 text-[#D4AF37]" />
              Publier une offre
            </button>
          </div>
        </div>
      </section>

      {/* Indicateurs Clés (KPI Strip) */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-4">
          <p className="text-xs font-medium text-slate-400">Start-up intégrées</p>
          <p className="font-mono-num mt-1.5 text-2xl font-bold text-white">
            {summary.activeStartupsCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">Architecture multi-start-up</p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-4">
          <p className="text-xs font-medium text-slate-400">Offres P2P actives</p>
          <p className="font-mono-num mt-1.5 text-2xl font-bold text-[#D4AF37]">
            {summary.activeOffersCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">Crédits internes vérifiés</p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-4">
          <p className="text-xs font-medium text-slate-400">Échanges finalisés</p>
          <p className="font-mono-num mt-1.5 text-2xl font-bold text-white">
            {summary.completedTransactionsCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">Confirmés par les bénéficiaires</p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-4">
          <p className="text-xs font-medium text-slate-400">Commission CORIS</p>
          <p className="font-mono-num mt-1.5 text-2xl font-bold text-emerald-400">
            {summary.commissionsEnabled ? `${summary.commissionRatePercent}%` : "0%"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {summary.commissionsEnabled
              ? "Barème actif configuré"
              : "Gratuit au lancement"}
          </p>
        </div>
      </section>

      {/* Les 2 Catégories d'Échanges Autorisées (Étape 4) */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
            01. Catégorie A
          </p>
          <h2 className="mt-1 text-lg font-bold text-white">
            Crédit interne contre Crédit interne
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            Exemple : un membre cède 100 $ MLC contre 100 $ Reactor. Chaque transfert
            s&apos;exécute de manière indépendante dans les applications officielles respectives
            des deux start-up par email vérifié. Aucune passerelle directe Reactor ⇄ MLC n&apos;existe.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
            02. Catégorie B
          </p>
          <h2 className="mt-1 text-lg font-bold text-white">
            Crédit interne contre Liquidité externe
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            Un détenteur de crédits internes transférables (Reactor, MLC…) propose ses crédits
            contre de l&apos;USDT, de l&apos;USDC ou de la monnaie fiat. Les échanges externe contre
            externe ne sont pas pris en charge sur CORIS REACTOR.
          </p>
        </div>
      </section>

      {/* Start-up prises en charge & Charte non-dépositaire */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Building2 className="h-4 w-4 text-[#D4AF37]" />
              Start-up prises en charge & règles de transférabilité
            </h2>
          </div>
          <div className="space-y-3">
            {startups.map((st) => (
              <div
                key={st.id}
                className="rounded-lg border border-slate-800 bg-[#070D1D] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">{st.name}</h3>
                    <p className="text-xs text-[#D4AF37]">{st.credit_type}</p>
                  </div>
                  <span className="text-[11px] font-medium text-slate-400">
                    Identifiant : {st.recipient_identifier_label}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  {st.transfer_conditions}
                </p>
                <p className="mt-2 text-[11px] text-amber-300/90">
                  Règle stricte : {st.transferability_rules}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-5 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <LockKeyhole className="h-4 w-4 text-[#D4AF37]" />
            Règles de sécurité P2P
          </h2>
          <ul className="space-y-3 text-xs leading-relaxed text-slate-300">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
              <span>
                <strong>Sans dépôt de fonds (Non-custodial) :</strong> CORIS REACTOR ne
                détient aucun portefeuille de dépôt ni compte séquestre.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
              <span>
                <strong>Confidentialité protégée :</strong> les emails start-up et coordonnées
                de paiement sont masqués jusqu&apos;à la confirmation mutuelle de l&apos;accord.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong>Aucune validation aveugle :</strong> vérifiez toujours la réception
                effective directement dans votre application officielle ou portefeuille avant
                de confirmer.
              </span>
            </li>
          </ul>
        </div>
      </section>

      {/* Aperçu rapide du Marketplace */}
      <section className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">
            Dernières offres P2P disponibles
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("marketplace")}
            className="text-xs font-semibold text-[#D4AF37] hover:underline cursor-pointer"
          >
            Voir tout le Marketplace →
          </button>
        </div>

        {recentOffers.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 bg-[#070D1D] p-8 text-center">
            <p className="text-sm font-medium text-slate-300">
              Aucune offre publiée pour le moment.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Publiez la première offre d&apos;échange de crédits internes Reactor ou MLC.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {recentOffers.map((offer) => (
              <div
                key={offer.id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#070D1D] p-4"
              >
                <div>
                  <p className="text-xs font-semibold text-[#D4AF37]">
                    {offer.exchange_category === "internal_to_internal"
                      ? "Crédit interne ↔ Crédit interne"
                      : "Crédit interne ↔ Liquidité externe"}
                  </p>
                  <p className="mt-1 text-sm font-bold text-white">
                    <span className="font-mono-num">{offer.available_amount} $</span>{" "}
                    {offer.source_startup?.name} →{" "}
                    <span className="font-mono-num">{offer.desired_amount}</span>{" "}
                    {offer.sought_asset_type === "STARTUP"
                      ? offer.sought_startup?.name
                      : offer.sought_asset_type === "FIAT"
                      ? offer.sought_fiat_currency
                      : offer.sought_asset_type}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {offer.creator?.full_name || "Membre"} · {offer.country}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("marketplace")}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:border-[#D4AF37] cursor-pointer"
                >
                  Consulter
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
