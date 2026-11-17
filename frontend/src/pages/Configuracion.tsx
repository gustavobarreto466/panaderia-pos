import { useEffect, useState } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useMoneda } from '../context/MonedaContext';
import { Badge, Modal } from '../components/Modal';

type Menu = 'negocio' | 'categorias' | 'usuarios' | 'impresoras' | 'seguridad' | 'respaldos';

interface CategoriaAdmin {
  id: number;
  nombre: string;
  descripcion: string | null;
  controla_stock: number;
  activo: number;
  productos?: number;
}

interface UsuarioAdmin {
  id: number;
  usuario: string;
  nombre: string;
  rol: 'admin' | 'supervisor' | 'cajero';
  activo: number;
  tiene_pin: number;
  ultimo_acceso: string | null;
}

interface Impresora {
  id: number;
  nombre: string;
  tipo: 'escpos' | 'navegador';
  direccion_ip: string | null;
  puerto: number;
  ancho: '58' | '80';
  copias: number;
  activa: number;
}

interface Respaldo {
  nombre: string;
  tamano: number;
  creado_en: string;
}

interface EstadoRespaldos {
  carpeta: string;
  retencion: number;
  automatico: boolean;
  hora: string;
  dias: number;
  proximo: string | null;
  ultimo: Respaldo | null;
  horas_sin_respaldo: number | null;
  respaldos: Respaldo[];
}

