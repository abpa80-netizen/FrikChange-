-- ============================================================================
-- CORIS REACTOR - Migration SQL additive et non destructive pour Supabase
-- Préserve toutes les tables existantes (ex: announcements).
-- Exécuter dans le SQL Editor de votre projet Supabase existant.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. PROFILS MEMBRES & RÉPUTATION
CREATE TABLE IF NOT EXISTS public.coris_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Côte d''Ivoire',
  phone TEXT DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'intermediary', 'admin', 'super_admin')),
  kyc_status TEXT NOT NULL DEFAULT 'unverified' CHECK (kyc_status IN ('unverified', 'pending', 'verified', 'rejected')),
  kyc_document_ref TEXT DEFAULT '',
  kyc_submitted_at TIMESTAMPTZ,
  verified_tx_count INTEGER NOT NULL DEFAULT 0,
  dispute_count INTEGER NOT NULL DEFAULT 0,
  reports_count INTEGER NOT NULL DEFAULT 0,
  suspicious_flags INTEGER NOT NULL DEFAULT 0,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. START-UP PARTENAIRES PRISES EN CHARGE
CREATE TABLE IF NOT EXISTS public.coris_startups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  logo_url TEXT DEFAULT '',
  credit_type TEXT NOT NULL,
  transfer_conditions TEXT NOT NULL,
  recipient_identifier_label TEXT NOT NULL DEFAULT 'Email du compte start-up',
  transferability_rules TEXT NOT NULL,
  allows_internal_p2p BOOLEAN NOT NULL DEFAULT TRUE,
  external_recharge_non_transferable BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Données initiales obligatoires : Reactor et MLC
INSERT INTO public.coris_startups (
  slug, name, logo_url, credit_type, transfer_conditions,
  recipient_identifier_label, transferability_rules,
  allows_internal_p2p, external_recharge_non_transferable, is_active
)
VALUES
  (
    'reactor',
    'Reactor',
    '',
    'Crédit interne Reactor ($ Reactor)',
    'Transfert direct entre comptes Reactor via l''application officielle Reactor à l''aide de l''adresse email du bénéficiaire.',
    'Email du compte Reactor',
    'Seuls les crédits internes Reactor acquis et marqués transférables dans l''application officielle peuvent être cédés en P2P. Les recharges externes en USDT/USDC ne sont jamais automatiquement considérées comme transférables et ne peuvent pas être converties directement vers MLC.',
    TRUE,
    TRUE,
    TRUE
  ),
  (
    'mlc',
    'MLC',
    '',
    'Crédit interne MLC ($ MLC)',
    'Transfert interne direct membre-à-membre au sein de l''application officielle MLC par email vérifié du destinataire.',
    'Email du compte MLC',
    'Uniquement valable pour les crédits internes MLC transférables. Toute recharge externe (USDT/USDC) demeure non transférable sauf mention officielle contraire dans l''application MLC. Aucune passerelle directe MLC -> Reactor n''existe.',
    TRUE,
    TRUE,
    TRUE
  )
ON CONFLICT (slug) DO NOTHING;

-- 3. OFFRES P2P (UNIQUEMENT CRÉDIT INTERNE -> CRÉDIT INTERNE OU CRÉDIT INTERNE -> LIQUIDITÉ EXTERNE)
CREATE TABLE IF NOT EXISTS public.coris_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.coris_profiles(id) ON DELETE CASCADE,
  exchange_category TEXT NOT NULL CHECK (exchange_category IN ('internal_to_internal', 'internal_to_external')),
  source_startup_id UUID NOT NULL REFERENCES public.coris_startups(id),
  available_amount NUMERIC(18, 2) NOT NULL CHECK (available_amount > 0),
  sought_asset_type TEXT NOT NULL CHECK (sought_asset_type IN ('STARTUP', 'USDT', 'USDC', 'FIAT')),
  sought_startup_id UUID REFERENCES public.coris_startups(id),
  sought_fiat_currency TEXT DEFAULT '',
  desired_amount NUMERIC(18, 2) NOT NULL CHECK (desired_amount > 0),
  exchange_rate TEXT NOT NULL,
  country TEXT NOT NULL,
  terms TEXT NOT NULL DEFAULT '',
  confirmed_transferable_internal BOOLEAN NOT NULL DEFAULT TRUE CHECK (confirmed_transferable_internal = TRUE),
  -- Coordonnées confidentielles (jamais exposées publiquement sur le Marketplace)
  private_receiving_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'matched', 'paused', 'closed', 'flagged')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_valid_exchange_category CHECK (
    (exchange_category = 'internal_to_internal' AND sought_asset_type = 'STARTUP' AND sought_startup_id IS NOT NULL AND sought_startup_id <> source_startup_id)
    OR
    (exchange_category = 'internal_to_external' AND sought_asset_type IN ('USDT', 'USDC', 'FIAT') AND sought_startup_id IS NULL)
  )
);

