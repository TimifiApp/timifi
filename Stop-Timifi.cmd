@echo off
cd /d "%~dp0"
if exist "server\data" echo stop> "server\data\stop-dev"
