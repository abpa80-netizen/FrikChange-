-- CORIS REACTOR: opérations atomiques du séquestre externe.
-- Les actions enregistrent des déclarations; elles ne déplacent jamais les fonds.

CREATE OR REPLACE FUNCTION public.coris_escrow_action(
  p_transaction_id UUID,
  p_user_id UUID,
  p_action TEXT
)
RETURNS public.coris_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.coris_transactions;
  v_inter public.coris_intermediaries;
  v_seller_country TEXT;
  v_buyer_country TEXT;
  v_is_custodian BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_tx
  FROM public.coris_transactions
  WHERE id = p_transaction_id
  FOR UPDATE;

  IF NOT FOUND OR v_tx.transaction_mode <> 'escrow' THEN
    RAISE EXCEPTION 'CORIS_ESCROW_NOT_FOUND';
  END IF;

  IF v_tx.status IN ('Litige ouvert', 'Annulée') OR v_tx.escrow_status IN ('disputed', 'cancelled') THEN
    RAISE EXCEPTION 'CORIS_ESCROW_SUSPENDED';
  END IF;

  SELECT country INTO v_seller_country FROM public.coris_profiles WHERE id = v_tx.seller_id;
  SELECT country INTO v_buyer_country FROM public.coris_profiles WHERE id = v_tx.buyer_id;

  IF v_tx.escrow_custodian_id IS NOT NULL THEN
    SELECT * INTO v_inter
    FROM public.coris_intermediaries
    WHERE id = v_tx.escrow_custodian_id;

    v_is_custodian := COALESCE((
      v_inter.user_id = p_user_id
      AND v_inter.status = 'active'
      AND v_inter.kyc_verified
      AND v_inter.custody_authorized
      AND v_inter.custody_authorization_verified_by IS NOT NULL
      AND v_inter.custody_authorization_country = v_inter.country
      AND (v_inter.custody_authorization_valid_until IS NULL
           OR v_inter.custody_authorization_valid_until >= CURRENT_DATE)
      AND v_seller_country = v_buyer_country
      AND v_seller_country = v_inter.country
      AND v_tx.escrow_custodian_accepted
    ), FALSE);
  END IF;

  IF p_action = 'confirm_seller_deposit' THEN
    IF NOT v_is_custodian OR v_tx.status NOT IN ('Transfert en cours', 'Preuve déposée', 'Réception confirmée') THEN
      RAISE EXCEPTION 'CORIS_ESCROW_CUSTODIAN_NOT_AUTHORIZED';
    END IF;
    IF v_tx.seller_transfer_proof IS NULL THEN
      RAISE EXCEPTION 'CORIS_ESCROW_SELLER_PROOF_REQUIRED';
    END IF;
    UPDATE public.coris_transactions
    SET escrow_seller_deposit_confirmed = TRUE,
        escrow_status = 'deposit_declared',
        updated_at = NOW()
    WHERE id = p_transaction_id
    RETURNING * INTO v_tx;

  ELSIF p_action = 'confirm_buyer_deposit' THEN
    IF NOT v_is_custodian OR v_tx.status NOT IN ('Transfert en cours', 'Preuve déposée', 'Réception confirmée') THEN
      RAISE EXCEPTION 'CORIS_ESCROW_CUSTODIAN_NOT_AUTHORIZED';
    END IF;
    IF v_tx.buyer_transfer_proof IS NULL THEN
      RAISE EXCEPTION 'CORIS_ESCROW_BUYER_PROOF_REQUIRED';
    END IF;
    UPDATE public.coris_transactions
    SET escrow_buyer_deposit_confirmed = TRUE,
        escrow_status = 'deposit_declared',
        updated_at = NOW()
    WHERE id = p_transaction_id
    RETURNING * INTO v_tx;

  ELSIF p_action = 'approve_release' THEN
    IF p_user_id NOT IN (v_tx.seller_id, v_tx.buyer_id) THEN
      RAISE EXCEPTION 'CORIS_ESCROW_PARTICIPANT_REQUIRED';
    END IF;
    IF NOT v_tx.escrow_seller_deposit_confirmed OR NOT v_tx.escrow_buyer_deposit_confirmed THEN
      RAISE EXCEPTION 'CORIS_ESCROW_BOTH_DEPOSITS_REQUIRED';
    END IF;

    UPDATE public.coris_transactions
    SET escrow_seller_release_approved =
          escrow_seller_release_approved OR (p_user_id = v_tx.seller_id),
        escrow_buyer_release_approved =
          escrow_buyer_release_approved OR (p_user_id = v_tx.buyer_id),
        escrow_status = CASE
          WHEN (escrow_seller_release_approved OR p_user_id = v_tx.seller_id)
           AND (escrow_buyer_release_approved OR p_user_id = v_tx.buyer_id)
          THEN 'release_requested'
          ELSE 'deposit_declared'
        END,
        updated_at = NOW()
    WHERE id = p_transaction_id
    RETURNING * INTO v_tx;

  ELSIF p_action = 'confirm_release' THEN
    IF NOT v_is_custodian
       OR NOT v_tx.escrow_seller_deposit_confirmed
       OR NOT v_tx.escrow_buyer_deposit_confirmed
       OR NOT v_tx.escrow_seller_release_approved
       OR NOT v_tx.escrow_buyer_release_approved
       OR v_tx.escrow_status <> 'release_requested' THEN
      RAISE EXCEPTION 'CORIS_ESCROW_RELEASE_NOT_AUTHORIZED';
    END IF;

    UPDATE public.coris_transactions
    SET escrow_released_by_custodian = TRUE,
        escrow_status = 'released',
        updated_at = NOW()
    WHERE id = p_transaction_id
    RETURNING * INTO v_tx;

  ELSE
    RAISE EXCEPTION 'CORIS_ESCROW_INVALID_ACTION';
  END IF;

  RETURN v_tx;
END;
$$;

REVOKE ALL ON FUNCTION public.coris_escrow_action(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.coris_escrow_action(UUID, UUID, TEXT)
  TO service_role;
