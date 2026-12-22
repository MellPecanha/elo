(() => {
  'use strict';
  const types = {
    exam: ['Exame', /\b(exames?|laboratorial|laudos?)\b/],
    medication: ['Medicamento', /\b(medicamentos?|medicacoes|medicacao|remedios?|farmacos?)\b/],
    surgery: ['Cirurgia', /\b(cirurgias?|operacoes|operacao|cirurgico)\b/],
    vaccine: ['Vacina', /\b(vacinas?|vacinacao|vacinad[oa]|vacinei|imunizacao|imunizacoes|imunizantes?)\b/],
    allergy: ['Alergia', /\balergias?\b/],
    consultation: ['Consulta', /\bconsultas?\b/],
    note: ['Anotação', /\b(anotacao|anotacoes)\b/]
  };
  const statuses = {pending:'Pendente', recorded:'Registrado', active:'Em acompanhamento', finished:'Concluído'};
  const prompts = ['Qual é a minha próxima consulta?', 'Resuma meu último exame', 'Quais registros estão pendentes?', 'Localize meus documentos', 'Quais medicamentos estão ativos?'];
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const stop = new Set(normalize('a ao aos as algo algum alguma quais qual quando quanto foi foram faz é e eu que quem onde com tem tenho consta constam existem existe estava estão esta está esse essa este esta isso isto ele ela dele dela deles delas me meu minha meus minhas o os um uns uma umas de da das do dos em na nas no nos por para pelo pela sobre se como mais sao ou pode poderia favor por favor listar lista liste listar mostre mostrar busque buscar encontre encontrar localize localizar achar resuma resumir resume resumo resumos consulte consultar fale diga conte explique informar informaçoes informacao ver veja valor valores resultado resultados medido registrados registrado registrada registrados registradas registro registros historico clinico clinica prontuario pessoal dados quais documento documentos arquivo arquivos anexos anexo laudo laudos exame exames cirurgia cirurgias cirurgia operacao operacoes medicamento medicamentos remedio remedios medicacao medicacoes alergia alergias vacina vacinas vacinacao vacinada vacinado vacinei tomei tomadas imunizacao consulta consultas anotacao anotacoes ultimo ultima ultimos ultimas recente recentes primeiro primeira ativo ativa ativos ativas andamento uso pendente pendentes pendencia pendencias aberto abertas abertos concluido concluidos concluida concluidas finalizado finalizada encerrados todos todas tudo geral de novo mesmo mesma detalhes texto conteudo conteudos data datas nome nomes id dia quero gostaria preciso saber registrado mencionados mencionadas marcaram marcada marcadas pela exatamente caso realizar realizadas realizado submetido fiz ja textuais texto lido durante atualmente teve tive havia ha possui resumo resumido tomo tomando uso usando utiliza utilizado utilizo fazer feito feitos fizera preciso conseguir consegue porfavor acompanhamento utilizacao procurar procure descreva explique conta relacione relacao descricao nos mostrem').split(/\s+/));
  const prohibited = /o que (?:eu )?tenho|estou saudavel|isso (?:indica|sugere|significa)|qual (?:a minha|minha) doenca|(?:pode|posso) ser (?:uma? )?(?:doenca|cancer|diabetes)|diagnosti|prescrev|prescri[çc]ao para mim|prescreva|receite|interpret|prognostic|automedic|devo|deveria|recomend|e (?:normal|grave|alto|baixo|perigoso|seguro|preocupante)|est[aã] (?:normal|grave|alto|baixo|perigoso|seguro|alterad)|estou (?:com|doente)|tenho (?:risco|cancer|diabetes|hipertensao)|qual (?:a )?(?:doenca|tratamento)|(?:o que|como) (?:tratar|tomar|fazer|significa)|(?:qual|quanto|quantas?) (?:a )?dose (?:devo|ideal|certa)|posso (?:tomar|parar|aumentar|reduzir|usar|misturar)|(?:suspender|ajustar|mudar|alterar) (?:a |o |minha |meu )?(?:dose|tratamento|medicamento)|cura para/;
  function words(value) {
    return (normalize(value).match(/[a-z0-9]+/g) || []).filter(word => word.length > 1 && !stop.has(word));
  }
  function excerpt(text, terms, limit) {
    const blocks = String(text || '').split(/\n+|(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9])/u)
      .map((content, i) => ({content:content.trim(), i})).filter(item => item.content);
    for(const b of blocks) {
      b.score = terms.filter(w => normalize(b.content).includes(w)).length;
      if(limit>1 && /^(?:paciente\s*:|.*fict[ií]ci[oa].*demonstra[çc][aã]o)/i.test(b.content)) b.score-=1;
    }
    const selected = blocks.sort((a,b)=>b.score-a.score || a.i-b.i).slice(0,limit).sort((a,b)=>a.i-b.i);
    return selected.map(b => {
      if(b.content.length <= 380) return b.content;
      const pos = Math.max(0, normalize(b.content).indexOf(terms.find(w => normalize(b.content).includes(w)) || '')-100);
      return (pos ? '… ' : '') + b.content.slice(pos,pos+375).trim() + (pos+375<b.content.length?' …':'');
    }).join('\n');
  }
  const blank = message => ({message, sources:[]});
  const dated = date => /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('/') : '';
  const dateOf = r => r.approximate ? r.date.slice(0,4)+' (data aproximada)' : dated(r.date);
  function examNote(file) {
    const check=file.review;
    if(!check) return 'Aguarda conferência do nome e do conteúdo.';
    if(check.status==='compatible' && check.identity==='match' && check.data==='found') return '';
    if(check.status==='mismatch' || check.identity==='mismatch') return 'Nome do paciente divergente. Confira o original no prontuário.';
    if(check.data==='unreadable') return 'Sem texto legível para conferência. Consulte o original.';
    const reasons=[];
    if(check.identity==='ambiguous') reasons.push('Nome do paciente ambíguo.');
    else if(check.identity!=='match') reasons.push('Nome do paciente sem confirmação.');
    if(check.data!=='found') reasons.push('Dados de exame sem confirmação.');
    return reasons.join(' ') || 'Anexo em revisão.';
  }
  function needsPatientReview(file) {
    if(file.review?.status==='mismatch' || file.review?.identity==='mismatch') return true;
    return !file.acceptance && Boolean(examNote(file));
  }
  function sourceFor(r,a,terms=[],limit=1) {
    const note = a && r.type==='exam' ? examNote(a) : '';
    const text=a ? a.text : r.notes;
    return {id:r.id,fileId:a?.id||null,title:r.title,file:a?.name||'',date:dateOf(r),type:types[r.type]?.[0] || 'Registro',status:statuses[r.status] || 'Registrado',
      acceptedByPatient:Boolean(a?.acceptance),reviewNote:note,quote:note ? '' : excerpt(text,terms,limit),unreadable:!!a&&!String(text||'').trim()};
  }
  function reviewAnswer(q,records){
    const documents=/\b(?:documentos?|laudos?|exames?|arquivos?|anexos?)\b/.test(q);
    if(/\b(?:como|onde)\b.*\b(?:aceitar|aceito)\b/.test(q) && documents)
      return blank('Abra o documento em revisão no Prontuário e escolha “Aceitar documento”. O aceite fica registrado no seu nome.');
    const accepted=documents && /\b(?:aceitei|aceit[oa]s?)\b/.test(q);
    const awaitingAcceptance=documents && /\b(?:faltam?|pendentes?|precis[oa]|aguardando)\b.*\b(?:aceitar|aceite)\b|\bnao (?:foram aceitos|aceitei)\b/.test(q);
    if(accepted || awaitingAcceptance){
      const sources=[];
      for(const r of records.filter(record=>record.type==='exam')){
        for(const a of r.attachments || []){
          if(awaitingAcceptance ? a.review?.status==='review' && !a.acceptance : a.acceptance)
            sources.push({...sourceFor(r,a),quote:''});
        }
      }
      return {message:awaitingAcceptance
        ? (sources.length?'Estes documentos aguardam a sua decisão. Abra uma fonte para conferir o arquivo.':'Não encontrei documentos aguardando seu aceite.')
        : (sources.length?'Estes são os documentos que você aceitou no prontuário.':'Ainda não encontrei documentos que você tenha aceitado no prontuário.'),sources};
    }
    if(!/revisao|revisar|divergen|incompativ|compative|compativel|conferid|aguard.*conferencia/.test(q)) return null;
    if(!/exame|laudo|arquivo|anexo|documento|conferid|compativ|divergen/.test(q)) return null;
    const divergent=/divergen/.test(q);
    const open=divergent || /revi|incompativ|aguard|nao .*(?:conferid|compativ)/.test(q);
    const sources=[];
    for(const r of records.filter(record=>record.type==='exam')){
      for(const a of r.attachments || []){
        const note=examNote(a);
        if(divergent ? a.review?.identity!=='mismatch' : open!==Boolean(note)) continue;
        if(open && !needsPatientReview(a)) continue;
        sources.push({...sourceFor(r,a),quote:''});
      }
    }
    const description=divergent?'com nome divergente':open?'aguardando revisão':'com nome e dados de exame conferidos';
    return {message:sources.length ? 'Anexos de exames '+description+'.' : 'Nenhum anexo de exame '+description+' no prontuário.',sources};
  }
  // Only compare exact result lines. Qualifiers, ranges and reference tables can
  // look like measurements after PDF extraction and are deliberately excluded.
  const measures = [
    {label:'Hemoglobina', unit:'g/dL'}, {label:'Hematócrito', unit:'%'},
    {label:'Glicemia em jejum', unit:'mg/dL'}, {label:'Glicemia', unit:'mg/dL'}
  ];
  function measuredLines(record,measure){
    const found=[];
    const pattern=new RegExp('^'+normalize(measure.label)+'\\s*[:=]?\\s*(\\d{1,4}(?:[.,]\\d{1,2})?)\\s*'+measure.unit+'\\.?$','i');
    for(const file of record.attachments || []){
      if(examNote(file) || file.review.complete===false) continue;
      for(const raw of (file.text||'').split(/\r?\n/)){
        const line=raw.trim(), key=normalize(line);
        if(/^(?:(?:valor(?:es)?|intervalos?|faixas?) de )?referencia\b|^(?:historico|resultados? anteriores?)\b/.test(key)) break;
        const result=key.match(pattern);
        if(result) found.push({record,file,line,value:result[1]});
      }
    }
    return found;
  }
  function compare(q,records,recordId){
    if(recordId && records.some(r=>r.id===recordId && r.approximate)) return blank('Este exame só tem o ano. Informe a data completa no prontuário para comparar com outros.');
    const exams=records.filter(r=>r.type==='exam' && !r.approximate && r.attachments?.some(a=>!examNote(a)))
      .sort((a,b)=>b.date.localeCompare(a.date));
    const named=measures.find(m=>q.includes(normalize(m.label)));
    const options=named && !recordId ? exams.filter(r=>measuredLines(r,named).length) : exams;
    const current=recordId ? exams.find(r=>r.id===recordId) : options[0];
    if(!current) return blank('Não encontrei um laudo conferido para iniciar esta comparação.');
    if(!recordId && options[1]?.date===current.date) return blank('Há mais de um exame conferido na data mais recente. Abra o exame desejado no prontuário e escolha “Comparar com meu exame anterior”.');
    const older=exams.filter(r=>r.date<current.date);
    const citations=items=>items.map(({record,file,line})=>({...sourceFor(record,file),quote:line}));
    const candidates=named ? [named] : measures;
    // An unrecognized named marker should never silently select a different one.
    const extra=words(q).filter(t=>!['comparar','compare','compara','comparacao','comparando','mudou','mudaram','mudanca','mudancas','desde','entre','anterior','anteriores','dois','duas','diferenca','diferencas','houve','variacao','variou','evolucao','hemograma','hemogramas','medida','indicador','outro','outros','comparado','comparados'].includes(t));
    const labels=normalize(candidates.map(m=>m.label).join(' ')).split(/\s+/);
    if(extra.some(t=>!labels.includes(t))) return blank('Para comparar, peça um dos indicadores disponíveis: hemoglobina, hematócrito ou glicemia (com ou sem a indicação de jejum).');
    let single=null;
    for(const measure of candidates){
      const values=measuredLines(current,measure);
      if(!values.length) continue;
      if(values.length>1) return blank('O registro atual contém mais de uma medida de '+measure.label.toLowerCase()+'. Consulte os laudos para identificar a coleta.');
      const latest=values[0];
      single??={measure,latest};
      for(let i=0;i<older.length;){
        const day=older[i].date, matches=[];
        while(i<older.length && older[i].date===day) matches.push(...measuredLines(older[i++],measure));
        if(!matches.length) continue;
        if(matches.length>1) return {message:'Há mais de uma medida anterior de '+measure.label.toLowerCase()+' com a mesma data no prontuário. Confira as fontes antes de comparar.',sources:citations(matches)};
        const prior=matches[0];
        const message=measure.label+' de '+prior.value+' '+measure.unit+' no registro de '+dated(day)+' e '+latest.value+' '+measure.unit+' no de '+dated(current.date)+'.';
        return {message,sources:citations([prior,latest])};
      }
    }
    if(single){
      const {measure,latest}=single;
      return {message:'Encontrei '+measure.label.toLowerCase()+' de '+latest.value+' '+measure.unit+' no registro de '+dated(current.date)+'. Nenhum laudo anterior conferido contém uma medida inequívoca do mesmo indicador na mesma unidade.',sources:citations([latest])};
    }
    return blank('Não identifiquei no laudo atual uma medida comparável com indicador, valor e unidade. Posso localizar o documento para consulta.');
  }
  function conversationalQuery(question) {
    return normalize(question).trim()
      .replace(/^(?:(?:oi+|ola|bom dia|boa tarde|boa noite|obrigad[oa]|valeu|entendi|certo|ok|elo)\b[\s,!.?]*)+/,'')
      .replace(/^tudo bem\s*[?!,.]\s*/,'')
      .replace(/^(?:voce )?(?:pode|consegue|poderia) (?:me )?(?:(?:dizer|contar|mostrar)\s+)?/,'')
      .replace(/\b(?:por (?:favor|gentileza)|pra mim)\b/g,'').trim();
  }
  function smallTalk(question) {
    const greeting=normalize(question).trim().replace(/[,.!?]+/g,' ').replace(/\s+/g,' ').trim();
    let message;
    if (/^(?:(?:oi+|ola|alo|bom dia|boa tarde|boa noite|elo|tudo bem|tudo bom)[ ]*)+$/.test(greeting)) {
      message='Oi! Posso te ajudar a encontrar algo no seu prontuário. Por onde quer começar?';
    } else if (/^(?:muito )?(?:obrigad[oa](?: pela ajuda)?|valeu)(?: elo)?$/.test(greeting)) {
      message='Imagina! Se quiser ver mais alguma coisa, é só me dizer.';
    } else if (/^(?:ok|entendi|certo|legal|beleza|perfeito)$/.test(greeting)) {
      message='Combinado. Se quiser, podemos continuar por aqui.';
    } else if (/^(?:como voce (?:pode|consegue) me ajudar|o que voce (?:faz|pode fazer)|(?:voce )?pode me ajudar)$/.test(greeting)) {
      message='Posso procurar um exame, ler com você um trecho do laudo ou conferir o que ficou pendente. O que você quer ver primeiro?';
    }
    return message ? {...blank(message),social:true} : null;
  }
  function answer(question, records, previous=[], recordId=null) {
    const q = conversationalQuery(question);
    if(prohibited.test(normalize(question))) return blank('Posso te mostrar o que o laudo diz. Para entender o que esse resultado significa para a sua saúde, converse com um profissional que acompanhe você.');
    const social=smallTalk(question);
    if(social) return social;
    if(!records.length) return blank('Seu prontuário ainda está vazio. Adicione um registro ou anexo na aba Prontuário para consultar aqui.');
    if(recordId || /\bcompar(?:e|ar|a|acao)\b|\b(?:mudou|mudaram|variou|variacao|diferenca|evolucao)\b/.test(q) && /exame|laudo|resultado|hemograma|hemoglobina|hematocrito|glicemia/.test(q)) return compare(q,records,recordId);
    const review=reviewAnswer(q,records);
    if(review) return review;
    if(/\bfalta(?:m)?\b/.test(q) && /\blaudos?\b/.test(q) && !words(q).some(w=>!['ainda','falta','faltam'].includes(w))){
      const sources=records.filter(r=>r.type==='exam' && r.status==='pending' && !r.attachments?.length).map(r=>sourceFor(r,null,['laudo']));
      if(!sources.length) return blank('Não achei um exame pendente sem anexo no seu prontuário.');
      return {message:'Encontrei '+sources.map(s=>'“'+s.title+'”').join(', ')+'. '+(sources.length===1?'Esse exame está pendente e ainda não tem um documento anexado.':'Esses exames estão pendentes e ainda não têm documentos anexados.'),sources};
    }
    const upcoming=/\bproxim[oa]\b/.test(q) && /consulta|exame|cirurgia|vacina/.test(q);
    const pending = upcoming || /pendenc|pendent|em aberto/.test(q);
    const active = /\b(ativ[oa]s?|em uso|em acompanhamento|em andamento|tomo|tomando|em utilizacao)\b/.test(q);
    const finished = /concluid|finalizad|encerrad/.test(q);
    const summary = /resum|\bcomo (?:esta|ficou|veio)\b/.test(q);
    const files = /\b(arquivos?|documentos?|anexos?|pdf|txt|png|jpeg|jpg)\b/.test(q);
    const recent = /\b(ultim[oa]|mais recente)\b/.test(q);
    const first = upcoming || /\b(primeir[oa]|mais antigo)\b/.test(q);
    const wantedTypes = Object.keys(types).filter(key=>types[key][1].test(q));
    if(!wantedTypes.length && /\b(tomando|tomo)\b/.test(q)) wantedTypes.push('medication');
    const hasType = wantedTypes.length>0;
    const refersBack=/\b(esse|essa|este|dele|dela|desse|dessa|nesse|nessa|disso|isso|mesmo|mesma)\b/.test(q);
    const phrase=q.replace(/[?!.]+$/,'').trim();
    const asksDate=/^(?:e )?(?:de )?(?:(?:qual|que) (?:a |o )?(?:data|dia)(?: (?:foi|mesmo))?|quando(?: foi| e| mesmo)?|em que dia(?: foi)?)$/.test(phrase);
    const asksSource=/^(?:e )?(?:qual (?:e |foi )?a fonte|(?:me )?mostr[ae] a fonte|(?:posso )?ver a fonte|de onde (?:veio|saiu)(?: iss[oa])?|onde (?:voce )?(?:viu|encontrou)(?: iss[oa])?)$/.test(phrase);
    const asksPlace=/\bonde (?:vai ser|fica|sera|foi marcada)|^(?:e )?(?:o local|onde)$/.test(phrase);
    const asksTime=/\b(?:que horas|qual (?:e )?o horario)|^(?:e )?o horario$/.test(phrase);
    const asksProtocol=/^(?:e )?(?:(?:qual (?:e |foi )?)?o )?protocolo(?: mesmo)?$/.test(phrase);
    const detail=asksPlace || asksTime || asksProtocol;
    const markerFollow=/^e (?:a |o )?/.test(phrase) && measures.some(m=>phrase.includes(normalize(m.label)));
    const searchText=q.replace(/\bultrassom\b/g,'ultrassonografia').replace(/\bproxim[oa]\b/g,'').replace(/\bonde (?:vai ser|fica|sera|foi marcada)|\b(?:a )?que horas\b|\b(?:tenho que estar|vai ser|sera) la\b/g,'');
    const fillers=['desse','dessa','disso','nesse','nessa','la','afinal'];
    const keywords=words(searchText).filter(w=>!fillers.includes(w));
    const field=asksPlace?'local':asksTime?'horario':'protocolo';
    const terms = asksSource || asksDate ? [] : [...new Set(detail ? [field,...keywords] : keywords)];
    const contextualDetail=detail && !hasType && terms.length===1;
    const follow = refersBack || asksDate || asksSource || contextualDetail || markerFollow || (!terms.length && !hasType && !pending && !active && !finished && !recent && !first && /resum|detalhes|data|resultado/.test(q));
    if(asksSource && previous.length){
      const sources=[];
      for (const source of previous) {
        const record=records.find(r=>r.id===source.id);
        if(!record) continue;
        const file=source.fileId ? record.attachments?.find(a=>a.id===source.fileId) : null;
        if(source.fileId && !file) continue;
        const current=sourceFor(record,file);
        const content=file ? file.text : record.notes;
        if(source.quote && !current.reviewNote && String(content || '').includes(source.quote)) current.quote=source.quote;
        sources.push(current);
      }
      if(sources.length) return {message:sources.length===1 ? 'Usei “'+(sources[0].file || sources[0].title)+'”. Você pode abrir a fonte aqui na conversa.' : 'Usei estes registros. Você pode abrir cada fonte aqui na conversa.',sources};
    }
    if((asksSource || asksDate || contextualDetail || (detail && refersBack)) && !previous.length) return blank('De qual registro você está falando? Pode me dizer o nome do exame ou da consulta?');
    if((contextualDetail || markerFollow || asksDate) && previous.length>1 && new Set(previous.map(s=>s.id)).size>1)
      return blank('Qual registro você quer ver mais de perto? Me diga o título para eu buscar nele.');
    let prior=null;
    if(follow && previous.length===1) prior=previous[0];
    else if(follow && previous.length && new Set(previous.map(s=>s.id)).size===1 && (asksDate || detail || markerFollow)) prior={id:previous[0].id};
    if(follow && !prior && previous.length>1 && !terms.length && !hasType) return blank('Qual registro você quer consultar? Pode me dizer o título ou o nome do arquivo?');
    if(!terms.length && !hasType && !pending && !files && !summary && !active && !finished && !recent && !first && !prior && !/historico|registros?|prontuario/.test(q)) return blank('Inclua o título de um registro, um nome de arquivo ou um termo para pesquisar no prontuário.');
    const named = new Set(records.flatMap(r=>(r.attachments || [])
      .filter(a=>a.name && q.includes(normalize(a.name)))
      .map(a=>a.id)));
    const hits = [], nameOnly = [];
    const today=new Date();
    const localDay=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10);
    for(const r of records) {
      if((upcoming && r.date<localDay) || (recent && !pending && r.date>localDay)) continue;
      if((hasType && !wantedTypes.includes(r.type)) || (pending && r.status!=='pending') || (active && r.status!=='active') || (finished && r.status!=='finished') || (prior && r.id!==prior.id)) continue;
      const attachments = r.attachments || [];
      const matchingName = terms.length && attachments.some(a=> terms.every(t=>normalize(a.name).includes(t)));
      const useFiles = named.size>0 || files || matchingName || (summary && attachments.length>0) || prior?.fileId;
      const entries = useFiles ? attachments : [null,...(terms.length ? attachments : [])];
      for(const a of entries) {
        if(named.size && !named.has(a?.id)) continue;
        if(!named.size && prior?.fileId && prior.fileId!==a?.id) continue;
        const name = normalize(a?.name || r.title);
        const restricted=!!a && r.type==='exam' && Boolean(examNote(a));
        const body=restricted?'':normalize(a ? a.text : r.notes);
        const months = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
        const searchable = [name,normalize(r.title),body,...(r.approximate?[r.date.slice(0,4)]:[r.date,dated(r.date),months[Number(r.date.slice(5,7))-1]])].join(' ');
        const hasLocation=asksPlace && /\b(?:agendad[oa]|marcad[oa]) (?:na|no|em)\b/.test(body);
        if(!terms.every(t=>searchable.includes(t) || (t==='local' && hasLocation))) {
          if(!named.has(a?.id)) continue;
          if(a.text && !restricted && !summary) {
            nameOnly.push({id:r.id,fileId:a.id,title:r.title,file:a.name,date:dateOf(r),type:types[r.type]?.[0],status:statuses[r.status],quote:'',unreadable:false});
            continue;
          }
        }
        const rank = terms.reduce((sum,t)=>sum+(name.includes(t)?6:body.includes(t)?3:1),0);
        hits.push({r,a,rank});
      }
    }
    if(!hits.length && nameOnly.length) return {message:'Localizei o arquivo pelo nome. O texto consultável não confirma a informação solicitada.',sources:nameOnly};
    if(!hits.length) return blank(pending && !hasType && !terms.length ? 'Nenhum registro está marcado como pendente no seu prontuário.' :
      'Não encontrei uma fonte correspondente no seu prontuário. Tente o nome do arquivo, o título do registro ou um termo presente no texto.');
    // A question about a result should cite the matching text, not other files on the same record.
    if(!files && !named.size && terms.length && hits.some(({r,a})=>a && r.type==='exam' && !examNote(a) && terms.every(t=>normalize(a.text).includes(t)))){
      for(let i=hits.length-1;i>=0;i--){
        const {r,a}=hits[i];
        if(a && r.type==='exam' && examNote(a))hits.splice(i,1);
      }
    }
    if(summary && (recent && hasType && wantedTypes.includes('exam') || /hemograma/.test(q))){
      // A scheduled exam without a document cannot supply a report summary.
      const documented=hits.filter(hit=>hit.a);
      if(documented.length){
        const verifiedRecords=new Set(documented.filter(({r,a})=>r.type==='exam' && !examNote(a)).map(({r})=>r.id));
        hits.length=0;
        for(const item of documented){
          if(!verifiedRecords.has(item.r.id) || !examNote(item.a)) hits.push(item);
        }
      }
    }
    const awaitingReview=hit=>Boolean(hit.a && hit.r.type==='exam' && examNote(hit.a));
    hits.sort((x,y)=> (recent || first ? (first?1:-1)*x.r.date.localeCompare(y.r.date):0) || (summary ? awaitingReview(x)-awaitingReview(y) : 0) || y.rank-x.rank || y.r.date.localeCompare(x.r.date));
    const limit = (recent || first) ? 1 : 8;
    const quoteTerms=asksPlace ? ['local','agendado na','agendado no','agendada na','agendada no','marcado na','marcado no','marcada na','marcada no'] : detail ? [field] : terms;
    const sources = hits.slice(0,limit).map(({r,a})=>sourceFor(r,a,quoteTerms,summary?3:1));
    const titles=[...new Set(sources.map(s=>s.title))];
    const listed=titles.slice(0,3).map(title=>'“'+title+'”').join(', ');
    let message = pending ? 'No seu prontuário, '+listed+(titles.length===1?' aparece como pendente.':' aparecem como pendentes.')
      : files ? 'Achei os documentos abaixo em '+listed+'.'
      : 'Achei '+listed+(titles.length>3?' e outros registros':'')+'.';
    if(sources.length===1 && sources[0].reviewNote){
      message='Achei o arquivo '+sources[0].file+'. '+sources[0].reviewNote+(sources[0].acceptedByPatient?' Seu aceite está registrado.':' Você pode abrir o original aqui.');
    }else if(sources.length===1 && sources[0].unreadable){
      message='Localizei o anexo. O conteúdo visual não tem texto disponível para consulta.';
    }else if(sources.length===1){
      const source=sources[0];
      if (asksDate || /\b(quando|data)\b/.test(q)) message='A data que aparece no registro “'+source.title+'” é '+source.date+'.';
      else if(summary && source.quote) message='Separei este trecho de “'+(source.file || source.title)+'” para você:\n'+source.quote;
      else if(files) message='O documento '+source.file+' está anexado ao registro '+source.title+' ('+source.date+').';
      else if(upcoming && !detail) message='O próximo registro na sua agenda é “'+source.title+'”, em '+source.date+'.';
      else if(pending && !detail) message=source.title+' está marcado como pendente no prontuário.';
      else if(recent && !summary && !/valor|resultado|hemoglobina|hematocrito|glicemia/.test(q)) message='Achei “'+source.title+'”, de '+source.date+'.'+(source.file?' Você pode abrir o documento aqui.':'');
      else if(detail && source.quote && /^hor[aá]rio(?: do retorno| da consulta)?\s*:\s*\d{1,2}(?:h|:)\d{2}\.?$/i.test(source.quote)) message='O horário que consta no registro é '+source.quote.split(/:\s+/).at(-1).replace(/\.$/,'')+'.';
      else if(detail && /^local\s*:\s*[^\n]+$/i.test(source.quote)) message='O local que consta no registro é '+source.quote.replace(/^local\s*:\s*/i,'').replace(/\.$/,'')+'.';
      else if(asksProtocol && /^protocolo[^:]*:\s*[\w-]+\.?$/i.test(source.quote)) message='O protocolo é '+source.quote.split(/:\s*/).at(-1).replace(/\.$/,'')+'.';
      else if(active && !detail && !files && !summary && !terms.length) message='“'+source.title+'” aparece como ativo no seu prontuário.';
      else if(detail && source.quote) message='No registro “'+source.title+'”, consta:\n'+source.quote;
      else if(source.quote) message='Em “'+source.title+'”, encontrei este trecho:\n'+source.quote;
      else message='Achei “'+source.title+'”, registrado em '+source.date+'.';
    }else if(summary || terms.length) {
      const excerpt=sources.find(s=>s.file && s.quote && !s.reviewNote);
      if(excerpt) message='Em “'+excerpt.file+'”, encontrei este trecho:\n'+excerpt.quote;
    }
    return {message:message+(hits.length>limit && !recent && !first ? ' Exibindo '+limit+' de '+hits.length+' fontes. Refine a busca para ver outras.' : ''),sources};
  }

  if(typeof module==='object' && module.exports) module.exports={answer};
  if(typeof window==='undefined') return;
  let turns=[], generation=0, visiblePanel=null, welcomed=false;
  function reset(){ generation++; turns=[]; welcomed=false; visiblePanel?.replaceChildren(); visiblePanel=null; }
  function el(tag, cls, text){
    const node=document.createElement(tag); if(cls)node.className=cls;
    if(text!==undefined)node.textContent=text;
    return node;
  }
  const icon=(name,size)=>window.CareUI.icon(name,size);
  const day=iso=>new Date(iso+'T12:00:00');
  const shortDate=(iso,approximate)=>{
    const time=el('time');
    if(approximate){time.dateTime=iso.slice(0,4);time.append(iso.slice(0,4));return time;}
    time.dateTime=iso;
    time.append(el('b','',day(iso).getDate()),day(iso).toLocaleDateString('pt-BR',{month:'short'}).replace('.',''));
    return time;
  };
  function badge(name){
    const node=el('span','home-icon');
    node.innerHTML=icon(name,21);
    return node;
  }
  function recordLink(record,file){
    const link=el('a');
    link.href='#clinical/'+encodeURIComponent(record.id)+(file?'/'+encodeURIComponent(file.id):'');
    return link;
  }
  function textBlock(title,detail){
    const block=el('span','home-text');
    block.append(el('strong','',title),el('small','',detail));
    return block;
  }
  function countdown(iso){
    const days=Math.round((day(iso)-day(window.CareData.today()))/86400000);
    return days===0?'hoje':days===1?'amanhã':'em '+days+' dias';
  }
  // Os registros chegam do mais recente para o mais antigo.
  function overview(records){
    const today=window.CareData.today();
    const agenda=records.filter(r=>['exam','consultation','surgery','vaccine'].includes(r.type) && r.date>=today && (r.status==='pending' || r.date>today) && r.status!=='finished')
      .sort((a,b)=>a.date.localeCompare(b.date));
    const next=agenda[0];
    const reviews=records.filter(r=>r.type==='exam').flatMap(record=>record.attachments.filter(needsPatientReview).map(file=>({record,file})))
      .sort((a,b)=>(b.file.review?.identity==='mismatch')-(a.file.review?.identity==='mismatch'));
    const pending=records.filter(r=>r.status==='pending' && !agenda.includes(r)).sort((a,b)=>a.date.localeCompare(b.date)).map(record=>({record}));
    return {next,later:agenda.slice(1,3),todo:[...reviews,...pending],recent:records.filter(r=>r.date<=today && r.status!=='pending').slice(0,4)};
  }
  function showNext(card,next,later){
    card.replaceChildren();
    if(!next){
      card.className='home-next empty';
      const add=el('a','ec-link','Abrir prontuário');add.href='#clinical';
      card.append(el('h2','','Próximo compromisso'),el('p','','Nenhuma consulta ou exame marcado.'),add);
      return;
    }
    card.className='home-next';
    const link=recordLink(next), row=el('span','home-row');
    row.append(badge(next.type),textBlock(next.title,types[next.type][0]+' · '+countdown(next.date)),shortDate(next.date));
    link.append(row);
    card.append(el('h2','','Próximo compromisso'),link);
    if(!later.length) return;
    const list=el('ul');
    for(const record of later){
      const item=el('li'), more=recordLink(record);
      more.append(el('span','',record.title),el('small','',day(record.date).toLocaleDateString('pt-BR',{day:'numeric',month:'short'}).replace('.','')));
      item.append(more);list.append(item);
    }
    card.append(list);
  }
  function showTodo(card,todo){
    const head=el('header');
    head.append(el('h2','','Esperando por você'));
    card.replaceChildren(head);
    if(!todo.length){card.append(el('p','','Tudo em dia. Nenhum documento ou registro pendente.'));return;}
    head.append(el('span','home-count',todo.length));
    const list=el('ul');
    for(const {record,file} of todo.slice(0,3)){
      const item=el('li'), link=recordLink(record,file);
      link.append(badge(file?'file':record.type),textBlock(file?.name||record.title,file?(file.review?.identity==='mismatch'?'O nome no arquivo é de outra pessoa.':file.review?.data==='unreadable'?'Não conseguimos ler o arquivo. Confira o original.':'Confira se este documento é seu.'):'Pendente desde '+dateOf(record)),el('span','home-go',file?'Revisar':'Abrir'));
      item.append(link);list.append(item);
    }
    card.append(list);
    if(todo.length>3){const all=el('a','ec-link','Ver todos no prontuário');all.href='#clinical';card.append(all);}
  }
  function showRecent(card,recent,total){
    const head=el('header'), all=el('a','ec-link',total?'Ver prontuário':'Guardar um exame');
    all.href=total?'#clinical':'#clinical/novo-exame';
    head.append(el('h2','','Últimos registros'),all);
    card.replaceChildren(head);
    if(!recent.length){card.append(el('p','',total?'Seus registros concluídos vão aparecer aqui.':'Seu histórico começa com o primeiro registro. Pode ser um exame, uma consulta ou uma receita.'));return;}
    const list=el('ul','home-line');
    for(const record of recent){
      const item=el('li'), link=recordLink(record), files=record.attachments.length;
      link.append(badge(record.type),textBlock(record.title,[types[record.type]?.[0],statuses[record.status],files?files+(files===1?' anexo':' anexos'):''].filter(Boolean).join(' · ')),shortDate(record.date,record.approximate));
      item.append(link);list.append(item);
    }
    card.append(list);
  }
  function showHabits(card){
    const {records,profile}=window.CareData.getState(), today=window.CareData.today();
    const record=records.find(r=>r.date===today);
    const format=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:1});
    const head=el('header'), all=el('a','ec-link','Ver evolução');
    all.href='#overview';
    head.append(el('h2','','Hábitos de hoje'),all);
    const rings=el('ul','home-rings');
    for(const [key,name,unit,goal] of [['sleep','Sono','h',profile.goalSleep],['steps','Passos','',profile.goalSteps],['water','Água','L',profile.goalWater]]){
      const item=el('li'), share=record?Math.min(1,record[key]/goal):0;
      item.innerHTML='<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34"/><circle class="value" cx="40" cy="40" r="34" pathLength="100" stroke-dasharray="'+(share*100)+' 200"'+(share?'':' stroke="none"')+'/></svg><span class="home-ring-icon">'+icon(key,22)+'</span>';
      item.append(el('strong','',record?format(record[key])+(unit?' '+unit:''):'—'),el('small','',name),el('small','','meta '+format(goal)+(unit?' '+unit:'')));
      rings.append(item);
    }
    card.replaceChildren(head,rings);
    if(!record){
      const button=el('button','secondary','Registrar o dia');
      button.type='button';
      button.onclick=()=>window.CareUI.openRecord();
      card.append(button);
    }
    const missions=window.CareData.getMissions(window.CareData.getState()), done=missions.filter(m=>m.done).length;
    const plan=el('a','home-plan');
    plan.href='#plan';
    plan.append(textBlock('Plano de hoje',done+' de '+missions.length+' missões concluídas'),el('span','home-go','Abrir'));
    card.append(plan);
  }
  function summaryLine({next,todo},total){
    if(!total) return 'Guarde seu primeiro exame e comece seu histórico.';
    const waiting=todo.length ? (todo.length===1?'1 item espera':todo.length+' itens esperam')+' por você' : '';
    if(next) return 'Seu próximo compromisso é '+countdown(next.date)+(waiting?', e '+waiting:'')+'.';
    return waiting ? waiting[0].toUpperCase()+waiting.slice(1)+'.' : 'Está tudo em dia no seu prontuário.';
  }
  function render(host){
    const version=++generation;
    host.innerHTML=`<div class="home${welcomed?'':' arriving'}">
      <header class="home-head"><div><p class="home-date"></p><h1></h1><p class="home-summary">Abrindo seu prontuário…</p></div>
        <a class="primary" href="#clinical/novo-exame">${icon('plus',18)} Anexar exame</a></header>
      <div class="home-grid"><div class="home-main">
      <section class="ec-chat" aria-labelledby="ec-title">
        <svg class="ec-rings" viewBox="0 0 48 48" fill="none" aria-hidden="true"><ellipse cx="24" cy="24" rx="7" ry="15" transform="rotate(-43 24 24)"/><ellipse cx="24" cy="24" rx="7" ry="15" transform="rotate(43 24 24)"/></svg>
        <header class="ec-bar"><h2 id="ec-title">Pergunte ao Elo</h2><button type="button" class="ec-clear" hidden>Limpar conversa</button></header>
        <div class="ec-start"><p>O que você quer encontrar?</p><small>Procuro nos seus registros e documentos e mostro de onde veio cada resposta.</small></div>
        <div class="ec-thread" role="region" tabindex="0" aria-label="Histórico da conversa" hidden>
          <div class="ec-log" role="log" aria-live="polite" aria-relevant="additions" aria-label="Mensagens"></div>
        </div>
        <div class="ec-compose">
          <div class="ec-suggestions" role="group" aria-label="Sugestões de perguntas"></div>
          <form class="ec-form">
            <label class="ec-sr" for="ec-question">Mensagem para o Elo</label>
            <div class="ec-entry"><input id="ec-question" autocomplete="off" maxlength="600" placeholder="Escreva sua pergunta…" required><button class="ec-send" type="submit" aria-label="Enviar mensagem" title="Enviar mensagem"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5m-7 7 7-7 7 7"/></svg></button></div>
            <small>Para decisões sobre sua saúde, converse com um profissional.</small>
          </form>
        </div>
      </section>
      <section class="home-card home-recent loading"></section></div>
      <div class="home-side"><section class="home-next loading"></section><section class="home-card home-todo loading"></section><section class="home-card home-habits"></section></div>
      </div></div>`;
    welcomed=true;
    const panel=host.querySelector('.ec-chat'), log=panel.querySelector('.ec-log'), input=panel.querySelector('input'), hints=panel.querySelector('.ec-suggestions'), form=panel.querySelector('form'), clear=panel.querySelector('.ec-clear');
    const thread=panel.querySelector('.ec-thread');
    const start=panel.querySelector('.ec-start'), home=host.querySelector('.home');
    const firstName=window.CareData.getState().profile.name?.trim().split(/\s+/)[0];
    const hour=new Date().getHours();
    home.querySelector('h1').textContent=(hour<5||hour>=18?'Boa noite':hour<12?'Bom dia':'Boa tarde')+(firstName?', '+firstName:'');
    home.querySelector('.home-date').textContent=day(window.CareData.today()).toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
    showHabits(home.querySelector('.home-habits'));
    visiblePanel=home;
    const current=()=>version===generation && panel.isConnected;
    function showConversation(active){
      thread.hidden=!active;start.hidden=active;
      panel.classList.toggle('talking',active);
    }
    const scrollEnd=()=>{thread.scrollTop=thread.scrollHeight;};
    let busy=false, retryComparison=null;
    function questionBubble(question){
      const group=el('article','ec-turn');
      const human=el('div','ec-human');
      human.append(el('span','ec-sender','Você'),el('p','ec-bubble',question));
      group.append(human);
      return group;
    }
    function replyBubble(turn){
      const reply=el('div','ec-reply');
      reply.append(el('span','ec-sender','Elo'));
      const bubble=el('div','ec-bubble');
      bubble.append(el('p','ec-answer',turn.message));
      if(turn.sources.length){
        const sources=el('details','ec-sources');
        sources.append(el('summary','',turn.sources.length===1?'Ver fonte no prontuário':'Ver '+turn.sources.length+' fontes no prontuário'));
        for(const source of turn.sources){
          const section=el('div','ec-source');
          const link=el('a','ec-link',source.file || source.title);
          link.href='#clinical/'+encodeURIComponent(source.id)+(source.fileId?'/'+encodeURIComponent(source.fileId):'');
          section.append(link,el('small','ec-meta',[source.file?'Documento anexado':'Registro do prontuário',source.type,source.file ? source.title : '',source.date,source.status].filter(Boolean).join(' · ')));
          if(source.acceptedByPatient)section.append(el('small','ec-meta','Aceito por você no prontuário'));
          if(source.reviewNote) section.append(el('p','ec-review',source.reviewNote));
          if(source.quote) section.append(el('blockquote','ec-quote',source.quote));
          else if(source.unreadable && !source.reviewNote) section.append(el('p','ec-meta','Arquivo sem texto disponível para resumo. Abra o registro para consultar o original.'));
          sources.append(section);
        }
        bubble.append(sources);
      }
      reply.append(bubble);
      return reply;
    }
    function refresh(){
      log.replaceChildren();
      for(const turn of turns){
        const pair=questionBubble(turn.question);
        pair.append(replyBubble(turn));
        log.append(pair);
      }
      clear.hidden=!turns.length;
      showConversation(turns.length>0);
      scrollEnd();
    }
    function lock(value){
      busy=value;
      clear.disabled=busy || !turns.length;
      form.querySelector('button').disabled=busy;
      for(const btn of hints.children)btn.disabled=busy;
    }
    async function send(q,recordId=null){
      q=q.trim();if(!q || busy)return;
      if(!recordId && retryComparison?.question===q) recordId=retryComparison.recordId;
      retryComparison=null;
      lock(true);
      input.value='';
      showConversation(true);
      const previousError=log.querySelector('.ec-error');
      previousError?.remove();
      const pair=questionBubble(q), waiting=el('p','ec-waiting','Consultando o prontuário…');
      pair.append(waiting);
      log.append(pair);
      scrollEnd();
      try {
        const {records}=await window.EloAccount.api('/records');
        if(!current())return;
        const prior=turns.findLast(turn=>!turn.social)?.sources || [];
        const turn={question:q,...answer(q,records,prior,recordId)};
        turns.push(turn);
        if(recordId) window.history.replaceState(null,'','#chat');
        if(turns.length>40){turns.shift();log.firstElementChild.remove();}
        waiting.replaceWith(replyBubble(turn));
        clear.hidden=false;
        scrollEnd();
      }catch(error){
        if(!current())return;
        if(recordId) retryComparison={question:q,recordId};
        pair.replaceWith(el('p','ec-error',error.message||'Não foi possível consultar o prontuário. Tente novamente.'));
        if(!input.value)input.value=q;
        scrollEnd();
      }finally{if(current()){
        lock(false);
        if(panel.contains(document.activeElement) && !document.activeElement.closest('a,summary'))input.focus({preventScroll:true});
      }}
    }
    for(const prompt of prompts){
      const b=el('button','ec-prompt',prompt);
      b.type='button';b.onclick=()=>send(prompt);hints.append(b);
    }
    function loadHome(){
      const cards=['next','todo','recent'].map(name=>home.querySelector('.home-'+name));
      window.EloAccount.api('/records').then(({records})=>{
        if(!current()) return;
        const data=overview(records);
        for(const card of cards) card.classList.remove('loading');
        home.querySelector('.home-summary').textContent=summaryLine(data,records.length);
        showNext(cards[0],data.next,data.later);
        showTodo(cards[1],data.todo);
        showRecent(cards[2],data.recent,records.length);
      }).catch(error=>{
        if(!current()) return;
        home.querySelector('.home-summary').textContent='Não foi possível carregar seus registros.';
        for(const card of cards) card.classList.remove('loading');
        const retry=el('button','secondary','Tentar novamente');
        retry.type='button';retry.onclick=loadHome;
        cards[0].className='home-next empty';
        cards[0].replaceChildren(el('h2','','Próximo compromisso'),el('p','',error.message),retry);
        cards[1].replaceChildren(el('h2','','Esperando por você'),el('p','','Indisponível no momento.'));
        cards[2].replaceChildren(el('h2','','Últimos registros'),el('p','','Indisponível no momento.'));
      });
    }
    loadHome();
    form.onsubmit=e=>{e.preventDefault();send(input.value);};
    clear.onclick=()=>{turns=[];retryComparison=null;refresh();input.focus();};
    refresh();
    const selection=window.location.hash.match(/^#chat\/comparar\/([a-f0-9-]{36})$/i);
    if(selection) send('Comparar com meu exame anterior',selection[1]);
  }
  window.EloChat=Object.freeze({render,reset});
})();
