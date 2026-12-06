import crypto from "crypto";
import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";

const DATA_DIR = path.resolve(process.cwd(), "data");
const STORE_FILE = path.join(DATA_DIR, "coris_store.json");

// Secret HMAC éphémère ou via env pour les sessions locales (jamais de secret codé en dur)
const PROCESS_SECRET =
  process.env.CORIS_SESSION_SECRET ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  crypto.randomBytes(32).toString("hex");

export const TRANSACTION_STATUSES = [
  "En attente d'acceptation",
  "Accord confirmé",
  "Transfert en cours",
  "Preuve déposée",
  "Réception confirmée",
  "Vérification indépendante",
  "Terminée",
  "Litige ouvert",
  "Annulée",
];

const INITIAL_STARTUPS = [
  {
    id: "startup-reactor",
    slug: "reactor",
    name: "Reactor",
    logo_url: "",
    credit_type: "Crédit interne Reactor ($ Reactor)",
    transfer_conditions:
      "Transfert direct entre comptes Reactor dans l'application officielle Reactor via l'adresse email du destinataire.",
    recipient_identifier_label: "Email du compte Reactor",
    transferability_rules:
      "Seuls les crédits internes Reactor transférables sont éligibles. Les recharges externes en USDT/USDC ne sont jamais automatiquement transférables et aucune conversion directe vers MLC n'existe.",
    allows_internal_p2p: true,
    external_recharge_non_transferable: true,
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: "startup-mlc",
    slug: "mlc",
    name: "MLC",
    logo_url: "",
    credit_type: "Crédit interne MLC ($ MLC)",
    transfer_conditions:
      "Transfert interne direct membre-à-membre dans l'application officielle MLC via l'email du bénéficiaire.",
    recipient_identifier_label: "Email du compte MLC",
    transferability_rules:
      "Valable uniquement pour les crédits internes MLC marqués transférables. Toute recharge externe (USDT/USDC) demeure non transférable sauf mention officielle MLC. Aucun transfert direct MLC -> Reactor.",
    allows_internal_p2p: true,
    external_recharge_non_transferable: true,
    is_active: true,
    created_at: new Date().toISOString(),
  },
];

const INITIAL_SETTINGS = {
  id: "default",
  intermediary_amount_threshold: 1000,
  intermediary_min_tx_threshold: 3,
  max_unverified_amount: 300,
  require_independent_verification_crypto: true,
  commissions_enabled: false,
  commission_rate_percent: 0,
  maintenance_mode: false,
  updated_at: new Date().toISOString(),
};

function ensureLocalStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_FILE)) {
    const initial = {
      profiles: [],
      auth_credentials: {}, // userId -> { salt, hash }
      startups: INITIAL_STARTUPS,
      offers: [],
      transactions: [],
      messages: [],
      intermediaries: [],
      disputes: [],
      settings: INITIAL_SETTINGS,
      audit_logs: [],
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(initial, null, 2), "utf-8");
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.startups) || parsed.startups.length === 0) {
      parsed.startups = INITIAL_STARTUPS;
    }
    if (!parsed.settings) {
      parsed.settings = INITIAL_SETTINGS;
    }
    parsed.profiles = parsed.profiles || [];
    parsed.auth_credentials = parsed.auth_credentials || {};
    parsed.offers = parsed.offers || [];
    parsed.transactions = parsed.transactions || [];
    parsed.messages = parsed.messages || [];
    parsed.intermediaries = parsed.intermediaries || [];
    parsed.disputes = parsed.disputes || [];
    parsed.audit_logs = parsed.audit_logs || [];
    return parsed;
  } catch {
    return {
      profiles: [],
      auth_credentials: {},
      startups: INITIAL_STARTUPS,
      offers: [],
      transactions: [],
      messages: [],
      intermediaries: [],
      disputes: [],
      settings: INITIAL_SETTINGS,
      audit_logs: [],
    };
  }
}

function saveLocalStore(store) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), "utf-8");
}

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const anonKey =
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const configured =
    Boolean(url) &&
    Boolean(anonKey) &&
    !url.includes("your-project.supabase.co");
  return { url, anonKey, serviceRoleKey, configured };
}

function getSupabaseAdminClient() {
  const { url, anonKey, serviceRoleKey, configured } = getSupabaseConfig();
  if (!configured) return null;
  // Les opérations de données CORIS côté serveur exigent la clé service_role.
  // Ne jamais utiliser anonKey ici : elle est soumise aux droits du navigateur/RLS.
  if (!serviceRoleKey) return null;
  try {
    return createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  } catch {
    return null;
  }
}

async function checkSupabaseTablesAvailable(supabase) {
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from("coris_startups")
      .select("id")
      .limit(1);
    return !error;
  } catch {
    return false;
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(
    Buffer.from(derived, "hex"),
    Buffer.from(expectedHash, "hex")
  );
}

function signLocalToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", PROCESS_SECRET)
    .update(data)
    .digest("base64url");
  return `coris.${data}.${sig}`;
}

function verifyLocalToken(token) {
  if (!token || !token.startsWith("coris.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", PROCESS_SECRET)
    .update(data)
    .digest("base64url");
  if (sig.length !== expectedSig.length) return null;
  const ok = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));
  if (!ok) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf-8"));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

// Vérifie les champs pour empêcher la collecte de mots de passe bancaires, clés privées ou seed phrases
function containsForbiddenSecretPromptOrValue(text) {
  if (!text || typeof text !== "string") return false;
  const lower = text.toLowerCase();
  const forbiddenPatterns = [
    /\bseed\s*phrase\b/,
    /\bphrase\s*secr[eè]te\b/,
    /\bmn[eé]monique\b/,
    /\bprivate\s*key\b/,
    /\bcl[eé]\s*priv[eé]e\b/,
    /\bmot\s*de\s*passe\s*bancaire\b/,
    /\bcode\s*pin\b/,
    /\bcvv\b/,
  ];
  return forbiddenPatterns.some((re) => re.test(lower));
}

// Calcul dynamique et prudent de la réputation (Étape 9)
export function computeReputation(profile) {
  const created = profile?.created_at ? new Date(profile.created_at) : new Date();
  const ageDays = Math.max(
    0,
    Math.floor((Date.now() - created.getTime()) / (1000 * 60 * 60 * 24))
  );
  const verifiedTx = Number(profile?.verified_tx_count || 0);
  const disputes = Number(profile?.dispute_count || 0);
  const reports = Number(profile?.reports_count || 0);
  const flags = Number(profile?.suspicious_flags || 0);
  const kycVerified = profile?.kyc_status === "verified";

  let score = 40;
  if (kycVerified) score += 20;
  score += Math.min(25, verifiedTx * 4);
  score += Math.min(15, Math.floor(ageDays / 7) * 3);
  score -= disputes * 15;
  score -= reports * 10;
  score -= flags * 25;
  score = Math.max(0, Math.min(100, score));

  const warnings = [];
  if (!kycVerified) warnings.push("Identité KYC non vérifiée");
  if (ageDays < 7) warnings.push("Compte récent (< 7 jours)");
  if (disputes > 0) warnings.push(`${disputes} litige(s) enregistré(s)`);
  if (reports > 0) warnings.push(`${reports} signalement(s)`);
  if (flags > 0) warnings.push("Activité marquée à surveiller");

  // Jamais de confiance maximale basée uniquement sur le nombre de transactions
  let tier = "Nouveau membre";
  if (flags > 0 || disputes >= 2) {
    tier = "Sous vigilance";
  } else if (
    kycVerified &&
    ageDays >= 14 &&
    verifiedTx >= 5 &&
    disputes === 0 &&
    reports === 0 &&
    flags === 0
  ) {
    tier = "Fiabilité confirmée";
  } else if (kycVerified && verifiedTx >= 2 && disputes === 0) {
    tier = "Profil vérifié";
  } else if (verifiedTx >= 1) {
    tier = "Actif (vérification requise)";
  }

  return {
    score,
    tier,
    account_age_days: ageDays,
    verified_tx_count: verifiedTx,
    dispute_count: disputes,
    reports_count: reports,
    suspicious_flags: flags,
    kyc_verified: kycVerified,
    warnings,
  };
}

function sanitizePublicProfile(profile) {
  if (!profile) return null;
  return {
    id: profile.id,
    full_name: profile.full_name,
    country: profile.country,
    role: profile.role,
    kyc_status: profile.kyc_status,
    is_suspended: Boolean(profile.is_suspended),
    created_at: profile.created_at,
    reputation: computeReputation(profile),
  };
}

