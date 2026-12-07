export type UserRole = "member" | "intermediary" | "admin" | "super_admin";
export type KycStatus = "unverified" | "pending" | "verified" | "rejected";
export type ExchangeCategory = "internal_to_internal" | "internal_to_external";
export type TransactionMode = "direct" | "escrow";
export type SoughtAssetType = "STARTUP" | "USDT" | "USDC" | "FIAT";

export type TransactionStatus =
  | "En attente d'acceptation"
  | "Accord confirmé"
  | "Transfert en cours"
  | "Preuve déposée"
  | "Réception confirmée"
  | "Vérification indépendante"
  | "Terminée"
  | "Litige ouvert"
  | "Annulée";

export interface ReputationSummary {
  score: number;
  tier: string;
  account_age_days: number;
  verified_tx_count: number;
  dispute_count: number;
  reports_count: number;
  suspicious_flags: number;
  kyc_verified: boolean;
  warnings: string[];
}

export interface CorisProfile {
  id: string;
  email: string;
  full_name: string;
  country: string;
  phone?: string;
  role: UserRole;
  kyc_status: KycStatus;
  kyc_document_ref?: string;
  verified_tx_count?: number;
  dispute_count?: number;
  reports_count?: number;
  suspicious_flags?: number;
  is_suspended: boolean;
  created_at: string;
  reputation: ReputationSummary;
}

export interface PublicProfile {
  id: string;
  full_name: string;
  country: string;
  role: UserRole;
  kyc_status: KycStatus;
  is_suspended: boolean;
  created_at: string;
  reputation: ReputationSummary;
}

export interface CorisStartup {
  id: string;
  slug: string;
  name: string;
  logo_url: string;
  credit_type: string;
  transfer_conditions: string;
  recipient_identifier_label: string;
  transferability_rules: string;
  allows_internal_p2p: boolean;
  external_recharge_non_transferable: boolean;
  is_active: boolean;
  created_at: string;
}

export interface CorisOffer {
  id: string;
  creator_id: string;
  creator?: PublicProfile | null;
  exchange_category: ExchangeCategory;
  source_startup_id: string;
  source_startup?: CorisStartup | null;
  available_amount: number;
  sought_asset_type: SoughtAssetType;
  sought_startup_id?: string | null;
  sought_startup?: CorisStartup | null;
  sought_fiat_currency?: string;
  desired_amount: number;
  exchange_rate: string;
  country: string;
  terms: string;
  confirmed_transferable_internal: boolean;
  status: "active" | "matched" | "paused" | "closed" | "flagged";
  created_at: string;
  is_mine?: boolean;
}

export interface TransferProof {
  kind: "crypto" | "startup_internal" | "fiat";
  txid?: string;
  network?: string;
  recipientAddress?: string;
  reference?: string;
  channel?: string;
  amountSent: number;
  note?: string;
  verificationNotice: string;
  submittedAt: string;
  submittedBy: string;
}

export interface CorisIntermediary {
  id: string;
  user_id?: string | null;
  full_name: string;
  email: string;
  country: string;
  specialty: string;
  kyc_verified: boolean;
  custody_authorized?: boolean;
  custody_authorization_country?: string;
  custody_authorization_issuer?: string;
  custody_authorization_reference?: string;
  custody_authorization_valid_until?: string | null;
  custody_authorization_verified_at?: string | null;
  status: "pending" | "active" | "suspended";
  max_recommended_amount: number;
  completed_interventions: number;
  notes?: string;
  created_at: string;
}

export interface CorisTransaction {
  id: string;
  offer_id: string;
  seller_id: string;
  buyer_id: string;
  seller_profile?: PublicProfile | null;
  buyer_profile?: PublicProfile | null;
  intermediary_id?: string | null;
  intermediary?: CorisIntermediary | null;
  intermediary_required: boolean;
  intermediary_trigger_reason: string;
  transaction_mode: TransactionMode;
  escrow_status: string;
  escrow_requested_by_buyer: boolean;
  escrow_requested_by_seller: boolean;
  escrow_custodian_id?: string | null;
  escrow_custodian_accepted: boolean;
  escrow_seller_deposit_confirmed: boolean;
  escrow_buyer_deposit_confirmed: boolean;
  escrow_seller_release_approved: boolean;
  escrow_buyer_release_approved: boolean;
  escrow_released_by_custodian: boolean;
  intermediary_acknowledged_side?: "seller" | "buyer" | null;
  exchange_category: ExchangeCategory;
  source_startup_id: string;
  source_startup_name: string;
  source_amount: number;
  target_asset: string;
  target_amount: number;
  status: TransactionStatus;
  seller_confirmed_terms: boolean;
  buyer_confirmed_terms: boolean;
  private_space_unlocked: boolean;
  seller_receiving_details: Record<string, string> | null;
  buyer_receiving_details: Record<string, string> | null;
  seller_transfer_proof: TransferProof | null;
  buyer_transfer_proof: TransferProof | null;
  seller_received_confirmed: boolean;
  buyer_received_confirmed: boolean;
  commission_rate_applied: number;
  commission_amount: number;
  created_at: string;
  updated_at: string;
}

export interface CorisMessage {
  id: string;
  transaction_id?: string | null;
  offer_id?: string | null;
  sender_id: string;
  recipient_id: string;
  sender_name?: string;
  recipient_name?: string;
  body: string;
  message_type: "member" | "system" | "mediation";
  created_at: string;
}

export interface CorisDispute {
  id: string;
  transaction_id?: string | null;
  reporter_id: string;
  reporter_name?: string;
  target_user_id?: string | null;
  kind: "dispute" | "report";
  reason: string;
  details: string;
  status: "open" | "investigating" | "resolved" | "dismissed";
  admin_resolution?: string;
  created_at: string;
  updated_at: string;
}

export interface PlatformSettings {
  intermediary_amount_threshold: number;
  intermediary_min_tx_threshold: number;
  max_unverified_amount: number;
  commissions_enabled: boolean;
  commission_rate_percent: number;
  maintenance_mode: boolean;
}

export interface AuditLogEntry {
  id: string;
  actor_id?: string | null;
  actor_email: string;
  action: string;
  target_table: string;
  target_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface CorisConfig {
  platformName: string;
  signature: string;
  supabaseConfigured: boolean;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  supabaseSchemaReady: boolean;
  authMode: "supabase";
  transactionStatuses: TransactionStatus[];
  settings: PlatformSettings;
}

export type ActiveModule =
  | "dashboard"
  | "marketplace"
  | "publish"
  | "my-offers"
  | "transactions"
  | "messaging"
  | "profile"
  | "intermediaries"
  | "disputes"
  | "admin";

export const FRANCOPHONE_AFRICA_COUNTRIES = [
  "Côte d'Ivoire",
  "Sénégal",
  "Burkina Faso",
  "Mali",
  "Bénin",
  "Togo",
  "Niger",
  "Cameroun",
  "Gabon",
  "Congo-Brazzaville",
  "RD Congo",
  "Guinée",
  "Madagascar",
  "Maroc",
  "Tunisie",
  "Autre / Diaspora",
];
