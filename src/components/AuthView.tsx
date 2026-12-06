import { useState, type FormEvent } from "react";
import { ShieldCheck, Lock, ArrowRight, UserPlus, LogIn, X } from "lucide-react";
import {
  corisRequest,
  getSupabaseClient,
  setAuthToken,
} from "../lib/api";
import {
  FRANCOPHONE_AFRICA_COUNTRIES,
  type CorisConfig,
  type CorisProfile,
} from "../types/coris";

interface AuthViewProps {
  config: CorisConfig;
  onAuthenticated: (user: CorisProfile) => void;
  onClose?: () => void;
}

export default function AuthView({
  config,
  onAuthenticated,
  onClose,
}: AuthViewProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [country, setCountry] = useState("Côte d'Ivoire");
  const [phone, setPhone] = useState("");
  const [claimInitialAdmin, setClaimInitialAdmin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    try {
      const supabase = getSupabaseClient();

      if (config.authMode === "supabase" && supabase) {
        if (mode === "register") {
          const { data, error: sbErr } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              data: {
                full_name: fullName.trim(),
                country,
                phone: phone.trim(),
              },
            },
          });
          if (sbErr) throw sbErr;
          if (data.session?.access_token) {
            setAuthToken(data.session.access_token);
            const me = await corisRequest<{ user: CorisProfile }>("/auth/me");
            onAuthenticated(me.user);
          } else {
            setInfo(
              "Compte créé. Vérifiez votre boîte mail pour confirmer votre adresse puis connectez-vous."
            );
            setMode("login");
          }
        } else {
          const { data, error: sbErr } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
          if (sbErr) throw sbErr;
          if (data.session?.access_token) {
            setAuthToken(data.session.access_token);
            const me = await corisRequest<{ user: CorisProfile }>("/auth/me");
            onAuthenticated(me.user);
          }
        }
      } else {
        if (mode === "register") {
          const res = await corisRequest<{ token: string; user: CorisProfile }>(
            "/auth/register",
            {
              method: "POST",
              body: JSON.stringify({
                email: email.trim(),
                password,
                full_name: fullName.trim(),
                country,
                phone: phone.trim(),
                claimInitialAdmin,
              }),
            }
          );
          setAuthToken(res.token);
          onAuthenticated(res.user);
        } else {
          const res = await corisRequest<{ token: string; user: CorisProfile }>(
            "/auth/login",
            {
              method: "POST",
              body: JSON.stringify({
                email: email.trim(),
                password,
              }),
            }
          );
          setAuthToken(res.token);
          onAuthenticated(res.user);
        }
      }
    } catch (err: any) {
      setError(err?.message || "Impossible de finaliser l'authentification.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#0B132B] p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#D4AF37]">
              CORIS REACTOR · Accès Membre
            </p>
            <h2 className="mt-1 text-xl font-bold text-white">
              {mode === "login"
                ? "Connexion à votre espace P2P"
                : "Créer un compte investisseur"}
            </h2>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Fermer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-[#070D1D] p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-md py-2 text-xs font-semibold transition ${
              mode === "login"
                ? "bg-[#111C3A] text-[#F59E0B] border border-[#D4AF37]/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Se connecter
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-md py-2 text-xs font-semibold transition ${
              mode === "register"
                ? "bg-[#111C3A] text-[#F59E0B] border border-[#D4AF37]/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Inscription gratuite
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}
        {info && (
          <div className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "register" && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Nom complet
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex: Kouassi Jean-Marc"
                  className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Pays
                  </label>
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                  >
                    {FRANCOPHONE_AFRICA_COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Téléphone (optionnel)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+225..."
                    className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Adresse email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nom@domaine.com"
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Mot de passe (min. 8 caractères)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-700 bg-[#070D1D] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          {mode === "register" &&
            config.authMode === "server_session" &&
            !config.hasInitialAdmin && (
              <label className="flex items-start gap-2.5 rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/5 p-3 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={claimInitialAdmin}
                  onChange={(e) => setClaimInitialAdmin(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 accent-[#D4AF37]"
                />
                <span>
                  <strong className="text-[#F59E0B]">
                    Initialiser ce compte en tant que Super Administrateur
                  </strong>
                  <span className="mt-0.5 block text-slate-400">
                    Option unique disponible avant la création du premier administrateur de la plateforme.
                  </span>
                </span>
              </label>
            )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-sm font-bold text-[#070D1D] transition hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
          >
            {loading
              ? "Traitement en cours..."
              : mode === "login"
              ? "Accéder à CORIS REACTOR"
              : "Créer mon compte gratuitement"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-5 space-y-2 border-t border-slate-800 pt-4 text-[11px] text-slate-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" />
            <span>
              Inscription gratuite · 0% de commission au lancement · Sans dépôt de fonds.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>
              CORIS REACTOR ne demande jamais vos mots de passe bancaires, clés privées ou seed phrases.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
