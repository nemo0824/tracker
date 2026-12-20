CREATE TABLE "site_members" (
	"site_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_members_site_id_user_id_pk" PRIMARY KEY("site_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "team_domain" text;--> statement-breakpoint
ALTER TABLE "site_members" ADD CONSTRAINT "site_members_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_members" ADD CONSTRAINT "site_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_members_user_idx" ON "site_members" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_team_domain_unique" UNIQUE("team_domain");--> statement-breakpoint
-- 기존 사이트 주인을 owner 로 옮겨 둔다 (배포 직후 주인이 자기 사이트를 잃지 않게)
INSERT INTO "site_members" ("site_id", "user_id", "role") SELECT "id", "owner_id", 'owner' FROM "sites" ON CONFLICT DO NOTHING;
