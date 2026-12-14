import { Text, type View } from '@react-pdf/renderer';
import type { ComponentProps } from 'react';
import { splitRuns } from '../lib/script-runs';
import { FAMILY } from './fonts';
import { size } from './theme';

// View's style type: Text's also admits SVG attributes.
export type ScriptTextProps = { children: string | number | (string | number)[]; style?: ComponentProps<typeof View>['style']; wrap?: boolean; fixed?: boolean };

/**
 * react-pdf cannot fall back per glyph, so each script gets its own nested run.
 * Set any other font size on this component: react-pdf resolves a line height only against
 * the size on the same node, and a page-level line height drops footers with page numbers.
 */
export function ScriptText({ children, style, ...props }: ScriptTextProps) {
  return (
    <Text {...props} style={[{ fontSize: size.body, lineHeight: 1.35 }, ...[style ?? []].flat()]}>
      {splitRuns([children].flat().join('')).map((run, index) => (
        <Text key={index} style={{ fontFamily: FAMILY[run.script] }}>{run.text}</Text>
      ))}
    </Text>
  );
}
