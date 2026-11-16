import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api, Producto } from '../api';
import { colores, formatoUsd, formatoVes } from '../theme';

interface Linea {
  producto: Producto;
  cantidad: number;
}

type Metodo = 'efectivo' | 'tarjeta' | 'pago_movil';

export default function PosScreen({ tasa, preciosIncluyenIva = true }: { tasa: number; preciosIncluyenIva?: boolean }) {
  const [productos, setProductos] = useState<Producto[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [cargando, setCargando] = useState(true);
  const [cobrando, setCobrando] = useState(false);
  const [modalPago, setModalPago] = useState(false);
  const [metodo, setMetodo] = useState<Metodo>('efectivo');
  const [recibidoVes, setRecibidoVes] = useState('');

  async function cargar() {
    setCargando(true);
    try {
      const datos = await api.productos();
      setProductos(datos);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return productos;
    return productos.filter(
      (p) => p.descripcion.toLowerCase().includes(q) || (p.codigo || '').toLowerCase().includes(q)
    );
  }, [busqueda, productos]);

  const totalUsd = useMemo(
    () =>
      lineas.reduce((s, l) => {
        const bruto = l.producto.precio_venta_usd * l.cantidad;
        const factor = preciosIncluyenIva ? 1 : 1 + (l.producto.iva_pct || 0) / 100;
        return s + bruto * factor;
      }, 0),
    [lineas, preciosIncluyenIva]
  );
  const totalVes = totalUsd * tasa;
  const recibido = Number(recibidoVes.replace(',', '.')) || 0;
  const cambio = Math.max(0, recibido - totalVes);

  function agregar(p: Producto) {
    setLineas((prev) => {
      const existe = prev.find((l) => l.producto.id === p.id);
      if (existe) {
        return prev.map((l) =>
          l.producto.id === p.id ? { ...l, cantidad: l.cantidad + 1 } : l
        );
      }
      return [...prev, { producto: p, cantidad: 1 }];
    });
  }

  function cambiarCantidad(id: number, delta: number) {
    setLineas((prev) =>
      prev
        .map((l) => (l.producto.id === id ? { ...l, cantidad: l.cantidad + delta } : l))
        .filter((l) => l.cantidad > 0)
    );
  }

  async function cobrar() {
    if (lineas.length === 0) return;
    if (metodo === 'efectivo' && recibido + 0.5 < totalVes) {
      Alert.alert('Pago insuficiente', `El cliente entrego ${formatoVes(recibido)} y el total es ${formatoVes(totalVes)}`);
      return;
    }
    setCobrando(true);
    try {
      const pagos =
        metodo === 'efectivo'
          ? [{ metodo, monto_ves: totalVes, recibido_ves: recibido || totalVes }]
          : [{ metodo, monto_ves: totalVes }];

      const resultado = await api.crearVenta({
        productos: lineas.map((l) => ({ producto_id: l.producto.id, cantidad: l.cantidad })),
        pagos,
        idempotency_key: `movil-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      });

      setModalPago(false);
      setLineas([]);
      setRecibidoVes('');
      Alert.alert(
        'Venta registrada',
        `${resultado.venta.numero}\nTotal: ${formatoUsd(resultado.venta.total_usd)} / ${formatoVes(resultado.venta.total_ves)}`
      );
      cargar();
    } catch (e: any) {
      Alert.alert('No se pudo registrar la venta', e.message);
    } finally {
      setCobrando(false);
    }
  }

  return (
    <View style={estilos.contenedor}>
      <View style={estilos.columnaProductos}>
        <TextInput
          style={estilos.buscador}
          value={busqueda}
          onChangeText={setBusqueda}
          placeholder="Buscar por codigo o nombre..."
          placeholderTextColor={colores.textoSub}
        />
        {cargando ? (
          <ActivityIndicator color={colores.acento} style={{ marginTop: 30 }} />
        ) : (
          <FlatList
            data={filtrados}
            keyExtractor={(p) => String(p.id)}
            numColumns={3}
            columnWrapperStyle={{ gap: 8 }}
            contentContainerStyle={{ gap: 8, paddingBottom: 16 }}
            renderItem={({ item }) => (
              <TouchableOpacity style={estilos.producto} onPress={() => agregar(item)}>
                <Text style={estilos.productoNombre} numberOfLines={2}>{item.descripcion}</Text>
                <Text style={estilos.productoPrecio}>{formatoUsd(item.precio_venta_usd)}</Text>
                <Text style={estilos.productoStock}>
                  {item.tipo_venta === 'peso' ? 'kg' : 'und'} · {item.stock_actual}
                </Text>
              </TouchableOpacity>
            )}
            ListEmptyComponent={<Text style={estilos.vacio}>Sin productos</Text>}
          />
        )}
      </View>

      <View style={estilos.columnaCarrito}>
        <Text style={estilos.tituloCarrito}>TICKET</Text>
        <ScrollView style={{ flex: 1 }}>
          {lineas.map((l) => (
            <View key={l.producto.id} style={estilos.linea}>
              <View style={{ flex: 1 }}>
                <Text style={estilos.lineaNombre} numberOfLines={1}>{l.producto.descripcion}</Text>
                <Text style={estilos.lineaPrecio}>
                  {l.cantidad} x {formatoUsd(l.producto.precio_venta_usd)}
                </Text>
              </View>
              <View style={estilos.contador}>
                <TouchableOpacity style={estilos.botonContador} onPress={() => cambiarCantidad(l.producto.id, -1)}>
                  <Text style={estilos.botonContadorTexto}>-</Text>
                </TouchableOpacity>
                <Text style={estilos.cantidad}>{l.cantidad}</Text>
                <TouchableOpacity style={estilos.botonContador} onPress={() => cambiarCantidad(l.producto.id, 1)}>
                  <Text style={estilos.botonContadorTexto}>+</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
          {lineas.length === 0 && <Text style={estilos.vacio}>Toque un producto para agregarlo</Text>}
        </ScrollView>

        <View style={estilos.totales}>
          <Text style={estilos.totalUsd}>{formatoUsd(totalUsd)}</Text>
          <Text style={estilos.totalVes}>{formatoVes(totalVes)}</Text>
          <Text style={estilos.tasa}>Tasa: {tasa.toFixed(2)} Bs/USD</Text>
        </View>

        <TouchableOpacity
          style={[estilos.cobrar, lineas.length === 0 && { opacity: 0.4 }]}
          disabled={lineas.length === 0}
          onPress={() => {
            setRecibidoVes(totalVes.toFixed(2));
            setModalPago(true);
          }}
        >
          <Text style={estilos.cobrarTexto}>COBRAR</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={modalPago} transparent animationType="slide" onRequestClose={() => setModalPago(false)}>
        <View style={estilos.modalFondo}>
          <View style={estilos.modal}>
            <Text style={estilos.modalTitulo}>COBRAR {formatoVes(totalVes)}</Text>
            <Text style={estilos.modalSub}>{formatoUsd(totalUsd)}</Text>

            <View style={estilos.metodos}>
              {(['efectivo', 'tarjeta', 'pago_movil'] as Metodo[]).map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[estilos.metodo, metodo === m && estilos.metodoActivo]}
                  onPress={() => setMetodo(m)}
                >
                  <Text style={[estilos.metodoTexto, metodo === m && { color: '#1f1300' }]}>
                    {m === 'pago_movil' ? 'PAGO MOVIL' : m.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {metodo === 'efectivo' && (
              <>
                <Text style={estilos.etiqueta}>MONTO RECIBIDO (Bs)</Text>
                <TextInput
                  style={estilos.input}
                  keyboardType="decimal-pad"
                  value={recibidoVes}
                  onChangeText={setRecibidoVes}
                />
                <View style={estilos.cambio}>
                  <Text style={estilos.cambioLabel}>CAMBIO</Text>
                  <Text style={estilos.cambioValor}>{formatoVes(cambio)}</Text>
                </View>
              </>
            )}

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <TouchableOpacity style={[estilos.modalBoton, { flex: 1 }]} onPress={() => setModalPago(false)}>
                <Text style={estilos.modalBotonTexto}>CANCELAR</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[estilos.modalBoton, estilos.modalBotonPrimario, { flex: 1 }]}
                onPress={cobrar}
                disabled={cobrando}
              >
                {cobrando ? (
                  <ActivityIndicator color="#1f1300" />
                ) : (
                  <Text style={[estilos.modalBotonTexto, { color: '#1f1300' }]}>CONFIRMAR</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const estilos = StyleSheet.create({
  contenedor: { flex: 1, flexDirection: 'row', backgroundColor: colores.fondo, padding: 12, gap: 12 },
  columnaProductos: { flex: 1.7 },
  columnaCarrito: {
    flex: 1,
    backgroundColor: colores.panel,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 14,
  },
  buscador: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: '#0f141b',
    color: colores.texto,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  producto: {
    flex: 1 / 3,
    minHeight: 96,
    borderRadius: 12,
    backgroundColor: colores.panelAlt,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 10,
    justifyContent: 'space-between',
  },
  productoNombre: { color: colores.texto, fontWeight: '600' },
  productoPrecio: { color: colores.acentoSuave, fontWeight: '800', marginTop: 4 },
  productoStock: { color: colores.textoSub, fontSize: 11 },
  vacio: { color: colores.textoSub, textAlign: 'center', padding: 30 },
  tituloCarrito: { color: colores.textoSub, letterSpacing: 1.6, fontSize: 12, marginBottom: 8 },
  linea: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
    gap: 8,
  },
  lineaNombre: { color: colores.texto, fontWeight: '600' },
  lineaPrecio: { color: colores.textoSub, fontSize: 12 },
  contador: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  botonContador: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colores.borde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonContadorTexto: { color: colores.texto, fontSize: 18, fontWeight: '700' },
  cantidad: { color: colores.texto, minWidth: 20, textAlign: 'center' },
  totales: { borderTopWidth: 1, borderTopColor: colores.borde, paddingTop: 10, marginTop: 8 },
  totalUsd: { color: colores.texto, fontSize: 26, fontWeight: '800' },
  totalVes: { color: colores.acentoSuave, fontSize: 16, fontWeight: '700' },
  tasa: { color: colores.textoSub, fontSize: 11, marginTop: 2 },
  cobrar: {
    height: 54,
    borderRadius: 12,
    backgroundColor: colores.acento,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  cobrarTexto: { color: '#1f1300', fontWeight: '800', fontSize: 16, letterSpacing: 1 },
  modalFondo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modal: {
    backgroundColor: colores.panelAlt,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 22,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  modalTitulo: { color: colores.texto, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  modalSub: { color: colores.acentoSuave, textAlign: 'center', marginBottom: 14 },
  metodos: { flexDirection: 'row', gap: 8, marginTop: 8 },
  metodo: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colores.borde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metodoActivo: { backgroundColor: colores.acento, borderColor: colores.acento },
  metodoTexto: { color: colores.texto, fontWeight: '700', fontSize: 11 },
  etiqueta: { color: colores.textoSub, fontSize: 11, letterSpacing: 1.2, marginTop: 16, marginBottom: 6 },
  input: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: '#0f141b',
    color: colores.texto,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  cambio: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
  cambioLabel: { color: colores.textoSub, letterSpacing: 1.2 },
  cambioValor: { color: colores.ok, fontWeight: '800', fontSize: 18 },
  modalBoton: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colores.borde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBotonPrimario: { backgroundColor: colores.acento, borderColor: colores.acento },
  modalBotonTexto: { color: colores.texto, fontWeight: '700' },
});
