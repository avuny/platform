# Collect a cell's captures out of Maestro's own test directory.
#
# Maestro writes `takeScreenshot` output under
# $MAESTRO_ROOT/<timestamp>/<flow>/takeScreenshot/, not into the working
# directory, so the runner has to move it into the cell directory.
#
# The directory has to be the one THIS invocation created, not simply the
# newest one under the root. If Maestro exits before creating a directory at
# all, "newest" is the previous cell's, and a failed cell would inherit its
# screenshots and read as captured - the same family of bug as writing
# diagnostics into the cell directory, and the one thing this harness must
# never do.

# Newest directory under a root, or empty when the root has none.
latest_test_dir() {
  local root="$1"
  ls -1dt "$root"/*/ 2>/dev/null | head -1 || true
}

# copy_cell_screenshots <maestro_root> <previous_latest> <cell_dir>
# Copies .png files from the takeScreenshot directories of the newest test
# directory into <cell_dir>, but only when that directory is newer than
# <previous_latest>. Returns 0 when something was copied, 1 when nothing was.
copy_cell_screenshots() {
  local root="$1" previous="$2" cell_dir="$3"
  local latest
  latest="$(latest_test_dir "$root")"
  if [ -z "$latest" ] || [ "$latest" = "$previous" ]; then
    return 1
  fi
  local copied=1
  while IFS= read -r shot; do
    [ -n "$shot" ] || continue
    cp -f "$shot" "$cell_dir/" 2>/dev/null && copied=0
  done < <(find "$latest" -type f -name '*.png' -path '*takeScreenshot*' 2>/dev/null || true)
  return "$copied"
}
