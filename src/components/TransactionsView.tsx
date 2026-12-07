import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Shield,
  MessageSquare,
  XCircle,
  ExternalLink,
} from "lucide-react";
import { corisRequest } from "../lib/api";
import type { CorisProfile, CorisTransaction } from "../types/coris";

interface TransactionsViewProps {
  transactions: CorisTransaction[];
  user: CorisProfile;
  onRefresh: () => void;
  onOpenChat: (tx: CorisTransaction) => void;
  onOpenDispute: (tx: CorisTransaction) => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}

const WORKFLOW_STEPS = [
  "En attente d'acceptation",
  "Accord confirmé",
  "Transfert en cours",
  "Preuve déposée",
  "Réception confirmée",
  "Vérification indépendante",
  "Terminée",
];

export default function TransactionsView({
  transactions,
  user,
  onRefresh,
  onOpenChat,
  onOpenDispute,
  onNotify,
}: TransactionsViewProps) {
  const [selectedTxId, setSelectedTxId] = useState<string>(
    transactions[0]?.id || ""
  );
  const [busy, setBusy] = useState(false);

  // Formulaire de preuve Crypto
  const [txid, setTxid] = useState("");
  const [network, setNetwork] = useState("TRC20");

  // Formulaire de preuve Start-up interne / Fiat
  const [reference, setReference] = useState("");
  const [channel, setChannel] = useState("");
  const [amountSent, setAmountSent] = useState("");
  const [note, setNote] = useState("");

  // Confirmation directe de réception
  const [verifiedDirectly, setVerifiedDirectly] = useState(false);
  const [acceptEscrowTerms, setAcceptEscrowTerms] = useState(false);

  const selectedTx =
    transactions.find((t) => t.id === selectedTxId) || transactions[0] || null;

  async function runAction(path: string, body?: object, successMsg?: string) {
    setBusy(true);
    try {
      await corisRequest(path, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined,
      });
      if (successMsg) onNotify(successMsg, "success");
      onRefresh();
    } catch (err: any) {
      onNotify(err?.message || "Action impossible.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitProof(e: FormEvent, tx: CorisTransaction, isCryptoLeg: boolean) {
    e.preventDefault();
    const payload = isCryptoLeg
      ? {
          txid,
          network: tx.target_asset === "USDC" ? "BEP20" : network,
          amountSent: Number(amountSent || tx.target_amount),
          note,
        }
      : {
          reference,
          channel: channel || (tx.exchange_category === "internal_to_internal" ? "Application officielle Start-up" : "Virement / Mobile Money"),
          amountSent: Number(amountSent || (tx.seller_id === user.id ? tx.source_amount : tx.target_amount)),
          note,
        };

    await runAction(
      `/transactions/${tx.id}/submit-proof`,
      payload,
      "Preuve enregistrée. CORIS conserve le TXID déclaré sans vérifier la blockchain. Le bénéficiaire doit contrôler la réception dans son portefeuille ou compte officiel."
    );
    setTxid("");
    setReference("");
    setNote("");
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
          Espace de coordination P2P
        </p>
        <h1 className="mt-1 text-2xl font-bold text-white">Mes échanges P2P</h1>
        <p className="mt-1 text-xs text-slate-400">
          Les transferts sont effectués directement entre les membres, en dehors de CORIS REACTOR. La plateforme ne reçoit, ne conserve et ne déplace aucun fonds. Elle sert uniquement à la mise en relation, au suivi des déclarations et des preuves, et à la gestion des signalements. Vérifiez chaque transfert dans votre portefeuille ou votre compte officiel avant de confirmer.
        </p>
      </div>

      {transactions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0B132B] p-10 text-center">
          <p className="text-sm font-medium text-slate-300">
            Aucun dossier d'échange en cours ou passé.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Liste des transactions */}
          <div className="space-y-2.5 lg:col-span-1">
            {transactions.map((tx) => {
              const isSelected = selectedTx?.id === tx.id;
              const roleLabel =
                tx.seller_id === user.id
                  ? "Cédant (crédits internes)"
                  : tx.buyer_id === user.id
                  ? "Contrepartie"
                  : "Intermédiaire";
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => {
                    setSelectedTxId(tx.id);
                    setVerifiedDirectly(false);
                    setAcceptEscrowTerms(false);
                  }}
                  className={`w-full rounded-xl border p-4 text-left transition cursor-pointer ${
                    isSelected
                      ? "border-[#D4AF37] bg-[#111C3A]"
                      : "border-slate-800 bg-[#0B132B] hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#D4AF37]">{tx.status}</span>
                    <span className="text-slate-400">{roleLabel}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-white">
                    <span className="font-mono-num">{tx.source_amount} $</span>{" "}
                    {tx.source_startup_name} ↔{" "}
                    <span className="font-mono-num">{tx.target_amount}</span>{" "}
                    {tx.target_asset}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Avec{" "}
                    {tx.seller_id === user.id
                      ? tx.buyer_profile?.full_name
                      : tx.seller_profile?.full_name}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Espace détaillé de la transaction sélectionnée */}
          {selectedTx && (
            <div className="space-y-5 rounded-xl border border-slate-800/80 bg-[#0B132B] p-6 lg:col-span-2">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#D4AF37]">
                    Statut actuel : {selectedTx.status}
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-white">
                    {selectedTx.source_amount} $ {selectedTx.source_startup_name} ↔{" "}
                    {selectedTx.target_amount} {selectedTx.target_asset}
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Réf. {selectedTx.id.slice(0, 12)} · Commission CORIS :{" "}
                    <span className="font-mono-num text-emerald-400">
                      {selectedTx.commission_rate_applied}% ({selectedTx.commission_amount} $)
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenChat(selectedTx)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:border-[#D4AF37] cursor-pointer"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Messagerie
                  </button>
                  {selectedTx.status !== "Terminée" &&
                    selectedTx.status !== "Annulée" && (
                      <button
                        type="button"
                        onClick={() => onOpenDispute(selectedTx)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-950/30 cursor-pointer"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Ouvrir un litige
                      </button>
                    )}
                </div>
              </div>

              {/* Barre de progression du cycle de vie */}
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
                {WORKFLOW_STEPS.map((st, idx) => {
                  const activeIdx = WORKFLOW_STEPS.indexOf(selectedTx.status);
                  const reached = activeIdx >= idx;
                  return (
                    <div
                      key={st}
                      className={`rounded-md border px-2 py-1.5 text-[10px] font-medium ${
                        reached
                          ? "border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#FDE68A]"
                          : "border-slate-800 bg-[#070D1D] text-slate-500"
                      }`}
                    >
                      {idx + 1}. {st}
                    </div>
                  );
                })}
              </div>

              {/* Alerte Intermédiaire si déclenché par les seuils (Étape 8) */}
              {selectedTx.intermediary_required && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-4 text-xs">
                  <p className="flex items-center gap-2 font-semibold text-amber-300">
                    <Shield className="h-4 w-4" />
                    Accompagnement par un représentant demandé ({selectedTx.intermediary_trigger_reason})
                  </p>
                  <p className="mt-1 text-slate-300">
                    {selectedTx.intermediary
                      ? `Intermédiaire assigné : ${selectedTx.intermediary.full_name} (${selectedTx.intermediary.country}).`
                      : "Aucun représentant disponible pour le moment. L'administration peut examiner la demande."}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Garde-fou : un intermédiaire ne peut jamais valider unilatéralement les deux côtés de la transaction.
                  </p>
                </div>
              )}

              {selectedTx.transaction_mode === "escrow" && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-4 text-xs space-y-2">
                  <p className="font-semibold text-amber-200">
                    <Shield className="mr-1 inline h-4 w-4" />
                    Séquestre externe facultatif
                  </p>
                  <p className="text-slate-200">
                    {selectedTx.escrow_status === "awaiting_seller_consent"
                      ? "En attente de l'acceptation du séquestre par le vendeur."
                      : selectedTx.escrow_status === "awaiting_authorized_custodian"
                      ? "Les deux membres ont accepté le principe. L'administration doit désigner un dépositaire légalement habilité dans le même pays."
                      : selectedTx.escrow_status === "awaiting_custodian_acceptance"
                      ? "Un dépositaire a été désigné. Sa confirmation de mission est attendue."
                      : selectedTx.escrow_status === "custodian_accepted"
                      ? "Le dépositaire légalement habilité a accepté la mission. Les dépôts des deux membres doivent maintenant être effectués auprès de lui, hors de CORIS."
                      : selectedTx.escrow_status === "deposit_declared"
                      ? "Le dépositaire a enregistré au moins un dépôt. Les deux dépôts doivent être déclarés reçus avant que les membres puissent autoriser la libération."
                      : selectedTx.escrow_status === "release_requested"
                      ? "Les deux membres ont autorisé la libération. Le dépositaire doit confirmer l'exécution hors de CORIS."
                      : selectedTx.escrow_status === "released"
                      ? "Le dépositaire a déclaré la libération exécutée hors de CORIS. Chaque membre doit vérifier la réception effective avant de confirmer."
                      : "Le statut du séquestre est en cours de traitement."}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2 text-[11px] text-slate-300">
                    <p>Dépôt du vendeur : {selectedTx.escrow_seller_deposit_confirmed ? "Déclaré reçu" : "En attente"}</p>
                    <p>Dépôt de l'acheteur : {selectedTx.escrow_buyer_deposit_confirmed ? "Déclaré reçu" : "En attente"}</p>
                    <p>Accord de libération vendeur : {selectedTx.escrow_seller_release_approved ? "Donné" : "En attente"}</p>
                    <p>Accord de libération acheteur : {selectedTx.escrow_buyer_release_approved ? "Donné" : "En attente"}</p>
                    <p className="sm:col-span-2">Libération par le dépositaire : {selectedTx.escrow_released_by_custodian ? "Déclarée exécutée" : "Non déclarée"}</p>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    CORIS ne reçoit, ne conserve, ne bloque et ne libère aucun fonds. Le statut affiché est un suivi déclaratif. Les confirmations du dépositaire ne constituent pas une vérification indépendante de CORIS.
                  </p>
                  {selectedTx.intermediary?.user_id === user.id && selectedTx.escrow_custodian_accepted && (
                    <div className="flex flex-wrap gap-2">
                      {selectedTx.seller_transfer_proof && !selectedTx.escrow_seller_deposit_confirmed && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => runAction(
                            `/transactions/${selectedTx.id}/escrow-action`,
                            { action: "confirm_seller_deposit" },
                            "Dépôt du vendeur déclaré reçu hors de CORIS."
                          )}
                          className="rounded border border-amber-400/40 px-3 py-2 text-amber-200 disabled:opacity-40"
                        >
                          Déclarer le dépôt du vendeur reçu
                        </button>
                      )}
                      {selectedTx.buyer_transfer_proof && !selectedTx.escrow_buyer_deposit_confirmed && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => runAction(
                            `/transactions/${selectedTx.id}/escrow-action`,
                            { action: "confirm_buyer_deposit" },
                            "Dépôt de l'acheteur déclaré reçu hors de CORIS."
                          )}
                          className="rounded border border-amber-400/40 px-3 py-2 text-amber-200 disabled:opacity-40"
                        >
                          Déclarer le dépôt de l'acheteur reçu
                        </button>
                      )}
                      {selectedTx.escrow_seller_release_approved &&
                        selectedTx.escrow_buyer_release_approved &&
                        !selectedTx.escrow_released_by_custodian && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => runAction(
                              `/transactions/${selectedTx.id}/escrow-action`,
                              { action: "confirm_release" },
                              "Libération déclarée exécutée par le dépositaire externe."
                            )}
                            className="rounded bg-[#D4AF37] px-3 py-2 font-bold text-[#070D1D] disabled:opacity-40"
                          >
                            Confirmer la libération externe
                          </button>
                        )}
                    </div>
                  )}
                  {(selectedTx.seller_id === user.id || selectedTx.buyer_id === user.id) &&
                    selectedTx.escrow_seller_deposit_confirmed &&
                    selectedTx.escrow_buyer_deposit_confirmed &&
                    ((selectedTx.seller_id === user.id && !selectedTx.escrow_seller_release_approved) ||
                     (selectedTx.buyer_id === user.id && !selectedTx.escrow_buyer_release_approved)) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runAction(
                          `/transactions/${selectedTx.id}/escrow-action`,
                          { action: "approve_release" },
                          "Votre accord de libération a été enregistré."
                        )}
                        className="rounded-lg bg-[#D4AF37] px-3 py-2 font-bold text-[#070D1D] disabled:opacity-40"
                      >
                        Autoriser la libération des fonds
                      </button>
                    )}
                  {selectedTx.escrow_status === "awaiting_custodian_acceptance" &&
                    selectedTx.intermediary?.user_id === user.id && (
                      <button
                        type="button"
                        disabled={busy || !selectedTx.intermediary.custody_authorized}
                        onClick={() =>
                          runAction(
                            `/transactions/${selectedTx.id}/accept-escrow-custody`,
                            {},
                            "Mission de séquestre acceptée. Les fonds restent gérés hors de CORIS."
                          )
                        }
                        className="rounded-lg bg-[#D4AF37] px-3 py-2 font-bold text-[#070D1D] disabled:opacity-40"
                      >
                        Accepter la mission de dépositaire
                      </button>
                    )}
                </div>
              )}

              {/* Étape 1 : Confirmation mutuelle de l'accord */}
              {!selectedTx.private_space_unlocked ? (
                <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-5 space-y-3">
                  <p className="flex items-center gap-2 text-sm font-bold text-white">
                    <Lock className="h-4 w-4 text-[#D4AF37]" />
                    Confirmation mutuelle requise avant ouverture de l&apos;espace privé
                  </p>
                  <p className="text-xs text-slate-300">
                    Les emails des comptes start-up et coordonnées de paiement ne sont révélés
                    qu&apos;après confirmation explicite des montants et conditions par les deux parties.
                  </p>
                  <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                    <span>
                      Cédant :{" "}
                      {selectedTx.seller_confirmed_terms ? "Confirmé" : "En attente"}
                    </span>
                    <span>
                      Contrepartie :{" "}
                      {selectedTx.buyer_confirmed_terms ? "Confirmé" : "En attente"}
                    </span>
                  </div>
                  {selectedTx.transaction_mode === "escrow" &&
                    selectedTx.seller_id === user.id &&
                    !selectedTx.seller_confirmed_terms && (
                      <label className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-100">
                        <input
                          type="checkbox"
                          checked={acceptEscrowTerms}
                          onChange={(e) => setAcceptEscrowTerms(e.target.checked)}
                          className="mt-0.5 accent-[#D4AF37]"
                        />
                        <span>
                          J'accepte explicitement le recours à un séquestre externe. Je comprends que le dépositaire doit être légalement habilité dans notre pays et que les fonds seront conservés et transférés hors de CORIS.
                        </span>
                      </label>
                    )}
                  {((selectedTx.seller_id === user.id && !selectedTx.seller_confirmed_terms) ||
                    (selectedTx.buyer_id === user.id && !selectedTx.buyer_confirmed_terms)) && (
                    <button
                      type="button"
                      disabled={busy || (selectedTx.transaction_mode === "escrow" && selectedTx.seller_id === user.id && !acceptEscrowTerms)}
                      onClick={() =>
                        runAction(
                          `/transactions/${selectedTx.id}/confirm-terms`,
                          selectedTx.transaction_mode === "escrow" && selectedTx.seller_id === user.id ? { acceptEscrow: true } : {},
                          "Accord confirmé. L'espace privé est déverrouillé si la contrepartie a également confirmé."
                        )
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#070D1D] hover:bg-[#E5C158] cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Confirmer les montants et conditions
                    </button>
                  )}
                </div>
              ) : (
                /* Espace privé déverrouillé */
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                        Coordonnées du cédant (pour recevoir {selectedTx.target_asset})
                      </p>
                      <p className="mt-2 font-mono-num text-xs font-bold text-white break-all">
                        {selectedTx.seller_receiving_details?.receiving_target || "—"}
                      </p>
                      {selectedTx.seller_receiving_details?.network_or_channel && (
                        <p className="mt-1 text-xs text-slate-400">
                          Canal / Réseau : {selectedTx.seller_receiving_details.network_or_channel}
                        </p>
                      )}
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                        Coordonnées de la contrepartie (pour recevoir {selectedTx.source_startup_name})
                      </p>
                      <p className="mt-2 font-mono-num text-xs font-bold text-white break-all">
                        {selectedTx.buyer_receiving_details?.receiving_target || "—"}
                      </p>
                      {selectedTx.buyer_receiving_details?.note && (
                        <p className="mt-1 text-xs text-slate-400">
                          Note : {selectedTx.buyer_receiving_details.note}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Preuves soumises */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-4 text-xs">
                      <p className="font-semibold text-slate-200">
                        Preuve du cédant ({selectedTx.source_startup_name})
                      </p>
                      {selectedTx.seller_transfer_proof ? (
                        <div className="mt-2 space-y-1 text-slate-300">
                          <p>Réf : {selectedTx.seller_transfer_proof.reference}</p>
                          <p>Montant : {selectedTx.seller_transfer_proof.amountSent} $</p>
                          <p className="text-[11px] text-amber-300">
                            {selectedTx.seller_transfer_proof.verificationNotice}
                          </p>
                        </div>
                      ) : (
                        <p className="mt-2 text-slate-500">Aucune preuve déposée.</p>
                      )}
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-[#070D1D] p-4 text-xs">
                      <p className="font-semibold text-slate-200">
                        Preuve de la contrepartie ({selectedTx.target_asset})
                      </p>
                      {selectedTx.buyer_transfer_proof ? (
                        <div className="mt-2 space-y-1 text-slate-300">
                          {selectedTx.buyer_transfer_proof.kind === "crypto" ? (
                            <>
                              <p className="font-mono-num break-all">
                                TXID : {selectedTx.buyer_transfer_proof.txid}
                              </p>
                              <p>Réseau déclaré : {selectedTx.buyer_transfer_proof.network}</p>
                              <p className="break-all">
                                Adresse déclarée : {selectedTx.buyer_transfer_proof.recipientAddress}
                              </p>
                              <p>Montant déclaré : {selectedTx.buyer_transfer_proof.amountSent}</p>
                            </>
                          ) : (
                            <>
                              <p>Réf : {selectedTx.buyer_transfer_proof.reference}</p>
                              <p>Canal : {selectedTx.buyer_transfer_proof.channel}</p>
                              <p>Montant : {selectedTx.buyer_transfer_proof.amountSent}</p>
                            </>
                          )}
                          <p className="text-[11px] text-amber-300">
                            {selectedTx.buyer_transfer_proof.verificationNotice}
                          </p>
                        </div>
                      ) : (
                        <p className="mt-2 text-slate-500">Aucune preuve déposée.</p>
                      )}
                    </div>
                  </div>

                  {/* Actions selon statut */}
                  {selectedTx.status !== "Terminée" && selectedTx.status !== "Annulée" && (
                    <div className="space-y-4 border-t border-slate-800 pt-4">
                      {selectedTx.status === "Accord confirmé" && (
                        <button
                          type="button"
                          disabled={busy || (selectedTx.transaction_mode === "escrow" && selectedTx.escrow_status !== "custodian_accepted")}
                          onClick={() =>
                            runAction(
                              `/transactions/${selectedTx.id}/start-transfer`,
                              {},
                              "Transfert démarré."
                            )
                          }
                          className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-bold text-[#FDE68A] hover:bg-[#D4AF37]/20 disabled:opacity-40 cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {selectedTx.transaction_mode === "escrow" && selectedTx.escrow_status !== "custodian_accepted"
                            ? "En attente du dépositaire habilité"
                            : "Marquer le transfert comme démarré hors de CORIS"}
                        </button>
                      )}

                      {/* Formulaire de dépôt de preuve */}
                      {(selectedTx.seller_id === user.id || selectedTx.buyer_id === user.id) && (
                        (() => {
                          const isCryptoBuyerLeg =
                            selectedTx.buyer_id === user.id &&
                            selectedTx.exchange_category === "internal_to_external" &&
                            (selectedTx.target_asset === "USDT" ||
                              selectedTx.target_asset === "USDC");

                          return (
                            <form
                              onSubmit={(e) =>
                                handleSubmitProof(e, selectedTx, isCryptoBuyerLeg)
                              }
                              className="rounded-lg border border-slate-800 bg-[#070D1D] p-4 space-y-3"
                            >
                              <p className="text-xs font-bold text-white">
                                Déposer votre preuve de transfert (
                                {isCryptoBuyerLeg
                                  ? "Transfert Crypto structuré"
                                  : "Transfert interne Start-up / Fiat"}
                                )
                              </p>
                              <p className="text-[11px] text-slate-400">
                                Une simple image ne constitue jamais une preuve vérifiée automatiquement.
                                Renseignez les références vérifiables ci-dessous.
                              </p>

                              {isCryptoBuyerLeg ? (
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <input
                                    type="text"
                                    required
                                    value={txid}
                                    onChange={(e) => setTxid(e.target.value)}
                                    placeholder="TXID / Hash de transaction"
                                    className="rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-xs text-white"
                                  />
                                  <select
                                    value={selectedTx.target_asset === "USDC" ? "BEP20" : network}
                                    onChange={(e) => setNetwork(e.target.value)}
                                    className="rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-xs text-white"
                                  >
                                    {selectedTx.target_asset === "USDT" && <option value="TRC20">TRC20</option>}
                                    <option value="BEP20">BEP20</option>
                                  </select>
                                  <p className="text-[11px] text-slate-400">
                                    CORIS reconnaît automatiquement les contrats autorisés : USDT TRC20 (Tether), USDT BEP20 (Binance-Peg BSC-USD) et USDC BEP20 (Binance-Peg). Aucun contrat n'est saisi manuellement.
                                  </p>
                                  <p className="text-[11px] text-slate-400">
                                    L'adresse de réception est reprise automatiquement depuis l'accord confirmé. Vérifiez-la dans les coordonnées du cédant avant d'envoyer.
                                  </p>
                                  <input
                                    type="number"
                                    step="0.01"
                                    required
                                    value={amountSent}
                                    onChange={(e) => setAmountSent(e.target.value)}
                                    placeholder={`Montant envoyé (${selectedTx.target_amount})`}
                                    className="rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-xs text-white"
                                  />
                                </div>
                              ) : (
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <input
                                    type="text"
                                    required
                                    value={reference}
                                    onChange={(e) => setReference(e.target.value)}
                                    placeholder="Référence / ID de transfert officiel"
                                    className="rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-xs text-white"
                                  />
                                  <input
                                    type="text"
                                    value={channel}
                                    onChange={(e) => setChannel(e.target.value)}
                                    placeholder="Application / Banque / Mobile Money"
                                    className="rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-xs text-white"
                                  />
                                  <input
                                    type="number"
                                    step="0.01"
                                    required
                                    value={amountSent}
                                    onChange={(e) => setAmountSent(e.target.value)}
                                    placeholder="Montant transféré"
                                    className="rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-xs text-white"
                                  />
                                  <input
                                    type="text"
                                    value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    placeholder="Remarque (optionnel)"
                                    className="rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-xs text-white"
                                  />
                                </div>
                              )}

                              <button
                                type="submit"
                                disabled={busy}
                                className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#070D1D] hover:bg-[#E5C158] cursor-pointer"
                              >
                                Soumettre la preuve de transfert
                              </button>
                            </form>
                          );
                        })()
                      )}

                      {/* Confirmation directe par le bénéficiaire */}
                      {((selectedTx.seller_id === user.id && !selectedTx.seller_received_confirmed) ||
                        (selectedTx.buyer_id === user.id && !selectedTx.buyer_received_confirmed)) && (
                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-3">
                          <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={verifiedDirectly}
                              onChange={(e) => setVerifiedDirectly(e.target.checked)}
                              className="mt-0.5 accent-emerald-500"
                            />
                            <span>
                              Je confirme avoir vérifié directement la réception effective et
                              irréversible des fonds ou crédits dans mon application officielle ou
                              portefeuille (et non sur une simple capture d&apos;écran).
                            </span>
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy || !verifiedDirectly || (selectedTx.transaction_mode === "escrow" && selectedTx.escrow_status !== "released")}
                              onClick={() =>
                                runAction(
                                  `/transactions/${selectedTx.id}/confirm-receipt`,
                                  { verifiedDirectly: true },
                                  "Réception confirmée."
                                )
                              }
                              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              {selectedTx.transaction_mode === "escrow" && selectedTx.escrow_status !== "released" ? "En attente de libération du séquestre" : "Confirmer la réception effective"}
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                runAction(
                                  `/transactions/${selectedTx.id}/cancel`,
                                  {},
                                  "Transaction annulée."
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-red-500/40 hover:text-red-200 cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Annuler l&apos;échange
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
