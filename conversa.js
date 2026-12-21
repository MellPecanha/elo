(() => {
  'use strict';
  const types = {
    exam: ['Exame', /\b(exames?|laboratorial|laudos?)\b/],
    medication: ['Medicamento', /\b(medicamentos?|medicacoes|medicacao|remedios?|farmacos?)\b/],
    surgery: ['Cirurgia', /\b(cirurgias?|operacoes|operacao|cirurgico)\b/],
    allergy: ['Alergia', /\balergias?\b/],
    consultation: ['Consulta', /\bconsultas?\b/],
    note: ['Anotação', /\b(anotacao|anotacoes)\b/]
  };
  const statuses = {pending:'Pendente', recorded:'Registrado', active:'Ativo', finished:'Concluído'};
  const prompts = ['Quais registros estão pendentes?', 'Localize meus documentos', 'Quais exames precisam de revisão?', 'Quais medicamentos estão ativos?'];
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const stop = new Set(normalize('a ao aos as algo algum alguma quais qual quando quanto foi foram faz é e eu que quem onde com tem tenho consta constam existem existe estava estão esta está esse essa este esta isso isto ele ela dele dela deles delas me meu minha meus minhas o os um uns uma umas de da das do dos em na nas no nos por para pelo pela sobre se como mais sao ou pode poderia favor por favor listar lista liste listar mostre mostrar busque buscar encontre encontrar localize localizar achar resuma resumir resume resumo resumos consulte consultar fale diga conte explique informar informaçoes informacao ver veja valor valores resultado resultados medido registrados registrado registrada registrados registradas registro registros historico clinico clinica prontuario pessoal dados quais documento documentos arquivo arquivos anexos anexo laudo laudos exame exames cirurgia cirurgias cirurgia operacao operacoes medicamento medicamentos remedio remedios medicacao medicacoes alergia alergias consulta consultas anotacao anotacoes ultimo ultima ultimos ultimas recente recentes primeiro primeira ativo ativa ativos ativas andamento uso pendente pendentes pendencia pendencias aberto abertas abertos concluido concluidos concluida concluidas finalizado finalizada encerrados todos todas tudo geral de novo mesmo mesma detalhes texto conteudo conteudos data datas nome nomes id dia quero gostaria preciso saber registrado mencionados mencionadas marcaram marcada marcadas pela exatamente caso realizar realizadas realizado submetido fiz ja textuais texto lido durante atualmente teve havia ha possui resumo resumido tomo tomando uso usando utiliza utilizado utilizo fazer feito feitos fizera preciso conseguir consegue porfavor acompanhamento utilizacao procurar procure descreva explique conta relacione relacao descricao nos mostrem').split(/\s+/));
  const prohibited = /o que (?:eu )?tenho|estou saudavel|isso (?:indica|sugere|significa)|qual (?:a minha|minha) doenca|(?:pode|posso) ser (?:uma? )?(?:doenca|cancer|diabetes)|diagnosti|prescrev|prescri[çc]ao para mim|prescreva|receite|interpret|prognostic|automedic|devo|deveria|recomend|e (?:normal|grave|alto|baixo|perigoso|seguro|preocupante)|est[aã] (?:normal|grave|alto|baixo|perigoso|seguro|alterad)|estou (?:com|doente)|tenho (?:risco|cancer|diabetes|hipertensao)|qual (?:a )?(?:doenca|tratamento)|(?:o que|como) (?:tratar|tomar|fazer|significa)|(?:qual|quanto|quantas?) (?:a )?dose (?:devo|ideal|certa)|posso (?:tomar|parar|aumentar|reduzir|usar|misturar)|(?:suspender|ajustar|mudar|alterar) (?:a |o |minha |meu )?(?:dose|tratamento|medicamento)|cura para/;
  function words(value) {
    return (normalize(value).match(/[a-z0-9]+/g) || []).filter(word => word.length > 1 && !stop.has(word));
  }
  function excerpt(text, terms, limit) {
    const blocks = String(text || '').split(/\n+|(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9])/u)
      .map((content, i) => ({content:content.trim(), i})).filter(item => item.content);
    for(const b of blocks) b.score = terms.filter(w => normalize(b.content).includes(w)).length;
    const selected = blocks.sort((a,b)=>b.score-a.score || a.i-b.i).slice(0,limit).sort((a,b)=>a.i-b.i);
    return selected.map(b => {
      if(b.content.length <= 380) return b.content;
      const pos = Math.max(0, normalize(b.content).indexOf(terms.find(w => normalize(b.content).includes(w)) || '')-100);
      return (pos ? '… ' : '') + b.content.slice(pos,pos+375).trim() + (pos+375<b.content.length?' …':'');
    }).join('\n');
  }
  const blank = message => ({message, sources:[]});
  const dated = date => /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('/') : '';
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
  function sourceFor(r,a,terms=[],limit=1) {
    const note = a && r.type==='exam' ? examNote(a) : '';
    const text=a ? a.text : r.notes;
    return {id:r.id,fileId:a?.id||null,title:r.title,file:a?.name||'',date:dated(r.date),type:types[r.type]?.[0] || 'Registro',status:statuses[r.status] || 'Registrado',
      reviewNote:note,quote:note ? '' : excerpt(text,terms,limit),unreadable:!!a&&!String(text||'').trim()};
  }
  function reviewAnswer(q,records){
    if(!/revisao|revisar|divergen|incompativ|compative|compativel|conferid|aguard.*conferencia/.test(q)) return null;
    if(!/exame|laudo|arquivo|anexo|documento|conferid|compativ|divergen/.test(q)) return null;
    const divergent=/divergen/.test(q);
    const open=divergent || /revi|incompativ|aguard|nao .*(?:conferid|compativ)/.test(q);
    const sources=[];
    for(const r of records.filter(record=>record.type==='exam')){
      for(const a of r.attachments || []){
        const note=examNote(a);
        if(divergent ? a.review?.identity!=='mismatch' : open!==Boolean(note)) continue;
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
    const exams=records.filter(r=>r.type==='exam' && r.attachments?.some(a=>!examNote(a)))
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
  function answer(question, records, previous=[], recordId=null) {
    const q = normalize(question);
    if(prohibited.test(q)) return blank('Diagnósticos, interpretação clínica e decisões de tratamento exigem avaliação profissional. Posso localizar o registro ou mostrar o que está escrito no documento.');
    if(!records.length) return blank('Seu prontuário ainda está vazio. Adicione um registro ou anexo na aba Prontuário para consultar aqui.');
    if(recordId || /\bcompar(?:e|ar|a|acao)\b|\b(?:mudou|mudaram|variou|variacao|diferenca|evolucao)\b/.test(q) && /exame|laudo|resultado|hemograma|hemoglobina|hematocrito|glicemia/.test(q)) return compare(q,records,recordId);
    const review=reviewAnswer(q,records);
    if(review) return review;
    const pending = /pendenc|pendent|em aberto/.test(q);
    const active = /\b(ativ[oa]s?|em uso|em acompanhamento|em andamento|tomo|tomando|em utilizacao)\b/.test(q);
    const finished = /concluid|finalizad|encerrad/.test(q);
    const summary = /resum/.test(q);
    const files = /\b(arquivos?|documentos?|anexos?|pdf|txt|png|jpeg|jpg)\b/.test(q);
    const recent = /\b(ultim[oa]|mais recente)\b/.test(q);
    const first = /\b(primeir[oa]|mais antigo)\b/.test(q);
    const wantedTypes = Object.keys(types).filter(key=>types[key][1].test(q));
    if(!wantedTypes.length && /\b(tomando|tomo)\b/.test(q)) wantedTypes.push('medication');
    const hasType = wantedTypes.length>0;
    const terms = [...new Set(words(q))];
    const follow = /\b(esse|essa|este|esta|dele|dela|nesse|nessa|isso|mesmo|mesma)\b/iu.test(question) || (!terms.length && !hasType && !pending && !active && !finished && !recent && !first && /resum|detalhes|data|resultado/.test(q));
    const prior = follow && previous.length===1 ? previous[0] : null;
    if(follow && previous.length>1 && !terms.length && !hasType) return blank('Qual registro você quer consultar? Inclua o título ou o nome do arquivo na pergunta.');
    if(!terms.length && !hasType && !pending && !files && !summary && !active && !finished && !recent && !first && !prior && !/historico|registros?|prontuario/.test(q)) return blank('Inclua o título de um registro, um nome de arquivo ou um termo para pesquisar no prontuário.');
    const named = new Set(records.flatMap(r=>(r.attachments || [])
      .filter(a=>a.name && q.includes(normalize(a.name)))
      .map(a=>a.id)));
    const hits = [], nameOnly = [];
    for(const r of records) {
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
        const searchable = [name,normalize(r.title),body,r.date,dated(r.date),months[Number(r.date.slice(5,7))-1]].join(' ');
        if(!terms.every(t=>searchable.includes(t))) {
          if(!named.has(a?.id)) continue;
          if(a.text && !restricted && !summary) {
            nameOnly.push({id:r.id,fileId:a.id,title:r.title,file:a.name,date:dated(r.date),type:types[r.type]?.[0],status:statuses[r.status],quote:'',unreadable:false});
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
    if(summary && recent && hasType && wantedTypes.includes('exam')){
      // A scheduled exam without a document cannot supply a report summary.
      const documented=hits.filter(hit=>hit.a);
      if(documented.length){
        hits.length=0;
        for(const item of documented)hits.push(item);
      }
    }
    const awaitingReview=hit=>Boolean(hit.a && hit.r.type==='exam' && examNote(hit.a));
    hits.sort((x,y)=> (recent || first ? (first?1:-1)*x.r.date.localeCompare(y.r.date):0) || y.rank-x.rank || y.r.date.localeCompare(x.r.date) || (summary ? awaitingReview(x)-awaitingReview(y) : 0));
    const limit = (recent || first) ? 1 : 8;
    const sources = hits.slice(0,limit).map(({r,a})=>sourceFor(r,a,terms,summary?3:1));
    let message = summary ? 'Resumo por trechos das fontes encontradas.'
      : pending ? 'Estes registros estão marcados como pendentes.'
      : files ? 'Encontrei estes documentos no seu prontuário.'
      : 'Encontrei estas informações no seu prontuário.';
    if(sources.length===1 && sources[0].reviewNote){
      message='Localizei o arquivo. Abra a fonte para conferir o documento.';
    }else if(sources.length===1 && sources[0].unreadable){
      message='Localizei o anexo. O conteúdo visual não tem texto disponível para consulta.';
    }else if(sources.length===1 && !summary){
      const source=sources[0];
      if (/\b(quando|data)\b/.test(q)) message=source.title+' consta no prontuário com data de '+source.date+'.';
      else if(files) message='O documento '+source.file+' está anexado ao registro '+source.title+' ('+source.date+').';
      else if(pending) message=source.title+' está marcado como pendente no prontuário.';
    }
    return {message:message+(hits.length>limit && !recent && !first ? ' Exibindo '+limit+' de '+hits.length+' fontes. Refine a busca para ver outras.' : ''),sources};
  }

  if(typeof module==='object' && module.exports) module.exports={answer};
  if(typeof window==='undefined') return;
  let turns=[], generation=0, visiblePanel=null;
  function reset(){ generation++; turns=[]; visiblePanel?.replaceChildren(); visiblePanel=null; }
  function el(tag, cls, text){
    const node=document.createElement(tag); if(cls)node.className=cls;
    if(text!==undefined)node.textContent=text;
    return node;
  }
  function render(host){
    const version=++generation;
    host.innerHTML=`<section class="ec-chat" aria-label="Conversa sobre o prontuário">
      <div class="ec-bar"><div><h1>Assistente do prontuário</h1><p>Consulte seus exames, documentos e pendências.</p></div><div class="ec-actions"><a class="ec-add-exam" href="#clinical/novo-exame">Anexar exame</a><button type="button" class="secondary ec-clear" hidden>Limpar conversa</button></div></div>
      <div class="ec-log" role="log" aria-live="polite" aria-label="Mensagens"></div>
      <form class="ec-form"><label for="ec-question">O que você quer consultar?</label><div class="ec-entry"><input id="ec-question" autocomplete="off" maxlength="600" placeholder="Ex. Quais exames precisam de revisão?" required><button class="primary" type="submit">Enviar</button></div>
      <small>As respostas citam o prontuário e não substituem a avaliação de um profissional de saúde.</small></form>
      <aside class="ec-attention" aria-label="Pendência do prontuário" hidden></aside>
      <div class="ec-suggestions" aria-label="Perguntas sugeridas"></div></section>`;
    const panel=host.querySelector('.ec-chat'), log=panel.querySelector('.ec-log'), input=panel.querySelector('input'), hints=panel.querySelector('.ec-suggestions'), form=panel.querySelector('form'), clear=panel.querySelector('.ec-clear');
    visiblePanel=panel;
    const current=()=>version===generation && panel.isConnected;
    let busy=false, retryComparison=null;
    function message(turn){
      const pair=el('article','ec-turn');
      pair.append(el('p','ec-human',turn.question));
      const reply=el('div','ec-reply'); reply.append(el('p','ec-answer',turn.message));
      for(const source of turn.sources){
        const section=el('div','ec-source');
        const link=el('a','ec-link',source.file || source.title);link.href='#clinical/'+encodeURIComponent(source.id)+(source.fileId?'/'+encodeURIComponent(source.fileId):'');
        section.append(link,el('small','ec-meta',[source.file?'Documento anexado':'Registro do prontuário',source.type,source.file ? source.title : '',source.date,source.status].filter(Boolean).join(' · ')));
        if(source.reviewNote) section.append(el('p','ec-review',source.reviewNote));
        if(source.quote) section.append(el('blockquote','ec-quote',source.quote));
        else if(source.unreadable && !source.reviewNote) section.append(el('p','ec-meta','Arquivo sem texto disponível para resumo. Abra o registro para consultar o original.'));
        reply.append(section);
      }
      pair.append(reply);log.append(pair);
    }
    function refresh(){
      log.replaceChildren();
      clear.hidden=!turns.length;
      turns.forEach(message);
      clear.disabled=!turns.length || busy;
      log.scrollTop=log.scrollHeight;
    }
    function lock(value){busy=value;clear.disabled=busy||!turns.length;form.querySelector('button').disabled=busy;for(const btn of hints.children)btn.disabled=busy;}
    async function send(q,recordId=null){
      q=q.trim();if(!q || busy)return;
      if(!recordId && retryComparison?.question===q) recordId=retryComparison.recordId;
      retryComparison=null;
      lock(true);input.value='';const waiting=el('p','ec-meta','Consultando o prontuário…');log.append(waiting);log.scrollTop=log.scrollHeight;
      try {
        const {records}=await window.EloAccount.api('/records');
        if(!current())return;
        const prior=turns.at(-1)?.sources || [];
        turns.push({question:q,...answer(q,records,prior,recordId)});
        if(recordId) window.history.replaceState(null,'','#chat');
        if(turns.length>40)turns.shift();
        refresh();
      }catch(error){
        if(!current())return;
        if(recordId) retryComparison={question:q,recordId};
        waiting.remove();log.append(el('p','ec-error',error.message||'Não foi possível consultar o prontuário. Tente novamente.'));input.value=q;
      }finally{if(current()){lock(false);input.focus();}}
    }
    for(const prompt of prompts){
      const b=el('button','ec-prompt',prompt);
      b.type='button';b.onclick=()=>send(prompt);hints.append(b);
    }
    window.EloAccount.api('/records').then(({records})=>{
      if(!current()) return;
      // Within each priority the API returns the most recent record first.
      const reviews=records.filter(r=>r.type==='exam').flatMap(record=>
        record.attachments.filter(file=>examNote(file)).map(file=>({record,file})));
      const review=reviews.find(({file})=>file.review?.identity==='mismatch') || reviews[0];
      const record=review?.record || records.filter(r=>r.status==='pending').sort((a,b)=>a.date.localeCompare(b.date))[0];
      if(!record)return;
      const file=review?.file;
      const attention=panel.querySelector('.ec-attention');
      const info=el('div');
      info.append(el('h2','',file?'Documento para revisar':'Registro pendente'),
        el('strong','',file?.name || record.title),
        el('p','',file?examNote(file):'Este evento está marcado como pendente no seu prontuário.'));
      const link=el('a','ec-link',file?'Revisar documento':'Ver registro');
      link.href='#clinical/'+encodeURIComponent(record.id)+(file?'/'+encodeURIComponent(file.id):'');
      attention.append(info,link);
      attention.hidden=false;
    }).catch(()=>{ /* The assistant can retry the records request when a question is sent. */ });
    form.onsubmit=e=>{e.preventDefault();send(input.value);};
    clear.onclick=()=>{turns=[];refresh();input.focus();};
    refresh();
    const selection=window.location.hash.match(/^#chat\/comparar\/([a-f0-9-]{36})$/i);
    if(selection) send('Comparar com meu exame anterior',selection[1]);
  }
  window.EloChat=Object.freeze({render,reset});
})();
