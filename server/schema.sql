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

-- Company prototype: additive schema, existing players and tickets untouched.
CREATE TABLE IF NOT EXISTS ls_clock (id INTEGER PRIMARY KEY, day INTEGER NOT NULL, first_day INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ls_companies (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, founder TEXT NOT NULL,
 industry TEXT NOT NULL CHECK(industry IN ('cafe','store')), intro TEXT NOT NULL,
 created_day INTEGER NOT NULL, gp INTEGER NOT NULL DEFAULT 0 CHECK(gp>=0),
 rep INTEGER NOT NULL DEFAULT 40 CHECK(rep BETWEEN 0 AND 100), focus TEXT NOT NULL DEFAULT 'product',
 next_focus TEXT, product INTEGER NOT NULL DEFAULT 0, facility INTEGER NOT NULL DEFAULT 0, brand INTEGER NOT NULL DEFAULT 0,
 listed_day INTEGER, price INTEGER NOT NULL DEFAULT 100, requested INTEGER NOT NULL DEFAULT 0,
 inactive INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ls_members (
 id TEXT PRIMARY KEY, player TEXT NOT NULL, company TEXT NOT NULL REFERENCES ls_companies(id),
 start_day INTEGER NOT NULL, end_day INTEGER, CHECK(end_day IS NULL OR end_day>start_day)
);
CREATE INDEX IF NOT EXISTS ls_members_player ON ls_members(player,start_day,end_day);
CREATE INDEX IF NOT EXISTS ls_members_company ON ls_members(company,start_day,end_day);
CREATE TABLE IF NOT EXISTS ls_applications (
 id TEXT PRIMARY KEY, company TEXT NOT NULL REFERENCES ls_companies(id), player TEXT NOT NULL,
 created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending'
);
CREATE INDEX IF NOT EXISTS ls_applications_company ON ls_applications(company,status);
CREATE TABLE IF NOT EXISTS ls_missions (
 player TEXT NOT NULL, company TEXT NOT NULL, day INTEGER NOT NULL, kind TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0, score INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0,
 token TEXT, questions TEXT, started INTEGER,
 PRIMARY KEY(player,day,kind)
);
CREATE INDEX IF NOT EXISTS ls_missions_company ON ls_missions(company,day);
CREATE TABLE IF NOT EXISTS ls_upgrades (
 id TEXT PRIMARY KEY, company TEXT NOT NULL, kind TEXT NOT NULL, level INTEGER NOT NULL,
 effective_day INTEGER NOT NULL, cost INTEGER NOT NULL, applied INTEGER NOT NULL DEFAULT 0,
 UNIQUE(company,kind,level)
);
CREATE TABLE IF NOT EXISTS ls_company_days (
 company TEXT NOT NULL, day INTEGER NOT NULL, p INTEGER NOT NULL, q10 INTEGER NOT NULL, f10 INTEGER NOT NULL,
 rep INTEGER NOT NULL, gp INTEGER NOT NULL, members INTEGER NOT NULL, active INTEGER NOT NULL,
 focus TEXT NOT NULL, price INTEGER, old_price INTEGER, market_bp INTEGER, price_bp INTEGER,
 PRIMARY KEY(company,day)
);
CREATE INDEX IF NOT EXISTS ls_company_days_day ON ls_company_days(day);
CREATE TABLE IF NOT EXISTS ls_accounts (
 player TEXT NOT NULL, season INTEGER NOT NULL, opened_day INTEGER NOT NULL,
 cash INTEGER NOT NULL DEFAULT 10000 CHECK(cash>=0), PRIMARY KEY(player,season)
);
CREATE TABLE IF NOT EXISTS ls_holdings (
 player TEXT NOT NULL, season INTEGER NOT NULL, company TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>=0),
 PRIMARY KEY(player,season,company)
);
CREATE TABLE IF NOT EXISTS ls_trades (
 player TEXT NOT NULL, request TEXT NOT NULL, season INTEGER NOT NULL, company TEXT NOT NULL, day INTEGER NOT NULL,
 side TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL, fee INTEGER NOT NULL, created INTEGER NOT NULL,
 PRIMARY KEY(player,request)
);
CREATE INDEX IF NOT EXISTS ls_trade_days ON ls_trades(player,day);
CREATE TABLE IF NOT EXISTS ls_season_history (
 season INTEGER PRIMARY KEY, results TEXT NOT NULL, ended_day INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ls_ledger (
 id TEXT PRIMARY KEY, asset TEXT NOT NULL, owner TEXT NOT NULL, delta INTEGER NOT NULL,
 reason TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ls_lottery (
 day INTEGER PRIMARY KEY, numbers TEXT NOT NULL, bonus INTEGER NOT NULL, drawn INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ls_tickets (
 id TEXT PRIMARY KEY, player TEXT NOT NULL, day INTEGER NOT NULL, numbers TEXT NOT NULL,
 cost INTEGER NOT NULL, settled INTEGER NOT NULL DEFAULT 0, rank INTEGER, prize INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ls_ticket_player ON ls_tickets(player,day);
CREATE INDEX IF NOT EXISTS ls_ticket_day ON ls_tickets(day,settled);
CREATE TABLE IF NOT EXISTS ls_scratch (
 id TEXT PRIMARY KEY, player TEXT NOT NULL, day INTEGER NOT NULL, board TEXT NOT NULL,
 mask INTEGER NOT NULL DEFAULT 0, prize INTEGER NOT NULL, settled INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ls_scratch_player ON ls_scratch(player,day);
CREATE TABLE IF NOT EXISTS ls_requests (
 player TEXT NOT NULL, id TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(player,id)
);
