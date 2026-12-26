<p align="center"><img src="./logo.svg" alt="Logo do MeuStreamMux" width="96"></p>

<h1 align="center">MeuStreamMux para Windows</h1>

<p align="center"><strong>Vídeo 4K HDR ou 1080p com áudio dublado PT-BR, do seu PC para o Nuvio.</strong></p>

<p align="center">
  <img alt="MeuStreamMux v1.6.2" src="https://img.shields.io/badge/MeuStreamMux-v1.6.2-10b981?style=flat-square">
  <img alt="Windows 10 e 11 (x64)" src="https://img.shields.io/badge/Windows-10%20%7C%2011-2563eb?style=flat-square">
  <img alt="Node.js 24.24.0 no pacote atual" src="https://img.shields.io/badge/Node.js-24.24.0-339933?style=flat-square">
  <img alt="FFmpeg e FFprobe 9.1" src="https://img.shields.io/badge/FFmpeg%20%2B%20FFprobe-9.1-15803d?style=flat-square">
  <img alt="4K HDR10 e Dolby Vision híbrido" src="https://img.shields.io/badge/4K-HDR10%20%7C%20DV%20h%C3%ADbrido-7c3aed?style=flat-square">
  <img alt="Sincronia vocal adaptativa" src="https://img.shields.io/badge/Sincronia%20vocal-adaptativa-10b981?style=flat-square">
  <img alt="RAM Disk opcional" src="https://img.shields.io/badge/RAM%20Disk-opcional-ea580c?style=flat-square">
</p>

O **MeuStreamMux v1.6.2** roda na bandeja do Windows. Ele combina vídeo e áudio de fontes configuradas por você e entrega o resultado por HLS na rede local. No painel **Obsidian & Emerald**, você acompanha o perfil, o cache HLS e a rede e pode alternar entre os temas claro e escuro.

