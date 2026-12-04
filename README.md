<p align="center"><img src="./logo.svg" alt="Logo do MeuStreamMux" width="96"></p>

<h1 align="center">MeuStreamMux para Windows</h1>

<p align="center"><strong>Vídeo 4K HDR ou 1080p com áudio dublado PT-BR, do seu PC para o Nuvio.</strong></p>

<p align="center">
  <img alt="Windows 10 e 11 (x64)" src="https://img.shields.io/badge/Windows-10%20%7C%2011-2563eb?style=flat-square">
  <img alt="Node.js 24.22.3 no pacote atual" src="https://img.shields.io/badge/Node.js-24.22.3-339933?style=flat-square">
  <img alt="FFmpeg e FFprobe incluídos" src="https://img.shields.io/badge/FFmpeg-%2B%20FFprobe-15803d?style=flat-square">
  <img alt="4K HDR10 e Dolby Vision híbrido" src="https://img.shields.io/badge/4K-HDR10%20%7C%20DV%20h%C3%ADbrido-7c3aed?style=flat-square">
  <img alt="Auto-Sincronia Acústica 5x" src="https://img.shields.io/badge/Auto--Sincronia-Ac%C3%BAstica%205%C3%97-0891b2?style=flat-square">
  <img alt="RAM Disk opcional" src="https://img.shields.io/badge/RAM%20Disk-opcional-ea580c?style=flat-square">
</p>

O MeuStreamMux reúne fontes configuradas por você, escolhe o vídeo e a dublagem em português e entrega a reprodução por HLS na rede local. O servidor roda na bandeja do Windows e atende TVs, celulares e computadores com o PC ligado.

