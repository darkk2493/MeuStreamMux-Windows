@echo off
setlocal
if /i "%~1"=="--abrir-painel" goto abrir_painel
cd /d "%~dp0"
if errorlevel 1 goto pasta_invalida
if not exist "server.mjs" goto pasta_invalida

set "muxNode=%~dp0bin\node.exe"
if exist "%muxNode%" goto iniciar
set "muxNode=node.exe"
where.exe node.exe >nul 2>&1
if not errorlevel 1 goto iniciar
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where.exe node.exe >nul 2>&1
if errorlevel 1 goto falta_node

:iniciar
set "PORT=7000"
netsh advfirewall firewall show rule name="MeuStreamMux TCP 7000" >nul 2>&1
if not errorlevel 1 goto servidor
netsh advfirewall firewall add rule name="MeuStreamMux TCP 7000" dir=in action=allow protocol=TCP localport=7000 profile=private remoteip=localsubnet >nul 2>&1
if not errorlevel 1 goto servidor
echo Aviso: nao foi possivel liberar a porta 7000 para a TV.
echo Para liberar, rode este comando no CMD como administrador:
echo netsh advfirewall firewall add rule name="MeuStreamMux TCP 7000" dir=in action=allow protocol=TCP localport=7000 profile=private remoteip=localsubnet

:servidor
echo Painel: http://localhost:7000/configure
echo Iniciando o MeuStreamMux. Mantenha esta janela aberta.
start "" /b "%ComSpec%" /d /c ""%~f0" --abrir-painel"
"%muxNode%" server.mjs
set "muxExitCode=%ERRORLEVEL%"
echo.
echo O servidor encerrou. Codigo: %muxExitCode%. Confira os logs acima.
pause
exit /b %muxExitCode%

:abrir_painel
ping.exe -n 3 127.0.0.1 >nul
start "" "http://localhost:7000/configure"
exit /b

:falta_node
echo Node.js nao encontrado. Instale a versao LTS em https://nodejs.org/ e abra o INICIAR.bat novamente.
pause
exit /b 1

:pasta_invalida
echo Nao foi possivel localizar server.mjs. Extraia o ZIP inteiro e abra o INICIAR.bat da pasta extraida.
pause
exit /b 1

