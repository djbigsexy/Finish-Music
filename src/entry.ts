const params = new URLSearchParams(window.location.hash.slice(1));
if (params.get('type') === 'recovery') {
  // Strip credentials before loading any additional client code. Do not start track sync.
  window.history.replaceState(null, '', window.location.pathname);
  void import('./recovery').then(({ showRecovery }) => showRecovery(params));
} else {
  void import('./main');
}
