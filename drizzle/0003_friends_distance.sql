CREATE TABLE `friend_interaction` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`on_date` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `friend_interaction_person_idx` ON `friend_interaction` (`person_id`,`on_date`);--> statement-breakpoint
CREATE TABLE `friend_move` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`place_id` text NOT NULL,
	`moved_on` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`place_id`) REFERENCES `place`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `friend_move_person_idx` ON `friend_move` (`person_id`);--> statement-breakpoint
ALTER TABLE `friend_profile` ADD `contact_every_days` integer;