import { useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Lock, PlusCircle } from "lucide-react";
import { corisRequest } from "../lib/api";
import {
  FRANCOPHONE_AFRICA_COUNTRIES,
  type CorisProfile,
  type CorisStartup,
  type ExchangeCategory,
  type SoughtAssetType,
} from "../types/coris";

interface PublishOfferViewProps {
  startups: CorisStartup[];
  user: CorisProfile | null;
  maxUnverifiedAmount: number;
  onOfferCreated: () => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}

export default function PublishOfferView({
  startups,
  user,
  maxUnverifiedAmount,
  onOfferCreated,
  onNotify,
}: PublishOfferViewProps) {
  const defaultSource = startups[0]?.id || "";
  const defaultTarget = startups.find((s) => s.id !== defaultSource)?.id || "";

  const [category, setCategory] = useState<ExchangeCategory>("internal_to_external");
  const [sourceStartupId, setSourceStartupId] = useState(defaultSource);
  const [availableAmount, setAvailableAmount] = useState("100");
  const [soughtAssetType, setSoughtAssetType] = useState<SoughtAssetType>("USDT");
  const [soughtStartupId, setSoughtStartupId] = useState(defaultTarget);
  const [soughtFiatCurrency, setSoughtFiatCurrency] = useState("FCFA (XOF)");
  const [desiredAmount, setDesiredAmount] = useState("100");
  const [exchangeRate, setExchangeRate] = useState("1 : 1");
  const [country, setCountry] = useState(user?.country || "Côte d'Ivoire");
  const [terms, setTerms] = useState("");
  const [receivingTarget, setReceivingTarget] = useState("");
  const [receivingChannel, setReceivingChannel] = useState("TRC20");
  const [confirmedTransferable, setConfirmedTransferable] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const selectedSourceStartup = startups.find((s) => s.id === sourceStartupId);
  const otherStartups = startups.filter((s) => s.id !== sourceStartupId);

  function handleCategoryChange(next: ExchangeCategory) {
    setCategory(next);
    if (next === "internal_to_internal") {
      setSoughtAssetType("STARTUP");
      const firstOther = startups.find((s) => s.id !== sourceStartupId);
      setSoughtStartupId(firstOther?.id || "");
    } else {
      setSoughtAssetType("USDT");
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!confirmedTransferable) {
      onNotify(
        "Vous devez attester que vos crédits sont des crédits internes transférables et non une recharge externe USDT/USDC.",
        "error"
      );
      return;
    }

    setSubmitting(true);
    try {
      await corisRequest("/offers", {
        method: "POST",
        body: JSON.stringify({
          exchange_category: category,
          source_startup_id: sourceStartupId,
          available_amount: Number(availableAmount),
          sought_asset_type:
            category === "internal_to_internal" ? "STARTUP" : soughtAssetType,
          sought_startup_id:
            category === "internal_to_internal" ? soughtStartupId : null,
          sought_fiat_currency: soughtAssetType === "FIAT" ? soughtFiatCurrency : "",
          desired_amount: Number(desiredAmount),
          exchange_rate: exchangeRate,
          country,
          terms,
          confirmed_transferable_internal: confirmedTransferable,
          private_receiving_details: {
            receiving_target: receivingTarget,
            network_or_channel:
              category === "internal_to_internal"
                ? "Application officielle start-up"
                : soughtAssetType === "FIAT"
                ? soughtFiatCurrency
                : receivingChannel,
          },
        }),
      });
      onNotify("Offre publiée avec succès sur le Marketplace P2P.", "success");
      onOfferCreated();
    } catch (err: any) {
      onNotify(err?.message || "Impossible de publier l'offre.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
          Publication P2P encadrée
        </p>
        <h1 className="mt-1 text-2xl font-bold text-white">Publier une offre</h1>
        <p className="mt-1 text-xs text-slate-400">
          Seuls les détenteurs de crédits internes transférables (Reactor, MLC…) peuvent
          publier une offre. Aucun échange externe contre externe n&apos;est autorisé.
        </p>
      </div>

      {user && user.kyc_status !== "verified" && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold">
              Compte non vérifié KYC : plafond de {maxUnverifiedAmount} $ par offre
            </p>
            <p className="mt-0.5 text-amber-200/80">
              Complétez la vérification d&apos;identité dans &laquo; Profil &amp; vérification &raquo;
              pour lever ce plafond.
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-xl border border-slate-800/80 bg-[#0B132B] p-6"
      >
        {/* Catégorie */}
        <div>
          <label className="mb-2 block text-xs font-semibold text-slate-200">
            1. Catégorie d&apos;échange autorisée
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleCategoryChange("internal_to_external")}
              className={`rounded-lg border p-3.5 text-left transition cursor-pointer ${
                category === "internal_to_external"
                  ? "border-[#D4AF37] bg-[#111C3A] text-white"
                  : "border-slate-800 bg-[#070D1D] text-slate-400 hover:border-slate-700"
              }`}
            >
              <p className="text-xs font-bold text-[#D4AF37]">
                Crédit interne → Liquidité externe
              </p>
              <p className="mt-1 text-[11px] leading-relaxed">
                Céder des crédits Reactor / MLC contre USDT, USDC ou Monnaie fiat.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleCategoryChange("internal_to_internal")}
              className={`rounded-lg border p-3.5 text-left transition cursor-pointer ${
                category === "internal_to_internal"
                  ? "border-[#D4AF37] bg-[#111C3A] text-white"
                  : "border-slate-800 bg-[#070D1D] text-slate-400 hover:border-slate-700"
              }`}
            >
              <p className="text-xs font-bold text-[#D4AF37]">
                Crédit interne → Crédit interne
              </p>
              <p className="mt-1 text-[11px] leading-relaxed">
                Échanger des crédits d&apos;une start-up contre ceux d&apos;une autre start-up.
              </p>
            </button>
          </div>
        </div>

        {/* Start-up source & montant */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-200">
              2. Votre start-up (crédits détenus)
            </label>
            <select
              value={sourceStartupId}
              onChange={(e) => {
                setSourceStartupId(e.target.value);
                if (soughtStartupId === e.target.value) {
                  const alt = startups.find((s) => s.id !== e.target.value);
                  setSoughtStartupId(alt?.id || "");
                }
              }}
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            >
              {startups.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} — {st.credit_type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-200">
              Montant disponible ($)
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={availableAmount}
              onChange={(e) => setAvailableAmount(e.target.value)}
              className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>

        {/* Actif recherché */}
        <div className="grid gap-4 sm:grid-cols-2">
          {category === "internal_to_internal" ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-200">
                3. Start-up recherchée
              </label>
              <select
                value={soughtStartupId}
                onChange={(e) => setSoughtStartupId(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              >
                {otherStartups.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} — {st.credit_type}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-200">
                3. Liquidité externe recherchée
              </label>
              <select
                value={soughtAssetType}
                onChange={(e) => setSoughtAssetType(e.target.value as SoughtAssetType)}
                className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="USDT">USDT</option>
                <option value="USDC">USDC</option>
                <option value="FIAT">Monnaie fiat (FCFA, MAD...)</option>
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-200">
              Montant souhaité en retour
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={desiredAmount}
              onChange={(e) => setDesiredAmount(e.target.value)}
              className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>

        {category === "internal_to_external" && soughtAssetType === "FIAT" && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-200">
              Devise fiat souhaitée
            </label>
            <select
              value={soughtFiatCurrency}
              onChange={(e) => setSoughtFiatCurrency(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="FCFA (XOF)">FCFA (XOF - UEMOA)</option>
              <option value="FCFA (XAF)">FCFA (XAF - CEMAC)</option>
              <option value="MAD">Dirham Marocain (MAD)</option>
              <option value="USD">Dollar US (USD)</option>
              <option value="EUR">Euro (EUR)</option>
            </select>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-200">
              Pays d&apos;opération
            </label>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            >
              {FRANCOPHONE_AFRICA_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-200">
              Taux d&apos;échange affiché
            </label>
            <input
              type="text"
              required
              value={exchangeRate}
              onChange={(e) => setExchangeRate(e.target.value)}
              placeholder="Ex: 1 $ MLC = 1 USDT ou 600 FCFA"
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>

        {/* Coordonnées confidentielles */}
        <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#D4AF37]">
            <Lock className="h-3.5 w-3.5" />
            <span>
              4. Coordonnées de réception (masquées jusqu&apos;à confirmation mutuelle)
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {category === "internal_to_internal"
                  ? "Email de votre compte start-up cible"
                  : soughtAssetType === "FIAT"
                  ? "Numéro Mobile Money / IBAN de réception"
                  : `Adresse de réception ${soughtAssetType}`}
              </label>
              <input
                type="text"
                required
                value={receivingTarget}
                onChange={(e) => setReceivingTarget(e.target.value)}
                placeholder={
                  category === "internal_to_internal"
                    ? "votre.email@startup.com"
                    : soughtAssetType === "FIAT"
                    ? "Wave / Orange Money / RIB..."
                    : "Adresse publique (TRC20 / BEP20...)"
                }
                className="w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {category === "internal_to_external" && soughtAssetType !== "FIAT" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Réseau blockchain souhaité
                </label>
                <select
                  value={receivingChannel}
                  onChange={(e) => setReceivingChannel(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                >
                  <option value="TRC20">TRON (TRC20)</option>
                  <option value="BEP20">BNB Smart Chain (BEP20)</option>
                  <option value="ERC20">Ethereum (ERC20)</option>
                  <option value="POLYGON">Polygon (POS)</option>
                  <option value="SOL">Solana</option>
                </select>
              </div>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            Ne saisissez jamais de mot de passe bancaire, clé privée ou phrase de récupération.
          </p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-200">
            Conditions particulières de l&apos;échange
          </label>
          <textarea
            rows={2}
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            placeholder="Ex: Disponible entre 9h et 20h GMT, transfert en une seule fois..."
            className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        {/* Attestation obligatoire Étape 5 */}
        <label className="flex items-start gap-3 rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/5 p-4 text-xs text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={confirmedTransferable}
            onChange={(e) => setConfirmedTransferable(e.target.checked)}
            className="mt-0.5 rounded border-slate-600 accent-[#D4AF37]"
          />
          <span>
            <strong className="text-[#F59E0B]">
              Attestation d&apos;origine des crédits ({selectedSourceStartup?.name}) :
            </strong>{" "}
            Je certifie qu&apos;il s&apos;agit de crédits internes transférables entre membres dans
            l&apos;application officielle {selectedSourceStartup?.name}, et non d&apos;une recharge
            externe USDT/USDC non transférable.
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-3 text-sm font-bold text-[#070D1D] transition hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
        >
          {submitting ? (
            "Publication en cours..."
          ) : (
            <>
              <PlusCircle className="h-4 w-4" />
              Publier l&apos;offre gratuitement (0% commission)
              <CheckCircle2 className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