-- 4. INTERMÉDIAIRES RECONNUS
CREATE TABLE IF NOT EXISTS public.coris_intermediaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.coris_profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  country TEXT NOT NULL,
  specialty TEXT NOT NULL DEFAULT 'Médiation P2P start-up & liquidités',
  kyc_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended')),
  max_recommended_amount NUMERIC(18, 2) NOT NULL DEFAULT 5000,
  completed_interventions INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. TRANSACTIONS P2P & CYCLE DE VIE STRICT (9 STATUTS)
CREATE TABLE IF NOT EXISTS public.coris_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES public.coris_offers(id) ON DELETE RESTRICT,
  seller_id UUID NOT NULL REFERENCES public.coris_profiles(id),
  buyer_id UUID NOT NULL REFERENCES public.coris_profiles(id),
  intermediary_id UUID REFERENCES public.coris_intermediaries(id),
  intermediary_required BOOLEAN NOT NULL DEFAULT FALSE,
  intermediary_trigger_reason TEXT DEFAULT '',
  intermediary_acknowledged_side TEXT CHECK (intermediary_acknowledged_side IN ('seller', 'buyer')),
  exchange_category TEXT NOT NULL CHECK (exchange_category IN ('internal_to_internal', 'internal_to_external')),
  source_startup_id UUID NOT NULL REFERENCES public.coris_startups(id),
  source_amount NUMERIC(18, 2) NOT NULL CHECK (source_amount > 0),
  target_asset TEXT NOT NULL,
  target_amount NUMERIC(18, 2) NOT NULL CHECK (target_amount > 0),
  status TEXT NOT NULL DEFAULT 'En attente d''acceptation' CHECK (
    status IN (
      'En attente d''acceptation',
      'Accord confirmé',
      'Transfert en cours',
      'Preuve déposée',
      'Réception confirmée',
      'Vérification indépendante',
      'Terminée',
      'Litige ouvert',
      'Annulée'
    )
  ),
  seller_confirmed_terms BOOLEAN NOT NULL DEFAULT FALSE,
  buyer_confirmed_terms BOOLEAN NOT NULL DEFAULT FALSE,
  seller_receiving_details JSONB DEFAULT '{}'::jsonb,
  buyer_receiving_details JSONB DEFAULT '{}'::jsonb,
  seller_transfer_proof JSONB,
  buyer_transfer_proof JSONB,
  seller_received_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  buyer_received_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  commission_rate_applied NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  commission_amount NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_distinct_parties CHECK (seller_id <> buyer_id)
);

