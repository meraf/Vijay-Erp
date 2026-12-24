# Run as Administrator. Opens HTTPS and the device gateway to the plant LAN only. PostgreSQL and OCR stay local.
$ErrorActionPreference = 'Stop'
foreach ($port in 443, 4100) {
  New-NetFirewallRule -DisplayName "Rebar ERP $port" -Direction Inbound -Protocol TCP -LocalPort $port -RemoteAddress LocalSubnet -Action Allow | Out-Null
}
