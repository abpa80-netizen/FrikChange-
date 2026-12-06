-- CORIS REACTOR: durcissement des accès directs et confirmation atomique.
-- Migration additive : ne supprime aucune table ni donnée métier.
-- À appliquer après 20261206_coris_reactor_schema.sql.

-- 1) Toutes les lectures/écritures CORIS passent par l'API serveur authentifiée.
-- Supprime les politiques antérieures sur les seules tables CORIS.
DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = ANY (ARRAY[
        'coris_profiles', 'coris_startups', 'coris_offers',
        'coris_intermediaries', 'coris_transactions', 'coris_messages',
        'coris_disputes', 'coris_platform_settings', 'coris_audit_logs'
      ])
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I',
      p.policyname, p.schemaname, p.tablename
    );
  END LOOP;
END $$;

ALTER TABLE public.coris_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_startups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_intermediaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coris_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE
  public.coris_profiles, public.coris_startups, public.coris_offers,
  public.coris_intermediaries, public.coris_transactions, public.coris_messages,
  public.coris_disputes, public.coris_platform_settings, public.coris_audit_logs
FROM anon, authenticated;

GRANT ALL PRIVILEGES ON TABLE
  public.coris_profiles, public.coris_startups, public.coris_offers,
  public.coris_intermediaries, public.coris_transactions, public.coris_messages,
  public.coris_disputes, public.coris_platform_settings, public.coris_audit_logs
TO service_role;

DROP FUNCTION IF EXISTS public.coris_is_admin();

-- 2) Confirmation atomique : verrouille la transaction avant de modifier
-- les deux confirmations, évitant les pertes en cas de concurrence.
CREATE OR REPLACE FUNCTION public.coris_confirm_receipt(
  p_transaction_id UUID,
  p_user_id UUID,
  p_require_independent_verification BOOLEAN DEFAULT FALSE
)
RETURNS public.coris_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.coris_transactions;
  v_is_seller BOOLEAN;
  v_next_status TEXT;
BEGIN
  SELECT * INTO v_tx
  FROM public.coris_transactions
  WHERE id = p_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CORIS_TRANSACTION_NOT_FOUND';
  END IF;

  v_is_seller := v_tx.seller_id = p_user_id;
  IF NOT v_is_seller AND v_tx.buyer_id <> p_user_id THEN
    RAISE EXCEPTION 'CORIS_NOT_TRANSACTION_PARTICIPANT';
  END IF;

  IF v_tx.status NOT IN ('Preuve déposée', 'Réception confirmée') THEN
    RAISE EXCEPTION 'CORIS_INVALID_TRANSACTION_STATUS';
  END IF;

  IF (v_is_seller AND v_tx.seller_received_confirmed)
     OR (NOT v_is_seller AND v_tx.buyer_received_confirmed) THEN
    RAISE EXCEPTION 'CORIS_RECEIPT_ALREADY_CONFIRMED';
  END IF;

  IF v_is_seller THEN
    v_tx.seller_received_confirmed := TRUE;
  ELSE
    v_tx.buyer_received_confirmed := TRUE;
  END IF;

  v_next_status := 'Réception confirmée';
  IF v_tx.seller_received_confirmed AND v_tx.buyer_received_confirmed THEN
    IF p_require_independent_verification THEN
      v_next_status := 'Vérification indépendante';
    ELSE
      v_next_status := 'Terminée';
    END IF;
  END IF;

  UPDATE public.coris_transactions
  SET seller_received_confirmed = v_tx.seller_received_confirmed,
      buyer_received_confirmed = v_tx.buyer_received_confirmed,
      status = v_next_status,
      updated_at = NOW()
  WHERE id = p_transaction_id
  RETURNING * INTO v_tx;

  RETURN v_tx;
END;
$$;

REVOKE ALL ON FUNCTION public.coris_confirm_receipt(UUID, UUID, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.coris_confirm_receipt(UUID, UUID, BOOLEAN)
  TO service_role;
