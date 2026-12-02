// Protótipo Android do D-8. Execute buildAndroid no contexto da Figma Plugin API.
// kit.primary, kit.secondary e kit.back aceitam IDs de nós da cópia do kit.
async function buildAndroid(figma, kit = {}, targetPage = null) {
  const width = 393;
  const height = 852;
  const inset = 24;
  const contentWidth = width - inset * 2;
  const color = {
    paper: "#FAFAF7",
    white: "#FFFFFF",
    ink: "#192329",
    quiet: "#4D5F62",
    line: "#D7DFD9",
    green: "#174D42",
    mint: "#DCEFE6",
    amber: "#F6EBCB",
  };
  const font = {
    regular: { family: "Roboto", style: "Regular" },
    medium: { family: "Roboto", style: "Medium" },
    bold: { family: "Roboto", style: "Bold" },
  };
  await Promise.all(Object.values(font).map((face) => figma.loadFontAsync(face)));

  const sources = {};
  for (const [role, id] of Object.entries(kit)) {
    const node = await figma.getNodeByIdAsync(id);
    if (!node || !["COMPONENT", "INSTANCE", "FRAME", "GROUP"].includes(node.type)) {
      throw new Error(`Selecione uma camada reutilizável do kit para ${role}.`);
    }
    sources[role] = node;
  }

  const page = targetPage ?? figma.createPage();
  page.name = "Protótipo Android";
  if (page !== figma.currentPage) await figma.setCurrentPageAsync(page);
  const screens = {};
  const connections = [];
  const placedSources = new Set();

  function paint(hex) {
    const value = Number.parseInt(hex.slice(1), 16);
    return [{ type: "SOLID", color: {
      r: (value >> 16) / 255,
      g: ((value >> 8) & 255) / 255,
      b: (value & 255) / 255,
    } }];
  }

  function place(parent, node, x, y) {
    parent.appendChild(node);
    node.x = x;
    node.y = y;
    return node;
  }

  function panel(parent, name, x, y, w, h, fill, radius = 0) {
    const node = figma.createFrame();
    node.name = name;
    node.resize(w, h);
    node.fills = fill ? paint(fill) : [];
    node.cornerRadius = radius;
    node.clipsContent = false;
    return place(parent, node, x, y);
  }

  function text(parent, value, x, y, w, options = {}) {
    const { size = 16, leading = Math.round(size * 1.4), weight = "regular",
      fill = color.ink, align = "LEFT" } = options;
    const node = figma.createText();
    node.name = value;
    node.fontName = font[weight];
    node.fontSize = size;
    node.lineHeight = { value: leading, unit: "PIXELS" };
    node.fills = paint(fill);
    node.textAutoResize = "HEIGHT";
    node.textAlignHorizontal = align;
    node.resize(w, leading);
    node.characters = value;
    return place(parent, node, x, y);
  }

  async function reuse(parent, role, value) {
    const source = sources[role];
    const useOriginal = source.type === "INSTANCE" && source.parent === targetPage &&
      !placedSources.has(source);
    if (useOriginal) placedSources.add(source);
    const node = useOriginal ? source
      : source.type === "COMPONENT" ? source.createInstance()
      : source.clone();
    const labels = node.findAll((child) => child.type === "TEXT" && child.visible);
    if (value !== undefined) {
      if (labels.length !== 1) {
        node.remove();
        throw new Error(`A camada ${source.name} precisa ter um único texto visível.`);
      }
      const label = labels[0];
      const fonts = label.getRangeAllFontNames(0, label.characters.length);
      await Promise.all(fonts.map((face) => figma.loadFontAsync(face)));
      label.characters = value;
    }
    if ("setReactionsAsync" in node) await node.setReactionsAsync([]);
    const scale = Math.min(1, (parent.width - 8) / node.width, (parent.height - 2) / node.height);
    if (scale < 1) node.rescale(scale);
    place(parent, node, (parent.width - node.width) / 2, (parent.height - node.height) / 2);
  }

  function action(parent, label, target, x, y, w, kind = "primary") {
    const node = panel(parent, label, x, y, w, 52,
      kind === "primary" && !sources[kind] ? color.green : undefined, 26);
    if (sources[kind]) {
      reused.push(reuse(node, kind, kind === "back" ? undefined : label));
    } else {
      if (kind === "secondary") node.strokes = paint(color.line);
      text(node, label, 4, kind === "back" ? 8 : 15, w - 8,
        { weight: "medium", align: "CENTER", size: kind === "back" ? 25 : 16,
          fill: kind === "primary" ? color.white : color.green });
    }
    if (target) connections.push({ node, target });
    return node;
  }

  function actions(parent, buttons) {
    const top = 752 - (buttons.length - 1) * 60;
    buttons.forEach(([label, target, kind], index) => {
      action(parent, label, target, inset, top + index * 60, contentWidth, kind);
    });
  }

  function screen(key, name, section, back) {
    const index = Object.keys(screens).length;
    const node = panel(page, name, (index % 5) * 441, Math.floor(index / 5) * 920,
      width, height, color.paper);
    node.clipsContent = true;
    screens[key] = node;
    text(node, "9:41", 24, 14, 50, { size: 13, weight: "medium" });
    for (let index = 0; index < 4; index++) {
      panel(node, "Sinal", 332 + index * 3, 23 - index * 2, 2, 4 + index * 2, color.ink, 1);
    }
    panel(node, "Bateria", 350, 17, 17, 9, color.ink, 2);
    panel(node, "Terminal da bateria", 368, 19, 2, 5, color.ink, 1);
    panel(node, "Navegação por gestos do Android", 127, 833, 139, 4, color.ink, 2);
    if (back) action(node, "‹", back, 12, 38, 48, "back");
    text(node, section, back ? 66 : inset, 55, back ? 300 : contentWidth,
      { size: 16, weight: "bold", fill: color.green });
    return node;
  }

  function heading(node, title, description, y = 120) {
    const titleNode = text(node, title, inset, y, contentWidth,
      { size: 36, leading: 42, weight: "bold" });
    text(node, description, inset, y + titleNode.height + 12, contentWidth, { fill: color.quiet });
  }

  function rows(node, data, y) {
    data.forEach(([label, value], index) => {
      const position = y + index * 47;
      panel(node, "Divisor", inset, position, contentWidth, 1, color.line);
      const left = text(node, label, inset, position, 150, { size: 14, leading: 18, fill: color.quiet });
      const right = text(node, value, inset + 158, position, contentWidth - 158,
        { size: 15, leading: 19, weight: "medium", align: "RIGHT" });
      left.y += (47 - left.height) / 2;
      right.y += (47 - right.height) / 2;
    });
  }

  function notice(node, label, detail, y, fill = color.mint) {
    const box = panel(node, label, inset, y, contentWidth, 116, fill, 16);
    text(box, label, 16, 14, contentWidth - 32, { size: 16, weight: "bold" });
    text(box, detail, 16, 44, contentWidth - 32, { size: 15, fill: color.quiet });
  }

  function investmentCard(node, y) {
    const card = panel(node, "Cotas Tesouro EUA", inset, y, contentWidth, 186, color.green, 24);
    text(card, "Investimento fictício", 20, 18, 300, { size: 13, fill: color.mint });
    text(card, "Cotas Tesouro EUA", 20, 48, 300, { size: 27, weight: "bold", fill: color.white });
    text(card, "Carteira simulada de títulos do Tesouro dos Estados Unidos.", 20, 88, 290,
      { size: 15, fill: color.mint });
    panel(card, "Divisor", 20, 141, contentWidth - 40, 1, "#6D9B8C");
    text(card, "US$ 10,00 por cota", 20, 153, 290, { size: 15, weight: "medium", fill: color.white });
  }

  const reused = [];
  let node = screen("entrada", "01 · Entrada", "Cota");
  heading(node, "Do Pix à cota", "Experimente comprar cotas de um investimento internacional com Pix.", 190);
  investmentCard(node, 340);
  text(node, "Demonstração com valores fictícios", inset, 708, contentWidth,
    { size: 13, fill: color.quiet, align: "CENTER" });
  actions(node, [["Entrar na demonstração", "inicio"]]);

  node = screen("inicio", "02 · Início", "Cota");
  heading(node, "Olá, Luiza", "Conheça seu primeiro investimento internacional.");
  investmentCard(node, 250);
  actions(node, [["Ver investimento", "detalhe"]]);

  node = screen("detalhe", "03 · Detalhe do investimento", "Investimento", "inicio");
  heading(node, "Cotas Tesouro EUA", "Cada cota representa uma parte da carteira fictícia.");
  rows(node, [["Preço por cota", "US$ 10,00"], ["Moeda do investimento", "Dólar americano"],
    ["Pagamento", "Pix em reais"]], 275);
  notice(node, "Onde ficam suas cotas?", "Você pode acompanhar suas cotas na carteira do app.", 454);
  actions(node, [["Comprar cotas", "revisar"]]);

  node = screen("revisar", "04 · Revisão da compra", "Compra", "detalhe");
  heading(node, "Revise sua compra", "Valor de demonstração");
  text(node, "R$ 500,00", inset, 242, contentWidth, { size: 52, leading: 58, weight: "bold" });
  rows(node, [["Câmbio simulado", "US$ 1 = R$ 5,00"], ["Valor convertido", "US$ 100,00"],
    ["Preço por cota", "US$ 10,00"], ["Taxas", "R$ 0,00"], ["Você recebe", "10 cotas"]], 340);
  actions(node, [["Gerar Pix de R$ 500,00", "pix"]]);

  for (const copied of [false, true]) {
    node = screen(copied ? "pixCopiado" : "pix", copied ? "05b · Pix copiado" : "05 · Pix pendente",
      "Pagamento", "revisar");
    heading(node, "Pague com Pix", "Use o código abaixo no app do seu banco.");
    rows(node, [["Total a pagar", "R$ 500,00"], ["Status", "Aguardando pagamento"]], 260);
    notice(node, "Pix copia e cola", copied ? "Código de teste copiado na simulação."
      : "Código de teste do pedido D8-001.", 384);
    text(node, "O botão de simulação confirma o Pix na demonstração.", inset, 590, contentWidth,
      { size: 14, fill: color.quiet });
    actions(node, [[copied ? "Código copiado" : "Copiar código Pix", copied ? null : "pixCopiado", "secondary"],
      ["Simular pagamento", "emitir"]]);
  }

  node = screen("emitir", "06 · Registro em andamento", "Pedido D8-001");
  heading(node, "Pix recebido", "Estamos registrando suas 10 cotas.");
  rows(node, [["Pagamento", "Confirmado"], ["Registro das cotas", "Em andamento"]], 276);
  notice(node, "Tudo certo com o Pix", "Recebemos seus R$ 500,00. Você pode acompanhar o pedido pelo app.", 400);
  actions(node, [["Simular atraso na rede", "atraso", "secondary"], ["Concluir registro", "recibo"]]);

  node = screen("atraso", "06a · Registro atrasado", "Pedido D8-001");
  heading(node, "Suas cotas ainda estão sendo registradas", "Recebemos seu Pix de R$ 500,00.");
  notice(node, "Seu pagamento está confirmado", "Você já pagou este pedido. Acompanhe a confirmação pelo app.", 334, color.amber);
  rows(node, [["Pix", "Recebido"], ["Registro das 10 cotas", "Aguardando a rede"]], 474);
  actions(node, [["Voltar ao início", "inicioPendente", "secondary"], ["Simular retorno da rede", "recibo"]]);

  node = screen("inicioPendente", "06b · Retomada do pedido", "Cota");
  heading(node, "Olá, Luiza", "Você tem uma compra em andamento.");
  notice(node, "Pedido D8-001", "Pix de R$ 500,00 recebido. Registro de 10 cotas em andamento.", 258);
  actions(node, [["Acompanhar pedido", "atraso"]]);

  node = screen("recibo", "07 · Recibo", "Recibo");
  heading(node, "10 cotas recebidas", "As cotas já aparecem na sua carteira.");
  rows(node, [["Pedido", "D8-001"], ["Valor pago", "R$ 500,00"], ["Investimento", "Cotas Tesouro EUA"],
    ["Registro", "Confirmado na simulação"], ["Tempo de compra", "00:42 · exemplo"]], 268);
  actions(node, [["Ver detalhes do registro", "registro", "secondary"], ["Abrir minha carteira", "carteira"]]);

  node = screen("registro", "07a · Detalhe do registro", "Registro das cotas", "recibo");
  heading(node, "Registro confirmado", "Detalhes fictícios para a demonstração.");
  rows(node, [["Pedido", "D8-001"], ["Rede", "Rede de teste"], ["Cotas registradas", "10 cotas"],
    ["Referência simulada", "D8-001 / emissão"]], 282);
  actions(node, [["Voltar ao recibo", "recibo"]]);

  node = screen("carteira", "08 · Carteira", "Minha carteira", "recibo");
  heading(node, "Suas cotas", "Saldo disponível para resgate");
  text(node, "10 cotas", inset, 238, contentWidth, { size: 52, weight: "bold" });
  rows(node, [["Investimento", "Cotas Tesouro EUA"], ["Valor estimado", "R$ 500,00"]], 342);
  actions(node, [["Resgatar cotas", "resgate"]]);

  node = screen("resgate", "09 · Revisão do resgate", "Resgate", "carteira");
  heading(node, "Revise o resgate", "Confira os dados antes de autorizar.");
  rows(node, [["Quantidade", "10 cotas"], ["Valor estimado", "R$ 500,00"],
    ["Destino do Pix", "Conta de Luiza · ••42"], ["Pagamento simulado", "Até 1 dia útil"],
    ["Validade do pedido", "5 minutos"], ["Origem do pedido", "Criado no app Cota"]], 256);
  actions(node, [["Autorizar com chave de acesso", "passkey"]]);

  node = screen("passkey", "10 · Chave de acesso", "Autorização do resgate", "resgate");
  heading(node, "Confirme no Android", "A chave de acesso usa o desbloqueio do seu aparelho.");
  notice(node, "Você está autorizando 10 cotas", "Pix estimado de R$ 500,00 para sua conta com final 42.", 304);
  actions(node, [["Cancelar", "resgate", "secondary"], ["Simular autorização", "resgatado"]]);

  node = screen("resgatado", "11 · Resgate solicitado", "Resgate");
  heading(node, "Resgate solicitado", "Sua autorização foi registrada na simulação.");
  rows(node, [["Resgate", "D8-R001"], ["Quantidade", "10 cotas"], ["Destino", "Conta de Luiza · ••42"],
    ["Situação do Pix", "Pagamento em processamento"]], 278);
  actions(node, [["Reiniciar demonstração", "entrada"]]);

  await Promise.all(reused);
  await Promise.all(connections.map(({ node, target }) => node.setReactionsAsync([{
    trigger: { type: "ON_CLICK" },
    actions: [{ type: "NODE", destinationId: screens[target].id, navigation: "NAVIGATE",
      transition: null, resetScrollPosition: true }],
  }])));
  await finishPrototype(figma, page, screens.entrada);

  return { pageId: page.id, screenIds: Object.fromEntries(
    Object.entries(screens).map(([key, frame]) => [key, frame.id])),
    reused: Object.fromEntries(Object.entries(sources).map(([key, source]) => [key, source.name])) };
}

