import { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api';

interface EstadoMoneda {
  base: string;
  cobro: string;
  tasa: number;
  fecha: string;
  variacion_pct: number;
  simbolo_base: string;
  simbolo_cobro: string;
  precios_incluyen_iva: boolean;
  ticket_ancho: '58' | '80';
}

interface MonedaContextType {
  moneda: EstadoMoneda | null;
  refrescar: () => Promise<void>;
  usdAVes: (usd: number) => number;
  vesAUsd: (ves: number) => number;
}

const MonedaContext = createContext<MonedaContextType>({} as MonedaContextType);

export function MonedaProvider({ children }: { children: React.ReactNode }) {
  const [moneda, setMoneda] = useState<EstadoMoneda | null>(null);

  async function refrescar() {
    try {
      const r = await api.get('/moneda/estado');
      setMoneda(r.data?.data);
    } catch {}
  }

  useEffect(() => { refrescar(); const i = setInterval(refrescar, 120000); return () => clearInterval(i); }, []);

  // Al volver a la ventana se refresca el estado: si el administrador cambio
  // el IVA o la tasa en otra PC, la caja no queda con totales viejos.
  useEffect(() => {
    const alEnfocar = () => { void refrescar(); };
    window.addEventListener('focus', alEnfocar);
    return () => window.removeEventListener('focus', alEnfocar);
  }, []);

  function usdAVes(usd: number) {
    if (!moneda?.tasa) return 0;
    return Math.round(usd * moneda.tasa * 100) / 100;
  }

  function vesAUsd(ves: number) {
    if (!moneda?.tasa) return 0;
    return Math.round((ves / moneda.tasa) * 10000) / 10000;
  }

  return <MonedaContext.Provider value={{ moneda, refrescar, usdAVes, vesAUsd }}>{children}</MonedaContext.Provider>;
}

export const useMoneda = () => useContext(MonedaContext);