[**Baixar MeuStreamMux-Setup-1.6.2.exe**](https://github.com/darkk2493/MeuStreamMux-Windows/releases/download/v1.6.2/MeuStreamMux-Setup-1.6.2.exe) · [Notas da versão](./releases/v1.6.2.md)

## Como funciona por dentro

```mermaid
flowchart LR
    A["Fontes de vídeo e áudio"] --> B["FFprobe verifica faixas, duração e FPS"]
    B --> C["Pareamento e análise vocal do áudio externo"]
    C --> D["FFmpeg gera HLS no disco ou RAM Disk"]
    D --> E["Nuvio e outros players da rede"]
```

A primeira resposta tem um prazo de **9,5 segundos**. Os provedores podem continuar respondendo em segundo plano. A análise vocal começa assim que há um par elegível, faixa de referência e capacidade livre. Em séries, o servidor verifica se os dados do episódio são compatíveis. Se a lista do player não se atualizar sozinha, use a seta de atualização após cerca de 20 segundos.

### Como ler a lista

- 🟢 **Sincronia Vocal Confirmada** identifica áudio externo com alinhamento validado. A lista destaca uma opção por vídeo, diversifica provedores e formatos e depois mostra dublagens alternativas.
- 🟢 **Áudio PT-BR Nativo** indica uma faixa do próprio arquivo. Ela aparece depois das externas confirmadas. Encontrar um nativo ou aprovar uma externa não encerra a busca.
- 🟡 **Verificar** indica que ainda falta confirmação. A indicação `[~23.9s diff]`, por exemplo, compara as durações das faixas. Não use esse número como ajuste manual.

## Recursos principais

| Fila inteligente | O que o servidor testa |
|---|---|
| **A · Primeira opção** | A melhor combinação externa de cada vídeo sem confirmação ou nativo. Um 4K novo tem prioridade na próxima vaga livre. |
| **B · Variedade** | Novos provedores de áudio, resoluções e edições ainda ausentes entre as opções confirmadas. |
| **C · Alternativas** | Outras dublagens, vídeos com áudio nativo e retentativas. Dois timeouts seguidos na mesma entrada liberam a vaga. O par pode voltar após 60 segundos. |

**Sincronia vocal adaptativa.** O servidor pode cruzar provedores diferentes. Compara duração e FPS e exige validação adicional para diferenças acima de 25 segundos ou taxas de quadros incompatíveis. No percurso normal, compara cinco janelas de 35 segundos na banda de 300 a 3.000 Hz. Verifica a referência antes de extrair a dublagem. Se a abertura foi decodificada em silêncio, pode procurar fala mais adiante mesmo sem votos iniciais. Falhas de rede não contam como silêncio. Cortes conflitantes podem impedir a confirmação.

**Atraso e velocidade.** Quando o desvio cresce ao longo do vídeo e as medições confirmam uma diferença de velocidade, o FFmpeg pode aplicar `atempo`. Se o áudio ainda chega um pouco antes da imagem, escolha **Complementar à sincronia automática** e aplique um valor positivo. Para adiantar o áudio, use um valor negativo. Abra uma nova sessão para testar.

**Cache.** O servidor permite até quatro sondagens FFprobe simultâneas e armazena até 1.000 resultados por até 24 horas. Para reutilizar dados após a renovação de uma URL, verifica o novo link e a identidade do arquivo. Até 256 amostras acústicas ficam em memória por até 10 minutos. O cache persistente guarda até 2.000 resultados de sincronia.

## Por que rodar no PC Windows?

Mantenha o PC ligado e use a TV como player. **Não execute o servidor no Fire TV Stick.** O PC centraliza a análise vocal e os segmentos HLS. No remux direto, o FFmpeg prioriza copiar o vídeo e o cliente precisa decodificar o formato recebido. A disponibilidade de 4K, HDR10 e Dolby Vision híbrido depende da fonte e do aparelho.

A proteção **2 / 1 / 0** controla análises vocais em segundo plano, independentemente do número de telas configurado.

| Reprodução | Análises simultâneas |
|---|---:|
| Sem HLS ativo | Até 2 |
| Remux direto estável há pelo menos 15 s, com pelo menos 15 s de reserva e recursos livres | Até 1 |
| Inicialização, instabilidade, VOD sob demanda ou falta de recursos | 0 |

## Instalação rápida

1. Baixe o instalador para Windows 10 ou 11 x64. Para atualizar, escolha **Sair** no ícone da bandeja e instale na mesma pasta. O pacote inclui Node.js 24.24.0 e FFmpeg/FFprobe 9.1.
2. Escolha se deseja iniciar com o Windows. Para acessar pela TV, autorize a regra de entrada TCP 7000 na rede privada, limitada à sub-rede local.
3. Abra o [painel no PC](http://localhost:7000/configure). Em **Fontes e Pareamento**, adicione os manifests, teste as fontes ativas e clique em **Salvar configurações**.
4. Em **Links e TV**, copie o link de rede ou mostre o QR Code. No Nuvio, abra **Addons** e adicione o manifesto. Use o link local apenas no próprio PC.
5. Abra um título e confira as opções confirmadas. Para rever o painel, use o ícone perto do relógio.

## Configuração prática das fontes

| Aba | Campos e ações |
|---|---|
| **Fontes e Pareamento** | Configure a conta Debrid no addon de origem. Em **Provedores de Vídeo / Debrid** e **Provedores de Áudio PT-BR**, use **+ Adicionar Fonte** ou **Colar em Lote** com um `manifest.json` por linha. Ative as fontes e use **Testar fontes ativas**. |
| **Qualidade e Áudio** · Reprodução e Telas | **Fila de exibição** oferece Padrão, Apenas 4K ou Apenas 1080p. O padrão prevê até 30 opções comuns, com distribuição de referência de 15 por resolução. Variantes externas confirmadas têm contagem separada. **Telas Simultâneas** permite 1, 2, 4 ou 6 telas. O painel recomenda 4. **Forçar remux direto** prioriza copiar o vídeo. A retomada pode exigir recodificação. |
| **Qualidade e Áudio** · Áudio e Sincronia | Escolha PT-BR, ES-LAT, inglês ou todos os idiomas. Para uma lista IPTV M3U de áudio VOD, use **Testar Link M3U**. **Ajuste fino de áudio** vai de −2 a +2 s. Em **Absoluto**, o ajuste manual substitui a correção automática. Em **Complementar**, os ajustes global e por fonte se somam à correção validada e preservam a velocidade. |
| **Qualidade e Áudio** · Desempenho e Limites | Deixe **Tamanho máximo (GB)** vazio para não limitar o tamanho. **Modo Econômico de Debrid** restringe a pré-análise de novas fontes Debrid a um candidato por busca. |
| **Links e TV** | Copie o manifesto local ou da rede, mostre o QR Code e teste a conexão Wi-Fi. O link do último stream é para o PC servidor. Ao exportar JSON, marque **Ocultar chaves privadas de Debrid ao exportar**. Use **Importar (.json)** para restaurar configurações. |
| **Cache e Diagnóstico** | Consulte streams, sessões HLS, sondagens válidas, buscas e armazenamento. Defina a pasta temporária, atualize o status, leia um `probe-cache.json` local ou limpe cache, quarentena e temporários inativos. |

Guarde os links de manifesto, o QR Code e os arquivos de configuração em local privado. Eles podem dar acesso às suas fontes.

## RAM Disk opcional com ImDisk

1. Instale o [ImDisk Toolkit](https://sourceforge.net/projects/imdisk-toolkit/) e abra o configurador do RAM Disk.
2. Escolha uma letra livre, como **R:**, sistema de arquivos **NTFS**, alocação dinâmica e um teto compatível com a memória livre do PC. Para remontar no boot, use **Launch at Windows Startup**.
3. Crie a pasta `R:\MeuStreamMux-Temp`. Se o volume for recriado vazio a cada inicialização, configure a criação da pasta após a montagem.
4. No MeuStreamMux, abra **Cache e Diagnóstico**, informe esse caminho em **Pasta Temporária / RAM Disk** e salve. Faça um teste de reprodução e acompanhe a ocupação no painel.

O servidor usa o TEMP do Windows se a pasta estiver indisponível ou se a checagem inicial indicar espaço insuficiente. A limpeza deslizante mantém uma janela de retrocesso sujeita aos limites de cache. O RAM Disk é volátil e se destina aos segmentos temporários. A configuração e os caches persistentes ficam na pasta do aplicativo.

## Compilar no Windows

Em uma cópia limpa do projeto, coloque `node.exe`, `ffmpeg.exe` e `ffprobe.exe` em `bin/`. Execute `.\build-installer.ps1` no PowerShell a partir da raiz. Com o compilador C# do Windows e o Inno Setup 6 disponíveis, o build gera `dist/MeuStreamMux.exe` e `dist/MeuStreamMux-Setup.exe`. O instalador usa uma lista explícita de arquivos e exclui credenciais e caches locais.

## Créditos

Obrigado a **raphaelfuchter (RF177)** pelo fork comunitário [MeuStreamMux-Docker](https://github.com/raphaelfuchter/MeuStreamMux-Docker) e pelas contribuições e inspirações no atalho Debrid, no fluxo Multi-TV, no corte sincronizado e no suporte a múltiplas faixas. O ecossistema também inclui o **MeuStreamMux-Android**. O motor usa **Node.js**, **FFmpeg** e **FFprobe**.
