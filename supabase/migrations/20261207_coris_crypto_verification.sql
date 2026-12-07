-- CORIS REACTOR: vérification obligatoire des transferts crypto externes.
-- Les transferts restent hors plateforme : CORIS ne signe, ne reçoit et ne conserve aucun fonds.
-- Cette migration ajoute uniquement une contrainte d'unicité et renforce la confirmation atomique.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.coris_transactions
    WHERE buyer_transfer_proof IS NOT NULL
      AND buyer_transfer_proof->>'kind' = 'crypto'
      AND buyer_transfer_proof->>'txid' IS NOT NULL
    GROUP BY upper(COALESCE(buyer_transfer_proof->>'network', '')),
             lower(buyer_transfer_proof->>'txid')
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'CORIS_CRYPTO_DUPLICATE_TXID_EXISTS';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS coris_unique_crypto_transfer_txid
ON public.coris_transactions (
  upper(COALESCE(buyer_transfer_proof->>'network', '')),
  lower(buyer_transfer_proof->>'txid')
)
WHERE buyer_transfer_proof IS NOT NULL
  AND buyer_transfer_proof->>'kind' = 'crypto'
  AND buyer_transfer_proof->>'txid' IS NOT NULL;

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

  -- Garde-fou serveur/DB : aucun paramètre client ne peut contourner
  -- la vérification indépendante d'un paiement USDT/USDC.
  IF v_tx.exchange_category = 'internal_to_external'
     AND upper(COALESCE(v_tx.target_asset, '')) IN ('USDT', 'USDC')
     AND COALESCE(v_tx.buyer_transfer_proof->'verification'->>'status', '') <> 'verified' THEN
    RAISE EXCEPTION 'CORIS_CRYPTO_TRANSFER_NOT_VERIFIED';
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
    v_next_status := 'Terminée';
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
