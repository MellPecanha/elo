'use strict';

// Small Portuguese document classifier. The examples describe document structure;
// none are patient records. Only vocabulary observed during training is scored.
const training = {
  report: [
    'Laudo de exame laboratorial. Hemograma. Resultado hemoglobina g/dL. Hemácias milhões/mm³.',
    'Laboratório de análises. Glicose mg/dL. Resultado da dosagem de glicemia em jejum.',
    'Material soro. Creatinina mg/dL. Ureia mg/dL. Valores de referência.',
    'Hemograma completo. Leucócitos /mm³. Plaquetas /µL. Hematócrito %.',
    'Colesterol total LDL HDL e triglicerídeos mg/dL. Resultados do perfil lipídico.',
    'Sorologia. Material analisado. Resultado não reagente. Antígeno não detectado.',
    'Dosagem de ferritina vitamina B12 TSH. Resultado obtido na amostra.',
    'Glicemia em jejum: 94 mg/dL. Resultado do exame.',
    'Material soro. TGO: 18 U/L. TGP: 20 U/L.',
    'Hemoglobina: 13,8 g/dL. Hematócrito: 41 %.',
    'Sódio: 140 mmol/L. Creatinina: 0,82 mg/dL.',
    'Plaquetas: 210.000 /mm³. TSH: 1,7 mUI/L.',
    'Laudo de ultrassonografia. Achados. Fígado de contornos regulares e dimensões preservadas.',
    'Exame de imagem. Conclusão. Ausência de alterações significativas. Estruturas preservadas.',
    'Radiografia do tórax. Descrição. Campos pulmonares sem opacidades. Silhueta cardíaca preservada.',
    'Ressonância magnética. Impressão diagnóstica. Sinais de alteração de sinal no segmento examinado.',
    'Eletrocardiograma. Conclusão. Ritmo sinusal. Laudo liberado e assinado.'
  ],
  administrative: [
    'Comprovante de coleta. Número do protocolo. Local e data do agendamento.',
    'Pedido de exames. Solicito hemograma, glicemia, creatinina e dosagem de colesterol.',
    'Recibo de pagamento. Valor em reais. Taxa do procedimento de imagem.',
    'Guia de autorização de atendimento. Código do convênio. Número da carteira.',
    'Agendamento de consulta. Consultório, dia e hora. Levar documento.',
    'Protocolo para retirada do laudo no laboratório. Resultado disponível no portal.',
    'Solicitação de ultrassonografia. Hipótese clínica e justificativa do pedido.',
    'Orçamento dos exames. Preço e validade da proposta.',
    'Orientações de preparo para coleta de sangue. Jejum e data.',
    'Tabela de valores de referência. Faixas esperadas por idade. Limites de referência.',
    'Modelo de formulário. Preencha o campo de resultado. Aguardando liberação.',
    'Pedido médico. Exames solicitados. Hemograma completo e glicemia em jejum.'
  ],
  other: [
    'Contrato de prestação de serviços. Endereço do contratante.',
    'Receita culinária. Ingredientes, medidas e modo de preparo.',
    'Comunicado da escola. Calendário das reuniões e horários.',
    'Nota fiscal de produtos e valor da compra.',
    'Lista de contatos, nome completo e telefone.',
    'Cronograma de atividades e relatório da equipe.',
    'Prescrição de medicamento. Posologia e modo de uso.',
    'Declaração de comparecimento e período de afastamento.',
    'Manual do equipamento. Calibração e especificações técnicas.',
    'Cartão de identificação. Nome, endereço e telefone.',
    'Relato do paciente. Histórico da consulta e encaminhamento.',
    'Formulário de cadastro. Preencha os dados pessoais.'
  ]
};

const fold = s => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
function tokens(value) {
  const normalized=fold(value);
  const words=normalized.match(/[a-z]{3,}/g) || [];
  if(/\d[\d.,]*\s*(?:%|(?:[a-zµμ]+)?\s*\/\s*(?:dl|ml|l|mm[3³]|µl|ul)\b)/.test(normalized)) words.push('medicao_com_unidade');
  return words;
}
const vocabulary = new Set();
const model = Object.entries(training).map(([label, docs]) => {
  const counts = new Map();
  let total = 0;
  for (const doc of docs) for (const word of tokens(doc)) {
    counts.set(word,(counts.get(word)||0)+1);
    vocabulary.add(word);
    total++;
  }
  return {label,counts,total};
});
function classify(text) {
  const words = [...new Set(tokens(text))].filter(w=>vocabulary.has(w));
  let best = -Infinity, label = 'other';
  if (!words.length) return label;
  for (const group of model) {
    const score = words.reduce((sum,w)=>sum+Math.log((1+(group.counts.get(w)||0))/(group.total+vocabulary.size)),0);
    if(score>best) {best=score;label=group.label;}
  }
  return label;
}

