# Elo

Projeto individual para o **Hackathon Tech Girls**, com o tema **Saúde Pública**.

Qual foi a data da minha cirurgia? Onde está o último hemograma? Quando os documentos ficam espalhados entre papéis, mensagens e portais de laboratórios, a pessoa precisa reconstruir parte da sua história a cada atendimento.

O Elo reúne exames, vacinas, medicamentos e outros registros em uma linha do tempo que acompanha a pessoa de uma consulta à outra. Antes de ir à UBS ou a outro serviço de saúde, ela pode localizar o que precisa e escolher quais documentos mostrar à equipe. Isso pode poupar tempo e evitar a repetição de um exame quando o profissional avalia que o resultado anterior é suficiente.

**[Experimentar o Elo com dados fictícios](https://elo.mellpecanha.tech/app?demo=1)**. Clique em **Entrar**, pergunte **“Resuma meu último exame”** e abra a fonte indicada para conferir o trecho do laudo. Use apenas o perfil e os documentos fictícios na demonstração. A interpretação clínica cabe ao profissional de saúde.

A versão publicada na HostGator usa HTML, CSS e JavaScript na interface, PHP 8.3 na API e MySQL para os dados. O [guia da versão PHP](php/README.md) explica como executar essa versão e montar o pacote de hospedagem.

## Executar a versão local em Node.js

No macOS, abra **Abrir Elo.command**. O inicializador abre o navegador e mantém o servidor em uma janela de terminal. Requer Node.js 22.13 ou superior. Para iniciar pelo terminal:

```sh
npm start
```

Abra **http://127.0.0.1:4173** para conhecer o Elo. A página de apresentação também pode ser aberta diretamente em [index.html](index.html). Se a porta já estiver ocupada por uma versão anterior, **Abrir Elo.command** abre a versão atual em outra porta livre. A área do paciente fica em **http://127.0.0.1:4173/app**. Em **Criar conta**, informe nome, CPF e uma senha com pelo menos dez caracteres. O CPF passa pela validação dos dígitos verificadores. O cadastro é autodeclarado.

Depois do cadastro, o Elo pede a data de nascimento, o sexo biológico e as metas diárias. Até 11 anos, o gêmeo digital usa o modelo infantil. A partir de 12, acompanha o sexo biológico informado. Contas criadas antes desses campos respondem à mesma etapa no próximo acesso. O painel começa vazio e mostra apenas o que o paciente registrar. Os dados podem ser alterados em **Perfil e metas**.

Para conhecer o Elo sem criar uma conta pessoal, selecione **Usar perfil de teste** na tela de login e clique em **Entrar**. O Elo prepara um perfil fictício com CPF e senha próprios, quatro semanas de hábitos e um prontuário de exemplo. Contas pessoais nunca recebem esses dados.

Listas, datas, horários, números e avisos de preenchimento usam os componentes de `controles.js` e `controles.css`, aplicados automaticamente a qualquer campo novo.

## Prontuário e assistente

1. Acesse **Prontuário → Novo registro**. Escolha exame, cirurgia, medicamento, consulta, vacina, alergia ou nota clínica. Preencha título, data e situação. Se não lembrar o dia, marque **Só sei o ano**. Em **Anotações e origem**, indique o que consta no documento ou quem relatou a informação.
2. Adicione até três arquivos por registro. PDF, PNG, JPEG e TXT são aceitos, até 4 MiB cada. Em **Exame**, o Elo lê o arquivo antes de salvar e mostra o nome cadastral, a identificação encontrada e a evidência de resultado. Um anexo novo com outro titular identificado precisa ser removido. Um documento ilegível, parcial, administrativo ou de titular ambíguo pode ser guardado em revisão.
3. O **Início** mostra o próximo compromisso, os últimos registros, os hábitos do dia e, em **Esperando por você**, os documentos para revisar e os registros pendentes cuja data já passou. **Revisar** abre o anexo e mostra o motivo. Em **Pergunte ao Elo**, converse com o assistente do prontuário. Se você reconhecer o documento como seu, selecione **Aceitar documento → Confirmar aceite**. O Elo registra seu nome e a data do aceite e retira o anexo da lista que aguarda sua decisão. O resultado da conferência automática permanece visível. Pergunte “Quais documentos eu aceitei?” para encontrá-los novamente. Você também pode perguntar “Resuma meu último exame” ou “Quais registros estão pendentes?”. As fontes abrem o registro ou o anexo citado. Os indicadores de hábitos ficam em **Hábitos → Evolução**.
4. A conferência usa um classificador Naive Bayes local, treinado com exemplos sintéticos em português, combinado com identificação de campos e trechos. O nome considerado é o informado no cadastro, independentemente do apelido escolhido para o painel. A classificação reconhece padrões documentais e tem cobertura limitada a formatos conhecidos. **Compatível** indica coincidência de nome e presença de dados de exame. A avaliação de autenticidade e a interpretação clínica cabem aos profissionais responsáveis.
5. TXT e PDFs com camada de texto são lidos localmente. O Poppler pode ser indicado em `PDFTOTEXT_BIN`. No macOS, o servidor também pode usar Apple Vision para fotos e páginas digitalizadas, com as ferramentas de linha de comando do Xcode para compilar o leitor local. A conferência considera até 12 páginas e 50 mil caracteres. Quando a leitura é parcial ou indisponível, o arquivo segue para revisão e o original fica disponível. É possível escolher **Conferir novamente** no prontuário.
6. Os anexos de exames já salvos são conferidos ao abrir o prontuário ou o assistente. Use **Sair** para encerrar a sessão e limpar a conversa em memória.
7. Após salvar um laudo compatível, clique em **Comparar com meu exame anterior**. O Elo procura o mesmo indicador em laudos conferidos de datas anteriores. A comparação reconhece hemoglobina em g/dL, hematócrito em % e glicemia em mg/dL, distinguindo quando o laudo especifica jejum. A resposta mostra as datas registradas no prontuário, os valores e as duas fontes. Se faltar uma medida comparável, o assistente explica o que conseguiu localizar.
8. Para rever um envio anterior, abra o registro no **Prontuário**. Em **Corrigir arquivo**, escolha **Substituir** ou **Remover** e selecione **Salvar registro**. **Cancelar** preserva os anexos anteriores. Em um exame, **Conferir novamente** repete a leitura do mesmo arquivo. **Retirar aceite** permite rever sua decisão e manter o documento.


## Áreas do aplicativo

| Área | Para que serve |
| --- | --- |
| **Início** | O que importa hoje: perguntas ao Elo, próximo compromisso, pendências e um resumo do dia |
| **Prontuário** | Registros clínicos, documentos e revisão de anexos |
| **Hábitos** | **Evolução** mostra o gêmeo digital e os gráficos, **Registros** guarda os dados de cada dia e **Plano** reúne missões, sugestões e lembretes |

## Linha da vida

Em **Prontuário → Linha da vida**, o panorama posiciona cada registro por data e tipo, do nascimento aos próximos compromissos. Selecione uma marca para encontrar o registro na história abaixo, contada ano a ano com a idade da pessoa. **Acrescentar um fato** e **Lembrar algo dessa época** abrem um registro com a data em branco, para acontecimentos antigos. Filtre por período ou tipo. Fatos com data aproximada aparecem como “Por volta de 1995”. Quem recebe um link também vê a linha da vida, até o dia do envio e só com os itens escolhidos.

## Compartilhar histórico

Em **Hábitos → Registros** ou **Prontuário**, abra **Compartilhar histórico**. Escolha **Todo o histórico** ou marque registros, anexos e dias específicos. Depois, identifique para quem é o link, defina a validade (**1 hora**, **24 horas**, **7 dias**, **30 dias** ou **Sem prazo**) e o limite de aberturas (**1**, **3**, **5**, **10** ou **Sem limite**) e confira o resumo do que será mostrado. Para enviar só um registro, use **Compartilhar** dentro dele. **Ver como quem recebe** abre uma prévia que não conta no limite. Mesmo com o link válido, quem recebe precisa informar nome e motivo antes de abrir. O paciente acompanha os acessos em **Quem abriu**, inclusive depois que o link termina. O Elo não confirma a identidade informada. Em seguida, a pessoa vê o nome do paciente e uma cópia do que foi escolhido, sem as mudanças posteriores. A identificação do link aparece só para o paciente. O endereço é mostrado uma única vez, e o acesso pode ser encerrado em **Links ativos**.

No modo local, o link abre no computador que executa o Elo. Para receber visitas de outros aparelhos, configure um domínio HTTPS em um proxy reverso que encaminhe as requisições ao servidor Elo e **preserve o cabeçalho Host do domínio público**. Inicie o Elo com `ELO_SHARE_ORIGIN=https://consulta.seudominio.com.br npm start`, substituindo o endereço pelo seu domínio. Nesse domínio, o servidor só atende a página de leitura, seus recursos e a consulta do link. A área da conta continua em loopback. O servidor e o proxy precisam estar disponíveis durante a validade do link.

## Armazenamento

O servidor escuta em loopback. Contas, hábitos, eventos e anexos ficam em `.elo/elo.sqlite`. Use `ELO_DATA_DIR` para escolher outro diretório e `PORT` para alterar a porta. As senhas usam scrypt com salt individual. A sessão usa cookie HttpOnly e SameSite e expira em oito horas. A base SQLite e os anexos são armazenados sem criptografia própria em disco. Esta entrega destina-se a demonstração local.

A edição anterior de hábitos permanece disponível em **dist/Elo.html**. Os dados antigos continuam no navegador de origem. Como esses registros não identificavam o titular por CPF, eles não são atribuídos automaticamente a uma conta. O CSV continua disponível na tela Registros da edição portátil.

## Demonstração portátil de hábitos

1. Em **Evolução**, selecione Sono no gêmeo digital e arraste a linha do tempo. Veja a data, os percentuais da meta e o gráfico mudarem juntos.
2. Em **Registrar dia**, edite passos, sono, água e humor. O pulso é opcional. Salve e confira as mudanças nos indicadores.
3. Em **Plano**, conclua uma missão, acompanhe os pontos e configure um lembrete. As sugestões usam seus registros e metas. Alertas de hábitos aparecem quando há três dias seguidos abaixo da mesma meta. Os lembretes aparecem dentro da aplicação enquanto ela está aberta.
4. Em **Registros**, compare médias de 7 ou 28 dias com o período anterior, imprima o relatório ou filtre e exporte os registros em CSV.
5. No **Perfil e metas**, use **Começar meu histórico** para substituir a demonstração por um perfil vazio. A aplicação pede confirmação e mantém o nome e as metas escolhidas.

## Arquitetura

| Arquivo | Responsabilidade |
| --- | --- |
| `data.js` | Validação compartilhada de hábitos, estado em memória na conta autenticada e armazenamento da edição portátil |
| `avatar.js` | Modelos frontais do gêmeo digital, varredura visual e marcadores interativos ligados às metas da data |
| `app.js` | Navegação, registro, gráfico, linha do tempo e disparo dos lembretes locais |
| `rotina.js` | Histórico, relatório, CSV, plano e perfil |
| `server.cjs`, `api.cjs` | Servidor HTTP local, persistência SQLite, autenticação e autorização por paciente |
| `conta.js`, `conta.css` | Telas de cadastro e login, sessão e gravação dos hábitos da conta |
| `clinica.js` | Prontuário, filtros, edição e anexos |
| `vida.js` | Linha da vida: panorama por tipo e história por ano |
| `extract.cjs`, `scripts/exam-ocr.m` | Extração local de texto e OCR de exames |
| `exam-review.cjs` | Classificação documental, evidência de resultado e comparação com o nome cadastral |
| `conversa.js` | Recuperação de fontes e respostas por trechos do prontuário |
| `scripts/landing.html`, `landing.css`, `landing.js` | Página de apresentação. `scripts/hero-*.html`, `secao-rotina.html` e `gemeo-painel.html` são os trechos inseridos em `index.html` e `gemeo.html` |
| `scripts/build.cjs` | Geração da página de apresentação e da edição offline em arquivos HTML únicos |

O gêmeo representa o progresso em relação às metas pessoais atuais. As sugestões são regras de bem-estar e o pulso é um valor informado manualmente. Na edição portátil, limpar o armazenamento do navegador remove o histórico local. Contas autenticadas guardam os hábitos no SQLite.

## Verificação

```sh
npm run build
npm test
```

O procedimento para repetir a avaliação com um agente sem contexto está em [QA de primeira utilização](qa/usuario.md).

