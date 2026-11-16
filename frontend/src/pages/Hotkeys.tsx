import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  formatearTecla,
  normalizarTeclaEvento,
  useHotkeys,
  type Hotkey,
} from '../context/HotkeysContext';

function firma(lista: Hotkey[]) {
  return JSON.stringify(
    lista
      .map((h) => ({ accion: h.accion, tecla: h.tecla, activo: h.activo }))
      .sort((a, b) => a.accion.localeCompare(b.accion))
  );
}

const ORDEN_GRUPOS = ['Ventas', 'Pagos', 'Interfaz'];

export default function Hotkeys() {
  const { usuario } = useAuth();
  const {
    hotkeys,
    cargando,
    puedeEditar,
    guardar,
    restablecer,
  } = useHotkeys();
  const [borrador, setBorrador] = useState<Hotkey[]>([]);
  const [capturando, setCapturando] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'danger'; texto: string } | null>(null);

  useEffect(() => {
    setBorrador(hotkeys.map((h) => ({ ...h })));
  }, [hotkeys]);

  const grupos = useMemo(() => {
    const mapa = new Map<string, Hotkey[]>();
    for (const h of borrador) {
      if (!mapa.has(h.grupo)) mapa.set(h.grupo, []);
      mapa.get(h.grupo)!.push(h);
    }
    return Array.from(mapa.entries()).sort(
      (a, b) => {
        const ia = ORDEN_GRUPOS.indexOf(a[0]);
        const ib = ORDEN_GRUPOS.indexOf(b[0]);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      }
    );
  }, [borrador]);

  const duplicadas = useMemo(() => {
    const usadas = new Map<string, string>();
    const repetidas = new Set<string>();
    for (const h of borrador) {
      if (!h.activo) continue;
      if (usadas.has(h.tecla)) repetidas.add(h.tecla);
      else usadas.set(h.tecla, h.accion);
    }
    return repetidas;
  }, [borrador]);

  const hayCambios = firma(borrador) !== firma(hotkeys);

  function aviso(texto: string, tipo: 'ok' | 'danger' = 'ok') {
    setMsg({ tipo, texto });
    setTimeout(() => setMsg(null), 4000);
  }

  function cambiar(accion: string, cambios: Partial<Hotkey>) {
    setBorrador((prev) =>
      prev.map((h) => (h.accion === accion ? { ...h, ...cambios } : h))
    );
  }

  function capturar(accion: string, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setCapturando(null);
      e.currentTarget.blur();
      return;
    }
    if (e.key === 'Tab') return;
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
    e.preventDefault();

    const tecla = normalizarTeclaEvento(e);
    if (!tecla) {
      aviso('Use una letra, un numero o una tecla F1 a F12.', 'danger');
      return;
    }

    cambiar(accion, { tecla });
    setCapturando(null);
    e.currentTarget.blur();
  }

  async function guardarCambios() {
    if (duplicadas.size) {
      aviso('Hay teclas repetidas. Corrija los atajos marcados antes de guardar.', 'danger');
      return;
    }
    setGuardando(true);
    try {
      await guardar(
        borrador.map((h) => ({
          accion: h.accion,
          tecla: h.tecla,
          activo: h.activo,
        }))
      );
      aviso('Atajos guardados. Esta caja ya usa la nueva configuracion; las demas la toman al recargar.');
    } catch (e: any) {
      aviso(e?.response?.data?.error?.mensaje || 'No se pudieron guardar los atajos', 'danger');
    } finally {
      setGuardando(false);
    }
  }

  async function restablecerTodo() {
    if (!confirm('Restablecer todos los atajos a los valores de fabrica?')) return;
    setGuardando(true);
    try {
      await restablecer();
      aviso('Atajos restablecidos a los valores de fabrica.');
    } catch (e: any) {
      aviso(e?.response?.data?.error?.mensaje || 'No se pudieron restablecer los atajos', 'danger');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Atajos de teclado</h1>
          <p>
            Configura las teclas rapidas del punto de venta. Los cambios se guardan en el
            servidor y las 3 cajas los aplican al recargar la pagina.
          </p>
        </div>
        <div className="toolbar">
          {!puedeEditar && <span className="badge info">SOLO LECTURA</span>}
          {puedeEditar && (
            <>
              <button className="btn" onClick={() => void restablecerTodo()} disabled={guardando}>
                RESTABLECER
              </button>
              <button
                className="btn primary"
                onClick={() => void guardarCambios()}
                disabled={guardando || !hayCambios || duplicadas.size > 0}
              >
                {guardando ? 'GUARDANDO...' : 'GUARDAR CAMBIOS'}
              </button>
            </>
          )}
        </div>
      </header>

      {msg && <div className={`alerta ${msg.tipo}`}>{msg.texto}</div>}

      {duplicadas.size > 0 && (
        <div className="alerta danger">
          Hay teclas repetidas: {Array.from(duplicadas).map((t) => formatearTecla(t)).join(', ')}.
          Corrija los atajos marcados antes de guardar.
        </div>
      )}

      <div className="hotkeys-nota">
        <i className="bi bi-info-circle"></i>
        <span>
          Las teclas de letras y numeros no se activan mientras la cajera escribe en un
          campo. Las teclas <kbd>F1</kbd> a <kbd>F12</kbd> si funcionan siempre.
        </span>
      </div>

      {cargando && borrador.length === 0 && (
        <div className="card"><div className="empty">Cargando atajos...</div></div>
      )}

      {grupos.map(([grupo, items]) => (
        <div className="card" key={grupo}>
          <div className="card-header">
            <h2>{grupo.toUpperCase()}</h2>
            <span className="hotkeys-count">{items.length} atajos</span>
          </div>
          <div className="table-wrap">
            <table className="table compact">
              <thead>
                <tr>
                  <th>ACCION</th>
                  <th>DESCRIPCION</th>
                  <th>TECLA</th>
                  <th className="center-col">ACTIVO</th>
                </tr>
              </thead>
              <tbody>
                {items.map((h) => (
                  <tr key={h.accion}>
                    <td className="hotkey-accion">{h.accion}</td>
                    <td>{h.descripcion}</td>
                    <td>
                      <input
                        className={`hotkey-key-input ${
                          capturando === h.accion ? 'capturando' : ''
                        } ${h.activo && duplicadas.has(h.tecla) ? 'duplicada' : ''}`}
                        readOnly
                        value={
                          capturando === h.accion
                            ? 'Presione tecla...'
                            : formatearTecla(h.tecla)
                        }
                        onFocus={() => setCapturando(h.accion)}
                        onBlur={() => setCapturando(null)}
                        onKeyDown={(e) => capturar(h.accion, e)}
                        disabled={!puedeEditar}
                        title={
                          puedeEditar
                            ? 'Haga clic y presione la nueva tecla'
                            : 'Solo administradores y supervisores pueden editar'
                        }
                      />
                      {h.activo && duplicadas.has(h.tecla) && (
                        <div className="hotkey-error">Tecla repetida</div>
                      )}
                    </td>
                    <td className="center-col">
                      <input
                        type="checkbox"
                        checked={Boolean(h.activo)}
                        onChange={(e) => cambiar(h.accion, { activo: e.target.checked ? 1 : 0 })}
                        disabled={!puedeEditar}
                        title="Activar o desactivar este atajo"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      <div className="card">
        <div className="card-header">
          <h2>TECLAS FIJAS DEL POS</h2>
          <span className="hotkeys-count">No configurables</span>
        </div>
        <div className="hotkeys-fijas">
          <div className="hotkey-fija">
            <kbd>Enter</kbd>
            <span>Aceptar / imprimir en el aviso de factura</span>
          </div>
          <div className="hotkey-fija">
            <kbd>Esc</kbd>
            <span>Cerrar la ventana o salir sin imprimir</span>
          </div>
        </div>
      </div>

      {usuario?.rol === 'cajero' && (
        <div className="hotkeys-nota">
          <i className="bi bi-lock"></i>
          <span>
            Puedes consultar los atajos, pero solo un administrador o supervisor puede
            cambiarlos.
          </span>
        </div>
      )}
    </div>
  );
}
