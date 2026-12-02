# MeuStreamMux 1.5.0 para Windows

O MeuStreamMux é um servidor doméstico desenvolvido para o Nuvio. Ele consulta os addons que você configurar, usa o FFprobe para validar as faixas e junta vídeo 4K ou 1080p com áudio em português. O resultado é transmitido em HLS na rede local. Também é possível abrir o último stream no VLC.

## O que há na versão 1.5.0

- **Dual-Stream 4K + PT-BR.** Combina fontes de vídeo e áudio quando resolução, idioma e sincronia atendem aos critérios. O vídeo é remuxado sem recodificação.
- **Multi-TV no Wi-Fi.** Escolha até 2, 4 ou 6 jobs de reprodução simultâneos. O padrão é 4. Cada job de reprodução tem seus próprios arquivos temporários. A capacidade prática depende da rede, das fontes e do PC.
- **Sincronia por fonte.** Ajuste a faixa de áudio de cada addon em −2 a +2 segundos. O ajuste se soma ao ajuste global e vale para novos jobs que usam o áudio dessa fonte.
- **Atalho Torrentio + Debrid.** Monte a URL do manifesto na aba **Fontes e Pareamento**. A credencial do serviço fica na URL do addon. Mantenha esses links privados.
- **Aviso na bandeja.** Quando uma busca conclui o pareamento em segundo plano, o lançador pede ao Windows que mostre um balão. O menu **Notificações de Busca Concluída** permite silenciar os avisos.
- **Diagnóstico.** Consulte streams ativos e espaço temporário HLS. O botão de limpeza libera cache, quarentena e arquivos de sessões inativas. A primeira busca mantém o prazo de 15 segundos e o cache de sondagens permanece válido por até 24 horas.

## Instalação

1. Baixe e execute **MeuStreamMux-Setup.exe**. A instalação padrão usa a pasta de programas do seu usuário.
2. Escolha se deseja um atalho e se o lançador deve abrir com o Windows. Para usar em outros aparelhos, autorize o pedido do Windows para liberar TCP 7000 no perfil **Privado**, limitado à sub-rede local.
3. Abra o **MeuStreamMux**. O ícone fica na bandeja do Windows. O painel abre em [localhost:7000/configure](http://localhost:7000/configure).
4. Na aba **Fontes e Pareamento**, cole os links `manifest.json` dos addons, ou use **+ Atalho Torrentio + Debrid**. Em **Qualidade e Áudio**, escolha o perfil e a quantidade de telas. Clique em **Salvar Configurações**.
5. Na aba **Links e VLC**, copie o **Link Local** para o Nuvio no próprio PC ou o **Link da Rede (Wi-Fi)** para a TV. Cole o link na seção **Addons** do Nuvio. Mantenha TV e PC na mesma rede privada e o servidor ligado.
6. Se a primeira busca terminar sem a opção desejada, aguarde a conclusão em segundo plano e atualize a lista no Nuvio. Para usar o VLC, copie o link do último stream e abra-o como fluxo de rede.

Para atualizar uma instalação existente, saia pelo ícone da bandeja e instale na mesma pasta. O pacote distribui os componentes do aplicativo e o formato de configuração existente continua compatível.

## Compilar no Windows

Execute `build-installer.ps1` no PowerShell. O script compila o lançador com o compilador C# do Windows e, com o Inno Setup 6 disponível, gera `dist/MeuStreamMux-Setup.exe`. O payload usa uma lista explícita de arquivos e exclui os dados locais de configuração e sondagem.

## Retomada e faixas no player

- No HLS progressivo, o player pode navegar pelos trechos que já recebeu. Um link HLS com `?start=120.500` abre uma sessão no ponto solicitado em segundos e recodifica o vídeo desse job para permitir o corte entre quadros-chave. A reprodução a partir do início continua usando remux. Em 4K, um job com corte pode exigir mais CPU.
- O áudio dublado ocupa a primeira faixa. Os áudios originais seguem no MPEG-TS e legendas de texto compatíveis são disponibilizadas em WebVTT. A troca de faixas depende do player.

## Créditos

O MeuStreamMux para Windows faz parte do ecossistema **MeuStreamMux**, que também inclui **MeuStreamMux-Android** e **MeuStreamMux-Docker**. Agradecemos em especial ao projeto **MeuStreamMux-Docker**, de **raphaelfuchter / RF177**, pelas contribuições e inspirações no atalho rápido Debrid, fluxo Multi-TV, corte preciso ao avançar ou voltar e suporte a múltiplas faixas. O motor usa Node.js, FFmpeg e FFprobe.
