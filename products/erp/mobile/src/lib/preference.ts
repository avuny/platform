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
