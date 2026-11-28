const palettes = {
  green:'Verde garrafa e marfim', ivory:'Grafite e marfim', gold:'Preto e ouro fosco', mono:'Chumbo e prata', later:'A definir',
};
const reais = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'});

export function briefingGroups(data) {
  const hours = (data.hours ?? []).filter(({open,close})=>open && close);
  const services = (data.services ?? []).map(({name,price,duration})=>[
    name, [price !== '' && price != null ? reais.format(price) : '', duration ? `${duration} min` : ''].filter(Boolean).join(' · '),
  ]);
  const groups = [
    [1,'Barbearia',[
      ['Nome',data.shopName],['Endereço inicial sugerido',data.preferredSlug && `${data.preferredSlug}.netlify.app`],['Frase de apresentação',data.slogan],
    ]],
    [2,'Cores do site',[['Cores',palettes[data.theme] ?? data.theme]]],
    [3,'Contato',[['Responsável',data.ownerName],['WhatsApp',data.whatsapp],['Instagram',data.instagram]]],
    [4,'Endereço',[['Localização',data.address],['Google Maps',data.mapsLink]]],
    [5,'Dias e horários',[
      ['Dias',hours.map(({day})=>day).join(', ')],
      ...hours.map(({day,open,close})=>[day,`${open} às ${close}`]),
      ['Intervalo para almoço',data.lunch && `${data.lunch.start} às ${data.lunch.end}`],
    ]],
    [6,'Agendamentos e serviços',[
      ['Confirmação',{manual:'A barbearia aprova cada pedido',auto:'Automática nos horários livres'}[data.approval]],
      ...services,
    ]],
    [7,'Extras opcionais',[
      ['Equipe',data.barbers],['Comodidades',data.amenities?.join(', ')],
      ['Observações',data.extras],
      ['Logo',data.hasLogo && 'Incluída na prévia'],['Fotos',data.photoCount && `${data.photoCount} na prévia`],
    ]],
  ];
  return groups.map(([step,title,rows]) => [
    step, title, rows.filter(([label,value]) => typeof label === 'string' && label.trim() && typeof value === 'string' && value.trim()),
  ]).filter(([, , rows]) => rows.length);
}

export function renderBriefingSummary(container, data, editable = false) {
  container.replaceChildren();
  for (const [step,title,rows] of briefingGroups(data)) {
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
    for (const [label,value] of rows) {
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
