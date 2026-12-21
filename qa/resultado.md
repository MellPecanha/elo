# Resultado da rodada independente

O agente de usuário recebeu apenas o endereço da aplicação e as instruções de exploração. Usou dados fictícios em um DOM isolado. A sessão gráfica estava bloqueada, por isso a rodada cobre comportamento e estados acessíveis. A inspeção visual de cortes, sobreposições e alvos de toque em desktop e celular ficou pendente.

| Fluxo | Resultado observado |
| --- | --- |
| Editar e reabrir | Os valores salvos reapareceram no painel, no histórico e no plano. |
| Sair da demonstração | Nome e metas foram preservados. Histórico e missões começaram vazios. |
| Registrar um dia pessoal | O histórico e o relatório exibiram 5.300 passos, 7,5 h de sono, 1,7 L de água, 71 bpm e humor 3 nos campos correspondentes. |
| Concluir três missões | O plano somou 45 pontos e registrou as duas conquistas após reabrir. |
| Receber um lembrete | Um aviso agendado para 14h25 apareceu às 14h25 com outra tela aberta. |
| Consultar dia sem dados | Painel e gráfico apresentaram o estado vazio. |

## Correções retestadas

- O humor 3 aparecia como “Regular” no painel e “Neutro” no histórico. Todos os pontos agora usam “Neutro”.
- Um lembrete ativo tinha o nome acessível “Ativar lembrete”. O controle agora tem nome estável, estado acessível e texto “Ativo” ou “Pausado”.
- O formulário dava a entender que qualquer subconjunto de hábitos poderia ser salvo. A instrução agora especifica os quatro campos obrigatórios e identifica o pulso como opcional.

A suíte automatizada pode ser repetida com `npm test`. A instrução para uma nova rodada independente está em [QA de primeira utilização](usuario.md).

## Área de pacientes

Na segunda rodada, um agente novo recebeu controles públicos da interface em DOM simulado. O transporte de teste chamou o servidor do projeto com SQLite temporário dentro do processo. A porta de rede local estava bloqueada pelo ambiente.

- Pela interface, o agente criou duas contas fictícias. Um TXT anexado ao primeiro prontuário continha uma informação ausente das anotações. O assistente recuperou o trecho e abriu o registro de origem.
- O segundo paciente encontrou prontuário e conversa vazios. Ao entrar novamente na primeira conta, o agente localizou o registro e o arquivo após reabrir a página.
- O agente encontrou um caso em que uma pergunta sobre um PNG retornava “fonte não encontrada”, embora o nome estivesse correto. Após a correção, repetiu o envio e a pergunta. A resposta identificou o anexo, explicou o limite de leitura visual e abriu o registro certo.
- A suíte exercita também cadastro, senha, download do conteúdo original, persistência do banco após reabertura, concorrência de edições e extração de um PDF real seguida de resposta com a fonte.

O QA avaliou os controles e o destino das citações. O download nativo e a aparência em um navegador gráfico ficaram fora desta rodada.

## Conferência de exames e página inicial

Em uma conta descartável, um agente de usuário encontrou o assistente na entrada da aplicação. Pela interface, anexou um TXT com o nome do cadastro e uma medida de glicemia, um arquivo de outra pessoa e um comprovante de coleta. O primeiro teste revelou que um laudo curto com a unidade mg/dL podia ficar em revisão. Após o ajuste no classificador, o agente repetiu o fluxo. A prévia mostrou a medida, impediu salvar o arquivo com titular divergente e marcou o comprovante para revisão. O chat citou o laudo e abriu o evento correspondente.

Os testes do servidor verificam que a prévia não grava anexos, uma gravação com titular divergente é recusada integralmente e as consultas continuam isoladas por conta. A extração de texto foi confirmada em TXT e PDF; o ambiente gráfico não permitiu validar uma leitura positiva de foto pelo Apple Vision.

## Comparação de laudos

Em uma sessão DOM com SQLite descartável, o teste confirmou o bloqueio de um laudo de outro titular e a navegação de cada citação até o anexo correspondente. Os dois valores de hemoglobina exibidos coincidiram com os trechos das respectivas fontes.
