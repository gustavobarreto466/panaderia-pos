import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles/index.css';
import './styles/ui.css';
import './pages/page.css';
import { AuthProvider } from './context/AuthContext';
import { HotkeysProvider } from './context/HotkeysContext';
import { MonedaProvider } from './context/MonedaContext';
import { ThemeProvider } from './context/ThemeContext';

async function iniciar() {
  // La demo de Vercel se instala antes del primer render para que la app
  // encuentre la sesión simulada y no intente llamar a una API real.
  if (import.meta.env.VITE_DEMO === '1') {
    const { instalarDemo } = await import('./demo/mockApi');
    instalarDemo();
  }

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ThemeProvider>
        <BrowserRouter>
          <AuthProvider>
            <HotkeysProvider>
              <MonedaProvider>
                <App />
              </MonedaProvider>
            </HotkeysProvider>
          </AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
    </React.StrictMode>
  );
}

void iniciar();
