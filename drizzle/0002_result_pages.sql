CREATE TABLE cloud_result_pages (
  owner TEXT NOT NULL,
  schedule TEXT NOT NULL,
  run_at INTEGER NOT NULL,
  page INTEGER NOT NULL,
  jobs TEXT NOT NULL,
  PRIMARY KEY (owner,schedule,page),
  FOREIGN KEY (owner,schedule) REFERENCES cloud_searches(owner,id) ON DELETE CASCADE
);
