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

## Fingerprint terminals (ADMS push, optional)
Off unless `ADMS_PORT` is set. Attendance works without it (manual entry, shift sheets, file import).

| Env | Meaning |
|---|---|
| ADMS_PORT | Plain-HTTP port the terminals push to, e.g. 8081 |
| ADMS_HOST | Bind address (default 0.0.0.0, so terminals on the LAN can reach it) |
| ADMS_ERP_URL | ERP address, e.g. https://erp.example.com. Without it punches stay queued |
| ADMS_TIMEZONE_MINUTES | Optional clock offset sent to terminals, e.g. 330 (India), 180 (Ethiopia) |

On the terminal set the cloud/ADMS server to this PC's IP address and ADMS_PORT, with its clock on plant local time.
Register it (the pairing token is the one the cameras use):

    curl -X POST http://127.0.0.1:4100/api/adms/devices -H "x-gateway-token: TOKEN" -H "content-type: application/json" -d '{"serial":"SERIAL","token":"ERP-DEVICE-TOKEN"}'

`GET /api/adms` lists registered and unknown serials and the queue; `DELETE /api/adms/devices/:serial` removes one.
An unregistered terminal is refused and keeps its records until it is added.

Try it without hardware: `node scripts/adms-sim.mjs --sn SIM0001 --pins 1001,1002` (register SIM0001 first).

Data is in `GATEWAY_DATA_DIR/adms`: `queue.jsonl` (waiting punches; never delete), `rejected.log` (unreadable lines),
`devices.enc` and `devices.key` (tokens). Run only one gateway per data directory. Operator logs, photos and
fingerprint templates sent by terminals are discarded.

**Firewall:** the terminal protocol has no authentication, so allow ADMS_PORT from the terminals' IP addresses only.
Docker: add `-e ADMS_PORT=8081 -p 8081:8081`.

### Ingest contract (what the ERP must implement)
`POST /api/attendance/ingest`, body `{"serial","batchId","punches":[{"pin","at","status","verify","workCode"}]}`,
at most 200 punches. `at` is terminal wall-clock time `YYYY-MM-DD HH:mm:ss` (apply the plant time zone); `status`,
`verify` are the terminal's numeric codes or null. Headers: `Authorization: Bearer <device token>`,
`X-Device-Serial`, `X-Timestamp` (unix seconds), `X-Signature` = hex HMAC-SHA256 keyed with the token over
`timestamp\nserial\nbody`, `X-Client-Mutation-Id` (UUID). A batch leaves the queue only on 2xx with `{"ok":true}`,
so the same punches can arrive twice and must be ignored the second time. The signature is keyed with the token that
is also sent, so use HTTPS outside a trusted LAN.
