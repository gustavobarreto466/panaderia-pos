import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api, Usuario } from '../api';
import { colores } from '../theme';

export default function LoginScreen({ onLogin }: { onLogin: (u: Usuario) => void }) {
  const [usuario, setUsuario] = useState('cajero');
  const [password, setPassword] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  async function entrar() {
    setCargando(true);
    setError('');
    try {
      const datos = await api.login(usuario.trim(), password);
      onLogin(datos.usuario);
    } catch (e: any) {
      setError(e.message || 'No se pudo iniciar sesion');
    } finally {
      setCargando(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={estilos.contenedor}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={estilos.tarjeta}>
        <Text style={estilos.logo}>🥖</Text>
        <Text style={estilos.titulo}>Panaderia POS</Text>
        <Text style={estilos.subtitulo}>Terminal movil</Text>

        <Text style={estilos.etiqueta}>USUARIO</Text>
        <TextInput
          style={estilos.input}
          value={usuario}
          onChangeText={setUsuario}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="cajero"
          placeholderTextColor={colores.textoSub}
        />

        <Text style={estilos.etiqueta}>CONTRASENA</Text>
        <TextInput
          style={estilos.input}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••"
          placeholderTextColor={colores.textoSub}
          onSubmitEditing={entrar}
        />

        {!!error && <Text style={estilos.error}>{error}</Text>}

        <TouchableOpacity style={estilos.boton} onPress={entrar} disabled={cargando}>
          {cargando ? (
            <ActivityIndicator color="#1f1300" />
          ) : (
            <Text style={estilos.botonTexto}>INICIAR SESION</Text>
          )}
        </TouchableOpacity>

        <Text style={estilos.pie}>La tablet debe estar en la misma red WiFi/LAN del servidor.</Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const estilos = StyleSheet.create({
  contenedor: {
    flex: 1,
    backgroundColor: colores.fondo,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  tarjeta: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colores.panel,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 28,
  },
  logo: { fontSize: 44, textAlign: 'center' },
  titulo: {
    color: colores.texto,
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 6,
  },
  subtitulo: {
    color: colores.textoSub,
    textAlign: 'center',
    marginBottom: 26,
  },
  etiqueta: {
    color: colores.textoSub,
    fontSize: 11,
    letterSpacing: 1.4,
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: '#0f141b',
    color: colores.texto,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  error: { color: colores.peligro, marginTop: 14 },
  boton: {
    height: 50,
    borderRadius: 12,
    backgroundColor: colores.acento,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  botonTexto: { color: '#1f1300', fontWeight: '800', letterSpacing: 0.6 },
  pie: { color: colores.textoSub, fontSize: 12, textAlign: 'center', marginTop: 18 },
});
