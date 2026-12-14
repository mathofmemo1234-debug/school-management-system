export const isExcellenceMode =
  import.meta.env.VITE_APP_MODE === 'excellence' ||
  (typeof window !== 'undefined' &&
    (window.location.hostname.toLowerCase().includes('tamiuz') ||
      window.location.hostname.toLowerCase().includes('tamuz') ||
      window.location.pathname.toLowerCase().startsWith('/tamuz')));