async function finishPrototype(figma, page, entry) {
  const attribution = "Botão adaptado do kit de NAM Design Studio · CC BY 4.0";
  if (!entry.findChild((node) => node.name === attribution)) {
    const fontName = { family: "Roboto", style: "Regular" };
    await figma.loadFontAsync(fontName);
    const credit = figma.createText();
    credit.fontName = fontName;
    credit.fontSize = 11;
    credit.fills = [{ type: "SOLID", color: { r: 0.3, g: 0.37, b: 0.38 } }];
    credit.textAutoResize = "HEIGHT";
    credit.textAlignHorizontal = "CENTER";
    credit.resize(345, 16);
    credit.characters = attribution;
    credit.setRangeHyperlink(0, attribution.length, { type: "URL",
      value: "https://www.figma.com/community/file/1169625825293818878/mobile-ecommerce-clothing-store-app-design" });
    entry.appendChild(credit);
    credit.x = 24;
    credit.y = 809;
  }
  page.selection = [entry];
  figma.viewport.scrollAndZoomIntoView(page.children.filter((node) => /^0[1-3] /.test(node.name)));
}

async function runLocalPlugin() {
  const page = figma.currentPage;
  if (!["Protótipo Android", "D-8 · Jornada revisada"].includes(page.name)) {
    figma.closePlugin("Abra a página Protótipo Android no arquivo Cota • D-8 Android.");
    return;
  }
  if (page.name === "D-8 · Jornada revisada" && ["11", "12", "13", "14", "15"].includes(page.getPluginData("reviewedJourney"))) {
    if (page.getPluginData("reviewedJourney") === "11") await finishWalletJourney(figma, page);
    if (!["14", "15"].includes(page.getPluginData("reviewedJourney"))) await addPurchaseQuantity(figma, page);
    figma.closePlugin(await addOrderTracking(figma, page));
    return;
  }
  const home = page.children.find(node => node.type === "FRAME" && node.name === "02 · Início");
  const offer = home?.findChild(node => node.type === "FRAME" && node.name === "Cotas Tesouro EUA");
  if (offer && page.selection.some(node => node === home || node === offer)) {
    figma.closePlugin(await refineInvestmentCard(figma, home, offer));
    return;
  }
  const entry = page.children.find((node) => node.type === "FRAME" && node.name === "01 · Entrada");
  if (entry || page.name === "D-8 · Jornada revisada") {
    await buildReviewedJourney(figma);
    await updateWalletJourney(figma, figma.currentPage);
    if (!["14", "15"].includes(figma.currentPage.getPluginData("reviewedJourney"))) {
      await addPurchaseQuantity(figma, figma.currentPage);
    }
    figma.closePlugin(await addOrderTracking(figma, figma.currentPage));
    return;
  }
  const source = page.children.find((node) => node.type === "INSTANCE" && node.name === "Button");
  if (!source || page.children.length !== 1) {
    figma.closePlugin("Use a página que contém apenas a instância Button do checkout.");
    return;
  }
  await buildAndroid(figma, { primary: source.id }, page);
  const baselineEntry = page.children.find(node => node.name === "01 · Entrada");
  await reviseJourney(figma, page, baselineEntry);
  await repairTextSpacing(page);
  await buildReviewedJourney(figma);
  await updateWalletJourney(figma, figma.currentPage);
  if (!["14", "15"].includes(figma.currentPage.getPluginData("reviewedJourney"))) {
    await addPurchaseQuantity(figma, figma.currentPage);
  }
  figma.closePlugin(await addOrderTracking(figma, figma.currentPage));
}

async function refineInvestmentCard(figma, screen, card) {
  const fonts = {
    regular: { family: "Roboto", style: "Regular" },
    medium: { family: "Roboto", style: "Medium" },
    bold: { family: "Roboto", style: "Bold" },
  };
  await Promise.all(Object.values(fonts).map(font => figma.loadFontAsync(font)));

  const paint = (r, g, b) => [{ type: "SOLID", color: { r: r / 255, g: g / 255, b: b / 255 } }];
  const green = paint(23, 77, 66);
  const mint = paint(224, 241, 232);
  const white = paint(255, 255, 255);

  function setText(parent, name, characters, x, y, width, size, lineHeight, weight, fills) {
    let node = parent.findChild(layer => layer.type === "TEXT" && layer.name === name);
    if (!node) {
      node = figma.createText();
      parent.appendChild(node);
    }
    node.fontName = fonts[weight];
    node.fontSize = size;
    node.lineHeight = { unit: "PIXELS", value: lineHeight };
    node.fills = fills;
    node.resize(width, lineHeight);
    node.characters = characters;
    node.name = name;
    node.textAutoResize = "HEIGHT";
    node.x = x;
    node.y = y;
    return node;
  }

  const originalDescription = "Carteira simulada de títulos do Tesouro dos Estados Unidos.";
  // Retain the original editable layers and replace only their visual hierarchy.
  for (const name of ["Divisor", "US$ 10,00 por cota"]) {
    const legacyLayer = card.findChild(node => node.name === name);
    if (legacyLayer) legacyLayer.visible = false;
  }
  const badge = setText(card, "Investimento fictício", "Investimento fictício", 20, 20, 305, 14, 20, "medium", mint);
  const title = setText(card, "Cotas Tesouro EUA", "Cotas Tesouro EUA", 20, badge.y + badge.height + 12, 305, 27, 34, "bold", white);
  const description = setText(card, originalDescription, "Carteira simulada de títulos do Tesouro dos EUA.",
    20, title.y + title.height + 8, 305, 16, 24, "regular", mint);

  let summary = card.findChild(node => node.name === "Preço e forma de pagamento");
  if (!summary) {
    summary = figma.createFrame();
    summary.name = "Preço e forma de pagamento";
    card.appendChild(summary);
  }
  summary.x = 20;
  summary.y = Math.ceil(description.y + description.height + 20);
  summary.fills = mint;
  summary.cornerRadius = 14;
  const priceLabel = setText(summary, "Preço por cota", "Preço por cota", 14, 12, 150, 13, 18, "medium", green);
  const price = setText(summary, "US$ 10,00", "US$ 10,00", 14, priceLabel.y + priceLabel.height + 4, 150, 25, 30, "bold", green);
  const pixLabel = setText(summary, "Pagamento", "Pagamento", 181, 12, 108, 13, 18, "medium", green);
  const pix = setText(summary, "Pix em reais", "Pix em reais", 181, pixLabel.y + pixLabel.height + 7, 108, 16, 22, "bold", green);
  summary.resize(305, Math.ceil(price.y + price.height + 12));
  let divider = summary.findChild(node => node.name === "Divisor");
  if (!divider) {
    divider = figma.createRectangle();
    divider.name = "Divisor";
    summary.appendChild(divider);
  }
  divider.fills = paint(166, 197, 182);
  divider.resize(1, summary.height - 24);
  divider.x = 167;
  divider.y = 12;

  card.fills = green;
  card.cornerRadius = 24;
  card.resize(345, Math.ceil(summary.y + summary.height + 20));
  card.y = 268;
  const nextAction = screen.children.filter(node => node.visible && node.getPluginData("buttonRole"))
    .sort((a, b) => a.y - b.y)[0];
  const valid = card.y + card.height + 24 <= (nextAction?.y ?? screen.height) &&
    pix.x + pix.width <= summary.width && pix.y + pix.height <= summary.height;
  screen.parent.selection = [card];
  figma.viewport.scrollAndZoomIntoView([screen]);
  return valid ? "Cartão atualizado · preço e Pix revisados · rodapé preservado" :
    "Cartão atualizado · confira o espaço até o rodapé";
}

if (typeof figma !== "undefined") {
  runLocalPlugin().catch((error) => figma.closePlugin(`Não foi possível gerar o fluxo. ${error?.message ?? String(error)}`));
}

