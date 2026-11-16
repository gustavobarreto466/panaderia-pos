import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api } from '../api';
import { colores, formatoUsd, formatoVes } from '../theme';

export default function DashboardScreen({ tasa }: { tasa: number }) {
  const [datos, setDatos] = useState<any>(null);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setDatos(await api.resumen());
    } catch {
      setDatos(null);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  if (cargando && !datos) {
    return <ActivityIndicator color={colores.acento} style={{ marginTop: 40 }} />;
  }
  if (!datos) {
    return <Text style={estilos.vacio}>No se pudo cargar el resumen</Text>;
  }

  const tarjeta = (titulo: string, valor: string, extra?: string) => (
    <View style={estilos.tarjeta}>
      <Text style={estilos.tarjetaTitulo}>{titulo}</Text>
      <Text style={estilos.tarjetaValor}>{valor}</Text>
      {!!extra && <Text style={estilos.tarjetaExtra}>{extra}</Text>}
    </View>
  );

  return (
    <ScrollView
      style={estilos.contenedor}
      contentContainerStyle={{ padding: 14, gap: 12 }}
      refreshControl={<RefreshControl refreshing={cargando} onRefresh={cargar} tintColor={colores.acento} />}
    >
      <Text style={estilos.titulo}>RESUMEN DEL DIA · {datos.fecha}</Text>

      <View style={estilos.grid}>
        {tarjeta('VENTAS HOY', formatoUsd(datos.dia.total_usd), `${datos.dia.ventas} operaciones`)}
        {tarjeta('EN BOLIVARES', formatoVes(datos.dia.total_ves), `Tasa ${tasa.toFixed(2)}`)}
        {tarjeta('SEMANA', formatoUsd(datos.semana.total_usd), `${datos.semana.ventas} ventas`)}
        {tarjeta('MES', formatoUsd(datos.mes.total_usd), `${datos.mes.ventas} ventas`)}
        {tarjeta('TICKET PROMEDIO', formatoUsd(datos.dia.ticket_promedio_usd ?? 0))}
        {tarjeta('UNIDADES VENDIDAS', String(datos.dia.unidades ?? 0))}
      </View>

      <Text style={estilos.seccion}>ALERTAS DE INVENTARIO ({datos.total_alertas_stock})</Text>
      {(datos.alertas_stock || []).map((a: any) => (
        <View key={a.producto_id ?? a.id} style={estilos.alerta}>
          <Text style={estilos.alertaNombre}>{a.descripcion}</Text>
          <Text style={estilos.alertaValor}>
            {a.stock_actual ?? a.items_existentes} / min {a.stock_minimo}
          </Text>
        </View>
      ))}
      {(datos.alertas_stock || []).length === 0 && (
        <Text style={estilos.vacio}>Todo el inventario esta por encima del minimo</Text>
      )}

      <Text style={estilos.seccion}>PRODUCTOS MAS VENDIDOS HOY</Text>
      {(datos.top_productos || []).map((p: any) => (
        <View key={p.codigo ?? p.descripcion} style={estilos.fila}>
          <Text style={estilos.filaNombre} numberOfLines={1}>{p.descripcion}</Text>
          <Text style={estilos.filaCantidad}>{p.unidades} und</Text>
          <Text style={estilos.filaTotal}>{formatoUsd(p.total_usd)}</Text>
        </View>
      ))}
      {(datos.top_productos || []).length === 0 && <Text style={estilos.vacio}>Aun no hay ventas hoy</Text>}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: colores.fondo },
  titulo: { color: colores.textoSub, letterSpacing: 1.6, fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tarjeta: {
    flex: 1,
    minWidth: 160,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.panel,
  },
  tarjetaTitulo: { color: colores.textoSub, fontSize: 10, letterSpacing: 1.4 },
  tarjetaValor: { color: colores.texto, fontSize: 22, fontWeight: '800', marginTop: 6 },
  tarjetaExtra: { color: colores.textoSub, fontSize: 12, marginTop: 4 },
  seccion: { color: colores.textoSub, letterSpacing: 1.4, fontSize: 11, marginTop: 12 },
  alerta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(248,81,73,0.45)',
    backgroundColor: 'rgba(248,81,73,0.08)',
  },
  alertaNombre: { color: colores.texto },
  alertaValor: { color: colores.peligro, fontWeight: '700' },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.panel,
  },
  filaNombre: { flex: 1, color: colores.texto },
  filaCantidad: { color: colores.textoSub },
  filaTotal: { color: colores.acentoSuave, fontWeight: '700' },
  vacio: { color: colores.textoSub, textAlign: 'center', padding: 20 },
});
