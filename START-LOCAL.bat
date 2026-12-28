@echo off
cd /d "%~dp0"
if not exist src\js\smart-wasm\motorcore_smart_detector_bg.wasm echo WARNING: Smart WASM missing. Download MotorCoreOS-web-ready from GitHub Actions first.
where py >nul 2>&1
if %errorlevel%==0 (py -m http.server 8000 --bind 127.0.0.1) else (python -m http.server 8000 --bind 127.0.0.1)
pause
