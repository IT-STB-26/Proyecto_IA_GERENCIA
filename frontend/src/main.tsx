import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CssBaseline, ThemeProvider } from '@mui/material';
import App from './App';
import SharedRankingsPage from './pages/SharedRankingsPage';
// La app no usa rutas en la URL; un único segmento de 6 caracteres es el enlace de un televisor (/K7MP3X).
const sharedView = /^\/[A-HJ-NP-Z2-9]{6}\/?$/i.test(window.location.pathname);
const Entry = sharedView ? SharedRankingsPage : App;
// También cubre alojamientos que aún reescriben todas las rutas SPA a index.html.
if (sharedView) {
  for (const [name, content] of [['referrer','no-referrer'],['robots','noindex, nofollow, noarchive']]) {
    const meta=document.createElement('meta');meta.name=name;meta.content=content;document.head.prepend(meta);
  }
  if (!document.head.querySelector('meta[http-equiv="Content-Security-Policy"]')) {
    const policy=document.createElement('meta');policy.httpEquiv='Content-Security-Policy';
    policy.content="default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; img-src 'self' data:; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' https://api.esfseafood.com";
    document.head.prepend(policy);
  }
}

import { theme } from './theme';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <Entry />
      </ThemeProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