[**Baixar MeuStreamMux-Setup.exe em Releases**](https://github.com/darkk2493/MeuStreamMux-Windows/releases)

## Como funciona por dentro

```mermaid
flowchart LR
    A["Fontes de vídeo 4K HDR ou 1080p + áudio PT-BR / ES-LAT / EN"] --> B["Sondagem FFprobe e pareamento — cache de 24 h"]
    B --> C["Auto-sincronia quando necessária — 5 pontos, banda vocal 300–3.000 Hz e onsets"]
    C --> D["Remux direto em HLS — vídeo sem recodificação, RAM Disk opcional"]
    D --> E["Clientes na rede — Fire TV 4K Max, Smart TV, Android, iOS e VLC"]
```

A primeira busca dispõe de até **15 segundos** para responder. A busca pode continuar em segundo plano, com aviso no painel e na bandeja quando encontra um par após o prazo. A auto-sincronia reaproveita offsets validados. Em pares com áudio externo e faixa de referência, a análise pode rodar antes do play mesmo com durações iguais. O ajuste automático depende de som em comum entre as fontes. Edições diferentes ainda podem exigir a escolha de outro par.

## Recursos principais

- **Seletor de Idioma Preferido.** Escolha **Português (PT-BR)**, **Español Latino (ES-LAT)**, **Inglês (EN)** ou **Todos os idiomas**. PT-BR é o padrão. Os modos exclusivos entregam uma faixa. **Todos os idiomas** oferece o áudio pareado e as demais faixas disponíveis no vídeo original em rendições HLS separadas.
- **Auto-Sincronia Vocal em 5 pontos.** Compara sinais na banda de **300–3.000 Hz** e pode corrigir offsets validados de até **±15 s** no áudio externo, mesmo quando as durações coincidem.
- **Sonda universal de áudio.** Consulta todas as fontes ativas e pode sondar candidatos HTTP/HLS elegíveis sem tamanho anunciado, dentro das cotas de busca.
- **Seleção de vídeo.** Exibe até **2 opções 4K e 2 opções 1080p**, com confiança de sincronia antes do tamanho dentro de cada resolução.

## Por que rodar no PC Windows?

- **Um servidor para a casa.** O PC centraliza as fontes, o cache e as configurações. Cada dispositivo instala o link da rede no Nuvio. O painel oferece limites de **2, 4 ou 6** sessões simultâneas.
- **Menos trabalho na CPU.** Com **Forçar Remux Direto**, o FFmpeg copia o vídeo e a TV faz a decodificação. O processamento de áudio e a geração de HLS ainda usam CPU. O 4K HDR depende da fonte e do aparelho. Dolby Vision híbrido com HDR pode passar pela triagem; Dolby Vision sem HDR é filtrado.
- **Controle pela bandeja.** O ícone perto do relógio dá acesso ao painel, aos links e às notificações. O VLC pode abrir o último stream como fluxo de rede.
- **Temporários configuráveis.** Use o TEMP do Windows ou uma pasta dedicada em RAM Disk. O painel de diagnóstico mostra sessões e espaço em uso.

## Instalação rápida

1. Em **Releases**, baixe e execute **MeuStreamMux-Setup.exe** em um PC Windows 10 ou 11 x64. O pacote inclui Node.js, FFmpeg e FFprobe.
2. Escolha se o aplicativo deve iniciar com o Windows. Para assistir em outro aparelho, autorize a regra de entrada **TCP 7000** no perfil **Privado**, limitada à sub-rede local.
3. Abra o **MeuStreamMux**. O ícone fica perto do relógio e o painel abre em [localhost:7000/configure](http://localhost:7000/configure).
4. Configure as fontes e clique em **Salvar Configurações**. Na aba **Links e VLC**, copie o **Link Local** para o próprio PC ou o **Link da Rede (Wi-Fi)** para Fire TV, Smart TV, Android ou iOS. Cole o link em **Nuvio → Configurações → Addons → Adicionar por URL**.
5. Mantenha o PC e o aparelho na mesma rede privada. Ao abrir um título pela primeira vez, aguarde o pareamento. Se aparecer o aviso de busca concluída, atualize a lista no Nuvio.

Para atualizar, saia pelo ícone da bandeja e instale na mesma pasta. A configuração e os caches locais ficam na instalação existente.

## Configuração prática das fontes

| Onde | O que configurar |
|---|---|
| **Painel do addon de vídeo** | Deixe todas as qualidades disponíveis para a busca. Se houver opção, ative **Somente em cache** e **Desduplicar resultados**. A saída do MeuStreamMux prioriza vídeo elegível em **4K e 1080p**. |
| **Fontes e Pareamento** | Cole URLs `manifest.json` de fontes de vídeo e de dublagem PT-BR. Use **+ Adicionar Fonte** para uma URL ou **Colar em Lote** para várias. Ative as fontes desejadas e clique em **Testar fontes ativas**. |
| **Atalho Torrentio + Debrid** | Escolha TorBox, Real-Debrid, AllDebrid ou Premiumize e forneça a chave da sua conta. O painel monta o link. Links configurados podem conter credenciais. Mantenha-os privados. |
| **Qualidade e Áudio** | Comece pelo perfil de até **2 opções 4K e 2 opções 1080p**, com o tamanho máximo em branco. Selecione o idioma de áudio desejado ou **Todos os idiomas** para disponibilizar também as faixas originais e legendas compatíveis. |
| **Plano B de áudio** | Adicione uma fonte HTTP com dublagem PT-BR ou configure uma lista **IPTV M3U (VOD)**. Use **Testar Link M3U** para conferir a resposta. |

**Séries antigas:** mantenha mais de uma fonte de dublagem e permita tanto 4K quanto 1080p. Recapitulações e vinhetas diferentes podem mudar a duração e o ponto em que começa a fala. Comece por uma fonte sem a marca `[~Xs diff]`, confira a sincronia e, se necessário, experimente outro par ou o ajuste de áudio por fonte. A ausência do aviso indica uma diferença de duração pequena, que ainda pode esconder cortes diferentes.

**Avançar e voltar:** com o remux direto ligado, o seek depende dos quadros-chave e da janela HLS disponível. Ao desativá-lo, o modo VOD sob demanda pode oferecer a barra completa quando a duração é conhecida, com maior uso de CPU. A interface de faixas e de progresso depende do player.

## RAM Disk opcional com ImDisk

1. Instale o [ImDisk Toolkit](https://sourceforge.net/projects/imdisk-toolkit/) e abra o configurador do RAM Disk.
2. Escolha uma letra livre, como **R:**, sistema de arquivos **NTFS**, alocação dinâmica e um teto compatível com a memória livre do PC. Para remontar no boot, use **Launch at Windows Startup**.
3. Crie a pasta `R:\MeuStreamMux-Temp`. Se o volume for recriado vazio a cada inicialização, configure a criação da pasta após a montagem.
4. No MeuStreamMux, abra **Cache e Diagnóstico**, informe esse caminho em **Pasta Temporária / RAM Disk** e salve. Faça um teste de reprodução e acompanhe a ocupação no painel.

O servidor usa o TEMP do Windows se a pasta estiver indisponível ou se a checagem inicial indicar espaço insuficiente. A limpeza deslizante mantém uma janela de retrocesso sujeita aos limites de cache. O RAM Disk é volátil e se destina aos segmentos temporários. A configuração e os caches persistentes ficam na pasta do aplicativo.

## Compilar no Windows

Execute `build-installer.ps1` no PowerShell. Com o compilador C# do Windows e o Inno Setup 6 disponíveis, o build gera `dist/MeuStreamMux.exe` e `dist/MeuStreamMux-Setup.exe`. O instalador usa uma lista explícita de arquivos e exclui credenciais e caches locais.

## Créditos

Obrigado a **raphaelfuchter (RF177)** pelo fork comunitário [MeuStreamMux-Docker](https://github.com/raphaelfuchter/MeuStreamMux-Docker) e pelas contribuições e inspirações no atalho Debrid, no fluxo Multi-TV, no corte sincronizado e no suporte a múltiplas faixas. O ecossistema também inclui o **MeuStreamMux-Android**. O motor usa **Node.js**, **FFmpeg** e **FFprobe**.
