# Device gateway
`npm install && npm start` on the weighbridge PC. Listens on 127.0.0.1:4100 and prints the pairing token on first run.
Env: GATEWAY_PORT, GATEWAY_HOST, GATEWAY_ORIGINS (comma list of ERP origins), GATEWAY_DATA_DIR, GATEWAY_TLS_CERT, GATEWAY_TLS_KEY (use TLS for any LAN bind).
Add a camera: POST /api/cameras/probe with header x-gateway-token and body {"url":"rtsp://...","username":"","password":""}.
Limits: USB cameras stay in the browser. Internet cameras cannot announce themselves; add them by address.
Camera passwords are encrypted on disk but visible in the local process list while ffmpeg runs.

## Discovery and simulator
`GET /api/discover` (header x-gateway-token) scans the LAN with ONVIF and Bonjour. Add a result with /api/cameras/probe.
`GATEWAY_SIMULATE_CAMERAS=4` adds four synthetic cameras (default 0).
## Install
Linux: copy to /opt/device-gateway, `npm install`, install device-gateway.service. Windows: windows-service.cjs. Docker: build this folder; discovery needs `--network host`.
## Firewall
Allow TCP 4100 only from ERP workstations; outbound TCP 554/80/443 to cameras; UDP 3702 and 5353 on the camera LAN.
