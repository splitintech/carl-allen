/** Credential-free runtime choices. Tests never start Chrome, Ollama, or a sandbox. */

export function chromeExecutable({ configured, marker, stable, bundled, exists }) {
  if (configured && exists(configured)) return configured;
  if (typeof marker === 'string' && exists(marker)) return marker;
  if (stable && exists(stable)) return stable;
  return bundled;
}

export function ollamaExecutable({ configured, marker, homeBin, systemBin, exists }) {
  if (configured && exists(configured)) return configured;
  if (typeof marker === 'string' && exists(marker)) return marker;
  if (homeBin && exists(homeBin)) return homeBin;
  if (systemBin && exists(systemBin)) return systemBin;
  return null;
}

export function ollamaRequested(env) {
  return env.OUTREACH_OLLAMA === '1';
}

export function restartExceeded(failures, critical) {
  return failures > 5 && critical !== false;
}

export function requiredChildren(children) {
  return children.filter((child) => child.critical !== false);
}
