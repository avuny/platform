-- Throwaway migration for the CI mechanics proof. It creates a table nothing
-- in the application uses; the database it runs on is deleted with the job.
-- It exists so the migrate step is proven against a real migration, not only
-- against the absence of one.
create table ci_probe_migration (
  id integer primary key,
  note text not null
);
