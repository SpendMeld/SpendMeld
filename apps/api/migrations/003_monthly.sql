CREATE TABLE schedules (
  source uuid PRIMARY KEY REFERENCES entries ON DELETE CASCADE,
  due date NOT NULL
);
CREATE INDEX ON schedules(due);
