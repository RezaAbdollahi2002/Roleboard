CREATE TABLE cloud_searches (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  config TEXT NOT NULL,
  due INTEGER NOT NULL,
  enabled INTEGER NOT NULL,
  lease INTEGER NOT NULL DEFAULT 0,
  result TEXT NOT NULL DEFAULT '{}',
  updated INTEGER NOT NULL,
  PRIMARY KEY (owner,id)
);
--> statement-breakpoint
CREATE INDEX cloud_due ON cloud_searches(enabled,due);
