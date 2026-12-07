-- CORIS REACTOR: modes P2P direct et séquestre externe facultatif.
-- CORIS ne reçoit, ne conserve, ne bloque et ne libère jamais les fonds.
-- Le séquestre est exécuté hors plateforme par un dépositaire légalement habilité.

ALTER TABLE public.coris_transactions
  ADD COLUMN IF NOT EXISTS transaction_mode TEXT NOT NULL DEFAULT 'direct',
  ADD COLUMN IF NOT EXISTS escrow_status TEXT NOT NULL DEFAULT 'not_requested',
  ADD COLUMN IF NOT EXISTS escrow_requested_by_buyer BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS escrow_requested_by_seller BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS escrow_custodian_id UUID REFERENCES public.coris_intermediaries(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS escrow_custodian_accepted BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.coris_intermediaries
  ADD COLUMN IF NOT EXISTS custody_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS custody_authorization_country TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS custody_authorization_issuer TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS custody_authorization_reference TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS custody_authorization_valid_until DATE,
  ADD COLUMN IF NOT EXISTS custody_authorization_verified_by UUID REFERENCES public.coris_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custody_authorization_verified_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'coris_transactions_mode_check'
      AND conrelid = 'public.coris_transactions'::regclass
  ) THEN
    ALTER TABLE public.coris_transactions
      ADD CONSTRAINT coris_transactions_mode_check
      CHECK (transaction_mode IN ('direct', 'escrow'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'coris_transactions_escrow_status_check'
      AND conrelid = 'public.coris_transactions'::regclass
  ) THEN
    ALTER TABLE public.coris_transactions
      ADD CONSTRAINT coris_transactions_escrow_status_check
      CHECK (escrow_status IN (
        'not_requested',
        'awaiting_seller_consent',
        'awaiting_authorized_custodian',
        'awaiting_custodian_acceptance',
        'custodian_accepted',
        'deposit_declared',
        'release_requested',
        'released',
        'disputed',
        'cancelled'
      ));
  END IF;
END $$;

COMMENT ON COLUMN public.coris_transactions.transaction_mode IS
  'direct: transfert entre membres; escrow: séquestre externe facultatif, jamais détenu par CORIS.';
COMMENT ON COLUMN public.coris_transactions.escrow_status IS
  'Suivi déclaratif d''un séquestre externe. Ne constitue pas une preuve de conservation ou de libération des fonds.';
COMMENT ON COLUMN public.coris_intermediaries.custody_authorized IS
  'Validation administrative d''une habilitation légale à conserver des fonds pour séquestre externe; faux par défaut.';
COMMENT ON COLUMN public.coris_intermediaries.custody_authorization_reference IS
  'Référence documentaire privée vérifiée par un administrateur; ne jamais exposer dans l''annuaire public.';
