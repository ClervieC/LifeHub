CREATE TABLE `document` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`uri` text NOT NULL,
	`mime_type` text,
	`entity_type` text,
	`entity_id` text,
	`date` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `document_entity_idx` ON `document` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `document_deleted_idx` ON `document` (`deleted_at`);--> statement-breakpoint
CREATE TABLE `entity_tag` (
	`id` text PRIMARY KEY NOT NULL,
	`tag_id` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`tag_id`) REFERENCES `tag`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entity_tag_unique` ON `entity_tag` (`tag_id`,`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `entity_tag_entity_idx` ON `entity_tag` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE TABLE `event` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text,
	`all_day` integer DEFAULT false NOT NULL,
	`timezone` text NOT NULL,
	`rrule` text,
	`source_module` text DEFAULT 'core' NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `event_entity_idx` ON `event` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `event_deleted_idx` ON `event` (`deleted_at`);--> statement-breakpoint
CREATE TABLE `note` (
	`id` text PRIMARY KEY NOT NULL,
	`body` text NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `note_entity_idx` ON `note` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `note_deleted_idx` ON `note` (`deleted_at`);--> statement-breakpoint
CREATE TABLE `person` (
	`id` text PRIMARY KEY NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text,
	`nickname` text,
	`photo_uri` text,
	`birth_day` integer,
	`birth_month` integer,
	`birth_year` integer,
	`notes` text,
	`relation` text DEFAULT 'other' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `person_deleted_idx` ON `person` (`deleted_at`);--> statement-breakpoint
CREATE TABLE `place` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`address` text,
	`city` text,
	`country` text,
	`latitude` real,
	`longitude` real,
	`timezone` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `place_deleted_idx` ON `place` (`deleted_at`);--> statement-breakpoint
CREATE TABLE `reminder` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`offset_days` integer DEFAULT 0 NOT NULL,
	`slot` text DEFAULT 'morning' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `reminder_event_idx` ON `reminder` (`event_id`);--> statement-breakpoint
CREATE TABLE `tag` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`color` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tag_name_unique` ON `tag` (lower("name"));