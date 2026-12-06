import { useState, type FormEvent } from "react";
import { UserCheck, ShieldCheck, AlertTriangle, Save } from "lucide-react";
import { corisRequest } from "../lib/api";
import { FRANCOPHONE_AFRICA_COUNTRIES, type CorisProfile } from "../types/coris";

interface ProfileVerificationViewProps {
  user: CorisProfile;
  onUserUpdated: (user: CorisProfile) => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}

export default function ProfileVerificationView({
  user,
  onUserUpdated,
  onNotify,
}: ProfileVerificationViewProps) {
  const [fullName, setFullName] = useState(user.full_name);
  const [country, setCountry] = useState(user.country);
  const [phone, setPhone] = useState(user.phone || "");

  const [documentType, setDocumentType] = useState("CNI Nationale");
  const [documentRef, setDocumentRef] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await corisRequest<{ user: CorisProfile }>("/profile", {
        method: "PATCH",
        body: JSON.stringify({ full_name: fullName, country, phone }),
      });
      onUserUpdated(res.user);
      onNotify("Profil mis à jour.", "success");
    } catch (err: any) {
      onNotify(err?.message || "Mise à jour impossible.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitKyc(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await corisRequest<{ user: CorisProfile }>("/profile/kyc", {
        method: "POST",
        body: JSON.stringify({ documentType, documentRef, country }),
      });
      onUserUpdated(res.user);
      setDocumentRef("");
      onNotify(
        "Demande de vérification KYC soumise à l'administration.",
        "success"
      );
    } catch (err: any) {
      onNotify(err?.message || "Soumission KYC impossible.", "error");
    } finally {
      setSaving(false);
    }
  }

  const rep = user.reputation;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
          Identité & réputation multi-critères
        </p>
        <h1 className="mt-1 text-2xl font-bold text-white">
          Profil et vérification
        </h1>
      </div>

      {/* Réputation détaillée (Étape 9) */}
      <section className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="text-xs font-semibold text-[#D4AF37]">
              Niveau de confiance : {rep.tier}
            </p>
            <h2 className="mt-1 text-xl font-bold text-white">
              Score de réputation :{" "}
              <span className="font-mono-num text-[#D4AF37]">{rep.score}/100</span>
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Statut KYC :{" "}
            <strong className="text-white uppercase">{user.kyc_status}</strong>
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-3">
            <p className="text-[11px] text-slate-400">Transactions vérifiées</p>
            <p className="font-mono-num mt-1 text-lg font-bold text-white">
              {rep.verified_tx_count}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-3">
            <p className="text-[11px] text-slate-400">Ancienneté</p>
            <p className="font-mono-num mt-1 text-lg font-bold text-white">
              {rep.account_age_days} j
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-3">
            <p className="text-[11px] text-slate-400">Litiges</p>
            <p className="font-mono-num mt-1 text-lg font-bold text-white">
              {rep.dispute_count}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-3">
            <p className="text-[11px] text-slate-400">Signalements</p>
            <p className="font-mono-num mt-1 text-lg font-bold text-white">
              {rep.reports_count}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-3">
            <p className="text-[11px] text-slate-400">Alertes sécurité</p>
            <p className="font-mono-num mt-1 text-lg font-bold text-white">
              {rep.suspicious_flags}
            </p>
          </div>
        </div>

        {rep.warnings.length > 0 && (
          <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
            <p className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-3.5 w-3.5" />
              Facteurs limitant la confiance automatique :
            </p>
            <p className="mt-1 text-amber-200/85">{rep.warnings.join(" · ")}</p>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Informations personnelles */}
        <form
          onSubmit={handleSaveProfile}
          className="space-y-4 rounded-xl border border-slate-800/80 bg-[#0B132B] p-6"
        >
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <UserCheck className="h-4 w-4 text-[#D4AF37]" />
            Informations du compte
          </h2>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Email</label>
            <input
              type="text"
              disabled
              value={user.email}
              className="w-full rounded-lg border border-slate-800 bg-[#070D1D]/60 px-3 py-2 text-xs text-slate-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Nom complet</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Pays</label>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white"
            >
              {FRANCOPHONE_AFRICA_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Téléphone</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#070D1D] hover:bg-[#E5C158] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            Enregistrer le profil
          </button>
        </form>

        {/* Vérification KYC */}
        <form
          onSubmit={handleSubmitKyc}
          className="space-y-4 rounded-xl border border-slate-800/80 bg-[#0B132B] p-6"
        >
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <ShieldCheck className="h-4 w-4 text-[#D4AF37]" />
            Vérification d&apos;identité (KYC)
          </h2>
          <p className="text-xs leading-relaxed text-slate-400">
            Soumettez une référence de pièce officielle pour examen par l&apos;administration
            CORIS REACTOR. Aucun mot de passe ni accès bancaire n&apos;est demandé.
          </p>

          <div>
            <label className="mb-1 block text-xs text-slate-300">Type de pièce</label>
            <select
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white"
            >
              <option value="CNI Nationale">Carte Nationale d&apos;Identité (CNI)</option>
              <option value="Passeport">Passeport</option>
              <option value="Attestation d'identité">Attestation officielle / Permis</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">
              Numéro / Référence du document
            </label>
            <input
              type="text"
              required
              value={documentRef}
              onChange={(e) => setDocumentRef(e.target.value)}
              placeholder="Ex: CI-00984512"
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={saving || user.kyc_status === "verified"}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37] px-4 py-2 text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37]/10 disabled:opacity-50 cursor-pointer"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {user.kyc_status === "verified"
              ? "Identité déjà vérifiée"
              : user.kyc_status === "pending"
              ? "Mettre à jour la demande en cours"
              : "Soumettre pour vérification"}
          </button>
        </form>
      </div>
    </div>
  );
}