function appendLocalAuditLog(store, { actorId, actorEmail, action, targetTable, targetId, metadata }) {
  store.audit_logs.unshift({
    id: `audit-${crypto.randomUUID()}`,
    actor_id: actorId || null,
    actor_email: actorEmail || "",
    action,
    target_table: targetTable,
    target_id: String(targetId || ""),
    metadata: metadata || {},
    created_at: new Date().toISOString(),
  });
  if (store.audit_logs.length > 500) {
    store.audit_logs = store.audit_logs.slice(0, 500);
  }
}

async function resolveCaller(req, store, supabase, useSupabaseTables) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;

  // 1. Token local signé
  if (token.startsWith("coris.")) {
    const payload = verifyLocalToken(token);
    if (!payload?.sub) return null;
    const profile = store.profiles.find((p) => p.id === payload.sub);
    if (!profile) return null;
    return { mode: "local", user: profile };
  }

  // 2. Token JWT Supabase
  if (supabase) {
    try {
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user) return null;
      const sbUser = data.user;

      if (useSupabaseTables) {
        let { data: prof } = await supabase
          .from("coris_profiles")
          .select("*")
          .eq("id", sbUser.id)
          .maybeSingle();

        if (!prof) {
          const { count } = await supabase
            .from("coris_profiles")
            .select("id", { count: "exact", head: true })
            .in("role", ["admin", "super_admin"]);
          const isBootstrapAdmin =
            count === 0 &&
            process.env.CORIS_BOOTSTRAP_ADMIN_EMAIL &&
            sbUser.email?.toLowerCase() ===
              process.env.CORIS_BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

          const newProfile = {
            id: sbUser.id,
            email: sbUser.email || "",
            full_name:
              sbUser.user_metadata?.full_name ||
              (sbUser.email ? sbUser.email.split("@")[0] : "Investisseur"),
            country: sbUser.user_metadata?.country || "Côte d'Ivoire",
            phone: sbUser.user_metadata?.phone || "",
            role: isBootstrapAdmin ? "super_admin" : "member",
            kyc_status: "unverified",
          };
          const { data: inserted } = await supabase
            .from("coris_profiles")
            .insert([newProfile])
            .select()
            .single();
          prof = inserted || newProfile;
        }
        return { mode: "supabase", user: prof };
      }

      // Si Supabase Auth est actif mais que les tables coris_* ne sont pas encore migrées
      let localProf = store.profiles.find((p) => p.id === sbUser.id || p.email === sbUser.email);
      if (!localProf) {
        const hasAdmin = store.profiles.some(
          (p) => p.role === "admin" || p.role === "super_admin"
        );
        const isBootstrapAdmin =
          !hasAdmin &&
          process.env.CORIS_BOOTSTRAP_ADMIN_EMAIL &&
          sbUser.email?.toLowerCase() ===
            process.env.CORIS_BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
        localProf = {
          id: sbUser.id,
          email: sbUser.email || "",
          full_name:
            sbUser.user_metadata?.full_name ||
            (sbUser.email ? sbUser.email.split("@")[0] : "Investisseur"),
          country: sbUser.user_metadata?.country || "Côte d'Ivoire",
          phone: sbUser.user_metadata?.phone || "",
          role: isBootstrapAdmin ? "super_admin" : "member",
          kyc_status: "unverified",
          verified_tx_count: 0,
          dispute_count: 0,
          reports_count: 0,
          suspicious_flags: 0,
          is_suspended: false,
          created_at: new Date().toISOString(),
        };
        store.profiles.push(localProf);
        saveLocalStore(store);
      }
      return { mode: "local", user: localProf };
    } catch {
      return null;
    }
  }
  return null;
}

function isAdminUser(user) {
  return Boolean(
    user &&
      !user.is_suspended &&
      (user.role === "admin" || user.role === "super_admin")
  );
}

function redactTransactionForViewer(tx, viewer, storeOrProfiles, startups) {
  const isSeller = viewer && tx.seller_id === viewer.id;
  const isBuyer = viewer && tx.buyer_id === viewer.id;
  const isAdmin = isAdminUser(viewer);
  const intermediary = storeOrProfiles.intermediaries?.find(
    (i) => i.id === tx.intermediary_id
  );
  const isAssignedIntermediary =
    viewer && intermediary && intermediary.user_id === viewer.id;

  const termsMutuallyConfirmed =
    Boolean(tx.seller_confirmed_terms) && Boolean(tx.buyer_confirmed_terms);

  const sellerProfile = storeOrProfiles.profiles.find((p) => p.id === tx.seller_id);
  const buyerProfile = storeOrProfiles.profiles.find((p) => p.id === tx.buyer_id);
  const sourceStartup = startups.find((s) => s.id === tx.source_startup_id);

  // Règle stricte Étape 6 & 7 : coordonnées révélées uniquement après acceptation & confirmation mutuelle
  const canSeePrivateDetails =
    termsMutuallyConfirmed &&
    (isSeller || isBuyer || isAdmin || isAssignedIntermediary);

  return {
    id: tx.id,
    offer_id: tx.offer_id,
    seller_id: tx.seller_id,
    buyer_id: tx.buyer_id,
    seller_profile: sanitizePublicProfile(sellerProfile),
    buyer_profile: sanitizePublicProfile(buyerProfile),
    intermediary_id: tx.intermediary_id || null,
    intermediary: intermediary || null,
    intermediary_required: Boolean(tx.intermediary_required),
    intermediary_trigger_reason: tx.intermediary_trigger_reason || "",
    intermediary_acknowledged_side: tx.intermediary_acknowledged_side || null,
    exchange_category: tx.exchange_category,
    source_startup_id: tx.source_startup_id,
    source_startup_name: sourceStartup?.name || "Start-up",
    source_amount: Number(tx.source_amount),
    target_asset: tx.target_asset,
    target_amount: Number(tx.target_amount),
    status: tx.status,
    seller_confirmed_terms: Boolean(tx.seller_confirmed_terms),
    buyer_confirmed_terms: Boolean(tx.buyer_confirmed_terms),
    private_space_unlocked: termsMutuallyConfirmed,
    seller_receiving_details: canSeePrivateDetails
      ? tx.seller_receiving_details || {}
      : null,
    buyer_receiving_details: canSeePrivateDetails
      ? tx.buyer_receiving_details || {}
      : null,
    seller_transfer_proof: tx.seller_transfer_proof || null,
    buyer_transfer_proof: tx.buyer_transfer_proof || null,
    seller_received_confirmed: Boolean(tx.seller_received_confirmed),
    buyer_received_confirmed: Boolean(tx.buyer_received_confirmed),
    commission_rate_applied: Number(tx.commission_rate_applied || 0),
    commission_amount: Number(tx.commission_amount || 0),
    created_at: tx.created_at,
    updated_at: tx.updated_at,
  };
}

