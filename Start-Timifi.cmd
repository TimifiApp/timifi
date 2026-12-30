@echo off
setlocal
cd /d "%~dp0"
if not exist "server\node_modules\fastify\package.json" (
  pushd server
  call npm.cmd ci --no-fund --no-audit
  if errorlevel 1 goto fail
  popd
)
if not exist "mobile\node_modules\expo\package.json" (
  pushd mobile
  call npm.cmd ci --no-fund --no-audit
  if errorlevel 1 goto fail
  popd
)
node dev.mjs
if errorlevel 1 goto fail
exit /b 0
:fail
echo Check Node 24, npm and ports 4390-4392, 8081. If already running visit http://127.0.0.1:4391
pause
exit /b 1
