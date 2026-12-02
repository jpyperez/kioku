CREATE TABLE "fsrs_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"ran_at" bigint NOT NULL,
	"review_count" integer NOT NULL,
	"loss_before" double precision,
	"loss_after" double precision,
	"applied" boolean NOT NULL,
	"params_before" jsonb,
	"params_after" jsonb
);
--> statement-breakpoint
CREATE INDEX "fsrs_runs_user_ran_idx" ON "fsrs_runs" USING btree ("user_id","ran_at");