function tamanoLegible(bytes: number): string {
  if (!Number.isFinite(bytes)) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fechaLegible(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('es-VE');
}

function horaLegible(hora: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hora || '').trim());
  if (!m) return hora;
  const h = Number(m[1]);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m[2]} ${h < 12 ? 'a.m.' : 'p.m.'}`;
}

function tiempoDesde(horas: number | null): string {
  if (horas === null) return 'SIN DATO';
  if (horas < 1) return 'ULTIMO HACE MENOS DE 1 H';
  if (horas < 48) return `ULTIMO HACE ${Math.round(horas)} H`;
  return `ULTIMO HACE ${Math.round(horas / 24)} DIAS`;
}

function alertaRespaldo(estado: EstadoRespaldos | null): 'ok' | 'warn' | 'danger' {
  if (!estado?.ultimo) return 'danger';
  const horas = estado.horas_sin_respaldo ?? 999;
  if (horas <= 72) return 'ok';
  if (horas <= 120) return 'warn';
  return 'danger';
}

const USUARIO_VACIO = {
  usuario: '',
  nombre: '',
  password: '',
  rol: 'cajero' as UsuarioAdmin['rol'],
  pin_anulacion: '',
  activo: 1,
};

const IMPRESORA_VACIA = {
  nombre: '',
  tipo: 'navegador' as Impresora['tipo'],
  direccion_ip: '',
  puerto: 9100,
  ancho: '58' as Impresora['ancho'],
  copias: 1,
  activa: 1,
};

export default function Configuracion() {
  const { usuario } = useAuth();
  const { refrescar } = useMoneda();
  const [config, setConfig] = useState<Record<string, string>>({});
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([]);
  const [categorias, setCategorias] = useState<CategoriaAdmin[]>([]);
  const [impresoras, setImpresoras] = useState<Impresora[]>([]);
  const [menu, setMenu] = useState<Menu>('negocio');
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'danger'; texto: string } | null>(null);

  const [pinActual, setPinActual] = useState('');
  const [pinNuevo, setPinNuevo] = useState('');
  const [passActual, setPassActual] = useState('');
  const [passNuevo, setPassNuevo] = useState('');

  const [modalUsuario, setModalUsuario] = useState(false);
  const [editandoUsuario, setEditandoUsuario] = useState<UsuarioAdmin | null>(null);
  const [formUsuario, setFormUsuario] = useState({ ...USUARIO_VACIO });
  const [formImpresora, setFormImpresora] = useState({ ...IMPRESORA_VACIA });
  const [editandoImpresora, setEditandoImpresora] = useState<Impresora | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [respaldos, setRespaldos] = useState<EstadoRespaldos | null>(null);
  const [creandoRespaldo, setCreandoRespaldo] = useState(false);
  const [descargando, setDescargando] = useState<string | null>(null);

  function aviso(texto: string, tipo: 'ok' | 'danger' = 'ok') {
    setMsg({ tipo, texto });
    setTimeout(() => setMsg(null), 3500);
  }

  function errorDe(e: any, porDefecto: string) {
    return e?.response?.data?.error?.mensaje || porDefecto;
  }

  async function cargarTodo() {
    api.get('/moneda/config').then((r) => setConfig(r.data?.data || {}));
    api.get('/usuarios').then((r) => setUsuarios(r.data?.data || []));
    api.get('/catalogos/categorias').then((r) => setCategorias(r.data?.data || []));
    api.get('/ventas/impresoras/lista').then((r) => setImpresoras(r.data?.data || []));
  }

  useEffect(() => {
    cargarTodo();
  }, []);

  useEffect(() => {
    if (menu === 'respaldos') cargarRespaldos();
  }, [menu]);

  async function guardarConfig(clave: string, valor: string) {
    const anterior = config[clave];
    setConfig((prev) => ({ ...prev, [clave]: valor }));
    try {
      await api.put('/moneda/config', { clave, valor });
      aviso(`Guardado: ${clave}`);
      if (clave === 'PRECIOS_INCLUYEN_IVA' || clave === 'TICKET_ANCHO') await refrescar();
    } catch (e: any) {
      setConfig((prev) => ({ ...prev, [clave]: anterior }));
      aviso(errorDe(e, 'No se pudo guardar el parametro'), 'danger');
    }
  }

  async function cambiarControlStock(c: CategoriaAdmin, valor: boolean) {
    const anterior = c.controla_stock;
    setCategorias((prev) =>
      prev.map((x) => (x.id === c.id ? { ...x, controla_stock: valor ? 1 : 0 } : x))
    );
    try {
      await api.put(`/catalogos/categorias/${c.id}`, { controla_stock: valor ? 1 : 0 });
      aviso(`${c.nombre}: ${valor ? 'controla inventario' : 'sin control de inventario'}`);
    } catch (e: any) {
      setCategorias((prev) =>
        prev.map((x) => (x.id === c.id ? { ...x, controla_stock: anterior } : x))
      );
      aviso(errorDe(e, 'No se pudo actualizar la categoria'), 'danger');
    }
  }

  async function guardarPin() {
    try {
      await api.post('/auth/pin', { pin_actual: pinActual || undefined, pin_nuevo: pinNuevo });
      aviso('PIN de anulacion actualizado');
      setPinActual('');
      setPinNuevo('');
    } catch (e: any) {
      aviso(errorDe(e, 'Error al cambiar el PIN'), 'danger');
    }
  }

  async function cambiarPassword() {
    try {
      await api.post('/auth/cambiar-password', { password_actual: passActual, password_nuevo: passNuevo });
      aviso('Contrasena actualizada');
      setPassActual('');
      setPassNuevo('');
    } catch (e: any) {
      aviso(errorDe(e, 'Error al cambiar la contrasena'), 'danger');
    }
  }

  /* ---------------- Usuarios ---------------- */

  function abrirNuevoUsuario() {
    setEditandoUsuario(null);
    setFormUsuario({ ...USUARIO_VACIO });
    setModalUsuario(true);
  }

  function abrirEditarUsuario(u: UsuarioAdmin) {
    setEditandoUsuario(u);
    setFormUsuario({
      usuario: u.usuario,
      nombre: u.nombre,
      password: '',
      rol: u.rol,
      pin_anulacion: '',
      activo: u.activo,
    });
    setModalUsuario(true);
  }

  async function guardarUsuario() {
    setGuardando(true);
    try {
      if (editandoUsuario) {
        await api.put(`/usuarios/${editandoUsuario.id}`, {
          nombre: formUsuario.nombre,
          rol: formUsuario.rol,
          activo: formUsuario.activo,
          password: formUsuario.password || undefined,
          pin_anulacion: formUsuario.pin_anulacion || undefined,
        });
        aviso('Usuario actualizado');
      } else {
        await api.post('/usuarios', {
          usuario: formUsuario.usuario,
          nombre: formUsuario.nombre,
          password: formUsuario.password,
          rol: formUsuario.rol,
          pin_anulacion: formUsuario.pin_anulacion || undefined,
          activo: formUsuario.activo,
        });
        aviso('Usuario creado');
      }
      setModalUsuario(false);
      await cargarTodo();
    } catch (e: any) {
      aviso(errorDe(e, 'No se pudo guardar el usuario'), 'danger');
    } finally {
      setGuardando(false);
    }
  }

  async function desactivarUsuario(u: UsuarioAdmin) {
    if (!confirm(`Desactivar al usuario "${u.usuario}"? No podra iniciar sesion.`)) return;
    try {
      await api.delete(`/usuarios/${u.id}`);
      aviso('Usuario desactivado');
      await cargarTodo();
    } catch (e: any) {
      aviso(errorDe(e, 'No se pudo desactivar el usuario'), 'danger');
    }
  }

  /* ---------------- Impresoras ---------------- */

  function abrirNuevaImpresora() {
    setEditandoImpresora(null);
    setFormImpresora({ ...IMPRESORA_VACIA });
  }

  function editarImpresora(i: Impresora) {
    setEditandoImpresora(i);
    setFormImpresora({
      nombre: i.nombre,
      tipo: i.tipo,
      direccion_ip: i.direccion_ip || '',
      puerto: i.puerto,
      ancho: i.ancho,
      copias: i.copias,
      activa: i.activa,
    });
  }

  async function guardarImpresora() {
    if (!formImpresora.nombre.trim()) return aviso('Indique un nombre para la impresora', 'danger');
    if (formImpresora.tipo === 'escpos' && !formImpresora.direccion_ip.trim()) {
      return aviso('Indique la IP de la impresora de red', 'danger');
    }
    setGuardando(true);
    try {
      const cuerpo = {
        ...formImpresora,
        direccion_ip: formImpresora.direccion_ip.trim() || null,
      };
      if (editandoImpresora) {
        await api.put(`/ventas/impresoras/${editandoImpresora.id}`, cuerpo);
        aviso('Impresora actualizada');
      } else {
        await api.post('/ventas/impresoras', cuerpo);
        aviso('Impresora agregada');
      }
      setFormImpresora({ ...IMPRESORA_VACIA });
      setEditandoImpresora(null);
      await cargarTodo();
    } catch (e: any) {
      aviso(errorDe(e, 'No se pudo guardar la impresora'), 'danger');
    } finally {
      setGuardando(false);
    }
  }

  async function probarImpresora() {
    if (!formImpresora.direccion_ip.trim()) return aviso('Indique la IP de la impresora', 'danger');
    try {
      const r = await api.post('/ventas/impresoras/probar', {
        direccion_ip: formImpresora.direccion_ip.trim(),
        puerto: formImpresora.puerto,
      });
      aviso(r.data?.data?.mensaje || 'Prueba enviada a la impresora');
    } catch (e: any) {
      aviso(errorDe(e, 'No se pudo conectar con la impresora'), 'danger');
    }
  }

  async function eliminarImpresora(i: Impresora) {
    if (!confirm(`Eliminar la impresora "${i.nombre}"?`)) return;
    try {
      await api.delete(`/ventas/impresoras/${i.id}`);
      aviso('Impresora eliminada');
      await cargarTodo();
    } catch (e: any) {
      aviso(errorDe(e, 'No se pudo eliminar la impresora'), 'danger');
    }
  }

  /* ---------------- Respaldos ---------------- */

  async function cargarRespaldos() {
    try {
      const r = await api.get('/respaldos', { timeout: 30000 });
      setRespaldos(r.data?.data || null);
    } catch (e: any) {
      aviso(errorDe(e, 'No se pudo obtener la lista de respaldos'), 'danger');
    }
  }

  async function respaldarAhora() {
    setCreandoRespaldo(true);
    try {
      const r = await api.post('/respaldos', {}, { timeout: 120000 });
      aviso(`Respaldo creado: ${r.data?.data?.nombre ?? 'listo'}`);
      await cargarRespaldos();
    } catch (e: any) {
      aviso(errorDe(e, 'No se pudo crear el respaldo'), 'danger');
    } finally {
      setCreandoRespaldo(false);
    }
  }

  async function descargarRespaldo(r: Respaldo) {
    setDescargando(r.nombre);
    try {
      const resp = await api.get(`/respaldos/${encodeURIComponent(r.nombre)}`, {
        responseType: 'blob',
        timeout: 120000,
      });
      const url = URL.createObjectURL(resp.data as Blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = r.nombre;
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      URL.revokeObjectURL(url);
      aviso(`Descargado: ${r.nombre}`);
    } catch (e: any) {
      aviso(errorDe(e, 'No se pudo descargar el respaldo'), 'danger');
    } finally {
      setDescargando(null);
    }
  }

  const campo = (clave: string, label: string, tipo = 'text', ayuda?: string) => (
    <label className="field">
      <span>{label}</span>
      <input
        type={tipo}
        value={config[clave] ?? ''}
        onChange={(e) => setConfig({ ...config, [clave]: e.target.value })}
        onBlur={(e) => guardarConfig(clave, e.target.value)}
      />
      {ayuda && <span className="hint">{ayuda}</span>}
    </label>
  );

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Configuracion</h1>
          <p>Parametros del negocio, usuarios, impresoras, seguridad y respaldos</p>
        </div>
        {msg && <Badge tipo={msg.tipo}>{msg.texto}</Badge>}
      </header>

      <div className="toolbar">
        {(
          [
            ['negocio', 'NEGOCIO Y TICKET'],
            ['categorias', 'CATEGORIAS'],
            ['usuarios', 'USUARIOS'],
            ['impresoras', 'IMPRESORAS'],
            ['seguridad', 'SEGURIDAD'],
            ['respaldos', 'RESPALDOS'],
          ] as [Menu, string][]
        ).map(([k, label]) => (
          <button key={k} className={`btn ${menu === k ? 'primary' : ''}`} onClick={() => setMenu(k)}>
            {label}
          </button>
        ))}
      </div>

      {menu === 'negocio' && (
        <div className="card" style={{ padding: 24 }}>
          <h2 style={{ marginTop: 0 }}>Datos del negocio (aparecen en el ticket)</h2>
          <div className="form-grid">
            {campo('NEGOCIO_NOMBRE', 'Nombre del negocio')}
            {campo('NEGOCIO_RIF', 'RIF')}
            {campo('NEGOCIO_DIRECCION', 'Direccion')}
            {campo('NEGOCIO_TELEFONO', 'Telefono')}
            {campo('TICKET_PIE', 'Mensaje al pie del ticket')}
            <label className="field">
              <span>Ancho de impresora</span>
              <select value={config['TICKET_ANCHO'] ?? '58'} onChange={(e) => guardarConfig('TICKET_ANCHO', e.target.value)}>
                <option value="58">58 mm (recomendado)</option>
                <option value="80">80 mm</option>
              </select>
            </label>
            <label className="field">
              <span>Mostrar IVA en el ticket</span>
              <select value={config['TICKET_MOSTRAR_IVA'] ?? '1'} onChange={(e) => guardarConfig('TICKET_MOSTRAR_IVA', e.target.value)}>
                <option value="1">Si</option>
                <option value="0">No</option>
              </select>
            </label>
            <label className="field">
              <span>Los precios incluyen IVA</span>
              <select value={config['PRECIOS_INCLUYEN_IVA'] ?? '1'} onChange={(e) => guardarConfig('PRECIOS_INCLUYEN_IVA', e.target.value)}>
                <option value="1">Si (precio final al publico)</option>
                <option value="0">No (el IVA se suma al cobrar)</option>
              </select>
              <span className="hint">
                Si cambia esta opcion, el total a cobrar cambia de inmediato. En las cajas abiertas recargue
                con Ctrl+F5 antes de vender.
              </span>
            </label>
          </div>
        </div>
      )}

      {menu === 'categorias' && (
        <div className="card">
          <div className="card-header">
            <h2>CONTROL DE INVENTARIO POR CATEGORIA</h2>
          </div>
          <div style={{ padding: '16px 22px', color: 'var(--text-sub)' }}>
            Si una categoria <strong>no controla inventario</strong>, sus productos se pueden vender aunque
            no haya existencias, no descuentan stock y no generan alertas ni valorizacion. Ejemplo: <strong>Panes</strong>,
            cuyo precio depende del costo de los materiales.
          </div>
          <div className="table-wrap">
            <table className="table compact">
              <thead>
                <tr>
                  <th>CATEGORIA</th>
                  <th>DESCRIPCION</th>
                  <th className="center-col">PRODUCTOS</th>
                  <th className="center-col">CONTROLA INVENTARIO</th>
                  <th>ESTADO</th>
                </tr>
              </thead>
              <tbody>
                {categorias.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.nombre}</strong></td>
                    <td>{c.descripcion || '-'}</td>
                    <td className="center-col">{c.productos ?? 0}</td>
                    <td className="center-col">
                      <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          style={{ width: 18, height: 18 }}
                          checked={c.controla_stock === 1}
                          onChange={(e) => void cambiarControlStock(c, e.target.checked)}
                        />
                        <span>{c.controla_stock === 1 ? 'Si' : 'No'}</span>
                      </label>
                    </td>
                    <td>
                      <Badge tipo={c.activo ? 'ok' : 'danger'}>{c.activo ? 'ACTIVA' : 'INACTIVA'}</Badge>
                    </td>
                  </tr>
                ))}
                {categorias.length === 0 && (
                  <tr><td colSpan={5} className="empty">Sin categorias registradas</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div style={{ padding: '14px 22px', color: 'var(--text-sub)' }}>
            El cambio se aplica de inmediato en todas las cajas. Las existencias que ya esten guardadas no se borran:
            si vuelve a marcar la casilla, el sistema las retoma.
          </div>
        </div>
      )}

      {menu === 'usuarios' && (
        <div className="card">
          <div className="card-header">
            <h2>USUARIOS DEL SISTEMA</h2>
            <button className="btn primary small" onClick={abrirNuevoUsuario}>NUEVO USUARIO</button>
          </div>
          <div className="table-wrap">
            <table className="table compact">
              <thead>
                <tr>
                  <th>USUARIO</th>
                  <th>NOMBRE</th>
                  <th>ROL</th>
                  <th>PIN ANULACION</th>
                  <th>ULTIMO ACCESO</th>
                  <th>ESTADO</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {usuarios.map((u) => (
                  <tr key={u.id}>
                    <td>{u.usuario}</td>
                    <td>{u.nombre}</td>
                    <td>{u.rol.toUpperCase()}</td>
                    <td>{u.tiene_pin ? 'Configurado' : 'Sin PIN'}</td>
                    <td>{u.ultimo_acceso?.slice(0, 16).replace('T', ' ') || '-'}</td>
                    <td>
                      <Badge tipo={u.activo ? 'ok' : 'danger'}>{u.activo ? 'ACTIVO' : 'INACTIVO'}</Badge>
                    </td>
                    <td>
                      <div className="acciones">
                        <button className="btn small" onClick={() => abrirEditarUsuario(u)}>EDITAR</button>
                        {u.activo === 1 && u.id !== usuario?.id && (
                          <button className="btn small danger" onClick={() => desactivarUsuario(u)}>DESACTIVAR</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {usuarios.length === 0 && (
                  <tr><td colSpan={7} className="empty">Sin usuarios registrados</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div style={{ padding: '14px 22px', color: 'var(--text-sub)' }}>
            Roles: <strong>admin</strong> (todo, incluido dashboard y reportes), <strong>supervisor</strong>{' '}
            (catalogo e inventario) y <strong>cajero</strong> (solo punto de venta y caja).
          </div>
        </div>
      )}

      {menu === 'impresoras' && (
        <div className="grid two">
          <div className="card" style={{ padding: 24 }}>
            <h2 style={{ marginTop: 0 }}>{editandoImpresora ? 'Editar impresora' : 'Agregar impresora'}</h2>
            <p style={{ color: 'var(--text-sub)' }}>
              <strong>Navegador</strong>: imprime el ticket HTML (58 u 80 mm) desde Windows.
              <br />
              <strong>Red (ESC/POS)</strong>: el servidor envia los bytes por TCP al puerto 9100.
            </p>
            <div className="form-grid">
              <label className="field">
                <span>Nombre</span>
                <input
                  value={formImpresora.nombre}
                  onChange={(e) => setFormImpresora({ ...formImpresora, nombre: e.target.value })}
                  placeholder="Caja 1"
                />
              </label>
              <label className="field">
                <span>Tipo</span>
                <select
                  value={formImpresora.tipo}
                  onChange={(e) => setFormImpresora({ ...formImpresora, tipo: e.target.value as Impresora['tipo'] })}
                >
                  <option value="navegador">Navegador (Windows)</option>
                  <option value="escpos">Red ESC/POS</option>
                </select>
              </label>
              <label className="field">
                <span>IP de la impresora</span>
                <input
                  value={formImpresora.direccion_ip}
                  onChange={(e) => setFormImpresora({ ...formImpresora, direccion_ip: e.target.value })}
                  placeholder="192.168.1.50"
                  disabled={formImpresora.tipo === 'navegador'}
                />
              </label>
              <label className="field">
                <span>Puerto</span>
                <input
                  type="number"
                  value={formImpresora.puerto}
                  onChange={(e) => setFormImpresora({ ...formImpresora, puerto: Number(e.target.value) })}
                  disabled={formImpresora.tipo === 'navegador'}
                />
              </label>
              <label className="field">
                <span>Ancho</span>
                <select
                  value={formImpresora.ancho}
                  onChange={(e) => setFormImpresora({ ...formImpresora, ancho: e.target.value as Impresora['ancho'] })}
                >
                  <option value="58">58 mm</option>
                  <option value="80">80 mm</option>
                </select>
              </label>
              <label className="field">
                <span>Copias</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={formImpresora.copias}
                  onChange={(e) => setFormImpresora({ ...formImpresora, copias: Number(e.target.value) })}
                />
              </label>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
              <button className="btn primary" onClick={guardarImpresora} disabled={guardando}>
                {editandoImpresora ? 'GUARDAR CAMBIOS' : 'AGREGAR'}
              </button>
              {formImpresora.tipo === 'escpos' && (
                <button className="btn" onClick={probarImpresora}>PROBAR IMPRESORA</button>
              )}
              {editandoImpresora && (
                <button
                  className="btn"
                  onClick={() => {
                    setEditandoImpresora(null);
                    setFormImpresora({ ...IMPRESORA_VACIA });
                  }}
                >
                  CANCELAR
                </button>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h2>IMPRESORAS CONFIGURADAS</h2></div>
            <table className="table compact">
              <thead><tr><th>NOMBRE</th><th>IP</th><th>PUERTO</th><th>ANCHO</th><th>ACTIVA</th><th></th></tr></thead>
              <tbody>
                {impresoras.map((i) => (
                  <tr key={i.id}>
                    <td>{i.nombre}</td>
                    <td>{i.direccion_ip || 'Navegador'}</td>
                    <td>{i.direccion_ip ? i.puerto : '-'}</td>
                    <td>{i.ancho} mm</td>
                    <td>{i.activa ? 'Si' : 'No'}</td>
                    <td>
                      <div className="acciones">
                        <button className="btn small" onClick={() => editarImpresora(i)}>EDITAR</button>
                        <button className="btn small danger" onClick={() => eliminarImpresora(i)}>ELIMINAR</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {impresoras.length === 0 && (
                  <tr><td colSpan={6} className="empty">Sin impresoras registradas</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {menu === 'respaldos' && (
        <div className="grid two">
          <div className="card" style={{ padding: 24 }}>
            <h2 style={{ marginTop: 0 }}>Respaldo de la base de datos</h2>
            <p style={{ color: 'var(--text-sub)' }}>
              Copia completa y consistente de la base (productos, ventas, clientes, usuarios y
              configuracion). Se puede crear con el sistema vendiendo: no detiene las cajas.
            </p>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
              <button className="btn primary" onClick={respaldarAhora} disabled={creandoRespaldo}>
                {creandoRespaldo ? 'RESPALDANDO...' : 'RESPALDAR AHORA'}
              </button>
              <button className="btn" onClick={cargarRespaldos}>ACTUALIZAR LISTA</button>
            </div>

            {respaldos && (
              <div className="form-grid" style={{ marginTop: 20 }}>
                <label className="field full">
                  <span>Carpeta de respaldos en el servidor</span>
                  <input value={respaldos.carpeta} readOnly />
                </label>
              </div>
            )}

            {respaldos && (
              <div
                style={{
                  marginTop: 18,
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: respaldos.automatico ? 'var(--success-soft)' : 'var(--danger-soft)',
                  border: `1px solid ${respaldos.automatico ? 'var(--success)' : 'var(--danger)'}`,
                  fontSize: 13,
                  lineHeight: 1.6,
                }}
              >
                {respaldos.automatico ? (
                  <>
                    <strong>RESPALDO AUTOMATICO ACTIVO.</strong> El sistema guarda una copia de
                    seguridad{' '}
                    {respaldos.dias === 1 ? 'todos los dias' : `cada ${respaldos.dias} dias`} a las{' '}
                    {horaLegible(respaldos.hora)}, sin detener las ventas ni pedirle nada al cajero.
                    {respaldos.proximo && (
                      <>
                        {' '}
                        Proximo respaldo: <strong>{fechaLegible(respaldos.proximo)}</strong>.
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <strong>RESPALDO AUTOMATICO DESACTIVADO.</strong> Conviene activarlo o usar
                    "RESPALDAR AHORA" seguido.
                  </>
                )}
              </div>
            )}

            <p className="hint" style={{ marginTop: 16 }}>
              Descargue una copia a un pendrive o a otra PC: un respaldo guardado solo en este
              disco no sirve si el disco falla. La restauracion de un respaldo se hace a mano,
              con el servidor detenido.
            </p>
          </div>

          <div className="card">
            <div className="card-header">
              <h2>RESPALDOS DISPONIBLES</h2>
              {respaldos?.ultimo && (
                <Badge tipo={alertaRespaldo(respaldos)}>
                  {tiempoDesde(respaldos.horas_sin_respaldo)}
                </Badge>
              )}
            </div>
            <div className="table-wrap">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>ARCHIVO</th>
                    <th>FECHA</th>
                    <th>TAMANO</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {respaldos?.respaldos.map((r) => (
                    <tr key={r.nombre}>
                      <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{r.nombre}</td>
                      <td>{fechaLegible(r.creado_en)}</td>
                      <td>{tamanoLegible(r.tamano)}</td>
                      <td>
                        <div className="acciones">
                          <button
                            className="btn small"
                            onClick={() => descargarRespaldo(r)}
                            disabled={descargando === r.nombre}
                          >
                            {descargando === r.nombre ? 'DESCARGANDO...' : 'DESCARGAR'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(!respaldos || respaldos.respaldos.length === 0) && (
                    <tr>
                      <td colSpan={4} className="empty">
                        {respaldos
                          ? 'Todavia no hay respaldos. Use "RESPALDAR AHORA".'
                          : 'Cargando...'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {menu === 'seguridad' && (
        <div className="grid two">
          <div className="card" style={{ padding: 24 }}>
            <h2 style={{ marginTop: 0 }}>PIN de anulacion</h2>
            <p style={{ color: 'var(--text-sub)' }}>Necesario para anular ventas. Solo el administrador lo usa.</p>
            <div className="form-grid">
              <label className="field full">
                <span>PIN actual (si ya existe)</span>
                <input type="password" value={pinActual} onChange={(e) => setPinActual(e.target.value)} />
              </label>
              <label className="field full">
                <span>PIN nuevo (4-12 digitos)</span>
                <input type="password" value={pinNuevo} onChange={(e) => setPinNuevo(e.target.value)} />
              </label>
            </div>
            <button className="btn primary" style={{ marginTop: 16 }} onClick={guardarPin}>GUARDAR PIN</button>
          </div>

          <div className="card" style={{ padding: 24 }}>
            <h2 style={{ marginTop: 0 }}>Cambiar contrasena</h2>
            <p style={{ color: 'var(--text-sub)' }}>Usuario actual: {usuario?.usuario}</p>
            <div className="form-grid">
              <label className="field full">
                <span>Contrasena actual</span>
                <input type="password" value={passActual} onChange={(e) => setPassActual(e.target.value)} />
              </label>
              <label className="field full">
                <span>Contrasena nueva</span>
                <input type="password" value={passNuevo} onChange={(e) => setPassNuevo(e.target.value)} />
              </label>
            </div>
            <button className="btn primary" style={{ marginTop: 16 }} onClick={cambiarPassword}>CAMBIAR CONTRASENA</button>
          </div>
        </div>
      )}

      <Modal
        open={modalUsuario}
        title={editandoUsuario ? `Editar usuario: ${editandoUsuario.usuario}` : 'Nuevo usuario'}
        onClose={() => setModalUsuario(false)}
      >
        <div className="form-grid">
          {!editandoUsuario && (
            <label className="field">
              <span>Usuario (login)</span>
              <input
                value={formUsuario.usuario}
                onChange={(e) => setFormUsuario({ ...formUsuario, usuario: e.target.value })}
                placeholder="cajero3"
              />
            </label>
          )}
          <label className="field">
            <span>Nombre y apellido</span>
            <input
              value={formUsuario.nombre}
              onChange={(e) => setFormUsuario({ ...formUsuario, nombre: e.target.value })}
              placeholder="Maria Perez"
            />
          </label>
          <label className="field">
            <span>Rol</span>
            <select
              value={formUsuario.rol}
              onChange={(e) => setFormUsuario({ ...formUsuario, rol: e.target.value as UsuarioAdmin['rol'] })}
            >
              <option value="cajero">Cajero</option>
              <option value="supervisor">Supervisor</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <label className="field">
            <span>{editandoUsuario ? 'Nueva contrasena (opcional)' : 'Contrasena'}</span>
            <input
              type="password"
              value={formUsuario.password}
              onChange={(e) => setFormUsuario({ ...formUsuario, password: e.target.value })}
            />
          </label>
          <label className="field">
            <span>PIN de anulacion (opcional)</span>
            <input
              type="password"
              value={formUsuario.pin_anulacion}
              onChange={(e) => setFormUsuario({ ...formUsuario, pin_anulacion: e.target.value })}
              placeholder="4 a 12 digitos"
            />
          </label>
          <label className="field">
            <span>Estado</span>
            <select
              value={formUsuario.activo}
              onChange={(e) => setFormUsuario({ ...formUsuario, activo: Number(e.target.value) })}
            >
              <option value={1}>Activo</option>
              <option value={0}>Inactivo</option>
            </select>
          </label>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={() => setModalUsuario(false)}>CANCELAR</button>
          <button className="btn primary" onClick={guardarUsuario} disabled={guardando}>
            {guardando ? 'GUARDANDO...' : 'GUARDAR'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
