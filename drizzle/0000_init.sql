CREATE TABLE "alerts_sent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"container_no" text NOT NULL,
	"kind" text NOT NULL,
	"channel" text NOT NULL,
	"sent_on" date NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"remaining_days" integer,
	CONSTRAINT "alerts_once_a_day" UNIQUE("container_no","kind","channel","sent_on")
);
--> statement-breakpoint
CREATE TABLE "carriers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"free_days_demurrage" integer NOT NULL,
	"free_days_detention" integer NOT NULL,
	"free_mode" text DEFAULT 'separate' NOT NULL,
	"tariff_tiers_per_teu" jsonb NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comex_monthly" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ym" text NOT NULL,
	"flow" text NOT NULL,
	"country_iso3" text,
	"sh4" text,
	"ncm" text,
	"uf" text,
	"urf" text,
	"via" text,
	"municipality" text,
	"fob_cents" bigint NOT NULL,
	"kg" numeric(18, 3) NOT NULL,
	"freight_cents" bigint,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comex_monthly_natural" UNIQUE NULLS NOT DISTINCT("ym","flow","country_iso3","sh4","uf","urf","via"),
	CONSTRAINT "comex_flow" CHECK (flow in ('import', 'export'))
);
--> statement-breakpoint
CREATE TABLE "containers" (
	"container_no" text PRIMARY KEY NOT NULL,
	"shipment_id" uuid,
	"type" text NOT NULL,
	"terminal_id" text,
	"discharged_at" timestamp with time zone,
	"gate_out_at" timestamp with time zone,
	"empty_returned_at" timestamp with time zone,
	"free_days_demurrage" integer NOT NULL,
	"free_days_detention" integer NOT NULL,
	"free_mode" text DEFAULT 'separate' NOT NULL,
	"tariff_tiers" jsonb NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "containers_free_mode" CHECK (free_mode in ('separate', 'combined')),
	CONSTRAINT "containers_currency" CHECK (currency in ('USD', 'BRL', 'EUR'))
);
--> statement-breakpoint
CREATE TABLE "customs_declarations" (
	"number" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"shipment_id" uuid,
	"registered_at" timestamp with time zone,
	"channel" text,
	"channel_at" timestamp with time zone,
	"released_at" timestamp with time zone,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "declarations_kind" CHECK (kind in ('DUIMP', 'DI', 'DUE')),
	CONSTRAINT "declarations_channel" CHECK ("customs_declarations"."channel" is null or channel in ('verde', 'amarelo', 'vermelho', 'cinza'))
);
--> statement-breakpoint
CREATE TABLE "data_quality_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid,
	"source" text NOT NULL,
	"entity" text NOT NULL,
	"entity_key" text,
	"rule" text NOT NULL,
	"message" text NOT NULL,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "demurrage_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_no" text NOT NULL,
	"container_no" text NOT NULL,
	"kind" text NOT NULL,
	"days" integer NOT NULL,
	"amount_cents" bigint NOT NULL,
	"currency" text NOT NULL,
	"invoice_date" date NOT NULL,
	"status" text NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "demurrage_invoices_invoice_no_unique" UNIQUE("invoice_no"),
	CONSTRAINT "invoices_kind" CHECK (kind in ('demurrage', 'detention')),
	CONSTRAINT "invoices_status" CHECK (status in ('aberta', 'paga', 'contestada')),
	CONSTRAINT "invoices_amount" CHECK ("demurrage_invoices"."amount_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "fx_rates" (
	"date" date NOT NULL,
	"currency" text NOT NULL,
	"buy" numeric(12, 6) NOT NULL,
	"sell" numeric(12, 6) NOT NULL,
	"source" text DEFAULT 'bcb-ptax' NOT NULL,
	CONSTRAINT "fx_rates_date_currency_pk" PRIMARY KEY("date","currency")
);
--> statement-breakpoint
CREATE TABLE "ingestion_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"rows" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"error" text,
	"actor" text,
	CONSTRAINT "ingestion_status" CHECK (status in ('running', 'ok', 'error'))
);
--> statement-breakpoint
CREATE TABLE "port_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_id" text NOT NULL,
	"port_locode" text NOT NULL,
	"terminal_id" text,
	"vessel" text,
	"arrived_at" timestamp with time zone,
	"berthed_at" timestamp with time zone,
	"unberthed_at" timestamp with time zone,
	"cargo_tonnes" numeric(14, 3),
	CONSTRAINT "port_calls_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