export default async function corisHandler(req, res) {
  res.setHeader("Content-Type", "application/json");

  const subPath = (req.path || req.url || "").replace(/^\/api\/coris/, "").split("?")[0] || "/";
  const method = req.method.toUpperCase();

  const sbConfig = getSupabaseConfig();
  const supabase = getSupabaseAdminClient();
  const useSupabaseTables = await checkSupabaseTablesAvailable(supabase);
  const store = ensureLocalStore();

  // -------------------------------------------------------------------------
  // 1. CONFIGURATION PUBLIQUE (jamais de SERVICE_ROLE_KEY exposée)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/config") {
    return res.status(200).json({
      platformName: "CORIS REACTOR",
      signature: "Connecter les investisseurs. Faciliter les échanges.",
      supabaseConfigured: sbConfig.configured,
      supabaseUrl: sbConfig.configured ? sbConfig.url : null,
      supabaseAnonKey: sbConfig.configured ? sbConfig.anonKey : null,
      supabaseSchemaReady: useSupabaseTables,
      authMode: sbConfig.configured ? "supabase" : "server_session",
      hasInitialAdmin: store.profiles.some(
        (p) => p.role === "admin" || p.role === "super_admin"
      ),
      transactionStatuses: TRANSACTION_STATUSES,
      settings: {
        intermediary_amount_threshold: store.settings.intermediary_amount_threshold,
        intermediary_min_tx_threshold: store.settings.intermediary_min_tx_threshold,
        max_unverified_amount: store.settings.max_unverified_amount,
        commissions_enabled: Boolean(store.settings.commissions_enabled),
        commission_rate_percent: Number(store.settings.commission_rate_percent || 0),
        maintenance_mode: Boolean(store.settings.maintenance_mode),
      },
    });
  }

  // -------------------------------------------------------------------------
  // 2. AUTHENTIFICATION LOCALE SÉCURISÉE (quand Supabase Auth n'est pas configuré)
  // -------------------------------------------------------------------------
  if (method === "POST" && subPath === "/auth/register") {
    const { email, password, full_name, country, phone, claimInitialAdmin } =
      req.body || {};
    if (!email || !password || !full_name) {
      return res
        .status(400)
        .json({ error: "Email, nom complet et mot de passe requis." });
    }
    if (String(password).length < 8) {
      return res
        .status(400)
        .json({ error: "Le mot de passe doit contenir au moins 8 caractères." });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    if (store.profiles.some((p) => p.email.toLowerCase() === normalizedEmail)) {
      return res
        .status(409)
        .json({ error: "Un compte existe déjà avec cette adresse email." });
    }

    const hasExistingAdmin = store.profiles.some(
      (p) => p.role === "admin" || p.role === "super_admin"
    );
    const assignedRole =
      !hasExistingAdmin && claimInitialAdmin === true ? "super_admin" : "member";

    const id = `user-${crypto.randomUUID()}`;
    const cred = hashPassword(String(password));
    const profile = {
      id,
      email: normalizedEmail,
      full_name: String(full_name).trim(),
      country: String(country || "Côte d'Ivoire").trim(),
      phone: String(phone || "").trim(),
      role: assignedRole,
      kyc_status: "unverified",
      kyc_document_ref: "",
      verified_tx_count: 0,
      dispute_count: 0,
      reports_count: 0,
      suspicious_flags: 0,
      is_suspended: false,
      created_at: new Date().toISOString(),
    };

    store.profiles.push(profile);
    store.auth_credentials[id] = cred;
    appendLocalAuditLog(store, {
      actorId: id,
      actorEmail: normalizedEmail,
      action: assignedRole === "super_admin" ? "REGISTER_INITIAL_ADMIN" : "REGISTER_MEMBER",
      targetTable: "coris_profiles",
      targetId: id,
      metadata: { country: profile.country },
    });
    saveLocalStore(store);

    const token = signLocalToken({
      sub: id,
      email: normalizedEmail,
      role: assignedRole,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });

    return res.status(201).json({
      token,
      user: { ...profile, reputation: computeReputation(profile) },
    });
  }

  if (method === "POST" && subPath === "/auth/login") {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "Email et mot de passe requis." });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const profile = store.profiles.find(
      (p) => p.email.toLowerCase() === normalizedEmail
    );
    const cred = profile ? store.auth_credentials[profile.id] : null;
    if (!profile || !cred || !verifyPassword(String(password), cred.salt, cred.hash)) {
      return res.status(401).json({ error: "Identifiants invalides." });
    }
    if (profile.is_suspended) {
      return res.status(403).json({
        error: "Ce compte est suspendu par l'administration. Contactez l'assistance.",
      });
    }

    const token = signLocalToken({
      sub: profile.id,
      email: profile.email,
      role: profile.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });

    return res.status(200).json({
      token,
      user: { ...profile, reputation: computeReputation(profile) },
    });
  }

  // Résoudre l'utilisateur appelant
  const caller = await resolveCaller(req, store, supabase, useSupabaseTables);
  const currentUser = caller?.user || null;

  if (method === "GET" && subPath === "/auth/me") {
    if (!currentUser) {
      return res.status(401).json({ error: "Non authentifié." });
    }
    return res.status(200).json({
      user: {
        ...currentUser,
        reputation: computeReputation(currentUser),
      },
    });
  }

  // -------------------------------------------------------------------------
  // 3. DONNÉES PUBLIQUES : START-UP & INTERMÉDIAIRES & MARKETPLACE
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/startups") {
    if (useSupabaseTables) {
      const { data } = await supabase
        .from("coris_startups")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: true });
      if (data && data.length > 0) {
        return res.status(200).json({ startups: data });
      }
    }
    return res.status(200).json({
      startups: store.startups.filter((s) => s.is_active),
    });
  }

  if (method === "GET" && subPath === "/intermediaries") {
    const active = store.intermediaries.filter((i) => i.status === "active");
    return res.status(200).json({
      intermediaries: active,
      thresholds: {
        amount_threshold: store.settings.intermediary_amount_threshold,
        min_tx_threshold: store.settings.intermediary_min_tx_threshold,
      },
    });
  }

  if (method === "GET" && subPath === "/offers") {
    const { category, sourceStartupId, soughtAssetType, country } = req.query || {};
    let list = store.offers.filter((o) => o.status === "active");
    if (category) list = list.filter((o) => o.exchange_category === category);
    if (sourceStartupId)
      list = list.filter((o) => o.source_startup_id === sourceStartupId);
    if (soughtAssetType)
      list = list.filter((o) => o.sought_asset_type === soughtAssetType);
    if (country)
      list = list.filter(
        (o) => o.country.toLowerCase() === String(country).toLowerCase()
      );

    // Projection publique stricte : JAMAIS d'email start-up ni de coordonnées bancaires/crypto
    const publicOffers = list
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((o) => {
        const creator = store.profiles.find((p) => p.id === o.creator_id);
        const sourceStartup = store.startups.find((s) => s.id === o.source_startup_id);
        const soughtStartup = o.sought_startup_id
          ? store.startups.find((s) => s.id === o.sought_startup_id)
          : null;
        return {
          id: o.id,
          creator_id: o.creator_id,
          creator: sanitizePublicProfile(creator),
          exchange_category: o.exchange_category,
          source_startup_id: o.source_startup_id,
          source_startup: sourceStartup || null,
          available_amount: Number(o.available_amount),
          sought_asset_type: o.sought_asset_type,
          sought_startup_id: o.sought_startup_id || null,
          sought_startup: soughtStartup || null,
          sought_fiat_currency: o.sought_fiat_currency || "",
          desired_amount: Number(o.desired_amount),
          exchange_rate: o.exchange_rate,
          country: o.country,
          terms: o.terms,
          confirmed_transferable_internal: true,
          status: o.status,
          created_at: o.created_at,
          // Si c'est le créateur lui-même qui consulte, il voit un aperçu masqué de ses propres coordonnées
          is_mine: Boolean(currentUser && o.creator_id === currentUser.id),
        };
      });

    return res.status(200).json({ offers: publicOffers });
  }

  // Statistiques publiques d'accueil
  if (method === "GET" && subPath === "/dashboard-summary") {
    return res.status(200).json({
      activeStartupsCount: store.startups.filter((s) => s.is_active).length,
      activeOffersCount: store.offers.filter((o) => o.status === "active").length,
      completedTransactionsCount: store.transactions.filter(
        (t) => t.status === "Terminée"
      ).length,
      activeIntermediariesCount: store.intermediaries.filter(
        (i) => i.status === "active"
      ).length,
      commissionsEnabled: Boolean(store.settings.commissions_enabled),
      commissionRatePercent: Number(store.settings.commission_rate_percent || 0),
    });
  }

  // -------------------------------------------------------------------------
  // TOUTES LES ROUTES SUIVANTES EXIGENT UNE AUTHENTIFICATION VALIDE
  // -------------------------------------------------------------------------
  if (!currentUser) {
    return res.status(401).json({
      error: "Connexion requise pour accéder à cet espace sécurisé.",
    });
  }
  if (currentUser.is_suspended) {
    return res.status(403).json({
      error: "Votre compte est actuellement suspendu.",
    });
  }

  // -------------------------------------------------------------------------
  // 4. PROFIL & VÉRIFICATION KYC (Étape 7 & 9)
  // -------------------------------------------------------------------------
  if (method === "PATCH" && subPath === "/profile") {
    const { full_name, country, phone } = req.body || {};
    const target = store.profiles.find((p) => p.id === currentUser.id);
    if (!target) return res.status(404).json({ error: "Profil introuvable." });
    if (full_name) target.full_name = String(full_name).trim();
    if (country) target.country = String(country).trim();
    if (phone !== undefined) target.phone = String(phone).trim();
    target.updated_at = new Date().toISOString();
    saveLocalStore(store);
    return res.status(200).json({
      user: { ...target, reputation: computeReputation(target) },
    });
  }

  if (method === "POST" && subPath === "/profile/kyc") {
    const { documentType, documentRef, country } = req.body || {};
    if (!documentType || !documentRef) {
      return res
        .status(400)
        .json({ error: "Type de document et référence requis pour la vérification." });
    }
    const target = store.profiles.find((p) => p.id === currentUser.id);
    if (!target) return res.status(404).json({ error: "Profil introuvable." });
    target.kyc_status = "pending";
    target.kyc_document_ref = `${String(documentType).trim()}: ${String(documentRef).trim()}`;
    if (country) target.country = String(country).trim();
    target.kyc_submitted_at = new Date().toISOString();
    appendLocalAuditLog(store, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "SUBMIT_KYC",
      targetTable: "coris_profiles",
      targetId: currentUser.id,
      metadata: { documentType },
    });
    saveLocalStore(store);
    return res.status(200).json({
      user: { ...target, reputation: computeReputation(target) },
    });
  }

  // -------------------------------------------------------------------------
  // 5. PUBLICATION & GESTION DES OFFRES (Étapes 4, 5, 6)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/my-offers") {
    const mine = store.offers
      .filter((o) => o.creator_id === currentUser.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((o) => {
        const sourceStartup = store.startups.find((s) => s.id === o.source_startup_id);
        const soughtStartup = o.sought_startup_id
          ? store.startups.find((s) => s.id === o.sought_startup_id)
          : null;
        return {
          ...o,
          source_startup: sourceStartup || null,
          sought_startup: soughtStartup || null,
        };
      });
    return res.status(200).json({ offers: mine });
  }

  if (method === "POST" && subPath === "/offers") {
    const {
      exchange_category,
      source_startup_id,
      available_amount,
      sought_asset_type,
      sought_startup_id,
      sought_fiat_currency,
      desired_amount,
      exchange_rate,
      country,
      terms,
      confirmed_transferable_internal,
      private_receiving_details,
    } = req.body || {};

    // Règle impérative Étape 5 : distinction crédits internes transférables vs recharge externe
    if (confirmed_transferable_internal !== true) {
      return res.status(400).json({
        error:
          "Confirmation obligatoire : vous devez attester que vos crédits sont des crédits internes transférables et non une recharge externe USDT/USDC.",
      });
    }

    // Règle impérative Étape 4 : uniquement 2 catégories autorisées
    if (
      exchange_category !== "internal_to_internal" &&
      exchange_category !== "internal_to_external"
    ) {
      return res.status(400).json({
        error:
          "Catégorie d'échange invalide. Seuls les échanges Crédit interne ↔ Crédit interne et Crédit interne ↔ Liquidité externe sont autorisés.",
      });
    }

    const sourceStartup = store.startups.find(
      (s) => s.id === source_startup_id && s.is_active
    );
    if (!sourceStartup || !sourceStartup.allows_internal_p2p) {
      return res.status(400).json({
        error: "Start-up source invalide ou non éligible au P2P interne.",
      });
    }

    const availNum = Number(available_amount);
    const desiredNum = Number(desired_amount);
    if (!Number.isFinite(availNum) || availNum <= 0 || !Number.isFinite(desiredNum) || desiredNum <= 0) {
      return res.status(400).json({ error: "Les montants doivent être strictement positifs." });
    }

    // Plafond pour comptes non vérifiés KYC
    if (
      currentUser.kyc_status !== "verified" &&
      availNum > Number(store.settings.max_unverified_amount || 300)
    ) {
      return res.status(400).json({
        error: `Compte non vérifié KYC : le montant maximum par offre est limité à ${store.settings.max_unverified_amount} $. Complétez votre vérification d'identité dans Profil.`,
      });
    }

    if (exchange_category === "internal_to_internal") {
      if (sought_asset_type !== "STARTUP" || !sought_startup_id) {
        return res.status(400).json({
          error: "Sélectionnez la start-up recherchée pour un échange Crédit interne ↔ Crédit interne.",
        });
      }
      if (sought_startup_id === source_startup_id) {
        return res.status(400).json({
          error: "La start-up recherchée doit être différente de la start-up source.",
        });
      }
      const soughtStartup = store.startups.find(
        (s) => s.id === sought_startup_id && s.is_active
      );
      if (!soughtStartup) {
        return res.status(400).json({ error: "Start-up cible introuvable." });
      }
    } else {
      // internal_to_external : uniquement USDT, USDC ou FIAT
      if (!["USDT", "USDC", "FIAT"].includes(sought_asset_type)) {
        return res.status(400).json({
          error:
            "Liquidité externe autorisée uniquement en USDT, USDC ou Monnaie fiat.",
        });
      }
      if (sought_asset_type === "FIAT" && !sought_fiat_currency) {
        return res.status(400).json({
          error: "Précisez la devise fiat souhaitée (ex: FCFA XOF, FCFA XAF, MAD).",
        });
      }
    }

    const detailsStr = JSON.stringify(private_receiving_details || {});
    if (
      containsForbiddenSecretPromptOrValue(terms) ||
      containsForbiddenSecretPromptOrValue(detailsStr)
    ) {
      return res.status(400).json({
        error:
          "Sécurité : ne saisissez jamais de mot de passe bancaire, clé privée ou seed phrase.",
      });
    }

    if (!private_receiving_details || !private_receiving_details.receiving_target) {
      return res.status(400).json({
        error:
          "Veuillez renseigner vos coordonnées de réception (email start-up cible, adresse USDT/USDC ou coordonnées Mobile Money/bancaires). Elles resteront strictement masquées jusqu'à confirmation mutuelle.",
      });
    }

    const newOffer = {
      id: `offer-${crypto.randomUUID()}`,
      creator_id: currentUser.id,
      exchange_category,
      source_startup_id,
      available_amount: availNum,
      sought_asset_type,
      sought_startup_id:
        exchange_category === "internal_to_internal" ? sought_startup_id : null,
      sought_fiat_currency:
        sought_asset_type === "FIAT" ? String(sought_fiat_currency || "FCFA XOF") : "",
      desired_amount: desiredNum,
      exchange_rate:
        String(exchange_rate || "").trim() ||
        `1 ${sourceStartup.name} = ${(desiredNum / availNum).toFixed(4)}`,
      country: String(country || currentUser.country || "Côte d'Ivoire").trim(),
      terms: String(terms || "").trim(),
      confirmed_transferable_internal: true,
      private_receiving_details: {
        receiving_target: String(private_receiving_details.receiving_target).trim(),
        network_or_channel: String(
          private_receiving_details.network_or_channel || ""
        ).trim(),
        note: String(private_receiving_details.note || "").trim(),
      },
      status: "active",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    store.offers.unshift(newOffer);
    appendLocalAuditLog(store, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "CREATE_OFFER",
      targetTable: "coris_offers",
      targetId: newOffer.id,
      metadata: {
        exchange_category,
        source_startup: sourceStartup.name,
        available_amount: availNum,
        sought_asset_type,
      },
    });
    saveLocalStore(store);

    return res.status(201).json({ offer: newOffer });
  }

  if (method === "PATCH" && subPath.startsWith("/offers/")) {
    const offerId = subPath.split("/")[2];
    const offer = store.offers.find((o) => o.id === offerId);
    if (!offer) return res.status(404).json({ error: "Offre introuvable." });
    if (offer.creator_id !== currentUser.id && !isAdminUser(currentUser)) {
      return res.status(403).json({ error: "Action non autorisée." });
    }
    const { status } = req.body || {};
    if (status && ["active", "paused", "closed"].includes(status)) {
      offer.status = status;
      offer.updated_at = new Date().toISOString();
      saveLocalStore(store);
    }
    return res.status(200).json({ offer });
  }

  // -------------------------------------------------------------------------
  // 6. TRANSACTIONS P2P : ACCEPTATION, ESPACE PRIVÉ, PREUVES, CONFIRMATION (Étapes 7, 8, 10)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/transactions") {
    const mine = store.transactions
      .filter((t) => {
        const intermediary = store.intermediaries.find(
          (i) => i.id === t.intermediary_id
        );
        return (
          t.seller_id === currentUser.id ||
          t.buyer_id === currentUser.id ||
          (intermediary && intermediary.user_id === currentUser.id) ||
          isAdminUser(currentUser)
        );
      })
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
      .map((t) => redactTransactionForViewer(t, currentUser, store, store.startups));

    return res.status(200).json({ transactions: mine });
  }

  if (method === "POST" && subPath === "/transactions") {
    const { offer_id, buyer_receiving_target, buyer_receiving_note } = req.body || {};
    const offer = store.offers.find((o) => o.id === offer_id && o.status === "active");
    if (!offer) {
      return res
        .status(404)
        .json({ error: "Offre introuvable ou déjà en cours de traitement." });
    }
    if (offer.creator_id === currentUser.id) {
      return res
        .status(400)
        .json({ error: "Vous ne pouvez pas accepter votre propre offre." });
    }
    if (!buyer_receiving_target || !String(buyer_receiving_target).trim()) {
      return res.status(400).json({
        error:
          "Renseignez votre identifiant de réception (ex: email de votre compte start-up) pour recevoir les crédits internes.",
      });
    }
    if (containsForbiddenSecretPromptOrValue(buyer_receiving_target)) {
      return res.status(400).json({
        error: "Ne saisissez jamais de mot de passe ou clé privée.",
      });
    }

    const seller = store.profiles.find((p) => p.id === offer.creator_id);
    const sourceStartup = store.startups.find((s) => s.id === offer.source_startup_id);
    const soughtStartup = offer.sought_startup_id
      ? store.startups.find((s) => s.id === offer.sought_startup_id)
      : null;

    // Évaluation automatique des seuils pour intermédiaire (Étape 8)
    const amountThreshold = Number(
      store.settings.intermediary_amount_threshold || 1000
    );
    const minTxThreshold = Number(
      store.settings.intermediary_min_tx_threshold || 3
    );
    const triggers = [];
    if (Number(offer.available_amount) >= amountThreshold) {
      triggers.push(`Montant >= ${amountThreshold} $`);
    }
    if (
      Number(seller?.verified_tx_count || 0) < minTxThreshold ||
      Number(currentUser.verified_tx_count || 0) < minTxThreshold
    ) {
      triggers.push(`Historique inférieur à ${minTxThreshold} transactions vérifiées`);
    }
    if (
      Number(seller?.suspicious_flags || 0) > 0 ||
      Number(currentUser.suspicious_flags || 0) > 0 ||
      Number(seller?.dispute_count || 0) > 0
    ) {
      triggers.push("Vigilance de risque détectée");
    }

    const intermediaryRequired = triggers.length > 0;
    const activeIntermediary = intermediaryRequired
      ? store.intermediaries.find(
          (i) => i.status === "active" && i.kyc_verified
        ) || null
      : null;

    const commissionRate = store.settings.commissions_enabled
      ? Number(store.settings.commission_rate_percent || 0)
      : 0;
    const commissionAmount = Number(
      ((Number(offer.available_amount) * commissionRate) / 100).toFixed(2)
    );

    const targetAssetLabel =
      offer.exchange_category === "internal_to_internal"
        ? soughtStartup?.name || "Start-up cible"
        : offer.sought_asset_type === "FIAT"
        ? `Fiat (${offer.sought_fiat_currency || "FCFA"})`
        : offer.sought_asset_type;

    const newTx = {
      id: `tx-${crypto.randomUUID()}`,
      offer_id: offer.id,
      seller_id: offer.creator_id,
      buyer_id: currentUser.id,
      intermediary_id: activeIntermediary?.id || null,
      intermediary_required: intermediaryRequired,
      intermediary_trigger_reason: triggers.join(" · "),
      intermediary_acknowledged_side: null,
      exchange_category: offer.exchange_category,
      source_startup_id: offer.source_startup_id,
      source_amount: Number(offer.available_amount),
      target_asset: targetAssetLabel,
      target_amount: Number(offer.desired_amount),
      status: "En attente d'acceptation",
      seller_confirmed_terms: false,
      buyer_confirmed_terms: true,
      seller_receiving_details: offer.private_receiving_details,
      buyer_receiving_details: {
        receiving_target: String(buyer_receiving_target).trim(),
        startup_label: sourceStartup?.recipient_identifier_label || "Email start-up",
        note: String(buyer_receiving_note || "").trim(),
      },
      seller_transfer_proof: null,
      buyer_transfer_proof: null,
      seller_received_confirmed: false,
      buyer_received_confirmed: false,
      commission_rate_applied: commissionRate,
      commission_amount: commissionAmount,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    offer.status = "matched";
    offer.updated_at = new Date().toISOString();
    store.transactions.unshift(newTx);

    // Message système d'ouverture
    store.messages.push({
      id: `msg-${crypto.randomUUID()}`,
      transaction_id: newTx.id,
      offer_id: offer.id,
      sender_id: currentUser.id,
      recipient_id: offer.creator_id,
      body: `Proposition d'échange ouverte pour ${offer.available_amount} $ ${sourceStartup?.name || ""} contre ${offer.desired_amount} ${targetAssetLabel}. En attente de confirmation mutuelle des conditions.`,
      message_type: "system",
      created_at: new Date().toISOString(),
    });

    saveLocalStore(store);

    return res.status(201).json({
      transaction: redactTransactionForViewer(newTx, currentUser, store, store.startups),
    });
  }

  if (method === "POST" && subPath.match(/^\/transactions\/[^/]+\/confirm-terms$/)) {
    const txId = subPath.split("/")[2];
    const tx = store.transactions.find((t) => t.id === txId);
    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });
    if (tx.seller_id !== currentUser.id && tx.buyer_id !== currentUser.id) {
      return res.status(403).json({ error: "Accès refusé." });
    }
    if (tx.status === "Annulée" || tx.status === "Terminée") {
      return res.status(400).json({ error: "Transaction déjà clôturée." });
    }

    if (tx.seller_id === currentUser.id) tx.seller_confirmed_terms = true;
    if (tx.buyer_id === currentUser.id) tx.buyer_confirmed_terms = true;

    if (tx.seller_confirmed_terms && tx.buyer_confirmed_terms) {
      tx.status = "Accord confirmé";
      store.messages.push({
        id: `msg-${crypto.randomUUID()}`,
        transaction_id: tx.id,
        offer_id: tx.offer_id,
        sender_id: currentUser.id,
        recipient_id:
          currentUser.id === tx.seller_id ? tx.buyer_id : tx.seller_id,
        body: "Accord confirmé par les deux membres. L'espace privé de transaction et les coordonnées de réception sont maintenant déverrouillés. CORIS REACTOR ne détient aucun fonds.",
        message_type: "system",
        created_at: new Date().toISOString(),
      });
    }
    tx.updated_at = new Date().toISOString();
    saveLocalStore(store);
    return res.status(200).json({
      transaction: redactTransactionForViewer(tx, currentUser, store, store.startups),
    });
  }

  if (method === "POST" && subPath.match(/^\/transactions\/[^/]+\/start-transfer$/)) {
    const txId = subPath.split("/")[2];
    const tx = store.transactions.find((t) => t.id === txId);
    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });
    if (tx.seller_id !== currentUser.id && tx.buyer_id !== currentUser.id) {
      return res.status(403).json({ error: "Accès refusé." });
    }
    if (!tx.seller_confirmed_terms || !tx.buyer_confirmed_terms) {
      return res
        .status(400)
        .json({ error: "La confirmation mutuelle est requise avant tout transfert." });
    }
    tx.status = "Transfert en cours";
    tx.updated_at = new Date().toISOString();
    saveLocalStore(store);
    return res.status(200).json({
      transaction: redactTransactionForViewer(tx, currentUser, store, store.startups),
    });
  }

  if (method === "POST" && subPath.match(/^\/transactions\/[^/]+\/submit-proof$/)) {
    const txId = subPath.split("/")[2];
    const tx = store.transactions.find((t) => t.id === txId);
    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });
    const isSeller = tx.seller_id === currentUser.id;
    const isBuyer = tx.buyer_id === currentUser.id;
    if (!isSeller && !isBuyer) {
      return res.status(403).json({ error: "Accès refusé." });
    }
    if (!tx.seller_confirmed_terms || !tx.buyer_confirmed_terms) {
      return res
        .status(400)
        .json({ error: "L'accord doit être confirmé avant de déposer une preuve." });
    }

    const body = req.body || {};
    if (containsForbiddenSecretPromptOrValue(JSON.stringify(body))) {
      return res.status(400).json({
        error:
          "Sécurité : ne déposez jamais de mot de passe, clé privée ou phrase secrète.",
      });
    }

    // Déterminer si la jambe envoyée par ce membre est crypto externe
    const isCryptoLeg =
      isBuyer &&
      tx.exchange_category === "internal_to_external" &&
      (tx.target_asset === "USDT" || tx.target_asset === "USDC");

    let proofRecord;
    if (isCryptoLeg) {
      const {
        txid,
        network,
        tokenContract,
        recipientAddress,
        amountSent,
        confirmations,
        note,
      } = body;
      if (!txid || !network || !recipientAddress || !amountSent) {
        return res.status(400).json({
          error:
            "Pour un transfert crypto (USDT/USDC), renseignez obligatoirement : TXID, réseau, adresse destinataire et montant.",
        });
      }
      proofRecord = {
        kind: "crypto",
        txid: String(txid).trim(),
        network: String(network).trim(),
        tokenContract: String(tokenContract || "Contrat officiel du réseau").trim(),
        recipientAddress: String(recipientAddress).trim(),
        amountSent: Number(amountSent),
        confirmations: Number(confirmations || 0),
        note: String(note || "").trim(),
        verificationNotice:
          "Déclaré par l'expéditeur — Vérification indépendante requise sur explorateur blockchain (aucune capture n'est considérée comme preuve vérifiée).",
        submittedAt: new Date().toISOString(),
        submittedBy: currentUser.id,
      };
    } else {
      const { reference, channel, amountSent, note } = body;
      if (!reference || !amountSent) {
        return res.status(400).json({
          error:
            "Renseignez la référence de transfert et le montant envoyé.",
        });
      }
      proofRecord = {
        kind: isSeller || tx.exchange_category === "internal_to_internal" ? "startup_internal" : "fiat",
        reference: String(reference).trim(),
        channel: String(channel || "Application officielle / Compte bénéficiaire").trim(),
        amountSent: Number(amountSent),
        note: String(note || "").trim(),
        verificationNotice:
          "Déclaration soumise — Le bénéficiaire doit vérifier la réception effective directement dans son application officielle ou compte bancaire.",
        submittedAt: new Date().toISOString(),
        submittedBy: currentUser.id,
      };
    }

    if (isSeller) tx.seller_transfer_proof = proofRecord;
    if (isBuyer) tx.buyer_transfer_proof = proofRecord;

    tx.status = "Preuve déposée";
    tx.updated_at = new Date().toISOString();
    saveLocalStore(store);
    return res.status(200).json({
      transaction: redactTransactionForViewer(tx, currentUser, store, store.startups),
    });
  }

  if (method === "POST" && subPath.match(/^\/transactions\/[^/]+\/confirm-receipt$/)) {
    const txId = subPath.split("/")[2];
    const tx = store.transactions.find((t) => t.id === txId);
    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });
    const isSeller = tx.seller_id === currentUser.id;
    const isBuyer = tx.buyer_id === currentUser.id;
    if (!isSeller && !isBuyer) {
      return res.status(403).json({ error: "Accès refusé." });
    }
    const { verifiedDirectly } = req.body || {};
    if (verifiedDirectly !== true) {
      return res.status(400).json({
        error:
          "Vous devez confirmer avoir vérifié la réception réelle directement dans votre application start-up ou compte.",
      });
    }

    // Le vendeur reçoit le paiement de l'acheteur ; l'acheteur reçoit les crédits internes du vendeur
    if (isSeller) tx.seller_received_confirmed = true;
    if (isBuyer) tx.buyer_received_confirmed = true;

    if (tx.seller_received_confirmed && tx.buyer_received_confirmed) {
      const requiresIndependent =
        Boolean(store.settings.require_independent_verification_crypto) &&
        tx.exchange_category === "internal_to_external" &&
        (tx.target_asset === "USDT" || tx.target_asset === "USDC") &&
        tx.intermediary_required;

      if (requiresIndependent) {
        tx.status = "Vérification indépendante";
      } else {
        tx.status = "Terminée";
        // Clôturer l'offre & incrémenter les compteurs vérifiés
        const offer = store.offers.find((o) => o.id === tx.offer_id);
        if (offer) offer.status = "closed";
        const seller = store.profiles.find((p) => p.id === tx.seller_id);
        const buyer = store.profiles.find((p) => p.id === tx.buyer_id);
        if (seller) seller.verified_tx_count = Number(seller.verified_tx_count || 0) + 1;
        if (buyer) buyer.verified_tx_count = Number(buyer.verified_tx_count || 0) + 1;
        if (tx.intermediary_id) {
          const inter = store.intermediaries.find((i) => i.id === tx.intermediary_id);
          if (inter) {
            inter.completed_interventions = Number(inter.completed_interventions || 0) + 1;
          }
        }
      }
    } else {
      tx.status = "Réception confirmée";
    }

    tx.updated_at = new Date().toISOString();
    saveLocalStore(store);
    return res.status(200).json({
      transaction: redactTransactionForViewer(tx, currentUser, store, store.startups),
    });
  }

  // Garde-fou Étape 8 : un intermédiaire ne peut JAMAIS valider unilatéralement les 2 côtés
  if (
    method === "POST" &&
    subPath.match(/^\/transactions\/[^/]+\/intermediary-acknowledge$/)
  ) {
    const txId = subPath.split("/")[2];
    const tx = store.transactions.find((t) => t.id === txId);
    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });

    const intermediary = store.intermediaries.find(
      (i) => i.id === tx.intermediary_id && i.user_id === currentUser.id
    );
    if (!intermediary && !isAdminUser(currentUser)) {
      return res.status(403).json({
        error: "Seul l'intermédiaire reconnu assigné peut intervenir ici.",
      });
    }
    const { side, note } = req.body || {};
    if (side !== "seller" && side !== "buyer") {
      return res.status(400).json({ error: "Précisez le côté vérifié ('seller' ou 'buyer')." });
    }
    if (
      tx.intermediary_acknowledged_side &&
      tx.intermediary_acknowledged_side !== side
    ) {
      return res.status(403).json({
        error:
          "Règle de sécurité CORIS REACTOR : un intermédiaire ne peut jamais valider unilatéralement les deux côtés d'une transaction.",
      });
    }
    tx.intermediary_acknowledged_side = side;
    tx.updated_at = new Date().toISOString();

    if (note) {
      store.messages.push({
        id: `msg-${crypto.randomUUID()}`,
        transaction_id: tx.id,
        offer_id: tx.offer_id,
        sender_id: currentUser.id,
        recipient_id: tx.seller_id,
        body: `[Médiation Intermédiaire — Côté ${side === "seller" ? "Vendeur" : "Acheteur"}] ${String(note).trim()}`,
        message_type: "mediation",
        created_at: new Date().toISOString(),
      });
    }

    appendLocalAuditLog(store, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "INTERMEDIARY_SIDE_ACK",
      targetTable: "coris_transactions",
      targetId: tx.id,
      metadata: { side },
    });
    saveLocalStore(store);

    return res.status(200).json({
      transaction: redactTransactionForViewer(tx, currentUser, store, store.startups),
    });
  }

  if (method === "POST" && subPath.match(/^\/transactions\/[^/]+\/cancel$/)) {
    const txId = subPath.split("/")[2];
    const tx = store.transactions.find((t) => t.id === txId);
    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });
    if (
      tx.seller_id !== currentUser.id &&
      tx.buyer_id !== currentUser.id &&
      !isAdminUser(currentUser)
    ) {
      return res.status(403).json({ error: "Accès refusé." });
    }
    if (tx.status === "Terminée") {
      return res
        .status(400)
        .json({ error: "Impossible d'annuler une transaction terminée." });
    }
    tx.status = "Annulée";
    tx.updated_at = new Date().toISOString();
    const offer = store.offers.find((o) => o.id === tx.offer_id);
    if (offer && offer.status === "matched") {
      offer.status = "active";
    }
    saveLocalStore(store);
    return res.status(200).json({
      transaction: redactTransactionForViewer(tx, currentUser, store, store.startups),
    });
  }

  // -------------------------------------------------------------------------
  // 7. MESSAGERIE ENTRE MEMBRES (Module 6)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/messages") {
    const { transactionId } = req.query || {};
    let msgs = store.messages.filter(
      (m) =>
        m.sender_id === currentUser.id ||
        m.recipient_id === currentUser.id ||
        isAdminUser(currentUser)
    );
    if (transactionId) {
      msgs = msgs.filter((m) => m.transaction_id === transactionId);
    }
    const enriched = msgs
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      .map((m) => {
        const sender = store.profiles.find((p) => p.id === m.sender_id);
        const recipient = store.profiles.find((p) => p.id === m.recipient_id);
        return {
          ...m,
          sender_name: sender?.full_name || "Membre",
          recipient_name: recipient?.full_name || "Membre",
        };
      });
    return res.status(200).json({ messages: enriched });
  }

  if (method === "POST" && subPath === "/messages") {
    const { transaction_id, offer_id, recipient_id, body } = req.body || {};
    if (!recipient_id || !body || !String(body).trim()) {
      return res.status(400).json({ error: "Destinataire et message requis." });
    }
    if (containsForbiddenSecretPromptOrValue(body)) {
      return res.status(400).json({
        error:
          "Sécurité : ne partagez jamais de mot de passe bancaire, clé privée ou seed phrase dans la messagerie.",
      });
    }
    const newMsg = {
      id: `msg-${crypto.randomUUID()}`,
      transaction_id: transaction_id || null,
      offer_id: offer_id || null,
      sender_id: currentUser.id,
      recipient_id,
      body: String(body).trim(),
      message_type: "member",
      created_at: new Date().toISOString(),
    };
    store.messages.push(newMsg);
    saveLocalStore(store);
    return res.status(201).json({ message: newMsg });
  }

  // -------------------------------------------------------------------------
  // 8. ASSISTANCE, LITIGES & SIGNALEMENTS (Module 9)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/disputes") {
    const visible = store.disputes
      .filter(
        (d) =>
          d.reporter_id === currentUser.id ||
          d.target_user_id === currentUser.id ||
          isAdminUser(currentUser)
      )
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return res.status(200).json({ disputes: visible });
  }

  if (method === "POST" && subPath === "/disputes") {
    const { transaction_id, target_user_id, kind, reason, details } = req.body || {};
    if (!reason || !details) {
      return res
        .status(400)
        .json({ error: "Le motif et la description détaillée sont requis." });
    }
    const normalizedKind = kind === "report" ? "report" : "dispute";
    const newDispute = {
      id: `disp-${crypto.randomUUID()}`,
      transaction_id: transaction_id || null,
      reporter_id: currentUser.id,
      reporter_name: currentUser.full_name,
      target_user_id: target_user_id || null,
      kind: normalizedKind,
      reason: String(reason).trim(),
      details: String(details).trim(),
      status: "open",
      admin_resolution: "",
      resolved_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (transaction_id && normalizedKind === "dispute") {
      const tx = store.transactions.find((t) => t.id === transaction_id);
      if (
        tx &&
        (tx.seller_id === currentUser.id || tx.buyer_id === currentUser.id) &&
        tx.status !== "Terminée"
      ) {
        tx.status = "Litige ouvert";
        tx.updated_at = new Date().toISOString();
      }
    }

    if (target_user_id) {
      const targetUser = store.profiles.find((p) => p.id === target_user_id);
      if (targetUser) {
        if (normalizedKind === "report") {
          targetUser.reports_count = Number(targetUser.reports_count || 0) + 1;
        } else {
          targetUser.dispute_count = Number(targetUser.dispute_count || 0) + 1;
        }
      }
    }

    store.disputes.unshift(newDispute);
    appendLocalAuditLog(store, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: normalizedKind === "report" ? "CREATE_REPORT" : "OPEN_DISPUTE",
      targetTable: "coris_disputes",
      targetId: newDispute.id,
      metadata: { reason: newDispute.reason, transaction_id },
    });
    saveLocalStore(store);
    return res.status(201).json({ dispute: newDispute });
  }

  // -------------------------------------------------------------------------
  // 9. ADMINISTRATION COMPLÈTE & CONTRÔLE D'ACCÈS SERVEUR (Module 10)
  // -------------------------------------------------------------------------
  if (subPath.startsWith("/admin")) {
    if (!isAdminUser(currentUser)) {
      return res.status(403).json({
        error: "Accès refusé. Privilèges administrateur requis.",
      });
    }

    if (method === "GET" && subPath === "/admin/overview") {
      return res.status(200).json({
        members: store.profiles.map((p) => ({
          ...p,
          reputation: computeReputation(p),
        })),
        startups: store.startups,
        offers: store.offers.map((o) => ({
          ...o,
          source_startup:
            store.startups.find((s) => s.id === o.source_startup_id) || null,
          sought_startup: o.sought_startup_id
            ? store.startups.find((s) => s.id === o.sought_startup_id) || null
            : null,
          creator: sanitizePublicProfile(
            store.profiles.find((p) => p.id === o.creator_id)
          ),
        })),
        transactions: store.transactions.map((t) =>
          redactTransactionForViewer(t, currentUser, store, store.startups)
        ),
        intermediaries: store.intermediaries,
        disputes: store.disputes,
        settings: store.settings,
        audit_logs: store.audit_logs.slice(0, 100),
      });
    }

    // Gérer les membres & vérifications KYC
    if (method === "PATCH" && subPath.match(/^\/admin\/members\/[^/]+$/)) {
      const memberId = subPath.split("/")[3];
      const member = store.profiles.find((p) => p.id === memberId);
      if (!member) return res.status(404).json({ error: "Membre introuvable." });

      const { kyc_status, is_suspended, role, suspicious_flags } = req.body || {};
      if (kyc_status && ["unverified", "pending", "verified", "rejected"].includes(kyc_status)) {
        member.kyc_status = kyc_status;
      }
      if (typeof is_suspended === "boolean") {
        if (member.id === currentUser.id && is_suspended) {
          return res
            .status(400)
            .json({ error: "Vous ne pouvez pas suspendre votre propre compte." });
        }
        member.is_suspended = is_suspended;
      }
      if (role && ["member", "intermediary", "admin", "super_admin"].includes(role)) {
        member.role = role;
      }
      if (typeof suspicious_flags === "number" && suspicious_flags >= 0) {
        member.suspicious_flags = suspicious_flags;
      }
      member.updated_at = new Date().toISOString();

      appendLocalAuditLog(store, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_UPDATE_MEMBER",
        targetTable: "coris_profiles",
        targetId: memberId,
        metadata: { kyc_status, is_suspended, role, suspicious_flags },
      });
      saveLocalStore(store);
      return res.status(200).json({
        member: { ...member, reputation: computeReputation(member) },
      });
    }

    // Ajouter ou modifier une start-up (extensible au-delà de Reactor et MLC)
    if (method === "POST" && subPath === "/admin/startups") {
      const {
        name,
        slug,
        logo_url,
        credit_type,
        transfer_conditions,
        recipient_identifier_label,
        transferability_rules,
      } = req.body || {};
      if (!name || !credit_type || !transfer_conditions || !transferability_rules) {
        return res.status(400).json({
          error:
            "Nom, type de crédit interne, conditions de transfert et règles de transférabilité sont requis.",
        });
      }
      const computedSlug = String(slug || name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");
      if (store.startups.some((s) => s.slug === computedSlug)) {
        return res
          .status(409)
          .json({ error: "Une start-up avec cet identifiant existe déjà." });
      }
      const newStartup = {
        id: `startup-${computedSlug}-${Date.now()}`,
        slug: computedSlug,
        name: String(name).trim(),
        logo_url: String(logo_url || "").trim(),
        credit_type: String(credit_type).trim(),
        transfer_conditions: String(transfer_conditions).trim(),
        recipient_identifier_label: String(
          recipient_identifier_label || `Email du compte ${name}`
        ).trim(),
        transferability_rules: String(transferability_rules).trim(),
        allows_internal_p2p: true,
        external_recharge_non_transferable: true,
        is_active: true,
        created_at: new Date().toISOString(),
      };
      store.startups.push(newStartup);
      appendLocalAuditLog(store, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_CREATE_STARTUP",
        targetTable: "coris_startups",
        targetId: newStartup.id,
        metadata: { name: newStartup.name },
      });
      saveLocalStore(store);
      return res.status(201).json({ startup: newStartup });
    }

    if (method === "PATCH" && subPath.match(/^\/admin\/startups\/[^/]+$/)) {
      const startupId = subPath.split("/")[3];
      const startup = store.startups.find((s) => s.id === startupId);
      if (!startup) return res.status(404).json({ error: "Start-up introuvable." });

      const fields = [
        "name",
        "logo_url",
        "credit_type",
        "transfer_conditions",
        "recipient_identifier_label",
        "transferability_rules",
        "is_active",
        "allows_internal_p2p",
      ];
      for (const f of fields) {
        if (req.body && req.body[f] !== undefined) {
          startup[f] = req.body[f];
        }
      }
      startup.updated_at = new Date().toISOString();
      appendLocalAuditLog(store, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_UPDATE_STARTUP",
        targetTable: "coris_startups",
        targetId: startupId,
        metadata: { name: startup.name, is_active: startup.is_active },
      });
      saveLocalStore(store);
      return res.status(200).json({ startup });
    }

    // Modération des offres
    if (method === "PATCH" && subPath.match(/^\/admin\/offers\/[^/]+$/)) {
      const offerId = subPath.split("/")[3];
      const offer = store.offers.find((o) => o.id === offerId);
      if (!offer) return res.status(404).json({ error: "Offre introuvable." });
      const { status } = req.body || {};
      if (status && ["active", "paused", "closed", "flagged"].includes(status)) {
        offer.status = status;
        offer.updated_at = new Date().toISOString();
        appendLocalAuditLog(store, {
          actorId: currentUser.id,
          actorEmail: currentUser.email,
          action: "ADMIN_MODERATE_OFFER",
          targetTable: "coris_offers",
          targetId: offerId,
          metadata: { status },
        });
        saveLocalStore(store);
      }
      return res.status(200).json({ offer });
    }

    // Supervision des transactions
    if (method === "PATCH" && subPath.match(/^\/admin\/transactions\/[^/]+$/)) {
      const txId = subPath.split("/")[3];
      const tx = store.transactions.find((t) => t.id === txId);
      if (!tx) return res.status(404).json({ error: "Transaction introuvable." });

      const { status, intermediary_id } = req.body || {};
      if (intermediary_id !== undefined) {
        tx.intermediary_id = intermediary_id || null;
      }
      if (status && TRANSACTION_STATUSES.includes(status)) {
        const previousStatus = tx.status;
        tx.status = status;
        if (status === "Terminée" && previousStatus !== "Terminée") {
          const offer = store.offers.find((o) => o.id === tx.offer_id);
          if (offer) offer.status = "closed";
          const seller = store.profiles.find((p) => p.id === tx.seller_id);
          const buyer = store.profiles.find((p) => p.id === tx.buyer_id);
          if (seller) seller.verified_tx_count = Number(seller.verified_tx_count || 0) + 1;
          if (buyer) buyer.verified_tx_count = Number(buyer.verified_tx_count || 0) + 1;
        }
      }
      tx.updated_at = new Date().toISOString();
      appendLocalAuditLog(store, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_UPDATE_TRANSACTION",
        targetTable: "coris_transactions",
        targetId: txId,
        metadata: { status: tx.status, intermediary_id: tx.intermediary_id },
      });
      saveLocalStore(store);
      return res.status(200).json({
        transaction: redactTransactionForViewer(tx, currentUser, store, store.startups),
      });
    }

    // Gestion des intermédiaires reconnus (Étape 8)
    if (method === "POST" && subPath === "/admin/intermediaries") {
      const { full_name, email, country, specialty, max_recommended_amount, kyc_verified, notes } =
        req.body || {};
      if (!full_name || !email || !country) {
        return res
          .status(400)
          .json({ error: "Nom complet, email et pays requis pour l'intermédiaire." });
      }
      const linkedProfile = store.profiles.find(
        (p) => p.email.toLowerCase() === String(email).trim().toLowerCase()
      );
      const newIntermediary = {
        id: `inter-${crypto.randomUUID()}`,
        user_id: linkedProfile?.id || null,
        full_name: String(full_name).trim(),
        email: String(email).trim().toLowerCase(),
        country: String(country).trim(),
        specialty: String(specialty || "Médiation P2P start-up & liquidités").trim(),
        kyc_verified: Boolean(kyc_verified),
        status: kyc_verified ? "active" : "pending",
        max_recommended_amount: Number(max_recommended_amount || 5000),
        completed_interventions: 0,
        notes: String(notes || "").trim(),
        created_at: new Date().toISOString(),
      };
      if (linkedProfile && linkedProfile.role === "member") {
        linkedProfile.role = "intermediary";
      }
      store.intermediaries.push(newIntermediary);
      appendLocalAuditLog(store, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_ADD_INTERMEDIARY",
        targetTable: "coris_intermediaries",
        targetId: newIntermediary.id,
        metadata: { full_name: newIntermediary.full_name, kyc_verified: newIntermediary.kyc_verified },
      });
      saveLocalStore(store);
      return res.status(201).json({ intermediary: newIntermediary });
    }

    if (method === "PATCH" && subPath.match(/^\/admin\/intermediaries\/[^/]+$/)) {
      const interId = subPath.split("/")[3];
      const inter = store.intermediaries.find((i) => i.id === interId);
      if (!inter) return res.status(404).json({ error: "Intermédiaire introuvable." });
      const { status, kyc_verified, max_recommended_amount, notes } = req.body || {};
      if (status && ["pending", "active", "suspended"].includes(status)) {
        inter.status = status;
      }
      if (typeof kyc_verified === "boolean") inter.kyc_verified = kyc_verified;
      if (typeof max_recommended_amount === "number") {
        inter.max_recommended_amount = max_recommended_amount;
      }
      if (notes !== undefined) inter.notes = String(notes);
      inter.updated_at = new Date().toISOString();
      appendLocalAuditLog(store, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_UPDATE_INTERMEDIARY",
        targetTable: "coris_intermediaries",
        targetId: interId,
        metadata: { status: inter.status, kyc_verified: inter.kyc_verified },
      });
      saveLocalStore(store);
      return res.status(200).json({ intermediary: inter });
    }

    // Résolution des litiges & signalements
    if (method === "PATCH" && subPath.match(/^\/admin\/disputes\/[^/]+$/)) {
      const dispId = subPath.split("/")[3];
      const disp = store.disputes.find((d) => d.id === dispId);
      if (!disp) return res.status(404).json({ error: "Dossier introuvable." });
      const { status, admin_resolution } = req.body || {};
      if (status && ["open", "investigating", "resolved", "dismissed"].includes(status)) {
        disp.status = status;
      }
      if (admin_resolution !== undefined) {
        disp.admin_resolution = String(admin_resolution).trim();
      }
      disp.resolved_by = currentUser.id;
      disp.updated_at = new Date().toISOString();
      appendLocalAuditLog(store, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_RESOLVE_DISPUTE",
        targetTable: "coris_disputes",
        targetId: dispId,
        metadata: { status: disp.status },
      });
      saveLocalStore(store);
      return res.status(200).json({ dispute: disp });
    }

    // Paramètres de sécurité & commissions (Étapes 8, 10, 11)
    if (method === "PUT" && subPath === "/admin/settings") {
      const {
        intermediary_amount_threshold,
        intermediary_min_tx_threshold,
        max_unverified_amount,
        require_independent_verification_crypto,
        commissions_enabled,
        commission_rate_percent,
        maintenance_mode,
      } = req.body || {};

      if (typeof intermediary_amount_threshold === "number" && intermediary_amount_threshold >= 0) {
        store.settings.intermediary_amount_threshold = intermediary_amount_threshold;
      }
      if (typeof intermediary_min_tx_threshold === "number" && intermediary_min_tx_threshold >= 0) {
        store.settings.intermediary_min_tx_threshold = intermediary_min_tx_threshold;
      }
      if (typeof max_unverified_amount === "number" && max_unverified_amount >= 0) {
        store.settings.max_unverified_amount = max_unverified_amount;
      }
      if (typeof require_independent_verification_crypto === "boolean") {
        store.settings.require_independent_verification_crypto =
          require_independent_verification_crypto;
      }
      if (typeof commissions_enabled === "boolean") {
        store.settings.commissions_enabled = commissions_enabled;
      }
      if (
        typeof commission_rate_percent === "number" &&
        commission_rate_percent >= 0 &&
        commission_rate_percent <= 20
      ) {
        store.settings.commission_rate_percent = commission_rate_percent;
      }
      if (typeof maintenance_mode === "boolean") {
        store.settings.maintenance_mode = maintenance_mode;
      }
      store.settings.updated_at = new Date().toISOString();

      appendLocalAuditLog(store, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_UPDATE_SETTINGS",
        targetTable: "coris_platform_settings",
        targetId: "default",
        metadata: store.settings,
      });
      saveLocalStore(store);
      return res.status(200).json({ settings: store.settings });
    }
  }

  return res.status(404).json({ error: "Point d'accès CORIS REACTOR introuvable." });
}
