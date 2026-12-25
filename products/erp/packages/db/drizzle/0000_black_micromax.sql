CREATE TYPE "public"."auth_audit_outcome" AS ENUM('success', 'failure');--> statement-breakpoint
CREATE TYPE "public"."auth_identifier_type" AS ENUM('email', 'phone', 'username');--> statement-breakpoint
CREATE TYPE "public"."auth_identity_status" AS ENUM('active', 'suspended', 'deleted');--> statement-breakpoint
CREATE TABLE "auth_audit_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"event_type" text NOT NULL,
	"outcome" "auth_audit_outcome" NOT NULL,
	"subject_identity_id" uuid,
	"session_id" uuid,
	"identifier_hmac" text,
	"key_version" integer,
	"ip_address" "inet",
	"user_agent" text,
	"request_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"prev_hash" text,
	"row_hash" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_throttle" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"key_hmac" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "auth_throttle_count_check" CHECK ("auth_throttle"."count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "auth_identities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"status" "auth_identity_status" DEFAULT 'active' NOT NULL,
	"security_version" integer DEFAULT 1 NOT NULL,
	"last_sign_in_at" timestamp with time zone,
	"last_active_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_identities_security_version_check" CHECK ("auth_identities"."security_version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "auth_identity_identifiers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"identity_id" uuid NOT NULL,
	"type" "auth_identifier_type" NOT NULL,
	"value_normalised" text NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"verified_at" timestamp with time zone,
	"tombstoned_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_identity_identifiers_primary_verified_check" CHECK (not "auth_identity_identifiers"."is_primary" or "auth_identity_identifiers"."verified_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "auth_otp_challenges" (
	"id" uuid PRIMARY KEY NOT NULL,
	"purpose" text NOT NULL,
	"identifier_hmac" text NOT NULL,
	"code_hmac" text NOT NULL,
	"key_version" integer NOT NULL,
	"identity_id" uuid,
	"session_id" uuid,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_otp_challenges_purpose_check" CHECK ("auth_otp_challenges"."purpose" in ('SIGN_UP', 'ADD_IDENTIFIER', 'UPDATE_IDENTIFIER', 'FORGET_PASSWORD', 'REAUTHENTICATE')),
	CONSTRAINT "auth_otp_challenges_attempts_check" CHECK ("auth_otp_challenges"."attempts" >= 0),
	CONSTRAINT "auth_otp_challenges_attempt_bounds_check" CHECK ("auth_otp_challenges"."max_attempts" > 0 and "auth_otp_challenges"."attempts" <= "auth_otp_challenges"."max_attempts"),
	CONSTRAINT "auth_otp_challenges_expiry_order_check" CHECK ("auth_otp_challenges"."expires_at" > "auth_otp_challenges"."created_at")
);
--> statement-breakpoint
CREATE TABLE "auth_password_credentials" (
	"identity_id" uuid PRIMARY KEY NOT NULL,
	"hash" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_provider_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"identity_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"subject" text NOT NULL,
	"email_at_link" text,
	"email_verified_at_link" boolean,
	"token_encrypted" text,
	"key_version" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_provider_links_provider_check" CHECK ("auth_provider_links"."provider" in ('google', 'apple', 'github', 'microsoft')),
	CONSTRAINT "auth_provider_links_token_key_pair_check" CHECK (("auth_provider_links"."token_encrypted" is null) = ("auth_provider_links"."key_version" is null))
);
--> statement-breakpoint
CREATE TABLE "auth_provider_revocations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"token_encrypted" text NOT NULL,
	"key_version" integer NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_refresh_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"parent_id" uuid,
	"token_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"identity_id" uuid NOT NULL,
	"platform" text NOT NULL,
	"authenticated_at" timestamp with time zone NOT NULL,
	"idle_expires_at" timestamp with time zone NOT NULL,
	"absolute_expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoke_reason" text,
	"ip" "inet",
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_sessions_platform_check" CHECK ("auth_sessions"."platform" in ('web', 'mobile')),
	CONSTRAINT "auth_sessions_expiry_order_check" CHECK ("auth_sessions"."idle_expires_at" <= "auth_sessions"."absolute_expires_at")
);
--> statement-breakpoint
ALTER TABLE "auth_identity_identifiers" ADD CONSTRAINT "auth_identity_identifiers_identity_id_auth_identities_id_fk" FOREIGN KEY ("identity_id") REFERENCES "public"."auth_identities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_otp_challenges" ADD CONSTRAINT "auth_otp_challenges_identity_id_auth_identities_id_fk" FOREIGN KEY ("identity_id") REFERENCES "public"."auth_identities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_otp_challenges" ADD CONSTRAINT "auth_otp_challenges_session_id_auth_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."auth_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_password_credentials" ADD CONSTRAINT "auth_password_credentials_identity_id_auth_identities_id_fk" FOREIGN KEY ("identity_id") REFERENCES "public"."auth_identities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_provider_links" ADD CONSTRAINT "auth_provider_links_identity_id_auth_identities_id_fk" FOREIGN KEY ("identity_id") REFERENCES "public"."auth_identities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_refresh_tokens" ADD CONSTRAINT "auth_refresh_tokens_session_id_auth_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."auth_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_refresh_tokens" ADD CONSTRAINT "auth_refresh_tokens_parent_id_auth_refresh_tokens_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."auth_refresh_tokens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_identity_id_auth_identities_id_fk" FOREIGN KEY ("identity_id") REFERENCES "public"."auth_identities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_audit_events_subject_occurred_idx" ON "auth_audit_events" USING btree ("subject_identity_id","occurred_at");--> statement-breakpoint
CREATE INDEX "auth_audit_events_type_occurred_idx" ON "auth_audit_events" USING btree ("event_type","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_throttle_scope_key_window_uidx" ON "auth_throttle" USING btree ("scope","key_hmac","window_start");--> statement-breakpoint
CREATE INDEX "auth_throttle_window_start_idx" ON "auth_throttle" USING btree ("window_start");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_identity_identifiers_type_value_uidx" ON "auth_identity_identifiers" USING btree ("type","value_normalised") WHERE "auth_identity_identifiers"."tombstoned_until" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "auth_identity_identifiers_one_primary_uidx" ON "auth_identity_identifiers" USING btree ("identity_id") WHERE "auth_identity_identifiers"."is_primary" and "auth_identity_identifiers"."tombstoned_until" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "auth_otp_challenges_one_pending_uidx" ON "auth_otp_challenges" USING btree ("identifier_hmac","purpose") WHERE "auth_otp_challenges"."verified_at" is null and "auth_otp_challenges"."consumed_at" is null;--> statement-breakpoint
CREATE INDEX "auth_otp_challenges_expires_at_idx" ON "auth_otp_challenges" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "auth_otp_challenges_identity_id_idx" ON "auth_otp_challenges" USING btree ("identity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_provider_links_provider_subject_uidx" ON "auth_provider_links" USING btree ("provider","subject");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_provider_links_identity_provider_uidx" ON "auth_provider_links" USING btree ("identity_id","provider");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_refresh_tokens_token_hash_uidx" ON "auth_refresh_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "auth_refresh_tokens_session_id_idx" ON "auth_refresh_tokens" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "auth_refresh_tokens_parent_id_idx" ON "auth_refresh_tokens" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "auth_sessions_identity_live_idx" ON "auth_sessions" USING btree ("identity_id") WHERE "auth_sessions"."revoked_at" is null;