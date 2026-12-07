import { createClient } from "@supabase/supabase-js";
import { verifyCorisCryptoTransfer } from "./coris-crypto-verifier.js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val) {
  return typeof val === "string" && UUID_RE.test(val.trim());
}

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

const DEFAULT_SETTINGS = {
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

const PUBLIC_PROFILE_COLUMNS =
  "id, full_name, country, role, kyc_status, is_suspended, verified_tx_count, dispute_count, reports_count, suspicious_flags, created_at";

const PUBLIC_OFFER_COLUMNS =
  "id, creator_id, exchange_category, source_startup_id, available_amount, sought_asset_type, sought_startup_id, sought_fiat_currency, desired_amount, exchange_rate, country, terms, confirmed_transferable_internal, status, created_at, updated_at";

const PUBLIC_INTERMEDIARY_COLUMNS =
  "id, user_id, full_name, country, specialty, kyc_verified, status, max_recommended_amount, completed_interventions, created_at";

function getSupabaseServerEnv() {
  const url = process.env.SUPABASE_URL || "";
  const anonKey = process.env.SUPABASE_ANON_KEY || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  const hasValidUrl = Boolean(url) && !url.includes("your-project.supabase.co");
  const hasAnonKey = Boolean(anonKey) && anonKey !== "your-anon-key";
  const hasServiceRoleKey =
    Boolean(serviceRoleKey) && serviceRoleKey !== "your-service-role-key";

  return {
    url,
    anonKey,
    serviceRoleKey,
    hasValidUrl,
    hasAnonKey,
    hasServiceRoleKey,
    configured: hasValidUrl && hasAnonKey && hasServiceRoleKey,
  };
}

function getSupabaseAdminClient() {
  const env = getSupabaseServerEnv();
  if (!env.hasValidUrl || !env.hasServiceRoleKey) return null;
  return createClient(env.url, env.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function checkSupabaseSchemaReady(supabase) {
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

// Empêche la saisie de mots de passe bancaires, clés privées ou seed phrases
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

// Projection publique stricte : jamais d'email, téléphone, ni référence KYC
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

function isAdminUser(user) {
  return Boolean(
    user &&
      !user.is_suspended &&
      (user.role === "admin" || user.role === "super_admin")
  );
}

async function getPlatformSettings(supabase) {
  const { data } = await supabase
    .from("coris_platform_settings")
    .select("*")
    .eq("id", "default")
    .maybeSingle();
  return data || DEFAULT_SETTINGS;
}

async function appendAuditLog(
  supabase,
  { actorId, actorEmail, action, targetTable, targetId, metadata }
) {
  try {
    await supabase.from("coris_audit_logs").insert([
      {
        actor_id: actorId || null,
        actor_email: actorEmail || "",
        action,
        target_table: targetTable,
        target_id: String(targetId || ""),
        metadata: metadata || {},
      },
    ]);
  } catch (err) {
    console.warn("[CORIS Audit] Log insert warning:", err?.message);
  }
}

// Vérification stricte du JWT Supabase côté serveur uniquement
async function resolveSupabaseCaller(req, supabase) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  const sbUser = data.user;

  const { data: existingProfile, error: profErr } = await supabase
    .from("coris_profiles")
    .select("*")
    .eq("id", sbUser.id)
    .maybeSingle();

  if (profErr) {
    console.warn("[CORIS Auth] Profile fetch warning:", profErr.message);
    return null;
  }

  if (existingProfile) {
    return existingProfile;
  }

  // Bootstrap sécurisé du profil lors de la première connexion Supabase Auth
  let roleToAssign = "member";
  const bootstrapEmail = (process.env.CORIS_BOOTSTRAP_ADMIN_EMAIL || "")
    .trim()
    .toLowerCase();
  if (bootstrapEmail && sbUser.email?.toLowerCase() === bootstrapEmail) {
    const { count } = await supabase
      .from("coris_profiles")
      .select("id", { count: "exact", head: true })
      .in("role", ["admin", "super_admin"]);
    if (count === 0) {
      roleToAssign = "super_admin";
    }
  }

  const newProfile = {
    id: sbUser.id,
    email: sbUser.email || "",
    full_name:
      sbUser.user_metadata?.full_name ||
      (sbUser.email ? sbUser.email.split("@")[0] : "Investisseur"),
    country: sbUser.user_metadata?.country || "Côte d'Ivoire",
    phone: sbUser.user_metadata?.phone || "",
    role: roleToAssign,
    kyc_status: "unverified",
  };

  const { data: inserted, error: insErr } = await supabase
    .from("coris_profiles")
    .insert([newProfile])
    .select("*")
    .single();

  if (insErr) {
    // Gestion de concurrence si deux requêtes simultanées créent le profil
    const { data: retry } = await supabase
      .from("coris_profiles")
      .select("*")
      .eq("id", sbUser.id)
      .maybeSingle();
    return retry || null;
  }

  await appendAuditLog(supabase, {
    actorId: inserted.id,
    actorEmail: inserted.email,
    action: roleToAssign === "super_admin" ? "BOOTSTRAP_ADMIN_PROFILE" : "CREATE_PROFILE",
    targetTable: "coris_profiles",
    targetId: inserted.id,
    metadata: { country: inserted.country },
  });

  return inserted;
}

function redactTransactionForViewer(
  tx,
  viewer,
  profilesMap,
  startupsMap,
  intermediariesMap
) {
  const isSeller = viewer && tx.seller_id === viewer.id;
  const isBuyer = viewer && tx.buyer_id === viewer.id;
  const isAdmin = isAdminUser(viewer);
  const intermediary = tx.intermediary_id
    ? intermediariesMap.get(tx.intermediary_id) || null
    : null;
  const isAssignedIntermediary =
    viewer && intermediary && intermediary.user_id === viewer.id;

  const termsMutuallyConfirmed =
    Boolean(tx.seller_confirmed_terms) && Boolean(tx.buyer_confirmed_terms);

  const canSeePrivateDetails =
    termsMutuallyConfirmed &&
    (isSeller || isBuyer || isAdmin || isAssignedIntermediary);

  const sellerProfile = profilesMap.get(tx.seller_id) || null;
  const buyerProfile = profilesMap.get(tx.buyer_id) || null;
  const sourceStartup = startupsMap.get(tx.source_startup_id) || null;

  return {
    id: tx.id,
    offer_id: tx.offer_id,
    seller_id: tx.seller_id,
    buyer_id: tx.buyer_id,
    seller_profile: sanitizePublicProfile(sellerProfile),
    buyer_profile: sanitizePublicProfile(buyerProfile),
    intermediary_id: tx.intermediary_id || null,
    intermediary: intermediary
      ? {
          id: intermediary.id,
          user_id: intermediary.user_id,
          full_name: intermediary.full_name,
          country: intermediary.country,
          specialty: intermediary.specialty,
          kyc_verified: intermediary.kyc_verified,
          status: intermediary.status,
          max_recommended_amount: Number(intermediary.max_recommended_amount || 0),
          completed_interventions: Number(intermediary.completed_interventions || 0),
          created_at: intermediary.created_at,
        }
      : null,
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

async function hydrateTransaction(supabase, tx, viewer) {
  const profileIds = [tx.seller_id, tx.buyer_id].filter(Boolean);
  const [{ data: profs }, { data: startups }, { data: inters }] =
    await Promise.all([
      supabase
        .from("coris_profiles")
        .select(PUBLIC_PROFILE_COLUMNS)
        .in("id", profileIds),
      supabase
        .from("coris_startups")
        .select("id, name, slug, recipient_identifier_label"),
      tx.intermediary_id
        ? supabase
            .from("coris_intermediaries")
            .select(PUBLIC_INTERMEDIARY_COLUMNS)
            .eq("id", tx.intermediary_id)
        : Promise.resolve({ data: [] }),
    ]);

  const profilesMap = new Map((profs || []).map((p) => [p.id, p]));
  const startupsMap = new Map((startups || []).map((s) => [s.id, s]));
  const intermediariesMap = new Map((inters || []).map((i) => [i.id, i]));
  return redactTransactionForViewer(
    tx,
    viewer,
    profilesMap,
    startupsMap,
    intermediariesMap
  );
}

export default async function corisHandler(req, res) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");

  const subPath =
    (req.path || req.url || "").replace(/^\/api\/coris/, "").split("?")[0] || "/";
  const method = req.method.toUpperCase();

  const env = getSupabaseServerEnv();
  const supabase = getSupabaseAdminClient();
  const schemaReady = await checkSupabaseSchemaReady(supabase);

  // -------------------------------------------------------------------------
  // 1. CONFIGURATION PUBLIQUE (jamais de SUPABASE_SERVICE_ROLE_KEY exposée)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/config") {
    let settings = DEFAULT_SETTINGS;
    if (supabase && schemaReady) {
      settings = await getPlatformSettings(supabase);
    }
    return res.status(200).json({
      platformName: "CORIS REACTOR",
      signature: "Connecter les investisseurs. Faciliter les échanges.",
      supabaseConfigured: env.configured,
      supabaseUrl: env.hasValidUrl ? env.url : null,
      supabaseAnonKey: env.hasAnonKey ? env.anonKey : null,
      supabaseSchemaReady: schemaReady,
      authMode: "supabase",
      transactionStatuses: TRANSACTION_STATUSES,
      settings: {
        intermediary_amount_threshold: Number(settings.intermediary_amount_threshold),
        intermediary_min_tx_threshold: Number(settings.intermediary_min_tx_threshold),
        max_unverified_amount: Number(settings.max_unverified_amount),
        require_independent_verification_crypto: Boolean(
          settings.require_independent_verification_crypto
        ),
        commissions_enabled: Boolean(settings.commissions_enabled),
        commission_rate_percent: Number(settings.commission_rate_percent || 0),
        maintenance_mode: Boolean(settings.maintenance_mode),
      },
    });
  }

  // Exiger Supabase configuré et tables migrées pour toutes les routes CORIS
  if (!supabase || !env.configured) {
    return res.status(503).json({
      error:
        "Configuration serveur Supabase incomplète. Vérifiez SUPABASE_URL, SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY dans les variables d'environnement serveur.",
    });
  }
  if (!schemaReady) {
    return res.status(503).json({
      error:
        "Tables Supabase CORIS REACTOR non initialisées. Appliquez la migration SQL coris_* sur votre projet Supabase.",
    });
  }

  // -------------------------------------------------------------------------
  // 2. ROUTES PUBLIQUES DE LECTURE (avec filtrage strict des données sensibles)
  // -------------------------------------------------------------------------
  const currentUser = await resolveSupabaseCaller(req, supabase);

  if (method === "GET" && subPath === "/startups") {
    const { data, error } = await supabase
      .from("coris_startups")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: true });
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ startups: data || [] });
  }

  if (method === "GET" && subPath === "/intermediaries") {
    const [interRes, settings] = await Promise.all([
      supabase
        .from("coris_intermediaries")
        .select(PUBLIC_INTERMEDIARY_COLUMNS)
        .eq("status", "active")
        .order("completed_interventions", { ascending: false }),
      getPlatformSettings(supabase),
    ]);
    if (interRes.error) {
      return res.status(500).json({ error: interRes.error.message });
    }
    return res.status(200).json({
      intermediaries: interRes.data || [],
      thresholds: {
        amount_threshold: Number(settings.intermediary_amount_threshold),
        min_tx_threshold: Number(settings.intermediary_min_tx_threshold),
      },
    });
  }

  if (method === "GET" && subPath === "/offers") {
    const { category, sourceStartupId, soughtAssetType, country } = req.query || {};
    let query = supabase
      .from("coris_offers")
      .select(PUBLIC_OFFER_COLUMNS)
      .eq("status", "active")
      .order("created_at", { ascending: false });

    if (category) query = query.eq("exchange_category", String(category));
    if (sourceStartupId)
      query = query.eq("source_startup_id", String(sourceStartupId));
    if (soughtAssetType)
      query = query.eq("sought_asset_type", String(soughtAssetType));
    if (country) query = query.ilike("country", String(country));

    const { data: offersData, error: offersErr } = await query;
    if (offersErr) return res.status(500).json({ error: offersErr.message });

    const creatorIds = [...new Set((offersData || []).map((o) => o.creator_id))];
    const [{ data: creators }, { data: startups }] = await Promise.all([
      creatorIds.length > 0
        ? supabase
            .from("coris_profiles")
            .select(PUBLIC_PROFILE_COLUMNS)
            .in("id", creatorIds)
        : Promise.resolve({ data: [] }),
      supabase.from("coris_startups").select("*"),
    ]);

    const creatorsMap = new Map((creators || []).map((c) => [c.id, c]));
    const startupsMap = new Map((startups || []).map((s) => [s.id, s]));

    // Aucun email, téléphone, KYC ni private_receiving_details sur les annonces publiques
    const publicOffers = (offersData || []).map((o) => ({
      id: o.id,
      creator_id: o.creator_id,
      creator: sanitizePublicProfile(creatorsMap.get(o.creator_id)),
      exchange_category: o.exchange_category,
      source_startup_id: o.source_startup_id,
      source_startup: startupsMap.get(o.source_startup_id) || null,
      available_amount: Number(o.available_amount),
      sought_asset_type: o.sought_asset_type,
      sought_startup_id: o.sought_startup_id || null,
      sought_startup: o.sought_startup_id
        ? startupsMap.get(o.sought_startup_id) || null
        : null,
      sought_fiat_currency: o.sought_fiat_currency || "",
      desired_amount: Number(o.desired_amount),
      exchange_rate: o.exchange_rate,
      country: o.country,
      terms: o.terms,
      confirmed_transferable_internal: Boolean(o.confirmed_transferable_internal),
      status: o.status,
      created_at: o.created_at,
      is_mine: Boolean(currentUser && o.creator_id === currentUser.id),
    }));

    return res.status(200).json({ offers: publicOffers });
  }

  if (method === "GET" && subPath === "/dashboard-summary") {
    const [stCount, offCount, txCount, intCount, settings] = await Promise.all([
      supabase
        .from("coris_startups")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true),
      supabase
        .from("coris_offers")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),
      supabase
        .from("coris_transactions")
        .select("id", { count: "exact", head: true })
        .eq("status", "Terminée"),
      supabase
        .from("coris_intermediaries")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),
      getPlatformSettings(supabase),
    ]);

    return res.status(200).json({
      activeStartupsCount: stCount.count || 0,
      activeOffersCount: offCount.count || 0,
      completedTransactionsCount: txCount.count || 0,
      activeIntermediariesCount: intCount.count || 0,
      commissionsEnabled: Boolean(settings.commissions_enabled),
      commissionRatePercent: Number(settings.commission_rate_percent || 0),
    });
  }

  // -------------------------------------------------------------------------
  // 3. AUTHENTIFICATION & PROFIL UTILISATEUR (JWT Supabase vérifié)
  // -------------------------------------------------------------------------
  if (!currentUser) {
    return res.status(401).json({
      error: "Authentification Supabase valide requise.",
    });
  }

  if (method === "GET" && subPath === "/auth/me") {
    return res.status(200).json({
      user: {
        ...currentUser,
        reputation: computeReputation(currentUser),
      },
    });
  }

  if (currentUser.is_suspended) {
    return res.status(403).json({
      error: "Ce compte est actuellement suspendu par l'administration.",
    });
  }

  if (method === "PATCH" && subPath === "/profile") {
    // Liste blanche stricte : impossible de modifier role, kyc_status, verified_tx_count, is_suspended
    const { full_name, country, phone } = req.body || {};
    const updates = { updated_at: new Date().toISOString() };
    if (full_name && String(full_name).trim()) {
      updates.full_name = String(full_name).trim();
    }
    if (country && String(country).trim()) {
      updates.country = String(country).trim();
    }
    if (phone !== undefined) {
      updates.phone = String(phone).trim();
    }

    const { data, error } = await supabase
      .from("coris_profiles")
      .update(updates)
      .eq("id", currentUser.id)
      .select("*")
      .single();

    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({
      user: { ...data, reputation: computeReputation(data) },
    });
  }

  if (method === "POST" && subPath === "/profile/kyc") {
    if (currentUser.kyc_status === "verified") {
      return res.status(400).json({ error: "Identité déjà vérifiée." });
    }
    const { documentType, documentRef, country } = req.body || {};
    if (!documentType || !documentRef) {
      return res.status(400).json({
        error: "Type de document et référence requis pour la vérification.",
      });
    }
    const updates = {
      kyc_status: "pending",
      kyc_document_ref: `${String(documentType).trim()}: ${String(documentRef).trim()}`,
      kyc_submitted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (country && String(country).trim()) {
      updates.country = String(country).trim();
    }

    const { data, error } = await supabase
      .from("coris_profiles")
      .update(updates)
      .eq("id", currentUser.id)
      .neq("kyc_status", "verified")
      .select("*")
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await appendAuditLog(supabase, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "SUBMIT_KYC",
      targetTable: "coris_profiles",
      targetId: currentUser.id,
      metadata: { documentType: String(documentType).trim() },
    });

    return res.status(200).json({
      user: { ...data, reputation: computeReputation(data) },
    });
  }

  // -------------------------------------------------------------------------
  // 4. MES OFFRES & PUBLICATION (règles métier strictes)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/my-offers") {
    const [{ data: mine, error }, { data: startups }] = await Promise.all([
      supabase
        .from("coris_offers")
        .select(PUBLIC_OFFER_COLUMNS)
        .eq("creator_id", currentUser.id)
        .order("created_at", { ascending: false }),
      supabase.from("coris_startups").select("*"),
    ]);
    if (error) return res.status(500).json({ error: error.message });
    const startupsMap = new Map((startups || []).map((s) => [s.id, s]));

    return res.status(200).json({
      offers: (mine || []).map((o) => ({
        ...o,
        available_amount: Number(o.available_amount),
        desired_amount: Number(o.desired_amount),
        source_startup: startupsMap.get(o.source_startup_id) || null,
        sought_startup: o.sought_startup_id
          ? startupsMap.get(o.sought_startup_id) || null
          : null,
      })),
    });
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

    if (confirmed_transferable_internal !== true) {
      return res.status(400).json({
        error:
          "Confirmation obligatoire : attestez qu'il s'agit de crédits internes transférables et non d'une recharge externe USDT/USDC.",
      });
    }

    if (
      exchange_category !== "internal_to_internal" &&
      exchange_category !== "internal_to_external"
    ) {
      return res.status(400).json({
        error:
          "Catégorie invalide. Seuls Crédit interne ↔ Crédit interne et Crédit interne ↔ Liquidité externe sont autorisés.",
      });
    }

    const [{ data: sourceStartup }, settings] = await Promise.all([
      supabase
        .from("coris_startups")
        .select("*")
        .eq("id", String(source_startup_id || ""))
        .eq("is_active", true)
        .maybeSingle(),
      getPlatformSettings(supabase),
    ]);

    if (!sourceStartup || !sourceStartup.allows_internal_p2p) {
      return res.status(400).json({
        error: "Start-up source invalide ou non éligible au P2P interne.",
      });
    }

    const availNum = Number(available_amount);
    const desiredNum = Number(desired_amount);
    if (
      !Number.isFinite(availNum) ||
      availNum <= 0 ||
      !Number.isFinite(desiredNum) ||
      desiredNum <= 0
    ) {
      return res.status(400).json({
        error: "Les montants doivent être strictement positifs.",
      });
    }

    if (
      currentUser.kyc_status !== "verified" &&
      availNum > Number(settings.max_unverified_amount || 300)
    ) {
      return res.status(400).json({
        error: `Compte non vérifié KYC : le montant maximum par offre est limité à ${settings.max_unverified_amount} $.`,
      });
    }

    if (exchange_category === "internal_to_internal") {
      if (sought_asset_type !== "STARTUP" || !sought_startup_id) {
        return res.status(400).json({
          error:
            "Sélectionnez la start-up recherchée pour un échange Crédit interne ↔ Crédit interne.",
        });
      }
      if (sought_startup_id === source_startup_id) {
        return res.status(400).json({
          error: "La start-up recherchée doit être différente de la start-up source.",
        });
      }
      const { data: soughtStartup } = await supabase
        .from("coris_startups")
        .select("id")
        .eq("id", String(sought_startup_id))
        .eq("is_active", true)
        .maybeSingle();
      if (!soughtStartup) {
        return res.status(400).json({ error: "Start-up cible introuvable." });
      }
    } else {
      if (!["USDT", "USDC", "FIAT"].includes(sought_asset_type)) {
        return res.status(400).json({
          error:
            "Liquidité externe autorisée uniquement en USDT, USDC ou Monnaie fiat.",
        });
      }
      if (sought_asset_type === "FIAT" && !sought_fiat_currency) {
        return res.status(400).json({
          error: "Précisez la devise fiat souhaitée.",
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
          "Veuillez renseigner vos coordonnées de réception. Elles restent masquées jusqu'à confirmation mutuelle.",
      });
    }

    const insertPayload = {
      creator_id: currentUser.id,
      exchange_category,
      source_startup_id,
      available_amount: availNum,
      sought_asset_type:
        exchange_category === "internal_to_internal" ? "STARTUP" : sought_asset_type,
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
    };

    const { data: createdOffer, error: insErr } = await supabase
      .from("coris_offers")
      .insert([insertPayload])
      .select(PUBLIC_OFFER_COLUMNS)
      .single();

    if (insErr) return res.status(500).json({ error: insErr.message });

    await appendAuditLog(supabase, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "CREATE_OFFER",
      targetTable: "coris_offers",
      targetId: createdOffer.id,
      metadata: {
        exchange_category,
        source_startup: sourceStartup.name,
        available_amount: availNum,
        sought_asset_type: insertPayload.sought_asset_type,
      },
    });

    return res.status(201).json({ offer: createdOffer });
  }

  if (method === "PATCH" && subPath.match(/^\/offers\/[^/]+$/)) {
    const offerId = subPath.split("/")[2];
    if (!isValidUuid(offerId)) {
      return res.status(400).json({ error: "Identifiant d'offre invalide." });
    }
    const { status } = req.body || {};
    if (!status || !["active", "paused", "closed"].includes(status)) {
      return res.status(400).json({ error: "Statut d'offre invalide." });
    }

    // Contrôle atomique : le créateur ne peut modifier que ses offres non 'matched'/'flagged'/'closed'
    const { data: updatedOffer, error } = await supabase
      .from("coris_offers")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", offerId)
      .eq("creator_id", currentUser.id)
      .in("status", ["active", "paused"])
      .select(PUBLIC_OFFER_COLUMNS)
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    if (!updatedOffer) {
      return res.status(404).json({
        error: "Offre introuvable, verrouillée sur une transaction, ou accès refusé.",
      });
    }
    return res.status(200).json({ offer: updatedOffer });
  }

  // -------------------------------------------------------------------------
  // 5. TRANSACTIONS P2P : OPÉRATIONS ATOMIQUES & CONTRÔLES SERVEUR
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/transactions") {
    let query = supabase
      .from("coris_transactions")
      .select("*")
      .order("updated_at", { ascending: false });

    if (!isAdminUser(currentUser)) {
      const { data: myInter } = await supabase
        .from("coris_intermediaries")
        .select("id")
        .eq("user_id", currentUser.id)
        .maybeSingle();

      if (myInter?.id) {
        query = query.or(
          `seller_id.eq.${currentUser.id},buyer_id.eq.${currentUser.id},intermediary_id.eq.${myInter.id}`
        );
      } else {
        query = query.or(
          `seller_id.eq.${currentUser.id},buyer_id.eq.${currentUser.id}`
        );
      }
    }

    const { data: txList, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const profileIds = [
      ...new Set((txList || []).flatMap((t) => [t.seller_id, t.buyer_id])),
    ];
    const [{ data: profs }, { data: startups }, { data: inters }] =
      await Promise.all([
        profileIds.length > 0
          ? supabase
              .from("coris_profiles")
              .select(PUBLIC_PROFILE_COLUMNS)
              .in("id", profileIds)
          : Promise.resolve({ data: [] }),
        supabase.from("coris_startups").select("id, name, slug"),
        supabase.from("coris_intermediaries").select(PUBLIC_INTERMEDIARY_COLUMNS),
      ]);

    const profilesMap = new Map((profs || []).map((p) => [p.id, p]));
    const startupsMap = new Map((startups || []).map((s) => [s.id, s]));
    const intermediariesMap = new Map((inters || []).map((i) => [i.id, i]));

    return res.status(200).json({
      transactions: (txList || []).map((t) =>
        redactTransactionForViewer(
          t,
          currentUser,
          profilesMap,
          startupsMap,
          intermediariesMap
        )
      ),
    });
  }

  if (method === "POST" && subPath === "/transactions") {
    const { offer_id, buyer_receiving_target, buyer_receiving_note } = req.body || {};
    if (!offer_id) {
      return res.status(400).json({ error: "Identifiant d'offre requis." });
    }
    if (!buyer_receiving_target || !String(buyer_receiving_target).trim()) {
      return res.status(400).json({
        error:
          "Renseignez votre identifiant de réception pour recevoir les crédits internes.",
      });
    }
    if (containsForbiddenSecretPromptOrValue(buyer_receiving_target)) {
      return res.status(400).json({
        error: "Ne saisissez jamais de mot de passe ou clé privée.",
      });
    }

    // Verrouillage atomique de l'offre : status 'active' -> 'matched' uniquement si créateur != acheteur
    const now = new Date().toISOString();
    const { data: claimedOffer, error: claimErr } = await supabase
      .from("coris_offers")
      .update({ status: "matched", updated_at: now })
      .eq("id", String(offer_id))
      .eq("status", "active")
      .neq("creator_id", currentUser.id)
      .select("*")
      .maybeSingle();

    if (claimErr) return res.status(500).json({ error: claimErr.message });
    if (!claimedOffer) {
      return res.status(409).json({
        error:
          "Offre introuvable, déjà réservée par un autre membre, ou vous en êtes l'auteur.",
      });
    }

    try {
      const [
        { data: seller },
        { data: sourceStartup },
        { data: soughtStartup },
        { data: activeIntermediaries },
        settings,
      ] = await Promise.all([
        supabase
          .from("coris_profiles")
          .select(PUBLIC_PROFILE_COLUMNS)
          .eq("id", claimedOffer.creator_id)
          .single(),
        supabase
          .from("coris_startups")
          .select("id, name, recipient_identifier_label")
          .eq("id", claimedOffer.source_startup_id)
          .single(),
        claimedOffer.sought_startup_id
          ? supabase
              .from("coris_startups")
              .select("id, name")
              .eq("id", claimedOffer.sought_startup_id)
              .single()
          : Promise.resolve({ data: null }),
        supabase
          .from("coris_intermediaries")
          .select(PUBLIC_INTERMEDIARY_COLUMNS)
          .eq("status", "active")
          .eq("kyc_verified", true),
        getPlatformSettings(supabase),
      ]);

      const amountThreshold = Number(
        settings.intermediary_amount_threshold || 1000
      );
      const minTxThreshold = Number(settings.intermediary_min_tx_threshold || 3);
      const recommendationReasons = [];
      if (Number(claimedOffer.available_amount) >= amountThreshold) {
        recommendationReasons.push(`Montant >= ${amountThreshold} import { createClient } from "@supabase/supabase-js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val) {
  return typeof val === "string" && UUID_RE.test(val.trim());
}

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

const DEFAULT_SETTINGS = {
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

const PUBLIC_PROFILE_COLUMNS =
  "id, full_name, country, role, kyc_status, is_suspended, verified_tx_count, dispute_count, reports_count, suspicious_flags, created_at";

const PUBLIC_OFFER_COLUMNS =
  "id, creator_id, exchange_category, source_startup_id, available_amount, sought_asset_type, sought_startup_id, sought_fiat_currency, desired_amount, exchange_rate, country, terms, confirmed_transferable_internal, status, created_at, updated_at";

const PUBLIC_INTERMEDIARY_COLUMNS =
  "id, user_id, full_name, country, specialty, kyc_verified, status, max_recommended_amount, completed_interventions, created_at";

function getSupabaseServerEnv() {
  const url = process.env.SUPABASE_URL || "";
  const anonKey = process.env.SUPABASE_ANON_KEY || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  const hasValidUrl = Boolean(url) && !url.includes("your-project.supabase.co");
  const hasAnonKey = Boolean(anonKey) && anonKey !== "your-anon-key";
  const hasServiceRoleKey =
    Boolean(serviceRoleKey) && serviceRoleKey !== "your-service-role-key";

  return {
    url,
    anonKey,
    serviceRoleKey,
    hasValidUrl,
    hasAnonKey,
    hasServiceRoleKey,
    configured: hasValidUrl && hasAnonKey && hasServiceRoleKey,
  };
}

function getSupabaseAdminClient() {
  const env = getSupabaseServerEnv();
  if (!env.hasValidUrl || !env.hasServiceRoleKey) return null;
  return createClient(env.url, env.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function checkSupabaseSchemaReady(supabase) {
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

// Empêche la saisie de mots de passe bancaires, clés privées ou seed phrases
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

// Projection publique stricte : jamais d'email, téléphone, ni référence KYC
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

function isAdminUser(user) {
  return Boolean(
    user &&
      !user.is_suspended &&
      (user.role === "admin" || user.role === "super_admin")
  );
}

async function getPlatformSettings(supabase) {
  const { data } = await supabase
    .from("coris_platform_settings")
    .select("*")
    .eq("id", "default")
    .maybeSingle();
  return data || DEFAULT_SETTINGS;
}

async function appendAuditLog(
  supabase,
  { actorId, actorEmail, action, targetTable, targetId, metadata }
) {
  try {
    await supabase.from("coris_audit_logs").insert([
      {
        actor_id: actorId || null,
        actor_email: actorEmail || "",
        action,
        target_table: targetTable,
        target_id: String(targetId || ""),
        metadata: metadata || {},
      },
    ]);
  } catch (err) {
    console.warn("[CORIS Audit] Log insert warning:", err?.message);
  }
}

// Vérification stricte du JWT Supabase côté serveur uniquement
async function resolveSupabaseCaller(req, supabase) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  const sbUser = data.user;

  const { data: existingProfile, error: profErr } = await supabase
    .from("coris_profiles")
    .select("*")
    .eq("id", sbUser.id)
    .maybeSingle();

  if (profErr) {
    console.warn("[CORIS Auth] Profile fetch warning:", profErr.message);
    return null;
  }

  if (existingProfile) {
    return existingProfile;
  }

  // Bootstrap sécurisé du profil lors de la première connexion Supabase Auth
  let roleToAssign = "member";
  const bootstrapEmail = (process.env.CORIS_BOOTSTRAP_ADMIN_EMAIL || "")
    .trim()
    .toLowerCase();
  if (bootstrapEmail && sbUser.email?.toLowerCase() === bootstrapEmail) {
    const { count } = await supabase
      .from("coris_profiles")
      .select("id", { count: "exact", head: true })
      .in("role", ["admin", "super_admin"]);
    if (count === 0) {
      roleToAssign = "super_admin";
    }
  }

  const newProfile = {
    id: sbUser.id,
    email: sbUser.email || "",
    full_name:
      sbUser.user_metadata?.full_name ||
      (sbUser.email ? sbUser.email.split("@")[0] : "Investisseur"),
    country: sbUser.user_metadata?.country || "Côte d'Ivoire",
    phone: sbUser.user_metadata?.phone || "",
    role: roleToAssign,
    kyc_status: "unverified",
  };

  const { data: inserted, error: insErr } = await supabase
    .from("coris_profiles")
    .insert([newProfile])
    .select("*")
    .single();

  if (insErr) {
    // Gestion de concurrence si deux requêtes simultanées créent le profil
    const { data: retry } = await supabase
      .from("coris_profiles")
      .select("*")
      .eq("id", sbUser.id)
      .maybeSingle();
    return retry || null;
  }

  await appendAuditLog(supabase, {
    actorId: inserted.id,
    actorEmail: inserted.email,
    action: roleToAssign === "super_admin" ? "BOOTSTRAP_ADMIN_PROFILE" : "CREATE_PROFILE",
    targetTable: "coris_profiles",
    targetId: inserted.id,
    metadata: { country: inserted.country },
  });

  return inserted;
}

function redactTransactionForViewer(
  tx,
  viewer,
  profilesMap,
  startupsMap,
  intermediariesMap
) {
  const isSeller = viewer && tx.seller_id === viewer.id;
  const isBuyer = viewer && tx.buyer_id === viewer.id;
  const isAdmin = isAdminUser(viewer);
  const intermediary = tx.intermediary_id
    ? intermediariesMap.get(tx.intermediary_id) || null
    : null;
  const isAssignedIntermediary =
    viewer && intermediary && intermediary.user_id === viewer.id;

  const termsMutuallyConfirmed =
    Boolean(tx.seller_confirmed_terms) && Boolean(tx.buyer_confirmed_terms);

  const canSeePrivateDetails =
    termsMutuallyConfirmed &&
    (isSeller || isBuyer || isAdmin || isAssignedIntermediary);

  const sellerProfile = profilesMap.get(tx.seller_id) || null;
  const buyerProfile = profilesMap.get(tx.buyer_id) || null;
  const sourceStartup = startupsMap.get(tx.source_startup_id) || null;

  return {
    id: tx.id,
    offer_id: tx.offer_id,
    seller_id: tx.seller_id,
    buyer_id: tx.buyer_id,
    seller_profile: sanitizePublicProfile(sellerProfile),
    buyer_profile: sanitizePublicProfile(buyerProfile),
    intermediary_id: tx.intermediary_id || null,
    intermediary: intermediary
      ? {
          id: intermediary.id,
          user_id: intermediary.user_id,
          full_name: intermediary.full_name,
          country: intermediary.country,
          specialty: intermediary.specialty,
          kyc_verified: intermediary.kyc_verified,
          status: intermediary.status,
          max_recommended_amount: Number(intermediary.max_recommended_amount || 0),
          completed_interventions: Number(intermediary.completed_interventions || 0),
          created_at: intermediary.created_at,
        }
      : null,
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

async function hydrateTransaction(supabase, tx, viewer) {
  const profileIds = [tx.seller_id, tx.buyer_id].filter(Boolean);
  const [{ data: profs }, { data: startups }, { data: inters }] =
    await Promise.all([
      supabase
        .from("coris_profiles")
        .select(PUBLIC_PROFILE_COLUMNS)
        .in("id", profileIds),
      supabase
        .from("coris_startups")
        .select("id, name, slug, recipient_identifier_label"),
      tx.intermediary_id
        ? supabase
            .from("coris_intermediaries")
            .select(PUBLIC_INTERMEDIARY_COLUMNS)
            .eq("id", tx.intermediary_id)
        : Promise.resolve({ data: [] }),
    ]);

  const profilesMap = new Map((profs || []).map((p) => [p.id, p]));
  const startupsMap = new Map((startups || []).map((s) => [s.id, s]));
  const intermediariesMap = new Map((inters || []).map((i) => [i.id, i]));
  return redactTransactionForViewer(
    tx,
    viewer,
    profilesMap,
    startupsMap,
    intermediariesMap
  );
}

export default async function corisHandler(req, res) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");

  const subPath =
    (req.path || req.url || "").replace(/^\/api\/coris/, "").split("?")[0] || "/";
  const method = req.method.toUpperCase();

  const env = getSupabaseServerEnv();
  const supabase = getSupabaseAdminClient();
  const schemaReady = await checkSupabaseSchemaReady(supabase);

  // -------------------------------------------------------------------------
  // 1. CONFIGURATION PUBLIQUE (jamais de SUPABASE_SERVICE_ROLE_KEY exposée)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/config") {
    let settings = DEFAULT_SETTINGS;
    if (supabase && schemaReady) {
      settings = await getPlatformSettings(supabase);
    }
    return res.status(200).json({
      platformName: "CORIS REACTOR",
      signature: "Connecter les investisseurs. Faciliter les échanges.",
      supabaseConfigured: env.configured,
      supabaseUrl: env.hasValidUrl ? env.url : null,
      supabaseAnonKey: env.hasAnonKey ? env.anonKey : null,
      supabaseSchemaReady: schemaReady,
      authMode: "supabase",
      transactionStatuses: TRANSACTION_STATUSES,
      settings: {
        intermediary_amount_threshold: Number(settings.intermediary_amount_threshold),
        intermediary_min_tx_threshold: Number(settings.intermediary_min_tx_threshold),
        max_unverified_amount: Number(settings.max_unverified_amount),
        require_independent_verification_crypto: Boolean(
          settings.require_independent_verification_crypto
        ),
        commissions_enabled: Boolean(settings.commissions_enabled),
        commission_rate_percent: Number(settings.commission_rate_percent || 0),
        maintenance_mode: Boolean(settings.maintenance_mode),
      },
    });
  }

  // Exiger Supabase configuré et tables migrées pour toutes les routes CORIS
  if (!supabase || !env.configured) {
    return res.status(503).json({
      error:
        "Configuration serveur Supabase incomplète. Vérifiez SUPABASE_URL, SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY dans les variables d'environnement serveur.",
    });
  }
  if (!schemaReady) {
    return res.status(503).json({
      error:
        "Tables Supabase CORIS REACTOR non initialisées. Appliquez la migration SQL coris_* sur votre projet Supabase.",
    });
  }

  // -------------------------------------------------------------------------
  // 2. ROUTES PUBLIQUES DE LECTURE (avec filtrage strict des données sensibles)
  // -------------------------------------------------------------------------
  const currentUser = await resolveSupabaseCaller(req, supabase);

  if (method === "GET" && subPath === "/startups") {
    const { data, error } = await supabase
      .from("coris_startups")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: true });
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ startups: data || [] });
  }

  if (method === "GET" && subPath === "/intermediaries") {
    const [interRes, settings] = await Promise.all([
      supabase
        .from("coris_intermediaries")
        .select(PUBLIC_INTERMEDIARY_COLUMNS)
        .eq("status", "active")
        .order("completed_interventions", { ascending: false }),
      getPlatformSettings(supabase),
    ]);
    if (interRes.error) {
      return res.status(500).json({ error: interRes.error.message });
    }
    return res.status(200).json({
      intermediaries: interRes.data || [],
      thresholds: {
        amount_threshold: Number(settings.intermediary_amount_threshold),
        min_tx_threshold: Number(settings.intermediary_min_tx_threshold),
      },
    });
  }

  if (method === "GET" && subPath === "/offers") {
    const { category, sourceStartupId, soughtAssetType, country } = req.query || {};
    let query = supabase
      .from("coris_offers")
      .select(PUBLIC_OFFER_COLUMNS)
      .eq("status", "active")
      .order("created_at", { ascending: false });

    if (category) query = query.eq("exchange_category", String(category));
    if (sourceStartupId)
      query = query.eq("source_startup_id", String(sourceStartupId));
    if (soughtAssetType)
      query = query.eq("sought_asset_type", String(soughtAssetType));
    if (country) query = query.ilike("country", String(country));

    const { data: offersData, error: offersErr } = await query;
    if (offersErr) return res.status(500).json({ error: offersErr.message });

    const creatorIds = [...new Set((offersData || []).map((o) => o.creator_id))];
    const [{ data: creators }, { data: startups }] = await Promise.all([
      creatorIds.length > 0
        ? supabase
            .from("coris_profiles")
            .select(PUBLIC_PROFILE_COLUMNS)
            .in("id", creatorIds)
        : Promise.resolve({ data: [] }),
      supabase.from("coris_startups").select("*"),
    ]);

    const creatorsMap = new Map((creators || []).map((c) => [c.id, c]));
    const startupsMap = new Map((startups || []).map((s) => [s.id, s]));

    // Aucun email, téléphone, KYC ni private_receiving_details sur les annonces publiques
    const publicOffers = (offersData || []).map((o) => ({
      id: o.id,
      creator_id: o.creator_id,
      creator: sanitizePublicProfile(creatorsMap.get(o.creator_id)),
      exchange_category: o.exchange_category,
      source_startup_id: o.source_startup_id,
      source_startup: startupsMap.get(o.source_startup_id) || null,
      available_amount: Number(o.available_amount),
      sought_asset_type: o.sought_asset_type,
      sought_startup_id: o.sought_startup_id || null,
      sought_startup: o.sought_startup_id
        ? startupsMap.get(o.sought_startup_id) || null
        : null,
      sought_fiat_currency: o.sought_fiat_currency || "",
      desired_amount: Number(o.desired_amount),
      exchange_rate: o.exchange_rate,
      country: o.country,
      terms: o.terms,
      confirmed_transferable_internal: Boolean(o.confirmed_transferable_internal),
      status: o.status,
      created_at: o.created_at,
      is_mine: Boolean(currentUser && o.creator_id === currentUser.id),
    }));

    return res.status(200).json({ offers: publicOffers });
  }

  if (method === "GET" && subPath === "/dashboard-summary") {
    const [stCount, offCount, txCount, intCount, settings] = await Promise.all([
      supabase
        .from("coris_startups")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true),
      supabase
        .from("coris_offers")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),
      supabase
        .from("coris_transactions")
        .select("id", { count: "exact", head: true })
        .eq("status", "Terminée"),
      supabase
        .from("coris_intermediaries")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),
      getPlatformSettings(supabase),
    ]);

    return res.status(200).json({
      activeStartupsCount: stCount.count || 0,
      activeOffersCount: offCount.count || 0,
      completedTransactionsCount: txCount.count || 0,
      activeIntermediariesCount: intCount.count || 0,
      commissionsEnabled: Boolean(settings.commissions_enabled),
      commissionRatePercent: Number(settings.commission_rate_percent || 0),
    });
  }

  // -------------------------------------------------------------------------
  // 3. AUTHENTIFICATION & PROFIL UTILISATEUR (JWT Supabase vérifié)
  // -------------------------------------------------------------------------
  if (!currentUser) {
    return res.status(401).json({
      error: "Authentification Supabase valide requise.",
    });
  }

  if (method === "GET" && subPath === "/auth/me") {
    return res.status(200).json({
      user: {
        ...currentUser,
        reputation: computeReputation(currentUser),
      },
    });
  }

  if (currentUser.is_suspended) {
    return res.status(403).json({
      error: "Ce compte est actuellement suspendu par l'administration.",
    });
  }

  if (method === "PATCH" && subPath === "/profile") {
    // Liste blanche stricte : impossible de modifier role, kyc_status, verified_tx_count, is_suspended
    const { full_name, country, phone } = req.body || {};
    const updates = { updated_at: new Date().toISOString() };
    if (full_name && String(full_name).trim()) {
      updates.full_name = String(full_name).trim();
    }
    if (country && String(country).trim()) {
      updates.country = String(country).trim();
    }
    if (phone !== undefined) {
      updates.phone = String(phone).trim();
    }

    const { data, error } = await supabase
      .from("coris_profiles")
      .update(updates)
      .eq("id", currentUser.id)
      .select("*")
      .single();

    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({
      user: { ...data, reputation: computeReputation(data) },
    });
  }

  if (method === "POST" && subPath === "/profile/kyc") {
    if (currentUser.kyc_status === "verified") {
      return res.status(400).json({ error: "Identité déjà vérifiée." });
    }
    const { documentType, documentRef, country } = req.body || {};
    if (!documentType || !documentRef) {
      return res.status(400).json({
        error: "Type de document et référence requis pour la vérification.",
      });
    }
    const updates = {
      kyc_status: "pending",
      kyc_document_ref: `${String(documentType).trim()}: ${String(documentRef).trim()}`,
      kyc_submitted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (country && String(country).trim()) {
      updates.country = String(country).trim();
    }

    const { data, error } = await supabase
      .from("coris_profiles")
      .update(updates)
      .eq("id", currentUser.id)
      .neq("kyc_status", "verified")
      .select("*")
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await appendAuditLog(supabase, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "SUBMIT_KYC",
      targetTable: "coris_profiles",
      targetId: currentUser.id,
      metadata: { documentType: String(documentType).trim() },
    });

    return res.status(200).json({
      user: { ...data, reputation: computeReputation(data) },
    });
  }

  // -------------------------------------------------------------------------
  // 4. MES OFFRES & PUBLICATION (règles métier strictes)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/my-offers") {
    const [{ data: mine, error }, { data: startups }] = await Promise.all([
      supabase
        .from("coris_offers")
        .select(PUBLIC_OFFER_COLUMNS)
        .eq("creator_id", currentUser.id)
        .order("created_at", { ascending: false }),
      supabase.from("coris_startups").select("*"),
    ]);
    if (error) return res.status(500).json({ error: error.message });
    const startupsMap = new Map((startups || []).map((s) => [s.id, s]));

    return res.status(200).json({
      offers: (mine || []).map((o) => ({
        ...o,
        available_amount: Number(o.available_amount),
        desired_amount: Number(o.desired_amount),
        source_startup: startupsMap.get(o.source_startup_id) || null,
        sought_startup: o.sought_startup_id
          ? startupsMap.get(o.sought_startup_id) || null
          : null,
      })),
    });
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

    if (confirmed_transferable_internal !== true) {
      return res.status(400).json({
        error:
          "Confirmation obligatoire : attestez qu'il s'agit de crédits internes transférables et non d'une recharge externe USDT/USDC.",
      });
    }

    if (
      exchange_category !== "internal_to_internal" &&
      exchange_category !== "internal_to_external"
    ) {
      return res.status(400).json({
        error:
          "Catégorie invalide. Seuls Crédit interne ↔ Crédit interne et Crédit interne ↔ Liquidité externe sont autorisés.",
      });
    }

    const [{ data: sourceStartup }, settings] = await Promise.all([
      supabase
        .from("coris_startups")
        .select("*")
        .eq("id", String(source_startup_id || ""))
        .eq("is_active", true)
        .maybeSingle(),
      getPlatformSettings(supabase),
    ]);

    if (!sourceStartup || !sourceStartup.allows_internal_p2p) {
      return res.status(400).json({
        error: "Start-up source invalide ou non éligible au P2P interne.",
      });
    }

    const availNum = Number(available_amount);
    const desiredNum = Number(desired_amount);
    if (
      !Number.isFinite(availNum) ||
      availNum <= 0 ||
      !Number.isFinite(desiredNum) ||
      desiredNum <= 0
    ) {
      return res.status(400).json({
        error: "Les montants doivent être strictement positifs.",
      });
    }

    if (
      currentUser.kyc_status !== "verified" &&
      availNum > Number(settings.max_unverified_amount || 300)
    ) {
      return res.status(400).json({
        error: `Compte non vérifié KYC : le montant maximum par offre est limité à ${settings.max_unverified_amount} $.`,
      });
    }

    if (exchange_category === "internal_to_internal") {
      if (sought_asset_type !== "STARTUP" || !sought_startup_id) {
        return res.status(400).json({
          error:
            "Sélectionnez la start-up recherchée pour un échange Crédit interne ↔ Crédit interne.",
        });
      }
      if (sought_startup_id === source_startup_id) {
        return res.status(400).json({
          error: "La start-up recherchée doit être différente de la start-up source.",
        });
      }
      const { data: soughtStartup } = await supabase
        .from("coris_startups")
        .select("id")
        .eq("id", String(sought_startup_id))
        .eq("is_active", true)
        .maybeSingle();
      if (!soughtStartup) {
        return res.status(400).json({ error: "Start-up cible introuvable." });
      }
    } else {
      if (!["USDT", "USDC", "FIAT"].includes(sought_asset_type)) {
        return res.status(400).json({
          error:
            "Liquidité externe autorisée uniquement en USDT, USDC ou Monnaie fiat.",
        });
      }
      if (sought_asset_type === "FIAT" && !sought_fiat_currency) {
        return res.status(400).json({
          error: "Précisez la devise fiat souhaitée.",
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
          "Veuillez renseigner vos coordonnées de réception. Elles restent masquées jusqu'à confirmation mutuelle.",
      });
    }

    const insertPayload = {
      creator_id: currentUser.id,
      exchange_category,
      source_startup_id,
      available_amount: availNum,
      sought_asset_type:
        exchange_category === "internal_to_internal" ? "STARTUP" : sought_asset_type,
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
    };

    const { data: createdOffer, error: insErr } = await supabase
      .from("coris_offers")
      .insert([insertPayload])
      .select(PUBLIC_OFFER_COLUMNS)
      .single();

    if (insErr) return res.status(500).json({ error: insErr.message });

    await appendAuditLog(supabase, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "CREATE_OFFER",
      targetTable: "coris_offers",
      targetId: createdOffer.id,
      metadata: {
        exchange_category,
        source_startup: sourceStartup.name,
        available_amount: availNum,
        sought_asset_type: insertPayload.sought_asset_type,
      },
    });

    return res.status(201).json({ offer: createdOffer });
  }

  if (method === "PATCH" && subPath.match(/^\/offers\/[^/]+$/)) {
    const offerId = subPath.split("/")[2];
    if (!isValidUuid(offerId)) {
      return res.status(400).json({ error: "Identifiant d'offre invalide." });
    }
    const { status } = req.body || {};
    if (!status || !["active", "paused", "closed"].includes(status)) {
      return res.status(400).json({ error: "Statut d'offre invalide." });
    }

    // Contrôle atomique : le créateur ne peut modifier que ses offres non 'matched'/'flagged'/'closed'
    const { data: updatedOffer, error } = await supabase
      .from("coris_offers")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", offerId)
      .eq("creator_id", currentUser.id)
      .in("status", ["active", "paused"])
      .select(PUBLIC_OFFER_COLUMNS)
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    if (!updatedOffer) {
      return res.status(404).json({
        error: "Offre introuvable, verrouillée sur une transaction, ou accès refusé.",
      });
    }
    return res.status(200).json({ offer: updatedOffer });
  }

  // -------------------------------------------------------------------------
  // 5. TRANSACTIONS P2P : OPÉRATIONS ATOMIQUES & CONTRÔLES SERVEUR
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/transactions") {
    let query = supabase
      .from("coris_transactions")
      .select("*")
      .order("updated_at", { ascending: false });

    if (!isAdminUser(currentUser)) {
      const { data: myInter } = await supabase
        .from("coris_intermediaries")
        .select("id")
        .eq("user_id", currentUser.id)
        .maybeSingle();

      if (myInter?.id) {
        query = query.or(
          `seller_id.eq.${currentUser.id},buyer_id.eq.${currentUser.id},intermediary_id.eq.${myInter.id}`
        );
      } else {
        query = query.or(
          `seller_id.eq.${currentUser.id},buyer_id.eq.${currentUser.id}`
        );
      }
    }

    const { data: txList, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const profileIds = [
      ...new Set((txList || []).flatMap((t) => [t.seller_id, t.buyer_id])),
    ];
    const [{ data: profs }, { data: startups }, { data: inters }] =
      await Promise.all([
        profileIds.length > 0
          ? supabase
              .from("coris_profiles")
              .select(PUBLIC_PROFILE_COLUMNS)
              .in("id", profileIds)
          : Promise.resolve({ data: [] }),
        supabase.from("coris_startups").select("id, name, slug"),
        supabase.from("coris_intermediaries").select(PUBLIC_INTERMEDIARY_COLUMNS),
      ]);

    const profilesMap = new Map((profs || []).map((p) => [p.id, p]));
    const startupsMap = new Map((startups || []).map((s) => [s.id, s]));
    const intermediariesMap = new Map((inters || []).map((i) => [i.id, i]));

    return res.status(200).json({
      transactions: (txList || []).map((t) =>
        redactTransactionForViewer(
          t,
          currentUser,
          profilesMap,
          startupsMap,
          intermediariesMap
        )
      ),
    });
  }

  if (method === "POST" && subPath === "/transactions") {
    const { offer_id, buyer_receiving_target, buyer_receiving_note } = req.body || {};
    if (!offer_id) {
      return res.status(400).json({ error: "Identifiant d'offre requis." });
    }
    if (!buyer_receiving_target || !String(buyer_receiving_target).trim()) {
      return res.status(400).json({
        error:
          "Renseignez votre identifiant de réception pour recevoir les crédits internes.",
      });
    }
    if (containsForbiddenSecretPromptOrValue(buyer_receiving_target)) {
      return res.status(400).json({
        error: "Ne saisissez jamais de mot de passe ou clé privée.",
      });
    }

    // Verrouillage atomique de l'offre : status 'active' -> 'matched' uniquement si créateur != acheteur
    const now = new Date().toISOString();
    const { data: claimedOffer, error: claimErr } = await supabase
      .from("coris_offers")
      .update({ status: "matched", updated_at: now })
      .eq("id", String(offer_id))
      .eq("status", "active")
      .neq("creator_id", currentUser.id)
      .select("*")
      .maybeSingle();

    if (claimErr) return res.status(500).json({ error: claimErr.message });
    if (!claimedOffer) {
      return res.status(409).json({
        error:
          "Offre introuvable, déjà réservée par un autre membre, ou vous en êtes l'auteur.",
      });
    }

    try {
      const [
        { data: seller },
        { data: sourceStartup },
        { data: soughtStartup },
        { data: activeIntermediaries },
        settings,
      ] = await Promise.all([
        supabase
          .from("coris_profiles")
          .select(PUBLIC_PROFILE_COLUMNS)
          .eq("id", claimedOffer.creator_id)
          .single(),
        supabase
          .from("coris_startups")
          .select("id, name, recipient_identifier_label")
          .eq("id", claimedOffer.source_startup_id)
          .single(),
        claimedOffer.sought_startup_id
          ? supabase
              .from("coris_startups")
              .select("id, name")
              .eq("id", claimedOffer.sought_startup_id)
              .single()
          : Promise.resolve({ data: null }),
        supabase
          .from("coris_intermediaries")
          .select(PUBLIC_INTERMEDIARY_COLUMNS)
          .eq("status", "active")
          .eq("kyc_verified", true)
          .limit(1),
        getPlatformSettings(supabase),
      ]);

);
      }
      if (
        Number(seller?.verified_tx_count || 0) < minTxThreshold ||
        Number(currentUser.verified_tx_count || 0) < minTxThreshold
      ) {
        recommendationReasons.push(
          `Historique inférieur à ${minTxThreshold} échanges vérifiés`
        );
      }
      if (
        Number(seller?.suspicious_flags || 0) > 0 ||
        Number(currentUser.suspicious_flags || 0) > 0 ||
        Number(seller?.dispute_count || 0) > 0 ||
        Number(currentUser.dispute_count || 0) > 0
      ) {
        recommendationReasons.push("Vigilance de risque détectée");
      }

      // L'accompagnement humain est toujours demandé explicitement par le membre.
      // CORIS ne reçoit, ne conserve et ne transfère aucun fonds.
      const intermediaryRequested = req.body?.request_intermediary === true;
      const sameCountry = seller?.country && seller.country === currentUser.country;
      const activeIntermediary =
        intermediaryRequested && sameCountry
          ? (activeIntermediaries || []).find(
              (item) => item.country === seller.country
            ) || null
          : null;
      const intermediaryRequired = intermediaryRequested;
      const intermediaryReason = [
        ...recommendationReasons,
        ...(intermediaryRequested ? ["Accompagnement demandé par les membres"] : []),
        ...(intermediaryRequested && !sameCountry
          ? ["Aucun représentant affectable : les participants ne sont pas dans le même pays"]
          : []),
      ].join(" · ");

      const commissionRate = settings.commissions_enabled
        ? Number(settings.commission_rate_percent || 0)
        : 0;
      const commissionAmount = Number(
        ((Number(claimedOffer.available_amount) * commissionRate) / 100).toFixed(2)
      );

      const targetAssetLabel =
        claimedOffer.exchange_category === "internal_to_internal"
          ? soughtStartup?.name || "Start-up cible"
          : claimedOffer.sought_asset_type === "FIAT"
          ? `Fiat (${claimedOffer.sought_fiat_currency || "FCFA"})`
          : claimedOffer.sought_asset_type;

      const { data: createdTx, error: txErr } = await supabase
        .from("coris_transactions")
        .insert([
          {
            offer_id: claimedOffer.id,
            seller_id: claimedOffer.creator_id,
            buyer_id: currentUser.id,
            intermediary_id: activeIntermediary?.id || null,
            intermediary_required: intermediaryRequired,
            intermediary_trigger_reason: intermediaryReason,
            intermediary_acknowledged_side: null,
            exchange_category: claimedOffer.exchange_category,
            source_startup_id: claimedOffer.source_startup_id,
            source_amount: Number(claimedOffer.available_amount),
            target_asset: targetAssetLabel,
            target_amount: Number(claimedOffer.desired_amount),
            status: "En attente d'acceptation",
            seller_confirmed_terms: false,
            buyer_confirmed_terms: true,
            seller_receiving_details: claimedOffer.private_receiving_details || {},
            buyer_receiving_details: {
              receiving_target: String(buyer_receiving_target).trim(),
              startup_label:
                sourceStartup?.recipient_identifier_label || "Email start-up",
              note: String(buyer_receiving_note || "").trim(),
            },
            seller_transfer_proof: null,
            buyer_transfer_proof: null,
            seller_received_confirmed: false,
            buyer_received_confirmed: false,
            commission_rate_applied: commissionRate,
            commission_amount: commissionAmount,
          },
        ])
        .select("*")
        .single();

      if (txErr) {
        // Compensation atomique en cas d'échec
        await supabase
          .from("coris_offers")
          .update({ status: "active", updated_at: new Date().toISOString() })
          .eq("id", claimedOffer.id)
          .eq("status", "matched");
        return res.status(500).json({ error: txErr.message });
      }

      await supabase.from("coris_messages").insert([
        {
          transaction_id: createdTx.id,
          offer_id: claimedOffer.id,
          sender_id: currentUser.id,
          recipient_id: claimedOffer.creator_id,
          body: `Proposition d'échange ouverte pour ${claimedOffer.available_amount} $ ${sourceStartup?.name || ""} contre ${claimedOffer.desired_amount} ${targetAssetLabel}. En attente de confirmation mutuelle des conditions.`,
          message_type: "system",
        },
      ]);

      await appendAuditLog(supabase, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "CREATE_TRANSACTION",
        targetTable: "coris_transactions",
        targetId: createdTx.id,
        metadata: {
          offer_id: claimedOffer.id,
          intermediary_required: intermediaryRequired,
          intermediary_requested: intermediaryRequested,
          recommendation_reasons: recommendationReasons,
        },
      });

      const hydrated = await hydrateTransaction(supabase, createdTx, currentUser);
      return res.status(201).json({ transaction: hydrated });
    } catch (err) {
      await supabase
        .from("coris_offers")
        .update({ status: "active", updated_at: new Date().toISOString() })
        .eq("id", claimedOffer.id)
        .eq("status", "matched");
      return res.status(500).json({ error: err?.message || "Erreur serveur." });
    }
  }

  if (method === "POST" && subPath.match(/^\/transactions\/[^/]+\/confirm-terms$/)) {
    const txId = subPath.split("/")[2];
    if (!isValidUuid(txId)) {
      return res.status(400).json({ error: "Identifiant de transaction invalide." });
    }
    const { data: tx } = await supabase
      .from("coris_transactions")
      .select("*")
      .eq("id", txId)
      .maybeSingle();

    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });
    const isSeller = tx.seller_id === currentUser.id;
    const isBuyer = tx.buyer_id === currentUser.id;
    if (!isSeller && !isBuyer) {
      return res.status(403).json({ error: "Accès refusé." });
    }
    if (tx.status !== "En attente d'acceptation") {
      return res.status(409).json({
        error: "Les conditions ne peuvent être confirmées qu'au statut En attente d'acceptation.",
      });
    }

    const sideField = isSeller ? "seller_confirmed_terms" : "buyer_confirmed_terms";
    if (tx[sideField]) {
      return res.status(409).json({ error: "Vous avez déjà confirmé l'accord." });
    }

    const otherConfirmed = isSeller
      ? Boolean(tx.buyer_confirmed_terms)
      : Boolean(tx.seller_confirmed_terms);

    const updateFields = {
      [sideField]: true,
      updated_at: new Date().toISOString(),
    };
    if (otherConfirmed) {
      updateFields.status = "Accord confirmé";
    }

    const { data: updatedTx, error } = await supabase
      .from("coris_transactions")
      .update(updateFields)
      .eq("id", txId)
      .eq("status", "En attente d'acceptation")
      .eq(sideField, false)
      .select("*")
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    if (!updatedTx) {
      return res.status(409).json({
        error: "Conflit d'état détecté. Rechargez la transaction.",
      });
    }

    if (updatedTx.status === "Accord confirmé") {
      await supabase.from("coris_messages").insert([
        {
          transaction_id: updatedTx.id,
          offer_id: updatedTx.offer_id,
          sender_id: currentUser.id,
          recipient_id: isSeller ? updatedTx.buyer_id : updatedTx.seller_id,
          body: "Accord confirmé par les deux membres. L'espace privé de transaction et les coordonnées de réception sont maintenant déverrouillés. CORIS REACTOR ne détient aucun fonds.",
          message_type: "system",
        },
      ]);
    }

    return res.status(200).json({
      transaction: await hydrateTransaction(supabase, updatedTx, currentUser),
    });
  }

  if (method === "POST" && subPath.match(/^\/transactions\/[^/]+\/start-transfer$/)) {
    const txId = subPath.split("/")[2];
    if (!isValidUuid(txId)) {
      return res.status(400).json({ error: "Identifiant de transaction invalide." });
    }
    const { data: updatedTx, error } = await supabase
      .from("coris_transactions")
      .update({
        status: "Transfert en cours",
        updated_at: new Date().toISOString(),
      })
      .eq("id", txId)
      .eq("status", "Accord confirmé")
      .eq("seller_confirmed_terms", true)
      .eq("buyer_confirmed_terms", true)
      .or(`seller_id.eq.${currentUser.id},buyer_id.eq.${currentUser.id}`)
      .select("*")
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    if (!updatedTx) {
      return res.status(409).json({
        error:
          "Transition impossible : accord mutuel requis ou accès refusé.",
      });
    }
    return res.status(200).json({
      transaction: await hydrateTransaction(supabase, updatedTx, currentUser),
    });
  }

  if (method === "POST" && subPath.match(/^\/transactions\/[^/]+\/submit-proof$/)) {
    const txId = subPath.split("/")[2];
    if (!isValidUuid(txId)) {
      return res.status(400).json({ error: "Identifiant de transaction invalide." });
    }
    const { data: tx } = await supabase
      .from("coris_transactions")
      .select("*")
      .eq("id", txId)
      .maybeSingle();

    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });
    const isSeller = tx.seller_id === currentUser.id;
    const isBuyer = tx.buyer_id === currentUser.id;
    if (!isSeller && !isBuyer) {
      return res.status(403).json({ error: "Accès refusé." });
    }
    if (
      !tx.seller_confirmed_terms ||
      !tx.buyer_confirmed_terms ||
      !["Accord confirmé", "Transfert en cours", "Preuve déposée"].includes(
        tx.status
      )
    ) {
      return res.status(409).json({
        error:
          "Le dépôt de preuve n'est autorisé qu'après confirmation mutuelle et avant clôture/litige.",
      });
    }

    const proofColumn = isSeller ? "seller_transfer_proof" : "buyer_transfer_proof";
    if (tx[proofColumn]) {
      return res.status(409).json({
        error:
          "Une preuve a déjà été enregistrée pour votre côté et ne peut être modifiée.",
      });
    }

    const body = req.body || {};
    if (containsForbiddenSecretPromptOrValue(JSON.stringify(body))) {
      return res.status(400).json({
        error:
          "Sécurité : ne déposez jamais de mot de passe, clé privée ou phrase secrète.",
      });
    }

    const isCryptoLeg =
      isBuyer &&
      tx.exchange_category === "internal_to_external" &&
      (tx.target_asset === "USDT" || tx.target_asset === "USDC");

    let proofRecord;
    if (isCryptoLeg) {
      const { txid, network, recipientAddress, amountSent, note } = body;
      if (!txid || !network || !recipientAddress || !amountSent) {
        return res.status(400).json({
          error:
            "Pour un transfert crypto, renseignez le TXID, le réseau, l'adresse destinataire et le montant.",
        });
      }
      const expectedRecipient = String(
        tx.seller_receiving_details?.receiving_target || ""
      ).trim();
      if (!expectedRecipient || String(recipientAddress).trim() !== expectedRecipient) {
        return res.status(400).json({
          error: "L'adresse destinataire doit correspondre exactement à l'adresse communiquée dans l'accord P2P.",
        });
      }
      if (
        !Number.isFinite(Number(amountSent)) ||
        Math.abs(Number(amountSent) - Number(tx.target_amount)) > 0.00000001
      ) {
        return res.status(400).json({
          error: "Le montant déclaré doit correspondre exactement au montant convenu entre les membres.",
        });
      }

      const verification = await verifyCorisCryptoTransfer({
        txid,
        network,
        recipientAddress: expectedRecipient,
        expectedAmount: tx.target_amount,
        asset: tx.target_asset,
      });
      if (verification.status === "rejected") {
        return res.status(400).json({ error: verification.reason });
      }
      proofRecord = {
        kind: "crypto",
        txid: String(txid).trim(),
        network: String(network).trim().toUpperCase(),
        tokenContract: verification.tokenContract || null,
        recipientAddress: expectedRecipient,
        amountSent: Number(amountSent),
        confirmations: Number(verification.confirmations || 0),
        verification,
        note: String(note || "").trim(),
        verificationNotice:
          verification.status === "verified"
            ? "Transfert vérifié automatiquement par CORIS en lecture seule sur le réseau blockchain."
            : `Vérification blockchain en attente : ${verification.reason}`,
        submittedAt: new Date().toISOString(),
        submittedBy: currentUser.id,
      };
    } else {
      const { reference, channel, amountSent, note } = body;
      if (!reference || !amountSent) {
        return res.status(400).json({
          error: "Renseignez la référence de transfert et le montant envoyé.",
        });
      }
      proofRecord = {
        kind:
          isSeller || tx.exchange_category === "internal_to_internal"
            ? "startup_internal"
            : "fiat",
        reference: String(reference).trim(),
        channel: String(
          channel || "Application officielle / Compte bénéficiaire"
        ).trim(),
        amountSent: Number(amountSent),
        note: String(note || "").trim(),
        verificationNotice:
          "Déclaration soumise — Le bénéficiaire doit vérifier la réception effective directement dans son application officielle ou compte bancaire.",
        submittedAt: new Date().toISOString(),
        submittedBy: currentUser.id,
      };
    }

    const { data: updatedTx, error } = await supabase
      .from("coris_transactions")
      .update({
        [proofColumn]: proofRecord,
        status:
          proofRecord.kind === "crypto" && proofRecord.verification?.status !== "verified"
            ? "Vérification indépendante"
            : "Preuve déposée",
        updated_at: new Date().toISOString(),
      })
      .eq("id", txId)
      .in("status", ["Accord confirmé", "Transfert en cours", "Preuve déposée"])
      .is(proofColumn, null)
      .select("*")
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    if (!updatedTx) {
      return res.status(409).json({
        error: "Impossible d'enregistrer la preuve (déjà soumise ou statut modifié).",
      });
    }

    await appendAuditLog(supabase, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "SUBMIT_TRANSFER_PROOF",
      targetTable: "coris_transactions",
      targetId: txId,
      metadata: { side: isSeller ? "seller" : "buyer", kind: proofRecord.kind },
    });

    return res.status(200).json({
      transaction: await hydrateTransaction(supabase, updatedTx, currentUser),
    });
  }

  if (method === "POST" && subPath.match(/^\/transactions\/[^/]+\/confirm-receipt$/)) {
    const txId = subPath.split("/")[2];
    if (!isValidUuid(txId)) {
      return res.status(400).json({ error: "Identifiant de transaction invalide." });
    }
    const { verifiedDirectly } = req.body || {};
    if (verifiedDirectly !== true) {
      return res.status(400).json({
        error:
          "Vous devez confirmer avoir vérifié la réception réelle directement dans votre application start-up ou compte.",
      });
    }

    let { data: tx } = await supabase
      .from("coris_transactions")
      .select("*")
      .eq("id", txId)
      .maybeSingle();

    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });
    const isSeller = tx.seller_id === currentUser.id;
    const isBuyer = tx.buyer_id === currentUser.id;
    if (!isSeller && !isBuyer) {
      return res.status(403).json({ error: "Accès refusé." });
    }
    const isCryptoExchange =
      tx.exchange_category === "internal_to_external" &&
      ["USDT", "USDC"].includes(String(tx.target_asset || "").toUpperCase());

    if (isCryptoExchange) {
      const cryptoProof = tx.buyer_transfer_proof;
      if (!cryptoProof?.txid) {
        return res.status(409).json({
          error: "Le TXID du transfert crypto doit être déposé avant toute confirmation.",
        });
      }
      if (cryptoProof.verification?.status !== "verified") {
        const verification = await verifyCorisCryptoTransfer({
          txid: cryptoProof.txid,
          network: cryptoProof.network,
          recipientAddress: tx.seller_receiving_details?.receiving_target,
          expectedAmount: tx.target_amount,
          asset: tx.target_asset,
        });
        if (verification.status !== "verified") {
          const updatedProof = { ...cryptoProof, verification };
          await supabase
            .from("coris_transactions")
            .update({
              buyer_transfer_proof: updatedProof,
              status: "Vérification indépendante",
              updated_at: new Date().toISOString(),
            })
            .eq("id", txId);
          return res.status(409).json({
            error: verification.reason || "Le transfert crypto n'est pas encore vérifié.",
          });
        }
        const updatedProof = {
          ...cryptoProof,
          tokenContract: verification.tokenContract || cryptoProof.tokenContract,
          confirmations: Number(verification.confirmations || 0),
          verification,
          verificationNotice: "Transfert vérifié automatiquement par CORIS en lecture seule sur le réseau blockchain.",
        };
        const { data: refreshedTx, error: refreshError } = await supabase
          .from("coris_transactions")
          .update({
            buyer_transfer_proof: updatedProof,
            status: "Preuve déposée",
            updated_at: new Date().toISOString(),
          })
          .eq("id", txId)
          .select("*")
          .single();
        if (refreshError) return res.status(500).json({ error: refreshError.message });
        tx = refreshedTx;
      }
    }

    if (!["Preuve déposée", "Réception confirmée"].includes(tx.status)) {
      return res.status(409).json({
        error:
          "La réception ne peut être confirmée qu'après le dépôt d'une preuve et, pour les cryptos, sa vérification blockchain.",
      });
    }

    // La fonction SQL contrôle elle-même la preuve crypto vérifiée avant clôture.
    const { data: updatedTx, error } = await supabase.rpc(
      "coris_confirm_receipt",
      {
        p_transaction_id: txId,
        p_user_id: currentUser.id,
        p_require_independent_verification: false,
      }
    );

    if (error) {
      const message = String(error.message || "");
      if (/CORIS_|not found|already confirmed|not allowed|invalid status/i.test(message)) {
        return res.status(409).json({ error: message.replace(/^CORIS_/, "") });
      }
      return res.status(500).json({ error: "Échec de confirmation de réception." });
    }
    if (!updatedTx) {
      return res.status(409).json({
        error: "Conflit d'état lors de la confirmation. Rechargez la transaction.",
      });
    }

    if (updatedTx.status === "Terminée") {
      await finalizeCompletedTransaction(supabase, updatedTx);
    }

    await appendAuditLog(supabase, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "CONFIRM_RECEIPT",
      targetTable: "coris_transactions",
      targetId: txId,
      metadata: {
        side: isSeller ? "seller" : "buyer",
        resulting_status: updatedTx.status,
      },
    });

    return res.status(200).json({
      transaction: await hydrateTransaction(supabase, updatedTx, currentUser),
    });
  }

  // Garde-fou : un intermédiaire ne peut jamais valider unilatéralement les deux côtés
  if (
    method === "POST" &&
    subPath.match(/^\/transactions\/[^/]+\/intermediary-acknowledge$/)
  ) {
    const txId = subPath.split("/")[2];
    const { data: tx } = await supabase
      .from("coris_transactions")
      .select("*")
      .eq("id", txId)
      .maybeSingle();
    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });

    const { data: assignedInter } = tx.intermediary_id
      ? await supabase
          .from("coris_intermediaries")
          .select("id, user_id")
          .eq("id", tx.intermediary_id)
          .maybeSingle()
      : { data: null };

    const isAssigned =
      assignedInter && assignedInter.user_id === currentUser.id;
    if (!isAssigned && !isAdminUser(currentUser)) {
      return res.status(403).json({
        error: "Seul l'intermédiaire reconnu assigné ou un administrateur peut intervenir.",
      });
    }

    const { side, note } = req.body || {};
    if (side !== "seller" && side !== "buyer") {
      return res
        .status(400)
        .json({ error: "Précisez le côté vérifié ('seller' ou 'buyer')." });
    }

    // Opération atomique : uniquement si intermediary_acknowledged_side est NULL (ou identique)
    const { data: updatedTx, error } = await supabase
      .from("coris_transactions")
      .update({
        intermediary_acknowledged_side: side,
        updated_at: new Date().toISOString(),
      })
      .eq("id", txId)
      .is("intermediary_acknowledged_side", null)
      .select("*")
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    if (!updatedTx) {
      return res.status(403).json({
        error:
          "Règle de sécurité CORIS REACTOR : un intermédiaire ne peut jamais valider unilatéralement les deux côtés d'une transaction.",
      });
    }

    if (note) {
      await supabase.from("coris_messages").insert([
        {
          transaction_id: tx.id,
          offer_id: tx.offer_id,
          sender_id: currentUser.id,
          recipient_id: tx.seller_id,
          body: `[Médiation Intermédiaire — Côté ${side === "seller" ? "Cédant" : "Contrepartie"}] ${String(note).trim()}`,
          message_type: "mediation",
        },
      ]);
    }

    await appendAuditLog(supabase, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "INTERMEDIARY_SIDE_ACK",
      targetTable: "coris_transactions",
      targetId: tx.id,
      metadata: { side },
    });

    return res.status(200).json({
      transaction: await hydrateTransaction(supabase, updatedTx, currentUser),
    });
  }

  if (method === "POST" && subPath.match(/^\/transactions\/[^/]+\/cancel$/)) {
    const txId = subPath.split("/")[2];
    if (!isValidUuid(txId)) {
      return res.status(400).json({ error: "Identifiant de transaction invalide." });
    }
    const { data: tx } = await supabase
      .from("coris_transactions")
      .select("*")
      .eq("id", txId)
      .maybeSingle();

    if (!tx) return res.status(404).json({ error: "Transaction introuvable." });
    if (
      tx.seller_id !== currentUser.id &&
      tx.buyer_id !== currentUser.id &&
      !isAdminUser(currentUser)
    ) {
      return res.status(403).json({ error: "Accès refusé." });
    }

    // Annulation uniquement avant tout dépôt de preuve. Après une preuve,
    // le dossier doit suivre le processus de litige.
    const { data: updatedTx, error } = await supabase
      .from("coris_transactions")
      .update({
        status: "Annulée",
        updated_at: new Date().toISOString(),
      })
      .eq("id", txId)
      .in("status", ["En attente d'acceptation", "Accord confirmé"])
      .is("seller_transfer_proof", null)
      .is("buyer_transfer_proof", null)
      .eq("seller_received_confirmed", false)
      .eq("buyer_received_confirmed", false)
      .select("*")
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    if (!updatedTx) {
      return res.status(409).json({
        error: "Annulation impossible après dépôt d'une preuve ou confirmation de réception. Ouvrez un litige si nécessaire.",
      });
    }

    await supabase
      .from("coris_offers")
      .update({ status: "active", updated_at: new Date().toISOString() })
      .eq("id", updatedTx.offer_id)
      .eq("status", "matched");

    await appendAuditLog(supabase, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: "CANCEL_TRANSACTION",
      targetTable: "coris_transactions",
      targetId: txId,
      metadata: {},
    });

    return res.status(200).json({
      transaction: await hydrateTransaction(supabase, updatedTx, currentUser),
    });
  }

  // -------------------------------------------------------------------------
  // 6. MESSAGERIE ENTRE MEMBRES (Supabase coris_messages)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/messages") {
    const { transactionId } = req.query || {};
    let query = supabase
      .from("coris_messages")
      .select("*")
      .order("created_at", { ascending: true });

    if (!isAdminUser(currentUser)) {
      query = query.or(
        `sender_id.eq.${currentUser.id},recipient_id.eq.${currentUser.id}`
      );
    }
    if (transactionId) {
      query = query.eq("transaction_id", String(transactionId));
    }

    const { data: msgs, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const userIds = [
      ...new Set((msgs || []).flatMap((m) => [m.sender_id, m.recipient_id])),
    ];
    const { data: profs } =
      userIds.length > 0
        ? await supabase
            .from("coris_profiles")
            .select("id, full_name")
            .in("id", userIds)
        : { data: [] };
    const namesMap = new Map((profs || []).map((p) => [p.id, p.full_name]));

    return res.status(200).json({
      messages: (msgs || []).map((m) => ({
        ...m,
        sender_name: namesMap.get(m.sender_id) || "Membre",
        recipient_name: namesMap.get(m.recipient_id) || "Membre",
      })),
    });
  }

  if (method === "POST" && subPath === "/messages") {
    const { transaction_id, offer_id, recipient_id, body } = req.body || {};
    if (!recipient_id || !body || !String(body).trim()) {
      return res.status(400).json({ error: "Destinataire et message requis." });
    }
    if (containsForbiddenSecretPromptOrValue(body)) {
      return res.status(400).json({
        error:
          "Sécurité : ne partagez jamais de mot de passe bancaire, clé privée ou seed phrase.",
      });
    }

    // Vérifier que l'expéditeur et le destinataire appartiennent bien à la transaction liée
    if (transaction_id) {
      const { data: tx } = await supabase
        .from("coris_transactions")
        .select("id, seller_id, buyer_id")
        .eq("id", String(transaction_id))
        .maybeSingle();
      if (!tx) {
        return res.status(404).json({ error: "Transaction liée introuvable." });
      }
      const isParticipant =
        tx.seller_id === currentUser.id ||
        tx.buyer_id === currentUser.id ||
        isAdminUser(currentUser);
      const validRecipient =
        recipient_id === tx.seller_id || recipient_id === tx.buyer_id;
      if (!isParticipant || !validRecipient) {
        return res.status(403).json({
          error: "Vous ne pouvez écrire qu'à votre contrepartie dans cette transaction.",
        });
      }
    }

    const { data: newMsg, error } = await supabase
      .from("coris_messages")
      .insert([
        {
          transaction_id: transaction_id || null,
          offer_id: offer_id || null,
          sender_id: currentUser.id,
          recipient_id: String(recipient_id),
          body: String(body).trim(),
          message_type: "member",
        },
      ])
      .select("*")
      .single();

    if (error) return res.status(500).json({ error: error.message });
    return res.status(201).json({ message: newMsg });
  }

  // -------------------------------------------------------------------------
  // 7. ASSISTANCE, LITIGES & SIGNALEMENTS (Supabase coris_disputes)
  // -------------------------------------------------------------------------
  if (method === "GET" && subPath === "/disputes") {
    let query = supabase
      .from("coris_disputes")
      .select("*")
      .order("created_at", { ascending: false });

    if (!isAdminUser(currentUser)) {
      query = query.or(
        `reporter_id.eq.${currentUser.id},target_user_id.eq.${currentUser.id}`
      );
    }

    const { data: dispList, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const reporterIds = [
      ...new Set((dispList || []).map((d) => d.reporter_id).filter(Boolean)),
    ];
    const { data: profs } =
      reporterIds.length > 0
        ? await supabase
            .from("coris_profiles")
            .select("id, full_name")
            .in("id", reporterIds)
        : { data: [] };
    const namesMap = new Map((profs || []).map((p) => [p.id, p.full_name]));

    return res.status(200).json({
      disputes: (dispList || []).map((d) => ({
        ...d,
        reporter_name: namesMap.get(d.reporter_id) || "Membre",
      })),
    });
  }

  if (method === "POST" && subPath === "/disputes") {
    const { transaction_id, target_user_id, kind, reason, details } = req.body || {};
    if (!reason || !details) {
      return res
        .status(400)
        .json({ error: "Le motif et la description détaillée sont requis." });
    }
    const normalizedKind = kind === "report" ? "report" : "dispute";

    let resolvedTargetId = target_user_id || null;
    if (transaction_id) {
      const { data: tx } = await supabase
        .from("coris_transactions")
        .select("id, seller_id, buyer_id, status")
        .eq("id", String(transaction_id))
        .maybeSingle();

      if (!tx) {
        return res.status(404).json({ error: "Transaction introuvable." });
      }
      if (tx.seller_id !== currentUser.id && tx.buyer_id !== currentUser.id) {
        return res.status(403).json({
          error: "Vous ne pouvez ouvrir un litige que sur vos propres transactions.",
        });
      }
      if (!resolvedTargetId) {
        resolvedTargetId =
          tx.seller_id === currentUser.id ? tx.buyer_id : tx.seller_id;
      }
      if (normalizedKind === "dispute") {
        await supabase
          .from("coris_transactions")
          .update({
            status: "Litige ouvert",
            updated_at: new Date().toISOString(),
          })
          .eq("id", tx.id)
          .not("status", "in", '("Terminée","Annulée","Litige ouvert")');
      }
    }

    const { data: newDispute, error } = await supabase
      .from("coris_disputes")
      .insert([
        {
          transaction_id: transaction_id || null,
          reporter_id: currentUser.id,
          target_user_id: resolvedTargetId,
          kind: normalizedKind,
          reason: String(reason).trim(),
          details: String(details).trim(),
          status: "open",
          admin_resolution: "",
        },
      ])
      .select("*")
      .single();

    if (error) return res.status(500).json({ error: error.message });

    if (resolvedTargetId) {
      const { data: targetUser } = await supabase
        .from("coris_profiles")
        .select("id, reports_count, dispute_count")
        .eq("id", resolvedTargetId)
        .maybeSingle();
      if (targetUser) {
        const counterField =
          normalizedKind === "report" ? "reports_count" : "dispute_count";
        await supabase
          .from("coris_profiles")
          .update({
            [counterField]: Number(targetUser[counterField] || 0) + 1,
            updated_at: new Date().toISOString(),
          })
          .eq("id", targetUser.id);
      }
    }

    await appendAuditLog(supabase, {
      actorId: currentUser.id,
      actorEmail: currentUser.email,
      action: normalizedKind === "report" ? "CREATE_REPORT" : "OPEN_DISPUTE",
      targetTable: "coris_disputes",
      targetId: newDispute.id,
      metadata: { reason: newDispute.reason, transaction_id: transaction_id || null },
    });

    return res.status(201).json({
      dispute: { ...newDispute, reporter_name: currentUser.full_name },
    });
  }

  // -------------------------------------------------------------------------
  // 8. ADMINISTRATION (protégée par JWT Supabase + rôle admin vérifié serveur)
  // -------------------------------------------------------------------------
  if (subPath.startsWith("/admin")) {
    if (!isAdminUser(currentUser)) {
      return res.status(403).json({
        error: "Accès refusé. Privilèges administrateur requis.",
      });
    }

    if (method === "GET" && subPath === "/admin/overview") {
      const [
        { data: members },
        { data: startups },
        { data: offers },
        { data: transactions },
        { data: intermediaries },
        { data: disputes },
        settings,
        { data: auditLogs },
      ] = await Promise.all([
        supabase
          .from("coris_profiles")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("coris_startups")
          .select("*")
          .order("created_at", { ascending: true }),
        supabase
          .from("coris_offers")
          .select(PUBLIC_OFFER_COLUMNS)
          .order("created_at", { ascending: false }),
        supabase
          .from("coris_transactions")
          .select("*")
          .order("updated_at", { ascending: false }),
        supabase
          .from("coris_intermediaries")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("coris_disputes")
          .select("*")
          .order("created_at", { ascending: false }),
        getPlatformSettings(supabase),
        supabase
          .from("coris_audit_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

      const profilesMap = new Map((members || []).map((m) => [m.id, m]));
      const startupsMap = new Map((startups || []).map((s) => [s.id, s]));
      const intermediariesMap = new Map(
        (intermediaries || []).map((i) => [i.id, i])
      );

      return res.status(200).json({
        members: (members || []).map((m) => ({
          ...m,
          reputation: computeReputation(m),
        })),
        startups: startups || [],
        offers: (offers || []).map((o) => ({
          ...o,
          available_amount: Number(o.available_amount),
          desired_amount: Number(o.desired_amount),
          source_startup: startupsMap.get(o.source_startup_id) || null,
          sought_startup: o.sought_startup_id
            ? startupsMap.get(o.sought_startup_id) || null
            : null,
          creator: sanitizePublicProfile(profilesMap.get(o.creator_id)),
        })),
        transactions: (transactions || []).map((t) =>
          redactTransactionForViewer(
            t,
            currentUser,
            profilesMap,
            startupsMap,
            intermediariesMap
          )
        ),
        intermediaries: intermediaries || [],
        disputes: (disputes || []).map((d) => ({
          ...d,
          reporter_name: profilesMap.get(d.reporter_id)?.full_name || "Membre",
        })),
        settings,
        audit_logs: auditLogs || [],
      });
    }

    if (method === "PATCH" && subPath.match(/^\/admin\/members\/[^/]+$/)) {
      const memberId = subPath.split("/")[3];
      const { kyc_status, is_suspended, role, suspicious_flags } = req.body || {};
      const updates = { updated_at: new Date().toISOString() };

      if (
        kyc_status &&
        ["unverified", "pending", "verified", "rejected"].includes(kyc_status)
      ) {
        updates.kyc_status = kyc_status;
      }
      if (typeof is_suspended === "boolean") {
        if (memberId === currentUser.id && is_suspended) {
          return res.status(400).json({
            error: "Vous ne pouvez pas suspendre votre propre compte.",
          });
        }
        updates.is_suspended = is_suspended;
      }
      if (role !== undefined) {
        if (!["member", "intermediary", "admin", "super_admin"].includes(role)) {
          return res.status(400).json({ error: "Rôle demandé invalide." });
        }
        if (currentUser.role !== "super_admin") {
          return res.status(403).json({
            error: "Seul un super_admin peut modifier les rôles des membres.",
          });
        }
        if (memberId === currentUser.id && role !== currentUser.role) {
          return res.status(400).json({
            error: "Vous ne pouvez pas modifier votre propre rôle.",
          });
        }
        updates.role = role;
      }
      if (typeof suspicious_flags === "number" && suspicious_flags >= 0) {
        updates.suspicious_flags = suspicious_flags;
      }

      const { data: updated, error } = await supabase
        .from("coris_profiles")
        .update(updates)
        .eq("id", memberId)
        .select("*")
        .maybeSingle();

      if (error) return res.status(500).json({ error: error.message });
      if (!updated) return res.status(404).json({ error: "Membre introuvable." });

      await appendAuditLog(supabase, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_UPDATE_MEMBER",
        targetTable: "coris_profiles",
        targetId: memberId,
        metadata: { kyc_status, is_suspended, role, suspicious_flags },
      });

      return res.status(200).json({
        member: { ...updated, reputation: computeReputation(updated) },
      });
    }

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

      const { data: newStartup, error } = await supabase
        .from("coris_startups")
        .insert([
          {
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
          },
        ])
        .select("*")
        .single();

      if (error) {
        const status = error.code === "23505" ? 409 : 500;
        return res.status(status).json({ error: error.message });
      }

      await appendAuditLog(supabase, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_CREATE_STARTUP",
        targetTable: "coris_startups",
        targetId: newStartup.id,
        metadata: { name: newStartup.name },
      });

      return res.status(201).json({ startup: newStartup });
    }

    if (method === "PATCH" && subPath.match(/^\/admin\/startups\/[^/]+$/)) {
      const startupId = subPath.split("/")[3];
      const allowed = [
        "name",
        "logo_url",
        "credit_type",
        "transfer_conditions",
        "recipient_identifier_label",
        "transferability_rules",
        "is_active",
        "allows_internal_p2p",
      ];
      const updates = { updated_at: new Date().toISOString() };
      for (const f of allowed) {
        if (req.body && req.body[f] !== undefined) {
          updates[f] = req.body[f];
        }
      }

      const { data: updated, error } = await supabase
        .from("coris_startups")
        .update(updates)
        .eq("id", startupId)
        .select("*")
        .maybeSingle();

      if (error) return res.status(500).json({ error: error.message });
      if (!updated) return res.status(404).json({ error: "Start-up introuvable." });

      await appendAuditLog(supabase, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_UPDATE_STARTUP",
        targetTable: "coris_startups",
        targetId: startupId,
        metadata: { name: updated.name, is_active: updated.is_active },
      });

      return res.status(200).json({ startup: updated });
    }

    if (method === "PATCH" && subPath.match(/^\/admin\/offers\/[^/]+$/)) {
      const offerId = subPath.split("/")[3];
      const { status } = req.body || {};
      if (!status || !["active", "paused", "closed", "flagged"].includes(status)) {
        return res.status(400).json({ error: "Statut invalide." });
      }

      const { data: updated, error } = await supabase
        .from("coris_offers")
        .update({ status, updated_at: new Date().toISOString() })
        .eq("id", offerId)
        .select(PUBLIC_OFFER_COLUMNS)
        .maybeSingle();

      if (error) return res.status(500).json({ error: error.message });
      if (!updated) return res.status(404).json({ error: "Offre introuvable." });

      await appendAuditLog(supabase, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_MODERATE_OFFER",
        targetTable: "coris_offers",
        targetId: offerId,
        metadata: { status },
      });

      return res.status(200).json({ offer: updated });
    }

    if (method === "PATCH" && subPath.match(/^\/admin\/transactions\/[^/]+$/)) {
      const txId = subPath.split("/")[3];
      const { status, intermediary_id } = req.body || {};

      const { data: currentTx } = await supabase
        .from("coris_transactions")
        .select("*")
        .eq("id", txId)
        .maybeSingle();
      if (!currentTx) {
        return res.status(404).json({ error: "Transaction introuvable." });
      }

      const updates = { updated_at: new Date().toISOString() };
      if (intermediary_id !== undefined) {
        updates.intermediary_id = intermediary_id || null;
      }
      if (status && TRANSACTION_STATUSES.includes(status)) {
        if (status === "Terminée") {
          const isCryptoExchange =
            currentTx.exchange_category === "internal_to_external" &&
            ["USDT", "USDC"].includes(String(currentTx.target_asset || "").toUpperCase());
          if (
            !currentTx.seller_received_confirmed ||
            !currentTx.buyer_received_confirmed ||
            (isCryptoExchange &&
              currentTx.buyer_transfer_proof?.verification?.status !== "verified")
          ) {
            return res.status(409).json({
              error: "Clôture administrative refusée : les deux confirmations des membres sont requises et tout transfert crypto doit être vérifié sur la blockchain.",
            });
          }
        }
        updates.status = status;
      }

      // Opération atomique conditionnée à l'état lu pour éviter double incrémentation
      const { data: updatedTx, error } = await supabase
        .from("coris_transactions")
        .update(updates)
        .eq("id", txId)
        .eq("status", currentTx.status)
        .select("*")
        .maybeSingle();

      if (error) return res.status(500).json({ error: error.message });
      if (!updatedTx) {
        return res.status(409).json({
          error: "La transaction a été modifiée simultanément. Rechargez la vue.",
        });
      }

      if (
        updatedTx.status === "Terminée" &&
        currentTx.status !== "Terminée"
      ) {
        await finalizeCompletedTransaction(supabase, updatedTx);
      }

      await appendAuditLog(supabase, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_UPDATE_TRANSACTION",
        targetTable: "coris_transactions",
        targetId: txId,
        metadata: {
          previous_status: currentTx.status,
          status: updatedTx.status,
          intermediary_id: updatedTx.intermediary_id,
        },
      });

      return res.status(200).json({
        transaction: await hydrateTransaction(supabase, updatedTx, currentUser),
      });
    }

    if (method === "POST" && subPath === "/admin/intermediaries") {
      const {
        full_name,
        email,
        country,
        specialty,
        max_recommended_amount,
        kyc_verified,
        notes,
      } = req.body || {};
      if (!full_name || !email || !country) {
        return res.status(400).json({
          error: "Nom complet, email et pays requis pour l'intermédiaire.",
        });
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      const { data: linkedProfile } = await supabase
        .from("coris_profiles")
        .select("id, role")
        .eq("email", normalizedEmail)
        .maybeSingle();

      const { data: newInter, error } = await supabase
        .from("coris_intermediaries")
        .insert([
          {
            user_id: linkedProfile?.id || null,
            full_name: String(full_name).trim(),
            email: normalizedEmail,
            country: String(country).trim(),
            specialty: String(
              specialty || "Médiation P2P start-up & liquidités"
            ).trim(),
            kyc_verified: Boolean(kyc_verified),
            status: kyc_verified ? "active" : "pending",
            max_recommended_amount: Number(max_recommended_amount || 5000),
            completed_interventions: 0,
            notes: String(notes || "").trim(),
          },
        ])
        .select("*")
        .single();

      if (error) return res.status(500).json({ error: error.message });

      if (linkedProfile && linkedProfile.role === "member") {
        await supabase
          .from("coris_profiles")
          .update({ role: "intermediary", updated_at: new Date().toISOString() })
          .eq("id", linkedProfile.id);
      }

      await appendAuditLog(supabase, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_ADD_INTERMEDIARY",
        targetTable: "coris_intermediaries",
        targetId: newInter.id,
        metadata: {
          full_name: newInter.full_name,
          kyc_verified: newInter.kyc_verified,
        },
      });

      return res.status(201).json({ intermediary: newInter });
    }

    if (method === "PATCH" && subPath.match(/^\/admin\/intermediaries\/[^/]+$/)) {
      const interId = subPath.split("/")[3];
      const { status, kyc_verified, max_recommended_amount, notes } = req.body || {};
      const updates = { updated_at: new Date().toISOString() };
      if (status && ["pending", "active", "suspended"].includes(status)) {
        updates.status = status;
      }
      if (typeof kyc_verified === "boolean") updates.kyc_verified = kyc_verified;
      if (typeof max_recommended_amount === "number") {
        updates.max_recommended_amount = max_recommended_amount;
      }
      if (notes !== undefined) updates.notes = String(notes);

      const { data: updated, error } = await supabase
        .from("coris_intermediaries")
        .update(updates)
        .eq("id", interId)
        .select("*")
        .maybeSingle();

      if (error) return res.status(500).json({ error: error.message });
      if (!updated) {
        return res.status(404).json({ error: "Intermédiaire introuvable." });
      }

      await appendAuditLog(supabase, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_UPDATE_INTERMEDIARY",
        targetTable: "coris_intermediaries",
        targetId: interId,
        metadata: { status: updated.status, kyc_verified: updated.kyc_verified },
      });

      return res.status(200).json({ intermediary: updated });
    }

    if (method === "PATCH" && subPath.match(/^\/admin\/disputes\/[^/]+$/)) {
      const dispId = subPath.split("/")[3];
      const { status, admin_resolution } = req.body || {};
      const updates = {
        resolved_by: currentUser.id,
        updated_at: new Date().toISOString(),
      };
      if (
        status &&
        ["open", "investigating", "resolved", "dismissed"].includes(status)
      ) {
        updates.status = status;
      }
      if (admin_resolution !== undefined) {
        updates.admin_resolution = String(admin_resolution).trim();
      }

      const { data: updated, error } = await supabase
        .from("coris_disputes")
        .update(updates)
        .eq("id", dispId)
        .select("*")
        .maybeSingle();

      if (error) return res.status(500).json({ error: error.message });
      if (!updated) return res.status(404).json({ error: "Dossier introuvable." });

      await appendAuditLog(supabase, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_RESOLVE_DISPUTE",
        targetTable: "coris_disputes",
        targetId: dispId,
        metadata: { status: updated.status },
      });

      return res.status(200).json({ dispute: updated });
    }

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

      const updates = {
        id: "default",
        updated_by: currentUser.id,
        updated_at: new Date().toISOString(),
      };

      if (
        typeof intermediary_amount_threshold === "number" &&
        intermediary_amount_threshold >= 0
      ) {
        updates.intermediary_amount_threshold = intermediary_amount_threshold;
      }
      if (
        typeof intermediary_min_tx_threshold === "number" &&
        intermediary_min_tx_threshold >= 0
      ) {
        updates.intermediary_min_tx_threshold = intermediary_min_tx_threshold;
      }
      if (typeof max_unverified_amount === "number" && max_unverified_amount >= 0) {
        updates.max_unverified_amount = max_unverified_amount;
      }
      if (typeof require_independent_verification_crypto === "boolean") {
        updates.require_independent_verification_crypto =
          require_independent_verification_crypto;
      }
      if (typeof commissions_enabled === "boolean") {
        updates.commissions_enabled = commissions_enabled;
      }
      if (
        typeof commission_rate_percent === "number" &&
        commission_rate_percent >= 0 &&
        commission_rate_percent <= 20
      ) {
        updates.commission_rate_percent = commission_rate_percent;
      }
      if (typeof maintenance_mode === "boolean") {
        updates.maintenance_mode = maintenance_mode;
      }

      const { data: saved, error } = await supabase
        .from("coris_platform_settings")
        .upsert([updates], { onConflict: "id" })
        .select("*")
        .single();

      if (error) return res.status(500).json({ error: error.message });

      await appendAuditLog(supabase, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "ADMIN_UPDATE_SETTINGS",
        targetTable: "coris_platform_settings",
        targetId: "default",
        metadata: saved,
      });

      return res.status(200).json({ settings: saved });
    }
  }

  return res
    .status(404)
    .json({ error: "Point d'accès CORIS REACTOR introuvable." });
}

