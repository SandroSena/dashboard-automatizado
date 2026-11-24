CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_provider_account_uq" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limits_key_uq" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_uq" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_uq" UNIQUE("email"),
	CONSTRAINT "users_display_name_len_chk" CHECK (char_length(btrim(display_name)) between 1 and 60),
	CONSTRAINT "users_email_lower_chk" CHECK (email = lower(email))
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "household_invites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"household_id" uuid NOT NULL,
	"invited_by_user_id" uuid NOT NULL,
	"email" text,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by_user_id" uuid,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_invites_token_hash_uq" UNIQUE("token_hash"),
	CONSTRAINT "household_invites_token_hash_chk" CHECK (token_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "household_invites_expiry_chk" CHECK (expires_at > created_at),
	CONSTRAINT "household_invites_accepted_chk" CHECK (accepted_by_user_id is null or accepted_at is not null),
	CONSTRAINT "household_invites_email_lower_chk" CHECK (email is null or email = lower(email))
);
--> statement-breakpoint
CREATE TABLE "household_members" (
	"household_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_members_pkey" PRIMARY KEY("household_id","user_id"),
	CONSTRAINT "household_members_role_chk" CHECK (role in ('owner', 'member'))
);
--> statement-breakpoint
CREATE TABLE "households" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "households_name_len_chk" CHECK (char_length(btrim(name)) between 1 and 60)
);
--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid,
	"household_id" uuid,
	"category_id" uuid NOT NULL,
	"month" date NOT NULL,
	"amount_cents" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budgets_owner_xor_household_chk" CHECK ((owner_id is null) <> (household_id is null)),
	CONSTRAINT "budgets_amount_positive_chk" CHECK (amount_cents > 0),
	CONSTRAINT "budgets_month_first_day_chk" CHECK (extract(day from month) = 1)
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid,
	"household_id" uuid,
	"kind" text NOT NULL,
	"system_key" text,
	"name" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"color_index" smallint NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_id_owner_uq" UNIQUE("id","owner_id"),
	CONSTRAINT "categories_id_household_uq" UNIQUE("id","household_id"),
	CONSTRAINT "categories_id_owner_kind_uq" UNIQUE("id","owner_id","kind"),
	CONSTRAINT "categories_id_household_kind_uq" UNIQUE("id","household_id","kind"),
	CONSTRAINT "categories_owner_xor_household_chk" CHECK ((owner_id is null) <> (household_id is null)),
	CONSTRAINT "categories_kind_chk" CHECK (kind in ('expense', 'income')),
	CONSTRAINT "categories_household_expense_only_chk" CHECK (household_id is null or kind = 'expense'),
	CONSTRAINT "categories_name_len_chk" CHECK (char_length(btrim(name)) between 1 and 40),
	CONSTRAINT "categories_color_index_chk" CHECK (color_index between 1 and 8),
	CONSTRAINT "categories_system_key_chk" CHECK (system_key is null or system_key ~ '^[a-z_]{2,40}$')
);
--> statement-breakpoint
CREATE TABLE "settlements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"household_id" uuid NOT NULL,
	"from_user_id" uuid NOT NULL,
	"to_user_id" uuid NOT NULL,
	"amount_cents" bigint NOT NULL,
	"settled_on" date NOT NULL,
	"note" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settlements_amount_positive_chk" CHECK (amount_cents > 0),
	CONSTRAINT "settlements_distinct_members_chk" CHECK (from_user_id <> to_user_id),
	CONSTRAINT "settlements_note_len_chk" CHECK (note is null or char_length(note) <= 200)
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid,
	"household_id" uuid,
	"type" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"occurred_on" date NOT NULL,
	"description" text NOT NULL,
	"payment_method" text,
	"category_id" uuid NOT NULL,
	"paid_by_user_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"installment_group_id" uuid,
	"installment_number" smallint,
	"installment_total" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_installment_uq" UNIQUE("installment_group_id","installment_number"),
	CONSTRAINT "transactions_owner_xor_household_chk" CHECK ((owner_id is null) <> (household_id is null)),
	CONSTRAINT "transactions_type_chk" CHECK (type in ('expense', 'income')),
	CONSTRAINT "transactions_amount_positive_chk" CHECK (amount_cents > 0),
	CONSTRAINT "transactions_household_expense_only_chk" CHECK (household_id is null or type = 'expense'),
	CONSTRAINT "transactions_paid_by_household_only_chk" CHECK ((household_id is null) = (paid_by_user_id is null)),
	CONSTRAINT "transactions_payment_method_chk" CHECK (payment_method is null or payment_method in ('pix', 'debit', 'credit', 'cash', 'boleto', 'transfer', 'other')),
	CONSTRAINT "transactions_description_len_chk" CHECK (char_length(btrim(description)) between 1 and 200),
	CONSTRAINT "transactions_installment_chk" CHECK ((installment_group_id is null and installment_number is null and installment_total is null)
        or (installment_group_id is not null and installment_total between 2 and 120
            and installment_number between 1 and installment_total))
);
--> statement-breakpoint
CREATE TABLE "dashboard_layouts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"context" text NOT NULL,
	"household_id" uuid,
	"layout" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dashboard_layouts_user_context_uq" UNIQUE NULLS NOT DISTINCT("user_id","context","household_id"),
	CONSTRAINT "dashboard_layouts_context_chk" CHECK (context in ('personal', 'household')),
	CONSTRAINT "dashboard_layouts_context_household_chk" CHECK ((context = 'household') = (household_id is not null)),
	CONSTRAINT "dashboard_layouts_layout_object_chk" CHECK (jsonb_typeof(layout) = 'object')
);
--> statement-breakpoint
CREATE TABLE "personal_access_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_prefix" text NOT NULL,
	"token_hash" text NOT NULL,
	"scopes" text[] NOT NULL,
	"last_used_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_access_tokens_prefix_uq" UNIQUE("token_prefix"),
	CONSTRAINT "personal_access_tokens_token_hash_uq" UNIQUE("token_hash"),
	CONSTRAINT "personal_access_tokens_prefix_chk" CHECK (token_prefix ~ '^[A-Za-z0-9]{8}$'),
	CONSTRAINT "personal_access_tokens_token_hash_chk" CHECK (token_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "personal_access_tokens_scopes_chk" CHECK (cardinality(scopes) > 0 and scopes <@ array['read', 'write']::text[]),
	CONSTRAINT "personal_access_tokens_name_len_chk" CHECK (char_length(btrim(name)) between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_invited_by_user_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_accepted_by_user_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "households" ADD CONSTRAINT "households_created_by_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_owner_category_fk" FOREIGN KEY ("category_id","owner_id") REFERENCES "public"."categories"("id","owner_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_household_category_fk" FOREIGN KEY ("category_id","household_id") REFERENCES "public"."categories"("id","household_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_from_member_fk" FOREIGN KEY ("household_id","from_user_id") REFERENCES "public"."household_members"("household_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_to_member_fk" FOREIGN KEY ("household_id","to_user_id") REFERENCES "public"."household_members"("household_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_created_by_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_owner_category_fk" FOREIGN KEY ("category_id","owner_id","type") REFERENCES "public"."categories"("id","owner_id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_household_category_fk" FOREIGN KEY ("category_id","household_id","type") REFERENCES "public"."categories"("id","household_id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_paid_by_member_fk" FOREIGN KEY ("household_id","paid_by_user_id") REFERENCES "public"."household_members"("household_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_created_by_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboard_layouts" ADD CONSTRAINT "dashboard_layouts_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboard_layouts" ADD CONSTRAINT "dashboard_layouts_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboard_layouts" ADD CONSTRAINT "dashboard_layouts_member_fk" FOREIGN KEY ("household_id","user_id") REFERENCES "public"."household_members"("household_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_access_tokens" ADD CONSTRAINT "personal_access_tokens_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_user_id_idx" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "rate_limits_last_request_idx" ON "rate_limits" USING btree ("last_request");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "household_invites_household_pending_idx" ON "household_invites" USING btree ("household_id","expires_at") WHERE accepted_at is null and revoked_at is null;--> statement-breakpoint
CREATE INDEX "household_members_user_id_idx" ON "household_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_owner_month_category_uq" ON "budgets" USING btree ("owner_id","month","category_id") WHERE owner_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_household_month_category_uq" ON "budgets" USING btree ("household_id","month","category_id") WHERE household_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "categories_owner_system_key_uq" ON "categories" USING btree ("owner_id","system_key") WHERE owner_id is not null and system_key is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "categories_household_system_key_uq" ON "categories" USING btree ("household_id","system_key") WHERE household_id is not null and system_key is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "categories_owner_name_uq" ON "categories" USING btree ("owner_id","kind",lower(name)) WHERE owner_id is not null and archived_at is null;--> statement-breakpoint
CREATE UNIQUE INDEX "categories_household_name_uq" ON "categories" USING btree ("household_id","kind",lower(name)) WHERE household_id is not null and archived_at is null;--> statement-breakpoint
CREATE INDEX "categories_owner_id_idx" ON "categories" USING btree ("owner_id") WHERE owner_id is not null;--> statement-breakpoint
CREATE INDEX "categories_household_id_idx" ON "categories" USING btree ("household_id") WHERE household_id is not null;--> statement-breakpoint
CREATE INDEX "settlements_household_settled_idx" ON "settlements" USING btree ("household_id","settled_on" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "transactions_owner_occurred_idx" ON "transactions" USING btree ("owner_id","occurred_on" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE owner_id is not null;--> statement-breakpoint
CREATE INDEX "transactions_household_occurred_idx" ON "transactions" USING btree ("household_id","occurred_on" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE household_id is not null;--> statement-breakpoint
CREATE INDEX "transactions_owner_category_occurred_idx" ON "transactions" USING btree ("owner_id","category_id","occurred_on") WHERE owner_id is not null;--> statement-breakpoint
CREATE INDEX "transactions_household_category_occurred_idx" ON "transactions" USING btree ("household_id","category_id","occurred_on") WHERE household_id is not null;--> statement-breakpoint
CREATE INDEX "transactions_household_paid_by_occurred_idx" ON "transactions" USING btree ("household_id","paid_by_user_id","occurred_on") WHERE household_id is not null;--> statement-breakpoint
CREATE INDEX "personal_access_tokens_user_id_idx" ON "personal_access_tokens" USING btree ("user_id");