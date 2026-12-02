import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';

const api = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
const sessionOptions = {
  requireAuthentication: SecureStore.canUseBiometricAuthentication(),
  authenticationPrompt: 'Desbloqueie a Lina',
};
const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dolares = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' });
const money = quantity => reais.format(quantity * 50);
const shares = quantity => `${quantity} ${quantity === 1 ? 'cota' : 'cotas'}`;
const status = {
  waiting_pix: 'Aguardando confirmação do Pix',
  pix_received: 'Pix recebido. Registrando cotas.',
  registered: 'Cotas registradas',
  redeemed: 'Resgate concluído',
};
const orderScreen = {
  waiting_pix: 'pix',
  pix_received: 'processing',
  registered: 'receipt',
  redeemed: 'redeemed',
};

function ActionButton({ label, onPress, variant = 'primary', disabled = false, style }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, styles[`${variant}Button`], disabled && styles.disabled, style]}
    >
      <Text style={[styles.buttonText, styles[`${variant}ButtonText`]]}>{label}</Text>
    </Pressable>
  );
}

function Detail({ label, value }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function Brand() {
  return (
    <View style={styles.brand}>
      <View style={styles.brandMark}>
        <View style={styles.brandStem} />
        <View style={styles.brandFoot} />
        <View style={styles.brandDot} />
      </View>
      <Text style={styles.brandName}>Lina</Text>
    </View>
  );
}

export default function App() {
  const { height: windowHeight } = useWindowDimensions();
  const [screen, setScreen] = useState('loading');
  const [wallet, setWallet] = useState({ balance: 0, orders: [] });
  const [token, setToken] = useState(null);
  const [orderId, setOrderId] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resumeFailed, setResumeFailed] = useState(false);

  const order = wallet.orders.find(item => item.id === orderId);
  const registered = wallet.orders.filter(item => item.state === 'registered');
  const inProgress = wallet.orders.filter(item => ['waiting_pix', 'pix_received'].includes(item.state));
  const dark = screen === 'welcome' || screen === 'identity';
  const orderCode = order?.id.slice(0, 8).toUpperCase();
  const artHeight = Math.min(330, Math.max(220, windowHeight * 0.38));
  const artScale = artHeight / 330;

  async function request(action, extra = {}, session = token) {
    if (!api) throw new Error('A URL da Lina ainda não foi configurada.');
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

  async function resume() {
    setError('');
    try {
      const saved = await SecureStore.getItemAsync('lina_session', sessionOptions);
      if (!saved) {
        setScreen('welcome');
        return;
      }
      const data = await request(null, {}, saved);
      setToken(saved);
      setWallet(data);
      setResumeFailed(false);
      setScreen('wallet');
    } catch {
      setResumeFailed(true);
      setScreen('welcome');
      setError('Não foi possível retomar a sessão. Tente desbloquear novamente.');
    }
  }

  useEffect(() => {
    resume();
  }, []);

  async function act(action, nextScreen, extra = {}) {
    setBusy(true);
    setError('');
    try {
      const data = await request(action, { orderId, ...extra });
      if (data.sessionToken) {
        await SecureStore.setItemAsync('lina_session', data.sessionToken, sessionOptions);
        setToken(data.sessionToken);
      }
      setWallet(data);
      if (data.orderId) setOrderId(data.orderId);
      setScreen(nextScreen);
    } catch (failure) {
      setError(failure.message || 'Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  function openOrder(item) {
    setOrderId(item.id);
    setQuantity(item.quantity);
    setScreen(orderScreen[item.state]);
  }

  const footer = (...buttons) => <View style={[styles.footer, dark && styles.footerDark]}>{buttons}</View>;
  const button = (label, onPress, variant = 'primary') => (
    <ActionButton label={label} onPress={onPress} variant={variant} disabled={busy} />
  );
  const back = screen === 'pix' ? () => setScreen('offer') :
    ['offer', 'redeem'].includes(screen) ? () => setScreen('wallet') : null;
  const screenName = {
    wallet: 'Minha carteira', offer: 'Compra', pix: 'Pagamento',
    processing: `Pedido ${orderCode}`, receipt: 'Compra concluída',
    redeem: 'Resgate', redeemed: 'Resgate',
  }[screen];

  return (
    <SafeAreaView style={[styles.safe, dark && styles.safeDark]}>
      <StatusBar backgroundColor={dark ? '#103d35' : '#fafaf7'} barStyle={dark ? 'light-content' : 'dark-content'} />
      {screenName && (
        <View style={styles.screenHeader}>
          {back && <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={back} style={styles.back}><Text style={styles.backText}>‹</Text></Pressable>}
          <Text style={[styles.screenName, back && styles.screenNameWithBack]}>{screenName}</Text>
        </View>
      )}
      <ScrollView contentContainerStyle={[styles.content, dark && styles.darkContent]}>
        {screen === 'loading' && <ActivityIndicator color="#174d42" />}
        {dark && (
          <>
            <Brand />
            <View style={[styles.welcomeArt, { height: artHeight, marginBottom: windowHeight < 750 ? 20 : 35 }]}>
              <View style={[styles.artCircle, { top: 17 * artScale, width: 286 * artScale, height: 286 * artScale, borderRadius: 143 * artScale, marginLeft: 57 * artScale }]} />
              <View style={[styles.artRing, { top: 34 * artScale, width: 290 * artScale, height: 290 * artScale, borderRadius: 145 * artScale, marginLeft: -23 * artScale }]} />
              <Image source={require('./assets/lina-ola.png')} style={[styles.mascot, { width: 221 * artScale, height: 322 * artScale, marginLeft: 20 * artScale }]} resizeMode="contain" />
            </View>
            <Text style={styles.welcomeTitle}>Bem-vinda</Text>
            <Text style={styles.welcomeText}>Acompanhe suas cotas e resgates.</Text>
          </>
        )}
        {screen === 'wallet' && (
          <>
            <Text style={styles.title}>Olá, Luiza</Text>
            <View style={styles.balance}>
              <Text style={styles.balanceLabel}>Saldo de cotas</Text>
              <Text style={styles.balanceValue}>{shares(wallet.balance)}</Text>
            </View>
            {wallet.balance > 0 && (
              <View style={styles.walletSection}>
                <Text style={styles.sectionTitle}>Seus investimentos</Text>
                <View style={[styles.card, styles.holding]}>
                  <Text style={styles.cardTitle}>Cotas Tesouro EUA</Text>
                  <Detail label="Valor investido" value={money(wallet.balance)} />
                  <Detail label="Valor atual estimado" value={reais.format(wallet.balance * 48.5)} />
                  {registered.length === 1 && button('Resgatar', () => { setOrderId(registered[0].id); setScreen('redeem'); }, 'secondary')}
                </View>
                {registered.map(item => (
                  <View key={item.id} style={styles.orderLink}>
                    <Text style={styles.muted}>{shares(item.quantity)}</Text>
                    {button('Ver recibo', () => openOrder(item), 'secondary')}
                    {registered.length > 1 && button('Resgatar', () => { setOrderId(item.id); setScreen('redeem'); }, 'quiet')}
                  </View>
                ))}
              </View>
            )}
            {wallet.balance === 0 && inProgress.length === 0 && (
              <View style={styles.walletSection}>
                <Text style={styles.sectionTitle}>Você ainda não tem cotas</Text>
                <Text style={styles.paragraph}>Conheça as cotas do Tesouro dos EUA para fazer seu primeiro investimento.</Text>
              </View>
            )}
            {inProgress.map(item => (
              <View key={item.id} style={[styles.card, styles.pending, item.state === 'pix_received' ? styles.mint : styles.amber]}>
                <Text style={styles.cardTitle}>Compra em andamento</Text>
                <Text style={styles.pendingAmount}>{shares(item.quantity)} · {money(item.quantity)}</Text>
                <Text style={styles.paragraph}>{status[item.state]}</Text>
                {button('Acompanhar pedido', () => openOrder(item), 'secondary')}
              </View>
            ))}
            {wallet.orders.filter(item => item.state === 'redeemed').map(item => (
              <View key={item.id} style={styles.orderLink}>
                <Text style={styles.muted}>{shares(item.quantity)} resgatadas</Text>
                {button('Ver resgate', () => openOrder(item), 'secondary')}
              </View>
            ))}
          </>
        )}
        {screen === 'offer' && (
          <>
            <Text style={styles.title}>Cotas Tesouro EUA</Text>
            <Text style={styles.intro}>Cada cota representa uma parte de uma carteira de títulos do Tesouro dos Estados Unidos.</Text>
            <View style={[styles.card, styles.mint, styles.quantityCard]}>
              <Text style={styles.cardTitle}>Quantidade de cotas</Text>
              <Text style={styles.paragraph}>{money(1)} por cota nesta cotação</Text>
              <View style={styles.stepper}>
                {button('−', () => setQuantity(Math.max(1, quantity - 1)), 'stepper')}
                <Text style={styles.quantityValue}>{quantity}</Text>
                {button('+', () => setQuantity(Math.min(10, quantity + 1)), 'stepper')}
              </View>
            </View>
            <Detail label="Câmbio da compra" value="US$ 1 = R$ 5,00" />
            <Detail label="Valor convertido" value={dolares.format(quantity * 10)} />
            <Detail label="Preço em dólar" value={dolares.format(10)} />
            <Detail label="Taxas" value={money(0)} />
          </>
        )}
        {screen === 'pix' && order && (
          <>
            <Text style={styles.title}>Pague {money(order.quantity)} com Pix</Text>
            <Text style={styles.intro}>Este pagamento é simulado.</Text>
            <Detail label="Pedido" value={orderCode} />
            <Detail label="Situação" value="Aguardando pagamento" />
            <View style={[styles.card, styles.mint, styles.notice]}>
              <Text style={styles.cardTitle}>Pix Copia e Cola</Text>
              <Text style={styles.paragraph}>000201…6304</Text>
            </View>
          </>
        )}
        {screen === 'processing' && order && (
          <>
            <Text style={styles.title}>Pix recebido</Text>
            <Text style={styles.intro}>Recebemos {money(order.quantity)}. Estamos registrando {shares(order.quantity)}.</Text>
            <View style={[styles.card, styles.statusCard]}>
              <View style={styles.statusRow}><View style={styles.statusDot} /><View><Text style={styles.cardTitle}>Pagamento</Text><Text style={styles.paragraph}>Confirmado</Text></View></View>
              <View style={styles.statusRow}><View style={[styles.statusDot, styles.statusDotPending]} /><View><Text style={styles.cardTitle}>Registro das cotas</Text><Text style={styles.paragraph}>Em andamento</Text></View></View>
            </View>
            <Text style={styles.paragraph}>O recibo aparece quando o registro terminar.</Text>
          </>
        )}
        {screen === 'receipt' && order && (
          <>
            <Text style={[styles.title, styles.receiptTitle]}>Você recebeu {shares(order.quantity)}</Text>
            <Detail label="Pedido" value={orderCode} />
            <Detail label="Você pagou" value={money(order.quantity)} />
            <Detail label="Investimento" value="Cotas Tesouro EUA" />
          </>
        )}
        {screen === 'redeem' && order && (
          <>
            <Text style={styles.title}>Revise seu resgate</Text>
            <Text style={styles.intro}>Confira a quantidade, o valor estimado e a conta que vai receber.</Text>
            <Detail label="Você resgata" value={shares(order.quantity)} />
            <Detail label="Valor estimado" value={reais.format(order.quantity * 48.5)} />
            <Detail label="Destino do Pix" value="Luiza Moya ••42" />
            <Detail label="Prazo" value="Até 1 dia útil" />
            <View style={[styles.card, styles.mint, styles.notice]}>
              <Text style={styles.cardTitle}>O valor em reais pode mudar</Text>
              <Text style={styles.paragraph}>A estimativa depende do câmbio e do valor da cota no momento do resgate.</Text>
            </View>
          </>
        )}
        {screen === 'redeemed' && (
          <>
            <Text style={styles.title}>Resgate concluído</Text>
            <Text style={styles.paragraph}>O resgate simulado foi registrado.</Text>
          </>
        )}
        {!!error && <Text accessibilityRole="alert" style={[styles.error, dark && styles.errorDark]}>{error}</Text>}
      </ScrollView>
      {screen === 'welcome' && footer(
        button(resumeFailed ? 'Desbloquear a Lina' : 'Continuar como Luiza Moya', resumeFailed ? resume : () => setScreen('identity'), 'welcome'),
      )}
      {screen === 'wallet' && footer(button('Investir', () => { setQuantity(1); setScreen('offer'); }))}
      {screen === 'offer' && footer(
        <View style={styles.purchaseTotal}><Text style={styles.totalLabel}>Total a pagar</Text><Text style={styles.totalValue}>{money(quantity)}</Text></View>,
        button(`Gerar Pix de ${money(quantity)}`, () => act('create', 'pix', { quantity })),
      )}
      {screen === 'pix' && order && footer(
        button('Ver pedido na carteira', () => setScreen('wallet'), 'secondary'),
        button('Simular pagamento', () => act('pay', 'processing')),
      )}
      {screen === 'processing' && order && footer(
        button('Ir para minha carteira', () => setScreen('wallet'), 'secondary'),
        button('Consultar registro', () => act('register', 'receipt')),
      )}
      {screen === 'receipt' && footer(button('Ver minhas cotas', () => setScreen('wallet')))}
      {screen === 'redeem' && footer(button('Autorizar resgate simulado', () => act('redeem', 'redeemed')))}
      {screen === 'redeemed' && footer(button('Voltar à carteira', () => setScreen('wallet')))}
      {screen === 'identity' && (
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetKey}><Text style={styles.sheetKeyText}>⌕</Text></View>
            <Text style={styles.sheetTitle}>Confirme sua identidade</Text>
            <Text style={styles.sheetText}>Entre com o perfil de demonstração da Luiza Moya.</Text>
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            <View style={styles.sheetActions}>
              {button('Cancelar', () => setScreen('welcome'), 'quiet')}
              {button('Confirmar', () => act('signIn', 'wallet'), 'sheetConfirm')}
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const colors = {
  ink: '#172a29', green: '#174d42', dark: '#103d35', mint: '#c6e6d6',
  background: '#fafaf7', muted: '#4d5f62', border: '#d3e1d9',
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background, paddingTop: StatusBar.currentHeight ?? 0 },
  safeDark: { backgroundColor: colors.dark },
  content: { paddingHorizontal: 24, paddingBottom: 24, flexGrow: 1 },
  darkContent: { backgroundColor: colors.dark },
  screenHeader: { height: 62, justifyContent: 'center', paddingHorizontal: 24 },
  screenName: { color: colors.green, fontSize: 15, fontWeight: '700', marginLeft: 0 },
  screenNameWithBack: { marginLeft: 38 },
  back: { position: 'absolute', left: 11, top: 4, width: 48, height: 48, justifyContent: 'center', zIndex: 1 },
  backText: { color: colors.green, fontSize: 32 },
  title: { color: colors.ink, fontSize: 32, lineHeight: 42, fontWeight: '700' },
  sectionTitle: { color: colors.ink, fontSize: 21, lineHeight: 27, fontWeight: '700' },
  cardTitle: { color: colors.ink, fontSize: 18, lineHeight: 23, fontWeight: '700' },
  paragraph: { color: colors.muted, fontSize: 16, lineHeight: 21, marginTop: 6 },
  intro: { color: colors.muted, fontSize: 17, lineHeight: 22, marginTop: 10, marginBottom: 24 },
  muted: { color: colors.muted, fontSize: 15 },
  brand: { flexDirection: 'row', alignItems: 'center', marginTop: 28, gap: 11 },
  brandMark: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.mint },
  brandStem: { position: 'absolute', left: 11, top: 8, width: 5, height: 21, borderRadius: 3, backgroundColor: colors.dark },
  brandFoot: { position: 'absolute', left: 11, top: 24, width: 16, height: 5, borderRadius: 3, backgroundColor: colors.dark },
  brandDot: { position: 'absolute', left: 23, top: 11, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.dark },
  brandName: { color: '#f4faf7', fontSize: 34, fontWeight: '700' },
  welcomeArt: { height: 330, alignItems: 'center', marginTop: 17, marginBottom: 35, overflow: 'hidden' },
  artCircle: { position: 'absolute', top: 17, width: 286, height: 286, borderRadius: 143, backgroundColor: '#1a5348', marginLeft: 57 },
  artRing: { position: 'absolute', top: 34, width: 290, height: 290, borderRadius: 145, borderWidth: 1, borderColor: '#497e6b', marginLeft: -23 },
  mascot: { width: 221, height: 322, marginLeft: 20 },
  welcomeTitle: { color: '#f4faf7', fontSize: 44, lineHeight: 57, fontWeight: '700' },
  welcomeText: { color: colors.mint, fontSize: 19, lineHeight: 25, marginTop: 8 },
  footer: { gap: 12, paddingHorizontal: 24, paddingTop: 14, paddingBottom: 24, backgroundColor: colors.background },
  footerDark: { backgroundColor: colors.dark },
  button: { minHeight: 52, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, lineHeight: 21, fontWeight: '700', textAlign: 'center' },
  primaryButton: { backgroundColor: colors.green },
  primaryButtonText: { color: '#fff' },
  secondaryButton: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#698478' },
  secondaryButtonText: { color: colors.green },
  quietButton: { backgroundColor: 'transparent' },
  quietButtonText: { color: colors.green },
  welcomeButton: { minHeight: 56, borderRadius: 16, backgroundColor: colors.mint },
  welcomeButtonText: { color: colors.dark },
  stepperButton: { width: 48, height: 48, padding: 0, backgroundColor: colors.background, borderWidth: 1, borderColor: '#698478', borderRadius: 12 },
  stepperButtonText: { color: colors.green, fontSize: 24 },
  sheetConfirmButton: { minWidth: 142, backgroundColor: '#1e5096', borderRadius: 24 },
  sheetConfirmButtonText: { color: '#fff' },
  disabled: { opacity: 0.5 },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 16, backgroundColor: '#fff' },
  mint: { backgroundColor: '#e0f1e8', borderColor: 'transparent' },
  amber: { backgroundColor: '#f6ebcb', borderColor: 'transparent' },
  balance: { height: 132, marginTop: 24, padding: 20, borderRadius: 18, backgroundColor: colors.green, gap: 7 },
  balanceLabel: { color: colors.mint, fontSize: 15, lineHeight: 20 },
  balanceValue: { color: '#fff', fontSize: 38, lineHeight: 49, fontWeight: '700' },
  walletSection: { marginTop: 36 },
  holding: { marginTop: 12, gap: 5 },
  orderLink: { marginTop: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pending: { marginTop: 24, gap: 6 },
  pendingAmount: { color: colors.ink, fontSize: 16 },
  detail: { minHeight: 45, paddingVertical: 11, borderTopWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  detailLabel: { color: colors.muted, fontSize: 15, lineHeight: 20, flex: 1 },
  detailValue: { color: colors.ink, fontSize: 16, lineHeight: 21, textAlign: 'right', flex: 1 },
  quantityCard: { minHeight: 144, marginBottom: 20 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 13 },
  quantityValue: { color: colors.ink, fontSize: 26, lineHeight: 34, fontWeight: '700' },
  purchaseTotal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  totalLabel: { color: colors.muted, fontSize: 17 },
  totalValue: { color: colors.green, fontSize: 24, fontWeight: '700' },
  notice: { marginTop: 12 },
  statusCard: { gap: 12, marginBottom: 20 },
  statusRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  statusDot: { width: 13, height: 13, borderRadius: 7, backgroundColor: colors.green, marginTop: 5 },
  statusDotPending: { backgroundColor: 'transparent', borderWidth: 2, borderColor: '#96641d' },
  receiptTitle: { marginBottom: 24 },
  error: { color: '#b42729', fontSize: 16, marginTop: 14 },
  errorDark: { color: '#ffdad7' },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#0a151f94', justifyContent: 'flex-end' },
  sheet: { minHeight: 331, paddingHorizontal: 24, paddingTop: 35, paddingBottom: 42, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: '#f2f5fa' },
  sheetHandle: { position: 'absolute', top: 11, alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: '#465467' },
  sheetKey: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#dae5f8', alignItems: 'center', justifyContent: 'center' },
  sheetKeyText: { color: '#1e5096', fontSize: 28 },
  sheetTitle: { color: '#1b2636', fontSize: 25, lineHeight: 33, fontWeight: '700', marginTop: 15 },
  sheetText: { color: '#465467', fontSize: 16, lineHeight: 21, marginTop: 9 },
  sheetActions: { marginTop: 44, flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
});
