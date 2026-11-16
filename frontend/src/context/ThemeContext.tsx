import { createContext, useContext, useLayoutEffect, useState } from 'react';
import type { ReactNode } from 'react';

export type Tema = 'dark' | 'light';

const STORAGE_KEY = 'panaderia_tema';

interface ThemeContextType {
  tema: Tema;
  setTema: (tema: Tema) => void;
  toggleTema: () => void;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

function leerTemaInicial(): Tema {
  try {
    const guardado = localStorage.getItem(STORAGE_KEY);
    if (guardado === 'light' || guardado === 'dark') return guardado;
  } catch {
    // localStorage puede estar bloqueado; se usa el tema oscuro por defecto.
  }
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [tema, setTema] = useState<Tema>(leerTemaInicial);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = tema;
    document.documentElement.style.colorScheme = tema;
    try {
      localStorage.setItem(STORAGE_KEY, tema);
    } catch {
      // Si el navegador bloquea localStorage, el tema funciona solo en memoria.
    }
  }, [tema]);

  function toggleTema() {
    setTema((actual) => (actual === 'dark' ? 'light' : 'dark'));
  }

  return (
    <ThemeContext.Provider value={{ tema, setTema, toggleTema }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextType {
  const contexto = useContext(ThemeContext);
  if (!contexto) throw new Error('useTheme debe usarse dentro de ThemeProvider');
  return contexto;
}
