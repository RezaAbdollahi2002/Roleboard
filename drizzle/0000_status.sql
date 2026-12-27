CREATE TABLE job_status (
  owner TEXT NOT NULL,
  job TEXT NOT NULL,
  stage TEXT NOT NULL CHECK(stage IN ('saved','review','prepared','applied','archived','screen','technical','final','offer','closed')),
  score INTEGER CHECK(score BETWEEN 0 AND 100),
  updated INTEGER NOT NULL,
  PRIMARY KEY (owner,job)
);
