-- CORIS REACTOR: suivi déclaratif des dépôts et de la libération du séquestre externe.
-- Les fonds sont déposés et libérés directement par le dépositaire habilité, hors CORIS.

ALTER TABLE public.coris_transactions
  ADD COLUMN IF NOT EXISTS escrow_seller_deposit_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS escrow_buyer_deposit_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS escrow_seller_release_approved BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS escrow_buyer_release_approved BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS escrow_released_by_custodian BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.coris_transactions.escrow_seller_deposit_confirmed IS
  'Déclaration du dépositaire externe que le dépôt du vendeur a été reçu hors CORIS.';
COMMENT ON COLUMN public.coris_transactions.escrow_buyer_deposit_confirmed IS
  'Déclaration du dépositaire externe que le dépôt de l''acheteur a été reçu hors CORIS.';
COMMENT ON COLUMN public.coris_transactions.escrow_released_by_custodian IS
  'Déclaration du dépositaire externe que la libération a été exécutée hors CORIS.';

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

  IF v_tx.transaction_mode = 'escrow'
     AND (
       v_tx.escrow_status <> 'released'
       OR NOT v_tx.escrow_released_by_custodian
     ) THEN
    RAISE EXCEPTION 'CORIS_ESCROW_NOT_RELEASED';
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
    IF v_tx.transaction_mode = 'escrow'
       AND (
         v_tx.escrow_status <> 'released'
         OR NOT v_tx.escrow_released_by_custodian
         OR NOT v_tx.escrow_seller_release_approved
         OR NOT v_tx.escrow_buyer_release_approved
       ) THEN
      RAISE EXCEPTION 'CORIS_ESCROW_NOT_RELEASED';
    END IF;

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