async function reviseJourney(figma, page, entry) {
  const fonts = ["Regular", "Medium", "Bold"].map(style => ({family:"Roboto", style}));
  await Promise.all(fonts.map(font => figma.loadFontAsync(font)));
  const fill = (r,g,b) => [{type:"SOLID",color:{r:r/255,g:g/255,b:b/255}}];
  const ink = fill(23,42,41), green = fill(23,77,66), mint = fill(224,241,232);
  const paper = fill(250,250,247), white = fill(255,255,255);
  function frame(parent,name,x,y,w,h,paint,radius=0) {
    const n=figma.createFrame(); parent.appendChild(n); n.name=name;
    n.resize(w,h); n.x=x; n.y=y; n.fills=paint; n.cornerRadius=radius; return n;
  }
  function label(parent,value,x,y,w,size=16,weight=0,paint=ink) {
    const n=figma.createText(); parent.appendChild(n); n.fontName=fonts[weight];
    n.fontSize=size; n.lineHeight={unit:"PIXELS",value:Math.ceil(size*1.35)};
    n.textAutoResize="HEIGHT"; n.resize(w,24); n.characters=value; n.name=value;
    n.fills=paint; n.x=x; n.y=y; return n;
  }
  function link(button,dest) {
    return button.setReactionsAsync([{trigger:{type:"ON_CLICK"},actions:[{type:"NODE",
      destinationId:dest.id,navigation:"NAVIGATE",transition:null}]}]);
  }
  const pages = {};
  for(const n of page.children) pages[n.name.split(" · ")[0]]=n;
  const additions = [
    ["A1","Entrar por e-mail","Acesso por e-mail","Qual é seu e-mail?","Neste teste, use o perfil da Luiza.","E-mail do perfil de teste","luiza@example.com","Enviar código de teste","A2","Voltar","01"],
    ["A2","Verificar código","Acesso por e-mail","Confira seu e-mail","Enviamos um código para luiza@example.com. Ele vale por 5 minutos.","Código de teste","4  8  2  6  1  0","Confirmar código","02","Testar código vencido","A3"],
    ["A3","Código vencido","Acesso por e-mail","O código venceu","Solicite outro código para continuar com o mesmo e-mail.","Seu investimento","Solicitar outro código preserva seu saldo.","Receber novo código","A2","Voltar ao acesso","01"],
    ["A4","Entrar pelo aparelho","Acesso pelo aparelho","Desbloqueie seu Android","Use a impressão digital ou o PIN cadastrado no aparelho.","Chave de acesso","Cota · Perfil de Luiza","Simular desbloqueio","02","Usar meu e-mail","A1"],
    ["B1","Escolher cenário","Explorar a demonstração","O que deseja testar?","Escolha uma situação para acompanhar a resposta do app.","Compra padrão","Pix de R$ 500 por 10 cotas.","Testar Pix pendente","B2","Ver outros cenários","B3"],
    ["B2","Pix sem confirmação","Pedido D8-001","O Pix ainda está pendente","As cotas serão registradas quando o pagamento for confirmado.","Saldo deste pedido","0 cotas emitidas","Simular confirmação","06","Voltar aos cenários","B1"],
    ["B3","Outros cenários","Explorar a demonstração","Mais situações","Veja como o app explica problemas de pagamento e de acesso.","Resgate protegido","Compare o limite diário com o valor solicitado.","Testar limite de resgate","C1","Testar aviso de Pix repetido","B4"],
    ["B4","Aviso repetido","Pedido D8-001","Pagamento já registrado","Recebemos duas confirmações do mesmo Pix. Seu pedido continua único.","Total recebido","10 cotas · Um Pix de R$ 500","Conferir recibo","07","Voltar aos cenários","B1"],
    ["C1","Limite de resgate","Proteção da conta","Limite diário atingido","Você solicitou R$ 500. Seu limite disponível hoje é R$ 300.","Cotas preservadas","As 10 cotas continuam na carteira.","Voltar à carteira","08","Comparar cenários","B1"],
    ["C2","Recuperar acesso","Recuperação de acesso","Trocou de aparelho?","Use uma segunda chave cadastrada para acessar a mesma conta.","Chave de reserva","Demonstração com uma credencial já cadastrada.","Simular uso da segunda chave","08","Voltar ao acesso","01"]
  ];
  const isNew = !entry.getPluginData("journeyV2");
  for(const [i,[key,name]] of additions.entries()){
    if(!pages[key]) pages[key]=frame(page,key+" · "+name,(i%5)*441,(3+Math.floor(i/5))*920,393,852,paper);
  }
  const links=[];
  function action(parent,value,target,y,primary=false){
    let box=parent.findChild(n=>n.name===value && n.type==="FRAME");
    if(!box){
      box=frame(parent,value,24,y,345,52,primary?green:paper,16);
      if(!primary) box.strokes=fill(181,199,190);
      const t=label(box,value,8,14,329,16,1,primary?white:green);
      t.textAlignHorizontal="CENTER";
    }
    box.setPluginData("buttonRole",primary?"primary":"secondary");
    links.push([box,pages[target]]);
  }
  for(const [key,name,section,title,body,cardTitle,detail,cta,to,other,otherTo] of additions){
    const n=pages[key];
    if(!n.children.length){
      for(const child of entry.children.filter(c=>["9:41","Sinal","Bateria","Terminal da bateria","Navegação por gestos do Android"].includes(c.name))){
        const clone=child.clone(); n.appendChild(clone); clone.x=child.x; clone.y=child.y;
      }
      label(n,section,24,56,345,16,1,green);
      const h=label(n,title,24,120,345,32,2);
      const desc=label(n,body,24,h.y+h.height+12,345,18);
      const card=frame(n,cardTitle,24,desc.y+desc.height+32,345,136,mint,20);
      label(card,cardTitle,20,20,305,15,1,green); label(card,detail,20,52,305,18,1);
    }
    action(n,cta,to,744,true); action(n,other,otherTo,680);
  }
  if(isNew){
    for(const n of entry.children){
      if(["Do Pix à cota","Cotas Tesouro EUA","Entrar na demonstração","Demonstração com valores fictícios"].includes(n.name) || n.name.startsWith("Experimente comprar")) n.visible=false;
    }
    const art=frame(entry,"Lina acenando · Hacklab Glina",24,112,345,216,mint,24);
    const picture=figma.createRectangle(); art.appendChild(picture); picture.resize(210,200);
    picture.x=68; picture.y=8;
    const base64=__html__.match(/base64,([^"]+)/)[1];
    picture.fills=[{type:"IMAGE",scaleMode:"FIT",imageHash:figma.createImage(figma.base64Decode(base64)).hash}];
    label(entry,"Entre na sua conta",24,360,345,32,2);
    label(entry,"Acompanhe suas cotas e invista com Pix.",24,416,345,18);
    for(const screen of page.children.filter(n=>/^0|^1/.test(n.name))){
      for(const wrap of screen.children.filter(n=>n.type==="FRAME" && n.height===52 && n.width===345)){
        const instance=wrap.findChild(n=>n.type==="INSTANCE");
        if(instance){instance.resize(345,48); instance.x=0; instance.y=2;}
      }
    }
    for(const key of ["05","05b"]){
      const description=pages[key].findChild(n=>n.type==="TEXT" && n.characters.startsWith("Use o código"));
      if(description) description.characters="Confira o pedido e simule o pagamento abaixo.";
      const block=pages[key].findChild(n=>n.name==="Pix copia e cola");
      const code=block.findChild(n=>n.type==="TEXT" && n.y>30);
      if(code) code.characters=key==="05"?"PIX-DEMO-D8-001 · R$ 500,00":"PIX-DEMO-D8-001 · Cópia simulada";
    }
    entry.setPluginData("journeyV2","1");
  }
  action(entry,"Entrar com meu aparelho","A4",552,true);
  action(entry,"Entrar com e-mail","A1",616);
  action(entry,"Recuperar acesso","C2",680);
  action(entry,"Explorar demonstração","02",744);
  action(pages["02"],"Escolher cenário de teste","B1",680);
  const verify = pages.A2;
  if (!verify.getPluginData("verificationLayout")) {
    const preserved = new Set(["9:41","Sinal","Bateria","Terminal da bateria","Navegação por gestos do Android","Confirmar código","Testar código vencido"]);
    for (const child of verify.children) {
      if (!preserved.has(child.name)) child.visible = false;
    }
    label(verify,"Acesso por e-mail",24,56,345,16,1,green);
    label(verify,"Confirme seu acesso",24,116,345,32,2);
    label(verify,"E-mail usado nesta demonstração",24,181,345,16);
    label(verify,"luiza@example.com",24,211,345,18,1);
    label(verify,"Código de 6 dígitos",24,284,345,16,1);
    for (const [i,digit] of Array.from("482610").entries()) {
      const cell = frame(verify,"Dígito "+(i+1),24+i*58,320,53,60,white,12);
      cell.strokes = fill(150,177,164);
      const numeral = label(cell,digit,0,12,53,26,1);
      numeral.textAlignHorizontal = "CENTER";
    }
    label(verify,"O código de teste já está preenchido e vale por 5 minutos.",24,399,345,16);
    verify.setPluginData("verificationLayout","1");
  }
  action(verify,"Alterar e-mail","A1",484);
  await Promise.all(links.map(([button,target])=>link(button,target)));
  for (const [key, , , title, body, cardTitle] of additions) {
    const screen=pages[key];
    const find=name=>screen.findChild(n=>n.visible && n.name===name);
    if (key==="A2") {
      const heading=find("Confirme seu acesso");
      const subtitle=find("E-mail usado nesta demonstração");
      const address=find("luiza@example.com");
      const codeLabel=find("Código de 6 dígitos");
      const note=find("O código de teste já está preenchido e vale por 5 minutos.");
      subtitle.y=heading.y+heading.height+12;
      address.y=subtitle.y+subtitle.height+8;
      codeLabel.y=address.y+address.height+28;
      const codeTop=codeLabel.y+codeLabel.height+8;
      for (const digit of screen.children.filter(n=>n.name.startsWith("Dígito "))) digit.y=codeTop;
      note.y=codeTop+60+16;
    } else {
      const heading=find(title), card=find(cardTitle);
      const retryMessage="Solicite um novo código para luiza@example.com.";
      const subtitle=find(body) || find(retryMessage);
      heading.textAutoResize="HEIGHT";
      subtitle.textAutoResize="HEIGHT";
      if (key==="A3") subtitle.characters=retryMessage;
      subtitle.y=heading.y+heading.height+12;
      card.y=subtitle.y+subtitle.height+24;
      const [caption,detail]=card.children.filter(n=>n.type==="TEXT").sort((a,b)=>a.y-b.y);
      caption.textAutoResize="HEIGHT";
      detail.textAutoResize="HEIGHT";
      detail.y=caption.y+caption.height+8;
      card.resize(card.width,detail.y+detail.height+20);
    }
  }
  const secondaryLabels = new Set(["Copiar código Pix","Código copiado","Simular atraso na rede","Voltar ao início","Ver detalhes do registro","Cancelar"]);
  const muted = fill(77,95,98), outline = fill(135,158,148), amber = fill(246,235,203);
  for (const screen of Object.values(pages)) {
    screen.fills=paper;
    const warning = /^(06a|A3|B2|C1) ·/.test(screen.name);
    const heading = screen.children.find(n=>n.visible && n.type==="TEXT" && n.fontSize>=32);
    const description = heading && screen.children.filter(n=>n.visible && n.type==="TEXT" && n.y>heading.y).sort((a,b)=>a.y-b.y)[0];
    if (heading) heading.fills=ink;
    if (description) description.fills=muted;
    for (const box of screen.children.filter(n=>n.visible && n.type==="FRAME" && n.width===345)) {
      if (box.height!==52) {
        if (box.name==="Cotas Tesouro EUA") box.fills=green;
        else if (box.name==="E-mail do perfil de teste") {
          box.fills=white;
          box.strokes=outline;
        }
        else if (box.children.some(n=>n.type==="TEXT")) box.fills=warning?amber:mint;
        continue;
      }
      const role=box.getPluginData("buttonRole") || (secondaryLabels.has(box.name)?"secondary":"primary");
      box.setPluginData("buttonRole",role);
      const primary=role==="primary";
      box.fills=primary?green:paper;
      box.strokes=primary?[]:outline;
      box.strokeWeight=1;
      box.cornerRadius=16;
      const instance=box.findChild(n=>n.type==="INSTANCE");
      if(instance) {
        for(const layer of [instance,...instance.findAll(n=>n.type!=="TEXT")]){
          if("fills" in layer) layer.fills=[];
          if("strokes" in layer) layer.strokes=[];
        }
      }
      const caption=box.findOne(n=>n.type==="TEXT");
      if(caption) {
        caption.fontName=fonts[1];
        caption.fontSize=16;
        caption.lineHeight={unit:"PIXELS",value:22};
        caption.fills=primary?white:green;
        caption.textAlignHorizontal="CENTER";
        if(caption.parent===box) caption.y=15;
      }
    }
  }
  page.selection=[pages.A1]; figma.viewport.scrollAndZoomIntoView([pages.A1,pages.A2,pages.A3]);
}

// Measure visible labels after fonts load, in each frame's own coordinate system.
async function repairTextSpacing(page) {
  const screens = page.children.filter(n => n.type === "FRAME");
  function visibleTexts(parent) {
    const result = [];
    for (const child of parent.children) {
      if (!child.visible) continue;
      if (child.type === "TEXT") result.push(child);
      else if ("children" in child) result.push(...visibleTexts(child));
    }
    return result;
  }
  const fonts = new Map();
  for (const screen of screens) for (const t of visibleTexts(screen)) {
    for (const f of t.getRangeAllFontNames(0,t.characters.length))
      fonts.set(JSON.stringify(f),f);
  }
  await Promise.all([...fonts.values()].map(f => figma.loadFontAsync(f)));
  function overlapX(a,b) {
    return Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>1;
  }
  function space(parent,screen) {
    const children = parent.children.filter(n=>n.visible);
    for (const n of children) {
      if (n.type==="FRAME" && n.layoutMode==="NONE") space(n,screen);
    }
    const blocks=children.filter(n=>n.type==="TEXT" || (n.type==="FRAME" && visibleTexts(n).length));
    blocks.sort((a,b)=>a.y-b.y || a.x-b.x);
    for (let i=1;i<blocks.length;i++) {
      const b=blocks[i];
      for (const a of blocks.slice(0,i)) {
        if (!overlapX(a,b)) continue;
        const needed=a.y+a.height+(parent===screen?8:5);
        if (b.y < needed) b.y=needed;
      }
    }
    if (parent!==screen && blocks.length && parent.height>64) {
      const bottom=Math.max(...blocks.map(n=>n.y+n.height));
      if (bottom+12>parent.height) parent.resize(parent.width,bottom+12);
    }
  }
  const issues=[];
  let aligned = 0;
  let footers = 0;
  const centeredScreens = new Set(["A1","A2","A3","A4","B1","B2","B3","B4","C1","C2","06b","10","11"]);
  for (const screen of screens) {
    const buttons=screen.children.filter(n=>n.visible && n.getPluginData("buttonRole"));
    // The main action sits closest to the Android gesture area on task screens.
    if (!screen.name.startsWith("01 ·")) {
      const priority=button=>button.getPluginData("buttonRole")==="primary"?2:
        button.name==="Testar código vencido"?0:1;
      buttons.sort((a,b)=>priority(a)-priority(b) || a.y-b.y);
    } else {
      buttons.sort((a,b)=>a.y-b.y);
    }
    const footerBottom=screen.height-56;
    let nextBottom=footerBottom;
    for (const button of [...buttons].reverse()) {
      button.y=nextBottom-button.height;
      nextBottom=button.y-12;
    }
    const labelsByPosition = screen.children.filter(n=>n.visible && n.type==="TEXT").sort((a,b)=>a.y-b.y);
    const titleIndex = labelsByPosition.findIndex(n=>n.fontSize>=32);
    const title = labelsByPosition[titleIndex];
    const subtitle = title && labelsByPosition[titleIndex+1];
    if (subtitle) {
      title.fontSize=32;
      title.lineHeight={unit:"PIXELS",value:40};
      title.textAutoResize="HEIGHT";
      subtitle.fontSize=16;
      subtitle.lineHeight={unit:"PIXELS",value:24};
      subtitle.textAutoResize="HEIGHT";
      subtitle.y=title.y+title.height+12;
    }
    space(screen,screen);
    const body=title ? screen.children.filter(n=>n.visible && n.y>=title.y &&
      n.name!=="Navegação por gestos do Android" &&
      !n.name.startsWith("Botão adaptado do kit") && !buttons.includes(n)) : [];
    if (body.length && buttons.length && centeredScreens.has(screen.name.split(" · ")[0])) {
      const bodyHeight=Math.max(...body.map(n=>n.y+n.height))-title.y;
      const available=buttons[0].y-32-112;
      const top=112+Math.round(Math.max(0,available-bodyHeight)*0.45);
      const offset=top-title.y;
      for (const layer of body) layer.y+=offset;
    }
    if (buttons.length && buttons.at(-1).y+buttons.at(-1).height===footerBottom &&
        body.every(n=>n.y+n.height<=buttons[0].y-12)) footers++;
    if (subtitle && Math.abs(subtitle.y-title.y-title.height-12)<0.1) aligned++;
    const labels=visibleTexts(screen).map(n=>n.absoluteBoundingBox).filter(Boolean);
    for(let i=0;i<labels.length;i++) for(const b of labels.slice(i+1)) {
      const a=labels[i];
      if(overlapX(a,b) && Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>1)
        issues.push(screen.name);
    }
  }
  return footers+"/"+screens.length+" rodapés · "+aligned+"/"+screens.length+" cabeçalhos · "+issues.length+" sobreposições "+[...new Set(issues)].join(", ");
}

async function buildReviewedJourney(figma) {
  const name = "D-8 · Jornada revisada";
  const existing = figma.root.children.find(page => page.name === name &&
    ["2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"].includes(page.getPluginData("reviewedJourney")));
  const revision = existing?.getPluginData("reviewedJourney");
  if (["11", "12", "13", "14", "15"].includes(revision)) {
    await figma.setCurrentPageAsync(existing);
    return existing.findAll(node => node.type === "FRAME" && node.parent.type === "SECTION").length;
  }
  const paint = (r, g, b) => [{ type: "SOLID", color: { r: r / 255, g: g / 255, b: b / 255 } }];
  const pending = paint(150, 100, 29);
  const passkeyHint = "Use o desbloqueio do aparelho.";
  const welcomeLayout = { artY: 112, artHeight: 330, headingY: 477, resumeY: 597, otherY: 663 };

  function strengthenPendingMarkers(screen) {
    const panel = screen.findChild(child => child.type === "FRAME" && child.name === "Etapas do pedido");
    if (!panel) return;
    for (const marker of panel.children) {
      if (marker.type !== "FRAME" || marker.width !== 13) continue;
      const oldColor = marker.fills[0]?.color;
      if (!oldColor || Math.abs(oldColor.r - 246 / 255) > 0.005) continue;
      marker.fills = [];
      marker.strokes = pending;
      marker.strokeWeight = 2;
    }
  }

  if (["7", "8", "9", "10"].includes(revision)) {
    await figma.setCurrentPageAsync(existing);
    const access = existing.findChild(node => node.type === "SECTION" && node.name === "Início de sessão");
    const welcome = access.findChild(node => node.type === "FRAME" && node.name.startsWith("01 · "));
    if (revision === "7") {
      const choice = access.findChild(node => node.type === "FRAME" && node.name.startsWith("L1 · "));
      const option = choice.findChild(node => node.type === "FRAME" && node.name === "Usar chave de acesso");
      const hint = option.findChild(node => node.type === "TEXT" && node.characters === "Confirme com o desbloqueio do aparelho.");
      if (hint) {
        await figma.loadFontAsync(hint.fontName);
        hint.characters = passkeyHint;
        option.resize(option.width, Math.max(option.height, hint.y + hint.height + 14));
      }
    }
    if (revision === "7" || revision === "8") alignWelcome(welcome);
    if (revision !== "10") {
      for (const screen of access.children.filter(node => /^(E[12]|L[23]) · /.test(node.name))) {
        alignAccessActions(screen);
      }
      existing.setPluginData("reviewedJourney", "10");
    }
    existing.selection = [welcome];
    figma.viewport.scrollAndZoomIntoView([access]);
    return existing.children.filter(node => node.type === "FRAME").length + access.children.length;
  }

  const fonts = Object.fromEntries(["Regular", "Medium", "Bold"].map(style => [style, { family: "Roboto", style }]));
  await Promise.all(Object.values(fonts).map(font => figma.loadFontAsync(font)));
  const paper = paint(250, 250, 247);
  const white = paint(255, 255, 255);
  const ink = paint(23, 42, 41);
  const muted = paint(77, 95, 98);
  const green = paint(23, 77, 66);
  const mint = paint(224, 241, 232);
  const amber = paint(246, 235, 203);
  const line = paint(211, 225, 217);
  const forest = paint(16, 61, 53);
  const softMint = paint(198, 230, 214);
  const controlOutline = paint(105, 132, 120);
  const width = 393;
  const height = 852;
  const inset = 24;
  const contentWidth = width - inset * 2;
  const screens = new Map();
  const links = [];
  const sourcePage = figma.currentPage;
  const baseline = figma.root.children.find(page => page.name === "Protótipo Android");
  if (baseline && baseline !== sourcePage) await baseline.loadAsync();
  const baselineEntry = baseline?.findChild(node => node.type === "FRAME" && node.name === "01 · Entrada");
  const originalArt = baselineEntry?.findOne(node => node.type === "RECTANGLE" &&
    Array.isArray(node.fills) && node.fills.some(fill => fill.type === "IMAGE"));
  const page = existing ?? figma.createPage();
  page.name = name;
  const illustration = typeof __html__ === "string" && __html__.match(/base64,([^"]+)/);
  await figma.setCurrentPageAsync(page);
  const originalLayers = new Set(page.children);
  const originalFrames = new Map([...originalLayers]
    .filter(node => node.type === "FRAME" && /^(0[1-9]|03a|1[01]|A[1-6]|E[12]) · /.test(node.name))
    .map(node => [node.name.split(" · ")[0], node]));
  const replacedFrames = new Map();
  const updatedScreens = [];
  const accessKeys = ["01", "L1", "E1", "E2", "L2", "L3"];
  let accessSection;
  const previousPositions = new Map();

  function place(parent, node, x, y) {
    parent.appendChild(node);
    node.x = x;
    node.y = y;
    return node;
  }

  function frame(parent, label, x, y, w, h, fills = [], radius = 0) {
    const node = figma.createFrame();
    node.name = label;
    node.resize(w, h);
    node.fills = fills;
    node.cornerRadius = radius;
    node.clipsContent = false;
    return place(parent, node, x, y);
  }

  function text(parent, value, x, y, w, { size = 16, face = "Regular", color = ink, align = "LEFT" } = {}) {
    const node = figma.createText();
    node.fontName = fonts[face];
    node.fontSize = size;
    node.lineHeight = { unit: "PIXELS", value: Math.round(size * 1.3) };
    node.fills = color;
    node.textAlignHorizontal = align;
    node.resize(w, 20);
    node.characters = value;
    node.textAutoResize = "HEIGHT";
    return place(parent, node, x, y);
  }

  function rowLabel(top, title, description) {
    const band = figma.createRectangle();
    band.name = title;
    band.fills = green;
    band.cornerRadius = 14;
    band.resize(970, 92);
    place(page, band, 0, top - 147);
    text(page, title, 24, top - 134, 900, { size: 28, face: "Bold", color: white });
    text(page, description, 24, top - 93, 900, { size: 17, color: mint });
  }

  function navigate(node, target, delaySeconds) {
    const trigger = delaySeconds ? { type: "AFTER_TIMEOUT", timeout: delaySeconds } : { type: "ON_CLICK" };
    links.push({ node, target, trigger });
  }

  function screen(key, title, section, column, top, back, dark = false) {
    const label = `${key} · ${title}`;
    const background = dark ? forest : paper;
    const chrome = dark ? softMint : ink;
    const node = originalFrames.get(key) ?? frame(page, label, column * 443, top, width, height, background);
    if (originalFrames.has(key)) {
      replacedFrames.set(node, { name: node.name, fills: node.fills, children: new Set(node.children) });
      node.name = label;
      node.fills = background;
    }
    node.clipsContent = true;
    screens.set(key, node);
    updatedScreens.push(node);
    text(node, "9:41", inset, 15, 56, { size: 13, face: "Medium", color: chrome });
    for (let index = 0; index < 4; index++) {
      frame(node, "Sinal", 331 + index * 4, 26 - index * 2, 2, 3 + index * 2, chrome, 1);
    }
    frame(node, "Bateria", 353, 19, 16, 9, chrome, 2);
    frame(node, "Navegação do Android", 128, 832, 137, 4, chrome, 2);
    if (back) {
      const control = frame(node, "Voltar", 12, 40, 48, 48);
      text(control, "‹", 0, 4, 48, { size: 27, face: "Medium", color: green, align: "CENTER" });
      navigate(control, back);
    }
    if (section) text(node, section, back ? 62 : inset, 53, 280, { size: 15, face: "Bold", color: green });
    return node;
  }

  function heading(node, title, description, y = 108) {
    const label = text(node, title, inset, y, contentWidth, { size: 32, face: "Bold" });
    if (!description) return y + label.height + 24;
    const body = text(node, description, inset, y + label.height + 10, contentWidth, { size: 17, color: muted });
    return body.y + body.height + 24;
  }

  function notice(node, y, title, description, fills = mint) {
    const panel = frame(node, title, inset, y, contentWidth, 48, fills, 14);
    const label = text(panel, title, 16, 15, contentWidth - 32, { face: "Bold" });
    const body = text(panel, description, 16, label.y + label.height + 5, contentWidth - 32, { color: muted });
    panel.resize(contentWidth, body.y + body.height + 16);
    return y + panel.height + 20;
  }

  function rows(node, y, values) {
    for (const [label, value] of values) {
      frame(node, "Divisor", inset, y, contentWidth, 1, line);
      const left = text(node, label, inset, y + 12, 154, { size: 15, color: muted });
      const right = text(node, value, inset + 162, y + 12, contentWidth - 162, { face: "Medium", align: "RIGHT" });
      y += Math.max(left.height, right.height) + 24;
    }
    return y + 12;
  }

  function actions(node, ...buttons) {
    let y = 744 - (buttons.length - 1) * 64;
    for (const [label, target, secondary] of buttons) {
      const fill = target ? (secondary ? paper : green) : paint(224, 232, 227);
      const button = frame(node, label, inset, y, contentWidth, 52, fill, 14);
      if (secondary) button.strokes = controlOutline;
      button.setPluginData("reviewedAction", "1");
      text(button, label, 8, 15, contentWidth - 16, { face: "Bold", color: target ? (secondary ? green : white) : muted, align: "CENTER" });
      if (target) navigate(button, target);
      y += 64;
    }
  }

  function status(node, y, steps) {
    const panel = frame(node, "Etapas do pedido", inset, y, contentWidth, 120, white, 14);
    panel.strokes = line;
    for (const [index, [label, value, done]] of steps.entries()) {
      const top = 15 + index * 54;
      const marker = frame(panel, label, 16, top + 5, 13, 13, done ? green : [], 7);
      if (!done) {
        marker.strokes = pending;
        marker.strokeWeight = 2;
      }
      text(panel, label, 40, top, contentWidth - 56, { face: "Bold" });
      text(panel, value, 40, top + 22, contentWidth - 56, { size: 15, color: muted });
    }
    return y + panel.height + 20;
  }

  function alignWelcome(node) {
    const layer = name => node.findChild(child => child.name === name);
    const art = layer("Ilustração de abertura");
    art.y = welcomeLayout.artY;
    art.resize(art.width, welcomeLayout.artHeight);
    const halo = art.findChild(child => child.name === "Disco de fundo");
    halo.resize(286, 286);
    halo.x = 82;
    const ring = art.findChild(child => child.name === "Contorno do disco");
    ring.resize(290, 290);
    ring.x = 57;
    const picture = art.findChild(child => child.name === "Lina acenando");
    if (picture) {
      picture.resize(221, 322);
      picture.x = 96;
    }
    const title = layer("Bem-vinda");
    title.y = welcomeLayout.headingY;
    layer("Acompanhe suas cotas e resgates.").y = title.y + title.height + 8;
    layer("Continuar como Luiza Moya").y = welcomeLayout.resumeY;
    layer("Entrar com outra conta").y = welcomeLayout.otherY;
  }

  function alignAccessActions(screen) {
    const controls = screen.children.filter(node => node.getPluginData("reviewedAction") === "1");
    for (const [index, control] of controls.entries()) {
      control.y = 655 - (controls.length - 1 - index) * 64;
    }
  }

  function welcome() {
    const node = screen("01", "Boas-vindas", "", 0, 0, null, true);
    const mark = frame(node, "Símbolo de Lina", 24, 55, 38, 38, softMint, 12);
    frame(mark, "Haste", 11, 8, 5, 21, forest, 2.5);
    frame(mark, "Base", 11, 24, 16, 5, forest, 2.5);
    frame(mark, "Ponto", 23, 11, 6, 6, forest, 3);
    text(node, "Lina", 73, 51, 200, { size: 34, face: "Bold", color: white });

    const hero = frame(node, "Ilustração de abertura", 0, welcomeLayout.artY, width, welcomeLayout.artHeight);
    hero.clipsContent = true;
    const halo = figma.createEllipse();
    halo.name = "Disco de fundo";
    halo.resize(286, 286);
    halo.fills = paint(26, 83, 72);
    place(hero, halo, 82, 17);
    const ring = figma.createEllipse();
    ring.name = "Contorno do disco";
    ring.resize(290, 290);
    ring.fills = [];
    ring.strokes = paint(73, 126, 107);
    ring.strokeWeight = 1;
    place(hero, ring, 57, 34);
    if (originalArt || illustration) {
      const picture = figma.createRectangle();
      picture.name = "Lina acenando";
      picture.resize(221, 322);
      picture.fills = originalArt ? originalArt.fills : [{
        type: "IMAGE", scaleMode: "FIT",
        imageHash: figma.createImage(figma.base64Decode(illustration[1])).hash,
      }];
      place(hero, picture, 96, 0);
    }

    const title = text(node, "Bem-vinda", inset, welcomeLayout.headingY, contentWidth, { size: 44, face: "Bold", color: white });
    text(node, "Acompanhe suas cotas e resgates.", inset, title.y + title.height + 8, contentWidth,
      { size: 19, color: softMint });
    const resume = frame(node, "Continuar como Luiza Moya", inset, welcomeLayout.resumeY, contentWidth, 56, softMint, 16);
    resume.setPluginData("reviewedAction", "1");
    text(resume, "Continuar como Luiza Moya", 8, 17, contentWidth - 16,
      { face: "Bold", color: forest, align: "CENTER" });
    navigate(resume, "02");
    const other = frame(node, "Entrar com outra conta", inset, welcomeLayout.otherY, contentWidth, 48, forest, 14);
    other.strokes = paint(114, 165, 145);
    other.setPluginData("reviewedAction", "1");
    text(other, "Entrar com outra conta", 8, 14, contentWidth - 16,
      { face: "Medium", color: softMint, align: "CENTER" });
    navigate(other, "L1");
  }

  function otherAccount() {
    const email = "marina@example.com";
    let node = screen("L1", "Modos de entrada", "Lina", 1, -1010, "01");
    let y = heading(node, "Como você quer entrar?", "Escolha uma forma de acessar sua conta.");
    for (const [title, description, target] of [
      ["Entrar com e-mail", "Receba um código no seu e-mail.", "E1"],
      ["Usar chave de acesso", passkeyHint, "L2"],
    ]) {
      const option = frame(node, title, inset, y, contentWidth, 80, white, 14);
      option.strokes = controlOutline;
      text(option, title, 16, 14, 270, { size: 18, face: "Bold" });
      const hint = text(option, description, 16, 43, 274, { size: 15, color: muted });
      option.resize(contentWidth, Math.max(option.height, hint.y + hint.height + 14));
      text(option, "›", 304, 23, 24, { size: 24, color: green, align: "CENTER" });
      navigate(option, target);
      y += option.height + 14;
    }

    node = screen("E1", "Entrar com e-mail", "Lina", 2, -1010, "L1");
    y = heading(node, "Qual é seu e-mail?", "Use o endereço associado à sua conta Lina.");
    const emailLabel = text(node, "E-mail", inset, y, contentWidth, { face: "Medium" });
    y += emailLabel.height + 8;
    const field = frame(node, "Campo de e-mail", inset, y, contentWidth, 54, white, 12);
    field.strokes = controlOutline;
    text(field, email, 14, 17, contentWidth - 28);
    actions(node, ["Enviar código", "E2"]);

    node = screen("E2", "Código por e-mail", "Lina", 3, -1010, "E1");
    y = heading(node, "Confirme seu e-mail", `Confira o código enviado para ${email}.`);
    for (const [index, value] of Array.from("482610").entries()) {
      const digit = frame(node, `Dígito ${index + 1}`, inset + index * 59, y, 50, 56, white, 10);
      digit.strokes = controlOutline;
      text(digit, value, 0, 15, 50, { size: 21, face: "Bold", align: "CENTER" });
    }
    actions(node, ["Voltar ao e-mail", "E1", true], ["Confirmar código", "L3"]);

    node = screen("L2", "Chave de acesso", "Lina", 4, -1010, "L1");
    y = heading(node, "Use sua chave de acesso", "Desbloqueie o aparelho para confirmar sua identidade.");
    notice(node, y, "Marina Costa", "Conta Lina");
    actions(node, ["Cancelar", "L1", true], ["Confirmar acesso", "L3"]);

    node = screen("L3", "Carteira de Marina", "Minha carteira", 5, -1010);
    y = heading(node, "Olá, Marina", "Seus investimentos aparecem aqui.");
    rows(node, y, [["Saldo de cotas", "0 cotas"]]);
    actions(node, ["Trocar de conta", "01"]);
  }

  function organizeAccess() {
    accessSection = figma.createSection();
    accessSection.name = "Início de sessão";
    accessSection.fills = paint(235, 243, 239);
    accessSection.x = -24;
    accessSection.y = -1100;
    accessSection.resizeWithoutConstraints((accessKeys.length - 1) * 443 + width + 48, height + 92);
    for (const [index, key] of accessKeys.entries()) {
      const node = screens.get(key);
      if (originalLayers.has(node)) previousPositions.set(node, { x: node.x, y: node.y });
      place(accessSection, node, 24 + index * 443, 46);
      if (/^(E[12]|L[23])$/.test(key)) alignAccessActions(node);
    }
    for (const [index, key] of ["02", "03", "03a", "04", "05"].entries()) {
      const node = screens.get(key);
      if (originalLayers.has(node)) previousPositions.set(node, { x: node.x, y: node.y });
      node.x = index * 443;
    }
  }

  function pixPayment() {
    for (const copied of [false, true]) {
      const node = screen(copied ? "03a" : "03", copied ? "Código copiado" : "Pagamento", "Pagamento",
        copied ? 3 : 2, 0, "02");
      let y = heading(node, "Pague R$ 500,00 com Pix", "Use o Pix Copia e Cola no app do seu banco.");
      y = rows(node, y, [["Pedido", "D8-001"], ["Situação", "Aguardando pagamento"]]);
      y = notice(node, y, "Pix Copia e Cola", "000201…6304");
      if (copied) {
        text(node, "Código copiado. Cole no app do seu banco.", inset, y, contentWidth, { face: "Medium", color: green });
      } else {
        const copy = frame(node, "Copiar código Pix", inset, y - 4, contentWidth, 48, paper, 12);
        copy.strokes = controlOutline;
        text(copy, "Copiar código Pix", 8, 13, contentWidth - 16, { face: "Medium", color: green, align: "CENTER" });
        navigate(copy, "03a");
      }
      actions(node, ["Acompanhar pagamento", "04"]);
    }
  }

  function buildMainJourney() {
    rowLabel(0, "Compra", "Protótipo navegável. O código Pix é ilustrativo e não recebe pagamentos.");
    welcome();
    let node = screen("02", "Oferta e revisão", "Compra", 1, 0, "01");
    let y = heading(node, "Cotas Tesouro EUA", "Cada cota representa uma parte de uma carteira de títulos do Tesouro dos Estados Unidos.");
    y = notice(node, y, "R$ 500,00 por 10 cotas", "O valor em reais pode variar com o câmbio e o preço da cota.");
    rows(node, y, [["Câmbio da compra", "US$ 1 = R$ 5,00"], ["Valor convertido", "US$ 100,00"], ["Preço por cota", "US$ 10,00"], ["Taxas", "R$ 0,00"]]);
    actions(node, ["Gerar Pix de R$ 500,00", "03"]);

    pixPayment();

    node = screen("04", "Pagamento recebido", "Pedido D8-001", 4, 0);
    y = heading(node, "Pix de R$ 500 recebido", "Estamos registrando suas 10 cotas. Você já pagou por este pedido.");
    y = status(node, y, [["Pagamento", "Confirmado", true], ["Registro das cotas", "Em andamento", false]]);
    text(node, "O recibo aparece quando o registro terminar.", inset, y, contentWidth, { color: muted });
    navigate(node, "05", 3.5);

    node = screen("05", "Recibo", "Compra concluída", 5, 0);
    y = heading(node, "10 cotas na sua carteira");
    rows(node, y, [["Pedido", "D8-001"], ["Você pagou", "R$ 500,00"], ["Investimento", "Cotas Tesouro EUA"]]);
    actions(node, ["Ver minha carteira", "06"]);

    rowLabel(1010, "Carteira e resgate", "Saldo disponível, revisão, autorização e acompanhamento do Pix de saída");
    node = screen("06", "Carteira", "Minha carteira", 0, 1010, "05");
    y = heading(node, "10 cotas disponíveis");
    rows(node, y, [["Investimento", "Cotas Tesouro EUA"], ["Valor atual estimado", "R$ 485,00"]]);
    actions(node, ["Resgatar cotas", "07"]);

    const destination = "Luiza Moya ••42";
    const redemption = [["Você resgata", "10 cotas"], ["Valor estimado", "R$ 485,00"], ["Destino do Pix", destination], ["Prazo", "Até 1 dia útil"]];
    node = screen("07", "Revisão do resgate", "Resgate", 1, 1010, "06");
    y = heading(node, "Revise seu resgate", "Confira a quantidade, o valor estimado e a conta que vai receber.");
    y = rows(node, y, redemption);
    notice(node, y, "O valor em reais pode mudar", "A estimativa depende do câmbio e do valor da cota no momento do resgate.");
    actions(node, ["Ir para autorização", "08"]);

    node = screen("08", "Autorização do resgate", "Autorização", 2, 1010, "07");
    y = heading(node, "Confirme o resgate", "Autorize com a chave de acesso do seu aparelho.");
    y = rows(node, y, redemption);
    text(node, "Você pode cancelar antes de confirmar.", inset, y, contentWidth, { color: muted });
    actions(node, ["Cancelar e revisar", "07", true], ["Autorizar resgate", "09"]);

    node = screen("09", "Resgate solicitado", "Resgate D8-R001", 3, 1010);
    y = heading(node, "Resgate solicitado", "Você pode acompanhar a chegada do Pix por aqui.");
    y = status(node, y, [["Autorização", "Confirmada", true], ["Pix do resgate", "Em processamento", false]]);
    rows(node, y, [["Cotas em resgate", "10 cotas"], ["Destino do Pix", destination], ["Prazo", "Até 1 dia útil"]]);
    actions(node, ["Acompanhar Pix do resgate", "10"]);

    node = screen("10", "Resgate pago", "Resgate D8-R001", 4, 1010);
    y = heading(node, "Pix do resgate concluído");
    rows(node, y, [["Valor recebido", "R$ 485,00"], ["Destino do Pix", destination], ["Cotas restantes", "0 cotas"]]);
    actions(node, ["Voltar à carteira", "11"]);

    node = screen("11", "Carteira após resgate", "Minha carteira", 5, 1010);
    heading(node, "0 cotas disponíveis", "Você resgatou as 10 cotas de Cotas Tesouro EUA.");
    actions(node, ["Ver comprovante do resgate", "10"]);

    rowLabel(2020, "Cenários de pagamento", "Pix sem confirmação, atraso com retomada do pedido e confirmação repetida");
    node = screen("A1", "Cenários de pagamento", "Lina", 0, 2020);
    y = heading(node, "Cenários de pagamento", "Acompanhe o pedido em três situações.");
    notice(node, y, "Mesmo pedido, dois estados", "O pagamento pode ser confirmado enquanto o registro das cotas ainda está pendente.");
    actions(node, ["Pix sem confirmação", "A2", true], ["Confirmação Pix repetida", "A6", true], ["Atraso no registro das cotas", "A3"]);

    node = screen("A2", "Pix sem confirmação", "Pedido D8-001", 1, 2020, "A1");
    y = heading(node, "Aguardando pagamento", "O Pix de R$ 500,00 ainda não foi confirmado.");
    y = status(node, y, [["Pagamento", "Pendente", false], ["Registro das cotas", "0 cotas registradas", false]]);
    text(node, "Se o valor já saiu da sua conta, acompanhe este pedido antes de tentar pagar novamente.", inset, y, contentWidth, { color: muted });
    actions(node, ["Voltar aos cenários", "A1", true], ["Consultar pagamento", "04"]);

    node = screen("A3", "Registro atrasado", "Pedido D8-001", 2, 2020, "A1");
    y = heading(node, "Pix recebido. Cotas em espera.", "Recebemos seus R$ 500,00. Suas 10 cotas ainda estão sendo registradas.");
    y = status(node, y, [["Pagamento", "Confirmado", true], ["Registro das cotas", "Aguardando a rede", false]]);
    notice(node, y, "Seu Pix já foi recebido", "Você pode sair desta tela e voltar para acompanhar o pedido D8-001.", amber);
    actions(node, ["Voltar aos cenários", "A1", true], ["Voltar ao início do app", "A4"]);

    node = screen("A4", "Retomada do pedido", "Lina", 3, 2020, "A1");
    y = heading(node, "Olá, Luiza", "Você tem uma compra em andamento.");
    y = notice(node, y, "Pedido D8-001", "Pix de R$ 500,00 recebido. Registro de 10 cotas em andamento.");
    actions(node, ["Acompanhar pedido D8-001", "A5"]);

    node = screen("A5", "Pedido reaberto", "Pedido D8-001", 4, 2020, "A4");
    y = heading(node, "Pix recebido. Cotas em espera.", "Seu pedido continua pendente de registro.");
    y = status(node, y, [["Pagamento", "Confirmado", true], ["Registro das cotas", "Aguardando a rede", false]]);
    text(node, "Acompanhe o registro por aqui até o recibo ficar disponível.", inset, y, contentWidth, { color: muted });
    actions(node, ["Consultar registro", "05"]);

    node = screen("A6", "Confirmação repetida", "Pedido D8-001", 5, 2020, "A1");
    y = heading(node, "Seu Pix já foi registrado", "Recebemos duas confirmações do mesmo pagamento.");
    y = status(node, y, [["Pagamento", "1 Pix de R$ 500,00", true], ["Registro das cotas", "10 cotas registradas", true]]);
    text(node, "O recibo e o saldo correspondem a uma única compra.", inset, y, contentWidth, { color: muted });
    actions(node, ["Voltar aos cenários", "A1", true], ["Conferir recibo D8-001", "05"]);
  }

  try {
    if (["3", "4", "5", "6"].includes(revision)) {
      for (const [key, node] of originalFrames) screens.set(key, node);
      welcome();
      if (revision === "3" || revision === "4") pixPayment();
    } else {
      buildMainJourney();
    }
    otherAccount();

    for (const screen of updatedScreens) {
      const content = screen.children.filter(child => !replacedFrames.get(screen)?.children.has(child));
      const firstAction = content.find(child => child.getPluginData("reviewedAction") === "1");
      const contentLimit = firstAction ? firstAction.y - 16 : 800;
      const collision = content.find(child => child.y >= 108 && child.y < contentLimit + 16 &&
        child.y + child.height > contentLimit);
      if (collision) throw new Error(`Conteúdo fora da área de leitura em ${screen.name}.`);
    }
    await Promise.all(links.map(({ node, target, trigger }) => {
      const destination = screens.get(target);
      if (!destination) throw new Error(`Destino desconhecido: ${target}.`);
      return node.setReactionsAsync([{
        trigger,
        actions: [{ type: "NODE", destinationId: destination.id, navigation: "NAVIGATE", transition: null }],
      }]);
    }));
    organizeAccess();
    for (const { children } of replacedFrames.values()) {
      for (const child of children) child.remove();
    }
    const originalHeadings = new Set([
      "Compra", "Entrada, oferta, Pix, acompanhamento e recibo",
      "Carteira e resgate", "Saldo disponível, revisão, autorização e acompanhamento do Pix de saída",
      "Cenários de teste", "Pix sem confirmação, atraso com retomada do pedido e confirmação repetida",
    ]);
    if (revision === "2") {
      for (const layer of originalLayers) {
        if (layer.type === "TEXT" && originalHeadings.has(layer.characters) ||
            layer.type === "RECTANGLE" && originalHeadings.has(layer.name)) layer.remove();
      }
    }
    const oldAccessHeadings = new Set(["Acesso por e-mail", "Caminho para entrar com outra conta"]);
    for (const layer of originalLayers) {
      if (layer.type === "TEXT" && oldAccessHeadings.has(layer.characters) ||
          layer.type === "RECTANGLE" && oldAccessHeadings.has(layer.name)) layer.remove();
    }
    if (["3", "4", "5"].includes(revision)) {
      for (const screen of originalFrames.values()) {
        strengthenPendingMarkers(screen);
        for (const child of screen.children) {
          if (child.type === "TEXT" && child.characters === "Cota") child.characters = "Lina";
          if (child.type !== "FRAME") continue;
          if (child.name === "Voltar" && child.width === 46) {
            child.resize(48, 48);
            child.children[0].resize(48, child.children[0].height);
          }
          if (child.name === "Campo de e-mail" || child.getPluginData("reviewedAction") === "1" && child.strokes.length) {
            child.strokes = controlOutline;
          }
        }
      }
    }
    page.selection = [screens.get("01")];
    figma.viewport.scrollAndZoomIntoView([accessSection]);
    page.setPluginData("reviewedJourney", "10");
    return screens.size;
  } catch (error) {
    if (existing) {
      for (const [node, { x, y }] of previousPositions) {
        if (node.parent === accessSection) page.appendChild(node);
        node.x = x;
        node.y = y;
      }
      for (const [screen, { name, fills, children }] of replacedFrames) {
        screen.name = name;
        screen.fills = fills;
        for (const child of screen.children.filter(child => !children.has(child))) child.remove();
      }
      for (const layer of page.children.filter(layer => !originalLayers.has(layer))) layer.remove();
    } else {
      await figma.setCurrentPageAsync(sourcePage);
      page.remove();
    }
    throw error;
  }
}

async function updateWalletJourney(figma, page) {
  if (["13", "14", "15"].includes(page.getPluginData("reviewedJourney"))) return;
  if (["11", "12"].includes(page.getPluginData("reviewedJourney"))) return finishWalletJourney(figma, page);
  if (page.name !== "D-8 · Jornada revisada" || page.getPluginData("reviewedJourney") !== "10") {
    throw new Error("Abra a jornada revisada da Lina antes de organizar a carteira.");
  }

  const access = page.findChild(node => node.type === "SECTION" && node.name === "Início de sessão");
  const screens = new Map([...page.children, ...(access?.children ?? [])]
    .filter(node => node.type === "FRAME" && node.name.includes(" · "))
    .map(node => [node.name.split(" · ")[0], node]));
  const required = ["01", "L1", "E1", "E2", "L2", "L3", "02", "03", "03a", "04", "05",
    "06", "07", "08", "09", "10", "11", "A1", "A2", "A3", "A4", "A5"];
  if (!access || required.some(key => !screens.has(key))) {
    throw new Error("As telas da jornada de origem não estão completas.");
  }
  const screen = key => screens.get(key);
  const control = (key, label) => {
    const node = screen(key).findChild(child => child.type === "FRAME" && child.name === label);
    if (!node) throw new Error(`Controle ausente em ${screen(key).name}: ${label}.`);
    return node;
  };
  const resume = control("01", "Continuar como Luiza Moya");
  const other = control("01", "Entrar com outra conta");
  const backFromOffer = control("02", "Voltar");
  const receipt = control("05", "Ver minha carteira");
  const redeem = control("07", "Ir para autorização");
  const pendingOptions = control("A1", "Pix sem confirmação");
  const unavailableOption = control("A1", "Atraso no registro das cotas");
  const repeated = control("A1", "Confirmação Pix repetida");
  const connectionNotice = screen("A3").findOne(node => node.type === "TEXT" && node.characters === "Aguardando a rede");
  if (!connectionNotice) throw new Error("Estado da rede ausente na tela de exceção.");

  const width = screen("01").width;
  const height = screen("01").height;
  const inset = 24;
  const contentWidth = width - inset * 2;
  const font = style => ({ family: "Roboto", style });
  await Promise.all(["Regular", "Medium", "Bold"].map(style => figma.loadFontAsync(font(style))));
  const fill = (r, g, b, opacity = 1) => [{ type: "SOLID", color: { r: r / 255, g: g / 255, b: b / 255 }, opacity }];
  const paper = screen("02").fills;
  const green = fill(23, 77, 66);
  const mint = fill(198, 230, 214);
  const ink = fill(23, 42, 41);
  const muted = fill(77, 95, 98);
  const line = fill(211, 225, 217);
  const white = fill(255, 255, 255);
  const systemPaper = fill(242, 245, 250);
  const systemInk = fill(27, 38, 54);
  const systemBlue = fill(30, 80, 150);
  const systemMuted = fill(70, 84, 103);

  function block(parent, name, x, y, w, h, fills = [], radius = 0) {
    const node = figma.createFrame();
    node.name = name;
    node.resize(w, h);
    node.fills = fills;
    node.cornerRadius = radius;
    parent.appendChild(node);
    node.x = x;
    node.y = y;
    return node;
  }

  function label(parent, value, x, y, w, size = 16, weight = "Regular", color = ink, align = "LEFT") {
    const node = figma.createText();
    node.fontName = font(weight);
    node.fontSize = size;
    node.lineHeight = { unit: "PIXELS", value: Math.round(size * 1.3) };
    node.fills = color;
    node.textAlignHorizontal = align;
    node.resize(w, 20);
    node.characters = value;
    node.textAutoResize = "HEIGHT";
    parent.appendChild(node);
    node.x = x;
    node.y = y;
    return node;
  }

  function reaction(action) {
    return [{ trigger: { type: "ON_CLICK" }, actions: [action] }];
  }

  function to(node, target, navigation = "NAVIGATE") {
    return node.setReactionsAsync(reaction({ type: "NODE", destinationId: target.id, navigation, transition: null }));
  }

  function renameButton(node, value) {
    node.name = value;
    node.findChild(child => child.type === "TEXT").characters = value;
  }

  const staged = [];
  function stage(key, title, fills) {
    const node = block(page, `${key} · ${title}`, -2600, staged.length * (height + 40), width, height, fills);
    staged.push(node);
    node.clipsContent = true;
    return node;
  }

  function walletChrome(node) {
    label(node, "9:41", inset, 15, 56, 13, "Medium");
    for (let index = 0; index < 4; index++) {
      block(node, "Sinal", 331 + index * 4, 26 - index * 2, 2, 3 + index * 2, ink, 1);
    }
    block(node, "Bateria", 353, 19, 16, 9, ink, 2);
    block(node, "Navegação do Android", 128, 832, 137, 4, ink, 2);
    label(node, "Minha carteira", inset, 53, contentWidth, 15, "Bold", green);
  }

  async function buildWallet(key, title, hasShares) {
    const node = stage(key, title, paper);
    walletChrome(node);
    label(node, "Olá, Luiza", inset, 108, contentWidth, 32, "Bold");
    const balance = block(node, "Saldo de cotas", inset, 174, contentWidth, 132, green, 18);
    label(balance, "Saldo de cotas", 20, 20, contentWidth - 40, 15, "Medium", mint);
    label(balance, hasShares ? "10 cotas" : "0 cotas", 20, 47, contentWidth - 40, 38, "Bold", white);
    if (hasShares) {
      label(node, "Seus investimentos", inset, 342, contentWidth, 19, "Bold");
      const holding = block(node, "Cotas Tesouro EUA", inset, 379, contentWidth, 116, white, 14);
      holding.strokes = line;
      label(holding, "Cotas Tesouro EUA", 16, 16, contentWidth - 32, 18, "Bold");
      label(holding, "Valor atual estimado", 16, 65, 175, 15, "Regular", muted);
      label(holding, "R$ 485,00", 190, 64, contentWidth - 206, 16, "Bold", ink, "RIGHT");
    } else {
      label(node, "Você ainda não tem cotas", inset, 342, contentWidth, 21, "Bold");
      label(node, "Conheça as cotas do Tesouro dos EUA para fazer seu primeiro investimento.", inset, 379,
        contentWidth, 16, "Regular", muted);
    }
    const actionText = hasShares ? "Resgatar" : "Investir";
    const action = block(node, actionText, inset, 744, contentWidth, 52, green, 14);
    label(action, actionText, 8, 15, contentWidth - 16, 16, "Bold", white, "CENTER");
    await to(action, screen(hasShares ? "07" : "02"));
    return node;
  }

  async function buildPrompt(key, title, description, destination) {
    const node = stage(key, title, fill(10, 21, 31, 0.58));
    const sheet = block(node, "Diálogo do Android", 0, 521, width, 331, systemPaper);
    sheet.topLeftRadius = 28;
    sheet.topRightRadius = 28;
    block(sheet, "Alça", (width - 32) / 2, 11, 32, 4, systemMuted, 2);
    const tab = block(sheet, "Chave de acesso", 24, 35, 40, 40, fill(218, 229, 248), 20);
    const keyRing = block(tab, "Aro da chave", 10, 13, 12, 12, [], 6);
    keyRing.strokes = systemBlue;
    keyRing.strokeWeight = 2;
    block(tab, "Haste da chave", 20, 18, 11, 2, systemBlue, 1);
    block(tab, "Dente da chave", 28, 18, 2, 5, systemBlue, 1);
    label(sheet, title, 24, 90, contentWidth, 25, "Bold", systemInk);
    label(sheet, description, 24, 132, contentWidth, 16, "Regular", systemMuted);
    const approve = block(sheet, "Confirmar", width - 24 - 142, 236, 142, 48, systemBlue, 24);
    label(approve, "Confirmar", 8, 13, 126, 16, "Bold", white, "CENTER");
    const cancel = block(sheet, "Cancelar", 24, 236, 123, 48, []);
    label(cancel, "Cancelar", 0, 13, 123, 16, "Medium", systemBlue, "CENTER");
    block(sheet, "Navegação do Android", 128, 310, 137, 4, systemInk, 2);
    await Promise.all([
      to(approve, destination),
      cancel.setReactionsAsync(reaction({ type: "CLOSE" })),
    ]);
    return node;
  }

  function replaceScreen(target, draft) {
    const previous = [...target.children];
    target.name = draft.name;
    target.fills = draft.fills;
    for (const layer of [...draft.children]) {
      const { x, y } = layer;
      target.appendChild(layer);
      layer.x = x;
      layer.y = y;
    }
    for (const layer of previous) layer.remove();
    draft.remove();
  }

  function row(name, keys, index, existing) {
    const section = existing ?? figma.createSection();
    section.name = name;
    section.fills = fill(235, 243, 239);
    section.x = -24;
    section.y = -1100 + index * 1010;
    section.resizeWithoutConstraints((keys.length - 1) * 443 + width + 48, height + 92);
    for (const [column, key] of keys.entries()) {
      const node = screen(key);
      section.appendChild(node);
      node.x = 24 + column * 443;
      node.y = 46;
    }
  }

  const empty = await buildWallet("00", "Carteira antes da compra", false);
  const funded = await buildWallet("06", "Carteira com cotas", true);
  const signIn = await buildPrompt("L0", "Confirme sua identidade", "Use a biometria ou o PIN do aparelho para entrar como Luiza Moya.", empty);
  const approveRedemption = await buildPrompt("08", "Autorize o resgate", "Use a biometria ou o PIN do aparelho para confirmar.", screen("09"));
  screens.set("00", empty);
  screens.set("L0", signIn);
  replaceScreen(screen("06"), funded);
  replaceScreen(screen("08"), approveRedemption);

  renameButton(receipt, "Ver minhas cotas");
  renameButton(redeem, "Confirmar resgate");
  renameButton(unavailableOption, "Rede indisponível");
  connectionNotice.characters = "Rede indisponível";
  screen("A3").name = "A3 · Rede indisponível";

  await Promise.all([
    to(resume, signIn, "OVERLAY"),
    to(other, screen("L1")),
    to(backFromOffer, empty),
    to(receipt, screen("06")),
    to(redeem, screen("08"), "OVERLAY"),
    to(pendingOptions, screen("A2")),
    to(unavailableOption, screen("A3")),
    to(repeated, screen("05")),
  ]);

  for (const name of ["Compra", "Carteira e resgate", "Cenários de pagamento"]) {
    const banner = page.findChild(node => node.type === "RECTANGLE" && node.name === name);
    if (!banner) continue;
    const captions = page.children.filter(node => node.type === "TEXT" && node.x === banner.x + 24 &&
      node.y >= banner.y && node.y < banner.y + banner.height);
    for (const caption of captions) caption.remove();
    banner.remove();
  }
  // A confirmação repetida usa o mesmo recibo da compra original.
  screen("A6")?.remove();
  row("Início de sessão", ["01", "L0", "L1", "E1", "E2", "L2", "L3"], 0, access);
  row("Carteira", ["00", "06", "11"], 1);
  row("Compra", ["02", "03", "03a", "04", "05"], 2);
  row("Resgate", ["07", "08", "09", "10"], 3);
  row("Exceções", ["A1", "A2", "A3", "A4", "A5"], 4);
  page.setPluginData("reviewedJourney", "11");
  page.selection = [screen("01")];
  figma.viewport.scrollAndZoomIntoView([access, screen("00"), screen("06")]);
  return finishWalletJourney(figma, page);
}

async function finishWalletJourney(figma, page) {
  const sections = ["Início de sessão", "Carteira", "Compra", "Resgate", "Exceções"];
  const screens = new Map();
  for (const name of sections) {
    const section = page.findChild(node => node.type === "SECTION" && node.name === name);
    if (!section) throw new Error(`Seção ausente: ${name}.`);
    for (const child of section.children) screens.set(child.name.split(" · ")[0], child);
  }
  const starts = [
    { nodeId: screens.get("01").id, name: "Compra · Luiza" },
    { nodeId: screens.get("06").id, name: "Resgate · Luiza" },
    { nodeId: screens.get("A1").id, name: "Exceções do Pix" },
    { nodeId: screens.get("L1").id, name: "Modos de entrada" },
  ];
  if (page.getPluginData("reviewedJourney") === "11") {
    const walletHeader = screens.get("A4").findChild(node => node.type === "TEXT" && node.characters === "Lina");
    const back = screens.get("A3").findChild(node => node.type === "FRAME" && node.name === "Voltar ao início do app");
    const backLabel = back?.findChild(node => node.type === "TEXT");
    await Promise.all([walletHeader, backLabel].filter(Boolean).map(label => figma.loadFontAsync(label.fontName)));
    if (walletHeader) walletHeader.characters = "Minha carteira";
    if (backLabel) {
      back.name = "Voltar à carteira";
      backLabel.characters = back.name;
    }
    page.flowStartingPoints = starts;
  }
  const expected = [
    ["01", "Continuar como Luiza Moya", "L0", "OVERLAY"],
    ["01", "Entrar com outra conta", "L1"],
    ["L0", "Confirmar", "00"], ["L0", "Cancelar", null, "CLOSE"],
    ["00", "Investir", "02"], ["02", "Voltar", "00"],
    ["05", "Ver minhas cotas", "06"], ["06", "Resgatar", "07"],
    ["07", "Confirmar resgate", "08", "OVERLAY"],
    ["08", "Confirmar", "09"], ["08", "Cancelar", null, "CLOSE"],
    ["A1", "Pix sem confirmação", "A2"], ["A1", "Rede indisponível", "A3"],
    ["A1", "Confirmação Pix repetida", "05"],
    ["A3", "Voltar à carteira", "A4"], ["A4", "Acompanhar pedido D8-001", "A5"],
    ["A5", "Consultar registro", "05"],
    ["L1", "Entrar com e-mail", "E1"], ["L1", "Usar chave de acesso", "L2"],
    ["E1", "Enviar código", "E2"], ["E2", "Confirmar código", "L3"], ["L2", "Confirmar acesso", "L3"],
  ];
  for (const [from, button, destination, navigation = "NAVIGATE"] of expected) {
    const control = screens.get(from)?.findOne(node => node.type === "FRAME" && node.name === button);
    const action = control?.reactions?.[0]?.actions?.[0] ?? control?.reactions?.[0]?.action;
    if (navigation === "CLOSE" ? action?.type !== "CLOSE" :
        action?.navigation !== navigation || action?.destinationId !== screens.get(destination)?.id) {
      throw new Error(`Ligação incorreta em ${from}: ${button}.`);
    }
  }
  if (page.flowStartingPoints.map(entry => entry.nodeId).join() !== starts.map(entry => entry.nodeId).join()) {
    throw new Error("Confira os pontos de partida no Play.");
  }
  page.setPluginData("reviewedJourney", "12");
  return `Lina atualizada · ${sections.length} seções, ${starts.length} pontos de partida e ${expected.length} ligações conferidas.`;
}

async function addPurchaseQuantity(figma, page) {
  const revision = page.getPluginData("reviewedJourney");
  const keys = ["02", "03", "03a", "04", "05", "06", "07", "08", "09", "10", "11"];
  const limit = 10;
  const costPerShare = 5000;
  const estimatedValuePerShare = 4850;
  const range = Array.from({ length: limit }, (_, index) => index + 1);
  const sectionName = "Variações da compra";
  const frames = ["Compra", "Carteira", "Resgate", "Exceções"].flatMap(name =>
    page.findChild(node => node.type === "SECTION" && node.name === name)?.children ?? []);
  const base = new Map(frames.filter(node => node.type === "FRAME")
    .map(node => [node.name.split(" · ")[0], node]));
  const missing = [...keys, "00", "A1", "A2", "A5"].filter(key =>
    (revision !== "12" || key !== "11") && !base.has(key));
  if (missing.length) {
    throw new Error(`Telas ausentes na jornada: ${missing.join(", ")}.`);
  }

  const existing = page.findChild(node => node.type === "SECTION" && node.name === sectionName);
  function getVariants() {
    const states = new Map([[1, base]]);
    for (const frame of existing?.children ?? []) {
      const quantity = Number(frame.getPluginData("purchaseQuantity"));
      if (!states.has(quantity)) states.set(quantity, new Map());
      states.get(quantity).set(frame.name.split(" · ")[0], frame);
    }
    return states;
  }

  const money = (cents, currency = "R$") => `${currency} ${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
  const shares = quantity => quantity === 1 ? "1 cota" : `${quantity} cotas`;
  const control = (frame, name) => {
    const result = frame.findOne(node => node.type === "FRAME" && node.name === name);
    if (!result) throw new Error(`Controle ausente em ${frame.name}: ${name}.`);
    return result;
  };
  const firstAction = node => node.reactions[0]?.actions?.[0] ?? node.reactions[0]?.action;
  const hasText = (frame, value) => Boolean(frame.findOne(node => node.type === "TEXT" && node.characters === value));
  const verify = states => {
    for (const quantity of range) {
      const state = states.get(quantity);
      if (!state || keys.some(key => !state.has(key))) throw new Error(`Faltam telas para ${shares(quantity)}.`);
      const total = money(quantity * costPerShare);
      const offer = state.get("02");
      const minus = firstAction(control(offer, "Diminuir quantidade"));
      const plus = firstAction(control(offer, "Aumentar quantidade"));
      if (minus?.destinationId !== states.get(quantity - 1)?.get("02").id ||
          plus?.destinationId !== states.get(quantity + 1)?.get("02").id ||
          firstAction(control(offer, "Gerar Pix"))?.destinationId !== state.get("03").id ||
          !hasText(offer, `Gerar Pix de ${total}`) ||
          !hasText(state.get("03"), `Pague ${total} com Pix`) ||
          !hasText(state.get("05"), total) || !hasText(state.get("06"), shares(quantity)) ||
          !hasText(state.get("06"), total) ||
          firstAction(control(state.get("05"), "Ver minhas cotas"))?.destinationId !== state.get("06").id) {
        throw new Error(`Conferência da compra falhou para ${shares(quantity)}.`);
      }
    }
    return `Lina · ${limit} quantidades conferidas da oferta à carteira.`;
  };
  if (revision === "14") return verify(getVariants());
  if (revision !== "13" && (revision !== "12" || existing)) {
    throw new Error("Abra a versão revisada da jornada antes de adicionar o seletor.");
  }

  const font = style => ({ family: "Roboto", style });
  await Promise.all(["Regular", "Medium", "Bold"].map(style => figma.loadFontAsync(font(style))));
  if (revision === "13") {
    const states = getVariants();
    const result = verify(states);
    for (const quantity of range) tidyPurchaseResult(states.get(quantity), quantity);
    page.setPluginData("reviewedJourney", "14");
    return result;
  }
  const width = base.get("02").width;
  const height = base.get("02").height;
  const green = base.get("02").findChild(node => node.name === "Gerar Pix de R$ 500,00").fills;
  const ink = [{ type: "SOLID", color: { r: 23 / 255, g: 42 / 255, b: 41 / 255 } }];
  const quiet = [{ type: "SOLID", color: { r: 77 / 255, g: 95 / 255, b: 98 / 255 } }];
  const border = [{ type: "SOLID", color: { r: 105 / 255, g: 132 / 255, b: 120 / 255 } }];
  const disabled = [{ type: "SOLID", color: { r: 233 / 255, g: 238 / 255, b: 235 / 255 } }];
  const paper = base.get("02").fills;
  const choices = figma.createSection();
  choices.name = sectionName;
  choices.fills = disabled;
  choices.x = 3270;
  choices.y = -1100;
  choices.resizeWithoutConstraints(keys.length * (width + 50) + 10, (limit - 1) * (height + 75));

  const drafts = new Map();
  const states = new Map([[1, base]]);
  const graph = [];
  const placements = new Map();
  const changedReactions = new Map();
  let restoredWallet;

  function place(parent, node, x, y) {
    parent.appendChild(node);
    node.x = x;
    node.y = y;
  }

  function label(parent, value, x, y, w, size, weight, color, align = "LEFT") {
    const node = figma.createText();
    node.fontName = font(weight);
    node.fontSize = size;
    node.lineHeight = { unit: "PIXELS", value: Math.round(size * 1.3) };
    node.fills = color;
    node.textAlignHorizontal = align;
    node.resize(w, 20);
    node.characters = value;
    node.textAutoResize = "HEIGHT";
    place(parent, node, x, y);
    return node;
  }

  function stepperButton(card, name, symbol, x, enabled) {
    const button = figma.createFrame();
    button.name = name;
    button.resize(48, 48);
    button.fills = enabled ? paper : disabled;
    button.strokes = enabled ? border : [];
    button.cornerRadius = 12;
    place(card, button, x, 76);
    label(button, symbol, 0, 7, 48, 24, "Bold", enabled ? green : quiet, "CENTER");
    return button;
  }

  function restoreWalletAfterRedemption() {
    const source = base.get("00");
    const funded = base.get("06");
    restoredWallet = source.clone();
    restoredWallet.name = "11 · Carteira após resgate";
    place(funded.parent, restoredWallet, funded.x + width + 50, funded.y);
    const title = restoredWallet.findChild(node => node.type === "TEXT" && node.characters === "Você ainda não tem cotas");
    const description = restoredWallet.findChild(node => node.type === "TEXT" &&
      node.characters.startsWith("Conheça as cotas do Tesouro dos EUA"));
    title.characters = "Resgate concluído";
    description.characters = "Você resgatou as 10 cotas de Cotas Tesouro EUA.";
    const action = control(restoredWallet, "Investir");
    action.name = "Ver comprovante do resgate";
    action.findChild(node => node.type === "TEXT").characters = action.name;
    base.set("11", restoredWallet);
  }

  function reviseOffer(frame, quantity) {
    const card = control(frame, "R$ 500,00 por 10 cotas");
    const pay = control(frame, "Gerar Pix de R$ 500,00");
    const delta = 144 - card.height;
    for (const node of frame.children) {
      if (node.y > card.y && node.y < pay.y) node.y += delta;
      if (node.type === "TEXT" && node.characters === "Preço por cota") node.characters = "Preço em dólar";
    }
    for (const layer of [...card.children]) layer.remove();
    card.name = "Quantidade de cotas";
    card.resize(card.width, 144);
    label(card, "Quantidade de cotas", 16, 14, card.width - 32, 18, "Bold", ink);
    label(card, `${money(costPerShare)} por cota nesta cotação`, 16, 43, card.width - 32, 15, "Regular", quiet);
    const minus = stepperButton(card, "Diminuir quantidade", "−", 16, quantity > 1);
    label(card, String(quantity), 78, 82, card.width - 156, 26, "Bold", ink, "CENTER");
    const plus = stepperButton(card, "Aumentar quantidade", "+", card.width - 64, quantity < limit);
    const total = money(quantity * costPerShare);
    label(frame, "Total a pagar", card.x, pay.y - 49, 156, 17, "Medium", quiet);
    label(frame, total, card.x + 156, pay.y - 53, card.width - 156, 24, "Bold", green, "RIGHT");
    pay.name = "Gerar Pix";
    pay.findChild(node => node.type === "TEXT").characters = `Gerar Pix de ${total}`;
    return [minus, plus];
  }

  function updateAmounts(frame, quantity, key) {
    const unit = shares(quantity);
    const total = money(quantity * costPerShare);
    const totalInDollars = money(quantity * 1000, "US$");
    const updatedValue = money(quantity * estimatedValuePerShare);
    for (const node of frame.findAll(node => node.type === "TEXT")) {
      let value = node.characters;
      if (quantity === 1) {
        value = value.replace("suas 10 cotas", "sua cota")
          .replace("10 cotas na sua carteira", "1 cota na sua carteira")
          .replace("as 10 cotas de", "a cota de");
      }
      value = value.replaceAll("10 cotas", unit)
        .replaceAll("R$ 485,00", updatedValue)
        .replaceAll("R$ 500,00", total)
        .replace("Pix de R$ 500 recebido", `Pix de ${total} recebido`);
      if (key === "02" && value === "US$ 100,00") value = totalInDollars;
      if (value !== node.characters) node.characters = value;
    }
    if (key === "06") {
      const holding = control(frame, "Cotas Tesouro EUA");
      holding.resize(holding.width, 139);
      for (const text of holding.children.filter(node => node.type === "TEXT" && node.y >= 60)) text.y += 34;
      label(holding, "Valor investido", 16, 60, 172, 15, "Regular", quiet);
      label(holding, total, 190, 59, holding.width - 206, 16, "Bold", ink, "RIGHT");
    }
  }

  function tidyPurchaseResult(state, quantity) {
    const confirmation = state.get("04");
    const title = confirmation.findChild(node => node.type === "TEXT" && node.y === 108);
    const description = confirmation.findChild(node => node.type === "TEXT" && node.characters.includes("registrando"));
    const status = control(confirmation, "Etapas do pedido");
    const footer = confirmation.findChild(node => node.type === "TEXT" && node.characters.startsWith("O recibo aparece"));
    title.characters = "Pix recebido";
    description.characters = `Recebemos ${money(quantity * costPerShare)}. Estamos registrando ${quantity === 1 ? "sua cota" : `suas ${shares(quantity)}`}.`;
    description.y = title.y + title.height + 10;
    status.y = description.y + description.height + 24;
    footer.y = status.y + status.height + 20;

    const receipt = state.get("05");
    const receiptTitle = receipt.findChild(node => node.type === "TEXT" && node.y === 108);
    const start = control(receipt, "Divisor").y;
    const action = control(receipt, "Ver minhas cotas");
    const offset = receiptTitle.y + receiptTitle.height + 24 - start;
    for (const layer of receipt.children) {
      if (layer.y >= start && layer.y < action.y) layer.y += offset;
    }
  }

  const navigate = (destination, navigation = "NAVIGATE") =>
    ({ type: "NODE", destinationId: destination.id, navigation, transition: null });
  const link = (node, action, trigger = { type: "ON_CLICK" }) =>
    ({ node, reactions: action ? [{ trigger, actions: [action] }] : [] });

  try {
    if (!base.has("11")) restoreWalletAfterRedemption();
    for (const quantity of range) {
      const variant = new Map();
      drafts.set(quantity, variant);
      for (const [index, key] of keys.entries()) {
        const original = base.get(key);
        const draft = original.clone();
        variant.set(key, draft);
        place(choices, draft, 24 + index * (width + 50), 42 + (quantity - 2) * (height + 75));
        if (quantity > 1) {
          draft.name = `${original.name} — ${shares(quantity)}`;
          draft.setPluginData("purchaseQuantity", String(quantity));
        }
      }
      if (quantity > 1) states.set(quantity, variant);
    }

    for (const quantity of range) {
      const draft = drafts.get(quantity);
      const target = states.get(quantity);
      const [minus, plus] = reviseOffer(draft.get("02"), quantity);
      const previous = states.get(quantity - 1)?.get("02");
      const next = states.get(quantity + 1)?.get("02");
      graph.push(link(minus, previous && navigate(previous)), link(plus, next && navigate(next)));
      for (const key of keys) updateAmounts(draft.get(key), quantity, key);
      tidyPurchaseResult(draft, quantity);
      for (const [from, name, to, how] of [
        ["02", "Voltar", "00"], ["02", "Gerar Pix", "03"],
        ["03", "Voltar", "02"], ["03", "Copiar código Pix", "03a"], ["03", "Acompanhar pagamento", "04"],
        ["03a", "Voltar", "02"], ["03a", "Acompanhar pagamento", "04"],
        ["05", "Ver minhas cotas", "06"], ["06", "Resgatar", "07"],
        ["07", "Voltar", "06"], ["07", "Confirmar resgate", "08", "OVERLAY"],
        ["08", "Confirmar", "09"], ["09", "Acompanhar Pix do resgate", "10"],
        ["10", "Voltar à carteira", "11"], ["11", "Ver comprovante do resgate", "10"],
      ]) {
        graph.push(link(control(draft.get(from), name), navigate(to === "00" ? base.get(to) : target.get(to), how)));
      }
      graph.push(link(control(draft.get("08"), "Cancelar"), { type: "CLOSE" }));
      const confirmation = target.get("04");
      if (quantity === 1) changedReactions.set(confirmation, [...confirmation.reactions]);
      graph.push(link(confirmation, navigate(target.get("05")), { type: "AFTER_TIMEOUT", timeout: 3.5 }));
    }
    const exceptionOrder = states.get(limit);
    for (const [from, name, to] of [
      ["A1", "Confirmação Pix repetida", "05"],
      ["A2", "Consultar pagamento", "04"],
      ["A5", "Consultar registro", "05"],
    ]) {
      const entry = control(base.get(from), name);
      changedReactions.set(entry, [...entry.reactions]);
      graph.push(link(entry, navigate(exceptionOrder.get(to))));
    }
    await Promise.all(graph.map(({ node, reactions }) => node.setReactionsAsync(reactions)));

    // Keep the original frame IDs for the main Play flow and previously shared links.
    for (const [key, draft] of drafts.get(1)) {
      const original = base.get(key);
      const originals = [...original.children];
      placements.set(original, originals);
      for (const layer of [...draft.children]) place(original, layer, layer.x, layer.y);
      for (const layer of originals) layer.visible = false;
    }
    const result = verify(states);
    for (const originals of placements.values()) for (const layer of originals) layer.remove();
    for (const draft of drafts.get(1).values()) draft.remove();
    page.setPluginData("reviewedJourney", "14");
    page.selection = [base.get("02")];
    figma.viewport.scrollAndZoomIntoView([base.get("02"), base.get("03")]);
    return result;
  } catch (error) {
    for (const [original, children] of placements) {
      const previous = new Set(children);
      for (const layer of [...original.children]) if (!previous.has(layer)) layer.remove();
      for (const layer of children) layer.visible = true;
    }
    await Promise.allSettled([...changedReactions].map(([node, reactions]) => node.setReactionsAsync(reactions)));
    choices.remove();
    restoredWallet?.remove();
    throw error;
  }
}

async function addOrderTracking(figma, page) {
  const revision = page.getPluginData("reviewedJourney");
  if (revision === "15") return "Lina · compras em andamento e novos investimentos disponíveis no Play.";
  if (revision !== "14") throw new Error("Abra a jornada com o seletor de cotas.");

  const perPurchase = 10;
  const portfolioLimit = 20;
  const numbers = limit => Array.from({ length: limit }, (_, index) => index + 1);
  const sections = ["Compra", "Carteira", "Resgate"];
  const originals = new Map(sections.flatMap(name =>
    page.findChild(node => node.type === "SECTION" && node.name === name).children)
    .filter(node => node.type === "FRAME").map(node => [node.name.split(" · ")[0], node]));
  const variants = page.findChild(node => node.type === "SECTION" && node.name === "Variações da compra");
  const first = new Map([[1, originals]]);
  for (const frame of variants.children) {
    const quantity = Number(frame.getPluginData("purchaseQuantity"));
    if (!first.has(quantity)) first.set(quantity, new Map());
    first.get(quantity).set(frame.name.split(" · ")[0], frame);
  }

  const font = style => ({ family: "Roboto", style });
  await Promise.all(["Regular", "Medium", "Bold"].map(style => figma.loadFontAsync(font(style))));
  const width = originals.get("02").width;
  const height = originals.get("02").height;
  const palette = (r, g, b) => [{ type: "SOLID", color: { r: r / 255, g: g / 255, b: b / 255 } }];
  const green = palette(23, 77, 66);
  const ink = palette(23, 42, 41);
  const muted = palette(77, 95, 98);
  const white = palette(255, 255, 255);
  const mint = palette(224, 241, 232);
  const amber = palette(246, 235, 203);
  const border = palette(105, 132, 120);
  const disabled = palette(233, 238, 235);
  const paper = originals.get("02").fills;
  const reais = cents => {
    const amount = Math.floor(cents / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `R$ ${amount},${String(cents % 100).padStart(2, "0")}`;
  };
  const cotas = quantity => quantity === 1 ? "1 cota" : `${quantity} cotas`;
  const orderId = balance => `D8-${String(balance + 1).padStart(3, "0")}`;
  const localeSize = width - 48;
  const prototypeEdges = [];
  const createdOnExisting = [];
  const originalFlows = page.flowStartingPoints;
  const originalButtons = new Map();
  const firstWalletDrafts = new Map();
  const wallets = new Map([[0, originals.get("00")]]);
  const redemptions = new Map(numbers(perPurchase).map(quantity => [quantity, first.get(quantity)]));
  const repeats = new Map();
  const tracking = new Map();

  function section(name, x, y, columns, rows) {
    const node = figma.createSection();
    node.name = name;
    node.fills = disabled;
    node.x = x;
    node.y = y;
    node.resizeWithoutConstraints(columns * (width + 50), rows * (height + 74));
    return node;
  }

  const showcase = section("Pedidos em andamento", 0, 4050, 5, 2);
  const matrix = section("Variações de pedidos e novos investimentos", variants.x + variants.width + 100,
    -1100, 36, 43);
  const shelf = section("Saldos e resgates acumulados", matrix.x + matrix.width + 100, -1100, 20, 6);

  function place(node, parent, x, y) {
    parent.appendChild(node);
    node.x = x;
    node.y = y;
    return node;
  }

  function screen(source, parent, name, column, row) {
    const node = place(source.clone(), parent, 24 + column * (width + 50), 42 + row * (height + 74));
    node.name = name;
    return node;
  }

  function text(parent, value, x, y, w, size, style, fill = ink, align = "LEFT") {
    const node = figma.createText();
    node.fontName = font(style);
    node.fontSize = size;
    node.lineHeight = { unit: "PIXELS", value: Math.round(size * 1.3) };
    node.textAlignHorizontal = align;
    node.fills = fill;
    node.resize(w, 20);
    node.characters = value;
    node.textAutoResize = "HEIGHT";
    return place(node, parent, x, y);
  }

  function frame(parent, name, x, y, w, h, fills, radius) {
    const node = figma.createFrame();
    node.name = name;
    node.resize(w, h);
    node.fills = fills;
    node.cornerRadius = radius;
    return place(node, parent, x, y);
  }

  function button(parent, title, x, y, w, primary = false, enabled = true) {
    const node = frame(parent, title, x, y, w, 52, enabled ? (primary ? green : paper) : disabled, 14);
    if (!primary && enabled) node.strokes = border;
    text(node, title, 8, 15, w - 16, 16, "Bold", enabled && primary ? white : green, "CENTER");
    return node;
  }

  function find(parent, name) {
    const node = parent.findOne(child => child.type === "FRAME" && child.name === name);
    if (!node) throw new Error(`Ação ausente em ${parent.name}: ${name}.`);
    return node;
  }

  function edge(node, target, type = "NAVIGATE", trigger = { type: "ON_CLICK" }) {
    const actions = target ? [{ type: "NODE", destinationId: target.id, navigation: type, transition: null }] : [];
    prototypeEdges.push({ node, reactions: target ? [{ trigger, actions }] : [] });
  }

  function timer(node, target) {
    edge(node, target, "NAVIGATE", { type: "AFTER_TIMEOUT", timeout: 3.5 });
  }

  function replaceText(container, from, to) {
    for (const layer of container.findAll(node => node.type === "TEXT" && node.characters.includes(from))) {
      layer.characters = layer.characters.replaceAll(from, to);
    }
  }

  function walletSource(balance) {
    return balance === 0 ? originals.get("00") : first.get(Math.min(balance, perPurchase)).get("06");
  }

  function populateBalance(wallet, balance) {
    if (balance > perPurchase) {
      replaceText(wallet, "10 cotas", cotas(balance));
      replaceText(wallet, reais(50000), reais(balance * 5000));
      replaceText(wallet, reais(48500), reais(balance * 4850));
    }
  }

  function configureWallet(wallet, balance, receipt) {
    populateBalance(wallet, balance);
    const holding = find(wallet, "Cotas Tesouro EUA");
    const redeem = find(wallet, "Resgatar");
    holding.resize(holding.width, 196);
    redeem.resize(holding.width - 32, redeem.height);
    redeem.fills = white;
    redeem.strokes = border;
    const copy = redeem.findChild(node => node.type === "TEXT");
    copy.fills = green;
    copy.resize(redeem.width - 16, copy.height);
    place(redeem, holding, 16, 132);
    edge(redeem, redemptions.get(balance).get("07"));
    const target = repeats.get(balance)?.get(1)?.get("02");
    const invest = button(wallet, "Investir", 24, 744, localeSize, true, Boolean(target));
    if (target) edge(invest, target);
    if (receipt) {
      text(wallet, "Última compra concluída", 24, 611, 182, 16, "Medium", muted);
      edge(button(wallet, "Ver recibo", 224, 595, localeSize - 200), receipt);
    }
  }

  function pendingWallet(wallet, balance, quantity, paid, target) {
    populateBalance(wallet, balance);
    const top = balance === 0 ? 343 : 542;
    const oldAction = find(wallet, balance ? "Resgatar" : "Investir");
    oldAction.remove();
    if (balance === 0) {
      for (const layer of wallet.children.filter(node => node.type === "TEXT" && node.y >= 342 && node.y < 520)) layer.remove();
    }
    const card = frame(wallet, "Compra em andamento", 24, top, localeSize, 166, paid ? mint : amber, 14);
    text(card, "Compra em andamento", 16, 13, localeSize - 32, 18, "Bold");
    text(card, `${cotas(quantity)} · ${reais(quantity * 5000)}`, 16, 43, localeSize - 32, 16, "Medium");
    text(card, paid ? "Pix recebido · Registrando cotas" : "Aguardando confirmação do Pix",
      16, 69, localeSize - 32, 16, "Regular", muted);
    edge(button(card, "Acompanhar pedido", 16, 102, localeSize - 32), target);
  }

  function alignReceipt(receipt, quantity) {
    const title = receipt.findChild(node => node.type === "TEXT" && node.y === 108);
    title.characters = `Você recebeu ${cotas(quantity)}`;
    const firstRow = find(receipt, "Divisor").y;
    const end = find(receipt, "Ver minhas cotas").y;
    const offset = title.y + title.height + 24 - firstRow;
    for (const layer of receipt.children) {
      if (layer.y >= firstRow && layer.y < end) layer.y += offset;
    }
  }

  function orderTracking(order, balance, quantity, column, row) {
    const inShowcase = balance === 0 && quantity === 1 || balance === 5 && quantity === 2;
    const destination = inShowcase ? showcase : matrix;
    const heading = `${cotas(balance)} em carteira · pedido de ${cotas(quantity)}`;
    const trackingColumn = inShowcase ? 0 : column + (balance === 0 ? 0 : 5);
    const trackingRow = inShowcase ? (balance ? 1 : 0) : row;
    const waiting = screen(walletSource(balance), destination, `Carteira aguardando Pix · ${heading}`, trackingColumn, trackingRow);
    const registering = screen(walletSource(balance), destination, `Carteira com registro pendente · ${heading}`, trackingColumn + 1, trackingRow);
    const detail = screen(order.get("04"), destination, `Retomar pedido · ${heading}`, trackingColumn + 2, trackingRow);
    const credited = balance ? screen(walletSource(balance + quantity), destination,
      `Carteira com ${cotas(balance + quantity)} · após o pedido`, trackingColumn + 3, trackingRow) : first.get(quantity).get("06");
    pendingWallet(waiting, balance, quantity, false, order.get("03"));
    pendingWallet(registering, balance, quantity, true, detail);

    const note = detail.findChild(node => node.type === "TEXT" &&
      (node.characters.startsWith("O recibo aparece") || node.characters.startsWith("Você já pagou")));
    note.characters = `Você já pagou. Acompanhe o pedido ${orderId(balance)} até o registro.`;
    edge(detail, null);
    edge(button(detail, "Voltar à carteira", 24, 680, localeSize), registering);
    edge(button(detail, "Consultar registro", 24, 744, localeSize, true), order.get("05"));

    for (const key of ["03", "03a"]) {
      const node = button(order.get(key), "Ver pedido na carteira", 24, 680, localeSize);
      if (!balance) createdOnExisting.push(node);
      edge(node, waiting);
    }
    const announcement = button(order.get("04"), "Ir para minha carteira", 24, 744, localeSize);
    if (!balance) createdOnExisting.push(announcement);
    edge(announcement, registering);
    if (balance) {
      configureWallet(credited, balance + quantity, order.get("05"));
      edge(find(order.get("05"), "Ver minhas cotas"), credited);
    }
    tracking.set(`${balance}:${quantity}`, { waiting, registering, detail, credited });
  }

  try {
    for (const balance of numbers(portfolioLimit)) {
      const slot = balance - 1;
      const wallet = screen(walletSource(balance), shelf, `Carteira · ${cotas(balance)}`, slot, 0);
      wallets.set(balance, wallet);
      if (balance <= perPurchase) continue;
      const source = first.get(perPurchase);
      const related = new Map();
      for (const [index, key] of ["07", "08", "09", "10", "11"].entries()) {
        const target = screen(source.get(key), shelf, `${source.get(key).name.split(" — ")[0]} · ${cotas(balance)}`, slot, index + 1);
        related.set(key, target);
        replaceText(target, "10 cotas", cotas(balance));
        replaceText(target, reais(48500), reais(balance * 4850));
      }
      for (const [from, caption, next, how] of [
        ["07", "Voltar", null], ["07", "Confirmar resgate", "08", "OVERLAY"], ["08", "Confirmar", "09"],
        ["09", "Acompanhar Pix do resgate", "10"], ["10", "Voltar à carteira", "11"], ["11", "Ver comprovante do resgate", "10"],
      ]) {
        edge(find(related.get(from), caption), next ? related.get(next) : wallet, how);
      }
      redemptions.set(balance, related);
    }
    let pair = 0;
    for (const balance of numbers(portfolioLimit - 1)) {
      const choices = new Map();
      repeats.set(balance, choices);
      for (const quantity of numbers(Math.min(perPurchase, portfolioLimit - balance))) {
        const order = new Map();
        const column = pair % 4 * 9;
        const row = Math.floor(pair / 4) + 6;
        for (const [index, key] of ["02", "03", "03a", "04", "05"].entries()) {
          const source = first.get(quantity).get(key);
          const target = screen(source, matrix, `${source.name.split(" — ")[0]} · ${balance} + ${quantity}`, column + index, row);
          replaceText(target, "D8-001", orderId(balance));
          order.set(key, target);
        }
        choices.set(quantity, order);
        pair++;
      }
    }
    for (const [balance, wallet] of wallets) if (balance) configureWallet(wallet, balance);
    for (const quantity of numbers(perPurchase)) {
      const source = first.get(quantity);
      orderTracking(source, 0, quantity, (quantity - 1) % 4 * 4, Math.floor((quantity - 1) / 4));
      const original = source.get("06");
      const draft = screen(original, matrix, `Carteira da primeira compra · ${cotas(quantity)}`, (quantity - 1) % 5, 4 + Math.floor((quantity - 1) / 5));
      configureWallet(draft, quantity, source.get("05"));
      firstWalletDrafts.set(original, draft);
    }
    pair = 0;
    for (const [balance, choices] of repeats) {
      for (const [quantity, order] of choices) {
        edge(find(order.get("02"), "Voltar"), wallets.get(balance));
        const minus = find(order.get("02"), "Diminuir quantidade");
        const plus = find(order.get("02"), "Aumentar quantidade");
        edge(minus, choices.get(quantity - 1)?.get("02"));
        const next = choices.get(quantity + 1)?.get("02");
        edge(plus, next);
        if (!next) {
          plus.fills = disabled;
          plus.strokes = [];
          plus.findChild(node => node.type === "TEXT").fills = muted;
        }
        for (const [from, caption, next] of [
          ["02", "Gerar Pix", "03"], ["03", "Voltar", "02"], ["03a", "Voltar", "02"],
          ["03", "Copiar código Pix", "03a"], ["03", "Acompanhar pagamento", "04"], ["03a", "Acompanhar pagamento", "04"],
        ]) edge(find(order.get(from), caption), order.get(next));
        alignReceipt(order.get("05"), quantity);
        timer(order.get("04"), order.get("05"));
        orderTracking(order, balance, quantity, pair % 4 * 9, Math.floor(pair / 4) + 6);
        pair++;
      }
    }

    // Route back from a resgate opened from any wallet with the same balance.
    for (const [balance, state] of redemptions) {
      const back = find(state.get("07"), "Voltar");
      if (balance <= perPurchase) originalButtons.set(back, [...back.reactions]);
      edge(back, wallets.get(balance));
    }
    for (let index = 0; index < prototypeEdges.length; index += 120) {
      await Promise.all(prototypeEdges.slice(index, index + 120).map(({ node, reactions }) => node.setReactionsAsync(reactions)));
    }
    const example = tracking.get("5:2");
    const amount = (wallet, value) => Boolean(wallet.findOne(node => node.type === "TEXT" && node.characters === cotas(value)));
    const leads = (node, target) => (node.reactions[0]?.actions?.[0] ?? node.reactions[0]?.action)?.destinationId === target.id;
    if (!amount(example.registering, 5) || !amount(example.credited, 7) ||
        !leads(find(example.registering, "Acompanhar pedido"), example.detail) ||
        !leads(find(example.detail, "Consultar registro"), repeats.get(5).get(2).get("05"))) {
      throw new Error("O saldo pendente e o saldo registrado não estão conectados corretamente.");
    }
    page.flowStartingPoints = [...originalFlows, { nodeId: example.registering.id, name: "Compra em andamento · Luiza" }];
    for (const [wallet, draft] of firstWalletDrafts) {
      const prior = [...wallet.children];
      for (const layer of [...draft.children]) place(layer, wallet, layer.x, layer.y);
      for (const layer of prior) layer.remove();
      draft.remove();
    }
    page.setPluginData("reviewedJourney", "15");
    page.selection = [first.get(5).get("06")];
    figma.viewport.scrollAndZoomIntoView([example.waiting, example.registering, example.detail, example.credited]);
    return "Lina · Carteira, Pix recebido e acompanhamento conectados. Conferência de 5 para 7 cotas concluída.";
  } catch (error) {
    page.flowStartingPoints = originalFlows;
    await Promise.allSettled([...originalButtons].map(([node, reactions]) => node.setReactionsAsync(reactions)));
    for (const node of createdOnExisting) node.remove();
    for (const node of [showcase, matrix, shelf]) node.remove();
    throw error;
  }
}
