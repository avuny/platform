// A preference (locale, theme mode) commits to UI state only after it
// persists. Committing first and swallowing a SecureStore failure left
// the screen in the new mode while the next boot restored the old one
// (gate finding on PR #179, 8170446478). On failure the state stays as
// it was, so what the user sees is what a restart restores.
export const commitPreference = async (
  write: () => Promise<void>,
  commit: () => void,
): Promise<boolean> => {
  try {
    await write();
  } catch {
    return false;
  }
  commit();
  return true;
};

// A boot restore is a read that started before the user could act. If it
// resolves after the user has already chosen, applying it would put the older
// stored value back over the newer choice - the screen then disagrees with
// storage until the next restart restores the choice again (gate finding on
// PR #179, 8176187438). Each user action bumps the generation, and a restore
// applies only if the generation it started at is still the current one.
export type RestoreGuard = {
  start: () => number;
  touch: () => void;
  shouldApply: (startedAt: number) => boolean;
};

export const createRestoreGuard = (): RestoreGuard => {
  let generation = 0;
  return {
    start: () => generation,
    touch: () => {
      generation += 1;
    },
    shouldApply: (startedAt) => startedAt === generation,
  };
};

// User choice racing the boot restore (gate F6, PR #179): the
// guard is touched only AFTER the write succeeds. Touching first
// meant a rejected write both left the UI unchanged and
// invalidated the in-flight restore, so the persisted value was
// ignored for the whole runtime. On failure the restore still
// applies; on success the committed choice wins and a late
// restore is dropped.
export const commitChoice = async (input: {
  guard: RestoreGuard;
  write: () => Promise<void>;
  commit: () => void;
}): Promise<boolean> => {
  const committed = await commitPreference(input.write, input.commit);
  if (committed) input.guard.touch();
  return committed;
};
