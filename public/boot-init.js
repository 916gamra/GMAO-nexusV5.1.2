(function () {
  try {
    var theme = localStorage.getItem('gmao_theme') || 'light';
    var sidebarDark = theme === 'dark' || theme === 'sidebar_dark';
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-sidebar-theme', sidebarDark ? 'dark' : 'light');
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    var accent = localStorage.getItem('gmao_accent_color') || 'blue';
    document.documentElement.setAttribute('data-accent', accent);
    var density = localStorage.getItem('gmao_density') || 'comfortable';
    document.documentElement.setAttribute('data-density', density);
    var deviceMode = localStorage.getItem('gmao_device_mode') || 'auto';
    document.documentElement.setAttribute('data-device-mode', deviceMode);
    var sidebarStyle = localStorage.getItem('gmao_sidebar_style') || 'floating';
    document.documentElement.setAttribute('data-sidebar-style', sidebarStyle);
  } catch {}

  // Load Google Fonts non-blockingly so external font latency never stalls first paint
  (function () {
    try {
      var fontUrls = [
        'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&icon_names=supervisor_account',
        'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=JetBrains+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap',
      ];
      fontUrls.forEach(function (href) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.media = 'print';
        link.onload = function () {
          link.media = 'all';
        };
        document.head.appendChild(link);
      });
    } catch {}
  })();

  // Allowlist of internal one-shot recovery query params (never derived from user input)
  var ALLOWED_RETRY_PARAMS = {
    __mod_retry: '__mod_retry',
    __sw_healed: '__sw_healed',
  };

  function buildSameOriginRetryPath(paramName) {
    var safeParam = Object.prototype.hasOwnProperty.call(ALLOWED_RETRY_PARAMS, paramName)
      ? ALLOWED_RETRY_PARAMS[paramName]
      : null;
    if (!safeParam) {
      return null;
    }
    // Rebuild strictly from current same-origin pathname + search; never allow external origin or //host
    var normalizedPath = '/' + String(window.location.pathname || '/').replace(/^\/+/, '');
    var retryUrl = new URL(normalizedPath, window.location.origin);
    if (retryUrl.origin !== window.location.origin) {
      return null;
    }
    var params = new URLSearchParams(window.location.search || '');
    if (params.has(safeParam)) {
      return null;
    }
    params.set(safeParam, String(Date.now()));
    var safeHash = /^#[A-Za-z0-9_-]{1,64}$/.test(window.location.hash || '')
      ? window.location.hash
      : '';
    return retryUrl.pathname + '?' + params.toString() + safeHash;
  }

  // Emergency recovery helper: only invoked if module loading fails or times out
  function healAndRetryOnce(paramName) {
    try {
      var safeParam = Object.prototype.hasOwnProperty.call(ALLOWED_RETRY_PARAMS, paramName)
        ? ALLOWED_RETRY_PARAMS[paramName]
        : null;
      if (
        !safeParam ||
        window.__GMAO_BOOTED__ ||
        window.location.search.includes(safeParam + '=')
      ) {
        return;
      }
      var tasks = [];
      if ('caches' in window && window.caches) {
        tasks.push(
          window.caches
            .keys()
            .then(function (keys) {
              return Promise.all(
                (keys || []).map(function (k) {
                  return window.caches.delete(k);
                })
              );
            })
            .catch(function () {})
        );
      }
      if ('serviceWorker' in navigator && navigator.serviceWorker) {
        tasks.push(
          navigator.serviceWorker
            .getRegistrations()
            .then(function (regs) {
              return Promise.all(
                (regs || []).map(function (r) {
                  return r.unregister();
                })
              );
            })
            .catch(function () {})
        );
      }
      void Promise.all(tasks)
        .catch(function () {})
        .finally(function () {
          try {
            if (!window.__GMAO_BOOTED__) {
              var nextRelativePath = buildSameOriginRetryPath(safeParam);
              if (
                nextRelativePath &&
                nextRelativePath.startsWith('/') &&
                !nextRelativePath.startsWith('//')
              ) {
                window.location.replace(nextRelativePath);
              }
            }
          } catch {}
        });
    } catch {}
  }

  // Boot watchdog 1: if a root <script> tag fails to load (e.g. stale SW cached old asset hash), heal & retry once
  window.addEventListener(
    'error',
    function (ev) {
      try {
        var target = ev && ev.target;
        if (target && target.tagName === 'SCRIPT' && !window.__GMAO_BOOTED__) {
          healAndRetryOnce('__mod_retry');
        }
      } catch {}
    },
    true
  );

  // Boot watchdog 2: if app still hasn't booted after 8s due to a stale service worker or deadlocked chunk, heal & retry once
  setTimeout(function () {
    if (!window.__GMAO_BOOTED__) {
      healAndRetryOnce('__sw_healed');
    }
  }, 8000);
})();
