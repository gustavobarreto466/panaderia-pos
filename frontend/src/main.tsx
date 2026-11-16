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
