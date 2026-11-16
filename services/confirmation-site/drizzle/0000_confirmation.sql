CREATE TABLE `confirmations` (
 `token_hash` text PRIMARY KEY NOT NULL,
 `expires_at` integer NOT NULL,
 `confirmed_at` integer
);
--> statement-breakpoint
CREATE INDEX `confirmations_expiry` ON `confirmations` (`expires_at`);
