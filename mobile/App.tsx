import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { api, Usuario } from './src/api';
import { colores } from './src/theme';
import LoginScreen from './src/screens/LoginScreen';
import PosScreen from './src/screens/PosScreen';
import InventarioScreen from './src/screens/InventarioScreen';
import DashboardScreen from './src/screens/DashboardScreen';

type Pestana = 'pos' | 'inventario' | 'resumen';

const PESTANAS: { clave: Pestana; etiqueta: string; icono: string }[] = [
  { clave: 'pos', etiqueta: 'VENDER', icono: '🛒' },
  { clave: 'inventario', etiqueta: 'INVENTARIO', icono: '📦' },
  { clave: 'resumen', etiqueta: 'RESUMEN', icono: '📊' },
];

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [iniciando, setIniciando] = useState(true);
  const [pestana, setPestana] = useState<Pestana>('pos');
  const [tasa, setTasa] = useState(36.5);
  const [incluyeIva, setIncluyeIva] = useState(true);

  useEffect(() => {
    (async () => {
      const guardado = await api.usuarioGuardado();
      if (guardado) {
        setUsuario(guardado);
        api.tasa()
          .then((m) => {
            setTasa(m.tasa);
            setIncluyeIva(m.precios_incluyen_iva ?? true);
          })
          .catch(() => undefined);
      }
      setIniciando(false);
    })();
  }, []);

  useEffect(() => {
    if (!usuario) return;
    api.tasa()
      .then((m) => {
        setTasa(m.tasa);
        setIncluyeIva(m.precios_incluyen_iva ?? true);
      })
      .catch(() => undefined);
  }, [usuario]);

  async function salir() {
    Alert.alert('Cerrar sesion', 'Desea cerrar la sesion en esta terminal?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Salir',
        style: 'destructive',
        onPress: async () => {
          await api.cerrarSesion();
          setUsuario(null);
        },
      },
    ]);
  }

  if (iniciando) {
    return (
      <View style={estilos.cargando}>
        <ActivityIndicator color={colores.acento} size="large" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {!usuario ? (
        <LoginScreen onLogin={setUsuario} />
      ) : (
        <SafeAreaView style={estilos.app} edges={['top', 'left', 'right']}>
          <View style={estilos.barra}>
            <Text style={estilos.marca}>🥖 PANADERIA POS</Text>

            <View style={estilos.pestanas}>
              {PESTANAS.map((p) => (
                <TouchableOpacity
                  key={p.clave}
                  style={[estilos.pestana, pestana === p.clave && estilos.pestanaActiva]}
                  onPress={() => setPestana(p.clave)}
                >
                  <Text style={[estilos.pestanaTexto, pestana === p.clave && { color: '#1f1300' }]}>
                    {p.icono} {p.etiqueta}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={estilos.usuario}>
              <View>
                <Text style={estilos.usuarioNombre}>{usuario.nombre}</Text>
                <Text style={estilos.usuarioRol}>{usuario.rol.toUpperCase()} · Tasa {tasa.toFixed(2)}</Text>
              </View>
              <TouchableOpacity style={estilos.salir} onPress={salir}>
                <Text style={estilos.salirTexto}>SALIR</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={{ flex: 1 }}>
            {pestana === 'pos' && <PosScreen tasa={tasa} preciosIncluyenIva={incluyeIva} />}
            {pestana === 'inventario' && <InventarioScreen />}
            {pestana === 'resumen' && <DashboardScreen tasa={tasa} />}
          </View>
        </SafeAreaView>
      )}
    </SafeAreaProvider>
  );
}

const estilos = StyleSheet.create({
  cargando: { flex: 1, backgroundColor: colores.fondo, alignItems: 'center', justifyContent: 'center' },
  app: { flex: 1, backgroundColor: colores.fondo },
  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colores.panel,
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
  },
  marca: { color: colores.acentoSuave, fontWeight: '800', letterSpacing: 0.8 },
  pestanas: { flexDirection: 'row', gap: 8, flex: 1 },
  pestana: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colores.borde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pestanaActiva: { backgroundColor: colores.acento, borderColor: colores.acento },
  pestanaTexto: { color: colores.texto, fontWeight: '700', fontSize: 12 },
  usuario: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  usuarioNombre: { color: colores.texto, fontWeight: '700', textAlign: 'right' },
  usuarioRol: { color: colores.textoSub, fontSize: 11, textAlign: 'right' },
  salir: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(248,81,73,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  salirTexto: { color: colores.peligro, fontWeight: '700', fontSize: 12 },
});
