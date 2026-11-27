CREATE TABLE "ref_codes" (
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"code" text NOT NULL,
	"label" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ref_codes_source_kind_key_pk" PRIMARY KEY("source","kind","key")
);
--> statement-breakpoint
ALTER TABLE "comex_monthly" DROP CONSTRAINT "comex_monthly_natural";--> statement-breakpoint
DROP INDEX "comex_ym_idx";--> statement-breakpoint
ALTER TABLE "comex_monthly" ADD COLUMN "scope" text NOT NULL;--> statement-breakpoint
CREATE INDEX "comex_scope_ym_idx" ON "comex_monthly" USING btree ("scope","flow","ym");--> statement-breakpoint
ALTER TABLE "comex_monthly" ADD CONSTRAINT "comex_monthly_natural" UNIQUE NULLS NOT DISTINCT("scope","ym","flow","country_iso3","sh4","uf","urf","via","municipality");--> statement-breakpoint
ALTER TABLE "comex_monthly" ADD CONSTRAINT "comex_scope" CHECK (scope in ('br_country', 'br_state', 'br_urf', 'sc_country', 'urf_detail', 'city_detail'));