-- 6. MESSAGERIE PRIVÉE ENTRE MEMBRES
CREATE TABLE IF NOT EXISTS public.coris_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID REFERENCES public.coris_transactions(id) ON DELETE CASCADE,
  offer_id UUID REFERENCES public.coris_offers(id) ON DELETE SET NULL,
  sender_id UUID NOT NULL REFERENCES public.coris_profiles(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.coris_profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'member' CHECK (message_type IN ('member', 'system', 'mediation')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. LITIGES & SIGNALEMENTS
CREATE TABLE IF NOT EXISTS public.coris_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID REFERENCES public.coris_transactions(id) ON DELETE CASCADE,
  reporter_id UUID NOT NULL REFERENCES public.coris_profiles(id) ON DELETE CASCADE,
  target_user_id UUID REFERENCES public.coris_profiles(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'dispute' CHECK (kind IN ('dispute', 'report')),
  reason TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved', 'dismissed')),
  admin_resolution TEXT DEFAULT '',
  resolved_by UUID REFERENCES public.coris_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. PARAMÈTRES GLOBAUX DE SÉCURITÉ & COMMISSIONS (0% AU LANCEMENT)
CREATE TABLE IF NOT EXISTS public.coris_platform_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  intermediary_amount_threshold NUMERIC(18, 2) NOT NULL DEFAULT 1000.00,
  intermediary_min_tx_threshold INTEGER NOT NULL DEFAULT 3,
  max_unverified_amount NUMERIC(18, 2) NOT NULL DEFAULT 300.00,
  require_independent_verification_crypto BOOLEAN NOT NULL DEFAULT TRUE,
  commissions_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  commission_rate_percent NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.coris_profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.coris_platform_settings (
  id, intermediary_amount_threshold, intermediary_min_tx_threshold,
  max_unverified_amount, require_independent_verification_crypto,
  commissions_enabled, commission_rate_percent, maintenance_mode
)
VALUES ('default', 1000.00, 3, 300.00, TRUE, FALSE, 0.00, FALSE)
ON CONFLICT (id) DO NOTHING;

-- 9. JOURNAL D'AUDIT DES ACTIONS SENSIBLES
CREATE TABLE IF NOT EXISTS public.coris_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.coris_profiles(id) ON DELETE SET NULL,
  actor_email TEXT DEFAULT '',
  action TEXT NOT NULL,
  target_table TEXT NOT NULL,
  target_id TEXT DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) STRICT
-- ============================================================================

ALTER TABLE public.coris_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_startups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_intermediaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_audit_logs ENABLE ROW LEVEL SECURITY;

-- Fonction utilitaire RLS : vérifier si l'utilisateur courant est admin
CREATE OR REPLACE FUNCTION public.coris_is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.coris_profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'super_admin')
      AND is_suspended = FALSE
  );
$$;

-- Profiles (chaque membre lit uniquement son propre profil ; les vues publiques passent par l'API serveur filtrée)
DROP POLICY IF EXISTS "coris_profiles_select_public" ON public.coris_profiles;
CREATE POLICY "coris_profiles_select_self" ON public.coris_profiles
  FOR SELECT USING (auth.uid() = id OR public.coris_is_admin());

DROP POLICY IF EXISTS "coris_profiles_update_self" ON public.coris_profiles;
CREATE POLICY "coris_profiles_update_self" ON public.coris_profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT p.role FROM public.coris_profiles p WHERE p.id = auth.uid())
    AND is_suspended = (SELECT p.is_suspended FROM public.coris_profiles p WHERE p.id = auth.uid())
    AND kyc_status = (SELECT p.kyc_status FROM public.coris_profiles p WHERE p.id = auth.uid())
    AND verified_tx_count = (SELECT p.verified_tx_count FROM public.coris_profiles p WHERE p.id = auth.uid())
    AND dispute_count = (SELECT p.dispute_count FROM public.coris_profiles p WHERE p.id = auth.uid())
    AND reports_count = (SELECT p.reports_count FROM public.coris_profiles p WHERE p.id = auth.uid())
    AND suspicious_flags = (SELECT p.suspicious_flags FROM public.coris_profiles p WHERE p.id = auth.uid())
  );

DROP POLICY IF EXISTS "coris_profiles_admin_all" ON public.coris_profiles;
CREATE POLICY "coris_profiles_admin_all" ON public.coris_profiles
  FOR ALL USING (public.coris_is_admin());

-- Startups (lecture publique, écriture admin uniquement)
DROP POLICY IF EXISTS "coris_startups_select_all" ON public.coris_startups;
CREATE POLICY "coris_startups_select_all" ON public.coris_startups
  FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "coris_startups_admin_write" ON public.coris_startups;
CREATE POLICY "coris_startups_admin_write" ON public.coris_startups
  FOR ALL USING (public.coris_is_admin());

