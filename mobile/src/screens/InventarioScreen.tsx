import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api } from '../api';
import { colores, formatoUsd } from '../theme';

interface FilaInventario {
  producto_id: number;
  codigo: string | null;
  descripcion: string;
  categoria: string | null;
  marca: string | null;
  proveedor: string | null;
  items_existentes: number;
  stock_minimo: number;
  unidad_medida: string;
  tipo_venta: 'unidad' | 'peso';
  precio_costo_usd: number;
  precio_venta_usd: number;
  valor_venta_usd: number;
  stock_bajo: number;
}

export default function InventarioScreen() {
  const [filas, setFilas] = useState<FilaInventario[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [soloBajo, setSoloBajo] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const datos = await api.inventario(soloBajo);
      setFilas(datos as FilaInventario[]);
    } catch {
      setFilas([]);
    } finally {
      setCargando(false);
    }
  }, [soloBajo]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const filtradas = filas.filter((f) => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return true;
    return (
      f.descripcion.toLowerCase().includes(q) ||
      (f.codigo || '').toLowerCase().includes(q) ||
      (f.marca || '').toLowerCase().includes(q) ||
      (f.proveedor || '').toLowerCase().includes(q)
    );
  });

  const totalValor = filtradas.reduce((s, f) => s + Number(f.valor_venta_usd || 0), 0);

  return (
    <View style={estilos.contenedor}>
      <View style={estilos.barra}>
        <TextInput
          style={estilos.buscador}
          value={busqueda}
          onChangeText={setBusqueda}
          placeholder="Buscar producto, marca o proveedor..."
          placeholderTextColor={colores.textoSub}
        />
        <View style={estilos.toggle}>
          <Switch
            value={soloBajo}
            onValueChange={setSoloBajo}
            trackColor={{ true: colores.acento, false: colores.borde }}
            thumbColor={colores.texto}
          />
          <Text style={estilos.toggleTexto}>Solo stock bajo</Text>
        </View>
        <TouchableOpacity style={estilos.refrescar} onPress={cargar}>
          <Text style={estilos.refrescarTexto}>ACTUALIZAR</Text>
        </TouchableOpacity>
      </View>

      <View style={estilos.resumen}>
        <Text style={estilos.resumenTexto}>{filtradas.length} productos</Text>
        <Text style={estilos.resumenTexto}>Valor a venta: {formatoUsd(totalValor)}</Text>
      </View>

      {cargando ? (
        <ActivityIndicator color={colores.acento} style={{ marginTop: 30 }} />
      ) : (
        <FlatList
          data={filtradas}
          keyExtractor={(f) => String(f.producto_id)}
          refreshControl={<RefreshControl refreshing={cargando} onRefresh={cargar} tintColor={colores.acento} />}
          renderItem={({ item }) => (
            <View style={[estilos.fila, item.stock_bajo ? estilos.filaBaja : null]}>
              <View style={{ flex: 1 }}>
                <Text style={estilos.nombre}>{item.descripcion}</Text>
                <Text style={estilos.detalle}>
                  {item.codigo || 'sin codigo'} · {item.categoria || 'Sin categoria'} · {item.marca || '-'} ·{' '}
                  {item.proveedor || '-'}
                </Text>
              </View>
              <View style={estilos.columna}>
                <Text style={estilos.etiqueta}>STOCK</Text>
                <Text style={[estilos.valor, item.stock_bajo ? { color: colores.peligro } : null]}>
                  {item.items_existentes} {item.tipo_venta === 'peso' ? 'kg' : 'und'}
                </Text>
                <Text style={estilos.detalle}>min {item.stock_minimo}</Text>
              </View>
              <View style={estilos.columna}>
                <Text style={estilos.etiqueta}>COSTO</Text>
                <Text style={estilos.valor}>{formatoUsd(item.precio_costo_usd)}</Text>
                <Text style={estilos.detalle}>venta {formatoUsd(item.precio_venta_usd)}</Text>
              </View>
              <View style={estilos.columna}>
                <Text style={estilos.etiqueta}>VALOR</Text>
                <Text style={estilos.valor}>{formatoUsd(item.valor_venta_usd)}</Text>
              </View>
            </View>
          )}
          ListEmptyComponent={<Text style={estilos.vacio}>Sin resultados</Text>}
        />
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: colores.fondo, padding: 14 },
  barra: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10, flexWrap: 'wrap' },
  buscador: {
    flex: 1,
    minWidth: 220,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: '#0f141b',
    color: colores.texto,
    paddingHorizontal: 14,
  },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toggleTexto: { color: colores.textoSub },
  refrescar: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colores.borde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refrescarTexto: { color: colores.texto, fontWeight: '700' },
  resumen: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  resumenTexto: { color: colores.textoSub },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.panel,
    marginBottom: 8,
  },
  filaBaja: { borderColor: 'rgba(248,81,73,0.55)' },
  nombre: { color: colores.texto, fontWeight: '700', fontSize: 15 },
  detalle: { color: colores.textoSub, fontSize: 12, marginTop: 2 },
  columna: { minWidth: 80 },
  etiqueta: { color: colores.textoSub, fontSize: 9, letterSpacing: 1.2 },
  valor: { color: colores.texto, fontWeight: '700' },
  vacio: { color: colores.textoSub, textAlign: 'center', padding: 30 },
});
