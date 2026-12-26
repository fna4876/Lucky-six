CREATE TABLE IF NOT EXISTS `lotto_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`player` text NOT NULL,
	`round` integer NOT NULL,
	`tickets` text NOT NULL,
	`qty` integer NOT NULL,
	`cost` integer NOT NULL,
	`created` integer NOT NULL,
	`settled` integer DEFAULT 0 NOT NULL,
	`prize` integer DEFAULT 0 NOT NULL,
	`wins` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `lotto_player_idx` ON `lotto_orders` (`player`,`created`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `lotto_round_idx` ON `lotto_orders` (`round`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `players` (
	`id` text PRIMARY KEY NOT NULL,
	`nickname` text NOT NULL,
	`balance` integer DEFAULT 1000000 NOT NULL,
	`earned` integer DEFAULT 0 NOT NULL,
	`spent` integer DEFAULT 0 NOT NULL,
	`best` integer DEFAULT 1000000 NOT NULL,
	`created` integer NOT NULL,
	`resets` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `rounds` (
	`id` integer PRIMARY KEY NOT NULL,
	`numbers` text NOT NULL,
	`bonus` integer NOT NULL,
	`sales` integer NOT NULL,
	`prizes` text NOT NULL,
	`winners` text NOT NULL,
	`rollover` integer NOT NULL,
	`drawn` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `scratch_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`player` text NOT NULL,
	`type` integer NOT NULL,
	`qty` integer NOT NULL,
	`prizes` text NOT NULL,
	`cost` integer NOT NULL,
	`total` integer NOT NULL,
	`created` integer NOT NULL,
	`claimed` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `scratch_player_idx` ON `scratch_orders` (`player`,`created`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `scratch_pools` (
	`type` integer PRIMARY KEY NOT NULL,
	`series` integer NOT NULL,
	`counts` text NOT NULL,
	`version` integer DEFAULT 0 NOT NULL
);