-- Offres : lecture directe restreinte au créateur ou admin (le Marketplace public passe par l'API serveur sans private_receiving_details)
DROP POLICY IF EXISTS "coris_offers_select_active" ON public.coris_offers;
CREATE POLICY "coris_offers_select_active" ON public.coris_offers
  FOR SELECT USING (creator_id = auth.uid() OR public.coris_is_admin());

DROP POLICY IF EXISTS "coris_offers_insert_owner" ON public.coris_offers;
CREATE POLICY "coris_offers_insert_owner" ON public.coris_offers
  FOR INSERT WITH CHECK (auth.uid() = creator_id);

DROP POLICY IF EXISTS "coris_offers_update_owner" ON public.coris_offers;
CREATE POLICY "coris_offers_update_owner" ON public.coris_offers
  FOR UPDATE USING (public.coris_is_admin());

-- Transactions : lecture par les parties impliquées (sans coordonnées avant accord via API serveur) ;
-- toute mutation (statuts, confirmations, preuves) passe exclusivement par les contrôles atomiques serveur
DROP POLICY IF EXISTS "coris_tx_select_parties" ON public.coris_transactions;
CREATE POLICY "coris_tx_select_parties" ON public.coris_transactions
  FOR SELECT USING (
    auth.uid() = seller_id
    OR auth.uid() = buyer_id
    OR EXISTS (
      SELECT 1 FROM public.coris_intermediaries i
      WHERE i.id = intermediary_id AND i.user_id = auth.uid()
    )
    OR public.coris_is_admin()
  );

DROP POLICY IF EXISTS "coris_tx_insert_buyer" ON public.coris_transactions;
DROP POLICY IF EXISTS "coris_tx_update_parties" ON public.coris_transactions;
CREATE POLICY "coris_tx_admin_only_write" ON public.coris_transactions
  FOR ALL USING (public.coris_is_admin());

-- Messages (uniquement expéditeur, destinataire ou admin)
DROP POLICY IF EXISTS "coris_messages_select_parties" ON public.coris_messages;
CREATE POLICY "coris_messages_select_parties" ON public.coris_messages
  FOR SELECT USING (
    auth.uid() = sender_id OR auth.uid() = recipient_id OR public.coris_is_admin()
  );

DROP POLICY IF EXISTS "coris_messages_insert_sender" ON public.coris_messages;
CREATE POLICY "coris_messages_insert_sender" ON public.coris_messages
  FOR INSERT WITH CHECK (auth.uid() = sender_id);

-- Intermédiaires (email protégé : lecture directe admin uniquement, annuaire public servi sans email via API serveur)
DROP POLICY IF EXISTS "coris_intermediaries_select" ON public.coris_intermediaries;
CREATE POLICY "coris_intermediaries_select" ON public.coris_intermediaries
  FOR SELECT USING (public.coris_is_admin());

DROP POLICY IF EXISTS "coris_intermediaries_admin" ON public.coris_intermediaries;
CREATE POLICY "coris_intermediaries_admin" ON public.coris_intermediaries
  FOR ALL USING (public.coris_is_admin());

-- Litiges & Signalements
DROP POLICY IF EXISTS "coris_disputes_select" ON public.coris_disputes;
CREATE POLICY "coris_disputes_select" ON public.coris_disputes
  FOR SELECT USING (auth.uid() = reporter_id OR public.coris_is_admin());

DROP POLICY IF EXISTS "coris_disputes_insert" ON public.coris_disputes;
CREATE POLICY "coris_disputes_insert" ON public.coris_disputes
  FOR INSERT WITH CHECK (auth.uid() = reporter_id);

DROP POLICY IF EXISTS "coris_disputes_admin" ON public.coris_disputes;
CREATE POLICY "coris_disputes_admin" ON public.coris_disputes
  FOR UPDATE USING (public.coris_is_admin());

-- Paramètres & Journal d'audit
DROP POLICY IF EXISTS "coris_settings_read" ON public.coris_platform_settings;
CREATE POLICY "coris_settings_read" ON public.coris_platform_settings
  FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "coris_settings_admin" ON public.coris_platform_settings;
CREATE POLICY "coris_settings_admin" ON public.coris_platform_settings
  FOR ALL USING (public.coris_is_admin());

DROP POLICY IF EXISTS "coris_audit_admin_read" ON public.coris_audit_logs;
CREATE POLICY "coris_audit_admin_read" ON public.coris_audit_logs
  FOR SELECT USING (public.coris_is_admin());
