import { useEffect, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const api = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
const secureOptions = { requireAuthentication: SecureStore.canUseBiometricAuthentication(), authenticationPrompt: 'Desbloqueie a Lina' };
const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
const status = {
  waiting_pix: 'Aguardando confirmação do Pix',
  pix_received: 'Pix recebido. Registrando cotas.',
  registered: 'Cotas registradas',
  redeemed: 'Resgate concluído',
};

export default function App() {
  const [token, setToken] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [selected, setSelected] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [screen, setScreen] = useState('welcome');
  const order = wallet?.orders.find(item => item.id === selected);

  async function request(action, extra = {}, session = token) {
    if (!api) throw new Error('Configure EXPO_PUBLIC_API_URL para a URL pública da Lina.');
    const response = await fetch(`${api}/api/demo`, {
      method: action ? 'POST' : 'GET',
      headers: {
        ...(action ? { 'Content-Type': 'application/json' } : {}),
        ...(session ? { Authorization: `Bearer ${session}` } : {}),
        'X-Lina-Client': 'android',
      },
      ...(action ? { body: JSON.stringify({ action, ...extra }) } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível conectar. Tente novamente.');
    return data;
  }

  useEffect(() => {
    SecureStore.getItemAsync('lina_session', secureOptions)
      .then(async saved => {
        if (!saved) return;
        const data = await request(null, {}, saved);
        setToken(saved);
        setWallet(data);
        setScreen('wallet');
      })
      .catch(() => setError('Não foi possível retomar a sessão. Entre novamente.'));
  }, []);

  async function run(action, extra = {}) {
    setBusy(true);
    setError('');
    try {
      const data = await request(action, extra);
      if (data.sessionToken) {
        await SecureStore.setItemAsync('lina_session', data.sessionToken, secureOptions);
        setToken(data.sessionToken);
      }
      setWallet(data);
      if (data.orderId) setSelected(data.orderId);
      if (action === 'signIn' || action === 'redeem') setScreen('wallet');
      if (action === 'create' || action === 'pay' || action === 'register') setScreen('order');
    } catch (failure) {
      setError(failure.message || 'Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  const button = (label, onPress, secondary = false) => (
    <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={onPress} style={[styles.button, secondary && styles.secondary]}>
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
    </TouchableOpacity>
  );
  const detail = (label, value) => <View style={styles.row}><Text>{label}</Text><Text style={styles.strong}>{value}</Text></View>;

  return <SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.brand}>Lina</Text>
    {screen === 'welcome' && <>
      <Text style={styles.title}>Bem-vinda</Text>
      <Text style={styles.body}>Acompanhe suas cotas e resgates.</Text>
      {button('Continuar como Luiza Moya', () => run('signIn'))}
    </>}
    {screen === 'wallet' && <>
      <Text style={styles.title}>Olá, Luiza</Text>
      <View style={styles.card}><Text>Saldo de cotas</Text><Text style={styles.balance}>{wallet?.balance ?? 0} cotas</Text></View>
      {wallet?.orders.map(item => <TouchableOpacity key={item.id} style={styles.card} onPress={() => { setSelected(item.id); setScreen('order'); }}>
        <Text style={styles.strong}>{item.quantity} cotas · {money(item.quantity * 50)}</Text>
        <Text>{status[item.state]}</Text>
        <Text style={styles.code}>Pedido {item.id.slice(0, 8).toUpperCase()}</Text>
      </TouchableOpacity>)}
      {button('Investir', () => setScreen('offer'))}
    </>}
    {screen === 'offer' && <>
      <Text style={styles.title}>Cotas Tesouro EUA</Text>
      <Text style={styles.body}>Cada cota representa parte de uma carteira de títulos do Tesouro dos Estados Unidos.</Text>
      <View style={styles.card}>
        <Text>Quantidade de cotas</Text>
        <View style={styles.stepper}>
          {button('−', () => setQuantity(Math.max(1, quantity - 1)), true)}
          <Text style={styles.balance}>{quantity}</Text>
          {button('+', () => setQuantity(Math.min(10, quantity + 1)), true)}
        </View>
      </View>
      {detail('Total a pagar', money(quantity * 50))}
      {button(`Gerar Pix de ${money(quantity * 50)}`, () => run('create', { quantity }))}
      {button('Voltar à carteira', () => setScreen('wallet'), true)}
    </>}
    {screen === 'order' && order && <>
      <Text style={styles.title}>Pedido {order.id.slice(0, 8).toUpperCase()}</Text>
      {detail('Quantidade', `${order.quantity} cotas`)}
      {detail('Valor pago', money(order.quantity * 50))}
      {detail('Situação', status[order.state])}
      {order.state === 'waiting_pix' && <>
        <Text style={styles.body}>Pix simulado · Copia e Cola 000201…6304</Text>
        {button('Simular pagamento', () => run('pay', { orderId: order.id }))}
      </>}
      {order.state === 'pix_received' && button('Consultar registro', () => run('register', { orderId: order.id }))}
      {order.state === 'registered' && <>
        <Text style={styles.body}>Recibo da compra · Cotas Tesouro EUA</Text>
        {button('Revisar resgate', () => setScreen('redeem'))}
      </>}
      {button('Voltar à carteira', () => setScreen('wallet'), true)}
    </>}
    {screen === 'redeem' && order && <>
      <Text style={styles.title}>Revise seu resgate</Text>
      {detail('Você resgata', `${order.quantity} cotas`)}
      {detail('Valor estimado', money(order.quantity * 48.5))}
      {detail('Destino do Pix', 'Luiza Moya ••42')}
      {button('Autorizar resgate simulado', () => run('redeem', { orderId: order.id }))}
      {button('Voltar', () => setScreen('order'), true)}
    </>}
    {busy && <ActivityIndicator color="#145b51" />}
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f8f7f1' },
  content: { padding: 24, gap: 18, paddingBottom: 48 },
  brand: { color: '#145b51', fontSize: 28, fontWeight: '800', marginBottom: 24 },
  title: { color: '#142c29', fontSize: 30, fontWeight: '700' },
  body: { color: '#3f5350', fontSize: 17, lineHeight: 25 },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 20, gap: 10 },
  balance: { color: '#145b51', fontSize: 30, fontWeight: '700' },
  strong: { color: '#142c29', fontSize: 17, fontWeight: '700' },
  code: { color: '#53635f', fontSize: 13 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, borderBottomWidth: 1, borderColor: '#d9e0dc', paddingVertical: 12 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  button: { backgroundColor: '#145b51', borderRadius: 16, padding: 17, alignItems: 'center', marginTop: 4 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  secondary: { backgroundColor: '#e4f0e9' },
  secondaryText: { color: '#145b51' },
  error: { color: '#b42729', fontSize: 16 },
});
