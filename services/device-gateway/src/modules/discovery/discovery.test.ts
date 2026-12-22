import { expect, it } from 'vitest';
import { frame } from '../simulator/frame.ts';
import { parseHosts, rtspCandidates } from './onvif.ts';

it('reads hosts from an ONVIF probe match', () => {
  const xml = '<d:XAddrs>http://192.168.1.64/onvif/device_service http://192.168.1.64:80/x</d:XAddrs>';
  expect(parseHosts(xml)).toEqual(['192.168.1.64']);
  expect(parseHosts('<a/>')).toEqual([]);
});
it('builds stream URLs', () => expect(rtspCandidates('10.0.0.2')[0]).toBe('rtsp://10.0.0.2:554/Streaming/Channels/101'));
it('draws a full PPM frame', () => expect(frame(1, 0).length).toBe('P6\n640 360\n255\n'.length + 640 * 360 * 3));
