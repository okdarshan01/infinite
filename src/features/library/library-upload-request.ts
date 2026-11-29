// The palette sends File objects through memory so they never enter URL or history state.
let pendingFiles: File[] = [];

export function queueLibraryFiles(files: File[]) {
  pendingFiles = files;
}

export function takeLibraryFiles() {
  const files = pendingFiles;
  pendingFiles = [];
  return files;
}
