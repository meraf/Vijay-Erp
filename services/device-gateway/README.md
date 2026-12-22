# Device gateway
`npm install && npm start` on the weighbridge PC. Listens on 127.0.0.1:4100 and prints the pairing token on first run.
Env: GATEWAY_PORT, GATEWAY_HOST, GATEWAY_ORIGINS (comma list of ERP origins), GATEWAY_DATA_DIR, GATEWAY_TLS_CERT, GATEWAY_TLS_KEY (use TLS for any LAN bind).
Add a camera: POST /api/cameras/probe with header x-gateway-token and body {"url":"rtsp://...","username":"","password":""}.
Limits: USB cameras stay in the browser. Internet cameras cannot announce themselves; add them by address. No automatic discovery yet.
Camera passwords are encrypted on disk but visible in the local process list while ffmpeg runs.
