export const probeXml = (id: string) => `<?xml version="1.0"?><e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope" xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery" xmlns:dn="http://www.onvif.org/ver10/network/wsdl"><e:Header><w:MessageID>uuid:${id}</w:MessageID><w:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To><w:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action></e:Header><e:Body><d:Probe><d:Types>dn:NetworkVideoTransmitter</d:Types></d:Probe></e:Body></e:Envelope>`;

export function parseHosts(xml: string): string[] {
  const list = /<(?:[\w-]+:)?XAddrs>([^<]+)</.exec(xml)?.[1]?.trim().split(/\s+/) ?? [];
  return [...new Set(list.flatMap((a) => { try { return [new URL(a).hostname]; } catch { return []; } }))];
}

/** Common stream paths: Hikvision, Dahua, generic. */
export const rtspCandidates = (host: string) =>
  ['/Streaming/Channels/101', '/cam/realmonitor?channel=1&subtype=0', '/stream1'].map((p) => `rtsp://${host}:554${p}`);
