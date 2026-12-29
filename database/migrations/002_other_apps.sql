-- Lets restaurants add other delivery apps by name.
-- Only for a database created before this change; new installs use database-schema.sql.
ALTER TABLE integrations MODIFY provider VARCHAR(50) NOT NULL;
ALTER TABLE orders MODIFY provider VARCHAR(50) NOT NULL;
INSERT IGNORE INTO platform_settings (name, value) VALUES ('provider_other_enabled','1');
INSERT IGNORE INTO schema_migrations (version) VALUES (2);
