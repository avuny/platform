CREATE TYPE "public"."jobs_job_status" AS ENUM('pending', 'running', 'succeeded', 'dead');--> statement-breakpoint
CREATE TYPE "public"."jobs_outbox_status" AS ENUM('pending', 'published', 'dead');--> statement-breakpoint
CREATE TABLE "jobs_jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"payload_version" integer DEFAULT 1 NOT NULL,
	"status" "jobs_job_status" DEFAULT 'pending' NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"idempotency_key" text,
	"lease_owner" text,
	"lease_expires_at" timestamp with time zone,
	"fencing_token" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "jobs_jobs_payload_version_check" CHECK ("jobs_jobs"."payload_version" >= 1),
	CONSTRAINT "jobs_jobs_attempts_check" CHECK ("jobs_jobs"."attempts" >= 0),
	CONSTRAINT "jobs_jobs_max_attempts_check" CHECK ("jobs_jobs"."max_attempts" >= 1),
	CONSTRAINT "jobs_jobs_fencing_token_check" CHECK ("jobs_jobs"."fencing_token" >= 0)
);
--> statement-breakpoint
CREATE TABLE "jobs_outbox_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"event_type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" "jobs_outbox_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "jobs_outbox_events_attempts_check" CHECK ("jobs_outbox_events"."attempts" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_jobs_idempotency_key_uidx" ON "jobs_jobs" USING btree ("idempotency_key") WHERE "jobs_jobs"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "jobs_jobs_pending_run_at_idx" ON "jobs_jobs" USING btree ("status","run_at") WHERE "jobs_jobs"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "jobs_jobs_lease_expires_at_idx" ON "jobs_jobs" USING btree ("lease_expires_at") WHERE "jobs_jobs"."status" = 'running';--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_outbox_events_idempotency_key_uidx" ON "jobs_outbox_events" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "jobs_outbox_events_unpublished_idx" ON "jobs_outbox_events" USING btree ("published_at","next_attempt_at") WHERE "jobs_outbox_events"."published_at" is null;