async function finalizeCompletedTransaction(supabase, tx) {
  const now = new Date().toISOString();
  await supabase
    .from("coris_offers")
    .update({ status: "closed", updated_at: now })
    .eq("id", tx.offer_id)
    .neq("status", "closed");

  const [{ data: seller }, { data: buyer }] = await Promise.all([
    supabase
      .from("coris_profiles")
      .select("id, verified_tx_count")
      .eq("id", tx.seller_id)
      .maybeSingle(),
    supabase
      .from("coris_profiles")
      .select("id, verified_tx_count")
      .eq("id", tx.buyer_id)
      .maybeSingle(),
  ]);

  if (seller) {
    await supabase
      .from("coris_profiles")
      .update({
        verified_tx_count: Number(seller.verified_tx_count || 0) + 1,
        updated_at: now,
      })
      .eq("id", seller.id)
      .eq("verified_tx_count", Number(seller.verified_tx_count || 0));
  }
  if (buyer) {
    await supabase
      .from("coris_profiles")
      .update({
        verified_tx_count: Number(buyer.verified_tx_count || 0) + 1,
        updated_at: now,
      })
      .eq("id", buyer.id)
      .eq("verified_tx_count", Number(buyer.verified_tx_count || 0));
  }
  if (tx.intermediary_id) {
    const { data: inter } = await supabase
      .from("coris_intermediaries")
      .select("id, completed_interventions")
      .eq("id", tx.intermediary_id)
      .maybeSingle();
    if (inter) {
      await supabase
        .from("coris_intermediaries")
        .update({
          completed_interventions:
            Number(inter.completed_interventions || 0) + 1,
          updated_at: now,
        })
        .eq("id", inter.id)
        .eq(
          "completed_interventions",
          Number(inter.completed_interventions || 0)
        );
    }
  }
}
