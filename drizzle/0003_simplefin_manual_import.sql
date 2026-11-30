CREATE TABLE "bank_account_links" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"connection_id" text NOT NULL,
	"provider_account_ref" text NOT NULL,
	"account_id" text NOT NULL,
	"start_date" date NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_import_snapshots" (
	"connection_id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"encrypted_feed" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "simplefin_id" text;--> statement-breakpoint
ALTER TABLE "bank_account_links" ADD CONSTRAINT "bank_account_links_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_account_links" ADD CONSTRAINT "bank_account_links_connection_id_bank_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."bank_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_account_links" ADD CONSTRAINT "bank_account_links_account_id_bank_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_account_links" ADD CONSTRAINT "bank_account_links_created_by_auth_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_import_snapshots" ADD CONSTRAINT "bank_import_snapshots_connection_id_bank_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."bank_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_import_snapshots" ADD CONSTRAINT "bank_import_snapshots_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_account_links_provider_idx" ON "bank_account_links" USING btree ("household_id","provider_account_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_account_links_account_idx" ON "bank_account_links" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "bank_account_links_connection_idx" ON "bank_account_links" USING btree ("connection_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_account_simplefin_id_idx" ON "transactions" USING btree ("account_id","simplefin_id");