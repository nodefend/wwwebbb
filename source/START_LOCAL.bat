@echo off
cd /d "%~dp0"
if not exist ".env" (
    copy /y ".env.example" ".env" >nul
    echo Local settings created in .env
)
if not exist "C:\xampp\php\php.exe" (
    echo PHP was not found at C:\xampp\php\php.exe
    echo Install XAMPP or edit this file to point to your PHP executable.
    pause
    exit /b 1
)
echo.
echo N E P   N O T E S
 echo.
echo Keep XAMPP MySQL running.
echo Open: http://localhost:8000/login.php
echo Test inbox: http://localhost:8000/dev-inbox.php
echo Press Ctrl+C to stop the website.
echo.
"C:\xampp\php\php.exe" -S localhost:8000 -t public
pause
