$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
$python = Join-Path $PSScriptRoot ".pilot/Scripts/python.exe"
if (-not (Test-Path -LiteralPath $python)) {
    py -3.12 -m venv .pilot
    if ($LASTEXITCODE -ne 0) { py -V:Astral/CPython3.12.12 -m venv .pilot }
    if ($LASTEXITCODE -ne 0) { throw "Install Python 3.12 and run again." }
}
# Installed environments can start at the venue without reaching a package index.
& $python -c "import importlib.metadata as m, pathlib, sys; pins = dict(line.split('==') for line in pathlib.Path('requirements.txt').read_text().splitlines() if line.strip()); installed = {d.metadata['Name'].lower(): d.version for d in m.distributions()}; sys.exit(any(installed.get(k.lower()) != v for k,v in pins.items()))"
if ($LASTEXITCODE -ne 0) {
    & $python -c "import importlib.util, sys; sys.exit(importlib.util.find_spec('pip') is None)"
    if ($LASTEXITCODE -ne 0) {
        & $python -m ensurepip --default-pip
        if ($LASTEXITCODE -ne 0) { throw "Could not install pip in the project environment." }
    }
    & $python -m pip install --disable-pip-version-check -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed." }
}
if (-not (Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
& $python serve.py
exit $LASTEXITCODE