const nameLabel=/(?:^|[|;]\s*|\s{2,})(?:nome\s+(?:completo\s+)?d[oa]\s+)?(?:paciente|benefici[áa]ri[oa])(?:\s*[:=–—-]\s*|\s{2,}|\s*$)/giu;
const nextField=/\s*(?:[|;\t]|\s+(?=(?:data|nasc\.?|idade|sexo|cpf|rg|m[ée]dic[oa]|solicitante|conv[êe]nio|exame|protocolo|coleta|atendimento|registro|resultado|unidade|respons[áa]vel|crm)\b))/iu;
const normalizedName = str => fold(str).replace(/[-'’]/g,' ').replace(/\s+/g,' ').trim();
function identityOf(lines, patientName) {
  const names = new Map();
  let incomplete=false;
  for(let i=0;i<lines.length;i++) {
    const raw=lines[i];
    const patientSection=/^(?:identificacao|dados|cadastro) (?:do|da) (?:paciente|beneficiari[oa])\s*[:.-]?$/.test(fold(lines[i-1]||''));
    const bareName=/^nome(?: completo)?[.\s]*:/i;
    const line=patientSection && bareName.test(raw) ? raw.replace(bareName,'Paciente:') : raw;
    const labels=[...line.matchAll(nameLabel)];
    for(let j=0;j<labels.length;j++) {
      const start=labels[j].index+labels[j][0].length;
      const value=line.slice(start,labels[j+1]?.index).trim() || lines[i+1] || '';
      const name=value.split(nextField)[0].trim();
      if(!name || name.length>100 || !/^[\p{L}\p{M}.'’ -]+$/u.test(name) ||
         /^(?:nome (?:completo|aqui)|n[aã]o informado|desconhecido|identifica[çc][aã]o)$/iu.test(name)){
        incomplete=true;continue;
      }
      names.set(normalizedName(name),name);
    }
  }
  if(!names.size) return {identity:'missing',documentName:''};
  if(names.size>1 || incomplete) return {identity:'ambiguous',documentName:''};
  const [[found,documentName]]=names;
  const expected=normalizedName(String(patientName||''));
  const a=found.split(' '), b=expected.split(' ');
  const significant=parts=>parts.filter(x=>!['de','da','do','das','dos','e'].includes(x) && x.length>1 && !x.includes('.')).length;
  if(Math.min(significant(a),significant(b))<2 || a.some(x=>x.includes('.')||x.length===1&&x!=='e')) return {identity:'ambiguous',documentName};
  if(found===expected) return {identity:'match',documentName};
  const partial=a.every(x=>b.includes(x))||b.every(x=>a.includes(x));
  return {identity:partial?'ambiguous':'mismatch',documentName};
}

const analyte=/\b(?:hemoglobina(?: glicada)?|hematocrito|hemacias|eritrocitos|leucocitos|plaquetas|glicose|glicemia(?: em jejum)?|ureia|creatinina|colesterol(?: total)?|hdl|ldl|triglicerides|triglicerideos|ferritina|ferro|vitamina [bd]\s*\d*|tsh|t4 livre|tgo|tgp|ast|alt|sodio|potassio|calcio|pcr|proteina c reativa|hiv|sorologia|antigeno|anticorpos?|beta[- ]hcg|sars[- ]cov[- ]2)\b/i;
const units=/(?:%|(?:mg|mcg|ug|µg|μg|ng|pg|g|mmol|mol|umol|µmol|mui|ui|u|miu|milhoes?)\s*\/\s*(?:dl|ml|l|mm[³3]|µl|ul)|\/\s*(?:mm[³3]|µl|ul)|fl|segundos)\b/i;
const qualitative=/^(?:nao (?:reagente|detectad[oa])|reagente|detectad[oa]|positiv[oa]|negativ[oa])\b/;
const administrative=/\b(?:solicitacao|solicitad[oa]s?|solicito|pedido|orcamento|agendamento|protocolo|preparo|objetivo|meta|exemplo de preenchimento|modelo de laudo)\b/;
const reference=/\b(?:valor(?:es)? (?:de |da )?referencia|referencia|intervalo de referencia|vr)\b/;
function measured(line) {
  const metric=analyte.exec(line);
  if(!metric || administrative.test(line) || reference.test(line.slice(0,metric.index))) return false;
  const rest=line.slice(metric.index+metric[0].length).split(reference)[0]
    .replace(/^[\s.:=–—-]*(?:resultado\b[\s.:=–—-]*)?/,'');
  if(qualitative.test(rest)) return true;
  const num=/^\d+(?:[.,]\d+)*\s*/.exec(rest);
  if(!num) return false;
  const tail=rest.slice(num[0].length);
  return tail.startsWith('%') || units.exec(tail)?.index===0;
}
const imaging=/\b(?:ultrassom|ultrassonograf\w*|ecograf\w*|radiograf\w*|ressonancia|tomografia|eletrocardiograma|mamograf\w*|ecocardiograma|raio[s -]*x)\b/;
const findings=/^(?:achados|conclusao|impressao(?: diagnostica)?|descricao(?: do exame)?|resultado)\s*[:–—-]\s*/;
const findingLanguage=/\b(?:preservad[oa]s?|regular(?:es)?|ausencia|ritmo sinusal|opacidades?|nodul[oa]s?|dimensoes|alterac(?:ao|oes)|visualizad[oa]s?|integr[oa]s?|fratura|lesao|ecogenicidade|aspecto habitual|sem sinais)\b/;
function findEvidence(lines) {
  const context=lines.map(fold);
  const labHeading=context.find(l=>/^(?:laudo|resultado|exame)s? (?:laboratoria|de analises)/.test(l)) || '';
  const examHeading=context.find(l=>imaging.test(l));
  if(context.slice(0,7).some(l=>/^(?:pedido (?:de )?exames?|solicitacao de exame|orcamento|comprovante de |valores de referencia\s*$|tabela de (?:valores|referencia)|modelo de laudo)/.test(l)))return '';
  for(let i=0;i<lines.length;i++) {
    const original=lines[i], s=context[i];
    const prior=context[i-1] || '';
    const priorIsHeader=administrative.test(prior) || reference.test(prior) && !measured(prior);
    if(!priorIsHeader && measured(s) && classify(labHeading+' '+s.split(reference)[0])==='report') {
      const start=Math.max(0,analyte.exec(s).index-35);
      return original.slice(start,start+260);
    }
    if(/^(?:resultado|dosagem)\s*:/.test(s) && analyte.test(prior) && !administrative.test(prior) && !reference.test(prior)){
      const pair=prior+' '+s;
      if(measured(pair) && classify(pair.split(reference)[0])==='report')return (lines[i-1]+' '+original).slice(0,260);
    }
    if(!examHeading || !findings.test(s))continue;
    const inline=s.replace(findings,'');
    const finding=inline || context[i+1] || '';
    if(finding.length<8 || !findingLanguage.test(finding) || administrative.test(finding) || reference.test(finding) ||
       /\?|a preencher|hipotese|avaliar|a esclarecer|aguardando|investigar/.test(finding))continue;
    if(classify(examHeading+' '+s+' '+finding)==='report') return (inline?original:original+' '+lines[i+1]).slice(0,260);
  }
  return '';
}
function reviewExam({text,patientName}={}) {
  const lines=typeof text==='string'?text.slice(0,50000).split(/[\r\n\f]+/).map(l=>l.trim()).filter(Boolean):[];
  const detected=identityOf(lines,patientName);
  // An attachment at the storage limit may have more pages with different names.
  const partial=typeof text==='string' && text.length>=50000;
  const identity=partial && detected.identity==='match' ? 'ambiguous' : detected.identity;
  const documentName=detected.documentName;
  const evidence=findEvidence(lines);
  const data=evidence?'found':lines.length?'missing':'unreadable';
  const status=identity==='mismatch'?'mismatch':identity==='match'&&data==='found'?'compatible':'review';
  return {status,identity,data,documentName,evidence};
}
module.exports={reviewExam};
