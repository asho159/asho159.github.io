CREATE TABLE `attempts` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `leaders` (
	`board` text NOT NULL,
	`member` text NOT NULL,
	`ms` integer NOT NULL,
	`penalty` integer NOT NULL,
	`stamp` integer NOT NULL,
	PRIMARY KEY(`board`, `member`),
	FOREIGN KEY (`member`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `leader_order` ON `leaders` (`board`,`ms`,`stamp`,`member`);--> statement-breakpoint
CREATE TABLE `members` (
	`id` text PRIMARY KEY NOT NULL,
	`nickname` text NOT NULL,
	`normalized` text NOT NULL,
	`token` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `members_normalized_unique` ON `members` (`normalized`);--> statement-breakpoint
CREATE UNIQUE INDEX `members_token_unique` ON `members` (`token`);--> statement-breakpoint
CREATE TABLE `runs` (
	`id` text PRIMARY KEY NOT NULL,
	`member` text NOT NULL,
	`board` text NOT NULL,
	`started` integer NOT NULL
);
