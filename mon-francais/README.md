# Mon Français — PWA local-first (0.3.0)

[Guia de atualização 0.2](UPGRADE-0.2.md)

Adaptação PWA independente, concebida como módulo complementar do FreeLingo. Reutiliza os dados originais de francês (48 capítulos, gramática, vocabulário, frases e nivelamento) sob AGPL-3.0. A arquitetura original FreeLingo não está fundida com este módulo. A versão 0.2 amplia os níveis A1–B2 sem depender de IA; mantém C1/C2 como na versão anterior. A produção livre é autoavaliada; o professor virtual é opcional e externo ao aplicativo.

## Rodar localmente (Node 24 ou posterior e Python 3)
```sh
cd mon-francais # a partir da raiz do fork
npm start
```
Abra http://localhost:3000. Não precisa instalar bibliotecas, banco externo nem contratar API. O servidor usa SQLite nativo. Para instalar como PWA no celular, sirva por HTTPS.

## Sincronização privada
Configure a variável de ambiente `SYNC_TOKEN` (chave aleatória, com pelo menos 24 caracteres) e `DATA_DIR` apontando para armazenamento persistente. Exemplo para Linux/macOS: `SYNC_TOKEN=$(openssl rand -hex 32) npm start`. Guarde a chave em local seguro e insira a mesma chave na tela Configurações de cada dispositivo. Não inclua a chave no GitHub nem compartilhe o link do servidor como se fosse credencial. O conteúdo estático não é privado, mas os dados de aprendizagem exigem a chave. Hospede atrás de HTTPS. O armazenamento no navegador sobrevive a recarregamentos, salvo exclusão de dados do site; faça backups.

A sincronização utiliza eventos imutáveis com IDs únicos, união e deduplicação no servidor SQLite ou D1. O cliente IndexedDB usa envio incremental, confirmações e cursores paginados; o endpoint antigo permanece compatível. Nenhuma conta externa é necessária. Eventos de revisão simultâneos são preservados; a última revisão cronológica de um capítulo determina o estado exibido. Use relógios sincronizados nos dispositivos.

## Áudio
O modo local pode usar voz francesa do dispositivo, quando disponível. Para arquivos MP3 pré-gerados, instale espeak-ng e ffmpeg e rode `python3 scripts/build_audio.py`. É voz sintética, não gravação humana. O Dockerfile automatiza a geração durante o build (pode demorar). Na tela Configurações, escolha o nível e baixe seus áudios para uso offline. Sem os MP3 ou uma voz francesa local, o áudio não estará disponível. A publicação automatizada gera e verifica os MP3s; no ambiente local sem essas ferramentas, use a voz disponível no dispositivo.

## Hospedagem — Cloudflare Workers + D1 (preferencial para uso individual)

O adaptador `worker.mjs` oferece a mesma API de sincronização do servidor Node, usando um banco D1 persistente e arquivos estáticos servidos pelo Worker. Não depende de computador ligado, de IA ou de banco SQLite em disco de servidor. Os planos gratuitos têm limites de utilização e devem ser escolhidos na conta Cloudflare; não habilite recursos pagos se não desejar cobranças.

No painel Cloudflare:
1. Abra Compute (Workers & Pages), escolha criar uma aplicação Worker e importe o repositório `diegohussin-wq/mon-francais` pelo GitHub.
2. Escolha a branch `main`, nome do Worker `mon-francais` e diretório raiz `mon-francais`.
3. Comando de build: `npm run build:cloudflare`; comando de deploy: `npm run deploy:cloudflare`. O Wrangler 4.45.0 deve provisionar a D1 `mon-francais-progress` automaticamente (binding `DB`). Se o provisionamento automático não estiver disponível, crie a D1 e preencha seu ID na configuração Wrangler.
4. No Worker publicado, abra Settings > Variables and Secrets. Adicione uma variável do tipo Secret chamada `SYNC_TOKEN` com uma chave aleatória própria de pelo menos 24 caracteres. Nunca inclua essa chave no GitHub. Configure a mesma chave na tela Configurações do aplicativo em cada aparelho.
5. Abra o endereço HTTPS `.workers.dev` que aparecer no painel. Verifique `/api/health`: `ok` e `syncConfigured` devem ser verdadeiros. Faça uma revisão em um aparelho, sincronize, abra o aplicativo no outro, confirme o progresso e instale a PWA.

O build tenta produzir MP3s quando espeak-ng e ffmpeg estão disponíveis ou quando o ambiente permite instalá-los. Se o ambiente não der suporte à instalação, ele registra um aviso e o aplicativo oferece o recurso de voz do dispositivo. Nesse caso, áudio offline pré-gerado ainda precisa de um build em máquina com essas dependências. Os testes unitários do adaptador D1 utilizam SQLite local com uma interface equivalente. O workflow verifica separadamente o serviço Cloudflare em produção.

Também é possível executar `npm run build:cloudflare` e `npm run deploy:cloudflare` na pasta do módulo em uma máquina Linux com Python 3, Node e Wrangler autenticado na sua conta Cloudflare.

### Alternativa: servidor Docker

O Dockerfile cria um serviço HTTP na porta 3000 (ou PORT). Use um provedor com HTTPS, diretório raiz `mon-francais` e volume persistente para DATA_DIR. O armazenamento em disco persistente poderá ter custo. 

