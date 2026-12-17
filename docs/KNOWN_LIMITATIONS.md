# Known limitations (environmental only)
- Vercel functions cannot reach devices on the plant network; that needs a service on the plant LAN.
- The backup script covers local storage. It needs pg_dump, pg_restore and tar on the machine.