CREATE TABLE "ports" (
	"locode" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"lat" double precision NOT NULL,
	"lon" double precision NOT NULL,
	"country_iso3" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "route_waypoints" (
	"route_id" text NOT NULL,
	"seq" integer NOT NULL,
	"lon" double precision NOT NULL,
	"lat" double precision NOT NULL,
	CONSTRAINT "route_waypoints_route_id_seq_pk" PRIMARY KEY("route_id","seq")
);
--> statement-breakpoint
CREATE TABLE "routes" (
	"id" text PRIMARY KEY NOT NULL,
	"port_locode" text NOT NULL,
	"contract_transit_days" integer NOT NULL,
	CONSTRAINT "routes_port_locode_unique" UNIQUE("port_locode")
);
--> statement-breakpoint
CREATE TABLE "shipment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shipment_id" uuid NOT NULL,
	"event" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"location" text,
	"note" text,
	"source" text NOT NULL,
	CONSTRAINT "shipment_events_natural" UNIQUE("shipment_id","event","occurred_at")
);
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_ref" text NOT NULL,
	"flow" text NOT NULL,
	"carrier_id" text,
	"terminal_id" text,
	"origin_locode" text NOT NULL,
	"dest_locode" text NOT NULL,
	"vessel_voyage" text,
	"promised_date" date,
	"etd" timestamp with time zone,
	"atd" timestamp with time zone,
	"eta_initial" timestamp with time zone,
	"ata" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"qty_ordered" integer,
	"qty_delivered" integer,
	"teus" numeric(8, 2) DEFAULT 0 NOT NULL,
	"contract_transit_days" integer,
	"rolled" boolean DEFAULT false NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipments_booking_ref_unique" UNIQUE("booking_ref"),
	CONSTRAINT "shipments_flow" CHECK (flow in ('import', 'export')),
	CONSTRAINT "shipments_source" CHECK (source in ('erp', 'csv', 'sim', 'api')),
	CONSTRAINT "shipments_atd_ata" CHECK ("shipments"."ata" is null or "shipments"."atd" is null or "shipments"."ata" >= "shipments"."atd")
);
--> statement-breakpoint
CREATE TABLE "terminals" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"port_locode" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"role" text DEFAULT 'viewer' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_role" CHECK (role in ('viewer', 'admin'))
);
--> statement-breakpoint
ALTER TABLE "alerts_sent" ADD CONSTRAINT "alerts_sent_container_no_containers_container_no_fk" FOREIGN KEY ("container_no") REFERENCES "public"."containers"("container_no") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "containers" ADD CONSTRAINT "containers_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "containers" ADD CONSTRAINT "containers_terminal_id_terminals_id_fk" FOREIGN KEY ("terminal_id") REFERENCES "public"."terminals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customs_declarations" ADD CONSTRAINT "customs_declarations_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_quality_issues" ADD CONSTRAINT "data_quality_issues_run_id_ingestion_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."ingestion_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demurrage_invoices" ADD CONSTRAINT "demurrage_invoices_container_no_containers_container_no_fk" FOREIGN KEY ("container_no") REFERENCES "public"."containers"("container_no") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_waypoints" ADD CONSTRAINT "route_waypoints_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_port_locode_ports_locode_fk" FOREIGN KEY ("port_locode") REFERENCES "public"."ports"("locode") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_carrier_id_carriers_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_terminal_id_terminals_id_fk" FOREIGN KEY ("terminal_id") REFERENCES "public"."terminals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_origin_locode_ports_locode_fk" FOREIGN KEY ("origin_locode") REFERENCES "public"."ports"("locode") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_dest_locode_ports_locode_fk" FOREIGN KEY ("dest_locode") REFERENCES "public"."ports"("locode") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terminals" ADD CONSTRAINT "terminals_port_locode_ports_locode_fk" FOREIGN KEY ("port_locode") REFERENCES "public"."ports"("locode") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comex_ym_idx" ON "comex_monthly" USING btree ("ym");--> statement-breakpoint
CREATE INDEX "containers_shipment_idx" ON "containers" USING btree ("shipment_id");--> statement-breakpoint
CREATE INDEX "containers_open_idx" ON "containers" USING btree ("discharged_at") WHERE "containers"."empty_returned_at" is null;--> statement-breakpoint
CREATE INDEX "declarations_shipment_idx" ON "customs_declarations" USING btree ("shipment_id");--> statement-breakpoint
CREATE INDEX "dq_open_idx" ON "data_quality_issues" USING btree ("source") WHERE "data_quality_issues"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "ingestion_source_started_idx" ON "ingestion_runs" USING btree ("source","started_at");--> statement-breakpoint
CREATE INDEX "port_calls_port_berthed_idx" ON "port_calls" USING btree ("port_locode","berthed_at");--> statement-breakpoint
CREATE INDEX "shipments_carrier_idx" ON "shipments" USING btree ("carrier_id");--> statement-breakpoint
CREATE INDEX "shipments_atd_idx" ON "shipments" USING btree ("atd");--> statement-breakpoint
CREATE INDEX "shipments_promised_idx" ON "shipments" USING btree ("promised_date");