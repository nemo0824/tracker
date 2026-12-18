ALTER TABLE "sites" ADD COLUMN "conversion_events" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "visits" DROP COLUMN "converted";