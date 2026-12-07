import { Shield, CheckCircle2, AlertTriangle } from "lucide-react";
import type { CorisIntermediary } from "../types/coris";

interface IntermediariesViewProps {
  intermediaries: CorisIntermediary[];
  thresholds: {
    amount_threshold: number;
    min_tx_threshold: number;
  };
}

export default function IntermediariesView({
  intermediaries,
  thresholds,
}: IntermediariesViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
          Médiation & contrôle de risque
        </p>
        <h1 className="mt-1 text-2xl font-bold text-white">
          Intermédiaires reconnus
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Annuaire des médiateurs identifiés et validés par l&apos;administration CORIS REACTOR
          pour accompagner, sur demande facultative, les membres qui souhaitent un niveau supplémentaire de coordination.
        </p>
      </div>

      {/* Règles de déclenchement & garde-fou (Étape 8) */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <Shield className="h-4 w-4 text-[#D4AF37]" />
            Critères de recommandation
          </h2>
          <ul className="mt-3 space-y-2 text-xs text-slate-300">
            <li>
              • Accompagnement recommandé à partir de{" "}
              <span className="font-mono-num font-bold text-[#D4AF37]">
                {thresholds.amount_threshold} $
              </span>
            </li>
            <li>
              • Accompagnement également recommandé si le membre dispose de moins de{" "}
              <span className="font-mono-num font-bold text-[#D4AF37]">
                {thresholds.min_tx_threshold}
              </span>{" "}
              transactions vérifiées
            </li>
            <li>• Signaux de risque ou historique de litige : proposer un accompagnement humain</li>
          </ul>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            Rôle et limites du représentant
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            Un représentant peut faciliter la communication et aider à traiter les signalements. Seul un représentant portant la mention « Habilitation de séquestre contrôlée » peut être proposé pour conserver des fonds hors de CORIS, dans le pays couvert par son autorisation. Un représentant sans cette habilitation ne peut jamais recevoir ni conserver les fonds. CORIS ne détient, ne bloque et ne transfère aucun actif.
          </p>
        </div>
      </section>

      {intermediaries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0B132B] p-10 text-center">
          <p className="text-sm text-slate-300">
            Aucun intermédiaire actif n&apos;est encore publié dans l&apos;annuaire.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Les administrateurs peuvent ajouter et vérifier des intermédiaires depuis le module Administration.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {intermediaries.map((inter) => (
            <div
              key={inter.id}
              className="rounded-xl border border-slate-800/80 bg-[#0B132B] p-5"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-bold text-white">{inter.full_name}</h3>
                  <p className="text-xs text-[#D4AF37]">
                    {inter.country} · {inter.specialty}
                  </p>
                </div>
                {inter.kyc_verified && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Identité vérifiée
                  </span>
                )}
              </div>
              <div className={inter.custody_authorized ? "mt-3 rounded-lg border border-emerald-500/30 bg-emerald-950/15 p-2 text-xs text-emerald-300" : "mt-3 rounded-lg border border-slate-700 bg-[#070D1D] p-2 text-xs text-slate-400"}>
                {inter.custody_authorized
                  ? "Habilitation de séquestre contrôlée par l'administration — mission possible uniquement dans le pays autorisé et après acceptation."
                  : "Coordination uniquement — non autorisé à conserver les fonds."}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-3 text-xs text-slate-400">
                <span>
                  Interventions :{" "}
                  <strong className="font-mono-num text-white">
                    {inter.completed_interventions}
                  </strong>
                </span>
                <span>
                  Plafond recommandé :{" "}
                  <strong className="font-mono-num text-white">
                    {inter.max_recommended_amount} $
                  </strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