## Conteúdo/sistema de estudo
- Curso A1–C2: navegação livre, capítulos, pré-teste e prática com questões montadas deterministicamente a partir dos conteúdos estáticos.
- Diagnósticos por nível com questões do banco original e de microaulas. Revisões por capítulo e desempenho por habilidade. 80% indica desempenho na revisão, não certificação CEFR.
- 192 microaulas bilíngues A1–B2 com explicações, leitura, diálogos, vocabulário, gramática, escrita guiada, fala e autoavaliação. A biblioteca original mantém explicações predominantemente em francês, com 346 exemplos traduzidos nos níveis A1–B2. C1/C2 não foram ampliados.
- Cartões de vocabulário e algoritmo SM-2 aproximado, cartões automáticos de erros, retomada de sessão, lista de erros e exportação/importação de backup.
- Conversação opcional com ChatGPT: roteiro local personalizado por nível, capítulo, objetivos, gramática, vocabulário, resultados e (se autorizado) até quatro erros recentes. Copie e abra o ChatGPT, envie o roteiro e toque no modo de voz. O link com preenchimento de prompt é experimental e pode não funcionar em todos os dispositivos. Não usa API, não exige chave da OpenAI e não importa as respostas automaticamente. O modo de voz exige internet e respeita os limites da assinatura.
- Sem chamada externa de IA pelo aplicativo. Integração com Ollama/Qwen pode ser adicionada via backend em etapa futura. Nunca exponha a API do Ollama diretamente à internet.
- Cache da PWA para o curso, incluindo o catálogo completo, após primeira abertura e instalação do service worker. O pacote de áudio deve ser baixado separadamente por nível.

## Testes
```sh
npm test
```

## Créditos e licença
FreeLingo © 2026 Arturo Carretero Calvo (@artcc), https://github.com/artcc/freelingo, versão 1.14.90 (arquivos de main consultados em 26/12/2026). Os arquivos originais utilizados estão em upstream/backend/app/data. O código desta adaptação é distribuído sob AGPL-3.0; consulte LICENSE. O catálogo JSON é derivado desses arquivos por scripts/build_content.py. O nome e a interface Mon Français foram criados para esta adaptação, e não constituem um produto oficial do autor original.

## Publicação automática pelo GitHub Actions

A automação `.github/workflows/mon-francais-cloudflare.yml` publica o Worker quando a branch `main` recebe alterações no módulo, ou mediante execução manual. Ela testa o curso, gera todos os MP3s, cria ou reutiliza exclusivamente o banco D1 `mon-francais-progress`, publica o Worker, configura a chave e verifica o site. Os workflows originais do fork foram preservados em `.github/upstream-workflows/`, fora da pasta de execução automática, para não publicar os pacotes do FreeLingo.

Autorização inicial (não envie credenciais em chat nem faça commit delas):

1. Na conta Cloudflare gratuita, abra Workers & Pages e configure o subdomínio workers.dev caso ainda não exista.
2. Crie um token de API personalizado limitado à própria conta Cloudflare. Permissões de conta: Workers Scripts Write/Edit, D1 Write/Edit, Account Settings Read. Não dê permissões de DNS, cobrança ou administração de tokens. Copie o token uma única vez e armazene-o diretamente em GitHub Actions Secrets.
3. Em GitHub, Settings > Secrets and variables > Actions, crie os três segredos de repositório:
   - `CLOUDFLARE_API_TOKEN`: token criado no Cloudflare.
   - `CLOUDFLARE_ACCOUNT_ID`: identificador da conta Cloudflare (32 caracteres hexadecimais).
   - `MF_SYNC_TOKEN`: chave aleatória de pelo menos 24 caracteres, escolhida por você e salva no gerenciador de senhas. Use a mesma chave na configuração de cada aparelho.
4. Na aba Actions do GitHub, habilite a execução de workflows do fork se necessário e abra **Publicar Mon Français** > Run workflow > main. O resultado com o endereço HTTPS aparece no resumo da execução.
5. Não habilite planos pagos. A automação não modifica a assinatura Cloudflare. O endpoint de sincronização exige chave; o curso estático é público.

Não haverá necessidade de voltar ao painel Cloudflare a cada alteração, enquanto os segredos forem válidos. Revogue ou substitua o token de API no Cloudflare se houver suspeita de vazamento. A execução inicial depende de autorização, e o resultado real do deploy deve ser conferido após o primeiro run. 

## Gemini opcional (versão 0.3)
- O projeto precisa de uma chave do Google AI Studio em um projeto **Free Tier**, sem faturamento habilitado; assinatura Gemini Plus não substitui a chave da API. Cadastre `GEMINI_API_KEY` como secret no GitHub Actions, não no código. O workflow o copia para o Worker.
- Seis vozes Gemini selecionáveis; áudios criados sob demanda, salvos no cache local por texto/voz. A primeira geração depende de internet, chave e cota. A preparação offline gera até 10 áudios por ação. As vozes antiga e local são opções explícitas; não há fallback robótico automático quando Gemini falha.
- Tutor contextual em exercícios, aulas, gramática, vocabulário e flashcards. Respostas reaproveitadas localmente quando a pergunta e contexto são os mesmos. O Google recebe apenas o contexto apresentado e a pergunta, não a chave de sincronização.
- Limites do aplicativo: 20 dúvidas e 40 gerações por dia (horário Pacific), além dos limites independentes do Google. Sem fallback pago e sem ativação de faturamento. O usuário deve manter o projeto no Free Tier e confirmar os termos e sua elegibilidade.
