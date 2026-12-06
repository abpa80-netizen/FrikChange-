import { useState, type FormEvent } from "react";
import { Send, Shield, MessageSquare } from "lucide-react";
import { corisRequest } from "../lib/api";
import type { CorisMessage, CorisProfile, CorisTransaction } from "../types/coris";

interface MessagingViewProps {
  messages: CorisMessage[];
  transactions: CorisTransaction[];
  user: CorisProfile;
  initialTxId?: string;
  onRefresh: () => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}

export default function MessagingView({
  messages,
  transactions,
  user,
  initialTxId,
  onRefresh,
  onNotify,
}: MessagingViewProps) {
  const [selectedTxId, setSelectedTxId] = useState(
    initialTxId || transactions[0]?.id || ""
  );
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const selectedTx = transactions.find((t) => t.id === selectedTxId) || null;
  const threadMessages = selectedTx
    ? messages.filter((m) => m.transaction_id === selectedTx.id)
    : messages;

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!selectedTx || !body.trim()) return;
    const recipientId =
      selectedTx.seller_id === user.id ? selectedTx.buyer_id : selectedTx.seller_id;

    setSending(true);
    try {
      await corisRequest("/messages", {
        method: "POST",
        body: JSON.stringify({
          transaction_id: selectedTx.id,
          offer_id: selectedTx.offer_id,
          recipient_id: recipientId,
          body: body.trim(),
        }),
      });
      setBody("");
      onRefresh();
    } catch (err: any) {
      onNotify(err?.message || "Impossible d'envoyer le message.", "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
          Communications traçables
        </p>
        <h1 className="mt-1 text-2xl font-bold text-white">
          Messagerie entre membres
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Échangez directement avec votre contrepartie au sujet de vos transactions. Ne
          communiquez jamais de mots de passe, codes PIN ou clés privées.
        </p>
      </div>

      {transactions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0B132B] p-10 text-center">
          <MessageSquare className="mx-auto h-8 w-8 text-slate-600" />
          <p className="mt-3 text-sm text-slate-300">
            Acceptez ou recevez une proposition sur le Marketplace pour ouvrir une discussion.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-2 lg:col-span-1">
            {transactions.map((tx) => {
              const otherName =
                tx.seller_id === user.id
                  ? tx.buyer_profile?.full_name
                  : tx.seller_profile?.full_name;
              const active = selectedTx?.id === tx.id;
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => setSelectedTxId(tx.id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition cursor-pointer ${
                    active
                      ? "border-[#D4AF37] bg-[#111C3A]"
                      : "border-slate-800 bg-[#0B132B] hover:border-slate-700"
                  }`}
                >
                  <p className="text-xs font-bold text-white">{otherName || "Membre"}</p>
                  <p className="mt-0.5 text-[11px] text-[#D4AF37]">
                    {tx.source_amount} $ {tx.source_startup_name} ↔ {tx.target_amount}{" "}
                    {tx.target_asset}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-400">{tx.status}</p>
                </button>
              );
            })}
          </div>

          <div className="flex h-[500px] flex-col rounded-xl border border-slate-800/80 bg-[#0B132B] lg:col-span-2">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
              <div>
                <p className="text-sm font-bold text-white">
                  {selectedTx
                    ? `Discussion · ${selectedTx.source_amount} $ ${selectedTx.source_startup_name}`
                    : "Sélectionnez une transaction"}
                </p>
                <p className="text-[11px] text-slate-400">
                  Journal chiffré en transit et auditable en cas de litige
                </p>
              </div>
              <Shield className="h-4 w-4 text-[#D4AF37]" />
            </div>

            <div className="custom-scrollbar flex-1 space-y-3 overflow-y-auto p-5">
              {threadMessages.length === 0 ? (
                <p className="text-center text-xs text-slate-500">
                  Aucun message dans cette conversation pour le moment.
                </p>
              ) : (
                threadMessages.map((m) => {
                  const isMine = m.sender_id === user.id;
                  const isSystem = m.message_type !== "member";
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${
                        isSystem
                          ? "items-center"
                          : isMine
                          ? "items-end"
                          : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-[82%] rounded-xl px-4 py-2.5 text-xs leading-relaxed ${
                          isSystem
                            ? "border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#FDE68A] text-center"
                            : isMine
                            ? "bg-[#D4AF37] text-[#070D1D] font-medium"
                            : "border border-slate-700 bg-[#070D1D] text-slate-200"
                        }`}
                      >
                        {!isSystem && (
                          <p className="mb-1 text-[10px] font-bold opacity-75">
                            {isMine ? "Vous" : m.sender_name || "Membre"}
                          </p>
                        )}
                        <p>{m.body}</p>
                        <p className="mt-1 text-[10px] opacity-60">
                          {new Date(m.created_at).toLocaleTimeString("fr-FR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {selectedTx && (
              <form
                onSubmit={handleSend}
                className="flex items-center gap-2 border-t border-slate-800 p-4"
              >
                <input
                  type="text"
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Écrire un message à votre contrepartie..."
                  className="flex-1 rounded-lg border border-slate-700 bg-[#070D1D] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-xs font-bold text-[#070D1D] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  Envoyer
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
