// Register offline support only where service workers are available.
if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .catch((error) => console.warn('Offline-Modus nicht verfügbar.', error));
  });
}
