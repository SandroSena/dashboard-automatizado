ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "household_members" ADD COLUMN "left_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "households" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_deleted_email_chk" CHECK ((deleted_at is null) = (email is not null));--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_left_after_join_chk" CHECK (left_at is null or left_at >= joined_at);