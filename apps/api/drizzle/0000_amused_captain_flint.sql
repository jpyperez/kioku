CREATE SEQUENCE "public"."sync_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "day_marks" (
	"user_id" text NOT NULL,
	"id" text NOT NULL,
	"seq" bigint NOT NULL,
	"study_day" text NOT NULL,
	"goal_met_at" bigint NOT NULL,
	CONSTRAINT "day_marks_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "decks" (
	"user_id" text NOT NULL,
	"id" text NOT NULL,
	"seq" bigint NOT NULL,
	"name" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "decks_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"user_id" text NOT NULL,
	"id" text NOT NULL,
	"seq" bigint NOT NULL,
	"deck_id" text NOT NULL,
	"type" text NOT NULL,
	"front" text NOT NULL,
	"back" text NOT NULL,
	"tags" text[] NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "notes_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "review_logs" (
	"user_id" text NOT NULL,
	"id" text NOT NULL,
	"seq" bigint NOT NULL,
	"card_id" text NOT NULL,
	"rating" smallint NOT NULL,
	"reviewed_at" bigint NOT NULL,
	"duration_ms" integer NOT NULL,
	"study_day" text NOT NULL,
	CONSTRAINT "review_logs_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"seq" bigint NOT NULL,
	"timezone" text NOT NULL,
	"day_rollover_hour" integer NOT NULL,
	"daily_goal" jsonb NOT NULL,
	"target_retention" double precision NOT NULL,
	"new_per_day" integer NOT NULL,
	"fsrs_params" jsonb,
	"reminder_at" text,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "day_marks_user_seq_idx" ON "day_marks" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "decks_user_seq_idx" ON "decks" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "notes_user_seq_idx" ON "notes" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "review_logs_user_seq_idx" ON "review_logs" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "settings_user_seq_idx" ON "settings" USING btree ("user_id","seq");