const palettes = {
  green:'Verde garrafa e marfim', ivory:'Grafite e marfim', gold:'Preto e ouro fosco', mono:'Chumbo e prata', later:'A definir',
};
const reais = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'});

export function renderBriefingSummary(container, data, editable = false) {
  const hours = (data.hours ?? []).filter(({open,close})=>open && close);
  const services = (data.services ?? []).map(({name,price,duration})=>[
    name, [price !== '' && price != null ? reais.format(price) : '', duration ? `${duration} min` : ''].filter(Boolean).join(' · '),
  ]);
  const groups = [
    [1,'Barbearia',[
      ['Nome',data.shopName],['Endereço desejado para o site',data.preferredSlug && `${data.preferredSlug}.netlify.app`],['Frase de apresentação',data.slogan],
    ]],
    [2,'Paleta do site',[['Cores',palettes[data.theme] ?? data.theme]]],
    [3,'Contato',[['Responsável',data.ownerName],['WhatsApp',data.whatsapp],['Instagram',data.instagram]]],
    [4,'Endereço',[['Localização',data.address],['Google Maps',data.mapsLink]]],
    ...(editable ? [[5,'Dias de atendimento',[['Dias',hours.map(({day})=>day).join(', ')]]]] : []),
    [6,'Horários de atendimento',[
      ...hours.map(({day,open,close})=>[day,`${open} às ${close}`]),
      ['Intervalo para almoço',data.lunch && `${data.lunch.start} às ${data.lunch.end}`],
    ]],
    [7,'Agendamentos',[['Confirmação',{manual:'A barbearia aprova cada pedido',auto:'Automática nos horários livres'}[data.approval]]]],
    [8,'Serviços',services],
    [9,'Equipe e comodidades',[['Equipe',data.barbers],['Comodidades',data.amenities?.join(', ')]]],
    [10,'Observações',[['Pedido ou preferência',data.extras]]],
    [11,'Logo e fotos',[['Logo',data.hasLogo && 'Indicada no cadastro'],['Fotos',data.photoCount && `${data.photoCount} no cadastro`]]],
  ];
  container.replaceChildren();
  for (const [step,title,rows] of groups) {
    const present = rows.filter(([,value])=>typeof value === 'string' && value.trim());
    if (!present.length) continue;
    const card = document.createElement('section');
    card.className = 'briefing-summary-card';
    const header = document.createElement('div');
    header.className = 'briefing-summary-heading';
    const heading = document.createElement('h3');
    heading.textContent = title;
    header.append(heading);
    if (editable) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'link';
      button.dataset.jump = step;
      button.setAttribute('aria-label', `Alterar ${title}`);
      button.textContent = 'Alterar';
      header.append(button);
    }
    const list = document.createElement('dl');
    for (const [label,value] of present) {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      term.textContent = label;
      definition.textContent = value;
      row.append(term,definition);
      list.append(row);
    }
    card.append(header,list);
    container.append(card);
  }
}
