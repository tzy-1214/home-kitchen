@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 美食菜谱分享社区

where node >nul 2>nul
if %errorlevel%==0 (
  echo 使用系统 Node.js 启动...
  node server/app.js
  goto :end
)

set "HANA_NODE=%LOCALAPPDATA%\Programs\HanaAgent\HanaAgent.exe"
if exist "%HANA_NODE%" (
  echo 未检测到系统 Node.js，使用本机 HanaAgent 内置运行时...
  set ELECTRON_RUN_AS_NODE=1
  "%HANA_NODE%" server/app.js
  goto :end
)

echo.
echo 没有找到 Node.js。
echo 请先安装 Node.js 22 或更高版本： https://nodejs.org/
echo 安装完成后双击本文件即可。
echo.
pause

:end
if errorlevel 1 pause
