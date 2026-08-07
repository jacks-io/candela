ALTER TABLE "sessions" ADD COLUMN "cohort_id" uuid;--> statement-breakpoint
ALTER TABLE "sponsors" ADD COLUMN "cohort_id" uuid;--> statement-breakpoint
ALTER TABLE "stages" ADD COLUMN "track" text DEFAULT 'ocia' NOT NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_cohort_id_cohorts_id_fk" FOREIGN KEY ("cohort_id") REFERENCES "public"."cohorts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsors" ADD CONSTRAINT "sponsors_cohort_id_cohorts_id_fk" FOREIGN KEY ("cohort_id") REFERENCES "public"."cohorts"("id") ON DELETE no action ON UPDATE no action;