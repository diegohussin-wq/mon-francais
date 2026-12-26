# Mon Français — primeira versão local-first (0.1.0)

Adaptação PWA independente, concebida como módulo complementar do FreeLingo. Reutiliza os dados originais de francês (48 capítulos, gramática, vocabulário, frases e nivelamento) sob AGPL-3.0. A arquitetura original FreeLingo ainda não foi fundida com este módulo; os recursos de professor virtual, produção oral avaliada por IA e geração de conteúdo continuam planejados.

## Rodar localmente (Node 24 ou posterior e Python 3)
```sh
cd mon-francais # a partir da raiz do fork
npm start
```
Abra http://localhost:3000. Não precisa instalar bibliotecas, banco externo nem contratar API. O servidor usa SQLite nativo. Para instalar como PWA no celular, sirva por HTTPS.

## Sincronização privada
Configure a variável de ambiente `SYNC_TOKEN` (chave aleatória, com pelo menos 24 caracteres) e `DATA_DIR` apontando para armazenamento persistente. Exemplo para Linux/macOS: `SYNC_TOKEN=$(openssl rand -hex 32) npm start`. Guarde a chave em local seguro e insira a mesma chave na tela Configurações de cada dispositivo. Não inclua a chave no GitHub nem compartilhe o link do servidor como se fosse credencial. O conteúdo estático não é privado, mas os dados de aprendizagem exigem a chave. Hospede atrás de HTTPS. O armazenamento no navegador sobrevive a recarregamentos, salvo exclusão de dados do site; faça backups.

A sincronização utiliza eventos imutáveis com IDs únicos, união e deduplicação no servidor SQLite. Nenhuma conta externa é necessária. Eventos de revisão simultâneos são preservados; a última revisão cronológica de um capítulo determina o estado exibido. Use relógios sincronizados nos dispositivos.

## Áudio
O modo local pode usar voz francesa do dispositivo, quando disponível. Para arquivos MP3 pré-gerados, instale espeak-ng e ffmpeg e rode `python3 scripts/build_audio.py`. É voz sintética, não gravação humana. O Dockerfile automatiza a geração durante o build (pode demorar). Na tela Configurações, escolha o nível e baixe seus áudios para uso offline. Sem os MP3 ou uma voz francesa local, o áudio não estará disponível. Os arquivos MP3 ainda não foram gerados neste ambiente.

## Hospedagem
No provedor, configure o diretório raiz do serviço como `mon-francais`. O Dockerfile cria um serviço HTTP na porta 3000 (ou PORT). Use um provedor com HTTPS e volume persistente para DATA_DIR. O serviço não foi publicado. Configure um plano/volume compatíveis com a necessidade de persistência antes da publicação. A infraestrutura poderá ter custo, mesmo sem IA.

## Conteúdo/sistema de estudo
- Curso A1–C2: navegação livre, capítulos, pré-teste e prática com questões montadas deterministicamente a partir dos conteúdos estáticos.
- Diagnósticos por nível com questões do banco original. Revisões de capítulo: regras, erros comuns, vocabulário e itens auditivos. 80% indica desempenho na revisão, não certificação CEFR.
- Biblioteca com textos e definições originais em francês e menus PT-BR. A tradução integral em português, treino de produção escrita e fala autônoma, jogos especializados e aulas com explicações extensivas são etapas futuras.
- Cartões de vocabulário e algoritmo SM-2 aproximado; lista de erros; exportação/importação de backup.
- Sem chamada externa de IA. Integração com Ollama/Qwen pode ser adicionada via backend em etapa futura. Nunca exponha a API do Ollama diretamente à internet.
- Cache da PWA para o curso, incluindo o catálogo completo, após primeira abertura e instalação do service worker. O pacote de áudio deve ser baixado separadamente por nível.

## Testes
```sh
npm test
```

## Créditos e licença
FreeLingo © 2026 Arturo Carretero Calvo (@artcc), https://github.com/artcc/freelingo, versão 1.14.90 (arquivos de main consultados em 26/12/2026). Os arquivos originais utilizados estão em upstream/backend/app/data. O código desta adaptação é distribuído sob AGPL-3.0; consulte LICENSE. O catálogo JSON é derivado desses arquivos por scripts/build_content.py. O nome e a interface Mon Français foram criados para esta adaptação, e não constituem um produto oficial do autor original.
