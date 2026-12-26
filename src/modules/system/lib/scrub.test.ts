import { expect, it } from 'vitest';
import { scrub } from './scrub';

it('removes secrets and values', () => {
  const out = scrub('a@b.com postgres://u:p@h/db token=abc "Abebe" 0911223344\nparams: x,y');
  for (const secret of ['a@b.com', 'u:p', 'abc', 'Abebe', '0911223344', 'x,y']) expect(out).not.toContain(secret);
});
