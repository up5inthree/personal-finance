CREATE TABLE "import_batches" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"account_id" text NOT NULL,
	"file_hash" text NOT NULL,
	"filename" text NOT NULL,
	"mapping" jsonb NOT NULL,
	"inserted" integer NOT NULL,
	"skipped" integer NOT NULL,
	"imported_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "import_batch_id" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "csv_source_id" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "csv_fingerprint" text;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_account_id_bank_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_imported_by_auth_user_id_fk" FOREIGN KEY ("imported_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "import_batches_account_file_idx" ON "import_batches" USING btree ("account_id","file_hash");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_import_batch_id_import_batches_id_fk" FOREIGN KEY ("import_batch_id") REFERENCES "public"."import_batches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_account_csv_id_idx" ON "transactions" USING btree ("account_id","csv_source_id");--> statement-breakpoint
CREATE INDEX "transactions_account_csv_fingerprint_idx" ON "transactions" USING btree ("account_id","csv_fingerprint");